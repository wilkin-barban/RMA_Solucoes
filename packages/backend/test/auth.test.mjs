import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { hashPassword, verifyPassword } from '../src/auth.js';
import { buildApp } from '../src/app.js';
import { totpCode } from '../src/services/totp.js';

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
    assert.deepEqual(body.user, { id: body.user.id, name: 'Operador', email: 'operator@example.com', mfaEnabled: false });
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

test('profile update requires the current password when the access email changes', async () => {
  const { app, db } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const headers = { authorization: `Bearer ${login.json().accessToken}` };
    const nameOnly = await app.inject({ method: 'PUT', url: '/api/auth/me', headers, payload: { name: 'Ronaldo Mendes', email: 'operator@example.com' } });
    assert.equal(nameOnly.statusCode, 200);
    assert.equal(nameOnly.json().name, 'Ronaldo Mendes');
    const withoutPassword = await app.inject({ method: 'PUT', url: '/api/auth/me', headers, payload: { name: 'Ronaldo Mendes', email: 'novo@example.com' } });
    assert.equal(withoutPassword.statusCode, 400);
    assert.equal(withoutPassword.json().error, 'invalid_current_password');
    const changed = await app.inject({ method: 'PUT', url: '/api/auth/me', headers, payload: { name: 'Ronaldo Mendes', email: 'Novo@Example.com', currentPassword: password } });
    assert.equal(changed.statusCode, 200);
    assert.equal(changed.json().email, 'novo@example.com');
    assert.equal(changed.json().sessionsRevoked, true);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: login.json().refreshToken } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'NOVO@example.com', password } })).statusCode, 200);
  } finally { await app.close(); }
});

test('profile update rejects an email already used by another operator', async () => {
  const { app, db } = setup();
  try {
    db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), 'other@example.com', 'Outro', hashPassword(password), new Date().toISOString());
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const response = await app.inject({ method: 'PUT', url: '/api/auth/me', headers: { authorization: `Bearer ${login.json().accessToken}` }, payload: { name: 'Operador', email: 'other@example.com', currentPassword: password } });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, 'email_in_use');
  } finally { await app.close(); }
});

test('password change verifies the current password and revokes refresh sessions', async () => {
  const { app, db, id } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const secondLogin = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const headers = { authorization: `Bearer ${login.json().accessToken}` };
    const wrong = await app.inject({ method: 'PUT', url: '/api/auth/me/password', headers, payload: { currentPassword: 'wrong-password', newPassword: 'new-password-123' } });
    assert.equal(wrong.statusCode, 400);
    assert.equal(wrong.json().error, 'invalid_current_password');
    const same = await app.inject({ method: 'PUT', url: '/api/auth/me/password', headers, payload: { currentPassword: password, newPassword: password } });
    assert.equal(same.statusCode, 409);
    const changed = await app.inject({ method: 'PUT', url: '/api/auth/me/password', headers, payload: { currentPassword: password, newPassword: 'new-password-123' } });
    assert.equal(changed.statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: login.json().refreshToken } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: secondLogin.json().refreshToken } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password: 'new-password-123' } })).statusCode, 200);
    assert.equal(verifyPassword('new-password-123', db.prepare('SELECT password_hash FROM users WHERE id = ?').get(id).password_hash), true);
  } finally { await app.close(); }
});

test('profile and password updates require a session', async () => {
  const { app } = setup();
  try {
    assert.equal((await app.inject({ method: 'PUT', url: '/api/auth/me', payload: { name: 'X', email: 'x@example.com' } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'PUT', url: '/api/auth/me/password', payload: { currentPassword: password, newPassword: 'new-password-123' } })).statusCode, 401);
  } finally { await app.close(); }
});

test('a legacy uppercase email can save a name-only change without the password', async () => {
  const { app, db } = setup();
  try {
    db.prepare('UPDATE users SET email = ? WHERE email = ?').run('Operator@Example.com', 'operator@example.com');
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const response = await app.inject({ method: 'PUT', url: '/api/auth/me', headers: { authorization: `Bearer ${login.json().accessToken}` }, payload: { name: 'Ronaldo Mendes', email: 'Operator@Example.com' } });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().email, 'operator@example.com');
    assert.equal(db.prepare('SELECT name FROM users WHERE email = ?').get('operator@example.com').name, 'Ronaldo Mendes');
  } finally { await app.close(); }
});


test('login rate limiting blocks repeated failures without blocking a clean session', async () => {
  const { app, db } = setup();
  try {
    for (let index = 0; index < 5; index += 1) {
      assert.equal((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password: 'wrong-password' } })).statusCode, 401);
    }
    const blocked = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.json().error, 'too_many_requests');
    assert.ok(Number(blocked.headers['retry-after']) > 0);
    assert.equal(db.prepare("SELECT count(*) AS n FROM audit_events WHERE action = 'auth.login_failed'").get().n, 5);
  } finally { await app.close(); }
});

test('MFA is optional and login requires a valid TOTP when enabled', async () => {
  const { app } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const headers = { authorization: `Bearer ${login.json().accessToken}` };
    const setup = await app.inject({ method: 'POST', url: '/api/auth/mfa/setup', headers });
    assert.equal(setup.statusCode, 200);
    assert.match(setup.json().secret, /^[A-Z2-7]+$/);
    assert.match(setup.json().otpauth, /^otpauth:\/\/totp\//);
    const code = totpCode(setup.json().secret);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/mfa/enable', headers, payload: { code } })).statusCode, 200);
    const challenged = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    assert.equal(challenged.statusCode, 200);
    assert.equal(challenged.json().mfaRequired, true);
    assert.ok(challenged.json().mfaToken);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${challenged.json().mfaToken}` } })).statusCode, 401);
    const validCodes = new Set([-1, 0, 1].map(offset => totpCode(setup.json().secret, { timestamp: Date.now() + offset * 30_000 })));
    const invalidCode = Array.from({ length: 10 }, (_, n) => String(n).repeat(6)).find(candidate => !validCodes.has(candidate));
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/login/mfa', payload: { mfaToken: challenged.json().mfaToken, code: invalidCode } })).statusCode, 401);
    const verified = await app.inject({ method: 'POST', url: '/api/auth/login/mfa', payload: { mfaToken: challenged.json().mfaToken, code: totpCode(setup.json().secret) } });
    assert.equal(verified.statusCode, 200);
    assert.ok(verified.json().accessToken);
    assert.equal(verified.json().user.mfaEnabled, true);
  } finally { await app.close(); }
});

test('MFA recovery codes are hashed, one-time and can recover, regenerate and disable MFA', async () => {
  const { app, db } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const headers = { authorization: `Bearer ${login.json().accessToken}` };
    const setup = await app.inject({ method: 'POST', url: '/api/auth/mfa/setup', headers });
    const secret = setup.json().secret;
    const enabled = await app.inject({ method: 'POST', url: '/api/auth/mfa/enable', headers, payload: { code: totpCode(secret) } });
    assert.equal(enabled.statusCode, 200);
    assert.equal(enabled.json().recoveryCodes.length, 10);
    for (const code of enabled.json().recoveryCodes) assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}(-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}){2}$/);
    assert.equal(new Set(enabled.json().recoveryCodes).size, 10);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers })).statusCode, 401);
    const stored = db.prepare('SELECT code_hash FROM mfa_recovery_codes WHERE user_id = ? LIMIT 1').get(login.json().user.id);
    assert.match(stored.code_hash, /^[a-f0-9]{64}$/);
    assert.ok(!enabled.json().recoveryCodes.some(code => stored.code_hash === code || stored.code_hash === code.replaceAll('-', '')));

    const challenge = async () => (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } })).json();
    const recovery = (mfaToken, code) => app.inject({ method: 'POST', url: '/api/auth/login/recovery', payload: { mfaToken, code } });

    const firstChallenge = await challenge();
    assert.equal((await recovery(firstChallenge.mfaToken, 'invalid')).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/login/mfa', payload: { mfaToken: firstChallenge.mfaToken, code: enabled.json().recoveryCodes[0] } })).statusCode, 400);
    const recovered = await recovery(firstChallenge.mfaToken, enabled.json().recoveryCodes[0]);
    assert.equal(recovered.statusCode, 200);
    assert.ok(recovered.json().accessToken);
    const reuseChallenge = await challenge();
    assert.equal((await recovery(reuseChallenge.mfaToken, enabled.json().recoveryCodes[0])).statusCode, 401);
    const secondChallenge = await challenge();
    assert.equal((await recovery(secondChallenge.mfaToken, enabled.json().recoveryCodes[1])).statusCode, 200);

    const regenerated = await app.inject({ method: 'POST', url: '/api/auth/mfa/recovery-codes', headers: { authorization: `Bearer ${(await challenge()).mfaToken}` } });
    assert.equal(regenerated.statusCode, 401);
    for (const url of ['/api/auth/mfa/recovery-codes', '/api/auth/mfa/disable']) {
      const bad = await app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${recovered.json().accessToken}` }, payload: { password: 'wrong-password', code: totpCode(secret) } });
      assert.equal(bad.statusCode, 400);
      assert.equal(bad.json().error, 'invalid_mfa_credentials');
    }
    const regenerate = await app.inject({ method: 'POST', url: '/api/auth/mfa/recovery-codes', headers: { authorization: `Bearer ${recovered.json().accessToken}` }, payload: { password, code: totpCode(secret) } });
    assert.equal(regenerate.statusCode, 200);
    assert.equal(regenerate.json().recoveryCodes.length, 10);
    assert.ok(regenerate.json().recoveryCodes.every(code => !enabled.json().recoveryCodes.includes(code)));
    const pendingChallenge = await challenge();
    assert.equal((await recovery(pendingChallenge.mfaToken, regenerate.json().recoveryCodes[0])).statusCode, 401);
    const oldChallenge = await challenge();
    assert.equal((await recovery(oldChallenge.mfaToken, enabled.json().recoveryCodes[2])).statusCode, 200);
    const confirmHeaders = { authorization: `Bearer ${recovered.json().accessToken}` };
    const confirmPayload = { confirmationToken: regenerate.json().confirmationToken };
    const pendingPayload = { confirmationToken: app.jwt.sign(app.jwt.decode(confirmPayload.confirmationToken), { expiresIn: '-1s' }) };
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/mfa/recovery-codes/confirm', headers: confirmHeaders, payload: pendingPayload })).statusCode, 400);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/mfa/recovery-codes/confirm', headers: confirmHeaders, payload: confirmPayload })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/mfa/recovery-codes/confirm', headers: confirmHeaders, payload: confirmPayload })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/mfa/recovery-codes/confirm', headers: confirmHeaders, payload: pendingPayload })).statusCode, 200);
    assert.equal((await recovery((await challenge()).mfaToken, enabled.json().recoveryCodes[3])).statusCode, 401);
    const newChallenge = await challenge();
    assert.equal((await recovery(newChallenge.mfaToken, regenerate.json().recoveryCodes[0])).statusCode, 200);

    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${recovered.json().accessToken}` } })).statusCode, 200);
    const disable = await app.inject({ method: 'POST', url: '/api/auth/mfa/disable', headers: { authorization: `Bearer ${(await challenge()).mfaToken}` } });
    assert.equal(disable.statusCode, 401);
    const disableWithRecovery = await app.inject({ method: 'POST', url: '/api/auth/mfa/disable', headers: { authorization: `Bearer ${recovered.json().accessToken}` }, payload: { password, code: regenerate.json().recoveryCodes[1] } });
    assert.equal(disableWithRecovery.statusCode, 200);
    assert.equal(db.prepare('SELECT count(*) AS n FROM mfa_recovery_codes').get().n, 0);
    const direct = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    assert.equal(direct.statusCode, 200);
    assert.equal(direct.json().mfaRequired, undefined);
  } finally { await app.close(); }
});

test('persistent login limits survive pressure without denying new keys', async () => {
  const { app, db } = setup();
  try {
    const login = email => app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password } });
    for (let i = 0; i < 5; i++) assert.equal((await login('limited@example.com')).statusCode, 401);
    for (let i = 0; i < 5001; i++) assert.equal((await login(`unknown${i}@example.com`)).statusCode, 401);
    assert.equal((await login('limited@example.com')).statusCode, 429);
    assert.equal((await login('fresh@example.com')).statusCode, 401);
    assert.equal(db.prepare("SELECT count(*) AS n FROM rate_limits WHERE key_hash LIKE '%@%'").get().n, 0);
  } finally { await app.close(); }
});

test('valid refresh survives a saturated shared IP and reuse revokes the family', async () => {
  const { app } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const token = login.json().refreshToken;
    const refresh = refreshToken => app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.1', payload: { refreshToken } });
    for (let i = 0; i < 120; i++) assert.equal((await refresh('f'.repeat(64))).statusCode, 401);
    assert.equal((await refresh('f'.repeat(64))).statusCode, 429);
    const valid = await refresh(token);
    assert.equal(valid.statusCode, 200);
    assert.equal((await refresh(token)).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.2', payload: { refreshToken: valid.json().refreshToken } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.3', payload: { refreshToken: token } })).statusCode, 401);
    const freshLogin = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const freshRefresh = await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.4', payload: { refreshToken: freshLogin.json().refreshToken } });
    assert.equal(freshRefresh.statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.5', payload: { refreshToken: token } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.6', payload: { refreshToken: freshRefresh.json().refreshToken } })).statusCode, 200);
  } finally { await app.close(); }
});

test('recovery login shares the MFA rate limit', async () => {
  const { app } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const headers = { authorization: `Bearer ${login.json().accessToken}` };
    const setupResponse = await app.inject({ method: 'POST', url: '/api/auth/mfa/setup', headers });
    await app.inject({ method: 'POST', url: '/api/auth/mfa/enable', headers, payload: { code: totpCode(setupResponse.json().secret) } });
    const challenge = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    for (let i = 0; i < 5; i++) {
      const response = await app.inject({ method: 'POST', url: '/api/auth/login/recovery', payload: { mfaToken: challenge.json().mfaToken, code: 'invalid' } });
      assert.equal(response.statusCode, 401);
      assert.equal(response.json().error, 'invalid_recovery_code');
    }
    const blocked = await app.inject({ method: 'POST', url: '/api/auth/login/recovery', payload: { mfaToken: challenge.json().mfaToken, code: 'invalid' } });
    assert.equal(blocked.statusCode, 429);
    assert.ok(Number(blocked.headers['retry-after']) > 0);
  } finally { await app.close(); }
});

test('expired revoked refresh token still triggers family reuse detection', async () => {
  const { app, db } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const token = login.json().refreshToken;
    const row = db.prepare('SELECT id FROM refresh_tokens').get();
    db.prepare('UPDATE refresh_tokens SET expires_at = ?, revoked_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z', row.id);
    const expiredReuse = await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.10', payload: { refreshToken: token } });
    assert.equal(expiredReuse.statusCode, 401);
    const freshLogin = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const freshRefresh = await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.11', payload: { refreshToken: freshLogin.json().refreshToken } });
    assert.equal(freshRefresh.statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.12', payload: { refreshToken: token } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.13', payload: { refreshToken: freshRefresh.json().refreshToken } })).statusCode, 200);
  } finally { await app.close(); }
});

test('sessions expire after eight hours even when the refresh token has not expired', async () => {
  const { app, db, id } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const token = login.json().refreshToken;
    const row = db.prepare('SELECT id FROM refresh_tokens').get();
    const old = new Date(Date.now() - 9 * 3_600_000).toISOString();
    db.prepare('UPDATE refresh_tokens SET session_started_at = ?, created_at = ? WHERE id = ?').run(old, old, row.id);
    const refreshed = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: token } });
    assert.equal(refreshed.statusCode, 401);
    assert.equal(refreshed.json().error, 'session_expired');
    const expiredAccess = app.jwt.sign({ sub: id, ver: 0, sst: Date.now() - 9 * 3_600_000 }, { expiresIn: '15m' });
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${expiredAccess}` } })).statusCode, 401);
  } finally { await app.close(); }
});
