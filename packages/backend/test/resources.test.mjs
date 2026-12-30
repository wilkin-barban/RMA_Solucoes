import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload, config } from './helpers.mjs';
import { randomUUID } from 'node:crypto';
import { resolveSchedule } from '../src/services/calculation.js';
import { openDatabase } from '../src/db.js';
import { buildApp } from '../src/app.js';
import Database from 'better-sqlite3';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('private routes reject missing sessions and CRUD requires valid payloads', async () => {
  const { app, headers, clientId, equipmentId } = await setup();
  try {
    assert.equal((await app.inject({ method: 'GET', url: '/api/clients' })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: ' ' } })).statusCode, 400);
    const created = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Padaria Nova', cnpj: '11222333000181' } });
    assert.equal(created.statusCode, 201);
    assert.equal((await app.inject({ method: 'GET', url: '/api/clients', headers })).json().length, 2);
    assert.equal((await app.inject({ method: 'PUT', url: `/api/clients/${clientId}`, headers, payload: { name: 'Casa Croissant II' } })).json().name, 'Casa Croissant II');
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/clients/${clientId}`, headers })).statusCode, 409);
    assert.equal((await app.inject({ method: 'GET', url: `/api/equipments?clientId=${clientId}`, headers })).json()[0].name, 'Forno Ramalhos');
    assert.equal((await app.inject({ method: 'POST', url: '/api/equipments', headers, payload: { clientId, name: 'Novo', category: 'fria' } })).statusCode, 201);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/equipments/${equipmentId}`, headers })).statusCode, 204);
    assert.equal((await app.inject({ method: 'POST', url: '/api/holidays', headers, payload: { date: '2026-09-07', name: 'Independência', scope: 'national' } })).statusCode, 201);
    assert.equal((await app.inject({ method: 'GET', url: '/api/holidays', headers })).json()[0].date, '2026-09-07');
  } finally { await app.close(); }
});

test('client edit and delete protect linked equipment and contracts', async () => {
  const { app, db, headers, clientId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Cliente', cnpj: '11222333000181' } });
    const id = created.json().id;
    const updated = await app.inject({ method: 'PUT', url: `/api/clients/${id}`, headers, payload: { name: 'Novo nome' } });
    assert.equal(updated.json().name, 'Novo nome');
    await app.inject({ method: 'POST', url: '/api/equipments', headers, payload: { clientId: id, name: 'Forno' } });
    const conflict = await app.inject({ method: 'DELETE', url: `/api/clients/${id}`, headers });
    assert.equal(conflict.statusCode, 409);
    assert.equal(conflict.json().error, 'client_has_equipments');
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/clients/${clientId}`, headers })).json().error, 'client_has_contracts');
    db.prepare('DELETE FROM equipments WHERE client_id = ?').run(id);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/clients/${id}`, headers })).statusCode, 204);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/clients/${id}`, headers })).statusCode, 404);
  } finally { await app.close(); }
});

test('client trash permits trashed contracts and guards contract restore', async () => {
  const { app, db, headers, clientId, contractId } = await setup();
  try {
    db.prepare('DELETE FROM equipments WHERE client_id = ?').run(clientId);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}`, headers })).statusCode, 204);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/clients/${clientId}`, headers })).statusCode, 204);
    assert.deepEqual((await app.inject({ method: 'GET', url: '/api/clients', headers })).json(), []);
    const trash = (await app.inject({ method: 'GET', url: '/api/trash', headers })).json();
    assert.equal(trash.clients[0].id, clientId);
    assert.equal(trash.contracts[0].clientTrashed, true);
    assert.equal((await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/restore`, headers })).json().error, 'client_trashed');
    assert.equal((await app.inject({ method: 'POST', url: `/api/clients/${clientId}/restore`, headers })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/restore`, headers })).statusCode, 200);
  } finally { await app.close(); }
});

test('purge backs up, deletes in dependency order and lists audit actors', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-purge-'));
  const { app, db, headers, clientId, contractId } = await setup();
  const previous = app.config.backupDir;
  app.config.backupDir = directory;
  try {
    db.prepare('DELETE FROM equipments WHERE client_id = ?').run(clientId);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}`, headers })).statusCode, 204);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/clients/${clientId}`, headers })).statusCode, 204);
    // R4-H04: with the contract already in the trash, emptying the clients is allowed and takes
    // the trashed contract with it — a contract cannot outlive its client.
    const response = await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'clients' } });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().removed, { clients: 1, contracts: 1 });
    const snapshot = new Database(response.json().backup, { readonly: true, fileMustExist: true });
    assert.ok(snapshot.prepare('SELECT 1 FROM clients WHERE id = ?').get(clientId));
    assert.ok(snapshot.prepare('SELECT 1 FROM rate_schedules WHERE contract_id = ?').get(contractId));
    snapshot.close();
    assert.equal(db.prepare('SELECT count(*) n FROM clients WHERE id = ?').get(clientId).n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM rate_schedules WHERE contract_id = ?').get(contractId).n, 0);
    const audit = (await app.inject({ method: 'GET', url: '/api/audit?limit=100', headers })).json();
    assert.ok(audit.some(row => row.action === 'client.purged' && row.actor === 'Operador'));
    assert.ok(audit.some(row => row.action === 'contract.purged' && row.actor === 'Operador'));
    assert.ok(audit.every((row, i) => !i || audit[i - 1].createdAt >= row.createdAt));
    assert.equal((await app.inject({ method: 'GET', url: '/api/audit?limit=1', headers })).json().length, 1);
    assert.equal((await app.inject({ method: 'GET', url: '/api/audit' })).statusCode, 401);
    const owner = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Cliente para rotação de backups', cnpj: '11222333000181' } });
    assert.equal(owner.statusCode, 201, owner.body);
    for (let i = 0; i < 6; i++) {
      const extra = await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId: owner.json().id, billingMode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: 0, retainerFeeCents: 0 } });
      await app.inject({ method: 'DELETE', url: `/api/contracts/${extra.json().id}`, headers });
      assert.equal((await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'contracts' } })).statusCode, 200);
    }
    assert.equal(readdirSync(directory).length, 5);
  } finally { app.config.backupDir = previous; await app.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('purge leaves data intact if backup or audit fails', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-purge-fail-'));
  const { app, db, headers, contractId } = await setup();
  const previous = app.config.backupDir;
  try {
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}`, headers })).statusCode, 204);
    // A regular file cannot be used as a backup directory.
    const { writeFileSync } = await import('node:fs');
    app.config.backupDir = join(directory, 'not-a-directory');
    writeFileSync(app.config.backupDir, 'x');
    assert.equal((await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'contracts' } })).statusCode, 500);
    assert.ok(db.prepare('SELECT 1 FROM rate_schedules WHERE contract_id = ?').get(contractId));
    app.config.backupDir = directory;
    db.exec("CREATE TRIGGER fail_purge BEFORE INSERT ON audit_events WHEN NEW.action = 'contract.purged' BEGIN SELECT RAISE(ABORT, 'audit failure'); END");
    assert.equal((await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'contracts' } })).statusCode, 500);
    assert.ok(db.prepare('SELECT 1 FROM contracts WHERE id = ?').get(contractId));
    assert.ok(db.prepare('SELECT 1 FROM rate_schedules WHERE contract_id = ?').get(contractId));
  } finally { app.config.backupDir = previous; await app.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('trashed parents reject operations across resources', async () => {
  const { app, db, headers, clientId, contractId, equipmentId } = await setup();
  try {
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const entryId = entry.json().id;
    const closing = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
    const closingId = closing.json().id;
    db.prepare("UPDATE clients SET deleted_at = '2026-01-01' WHERE id = ?").run(clientId);
    assert.deepEqual((await app.inject({ method: 'GET', url: '/api/contracts', headers })).json(), []);
    const cases = [
      ['POST', '/api/contracts', { clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
      ['POST', '/api/equipments', { clientId, name: 'x' }],
      ['PUT', `/api/equipments/${equipmentId}`, { clientId, name: 'x' }],
      ['DELETE', `/api/equipments/${equipmentId}`],
      ['POST', '/api/entries', entryPayload({ contractId })],
      ['POST', '/api/entries/preview', entryPayload({ contractId })],
      ['PUT', `/api/entries/${entryId}`, entryPayload({ contractId })],
      ['DELETE', `/api/entries/${entryId}`],
      ['GET', `/api/contracts/${contractId}/months/2026-09/summary`],
      ['POST', '/api/closings', { contractId, month: '2026-10' }],
      ['POST', `/api/closings/${closingId}/transition`, { to: 'SENT' }],
      ['POST', `/api/contracts/${contractId}/rates`, {}]
    ];
    for (const [method, url, payload] of cases) {
      const response = await app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
      assert.equal(response.statusCode, 404, `${method} ${url}: ${response.body}`);
    }
    db.prepare('UPDATE clients SET deleted_at = NULL WHERE id = ?').run(clientId);
    db.prepare("UPDATE contracts SET deleted_at = '2026-01-01' WHERE id = ?").run(contractId);
    for (const [method, url, payload] of cases.slice(4)) {
      const response = await app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
      assert.equal(response.statusCode, 404, `${method} ${url}: ${response.body}`);
    }
  } finally { await app.close(); }
});

test('trash preserves rates, records actor and restores contracts', async () => {
  const { app, db, headers, clientId, contractId } = await setup();
  try {
    const actor = db.prepare('SELECT id FROM users').get().id;
    const rates = db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId);
    const active = (await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/restore`, headers }));
    assert.equal(active.statusCode, 409);
    assert.equal(active.json().error, 'contract_not_deleted');
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}`, headers })).statusCode, 204);
    assert.deepEqual(db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId), rates);
    assert.deepEqual((await app.inject({ method: 'GET', url: '/api/contracts', headers })).json(), []);
    assert.deepEqual((await app.inject({ method: 'GET', url: `/api/contracts?clientId=${clientId}`, headers })).json(), []);
    const trash = (await app.inject({ method: 'GET', url: '/api/contracts/trash', headers })).json();
    assert.equal(trash.length, 1);
    assert.equal(trash[0].clientName, 'Casa Croissant');
    assert.equal(trash[0].deletedBy, actor);
    assert.ok(!Number.isNaN(Date.parse(trash[0].deletedAt)));
    const payload = { effectiveFrom: '2027-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000 };
    for (const [method, url] of [['POST', `/api/contracts/${contractId}/rates`], ['PUT', `/api/contracts/${contractId}/rates/${rates[0].id}`], ['DELETE', `/api/contracts/${contractId}/rates/${rates[0].id}`]]) {
      assert.equal((await app.inject({ method, url, headers, ...(method === 'DELETE' ? {} : { payload }) })).statusCode, 404);
    }
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}`, headers })).statusCode, 404);
    const restored = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/restore`, headers });
    assert.equal(restored.statusCode, 200);
    assert.equal(restored.json().id, contractId);
    assert.deepEqual((await app.inject({ method: 'GET', url: '/api/contracts/trash', headers })).json(), []);
    assert.deepEqual(db.prepare('SELECT action, actor_id FROM audit_events ORDER BY rowid').all(), [{ action: 'contract.trashed', actor_id: actor }, { action: 'contract.restored', actor_id: actor }]);
    assert.equal((await app.inject({ method: 'POST', url: `/api/contracts/${randomUUID()}/restore`, headers })).statusCode, 404);
  } finally { await app.close(); }
});

test('contract deletion preserves service entries and rates', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    assert.equal(entry.statusCode, 201);
    const rates = db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId);
    const response = await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}`, headers });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, 'contract_has_entries');
    assert.ok(db.prepare('SELECT 1 FROM contracts WHERE id = ?').get(contractId));
    assert.ok(db.prepare('SELECT 1 FROM service_entries WHERE contract_id = ?').get(contractId));
    assert.deepEqual(db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId), rates);
  } finally { await app.close(); }
});

test('contract deletion preserves draft closings and their events', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const date = new Date().toISOString(), closingId = randomUUID();
    db.prepare("INSERT INTO monthly_closings (id, contract_id, month, state, created_at, updated_at) VALUES (?, ?, '2026-09', 'DRAFT', ?, ?)").run(closingId, contractId, date, date);
    db.prepare("INSERT INTO closing_events (id, closing_id, action, to_state, created_at) VALUES (?, ?, 'CREATE', 'DRAFT', ?)").run(randomUUID(), closingId, date);
    const rates = db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId);
    const response = await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}`, headers });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, 'contract_has_closings');
    assert.ok(db.prepare('SELECT 1 FROM contracts WHERE id = ?').get(contractId));
    assert.ok(db.prepare('SELECT 1 FROM monthly_closings WHERE id = ?').get(closingId));
    assert.ok(db.prepare('SELECT 1 FROM closing_events WHERE closing_id = ?').get(closingId));
    assert.deepEqual(db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId), rates);
  } finally { await app.close(); }
});

test('contract deletion rolls back on audit failure', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const rates = db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId);
    db.exec("CREATE TRIGGER fail_contract_delete BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT, 'forced failure'); END");
    const response = await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}`, headers });
    assert.equal(response.statusCode, 500);
    assert.equal(db.prepare('SELECT deleted_at FROM contracts WHERE id = ?').get(contractId).deleted_at, null);
    assert.deepEqual(db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId), rates);
  } finally { await app.close(); }
});

test('rate vintages reject duplicates and overlaps and close adjacent open ranges', async () => {
  const { app, db, headers, contractId } = await setup();
  const post = (effectiveFrom, effectiveTo = null) => app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
    effectiveFrom, effectiveTo, normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000
  } });
  try {
    const initial = db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId);
    let response = await post('2026-01-01');
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, 'duplicate_effective_from');
    assert.deepEqual(db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId), initial);
    response = await post('2026-09-01');
    assert.equal(response.statusCode, 201);
    assert.equal(db.prepare('SELECT effective_to FROM rate_schedules WHERE contract_id = ? AND effective_from = ?').get(contractId, '2026-01-01').effective_to, '2026-08-31');
    response = await post('2026-05-01');
    assert.equal(response.statusCode, 409);
    response = await post('2027-01-01');
    assert.equal(response.statusCode, 201);
    const beforeOverlap = db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ? ORDER BY effective_from').all(contractId);
    response = await post('2026-12-01', '2027-02-01');
    assert.equal(response.statusCode, 409);
    assert.deepEqual(db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ? ORDER BY effective_from').all(contractId), beforeOverlap);
    assert.equal(db.prepare('SELECT effective_to FROM rate_schedules WHERE contract_id = ? AND effective_from = ?').get(contractId, '2026-09-01').effective_to, '2026-12-31');
    assert.equal(resolveSchedule(db, contractId, '2026-10-01').normalRateCents, 25000);
  } finally { await app.close(); }
});

test('new open rate is bounded by the next vintage and legacy duplicates resolve deterministically', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE rate_schedules SET effective_to = '2026-03-31' WHERE contract_id = ?").run(contractId);
    const insert = db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end,
      normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
      VALUES (?, ?, ?, ?, '08:00', '18:00', '22:00', ?, 30000, 35000, 60, 60, ?)`);
    insert.run(randomUUID(), contractId, '2026-09-01', null, 30000, '2026-01-01');
    insert.run(randomUUID(), contractId, '2026-09-01', null, 40000, '2026-02-01');
    assert.equal(resolveSchedule(db, contractId, '2026-09-02').normalRateCents, 40000);
    const response = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-04-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000
    } });
    assert.equal(response.statusCode, 201);
    assert.equal(response.json().effectiveTo, '2026-08-31');
    assert.equal(resolveSchedule(db, contractId, '2026-08-31').normalRateCents, 25000);
    assert.equal(resolveSchedule(db, contractId, '2026-09-01').normalRateCents, 40000);
  } finally { await app.close(); }
});

test('version 1 on-disk database retains legacy clients and duplicate rates on reopen', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'rma-legacy-v1-')), 'legacy.sqlite');
  const legacy = new Database(path);
  legacy.exec(`CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE contracts (id TEXT PRIMARY KEY, client_id TEXT NOT NULL, billing_mode TEXT NOT NULL, included_visits INTEGER NOT NULL DEFAULT 0, retainer_fee_cents INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
    CREATE TABLE rate_schedules (id TEXT PRIMARY KEY, contract_id TEXT NOT NULL, effective_from TEXT NOT NULL, effective_to TEXT, normal_start TEXT NOT NULL, normal_end TEXT NOT NULL, extra_end TEXT NOT NULL, normal_rate_cents INTEGER NOT NULL, extra_rate_cents INTEGER NOT NULL, special_rate_cents INTEGER NOT NULL, lunch_minutes INTEGER NOT NULL DEFAULT 60, dinner_minutes INTEGER NOT NULL DEFAULT 60, created_at TEXT NOT NULL);
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
    PRAGMA user_version = 1;`);
  const clientId = randomUUID(), contractId = randomUUID(), legacyUserId = randomUUID();
  legacy.prepare('INSERT INTO clients VALUES (?, ?, ?)').run(clientId, 'Legacy client', '2020-01-01');
  legacy.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(legacyUserId, 'legacy@example.com', 'Legacy', 'scrypt$legacy$legacy', '2020-01-01');
  legacy.prepare("INSERT INTO contracts (id, client_id, billing_mode, created_at) VALUES (?, ?, 'HOURLY_FROM_FIRST_VISIT', '2020-01-01')").run(contractId, clientId);
  const add = legacy.prepare("INSERT INTO rate_schedules VALUES (?, ?, '2020-01-01', NULL, '08:00', '18:00', '22:00', ?, 200, 300, 60, 60, ?)");
  add.run(randomUUID(), contractId, 100, '2020-01-01');
  add.run(randomUUID(), contractId, 150, '2020-02-01');
  legacy.close();
  const db = openDatabase(path);
  try {
    assert.equal(db.pragma('user_version', { simple: true }), 1);
    assert.equal(db.prepare('SELECT name FROM clients WHERE id = ?').get(clientId).name, 'Legacy client');
    assert.equal(db.prepare('SELECT count(*) AS n FROM rate_schedules').get().n, 2);
    assert.equal(resolveSchedule(db, contractId, '2026-01-01').normalRateCents, 150);
    const app = buildApp({ db, config });
    try {
      await app.ready();
      const headers = { authorization: `Bearer ${app.jwt.sign({ sub: legacyUserId })}` };
      const clients = await app.inject({ method: 'GET', url: '/api/clients', headers });
      assert.deepEqual(clients.json(), [{ id: clientId, name: 'Legacy client', cnpj: null, endereco: null, whatsapp: null }]);
      const rates = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers });
      assert.equal(rates.statusCode, 200);
      assert.equal(rates.json().length, 2);
      const duplicate = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
        effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000
      } });
      assert.equal(duplicate.statusCode, 409);
      assert.equal(duplicate.json().error, 'duplicate_effective_from');
      assert.deepEqual((await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers })).json(), rates.json());
    } finally { await app.close(); }
  } finally { db.close(); }
});

test('complete legacy ties resolve consistently across a closed month', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const insert = db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end,
      normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
      VALUES (?, ?, '2026-10-01', NULL, '08:00', '18:00', '22:00', ?, 30000, 35000, 60, 60, '2026-01-01')`);
    insert.run('ffffffff-ffff-4fff-8fff-ffffffffffff', contractId, 40000);
    insert.run('00000000-0000-4000-8000-000000000001', contractId, 30000);
    const date = new Date().toISOString();
    db.prepare("INSERT INTO monthly_closings (id, contract_id, month, state, created_at, updated_at) VALUES (?, ?, '2026-11', 'SENT', ?, ?)").run(randomUUID(), contractId, date, date);
    assert.equal(resolveSchedule(db, contractId, '2026-11-01').normalRateCents, 40000);
    const response = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-08-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000
    } });
    assert.equal(response.statusCode, 201);
    assert.equal(resolveSchedule(db, contractId, '2026-11-01').normalRateCents, 40000);
  } finally { await app.close(); }
});

test('insert failure rolls back the previous rate update through the API', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const url = `/api/contracts/${contractId}/rates`;
    const before = (await app.inject({ method: 'GET', url, headers })).json();
    assert.equal(before[0].effectiveTo, null);
    db.exec("CREATE TRIGGER fail_rate_insert BEFORE INSERT ON rate_schedules WHEN EXISTS (SELECT 1 FROM rate_schedules WHERE contract_id = NEW.contract_id AND effective_to = '2026-07-31') BEGIN SELECT RAISE(ABORT, 'forced insert failure after update'); END");
    const response = await app.inject({ method: 'POST', url, headers, payload: {
      effectiveFrom: '2026-08-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000
    } });
    assert.equal(response.statusCode, 500);
    const after = await app.inject({ method: 'GET', url, headers });
    assert.equal(after.statusCode, 200);
    assert.deepEqual(after.json(), before);
  } finally { await app.close(); }
});

test('explicit range chaining onto an open previous rate closes it the day before', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const url = `/api/contracts/${contractId}/rates`;
    const before = await app.inject({ method: 'GET', url, headers });
    assert.equal(before.statusCode, 200);
    assert.equal(before.json()[0].effectiveTo, null);
    // Auditoria 1712I: this used to be rejected as an overlap, and closing the
    // previous by hand was rejected as a coverage gap — a dead end. An open
    // previous now chains: it closes the day before the new vintage starts,
    // whether or not the new vintage carries its own explicit end.
    const response = await app.inject({ method: 'POST', url, headers, payload: {
      effectiveFrom: '2026-09-01', effectiveTo: '2026-10-31', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000
    } });
    assert.equal(response.statusCode, 201, response.body);
    assert.equal(response.json().effectiveTo, '2026-10-31');
    const after = await app.inject({ method: 'GET', url, headers });
    assert.equal(after.statusCode, 200);
    assert.equal(after.json().length, 2);
    assert.equal(after.json().find(rate => rate.id === before.json()[0].id).effectiveTo, '2026-08-31');
  } finally { await app.close(); }
});

test('explicit nonoverlapping range is accepted without changing the preceding rate', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE rate_schedules SET effective_to = '2026-08-31' WHERE contract_id = ?").run(contractId);
    const url = `/api/contracts/${contractId}/rates`;
    const before = (await app.inject({ method: 'GET', url, headers })).json();
    const response = await app.inject({ method: 'POST', url, headers, payload: {
      effectiveFrom: '2026-09-01', effectiveTo: '2026-10-31', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000
    } });
    assert.equal(response.statusCode, 201);
    assert.equal(response.json().effectiveTo, '2026-10-31');
    const after = (await app.inject({ method: 'GET', url, headers })).json();
    assert.deepEqual(after.find(rate => rate.id === before[0].id), before[0]);
  } finally { await app.close(); }
});

test('explicit overlapping preceding range is rejected without altering rates', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE rate_schedules SET effective_to = '2026-09-30' WHERE contract_id = ?").run(contractId);
    const before = db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId);
    const response = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-09-01', effectiveTo: '2026-10-31', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000
    } });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, 'overlapping_rate_schedule');
    assert.deepEqual(db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId), before);
  } finally { await app.close(); }
});

test('closed month beyond the affected range does not prevent insertion', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end,
      normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
      VALUES (?, ?, '2026-10-01', NULL, '08:00', '18:00', '22:00', 30000, 30000, 35000, 60, 60, '2026-01-01')`).run(randomUUID(), contractId);
    const date = new Date().toISOString();
    db.prepare("INSERT INTO monthly_closings (id, contract_id, month, state, created_at, updated_at) VALUES (?, ?, '2026-11', 'SENT', ?, ?)").run(randomUUID(), contractId, date, date);
    const response = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-08-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000
    } });
    assert.equal(response.statusCode, 201);
    assert.equal(response.json().effectiveTo, '2026-09-30');
    assert.equal(resolveSchedule(db, contractId, '2026-11-01').normalRateCents, 30000);
  } finally { await app.close(); }
});

test('closed legacy fallback after a later finite rate remains protected', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end,
      normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
      VALUES (?, ?, '2026-10-01', '2026-10-31', '08:00', '18:00', '22:00', 30000, 30000, 35000, 60, 60, '2026-01-01')`).run(randomUUID(), contractId);
    const date = new Date().toISOString();
    db.prepare("INSERT INTO monthly_closings (id, contract_id, month, state, created_at, updated_at) VALUES (?, ?, '2026-11', 'PAID', ?, ?)").run(randomUUID(), contractId, date, date);
    const before = db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ? ORDER BY effective_from').all(contractId);
    const closings = db.prepare('SELECT * FROM monthly_closings WHERE contract_id = ?').all(contractId);
    const response = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-08-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000
    } });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, 'closed_month_immutable');
    assert.deepEqual(db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ? ORDER BY effective_from').all(contractId), before);
    assert.deepEqual(db.prepare('SELECT * FROM monthly_closings WHERE contract_id = ?').all(contractId), closings);
    assert.equal(resolveSchedule(db, contractId, '2026-11-01').normalRateCents, 20000);
  } finally { await app.close(); }
});

test('rate insertion is atomic when a closed month would be affected', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const date = new Date().toISOString();
    db.prepare(`INSERT INTO monthly_closings (id, contract_id, month, state, created_at, updated_at) VALUES (?, ?, '2026-09', 'SENT', ?, ?)`).run(randomUUID(), contractId, date, date);
    const before = db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId);
    const closings = db.prepare('SELECT * FROM monthly_closings WHERE contract_id = ?').all(contractId);
    const response = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-08-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 30000, specialRateCents: 35000
    } });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, 'closed_month_immutable');
    assert.deepEqual(db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ?').all(contractId), before);
    assert.deepEqual(db.prepare('SELECT * FROM monthly_closings WHERE contract_id = ?').all(contractId), closings);
  } finally { await app.close(); }
});

test('contract settings are editable but never after a closed month', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const updated = await app.inject({ method: 'PUT', url: `/api/contracts/${contractId}`, headers, payload: { billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 3, retainerFeeCents: 95000 } });
    assert.equal(updated.statusCode, 200);
    assert.equal(updated.json().includedVisits, 3);
    assert.equal(db.prepare('SELECT retainer_fee_cents c FROM contracts WHERE id = ?').get(contractId).c, 95000);
    const date = new Date().toISOString();
    db.prepare("INSERT INTO monthly_closings (id, contract_id, month, state, created_at, updated_at) VALUES (?, ?, '2026-09', 'SENT', ?, ?)").run(randomUUID(), contractId, date, date);
    const blocked = await app.inject({ method: 'PUT', url: `/api/contracts/${contractId}`, headers, payload: { billingMode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: 0, retainerFeeCents: 0 } });
    assert.equal(blocked.statusCode, 409);
    assert.equal(blocked.json().error, 'closed_month_immutable');
  } finally { await app.close(); }
});

test('rate periods can be corrected and deleted while keeping coverage', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const second = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-10-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 21000, extraRateCents: 30000, specialRateCents: 34000
    } });
    assert.equal(second.statusCode, 201);
    const secondId = second.json().id;
    const fixed = await app.inject({ method: 'PUT', url: `/api/contracts/${contractId}/rates/${secondId}`, headers, payload: {
      effectiveFrom: '2026-10-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 21500, extraRateCents: 30000, specialRateCents: 34000
    } });
    assert.equal(fixed.statusCode, 200);
    assert.equal(fixed.json().normalRateCents, 21500);
    const removed = await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}/rates/${secondId}`, headers });
    assert.equal(removed.statusCode, 204);
    const remaining = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers })).json();
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].effectiveTo, null);
    assert.equal(remaining[0].normalRateCents, 20000);
  } finally { await app.close(); }
});

test('deleting the last period is rejected and closed months protect deletion', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const only = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers })).json();
    assert.equal(only.length, 1);
    const last = await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}/rates/${only[0].id}`, headers });
    assert.equal(last.statusCode, 409);
    assert.equal(last.json().error, 'last_rate_schedule');
    const second = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-10-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 21000, extraRateCents: 30000, specialRateCents: 34000
    } });
    const date = new Date().toISOString();
    db.prepare("INSERT INTO monthly_closings (id, contract_id, month, state, created_at, updated_at) VALUES (?, ?, '2026-11', 'SENT', ?, ?)").run(randomUUID(), contractId, date, date);
    const blocked = await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}/rates/${second.json().id}`, headers });
    assert.equal(blocked.statusCode, 409);
    assert.equal(blocked.json().error, 'closed_month_immutable');
    assert.equal((await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers })).json().length, 2);
  } finally { await app.close(); }
});

test('editing the rate of a period used by a closed month is rejected', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const date = new Date().toISOString();
    db.prepare("INSERT INTO monthly_closings (id, contract_id, month, state, created_at, updated_at) VALUES (?, ?, '2026-09', 'SENT', ?, ?)").run(randomUUID(), contractId, date, date);
    const only = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers })).json()[0];
    const before = db.prepare('SELECT * FROM rate_schedules WHERE id = ?').get(only.id);
    const response = await app.inject({ method: 'PUT', url: `/api/contracts/${contractId}/rates/${only.id}`, headers, payload: {
      effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25500, extraRateCents: 28600, specialRateCents: 33000
    } });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, 'closed_month_immutable');
    assert.deepEqual(db.prepare('SELECT * FROM rate_schedules WHERE id = ?').get(only.id), before);
  } finally { await app.close(); }
});

test('moving a period start keeps earlier dates covered or is rejected', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const only = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers })).json()[0];
    const gap = await app.inject({ method: 'PUT', url: `/api/contracts/${contractId}/rates/${only.id}`, headers, payload: {
      effectiveFrom: '2026-01-15', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000
    } });
    assert.equal(gap.statusCode, 409);
    assert.equal(gap.json().error, 'coverage_gap');
    const second = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-10-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 21000, extraRateCents: 30000, specialRateCents: 34000
    } });
    const moved = await app.inject({ method: 'PUT', url: `/api/contracts/${contractId}/rates/${second.json().id}`, headers, payload: {
      effectiveFrom: '2026-10-10', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 21000, extraRateCents: 30000, specialRateCents: 34000
    } });
    assert.equal(moved.statusCode, 200);
    assert.equal(resolveSchedule(db, contractId, '2026-10-01').normalRateCents, 20000);
    assert.equal(resolveSchedule(db, contractId, '2026-10-10').normalRateCents, 21000);
  } finally { await app.close(); }
});

test('closing an open-ended period is rejected when nothing covers the tail', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const only = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers })).json()[0];
    const response = await app.inject({ method: 'PUT', url: `/api/contracts/${contractId}/rates/${only.id}`, headers, payload: {
      effectiveFrom: '2026-01-01', effectiveTo: '2026-06-30', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000
    } });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, 'coverage_gap');
    assert.equal(db.prepare('SELECT effective_to FROM rate_schedules WHERE id = ?').get(only.id).effective_to, null);
  } finally { await app.close(); }
});

test('editing a later period never changes a closed month shadowed by a legacy overlap', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const legacy = randomUUID();
    db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end, normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
      VALUES (?, ?, '2025-01-15', '2025-01-31', '08:00', '18:00', '22:00', 25000, 28600, 33000, 60, 60, '2025-01-01T00:00:00.000Z')`).run(legacy, contractId);
    const later = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2025-06-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 30000, extraRateCents: 30000, specialRateCents: 33000
    } });
    const date = new Date().toISOString();
    db.prepare("INSERT INTO monthly_closings (id, contract_id, month, state, created_at, updated_at) VALUES (?, ?, '2025-03', 'SENT', ?, ?)").run(randomUUID(), contractId, date, date);
    const before = db.prepare('SELECT * FROM rate_schedules ORDER BY id').all();
    const response = await app.inject({ method: 'PUT', url: `/api/contracts/${contractId}/rates/${later.json().id}`, headers, payload: {
      effectiveFrom: '2025-09-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 30000, extraRateCents: 30000, specialRateCents: 33000
    } });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, 'closed_month_immutable');
    assert.deepEqual(db.prepare('SELECT * FROM rate_schedules ORDER BY id').all(), before);
  } finally { await app.close(); }
});

test('moving a period past later ones is rejected instead of dropping its old range', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare('DELETE FROM rate_schedules WHERE contract_id = ?').run(contractId);
    const insert = db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end, normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
      VALUES (?, ?, ?, ?, '08:00', '18:00', '22:00', ?, 28600, 33000, 60, 60, '2025-12-01T00:00:00.000Z')`);
    const first = randomUUID();
    insert.run(first, contractId, '2026-01-01', '2026-02-28', 20000);
    insert.run(randomUUID(), contractId, '2026-03-01', '2026-07-31', 21000);
    insert.run(randomUUID(), contractId, '2026-08-01', '2026-08-31', 22000);
    const response = await app.inject({ method: 'PUT', url: `/api/contracts/${contractId}/rates/${first}`, headers, payload: {
      effectiveFrom: '2026-09-01', effectiveTo: '2026-09-30', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 25000, extraRateCents: 28600, specialRateCents: 33000
    } });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, 'coverage_gap');
    assert.equal(resolveSchedule(db, contractId, '2026-01-15').normalRateCents, 20000);
  } finally { await app.close(); }
});

test('deleting a legacy overlapping period keeps later dates covered', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const middle = randomUUID();
    db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end, normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
      VALUES (?, ?, '2026-06-01', '2026-07-31', '08:00', '18:00', '22:00', 25000, 28600, 33000, 60, 60, '2026-01-01T00:00:00.000Z')`).run(middle, contractId);
    const response = await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}/rates/${middle}`, headers });
    assert.equal(response.statusCode, 204);
    assert.equal(resolveSchedule(db, contractId, '2026-08-01').normalRateCents, 20000);
  } finally { await app.close(); }
});

test('deleting one of two legacy duplicate-start periods does not fail', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const duplicate = randomUUID();
    db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end, normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
      VALUES (?, ?, '2026-01-01', NULL, '08:00', '18:00', '22:00', 20000, 28600, 33000, 60, 60, '2026-01-01T00:00:00.000Z')`).run(duplicate, contractId);
    const response = await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}/rates/${duplicate}`, headers });
    assert.equal(response.statusCode, 204);
    assert.equal(resolveSchedule(db, contractId, '2026-12-01').normalRateCents, 20000);
  } finally { await app.close(); }
});

test('a trashed contract rejects new entries, previews and closings', async () => {
  const { app, db, headers, clientId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: 0, retainerFeeCents: 0 } });
    const contractId = created.json().id;
    await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}`, headers });
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, clientUuid: randomUUID() }) });
    assert.equal(entry.statusCode, 404);
    const preview = await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload: entryPayload({ contractId, clientUuid: randomUUID() }) });
    assert.equal(preview.statusCode, 404);
    const closing = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
    assert.equal(closing.statusCode, 404);
    const summary = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers });
    assert.equal(summary.statusCode, 404);
  } finally { await app.close(); }
});

test('trash lists the operator name for audit', async () => {
  const { app, headers, clientId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: 0, retainerFeeCents: 0 } });
    await app.inject({ method: 'DELETE', url: `/api/contracts/${created.json().id}`, headers });
    const trash = (await app.inject({ method: 'GET', url: '/api/contracts/trash', headers })).json();
    const item = trash.find(entry => entry.id === created.json().id);
    assert.equal(item.deletedByName, 'Operador');
    assert.ok(item.deletedAt);
  } finally { await app.close(); }
});

test('audit history pages with offset', async () => {
  const { app, headers, clientId } = await setup();
  try {
    for (let index = 0; index < 3; index += 1) {
      const created = await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: 0, retainerFeeCents: 0 } });
      await app.inject({ method: 'DELETE', url: `/api/contracts/${created.json().id}`, headers });
    }
    const first = (await app.inject({ method: 'GET', url: '/api/audit?limit=2', headers })).json();
    const second = (await app.inject({ method: 'GET', url: '/api/audit?limit=2&offset=2', headers })).json();
    assert.equal(first.length, 2);
    assert.ok(second.length >= 1);
    assert.notEqual(first[0].id, second[0].id);
  } finally { await app.close(); }
});

test('an empty purge does not create a backup', async () => {
  const { app, headers } = await setup();
  try {
    const response = await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'all' } });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json().removed, { clients: 0, contracts: 0 });
    assert.equal(response.json().backup, null);
  } finally { await app.close(); }
});

test('purge backups are private to the service user', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-perm-'));
  const { app, db, headers, clientId, contractId } = await setup();
  const previous = app.config.backupDir; app.config.backupDir = directory;
  try {
    db.prepare('DELETE FROM equipments WHERE client_id = ?').run(clientId);
    await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}`, headers });
    await app.inject({ method: 'DELETE', url: `/api/clients/${clientId}`, headers });
    const response = await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'all' } });
    const backupPath = response.json().backup;
    assert.equal(statSync(directory).mode & 0o777, 0o700);
    assert.equal(statSync(backupPath).mode & 0o777, 0o600);
  } finally { app.config.backupDir = previous; await app.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('equipment with linked visits cannot be deleted', async () => {
  const { app, db, headers, contractId, equipmentId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, equipmentIds: [equipmentId] }) });
    assert.equal(created.statusCode, 201);
    const removed = await app.inject({ method: 'DELETE', url: `/api/equipments/${equipmentId}`, headers });
    assert.equal(removed.statusCode, 409);
    assert.equal(removed.json().error, 'equipment_has_entries');
    assert.match(removed.json().message, /lançamentos vinculados/);
    assert.equal(db.prepare('SELECT 1 FROM equipments WHERE id = ?').get(equipmentId) !== undefined, true);
    assert.equal(db.prepare('SELECT 1 FROM entry_equipments WHERE equipment_id = ?').get(equipmentId) !== undefined, true);
  } finally { await app.close(); }
});

test('equipment with visit history cannot move to another client', async () => {
  const { app, headers, contractId, equipmentId } = await setup();
  try {
    const entered = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, equipmentIds: [equipmentId] }) });
    assert.equal(entered.statusCode, 201);
    const client = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Cliente destino', cnpj: '11222333000181' } });
    const moved = await app.inject({ method: 'PUT', url: `/api/equipments/${equipmentId}`, headers, payload: { clientId: client.json().id, name: 'Forno', category: 'flow' } });
    assert.equal(moved.statusCode, 409);
    assert.equal(moved.json().error, 'equipment_has_entries');
    const renamed = await app.inject({ method: 'PUT', url: `/api/equipments/${equipmentId}`, headers, payload: { clientId: (await app.inject({ method: 'GET', url: '/api/clients', headers })).json()[0].id, name: 'Forno renomeado', category: 'flow' } });
    assert.equal(renamed.statusCode, 200);
    assert.equal(renamed.json().name, 'Forno renomeado');
  } finally { await app.close(); }
});

test('B3: an exact equipment name duplicate under one client is refused, on create and on rename', async () => {
  const { app, headers, clientId, equipmentId } = await setup();
  try {
    const duplicate = await app.inject({ method: 'POST', url: '/api/equipments', headers, payload: { clientId, name: 'Forno Ramalhos' } });
    assert.equal(duplicate.statusCode, 409);
    assert.equal(duplicate.json().error, 'equipment_name_duplicated');
    assert.match(duplicate.json().message, /Já existe um equipamento com este nome/);
    const other = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Outro cliente', cnpj: '11222333000181' } });
    assert.equal(other.statusCode, 201);
    assert.equal((await app.inject({ method: 'POST', url: '/api/equipments', headers, payload: { clientId: other.json().id, name: 'Forno Ramalhos' } })).statusCode, 201, 'the same name under another client is fine');
    const second = await app.inject({ method: 'POST', url: '/api/equipments', headers, payload: { clientId, name: 'Máquina de gelo' } });
    assert.equal(second.statusCode, 201);
    const renamed = await app.inject({ method: 'PUT', url: `/api/equipments/${second.json().id}`, headers, payload: { clientId, name: 'Forno Ramalhos' } });
    assert.equal(renamed.statusCode, 409);
    assert.equal(renamed.json().error, 'equipment_name_duplicated');
    const kept = await app.inject({ method: 'PUT', url: `/api/equipments/${equipmentId}`, headers, payload: { clientId, name: 'Forno Ramalhos', category: 'flow' } });
    assert.equal(kept.statusCode, 200, 'keeping its own name is not a duplicate');
  } finally { await app.close(); }
});

test('scoped list queries reject invalid ids instead of returning every record', async () => {
  const { app, headers } = await setup();
  try {
    assert.equal((await app.inject({ method: 'GET', url: '/api/equipments?clientId=not-a-uuid', headers })).statusCode, 400);
    assert.equal((await app.inject({ method: 'GET', url: '/api/contracts?clientId=not-a-uuid', headers })).statusCode, 400);
    assert.equal((await app.inject({ method: 'GET', url: '/api/closings?contractId=not-a-uuid', headers })).statusCode, 400);
  } finally { await app.close(); }
});

test('equipment list exposes usage and the detail endpoint lists visits', async () => {
  const { app, headers, contractId, equipmentId } = await setup();
  try {
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, equipmentIds: [equipmentId] }) });
    assert.equal(entry.statusCode, 201);
    const list = await app.inject({ method: 'GET', url: `/api/equipments`, headers });
    const item = list.json().find(row => row.id === equipmentId);
    assert.equal(item.usage.visits, 1);
    assert.equal(item.usage.lastVisit, '2026-09-02');
    assert.deepEqual(item.usage.contractIds, [contractId]);
    const detail = await app.inject({ method: 'GET', url: `/api/equipments/${equipmentId}/usage`, headers });
    assert.equal(detail.statusCode, 200);
    assert.equal(detail.json().visits.length, 1);
    assert.equal(detail.json().visits[0].contractId, contractId);
    assert.equal(detail.json().visits[0].workedMinutes, 335);
  } finally { await app.close(); }
});

// R3-H01: deleting a vigência must remove the clicked period and never re-date another one. With two
// periods, deleting the oldest used to move the newest back to the deleted start date, which silently
// priced months it never covered — and looked like the wrong row had been removed.
test('deleting the oldest period removes only it and leaves the newest untouched', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-06-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 21000, extraRateCents: 30000, specialRateCents: 34000
    } });
    assert.equal(created.statusCode, 201);
    const before = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers })).json();
    const oldest = before.find(rate => rate.effectiveFrom === '2026-01-01');
    const newest = before.find(rate => rate.effectiveFrom === '2026-06-01');
    const response = await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}/rates/${oldest.id}`, headers });
    assert.equal(response.statusCode, 204);
    const after = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers })).json();
    assert.equal(after.length, 1, 'exactly the clicked period is gone');
    assert.equal(after[0].id, newest.id, 'the newest period still exists');
    assert.equal(after[0].effectiveFrom, '2026-06-01', 'its own start date is never rewritten');
    assert.equal(after[0].normalRateCents, 21000);
    assert.throws(() => resolveSchedule(db, contractId, '2026-03-15'), /vigência de tarifas/, 'the deleted period no longer prices anything');
  } finally { await app.close(); }
});

test('deleting the oldest period keeps the periods that follow it contiguous', async () => {
  const { app, headers, contractId } = await setup();
  try {
    for (const from of ['2026-06-01', '2026-09-01']) {
      const created = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
        effectiveFrom: from, normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 21000, extraRateCents: 30000, specialRateCents: 34000
      } });
      assert.equal(created.statusCode, 201, created.body);
    }
    const before = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers })).json();
    const oldest = before.find(rate => rate.effectiveFrom === '2026-01-01');
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/contracts/${contractId}/rates/${oldest.id}`, headers })).statusCode, 204);
    const after = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/rates`, headers })).json();
    assert.deepEqual(after.map(rate => [rate.effectiveFrom, rate.effectiveTo]), [['2026-09-01', null], ['2026-06-01', '2026-08-31']], 'the remaining periods keep their own dates');
  } finally { await app.close(); }
});

// R4-H01: the list showed "Até 30/11/2026" for a vigência starting 13/01/2026 — a coherent range in
// pt-BR (13 January to 30 November), so the finding was a misread date: no range in the database was
// ever inverted, and the shared contract schema already refuses an end before its own start. This
// pins both halves so the list can never print that impossible range.
test('a vigência never stores an end earlier than its own start', async () => {
  const { app, headers } = await setup();
  try {
    const client = (await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Vigência R4', cnpj: '11222333000181' } })).json();
    const contract = (await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' } })).json();
    const body = { effectiveFrom: '2026-01-13', effectiveTo: '2025-11-30', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 };
    const refused = await app.inject({ method: 'POST', url: `/api/contracts/${contract.id}/rates`, headers, payload: body });
    assert.equal(refused.statusCode, 400, refused.body);
    assert.equal(refused.json().error, 'invalid_request');
    assert.match(refused.body, /Effective end must not precede start/);
    assert.equal((await app.inject({ method: 'GET', url: `/api/contracts/${contract.id}/rates`, headers })).json().length, 0, 'nothing is stored');

    // The coherent pair from the audit stays accepted: January ends the day before December starts.
    const created = await app.inject({ method: 'POST', url: `/api/contracts/${contract.id}/rates`, headers, payload: { ...body, effectiveFrom: '2026-12-01', effectiveTo: null } });
    assert.equal(created.statusCode, 201, created.body);
    const january = await app.inject({ method: 'POST', url: `/api/contracts/${contract.id}/rates`, headers, payload: { ...body, effectiveFrom: '2026-01-13', effectiveTo: null } });
    assert.equal(january.statusCode, 201, january.body);
    const rates = (await app.inject({ method: 'GET', url: `/api/contracts/${contract.id}/rates`, headers })).json();
    const closed = rates.find(rate => rate.effectiveFrom === '2026-01-13');
    assert.equal(closed.effectiveTo, '2026-11-30', 'the January vigência ends the day before December begins');
    assert.ok(closed.effectiveTo > closed.effectiveFrom, 'the end is after the start');
    // Editing it to an inverted range is refused too, and the stored row keeps its dates.
    const edit = await app.inject({ method: 'PUT', url: `/api/contracts/${contract.id}/rates/${closed.id}`, headers, payload: { ...body, effectiveFrom: '2026-01-13', effectiveTo: '2026-01-01' } });
    assert.equal(edit.statusCode, 400, edit.body);
    assert.equal(edit.json().error, 'invalid_request');
    assert.equal((await app.inject({ method: 'GET', url: `/api/contracts/${contract.id}/rates`, headers })).json().find(rate => rate.id === closed.id).effectiveTo, '2026-11-30');
  } finally { await app.close(); }
});

test('equipment names are unique per client trimmed and case-insensitively, and stored trimmed', async () => {
  const { app, headers, clientId } = await setup();
  try {
    const post = (client, name) => app.inject({ method: 'POST', url: '/api/equipments', headers, payload: { clientId: client, name } });

    assert.equal((await post(clientId, 'Freezer Horizontal 1')).statusCode, 201);
    // The exact duplicate of always stays refused.
    const exact = await post(clientId, 'Freezer Horizontal 1');
    assert.equal(exact.statusCode, 409);
    assert.equal(exact.json().error, 'equipment_name_duplicated');
    // The re-verification's bypass: same name padded with spaces.
    const padded = await post(clientId, '  freezer horizontal 1  ');
    assert.equal(padded.statusCode, 409);
    assert.equal(padded.json().error, 'equipment_name_duplicated');
    // And the same name shouted in capitals.
    const shouted = await post(clientId, 'FREEZER HORIZONTAL 1');
    assert.equal(shouted.statusCode, 409);
    assert.equal(shouted.json().error, 'equipment_name_duplicated');
    // A legitimately different name still creates.
    assert.equal((await post(clientId, 'Freezer Horizontal 2')).statusCode, 201);
    // The stored name is the trimmed one.
    const trimmed = await post(clientId, '  Geladeira Expositora  ');
    assert.equal(trimmed.statusCode, 201);
    assert.equal(trimmed.json().name, 'Geladeira Expositora');
    // Another client may reuse the name.
    const other = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Mercado Outro', cnpj: '11222333000181' } });
    assert.equal(other.statusCode, 201);
    assert.equal((await post(other.json().id, 'freezer horizontal 1')).statusCode, 201);
    // A rename into a sibling's folded name is refused too; its own folded
    // name (a pure re-case) is not a duplicate of itself.
    const list = (await app.inject({ method: 'GET', url: `/api/equipments?clientId=${clientId}`, headers })).json();
    const geladeira = list.find(row => row.name === 'Geladeira Expositora');
    const clash = await app.inject({ method: 'PUT', url: `/api/equipments/${geladeira.id}`, headers, payload: { clientId, name: ' freezer horizontal 2 ' } });
    assert.equal(clash.statusCode, 409);
    assert.equal(clash.json().error, 'equipment_name_duplicated');
    const recase = await app.inject({ method: 'PUT', url: `/api/equipments/${geladeira.id}`, headers, payload: { clientId, name: 'GELADEIRA EXPOSITORA' } });
    assert.equal(recase.statusCode, 200);
    assert.equal(recase.json().name, 'GELADEIRA EXPOSITORA');
  } finally { await app.close(); }
});

test('equipment with an orphaned part cannot be deleted or moved to another client', async () => {
  const { app, db, headers, clientId, contractId, equipmentId } = await setup();
  try {
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, equipmentIds: [] }) });
    assert.equal(entry.statusCode, 201, entry.body);
    const now = new Date().toISOString();
    db.prepare('INSERT INTO parts (id, client_id, entry_id, equipment_id, name, cost_cents, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)')
      .run(randomUUID(), clientId, entry.json().id, equipmentId, 'Peça legada', 1500, now, now);
    const removed = await app.inject({ method: 'DELETE', url: `/api/equipments/${equipmentId}`, headers });
    assert.equal(removed.statusCode, 409, removed.body);
    assert.equal(removed.json().error, 'equipment_has_entries');
    assert.equal(db.prepare('SELECT count(*) AS n FROM equipments WHERE id = ?').get(equipmentId).n, 1);
    assert.equal(db.prepare('SELECT count(*) AS n FROM parts WHERE equipment_id = ?').get(equipmentId).n, 1);

    const other = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Cliente destino', cnpj: '11222333000181' } });
    assert.equal(other.statusCode, 201, other.body);
    const moved = await app.inject({ method: 'PUT', url: `/api/equipments/${equipmentId}`, headers, payload: { clientId: other.json().id, name: 'Fornalha', category: 'flow' } });
    assert.equal(moved.statusCode, 409, moved.body);
    assert.equal(moved.json().error, 'equipment_has_entries');
    assert.equal(db.prepare('SELECT client_id FROM equipments WHERE id = ?').get(equipmentId).client_id, clientId);
  } finally { await app.close(); }
});

test('internal failures hide SQLite details while integrity violations map to a client conflict', async () => {
  const { app, db, headers } = await setup();
  try {
    db.exec("CREATE TRIGGER forced_integrity_failure BEFORE INSERT ON clients BEGIN SELECT RAISE(ABORT, 'part_client_mismatch'); END");
    const conflicted = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Cliente em conflito', cnpj: '11222333000181' } });
    assert.equal(conflicted.statusCode, 409, conflicted.body);
    assert.equal(conflicted.json().error, 'conflict');
    assert.doesNotMatch(conflicted.json().message, /part_client_mismatch|SQLITE_/);
    db.exec('DROP TRIGGER forced_integrity_failure');

    db.exec('DROP TABLE holidays');
    const failed = await app.inject({ method: 'GET', url: '/api/holidays', headers });
    assert.equal(failed.statusCode, 500, failed.body);
    assert.equal(failed.json().error, 'internal_error');
    assert.doesNotMatch(failed.json().message, /no such table|holidays|SQLITE_/i);
  } finally { await app.close(); }
});


test('contract create and update follow the OpenAPI defaults and calculation guard', async () => {
  const { app, db, headers, clientId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId } });
    assert.equal(created.statusCode, 201, created.body);
    assert.equal(created.json().contractType, 'VARIABLE');
    assert.equal(created.json().billingMode, 'HOURLY_FROM_FIRST_VISIT');
    assert.equal(created.json().includedVisits, 0);
    assert.equal(created.json().retainerFeeCents, 0);
    assert.equal(created.json().monthlyFeeCents, 0);
    assert.equal(created.json().paymentTermDays, 30);

    const id = created.json().id;
    const date = new Date().toISOString();
    db.prepare("INSERT INTO monthly_closings (id, contract_id, month, state, created_at, updated_at) VALUES (?, ?, '2026-09', 'SENT', ?, ?)").run(randomUUID(), id, date, date);

    const terms = await app.inject({ method: 'PUT', url: `/api/contracts/${id}`, headers, payload: { paymentTermDays: 45 } });
    assert.equal(terms.statusCode, 200, terms.body);
    assert.equal(terms.json().paymentTermDays, 45);
    assert.equal(terms.json().billingMode, 'HOURLY_FROM_FIRST_VISIT');

    const sameCalculation = await app.inject({ method: 'PUT', url: `/api/contracts/${id}`, headers, payload: {
      billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE', includedVisits: 0, retainerFeeCents: 0, monthlyFeeCents: 0, paymentTermDays: 60
    } });
    assert.equal(sameCalculation.statusCode, 200, sameCalculation.body);
    assert.equal(sameCalculation.json().paymentTermDays, 60);

    const blocked = await app.inject({ method: 'PUT', url: `/api/contracts/${id}`, headers, payload: { includedVisits: 3, retainerFeeCents: 5000 } });
    assert.equal(blocked.statusCode, 409);
    assert.equal(blocked.json().error, 'closed_month_immutable');
    assert.equal(db.prepare('SELECT included_visits, retainer_fee_cents, payment_term_days FROM contracts WHERE id = ?').get(id).included_visits, 0);
  } finally { await app.close(); }
});

test('equipment category accepts the documented 80-character limit', async () => {
  const { app, headers, clientId } = await setup();
  try {
    const category = 'c'.repeat(80);
    const accepted = await app.inject({ method: 'POST', url: '/api/equipments', headers, payload: { clientId, name: 'Equipamento Categoria Limite', category } });
    assert.equal(accepted.statusCode, 201, accepted.body);
    assert.equal(accepted.json().category, category);
    const tooLong = await app.inject({ method: 'POST', url: '/api/equipments', headers, payload: { clientId, name: 'Equipamento Categoria Longa', category: 'c'.repeat(81) } });
    assert.equal(tooLong.statusCode, 400);
  } finally { await app.close(); }
});
