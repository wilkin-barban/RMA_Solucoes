import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import Database from 'better-sqlite3';
import { openDatabase, migrate } from '../src/db.js';
import Fastify from 'fastify';
import { registerResources } from '../src/routes/resources.js';

test('legacy clients and both contract modes migrate without inventing client data or changing terms', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-v2-'));
  try {
    const path = join(dir, 'legacy.db');
    const legacy = new Database(path);
    legacy.exec(`CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT, created_at TEXT);
      CREATE TABLE contracts (id TEXT PRIMARY KEY, client_id TEXT, billing_mode TEXT, included_visits INTEGER, retainer_fee_cents INTEGER, active INTEGER, created_at TEXT);
      CREATE TABLE monthly_closings (id TEXT PRIMARY KEY, snapshot_json TEXT);
      INSERT INTO monthly_closings VALUES ('closed', '{"total":15000,"detail":[1,2]}');
      INSERT INTO clients VALUES ('c', 'Legacy', '2020');
      INSERT INTO contracts VALUES ('h', 'c', 'HOURLY_FROM_FIRST_VISIT', 0, 0, 1, '2020');
      INSERT INTO contracts VALUES ('r', 'c', 'RETAINER_WITH_INCLUDED_VISITS', 3, 15000, 1, '2020');
      PRAGMA user_version = 1`);
    legacy.close();
    for (let i = 0; i < 2; i++) {
      const db = openDatabase(path);
      try {
        assert.equal(db.prepare("SELECT cnpj FROM clients WHERE id='c'").get().cnpj, null);
        assert.equal(db.prepare("SELECT snapshot_json FROM monthly_closings WHERE id='closed'").get().snapshot_json, '{"total":15000,"detail":[1,2]}');
        assert.deepEqual(db.prepare('SELECT id, billing_mode, contract_type, included_visits, retainer_fee_cents, payment_term_days FROM contracts ORDER BY id').all(), [
          { id: 'h', billing_mode: 'HOURLY_FROM_FIRST_VISIT', contract_type: 'VARIABLE', included_visits: 0, retainer_fee_cents: 0, payment_term_days: 30 },
          { id: 'r', billing_mode: 'RETAINER_WITH_INCLUDED_VISITS', contract_type: 'VARIABLE', included_visits: 3, retainer_fee_cents: 15000, payment_term_days: 30 }
        ]);
        assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
      } finally { db.close(); }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('migration retains duplicate live CNPJs and protects new writes', () => {
  const db = new Database(':memory:');
  try {
    db.exec(`CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT, cnpj TEXT, created_at TEXT, deleted_at TEXT);
      CREATE TABLE contracts (id TEXT PRIMARY KEY, client_id TEXT, billing_mode TEXT, included_visits INTEGER, retainer_fee_cents INTEGER, active INTEGER, created_at TEXT);
      CREATE TABLE monthly_closings (id TEXT PRIMARY KEY, snapshot_json TEXT);
      PRAGMA user_version = 1`);
    const insert = db.prepare('INSERT INTO clients (id, name, cnpj, created_at) VALUES (?, ?, ?, ?)');
    insert.run('a', 'First', '11222333000181', '2020');
    insert.run('b', 'Second', '11.222.333/0001-81', '2020');
    const before = db.prepare('SELECT * FROM clients ORDER BY id').all();
    migrate(db);
    assert.deepEqual(db.prepare('SELECT * FROM clients ORDER BY id').all(), before.map(row => ({ ...row, deleted_by: null, endereco: null, whatsapp: null })));
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='clients_live_cnpj_normalized_unique'").get(), undefined);
    assert.throws(() => insert.run('c', 'Third', '11222333000181', '2020'), /cnpj_already_used/);
  } finally { db.close(); }
});

test('migration retains spaced duplicates even when the older unique index exists', () => {
  const db = new Database(':memory:');
  try {
    db.exec(`CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT, cnpj TEXT, created_at TEXT, deleted_at TEXT);
      CREATE TABLE contracts (id TEXT PRIMARY KEY, client_id TEXT, billing_mode TEXT, included_visits INTEGER, retainer_fee_cents INTEGER, active INTEGER, created_at TEXT);
      CREATE TABLE monthly_closings (id TEXT PRIMARY KEY, snapshot_json TEXT);
      CREATE UNIQUE INDEX clients_live_cnpj_unique ON clients (replace(replace(replace(cnpj, '.', ''), '/', ''), '-', '')) WHERE deleted_at IS NULL AND cnpj IS NOT NULL;
      PRAGMA user_version = 1`);
    const insert = db.prepare('INSERT INTO clients (id, name, cnpj, created_at) VALUES (?, ?, ?, ?)');
    insert.run('a', 'First', '11222333000181', '2020');
    insert.run('b', 'Second', ' 11.222.333/0001-81 ', '2020');
    const before = db.prepare('SELECT * FROM clients ORDER BY id').all();
    migrate(db);
    assert.deepEqual(db.prepare('SELECT * FROM clients ORDER BY id').all(), before.map(row => ({ ...row, deleted_by: null, endereco: null, whatsapp: null })));
    assert.throws(() => insert.run('c', 'Third', ' 11.222.333/0001-81 ', '2020'), /cnpj_already_used|UNIQUE/);
  } finally { db.close(); }
});

test('opening a legacy file with duplicate clients succeeds repeatedly without rewriting them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-duplicate-start-'));
  try {
    const path = join(dir, 'legacy.sqlite'), legacy = new Database(path);
    legacy.exec(`CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT, cnpj TEXT, created_at TEXT, deleted_at TEXT);
      CREATE TABLE contracts (id TEXT PRIMARY KEY, client_id TEXT, billing_mode TEXT, included_visits INTEGER, retainer_fee_cents INTEGER, active INTEGER, created_at TEXT);
      CREATE TABLE monthly_closings (id TEXT PRIMARY KEY, snapshot_json TEXT);
      INSERT INTO clients VALUES ('a','First','11222333000181','2020',NULL), ('b','Second',' 11.222.333/0001-81 ','2020',NULL); PRAGMA user_version = 1`);
    legacy.close();
    for (let i = 0; i < 2; i++) { const db = openDatabase(path); try { assert.deepEqual(db.prepare('SELECT id, cnpj FROM clients ORDER BY id').all(), [{ id: 'a', cnpj: '11222333000181' }, { id: 'b', cnpj: ' 11.222.333/0001-81 ' }]); } finally { db.close(); } }
    const result = spawnSync(process.execPath, ['packages/backend/scripts/trash-rollback.mjs', '--yes'], { env: { PATH: process.env.PATH, DATABASE_PATH: path, BACKUP_DIR: join(dir, 'backups') }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const backup = new Database(result.stdout.trim(), { readonly: true, fileMustExist: true }); try { assert.equal(backup.prepare("SELECT count(*) n FROM sqlite_master WHERE type='trigger' AND name LIKE 'clients_cnpj_guard_%'").get().n, 2); assert.equal(backup.prepare('SELECT count(*) n FROM clients').get().n, 2); } finally { backup.close(); }
    const rolled = new Database(path, { readonly: true }); try { assert.deepEqual(rolled.prepare('SELECT id, cnpj FROM clients ORDER BY id').all(), [{ id: 'a', cnpj: '11222333000181' }, { id: 'b', cnpj: ' 11.222.333/0001-81 ' }]); assert.equal(rolled.prepare("SELECT count(*) n FROM sqlite_master WHERE type='trigger' AND name LIKE 'clients_cnpj_guard_%'").get().n, 0); } finally { rolled.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('legacy duplicates remain visible and can be explicitly corrected through the API', async () => {
  const db = new Database(':memory:');
  const app = Fastify(); app.decorate('authenticate', async () => {});
  try {
    db.exec(`CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT, cnpj TEXT, created_at TEXT, deleted_at TEXT);
      CREATE TABLE contracts (id TEXT PRIMARY KEY, client_id TEXT, billing_mode TEXT, included_visits INTEGER, retainer_fee_cents INTEGER, active INTEGER, created_at TEXT);
      CREATE TABLE monthly_closings (id TEXT PRIMARY KEY, snapshot_json TEXT); PRAGMA user_version = 1`);
    const a = '11111111-1111-4111-8111-111111111111', b = '22222222-2222-4222-8222-222222222222';
    const insert = db.prepare('INSERT INTO clients (id, name, cnpj, created_at) VALUES (?, ?, ?, ?)');
    insert.run(a, 'First', '11222333000181', '2020'); insert.run(b, 'Second', ' 11.222.333/0001-81 ', '2020');
    migrate(db); registerResources(app, { db });
    const clients = await app.inject({ method: 'GET', url: '/api/clients' });
    assert.deepEqual(clients.json().map(c => [c.id, c.name, c.cnpj]), [[a, 'First', '11222333000181'], [b, 'Second', ' 11.222.333/0001-81 ']]);
    const conflicts = await app.inject({ method: 'GET', url: '/api/clients/cnpj-conflicts' });
    assert.deepEqual(conflicts.json(), [{ cnpj: '11222333000181', clients: clients.json() }]);
    const duplicate = await app.inject({ method: 'POST', url: '/api/clients', payload: { name: 'Third', cnpj: '11222333000181' } });
    assert.equal(duplicate.statusCode, 409); assert.equal(duplicate.json().error, 'cnpj_already_used');
    const correction = await app.inject({ method: 'PUT', url: `/api/clients/${b}`, payload: { name: 'Second', cnpj: '11444777000161' } });
    assert.equal(correction.statusCode, 200, correction.body);
    assert.deepEqual((await app.inject({ method: 'GET', url: '/api/clients/cnpj-conflicts' })).json(), []);
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='clients_live_cnpj_normalized_unique'").get());
    assert.throws(() => insert.run('third', 'Third', '11222333000181', '2020'), /UNIQUE|cnpj_already_used/);
  } finally { await app.close(); db.close(); }
});

test('migration adds space-aware uniqueness alongside an existing older index', () => {
  const db = new Database(':memory:');
  try {
    db.exec(`CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT, cnpj TEXT, created_at TEXT, deleted_at TEXT);
      CREATE TABLE contracts (id TEXT PRIMARY KEY, client_id TEXT, billing_mode TEXT, included_visits INTEGER, retainer_fee_cents INTEGER, active INTEGER, created_at TEXT);
      CREATE TABLE monthly_closings (id TEXT PRIMARY KEY, snapshot_json TEXT);
      CREATE UNIQUE INDEX clients_live_cnpj_unique ON clients (replace(replace(replace(cnpj, '.', ''), '/', ''), '-', '')) WHERE deleted_at IS NULL AND cnpj IS NOT NULL;
      INSERT INTO clients VALUES ('a', 'First', ' 11.222.333/0001-81 ', '2020', NULL);
      PRAGMA user_version = 1`);
    migrate(db);
    migrate(db);
    assert.equal(db.prepare("SELECT cnpj FROM clients WHERE id='a'").get().cnpj, ' 11.222.333/0001-81 ');
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='clients_live_cnpj_unique'").get());
    assert.throws(() => db.prepare("INSERT INTO clients (id, name, cnpj, created_at) VALUES ('b', 'Second', '11222333000181', '2020')").run(), /UNIQUE/);
  } finally { db.close(); }
});

test('trash rollback preserves its backup and removes both generations of CNPJ indexes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-cnpj-rollback-'));
  try {
    const path = join(dir, 'test.sqlite');
    const db = openDatabase(path);
    db.exec(`CREATE UNIQUE INDEX clients_live_cnpj_unique ON clients (replace(replace(replace(cnpj, '.', ''), '/', ''), '-', '')) WHERE deleted_at IS NULL AND cnpj IS NOT NULL`);
    db.prepare("INSERT INTO clients (id, name, cnpj, created_at) VALUES ('a', 'First', ' 11.222.333/0001-81 ', '2020')").run();
    db.close();
    const result = spawnSync(process.execPath, ['packages/backend/scripts/trash-rollback.mjs', '--yes'], { env: { PATH: process.env.PATH, DATABASE_PATH: path, BACKUP_DIR: join(dir, 'backups') }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const backup = new Database(result.stdout.trim(), { readonly: true, fileMustExist: true });
    try {
      assert.equal(backup.prepare("SELECT cnpj FROM clients WHERE id='a'").get().cnpj, ' 11.222.333/0001-81 ');
      assert.equal(backup.prepare("SELECT count(*) n FROM sqlite_master WHERE type='index' AND name IN ('clients_live_cnpj_unique', 'clients_live_cnpj_normalized_unique')").get().n, 2);
    } finally { backup.close(); }
    const rolled = new Database(path, { readonly: true, fileMustExist: true });
    try {
      assert.equal(rolled.prepare("SELECT cnpj FROM clients WHERE id='a'").get().cnpj, ' 11.222.333/0001-81 ');
      assert.equal(rolled.prepare("SELECT count(*) n FROM sqlite_master WHERE type='index' AND name IN ('clients_live_cnpj_unique', 'clients_live_cnpj_normalized_unique')").get().n, 0);
      assert.ok(!rolled.pragma('table_info(clients)').some(column => column.name === 'deleted_at'));
    } finally { rolled.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('partial index rejects spaced legacy variants', () => {
  const db = openDatabase(':memory:');
  try {
    const insert = db.prepare('INSERT INTO clients (id, name, cnpj, created_at) VALUES (?, ?, ?, ?)');
    insert.run('a', 'First', ' 11.222. 333/0001-81 ', '2020');
    assert.throws(() => insert.run('b', 'Second', '11222333000181', '2020'), /UNIQUE/);
    assert.equal(db.prepare('SELECT cnpj FROM clients WHERE id = ?').get('a').cnpj, ' 11.222. 333/0001-81 ');
  } finally { db.close(); }
});

test('partial index enforces formatted CNPJ uniqueness while permitting deleted and null values', () => {
  const db = openDatabase(':memory:');
  try {
    const insert = db.prepare('INSERT INTO clients (id, name, cnpj, created_at, deleted_at) VALUES (?, ?, ?, ?, ?)');
    insert.run('a', 'First', '11222333000181', '2020', null);
    assert.throws(() => insert.run('b', 'Duplicate', '11.222.333/0001-81', '2020', null), /UNIQUE/);
    insert.run('c', 'Deleted', '11.222.333/0001-81', '2020', '2021');
    insert.run('d', 'No CNPJ', null, '2020', null);
    insert.run('e', 'No CNPJ either', null, '2020', null);
  } finally { db.close(); }
});

test('contract schema supports fixed and variable types and rejects invalid terms', () => {
  const db = openDatabase(':memory:');
  try {
    db.prepare("INSERT INTO clients (id, name, created_at) VALUES ('c','Client','2020')").run();
    const insert = db.prepare("INSERT INTO contracts (id,client_id,billing_mode,created_at,contract_type,monthly_fee_cents,payment_term_days) VALUES (?, 'c', 'HOURLY_FROM_FIRST_VISIT', '2020', ?, ?, ?)");
    insert.run('fixed', 'FIXED_MONTHLY', 120000, 45);
    assert.deepEqual(db.prepare("SELECT contract_type, monthly_fee_cents, payment_term_days FROM contracts WHERE id='fixed'").get(), { contract_type: 'FIXED_MONTHLY', monthly_fee_cents: 120000, payment_term_days: 45 });
    assert.throws(() => insert.run('bad-type', 'OTHER', 0, 30));
    assert.throws(() => insert.run('bad-fee', 'VARIABLE', -1, 30));
    assert.throws(() => insert.run('bad-term', 'VARIABLE', 0, -1));
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM contracts').get().n, 1);
  } finally { db.close(); }
});
