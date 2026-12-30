import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../src/db.js';
import { pruneRefreshTokens, REFRESH_TOKEN_RETENTION_DAYS } from '../src/services/refresh-token-maintenance.js';
import { setup } from './helpers.mjs';

const NOW = Date.parse('2026-12-30T12:00:00.000Z');
const CUTOFF = '2026-11-30T12:00:00.000Z';

function tokenRow(id, overrides = {}) {
  return {
    id,
    user_id: null,
    token_hash: `hash-${id}`,
    expires_at: '2027-01-15T00:00:00.000Z',
    revoked_at: null,
    replaced_by: null,
    reuse_detected_at: null,
    session_id: `session-${id}`,
    revoked_reason: null,
    created_at: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

function seed(db) {
  const userId = randomUUID();
  db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(userId, 'operator@example.com', 'Operador', 'hash', '2026-01-01T00:00:00.000Z');
  const rows = [
    tokenRow('active', { user_id: userId, expires_at: '2027-01-15T00:00:00.000Z' }),
    tokenRow('old-expired', { user_id: userId, expires_at: '2026-11-01T00:00:00.000Z' }),
    tokenRow('old-revoked', { user_id: userId, expires_at: '2026-11-15T00:00:00.000Z', revoked_at: '2026-11-20T00:00:00.000Z', revoked_reason: 'logout' }),
    tokenRow('recent-expired', { user_id: userId, expires_at: '2026-12-20T00:00:00.000Z' }),
    tokenRow('recent-revoked', { user_id: userId, expires_at: '2026-11-20T00:00:00.000Z', revoked_at: '2026-12-20T00:00:00.000Z', revoked_reason: 'logout' }),
    tokenRow('incident', { user_id: userId, expires_at: '2026-10-01T00:00:00.000Z', revoked_at: '2026-10-10T00:00:00.000Z', reuse_detected_at: '2026-10-10T00:00:00.000Z' }),
    tokenRow('old-revoked-live', { user_id: userId, expires_at: '2027-02-01T00:00:00.000Z', revoked_at: '2026-10-10T00:00:00.000Z', revoked_reason: 'session_revoked' }),
  ];
  const insert = db.prepare(`INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked_at, replaced_by, reuse_detected_at, session_started_at, created_at, session_id, revoked_reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const row of rows) {
    insert.run(row.id, row.user_id, row.token_hash, row.expires_at, row.revoked_at, row.replaced_by, row.reuse_detected_at, row.created_at, row.created_at, row.session_id, row.revoked_reason);
  }
  return userId;
}

test('refresh token pruning removes only expired rows past retention and keeps incidents and active sessions', () => {
  const db = openDatabase(':memory:');
  try {
    seed(db);
    const result = pruneRefreshTokens(db, NOW);
    assert.equal(result.deleted, 2);
    assert.equal(result.retentionDays, REFRESH_TOKEN_RETENTION_DAYS);
    assert.equal(result.cutoff, CUTOFF);
    const remaining = db.prepare('SELECT id FROM refresh_tokens ORDER BY id').all().map(row => row.id);
    assert.deepEqual(remaining, ['active', 'incident', 'old-revoked-live', 'recent-expired', 'recent-revoked']);
  } finally { db.close(); }
});

test('a live login session survives pruning and can still rotate its refresh token', async () => {
  const { app, db, headers } = await setup();
  try {
    const before = db.prepare('SELECT count(*) AS c FROM refresh_tokens').get().c;
    const result = pruneRefreshTokens(db, Date.now());
    assert.equal(result.deleted, 0);
    assert.equal(db.prepare('SELECT count(*) AS c FROM refresh_tokens').get().c, before);
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers });
    assert.equal(me.statusCode, 200);
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'op@example.com', password: 'integration-password' } });
    assert.equal(login.statusCode, 200);
    const refresh = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: login.json().refreshToken } });
    assert.equal(refresh.statusCode, 200);
    assert.ok(refresh.json().refreshToken);
  } finally { await app.close(); db.close(); }
});
