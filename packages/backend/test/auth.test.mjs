import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { hashPassword, verifyPassword } from '../src/auth.js';
import { buildApp } from '../src/app.js';

const config = loadConfig({ JWT_SECRET: 'test-secret-with-at-least-32-characters!!', ACCESS_TOKEN_TTL: '15m', REFRESH_TOKEN_DAYS: '30' });
const password = 'correct-horse-battery';

function setup() {
  const db = openDatabase(':memory:');
  const id = randomUUID();
  db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, 'operator@example.com', 'Operador', hashPassword(password), new Date().toISOString());
  const app = buildApp({ db, config });
  return { db, app, id };
}

test('password hashes are salted, verifiable and reject wrong candidates', () => {
  const first = hashPassword(password), second = hashPassword(password);
  assert.notEqual(first, second);
  assert.match(first, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(verifyPassword(password, first), true);
  assert.equal(verifyPassword('wrong-password', first), false);
  assert.equal(verifyPassword(password, 'garbage'), false);
});

test('login returns tokens and private routes require a valid access token', async () => {
  const { app } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    assert.equal(login.statusCode, 200);
    const body = login.json();
    assert.ok(body.accessToken);
    assert.match(body.refreshToken, /^[0-9a-f]{64}$/);
    assert.deepEqual(body.user, { id: body.user.id, name: 'Operador', email: 'operator@example.com' });
    assert.equal(JSON.stringify(body).includes('scrypt$'), false);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me' })).statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: 'Bearer invalid' } })).statusCode, 401);
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${body.accessToken}` } });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().email, 'operator@example.com');
  } finally { await app.close(); }
});

test('invalid credentials and malformed payloads are rejected uniformly', async () => {
  const { app } = setup();
  try {
    for (const payload of [
      { email: 'operator@example.com', password: 'wrong-password' },
      { email: 'absent@example.com', password },
      { email: 'not-an-email', password },
      { email: 'operator@example.com' }
    ]) {
      const response = await app.inject({ method: 'POST', url: '/api/auth/login', payload });
      assert.equal(response.statusCode, payload.email === 'not-an-email' || !payload.password ? 400 : 401);
      assert.equal(response.body.includes('scrypt$'), false);
    }
  } finally { await app.close(); }
});

test('refresh tokens rotate once and reuse revokes the family', async () => {
  const { app } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const first = login.json().refreshToken;
    const refreshed = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: first } });
    assert.equal(refreshed.statusCode, 200);
    const second = refreshed.json().refreshToken;
    assert.notEqual(second, first);
    const reuse = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: first } });
    assert.equal(reuse.statusCode, 401);
    const afterFamilyRevoke = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: second } });
    assert.equal(afterFamilyRevoke.statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: 'f'.repeat(64) } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: 'short' } })).statusCode, 400);
  } finally { await app.close(); }
});

test('logout revokes a refresh token and expired tokens stay unusable', async () => {
  const { app, db, id } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const token = login.json().refreshToken;
    assert.deepEqual((await app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: token } })).json(), { success: true });
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: token } })).statusCode, 401);
    const expired = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const expiredToken = expired.json().refreshToken;
    db.prepare('UPDATE refresh_tokens SET expires_at = ? WHERE user_id = ?').run('2000-01-01T00:00:00.000Z', id);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: expiredToken } })).statusCode, 401);
  } finally { await app.close(); }
});
