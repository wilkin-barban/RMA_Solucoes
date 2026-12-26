import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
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
    // The pressure arrives from many addresses: this test guards that limiter storage under
    // load never denies a fresh key, not that one address may try without limit — the
    // per-address cap has its own coverage in auth-login-limits.test.mjs.
    for (let i = 0; i < 5001; i++) assert.equal((await app.inject({ method: 'POST', url: '/api/auth/login', remoteAddress: `198.51.100.${i % 250}`, payload: { email: `unknown${i}@example.com`, password } })).statusCode, 401);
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
    // The fixture states both conditions at once: retired and past its own expiry, without a
    // deliberate reason. Expiry must not pre-empt the classification of a retired presentation, so
    // this row is the only evidence the reuse policy can act on.
    const retired = db.prepare('SELECT revoked_at, revoked_reason, reuse_detected_at FROM refresh_tokens WHERE id = ?').get(row.id);
    assert.ok(retired.revoked_at, 'the fixture presents a retired token');
    assert.equal(retired.revoked_reason, null, 'a rotated-retired row is not a deliberate revocation');
    assert.equal(retired.reuse_detected_at, null, 'the fixture starts without reuse evidence');
    const expiredReuse = await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.10', payload: { refreshToken: token } });
    assert.equal(expiredReuse.statusCode, 401);
    assert.equal(expiredReuse.json().error, 'invalid_refresh_token');
    assert.equal(expiredReuse.json().refreshToken, undefined, 'a refused presentation never answers with a successor');
    // The expired presentation reached the existing reuse policy instead of being answered as an
    // unknown token: the refusal is classified, so the theft evidence is recorded on the row.
    const evidence = db.prepare('SELECT reuse_detected_at FROM refresh_tokens WHERE id = ?').get(row.id).reuse_detected_at;
    assert.ok(evidence, 'a retired token is still classified as reuse when it is also expired');
    const freshLogin = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const freshRefresh = await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.11', payload: { refreshToken: freshLogin.json().refreshToken } });
    assert.equal(freshRefresh.statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', remoteAddress: '192.0.2.12', payload: { refreshToken: token } })).statusCode, 401);
    // The family revocation is bounded to the instant it was detected: the evidence is not rewritten,
    // so the session created afterwards survives the repeat presentation.
    assert.equal(db.prepare('SELECT reuse_detected_at FROM refresh_tokens WHERE id = ?').get(row.id).reuse_detected_at, evidence, 'a repeat presentation keeps the same evidence');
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

test('the eight-hour cap ends every token of the session, so no tab can revive it', async () => {
  const { app, db, id } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const first = login.json().refreshToken;
    const rotated = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: first } });
    assert.equal(rotated.statusCode, 200);
    const second = rotated.json().refreshToken;
    // Both tokens belong to the session that started at login; the cap is measured from that start.
    const old = new Date(Date.now() - 9 * 3_600_000).toISOString();
    db.prepare('UPDATE refresh_tokens SET session_started_at = ?, created_at = ? WHERE user_id = ?').run(old, old, id);
    const capped = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: second } });
    assert.equal(capped.statusCode, 401);
    assert.equal(capped.json().error, 'session_expired');
    // The token a second tab still holds in memory is dead as well: the cap revokes the family.
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: first } })).statusCode, 401);
    // Only signing in again starts a fresh eight-hour session.
    const fresh = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    assert.equal(fresh.statusCode, 200);
    assert.ok(Date.parse(fresh.json().sessionExpiresAt) > Date.now() + 7 * 3_600_000, 'the new session carries its own cap');
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: fresh.json().refreshToken } })).statusCode, 200);
  } finally { await app.close(); }
});

test('a valid session refused by the refresh limiter answers 429 instead of ending the session', async () => {
  const { app, db } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    let token = login.json().refreshToken;
    for (let index = 0; index < 60; index += 1) {
      const response = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: token } });
      assert.equal(response.statusCode, 200);
      token = response.json().refreshToken;
    }
    const limited = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: token } });
    assert.equal(limited.statusCode, 429);
    assert.equal(limited.json().error, 'too_many_requests');
    assert.ok(Number(limited.headers['retry-after']) > 0, 'the refusal says when to retry');
    const stored = db.prepare('SELECT revoked_at FROM refresh_tokens WHERE token_hash = ?').get(createHash('sha256').update(token).digest('hex'));
    assert.equal(stored.revoked_at, null, 'a temporary refusal revokes nothing');
    // One minute later the very same session still renews: the refusal was never a verdict.
    db.prepare("DELETE FROM rate_limits WHERE scope = 'refresh-user'").run();
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: token } })).statusCode, 200);
  } finally { await app.close(); }
});

test('an expired session retires its token without authorising a rotation', async () => {
  const { app, db, id } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const token = login.json().refreshToken;
    const old = new Date(Date.now() - 9 * 3_600_000).toISOString();
    db.prepare('UPDATE refresh_tokens SET session_started_at = ?, created_at = ? WHERE user_id = ?').run(old, old, id);
    db.prepare("DELETE FROM rate_limits").run();
    const capped = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: token } });
    assert.equal(capped.statusCode, 401);
    assert.equal(capped.json().error, 'session_expired');
    assert.equal(capped.json().refreshToken, undefined, 'a failed retirement never answers with a successor');
    assert.equal(capped.json().accessToken, undefined, 'a failed retirement never answers with an access token');
    const row = db.prepare('SELECT revoked_at FROM refresh_tokens WHERE token_hash = ?').get(createHash('sha256').update(token).digest('hex'));
    assert.ok(row.revoked_at, 'the capped token is retired for every tab');
    // The retirement stays idempotent: every further presentation is the same definitive refusal.
    db.prepare("DELETE FROM rate_limits").run();
    const again = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: token } });
    assert.equal(again.statusCode, 401);
    assert.equal(again.json().error, 'invalid_refresh_token');
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: 'f'.repeat(64) } })).statusCode, 401, 'an unknown token keeps its own rejection');
  } finally { await app.close(); }
});

test('a rejected rotation leaves no live successor and keeps the existing rejection semantics', async () => {
  const { app } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const first = login.json().refreshToken;
    const rotated = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: first } });
    assert.equal(rotated.statusCode, 200);
    const second = rotated.json().refreshToken;
    // The presentation that is refused is the retired one, and the refusal is the same 401 the
    // legacy endpoint always answered: no successor travels with it.
    const reuse = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: first } });
    assert.equal(reuse.statusCode, 401);
    assert.deepEqual(reuse.json(), { error: 'invalid_refresh_token' });
    const family = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: second } });
    assert.equal(family.statusCode, 401);
    assert.deepEqual(family.json(), { error: 'invalid_refresh_token' });
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: second } })).statusCode, 401, 'a revoked successor never becomes usable');
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: 'short' } })).statusCode, 400, 'a malformed request is still a 400');
  } finally { await app.close(); }
});

test('a retirement that fails commits no successor and answers no token', async () => {
  const { db, id } = setup();
  // A deterministic stand-in for the database refusing the write: the OPEN statement fails before
  // the guarded retirement can run, which is the only way a successor could outlive the refusal.
  const app = buildApp({ db, config });
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const token = login.json().refreshToken;
    const before = db.prepare('SELECT count(*) AS n FROM refresh_tokens').get().n;
    db.exec(`CREATE TRIGGER refuse_refresh_insert BEFORE INSERT ON refresh_tokens
      BEGIN SELECT RAISE(ABORT, 'retirement_unavailable'); END`);
    db.prepare("DELETE FROM rate_limits").run();
    const failed = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: token } });
    assert.equal(failed.statusCode, 500, 'a retirement the database refused is not reported as a rotation');
    assert.equal(failed.json().refreshToken, undefined, 'no successor travels with a failed retirement');
    assert.equal(failed.json().accessToken, undefined, 'no access token travels with a failed retirement');
    assert.equal(db.prepare('SELECT count(*) AS n FROM refresh_tokens').get().n, before, 'no successor row was left behind');
    const row = db.prepare('SELECT revoked_at, replaced_by FROM refresh_tokens WHERE token_hash = ?').get(createHash('sha256').update(token).digest('hex'));
    assert.deepEqual([row.revoked_at, row.replaced_by], [null, null], 'the presented token is untouched, so the session is not destroyed by a refusal');
    db.exec('DROP TRIGGER refuse_refresh_insert');
    db.prepare("DELETE FROM rate_limits").run();
    const recovered = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: token } });
    assert.equal(recovered.statusCode, 200, 'the same session still rotates once the database accepts writes');
    assert.match(recovered.json().refreshToken, /^[0-9a-f]{64}$/);
    assert.equal(recovered.json().refreshToken === token, false, 'the successor is a new credential');
  } finally { await app.close(); }
});

test('a retirement the storage ignores leaves no successor behind', async () => {
  const { db, app } = setup();
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const token = login.json().refreshToken;
    const before = db.prepare('SELECT count(*) AS n FROM refresh_tokens').get().n;
    // Deterministic stand-in for a retirement that did not happen: the rotation UPDATE is ignored, so
    // the presented token stays live. Nothing about the request is malformed; only the write is lost.
    db.exec(`CREATE TRIGGER ignore_refresh_retirement BEFORE UPDATE ON refresh_tokens
      WHEN NEW.revoked_at IS NOT NULL AND NEW.replaced_by IS NOT NULL
      BEGIN SELECT RAISE(IGNORE); END`);
    db.prepare('DELETE FROM rate_limits').run();
    const refused = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: token } });
    assert.equal(refused.statusCode, 401, 'a rotation whose retirement did not happen is refused');
    assert.equal(refused.json().error, 'invalid_refresh_token', 'the answer is the legacy rejection, never a new pair');
    assert.equal(refused.json().refreshToken, undefined, 'no successor is returned when the retirement failed');
    assert.equal(refused.json().accessToken, undefined, 'no access token is returned when the retirement failed');
    assert.equal(db.prepare('SELECT count(*) AS n FROM refresh_tokens').get().n, before, 'no successor row was committed');
  } finally { await app.close(); }
});
