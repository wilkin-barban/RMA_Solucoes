import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { buildApp } from '../src/app.js';

const config = loadConfig({ JWT_SECRET: 'test-secret-with-at-least-32-characters!!', ACCESS_TOKEN_TTL: '15m', REFRESH_TOKEN_DAYS: '30' });
const password = 'correct-horse-battery';
const timestamp = () => new Date().toISOString();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function setup() {
  const db = openDatabase(':memory:');
  const createUser = email => {
    const id = randomUUID();
    db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, email, 'Operador', hashPassword(password), timestamp());
    return id;
  };
  const id = createUser('operator@example.com');
  const app = buildApp({ db, config });
  const login = async (email = 'operator@example.com') => {
    const response = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password } });
    assert.equal(response.statusCode, 200, response.body);
    return response.json();
  };
  const refresh = token => app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: token } });
  const bearer = token => ({ authorization: `Bearer ${token}` });
  const sidOf = token => app.jwt.decode(token).sid;
  const sessions = accessToken => app.inject({ method: 'GET', url: '/api/auth/sessions', headers: bearer(accessToken) });
  const revoke = (accessToken, sessionId) => app.inject({ method: 'DELETE', url: `/api/auth/sessions/${sessionId}`, headers: bearer(accessToken) });
  return { db, app, id, createUser, login, refresh, bearer, sidOf, sessions, revoke };
}

test('each login owns a random session id that refresh keeps, even with identical timestamps', async () => {
  const { app, db, id, login, refresh, bearer, sidOf, sessions } = setup();
  try {
    const first = await login();
    const second = await login();
    const firstSid = sidOf(first.accessToken), secondSid = sidOf(second.accessToken);
    assert.match(firstSid, uuid, 'the session id is a random uuid, not a timestamp');
    assert.match(secondSid, uuid);
    assert.notEqual(firstSid, secondSid);

    // Sessions that start in the same instant are still separate sessions: identity never comes
    // from an equal timestamp.
    const shared = new Date(Date.now() - 3_600_000).toISOString();
    db.prepare('UPDATE refresh_tokens SET session_started_at = ?, created_at = ? WHERE user_id = ?').run(shared, shared, id);

    const rotated = await refresh(first.refreshToken);
    assert.equal(rotated.statusCode, 200);
    assert.equal(sidOf(rotated.json().accessToken), firstSid, 'refresh propagates the same session id');
    assert.match(rotated.json().refreshToken, /^[0-9a-f]{64}$/);

    const listed = await sessions(first.accessToken);
    assert.equal(listed.statusCode, 200, listed.body);
    const entries = listed.json().sessions;
    assert.equal(entries.length, 2, 'two sessions that share a timestamp stay two sessions');
    assert.deepEqual(entries.map(entry => entry.id).sort(), [firstSid, secondSid].sort());
    assert.equal(entries.filter(entry => entry.current).length, 1);
    assert.equal(entries.find(entry => entry.current).id, firstSid);
    assert.equal((await sessions(second.accessToken)).json().sessions.find(entry => entry.current).id, secondSid);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/sessions', headers: bearer('not-a-token') })).statusCode, 401);
  } finally { await app.close(); }
});

test('the session list exposes safe metadata only', async () => {
  const { app, login, bearer, sidOf, sessions } = setup();
  try {
    const session = await login();
    const sid = sidOf(session.accessToken);
    const response = await sessions(session.accessToken);
    assert.equal(response.statusCode, 200);
    const [entry] = response.json().sessions;
    assert.deepEqual(Object.keys(entry).sort(), ['clientOrigin', 'current', 'deviceName', 'expiresAt', 'id', 'lastRefreshedAt', 'startedAt']);
    assert.equal(entry.id, sid);
    assert.equal(entry.current, true);
    // Fase 0.2: the origin and declared device joined the safe metadata. A session opened by
    // the web panel (which declares neither) states web and a null device name.
    assert.equal(entry.clientOrigin, 'web');
    assert.equal(entry.deviceName, null);
    assert.ok(Date.parse(entry.startedAt) <= Date.parse(entry.lastRefreshedAt));
    assert.equal(Date.parse(entry.startedAt) + config.sessionHours * 3_600_000, Date.parse(entry.expiresAt));
    const serialized = JSON.stringify(response.json());
    assert.equal(serialized.includes('operator@example.com'), false, 'no account identity is disclosed');
    assert.equal(/[a-f0-9]{64}/.test(serialized), false, 'no refresh token or hash is disclosed');
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/sessions' })).statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/sessions', headers: bearer('not-a-token') })).statusCode, 401);
  } finally { await app.close(); }
});

test('revoking another session ends it immediately and leaves the caller signed in', async () => {
  const { app, login, refresh, bearer, sidOf, sessions, revoke } = setup();
  try {
    const caller = await login();
    const target = await login();
    const targetSid = sidOf(target.accessToken);
    const response = await revoke(caller.accessToken, targetSid);
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), { success: true, current: false });

    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(target.accessToken) })).statusCode, 401, 'the access token dies with its session');
    assert.equal((await refresh(target.refreshToken)).statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(caller.accessToken) })).statusCode, 200);
    assert.equal((await refresh(caller.refreshToken)).statusCode, 200);
    assert.deepEqual((await sessions(caller.accessToken)).json().sessions.map(entry => entry.id), [sidOf(caller.accessToken)]);
  } finally { await app.close(); }
});

test('revoking the caller own session reports current and ends only that session', async () => {
  const { app, login, bearer, sidOf, revoke } = setup();
  try {
    const caller = await login();
    const other = await login();
    const response = await revoke(caller.accessToken, sidOf(caller.accessToken));
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { success: true, current: true });
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(caller.accessToken) })).statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(other.accessToken) })).statusCode, 200);
  } finally { await app.close(); }
});

test('retrying a deliberately revoked token never revokes the other sessions', async () => {
  const { app, db, id, login, refresh, bearer, sidOf, revoke } = setup();
  try {
    const caller = await login();
    const target = await login();
    const rotated = await refresh(target.refreshToken);
    assert.equal(rotated.statusCode, 200);
    const targetSid = sidOf(rotated.json().accessToken);

    assert.equal((await revoke(caller.accessToken, targetSid)).statusCode, 200);
    // The stale rotated token and the live leaf both belong to the revoked session.
    assert.equal((await refresh(target.refreshToken)).statusCode, 401);
    assert.equal((await refresh(rotated.json().refreshToken)).statusCode, 401);
    assert.equal((await refresh(rotated.json().refreshToken)).statusCode, 401);

    const reuse = db.prepare('SELECT count(*) AS n FROM refresh_tokens WHERE user_id = ? AND reuse_detected_at IS NOT NULL').get(id).n;
    assert.equal(reuse, 0, 'a deliberate revocation is not reuse detection');
    assert.equal((await refresh(caller.refreshToken)).statusCode, 200, 'the caller session survives');
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(caller.accessToken) })).statusCode, 200);
  } finally { await app.close(); }
});

test('a foreign or unknown session id is refused and revokes nothing', async () => {
  const { app, createUser, login, refresh, bearer, sidOf, revoke } = setup();
  try {
    const caller = await login();
    createUser('other@example.com');
    const foreign = await login('other@example.com');
    const foreignSid = sidOf(foreign.accessToken);

    const forbidden = await revoke(caller.accessToken, foreignSid);
    assert.equal(forbidden.statusCode, 404, 'an unowned session id is indistinguishable from an absent one');
    assert.equal(forbidden.json().error, 'session_not_found');
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(foreign.accessToken) })).statusCode, 200);
    assert.equal((await refresh(foreign.refreshToken)).statusCode, 200);

    const unknown = await revoke(caller.accessToken, randomUUID());
    assert.equal(unknown.statusCode, 404);
    assert.equal(unknown.json().error, 'session_not_found');
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(caller.accessToken) })).statusCode, 200);
    assert.equal((await app.inject({ method: 'DELETE', url: '/api/auth/sessions/anything' })).statusCode, 401);
  } finally { await app.close(); }
});

test('true rotated-token reuse still revokes the whole family', async () => {
  const { app, db, id, login, refresh, bearer, sessions } = setup();
  try {
    const first = await login();
    const rotated = await refresh(first.refreshToken);
    assert.equal(rotated.statusCode, 200);
    const other = await login();

    assert.equal((await refresh(first.refreshToken)).statusCode, 401, 'the rotated token is still detected as reused');
    assert.equal((await refresh(rotated.json().refreshToken)).statusCode, 401);
    assert.equal((await refresh(other.refreshToken)).statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(other.accessToken) })).statusCode, 401);
    assert.equal((await sessions(other.accessToken)).statusCode, 401);
    assert.ok(db.prepare('SELECT count(*) AS n FROM refresh_tokens WHERE user_id = ? AND reuse_detected_at IS NOT NULL').get(id).n > 0);
  } finally { await app.close(); }
});

// R4-001: when refresh wins the race, logout presents a token rotation already retired. That
// close is attributable: the rows it ends record the hash of the credential it was presented with,
// and the presented row's own rotation record names that successor. So a delayed retry of the exact
// credential a deliberate close was presented with is refused without being read as theft.
test('a delayed retry of the rotated token logout ended keeps the other sessions alive', async () => {
  const { app, db, id, login, refresh } = setup();
  try {
    const session = await login();
    const other = await login();
    // Logout presents the token it held before the other request committed rotation.
    const rotated = await refresh(session.refreshToken);
    assert.equal(rotated.statusCode, 200, rotated.body);
    const current = rotated.json();
    const logout = await app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: session.refreshToken } });
    assert.equal(logout.statusCode, 200);
    assert.deepEqual(logout.json(), { success: true });
    assert.equal((await me(app, current.accessToken)).statusCode, 401, 'logout ends the successor access');
    assert.equal((await refresh(current.refreshToken)).statusCode, 401, 'logout ends the successor renewal');
    assert.equal((await me(app, other.accessToken)).statusCode, 200, 'logout alone only ends its own session');
    let leaf = other.refreshToken;
    for (const attempt of [1, 2]) {
      assert.equal((await refresh(session.refreshToken)).statusCode, 401, `retry ${attempt} is refused`);
      assert.equal((await me(app, current.accessToken)).statusCode, 401, 'the closed session never regains access');
      assert.equal((await refresh(current.refreshToken)).statusCode, 401, 'and never regains renewal');
      const renewed = await refresh(leaf);
      assert.equal(renewed.statusCode, 200, 'the unrelated session keeps renewing');
      leaf = renewed.json().refreshToken;
      assert.equal((await me(app, other.accessToken)).statusCode, 200, 'and keeps its access');
    }
    const listed = (await app.inject({ method: 'GET', url: '/api/auth/sessions', headers: { authorization: `Bearer ${other.accessToken}` } })).json().sessions;
    assert.deepEqual(listed.map(entry => entry.id), [app.jwt.decode(other.accessToken).sid], 'only the unrelated session is left alive');
    // The closure is proven by durable attribution: the ended row names the credential the close
    // was presented with, the presented row keeps the rotation it historically recorded, and
    // nothing is recorded as theft.
    const ended = db.prepare('SELECT revoked_reason, reuse_detected_at, closed_via_token_hash FROM refresh_tokens WHERE token_hash = ?').get(SHA(session.refreshToken));
    assert.equal(ended.revoked_reason, 'rotated', 'the presented row keeps its historical reason');
    assert.equal(ended.reuse_detected_at, null, 'the retry records no reuse evidence');
    const close = db.prepare('SELECT revoked_reason, closed_via_token_hash FROM refresh_tokens WHERE token_hash = ?').get(SHA(current.refreshToken));
    assert.equal(close.revoked_reason, 'logout', 'the explicit close stays attributed to logout');
    assert.equal(close.closed_via_token_hash, SHA(session.refreshToken), 'the close records the exact credential it was presented with');
    assert.equal(db.prepare('SELECT count(*) AS n FROM refresh_tokens WHERE user_id = ? AND reuse_detected_at IS NOT NULL').get(id).n, 0);
  } finally { await app.close(); }
});

// R4-001: the proof is per credential, not per session. A close presented with an older ancestor of
// the chain must never exempt a rotation it never saw, or a stolen middle token would be replayed
// without any reuse evidence.
test('a logout presented with an older ancestor never exempts the middle rotation', async () => {
  const { app, db, id, login, refresh } = setup();
  try {
    const victim = await login();
    const session = await login();
    const first = session.refreshToken;
    const second = (await refresh(first)).json().refreshToken;
    const third = (await refresh(second)).json().refreshToken;
    const logout = await app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: first } });
    assert.equal(logout.statusCode, 200);
    assert.equal((await me(app, session.accessToken)).statusCode, 401, 'the close ends the session access');
    assert.equal((await refresh(third)).statusCode, 401, 'the close ends the live leaf');
    // `second` is the immediate predecessor of the leaf the close ended, yet the close was
    // presented with `first`: only that credential is attributed to the close.
    const retried = await refresh(second);
    assert.equal(retried.statusCode, 401);
    assert.deepEqual(retried.json(), { error: 'invalid_refresh_token' }, 'the legacy refusal shape');
    assert.equal((await refresh(victim.refreshToken)).statusCode, 401, 'a genuine reuse still revokes every session of the account');
    assert.ok(db.prepare('SELECT count(*) AS n FROM refresh_tokens WHERE user_id = ? AND reuse_detected_at IS NOT NULL').get(id).n > 0, 'reuse evidence is recorded');
  } finally { await app.close(); }
});

// Rotation reuse inside a live session is unchanged: the successor is still renewed, so the retired
// credential cannot be attributed to any deliberate close.
test('reusing a rotation of a still-live session still revokes the family', async () => {
  const { app, login, refresh } = setup();
  try {
    const victim = await login();
    const session = await login();
    const first = session.refreshToken;
    const rotated = await refresh(first);
    assert.equal(rotated.statusCode, 200);
    const replay = await refresh(first);
    assert.equal(replay.statusCode, 401);
    assert.deepEqual(replay.json(), { error: 'invalid_refresh_token' }, 'the same refusal a reuse always answered');
    assert.equal((await refresh(rotated.json().refreshToken)).statusCode, 401, 'the successor is ended too');
    assert.equal((await refresh(victim.refreshToken)).statusCode, 401, 'the family is revoked');
  } finally { await app.close(); }
});

test('a deliberate close of a different session never masks rotation reuse', async () => {
  const { app, login, refresh } = setup();
  try {
    const victim = await login();
    const stolen = await login();
    const rotated = await refresh(stolen.refreshToken);
    assert.equal(rotated.statusCode, 200, rotated.body);
    // The account does hold a deliberate close, but it belongs to another session.
    const closed = await login();
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: closed.refreshToken } })).statusCode, 200);
    assert.equal((await refresh(stolen.refreshToken)).statusCode, 401, 'the rotated token is still read as theft');
    assert.equal((await refresh(victim.refreshToken)).statusCode, 401, 'the reuse detection still reaches the family');
    assert.equal((await me(app, victim.accessToken)).statusCode, 401);
  } finally { await app.close(); }
});

test('logout with the live token ends only its own session without treating a retry as reuse', async () => {
  const { app, login, refresh } = setup();
  try {
    const session = await login();
    const current = (await refresh(session.refreshToken)).json();
    const other = await login();
    const logout = () => app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: current.refreshToken } });
    for (const result of [await logout(), await logout()]) {
      assert.equal(result.statusCode, 200);
      assert.deepEqual(result.json(), { success: true });
    }
    assert.equal((await me(app, current.accessToken)).statusCode, 401);
    assert.equal((await refresh(current.refreshToken)).statusCode, 401);
    assert.equal((await refresh(session.refreshToken)).statusCode, 401);
    assert.equal((await refresh(other.refreshToken)).statusCode, 200, 'legitimate logout preserves other sessions');
  } finally { await app.close(); }
});

// --- Rotated-token logout ------------------------------------------------------------------
// A refresh used to read the live token before the writer lock and insert its replacement after a
// concurrent logout, resurrecting the session the owner had just ended. These cases pin the fix on
// a synthetic SQLite database with two real connections, driven through the public routes.

const testSecret = 'test-secret-with-at-least-32-characters!!';
const sourceUrl = name => new URL(`../src/${name}`, import.meta.url).href;
const workerSource = `
  import { parentPort, workerData } from 'node:worker_threads';
  const [{ openDatabase }, { buildApp }, { loadConfig }] = await Promise.all([
    import(workerData.db), import(workerData.app), import(workerData.config)
  ]);
  const database = openDatabase(workerData.path);
  const server = buildApp({ db: database, config: loadConfig({ JWT_SECRET: workerData.secret }) });
  await server.ready();
  let committed = null;
  parentPort.postMessage({ ready: true });
  parentPort.on('message', async payload => {
    if (payload.close) { await server.close(); database.close(); parentPort.postMessage({ closed: true }); return; }
    if (payload.committed) { committed = new Int32Array(payload.committed); return; }
    const response = await server.inject({ method: 'POST', url: payload.url, payload: payload.body });
    parentPort.postMessage({ answered: true, statusCode: response.statusCode, body: response.json() });
    if (committed) { Atomics.store(committed, 0, 1); Atomics.notify(committed, 0); }
  });
`;

/** A second real SQLite connection in its own thread, speaking the same in-process routes. */
async function secondConnection(path) {
  const worker = new Worker(new URL(`data:text/javascript,${encodeURIComponent(workerSource)}`), {
    workerData: { path, secret: testSecret, db: sourceUrl('db.js'), app: sourceUrl('app.js'), config: sourceUrl('config.js') }
  });
  await new Promise((resolve, reject) => {
    worker.once('message', resolve);
    worker.once('error', reject);
  });
  // The worker itself flips the flag once its transaction is answered, so this thread waits
  // synchronously instead of polling with an arbitrary timeout.
  const committed = new Int32Array(new SharedArrayBuffer(4));
  worker.postMessage({ committed: committed.buffer });
  return {
    send(payload) {
      return new Promise((resolve, reject) => {
        const onMessage = message => { if (message?.answered) { worker.off('message', onMessage); resolve(message); } };
        worker.on('message', onMessage);
        worker.once('error', reject);
        worker.postMessage(payload);
      });
    },
    /** Sends a request and blocks this thread until the other connection committed and answered. */
    sendAndWait(payload) {
      const answer = this.send(payload);
      if (Atomics.wait(committed, 0, 0, 20000) !== 'ok') throw new Error('the other connection did not commit');
      return answer;
    },
    async close() {
      await new Promise(resolve => {
        const onMessage = message => { if (message?.closed) { worker.off('message', onMessage); resolve(); } };
        worker.on('message', onMessage);
        worker.postMessage({ close: true });
      });
      await worker.terminate();
    }
  };
}

/**
 * Holds the refresh exactly where it used to lose the race: the live token was already read
 * without the writer lock, and the rotation has not started yet. The hook fires the logout on the
 * second connection and blocks this thread until that transaction committed; only then the refresh
 * continues into its writer lock. A rotation that re-reads under that lock refuses; one that
 * inserts blindly resurrects the session the owner just ended.
 */
function pauseAfterUnlockedRead(db, peer, logoutBody) {
  const originalPrepare = db.prepare.bind(db);
  let pending = null;
  let fired = false;
  db.prepare = sql => {
    const statement = originalPrepare(sql);
    if (fired || !String(sql).includes('FROM refresh_tokens WHERE token_hash = ?')) return statement;
    const get = statement.get.bind(statement);
    statement.get = (...args) => {
      const row = get(...args);
      if (fired || db.inTransaction) return row;
      fired = true;
      pending = peer.sendAndWait({ url: '/api/auth/logout', body: logoutBody });
      return row;
    };
    return statement;
  };
  return {
    get logout() { return pending; }
  };
}

test('a refresh that lost the race to a logout does not resurrect the ended session', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rma-logout-race-'));
  const path = join(directory, 'rma.db');
  const db = openDatabase(path);
  let peer;
  try {
    db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(randomUUID(), 'operator@example.com', 'Operador', hashPassword(password), timestamp());
    const app = buildApp({ db, config });
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    assert.equal(login.statusCode, 200, login.body);
    const live = login.json().refreshToken;
    peer = await secondConnection(path);
    const paused = pauseAfterUnlockedRead(db, peer, { refreshToken: live });

    const refreshed = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: live } });
    const logout = await paused.logout;
    assert.equal(logout.statusCode, 200);
    assert.deepEqual(logout.body, { success: true }, 'the logout answer never changes');
    assert.equal(refreshed.statusCode, 401, 'the refresh that lost the race is refused');
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${login.json().accessToken}` } })).statusCode, 401, 'the ended session stays ended');
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: live } })).statusCode, 401);
    const userId = login.json().user.id;
    assert.equal(db.prepare('SELECT count(*) AS n FROM refresh_tokens WHERE user_id = ?').get(userId).n, 1, 'no successor stays alive for the ended session');
    assert.equal(db.prepare('SELECT count(*) AS n FROM refresh_tokens WHERE user_id = ? AND reuse_detected_at IS NOT NULL').get(userId).n, 0, 'losing the race is not token theft');
    await app.close();
  } finally {
    await peer?.close();
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

for (const state of ['live', 'rotated', 'capped']) test(`a ${state} refresh that loses the race preserves deliberate revocation`, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rma-logout-evidence-'));
  const path = join(directory, 'rma.db');
  const db = openDatabase(path);
  let peer;
  try {
    const userId = randomUUID();
    db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(userId, 'operator@example.com', 'Operador', hashPassword(password), timestamp());
    const app = buildApp({ db, config });
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const live = login.json().refreshToken;
    // Another session of the same account proves the loser never revokes the whole family.
    const other = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
    const leaf = state === 'rotated' ? (await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: live } })).json().refreshToken : live;
    if (state === 'capped') {
      db.prepare('UPDATE refresh_tokens SET session_started_at = ? WHERE session_id = ?')
        .run(new Date(Date.now() - 9 * 60 * 60 * 1000).toISOString(), app.jwt.decode(login.json().accessToken).sid);
    }
    peer = await secondConnection(path);
    const paused = pauseAfterUnlockedRead(db, peer, { refreshToken: leaf });

    const refreshed = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: live } });
    assert.equal((await paused.logout).statusCode, 200);
    assert.equal(refreshed.statusCode, 401, 'the losing refresh is refused');
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: live } })).statusCode, 401);
    const endedSession = app.jwt.decode(login.json().accessToken).sid;
    const rows = db.prepare('SELECT revoked_reason, reuse_detected_at FROM refresh_tokens WHERE session_id = ?').all(endedSession);
    assert.equal(rows.length, state === 'rotated' ? 2 : 1, 'the losing refresh inserted no successor');
    assert.ok(rows.every(row => row.revoked_reason === 'logout'), 'the deliberate reason is not rewritten');
    assert.ok(rows.every(row => row.reuse_detected_at === null), 'the losing refresh never marks reuse');
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: other.json().refreshToken } })).statusCode, 200, 'the other session of the account survives');
    await app.close();
  } finally {
    await peer?.close();
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('legacy tokens keep working: a sessionless access token lives to its expiry and a sessionless refresh chain gets one id', async () => {
  const { app, db, id, bearer, sessions, refresh } = setup();
  try {
    await app.ready();
    // Access token issued before this change: no sid, bounded by the normal access-token expiry.
    const legacyAccess = app.jwt.sign({ sub: id, email: 'operator@example.com', ver: 0, sst: Date.now() }, { expiresIn: config.accessTokenTtl });
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(legacyAccess) })).statusCode, 200);
    assert.deepEqual((await sessions(legacyAccess)).json(), { sessions: [] }, 'a sessionless token claims no session');

    // Refresh token issued by a build that predates session ids.
    const legacyRefresh = 'c'.repeat(64);
    db.prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, session_started_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), id, createHash('sha256').update(legacyRefresh).digest('hex'), new Date(Date.now() + 86_400_000).toISOString(), timestamp(), timestamp());
    assert.deepEqual((await sessions(legacyAccess)).json(), { sessions: [] }, 'a sessionless refresh row is not grouped by its timestamp');

    const rotated = await refresh(legacyRefresh);
    assert.equal(rotated.statusCode, 200);
    const newSid = app.jwt.decode(rotated.json().accessToken).sid;
    assert.match(newSid, uuid, 'the rotated chain is adopted into one new session id');
    const entries = (await sessions(rotated.json().accessToken)).json().sessions;
    assert.deepEqual(entries.map(entry => [entry.id, entry.current]), [[newSid, true]]);

    // The bounded window is real: the cap still applies to a sessionless token.
    const expiredLegacy = app.jwt.sign({ sub: id, ver: 0, sst: Date.now() - 9 * 3_600_000 }, { expiresIn: '15m' });
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(expiredLegacy) })).statusCode, 401);
  } finally { await app.close(); }
});

test('the account creation date is exposed by /me without reshaping login or refresh', async () => {
  const { app, db, id, login, refresh, bearer } = setup();
  try {
    const session = await login();
    const created = db.prepare('SELECT created_at FROM users WHERE id = ?').get(id).created_at;
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(session.accessToken) });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().createdAt, created);
    assert.equal(me.json().email, 'operator@example.com');

    const refreshed = await refresh(session.refreshToken);
    assert.equal(refreshed.statusCode, 200);
    for (const body of [session, refreshed.json()]) {
      assert.equal(body.createdAt, undefined, 'login/refresh keep their current shape');
      assert.equal(body.user.createdAt, undefined);
    }
  } finally { await app.close(); }
});

test('opening an existing database adopts refresh chains without merging equal timestamps', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rma-sessions-'));
  const path = join(directory, 'rma.db');
  const hash = value => createHash('sha256').update(value).digest('hex');
  const started = new Date(Date.now() - 60_000).toISOString();
  const live = days => new Date(Date.now() + days * 86_400_000).toISOString();
  const insert = (db, userId, token, extra = {}) => db.prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked_at, replaced_by, session_started_at, created_at, session_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)')
    .run(randomUUID(), userId, hash(token), extra.expires ?? live(30), extra.revoked ?? null, extra.replacedBy ?? null, started, started);
  try {
    const db = openDatabase(path);
    const userId = randomUUID();
    db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(userId, 'legacy@example.com', 'Legado', hashPassword(password), started);
    // Chain A: an already rotated token and its live successor. Chains B and C: unrelated live
    // tokens. Every row shares the same timestamps, so only the rotation chain can group them.
    insert(db, userId, 'a'.repeat(64), { revoked: started, replacedBy: hash('b'.repeat(64)) });
    insert(db, userId, 'b'.repeat(64));
    insert(db, userId, 'd'.repeat(64));
    insert(db, userId, 'e'.repeat(64));
    db.close();

    const reopened = openDatabase(path);
    const ids = Object.fromEntries(reopened.prepare('SELECT token_hash, session_id FROM refresh_tokens').all().map(row => [row.token_hash, row.session_id]));
    assert.ok(Object.values(ids).every(id => uuid.test(id)), 'every legacy token is adopted into a session id');
    assert.equal(ids[hash('a'.repeat(64))], ids[hash('b'.repeat(64))], 'a rotation chain is one session');
    assert.notEqual(ids[hash('d'.repeat(64))], ids[hash('b'.repeat(64))], 'a shared timestamp never merges sessions');
    assert.notEqual(ids[hash('e'.repeat(64))], ids[hash('d'.repeat(64))]);
    reopened.close();

    // Reopening again keeps the adopted identity instead of rotating it.
    const again = openDatabase(path);
    const repeated = Object.fromEntries(again.prepare('SELECT token_hash, session_id FROM refresh_tokens').all().map(row => [row.token_hash, row.session_id]));
    assert.deepEqual(repeated, ids);
    again.close();
  } finally { await rm(directory, { recursive: true, force: true }); }
});

// --- Blockers R1-001 / R3-001 / REG-001 ---------------------------------------------------
// The owner's decision wins over the compatibility window: a targeted revocation cuts refresh
// rotation and sid access immediately, even for an adopted session. What it cannot reach is a
// sessionless access token minted before session ids existed, so the answer states that residual
// until that token's own expiry and never claims a complete cutoff. Sessions created by this
// build have no residual, so they keep the plain 200 { success, current } contract.

const SHA = value => createHash('sha256').update(value).digest('hex');
const me = (app, token) => app.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${token}` } });
/** A sessionless access token, exactly like the ones minted before session ids existed. */
const noSidAccess = (app, userId, sst) => app.jwt.sign({ sub: userId, email: 'operator@example.com', ver: 0, sst }, { expiresIn: config.accessTokenTtl });

/** A refresh row written by a build that predates session ids: no sid and no adoption anchor. */
const legacyRow = (db, userId, token, at = timestamp()) => {
  db.prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, session_started_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), userId, SHA(token), new Date(Date.now() + 86_400_000).toISOString(), at, at);
};

/** Exactly what the original partial migration left behind: a session id and its token row, but
 *  no anchor and no provenance, so the row is indistinguishable from a modern one by value. */
const unanchoredAdoptedRow = (db, userId, token, sessionId) => {
  db.prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, session_started_at, created_at, session_id, legacy_adopted_at, legacy_grace_until) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)')
    .run(randomUUID(), userId, SHA(token), new Date(Date.now() + 86_400_000).toISOString(), timestamp(), timestamp(), sessionId);
};

test('revoking an adopted session cuts refresh and sid access now and names the residual no-sid access', async t => {
  // Synthetic clock: the residual bound is the original expiry of the sessionless token, so the
  // boundary is exercised by moving time, never by sleeping.
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-05-01T10:00:00.000Z') });
  const { db, app, id, login, refresh, bearer, sidOf, revoke } = setup();
  const adoptedToken = 'c'.repeat(64);
  try {
    const caller = await login();
    legacyRow(db, id, adoptedToken);
    const adopted = await refresh(adoptedToken);
    assert.equal(adopted.statusCode, 200);
    const legacySid = sidOf(adopted.json().accessToken);
    const residualAccess = noSidAccess(app, id, Date.parse('2026-05-01T10:00:00.000Z'));
    assert.equal((await me(app, residualAccess)).statusCode, 200);

    // The owner revokes while that sessionless token can still work.
    const partial = await revoke(caller.accessToken, legacySid);
    assert.equal(partial.statusCode, 409, partial.body);
    const body = partial.json();
    assert.equal(body.error, 'session_revocation_partial');
    assert.equal(body.revocationApplied, true, 'the mutation did happen and the answer says so');
    assert.equal(body.partial, true);
    assert.equal(body.current, false);
    assert.equal(body.noSidAccessPossibleUntil, '2026-05-01T10:15:00.000Z', 'the residual bound is the original expiry of the sessionless token');
    assert.equal(partial.headers['retry-after'], undefined, 'nothing has to be retried: the revocation already happened');
    assert.match(body.message, /encerrada/i);
    assert.match(body.message, /sem identificação de sessão/i);
    assert.match(body.message, /expir/i);

    // Immediate cutoff of everything the revocation can reach.
    assert.equal((await refresh(adopted.json().refreshToken)).statusCode, 401, 'the live refresh token is cut now');
    assert.equal((await me(app, adopted.json().accessToken)).statusCode, 401, 'the access token carrying the sid dies now');
    assert.equal((await refresh(adoptedToken)).statusCode, 401, 'a retry with the already rotated token is refused');

    // That retry is not read as theft: the caller's session and the account are untouched.
    const reuse = db.prepare('SELECT count(*) AS n FROM refresh_tokens WHERE user_id = ? AND reuse_detected_at IS NOT NULL').get(id).n;
    assert.equal(reuse, 0, 'a deliberate revocation is never reuse detection');
    const callerAgain = await refresh(caller.refreshToken);
    assert.equal(callerAgain.statusCode, 200, 'the retry did not harm the caller');
    assert.equal((await me(app, callerAgain.json().accessToken)).statusCode, 200);
    assert.equal((await me(app, residualAccess)).statusCode, 200, 'only the sessionless token still works');

    // The residual ends exactly at its own original expiration, never later.
    t.mock.timers.tick(16 * 60_000);
    assert.equal((await me(app, residualAccess)).statusCode, 401, 'the no-sid access ends at its original expiration');
    assert.equal(db.prepare('SELECT count(*) AS n FROM refresh_tokens WHERE session_id = ? AND revoked_at IS NULL').get(legacySid).n, 0);
  } finally { await app.close(); }
});

test('rotation never erases the residual and a fully dead session stays a 404', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-05-01T10:00:00.000Z') });
  const { db, app, id, login, refresh, bearer, sidOf, revoke } = setup();
  const orphanToken = 'f'.repeat(64);
  const orphanSid = randomUUID();
  try {
    const caller = await login();
    // An unprovenanced chain adopted on the previous open, still live, then rotated by its holder.
    unanchoredAdoptedRow(db, id, orphanToken, orphanSid);
    db.prepare("UPDATE refresh_tokens SET legacy_origin = 'unprovenanced', legacy_origin_at = ? WHERE session_id = ?").run('2026-05-01T10:00:00.000Z', orphanSid);
    t.mock.timers.tick(60_000);
    const rotated = await refresh(orphanToken);
    assert.equal(rotated.statusCode, 200);
    assert.equal(sidOf(rotated.json().accessToken), orphanSid);
    // The row that carried the anchor is now retired, so a live-only read would lose the bound.
    const retired = db.prepare('SELECT revoked_at, legacy_origin_at FROM refresh_tokens WHERE token_hash = ?').get(SHA(orphanToken));
    assert.ok(retired.revoked_at, 'the anchored row is retired by rotation');
    assert.equal(retired.legacy_origin_at, '2026-05-01T10:00:00.000Z');

    const partial = await revoke(caller.accessToken, orphanSid);
    assert.equal(partial.statusCode, 409, partial.body);
    assert.equal(partial.json().revocationApplied, true);
    assert.equal(partial.json().noSidAccessPossibleUntil, '2026-05-01T10:15:00.000Z', 'a retired row still bounds the residual');
    assert.equal((await refresh(rotated.json().refreshToken)).statusCode, 401, 'the live leaf is still cut now');

    // A session with no live row left is absent, exactly like an unknown id, and revokes nothing.
    const dead = await revoke(caller.accessToken, orphanSid);
    assert.equal(dead.statusCode, 404);
    assert.equal(dead.json().error, 'session_not_found');
    assert.equal((await revoke(caller.accessToken, randomUUID())).statusCode, 404);
  } finally { await app.close(); }
});

test('a chain the original migration left without an anchor is classified once and then revocable', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rma-adopted-'));
  const path = join(directory, 'rma.db');
  const orphanToken = 'd'.repeat(64);
  const orphanSid = randomUUID();
  const classified = db => db.prepare('SELECT legacy_origin, legacy_origin_at FROM refresh_tokens WHERE session_id = ?').get(orphanSid);
  try {
    // The previous build: session ids exist, provenance and anchor do not.
    const seeded = openDatabase(path);
    const userId = randomUUID();
    seeded.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(userId, 'operator@example.com', 'Operador', hashPassword(password), timestamp());
    unanchoredAdoptedRow(seeded, userId, orphanToken, orphanSid);
    seeded.exec('ALTER TABLE refresh_tokens DROP COLUMN legacy_origin; ALTER TABLE refresh_tokens DROP COLUMN legacy_origin_at;');
    assert.equal(seeded.pragma('table_info(refresh_tokens)').some(column => column.name === 'legacy_origin'), false, 'the columns the previous build left out are the starting point');
    seeded.close();

    // One conservative upgrade on open: unknown provenance is recorded once, with its instant.
    const opened = openDatabase(path);
    const upgraded = classified(opened);
    assert.equal(upgraded.legacy_origin, 'unprovenanced', 'a pre-existing unknown-provenance row is classified as possibly legacy');
    assert.ok(upgraded.legacy_origin_at, 'the classification instant is persisted');
    opened.close();

    // A restart keeps the recorded instant instead of widening the window again.
    const restart = openDatabase(path);
    const app = buildApp({ db: restart, config });
    try {
      assert.deepEqual(classified(restart), upgraded, 'a restart never reclassifies nor widens the window');
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'operator@example.com', password } });
      assert.equal(login.statusCode, 200, login.body);
      const caller = login.json().accessToken;
      const legacy = noSidAccess(app, userId, Date.now());
      const response = await app.inject({ method: 'DELETE', url: `/api/auth/sessions/${orphanSid}`, headers: { authorization: `Bearer ${caller}` } });
      assert.equal(response.statusCode, 409, response.body);
      assert.equal(response.json().revocationApplied, true);
      const retry = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: orphanToken } });
      assert.equal(retry.statusCode, 401, retry.body);
      assert.equal((await me(app, legacy)).statusCode, 200, 'the pre-upgrade access remains valid within its original lifetime');
      assert.equal((await me(app, caller)).statusCode, 200, 'the caller session survives');
    } finally { await app.close(); restart.close(); }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('the conservative upgrade leaves modern sessions immediately revocable and is not repeated on restart', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-05-01T10:00:00.000Z') });
  const { db, app, id, login, refresh, bearer, sidOf, revoke, sessions } = setup();
  const orphanToken = 'e'.repeat(64);
  const orphanSid = randomUUID();
  let restarted;
  try {
    const caller = await login();
    // Classify the orphan exactly as the open-time upgrade would, then prove the route semantics.
    unanchoredAdoptedRow(db, id, orphanToken, orphanSid);
    db.prepare("UPDATE refresh_tokens SET legacy_origin = 'unprovenanced', legacy_origin_at = ? WHERE session_id = ?").run(timestamp(), orphanSid);
    const residualAccess = noSidAccess(app, id, Date.parse('2026-05-01T10:00:00.000Z'));

    const partial = await revoke(caller.accessToken, orphanSid);
    assert.equal(partial.statusCode, 409, partial.body);
    assert.equal(partial.json().revocationApplied, true);
    assert.equal(partial.json().noSidAccessPossibleUntil, '2026-05-01T10:15:00.000Z', 'the bound is the classification instant plus the configured lifetime');
    assert.equal((await refresh(orphanToken)).statusCode, 401, 'the orphan chain is cut immediately');
    assert.equal((await me(app, residualAccess)).statusCode, 200);

    // A modern session keeps the plain contract: 200, no residual named, dead immediately.
    const modern = await login();
    const revokedNow = await revoke(caller.accessToken, sidOf(modern.accessToken));
    assert.deepEqual(revokedNow.json(), { success: true, current: false });
    assert.equal((await me(app, modern.accessToken)).statusCode, 401);
    assert.equal((await refresh(modern.refreshToken)).statusCode, 401);
    assert.deepEqual((await sessions(caller.accessToken)).json().sessions.map(entry => entry.id), [sidOf(caller.accessToken)], 'the caller session is the only live one listed');

    // A restart on the same database neither reclassifies the orphan nor revives it.
    const before = db.prepare('SELECT legacy_origin_at FROM refresh_tokens WHERE session_id = ?').get(orphanSid).legacy_origin_at;
    await app.close();
    restarted = buildApp({ db, config });
    const stillPartial = await restarted.inject({ method: 'DELETE', url: `/api/auth/sessions/${orphanSid}`, headers: bearer(caller.accessToken) });
    assert.equal(stillPartial.statusCode, 404, 'the revoked session is not lying around to be revoked again');
    assert.equal(db.prepare('SELECT legacy_origin_at FROM refresh_tokens WHERE session_id = ?').get(orphanSid).legacy_origin_at, before);
    assert.equal((await me(restarted, residualAccess)).statusCode, 200, 'the residual is untouched by a restart');
    t.mock.timers.tick(16 * 60_000);
    assert.equal((await me(restarted, residualAccess)).statusCode, 401, 'the residual still ends at its original expiration');
  } finally {
    await restarted?.close();
    await app.close().catch(() => {});
  }
});
