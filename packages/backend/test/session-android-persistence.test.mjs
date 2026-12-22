import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { buildApp } from '../src/app.js';
import { config as helpersConfig } from './helpers.mjs';

// Remediation round 2 (22/12/2026): an Android session must survive past the web
// panel's absolute session cap. The phone is personal: once signed in, the app
// stays signed in — governed by the rotating 30-day refresh token — and only a
// credential change (senha or e-mail, both via auth_version), a deliberate
// revocation or 30 days of disuse ends it. Web sessions keep the cap untouched.
const config = helpersConfig;
const password = 'integration-password';
const now = new Date().toISOString();
const claims = token => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
const HOUR = 3_600_000;
const DAY = 86_400_000;

async function setup() {
  const db = openDatabase(':memory:');
  const userId = randomUUID();
  db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(userId, 'op@example.com', 'Operador', hashPassword(password), now);
  const app = buildApp({ db, config });
  const login = (payload = {}) => app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'op@example.com', password, ...payload } });
  const refresh = refreshToken => app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken } });
  return { db, app, userId, login, refresh };
}

// Age one session in place: its whole refresh chain suddenly started `msAgo` ago,
// exactly what a phone used for a working day looks like to the server.
const ageSession = (db, sessionId, msAgo) => db.prepare('UPDATE refresh_tokens SET session_started_at = ? WHERE session_id = ?')
  .run(new Date(Date.now() - msAgo).toISOString(), sessionId);

test('an android login reports the refresh expiry, a web login the session cap', async () => {
  const { app, login } = await setup();
  const android = await login({ client: 'android', deviceName: 'Pixel 8' });
  assert.equal(android.statusCode, 200);
  const androidExpiry = Date.parse(android.json().sessionExpiresAt);
  assert.ok(androidExpiry > Date.now() + 29 * DAY && androidExpiry < Date.now() + 31 * DAY,
    'the android session bound is the 30-day refresh token, not the 8 h cap');

  const web = await login();
  assert.equal(web.statusCode, 200);
  const webExpiry = Date.parse(web.json().sessionExpiresAt);
  assert.ok(Math.abs(webExpiry - (Date.now() + config.sessionHours * HOUR)) < 5 * 60_000,
    'the web session bound stays the absolute cap from login');
  await app.close();
});

test('an android session refreshes past the absolute cap and the family survives', async () => {
  const { db, app, login, refresh } = await setup();
  const web = await login();
  const android = await login({ client: 'android', deviceName: 'Pixel 8' });
  const androidSid = claims(android.json().accessToken).sid;
  ageSession(db, androidSid, 9 * HOUR);

  const rotated = await refresh(android.json().refreshToken);
  assert.equal(rotated.statusCode, 200, rotated.body);
  assert.equal(claims(rotated.json().accessToken).origin, 'android');
  assert.ok(Date.now() - claims(rotated.json().accessToken).sst >= 9 * HOUR,
    'the rotated access token still carries the original session start');
  const expiry = Date.parse(rotated.json().sessionExpiresAt);
  assert.ok(expiry > Date.now() + 29 * DAY, 'the refresh answers the refresh expiry for android');

  // The cap used to revoke EVERY session of the user at this point, the web one
  // included. It must still rotate.
  const webRotated = await refresh(web.json().refreshToken);
  assert.equal(webRotated.statusCode, 200, 'the web session of the same user was not revoked');
  await app.close();
});

test('a web session still hits the absolute cap at refresh', async () => {
  const { db, app, login, refresh } = await setup();
  const web = await login();
  ageSession(db, claims(web.json().accessToken).sid, 9 * HOUR);
  const refused = await refresh(web.json().refreshToken);
  assert.equal(refused.statusCode, 401);
  assert.equal(refused.json().error, 'session_expired');
  await app.close();
});

test('an android access token past the cap still authenticates; a web one expires', async () => {
  const { db, app, login, refresh } = await setup();
  const android = await login({ client: 'android', deviceName: 'Pixel 8' });
  ageSession(db, claims(android.json().accessToken).sid, 9 * HOUR);
  const rotated = await refresh(android.json().refreshToken);
  assert.equal(rotated.statusCode, 200, rotated.body);
  // This access token was born nine hours after its session started: only the
  // per-request cap could refuse it, and for android it no longer applies.
  const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${rotated.json().accessToken}` } });
  assert.equal(me.statusCode, 200, me.body);
  assert.ok(Date.parse(me.json().sessionExpiresAt) > Date.now() + 29 * DAY,
    '/me reports the android session’s real refresh expiry');

  const web = await login();
  const webSid = claims(web.json().accessToken).sid;
  const staleWeb = app.jwt.sign(
    { sub: claims(web.json().accessToken).sub, email: 'op@example.com', ver: 0, sst: Date.now() - 9 * HOUR, sid: webSid, origin: 'web' },
    { expiresIn: '15m' },
  );
  const refused = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${staleWeb}` } });
  assert.equal(refused.statusCode, 401);
  assert.equal(refused.json().error, 'session_expired');
  await app.close();
});

test('the session list keeps an aged android session and drops an aged web one', async () => {
  const { db, app, login } = await setup();
  const web = await login();
  const android = await login({ client: 'android', deviceName: 'Pixel 8' });
  ageSession(db, claims(web.json().accessToken).sid, 9 * HOUR);
  ageSession(db, claims(android.json().accessToken).sid, 9 * HOUR);

  const response = await app.inject({ method: 'GET', url: '/api/auth/sessions', headers: { authorization: `Bearer ${android.json().accessToken}` } });
  assert.equal(response.statusCode, 200, response.body);
  const sessions = response.json().sessions;
  assert.equal(sessions.length, 1, 'only the android session is still listed');
  assert.equal(sessions[0].clientOrigin, 'android');
  assert.equal(sessions[0].current, true);
  assert.ok(Date.parse(sessions[0].expiresAt) > Date.now() + 29 * DAY,
    'the listed expiry is the refresh chain’s, not the cap’s');
  await app.close();
});

test('changing the password still ends the android session at once', async () => {
  const { app, login, refresh } = await setup();
  const android = await login({ client: 'android', deviceName: 'Pixel 8' });
  const headers = { authorization: `Bearer ${android.json().accessToken}` };
  const changed = await app.inject({
    method: 'PUT', url: '/api/auth/me/password', headers,
    payload: { currentPassword: password, newPassword: 'new-integration-password' },
  });
  assert.equal(changed.statusCode, 200, changed.body);

  const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers });
  assert.equal(me.statusCode, 401, 'the old access token dies with the auth_version bump');
  const rotated = await refresh(android.json().refreshToken);
  assert.equal(rotated.statusCode, 401, 'the android refresh token was revoked with the family');
  await app.close();
});
