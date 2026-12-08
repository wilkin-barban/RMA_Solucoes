import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { openDatabase } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import Database from 'better-sqlite3';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';

test('migrations create the full schema once and are idempotent', () => {
  const db = openDatabase(':memory:');
  try {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row => row.name);
    for (const table of ['users','refresh_tokens','clients','contracts','rate_schedules','holidays','equipments','service_entries','entry_equipments','entry_materials','entry_attachments','monthly_closings','closing_events']) assert.ok(tables.includes(table), table);
    assert.equal(db.pragma('user_version', { simple: true }), 1);
    assert.equal(db.pragma('journal_mode', { simple: true }), 'memory');
  } finally { db.close(); }
});

test('file database uses WAL and survives reopening without duplicating schema', () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-db-'));
  try {
    const path = join(directory, 'nested', 'rma.db');
    const first = openDatabase(path);
    assert.equal(first.pragma('journal_mode', { simple: true }), 'wal');
    first.close();
    const second = openDatabase(path);
    assert.equal(second.prepare("SELECT count(*) c FROM sqlite_master WHERE name='clients'").get().c, 1);
    second.close();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('legacy on-disk contracts migrate idempotently without losing data', () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-legacy-'));
  try {
    const path = join(directory, 'legacy.db');
    const legacy = new Database(path);
    legacy.exec("CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT, created_at TEXT); INSERT INTO clients VALUES ('client', 'Legacy', '2020'); CREATE TABLE contracts (id TEXT PRIMARY KEY, client_id TEXT, billing_mode TEXT, included_visits INTEGER, retainer_fee_cents INTEGER, active INTEGER, created_at TEXT); INSERT INTO contracts VALUES ('old', 'client', 'HOURLY_FROM_FIRST_VISIT', 0, 0, 1, '2020'); CREATE TABLE closing_events (id TEXT PRIMARY KEY, closing_id TEXT NOT NULL, action TEXT NOT NULL, from_state TEXT, to_state TEXT NOT NULL, reason TEXT, created_at TEXT NOT NULL); INSERT INTO closing_events VALUES ('event', 'legacy-closing', 'CREATE', NULL, 'DRAFT', NULL, '2020'); PRAGMA user_version = 1;");
    legacy.close();
    for (let i = 0; i < 2; i++) {
      const db = openDatabase(path);
      try {
        assert.deepEqual(db.prepare('SELECT id, deleted_at, deleted_by FROM contracts').get(), { id: 'old', deleted_at: null, deleted_by: null });
        assert.deepEqual(db.prepare('SELECT id, name, deleted_at, deleted_by FROM clients').get(), { id: 'client', name: 'Legacy', deleted_at: null, deleted_by: null });
        assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'audit_events'").get());
        assert.equal(db.pragma('user_version', { simple: true }), 1);
        assert.deepEqual(db.prepare('SELECT id, closing_id, action, to_state, actor_id FROM closing_events').get(), { id: 'event', closing_id: 'legacy-closing', action: 'CREATE', to_state: 'DRAFT', actor_id: null });
      } finally { db.close(); }
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('client soft-delete columns migrate idempotently without losing legacy data', () => {
  const db = openDatabase(':memory:');
  try {
    db.exec("INSERT INTO clients (id, name, created_at) VALUES ('legacy', 'Old client', '2020')");
    assert.deepEqual(db.prepare('SELECT id, deleted_at, deleted_by FROM clients').get(), { id: 'legacy', deleted_at: null, deleted_by: null });
  } finally { db.close(); }
});

test('the deliberate-close attribution column is additive, idempotent and never rewrites stored history', () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-close-attribution-'));
  try {
    const path = join(directory, 'rma.db');
    const hash = value => createHash('sha256').update(value).digest('hex');
    const started = new Date(Date.now() - 60_000).toISOString();
    const expires = new Date(Date.now() + 86_400_000).toISOString();
    // A database written before the attribution column existed: one rotated credential, the live
    // successor the close ended and its exact reason, and one untouched live session.
    const seeded = openDatabase(path);
    const userId = randomUUID();
    seeded.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(userId, 'operator@example.com', 'Operador', hashPassword('correct-horse-battery'), started);
    const sessionId = randomUUID();
    seeded.prepare(`INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, session_started_at, created_at, session_id, revoked_at, revoked_reason, replaced_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'rotated', ?)`)
      .run(randomUUID(), userId, hash('a'.repeat(64)), expires, started, started, sessionId, started, hash('b'.repeat(64)));
    seeded.prepare(`INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, session_started_at, created_at, session_id, revoked_at, revoked_reason)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'logout')`)
      .run(randomUUID(), userId, hash('b'.repeat(64)), expires, started, started, sessionId, started);
    seeded.prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, session_started_at, created_at, session_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), userId, hash('c'.repeat(64)), expires, started, started, randomUUID());
    const before = seeded.prepare('SELECT id, token_hash, revoked_at, revoked_reason, replaced_by, reuse_detected_at FROM refresh_tokens ORDER BY token_hash').all();
    seeded.exec('ALTER TABLE refresh_tokens DROP COLUMN closed_via_token_hash');
    assert.equal(seeded.pragma('table_info(refresh_tokens)').some(column => column.name === 'closed_via_token_hash'), false, 'the previous build had no attribution column');
    seeded.close();

    // Two consecutive opens are the idempotency proof: the column is added once, nothing else moves.
    for (const pass of [1, 2]) {
      const db = openDatabase(path);
      try {
        assert.ok(db.pragma('table_info(refresh_tokens)').some(column => column.name === 'closed_via_token_hash'), `pass ${pass}: the column exists`);
        assert.deepEqual(db.prepare('SELECT id, token_hash, revoked_at, revoked_reason, replaced_by, reuse_detected_at FROM refresh_tokens ORDER BY token_hash').all(), before, `pass ${pass}: stored history is untouched`);
        assert.ok(db.prepare('SELECT closed_via_token_hash FROM refresh_tokens').all().every(row => row.closed_via_token_hash === null), `pass ${pass}: no attribution is invented for an older close`);
        const columns = db.pragma('table_info(refresh_tokens)').map(column => column.name);
        assert.equal(columns.filter(name => name === 'closed_via_token_hash').length, 1, `pass ${pass}: the column is added exactly once`);
      } finally { db.close(); }
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('rollback requires confirmation and backs up before dropping schema', () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-rollback-'));
  try {
    const path = join(directory, 'db.sqlite');
    const db = openDatabase(path);
    db.prepare("INSERT INTO clients (id,name,created_at) VALUES ('c','Client','2020')").run();
    db.close();
    const env = { PATH: process.env.PATH, DATABASE_PATH: path, BACKUP_DIR: join(directory, 'backups') };
    const script = 'packages/backend/scripts/trash-rollback.mjs';
    assert.notEqual(spawnSync(process.execPath, [script], { env }).status, 0);
    const result = spawnSync(process.execPath, [script, '--yes'], { env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const backupPath = result.stdout.trim();
    const backup = new Database(backupPath, { readonly: true, fileMustExist: true });
    assert.equal(backup.prepare('SELECT name FROM clients').get().name, 'Client');
    assert.ok(backup.pragma('table_info(clients)').some(c => c.name === 'deleted_at'));
    backup.close();
    const rolled = new Database(path, { readonly: true });
    assert.ok(!rolled.pragma('table_info(clients)').some(c => c.name === 'deleted_at' || c.name === 'deleted_by'));
    assert.ok(!rolled.pragma('table_info(contracts)').some(c => c.name === 'deleted_at' || c.name === 'deleted_by'));
    assert.equal(rolled.prepare("SELECT count(*) n FROM sqlite_master WHERE name='audit_events'").get().n, 0);
    rolled.close();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('production configuration fails closed without a strong JWT secret', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /JWT_SECRET/);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'short' }), /JWT_SECRET/);
  assert.doesNotThrow(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(32) }));
  assert.equal(loadConfig({}).port, 3000);
});

test('health endpoint verifies the database', async () => {
  const db = openDatabase(':memory:');
  const app = buildApp({ db, config: loadConfig({}) });
  try {
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { status: 'ok' });
  } finally { await app.close(); }
});

test('seeds the official Curitiba holiday calendar through December 2027', () => {
  const db = openDatabase(':memory:');
  try {
    const holidays = db.prepare('SELECT date, name, scope FROM holidays ORDER BY date').all();
    assert.equal(holidays.length, 16);
    assert.deepEqual(holidays.at(0), { date: '2026-11-02', name: 'Finados', scope: 'national' });
    assert.deepEqual(holidays.at(-1), { date: '2027-12-25', name: 'Natal', scope: 'national' });
    assert.deepEqual(holidays.find(item => item.date === '2027-05-27'), { date: '2027-05-27', name: 'Corpus Christi', scope: 'municipal' });
    assert.ok(holidays.some(item => item.date === '2027-03-26' && item.name === 'Sexta-feira Santa'));
    assert.ok(!holidays.some(item => item.date === '2027-03-29'), 'Aniversário de Curitiba is not an official holiday');
    assert.ok(!holidays.some(item => item.date === '2027-12-19'), 'Paraná has no statutory state holiday');
  } finally { db.close(); }
});
