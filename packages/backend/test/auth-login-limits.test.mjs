import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { buildApp } from '../src/app.js';

const config = loadConfig({ JWT_SECRET: 'test-secret-that-is-long-enough-for-auth-limits' });
const password = 'correct-horse-battery';
const email = 'operator@example.com';

// The production chain is client -> portfolio-nginx -> web nginx -> API. Both nginx hops append
// to X-Forwarded-For, so a request reaching the API carries "<client>, <portfolio-nginx>" and its
// socket peer is the web container. These constants reproduce that exact shape: the API must read
// the client address from the entry its own edge appended, never from client-supplied prefixes.
const WEB_PEER = '172.30.0.2';
const EDGE = '172.19.0.2';
const fromClient = clientIp => ({ remoteAddress: WEB_PEER, headers: { 'x-forwarded-for': `${clientIp}, ${EDGE}` } });
const fromClientForged = (clientIp, forgedPrefix) => ({ remoteAddress: WEB_PEER, headers: { 'x-forwarded-for': `${forgedPrefix}, ${clientIp}, ${EDGE}` } });

function setup() {
  const db = openDatabase(':memory:');
  db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(randomUUID(), email, 'Operador', hashPassword(password), new Date().toISOString());
  const app = buildApp({ db, config });
  return { db, app };
}

const login = (app, origin, candidate = password, targetEmail = email) =>
  app.inject({ method: 'POST', url: '/api/auth/login', ...origin, payload: { email: targetEmail, password: candidate } });

test('an attacker IP locks only itself out: the operator still logs in from another address', async () => {
  const { app } = setup();
  try {
    const attacker = fromClient('203.0.113.10');
    for (let index = 0; index < 5; index += 1) {
      assert.equal((await login(app, attacker, 'wrong-password')).statusCode, 401);
    }
    // The pair (account, attacker IP) is exhausted: even the right password is refused there.
    const blocked = await login(app, attacker);
    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.json().error, 'too_many_requests');
    // The same account from any other address keeps its own budget and gets in immediately.
    assert.equal((await login(app, fromClient('203.0.113.11'))).statusCode, 200);
    // A forged X-Forwarded-For prefix does not move the operator to a different identity either:
    // the address the edge appended is what counts, not what the client claims.
    assert.equal((await login(app, fromClientForged('203.0.113.12', '198.51.100.99'))).statusCode, 200);
    // And the attacker cannot launder its exhausted budget by claiming the operator's address.
    assert.equal((await login(app, fromClientForged('203.0.113.10', '203.0.113.11'))).statusCode, 429);
  } finally { await app.close(); }
});

test('a successful login resets the pair budget for that address', async () => {
  const { app } = setup();
  try {
    const home = fromClient('203.0.113.20');
    for (let index = 0; index < 4; index += 1) assert.equal((await login(app, home, 'wrong-password')).statusCode, 401);
    assert.equal((await login(app, home)).statusCode, 200);
    for (let index = 0; index < 4; index += 1) assert.equal((await login(app, home, 'wrong-password')).statusCode, 401);
    assert.equal((await login(app, home)).statusCode, 200);
  } finally { await app.close(); }
});

test('one address cannot spray attempts across accounts without hitting the per-IP cap', async () => {
  const { app } = setup();
  try {
    const sprayer = fromClient('203.0.113.30');
    // 30 failed attempts from one address, each against a different account, so no
    // per-account pair limit ever trips: the per-IP failure cap has to stop the spray.
    for (let index = 0; index < 30; index += 1) {
      assert.equal((await login(app, sprayer, 'wrong-password', `target${index}@example.com`)).statusCode, 401);
    }
    assert.equal((await login(app, sprayer, 'wrong-password', 'another@example.com')).statusCode, 429);
    // Even the right password waits out the window from the spraying address...
    assert.equal((await login(app, sprayer)).statusCode, 429);
    // ...while the real account still enters at once from any other address.
    assert.equal((await login(app, fromClient('203.0.113.31'))).statusCode, 200);
  } finally { await app.close(); }
});

test('successful logins never consume the per-IP budget', async () => {
  const { app } = setup();
  try {
    const office = fromClient('203.0.113.40');
    // The operator's own address logs in all day (panel, phone, rehearsals): successes
    // must not eat the failure budget that exists to stop guessing.
    for (let index = 0; index < 35; index += 1) {
      assert.equal((await login(app, office)).statusCode, 200);
    }
  } finally { await app.close(); }
});
