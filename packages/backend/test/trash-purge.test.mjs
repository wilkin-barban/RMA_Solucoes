import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { setup, entryPayload } from './helpers.mjs';

// R4-H04: emptying the trash failed with the generic panel error and recorded nothing.
// Production held exactly this shape: a trashed contract with a rate schedule and a
// notification row still pointing at it, plus a second, clean trashed contract. The purge
// deleted the rate schedules but not the notification, so the foreign key aborted the whole
// transaction — including the clean contract — and no audit event was written.

async function newClient(app, headers, label, cnpj) {
  const response = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: label, cnpj } });
  assert.equal(response.statusCode, 201, response.body);
  return response.json();
}

async function trashedContractWithNotification(app, db, headers, clientId) {
  const client = { id: clientId };
  const contract = (await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' } })).json();
  await app.inject({ method: 'POST', url: `/api/contracts/${contract.id}/rates`, headers, payload: { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 } });
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/contracts/${contract.id}`, headers })).statusCode, 204);
  const time = new Date().toISOString();
  db.prepare(`INSERT INTO notifications (id, key, rule, severity, contract_id, client_id, month, title, message, created_at, updated_at, dismissed_at)
    VALUES (?, ?, 'missing_closing', 'warning', ?, ?, '2026-11', 'Contrato sem fechamento', 'x', ?, ?, ?)`)
    .run(randomUUID(), `probe:${contract.id}`, contract.id, client.id, time, time, time);
  return { client, contract };
}

test('emptying contracts purges a contract that still has a notification row', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-purge-notification-'));
  const { app, db, headers } = await setup();
  const previous = app.config.backupDir;
  app.config.backupDir = directory;
  try {
    const owner = await newClient(app, headers, 'Purga com Dois Contratos', '11222333000181');
    const notified = await trashedContractWithNotification(app, db, headers, owner.id);
    const clean = await trashedContractWithNotification(app, db, headers, owner.id);
    db.prepare('DELETE FROM notifications WHERE contract_id = ?').run(clean.contract.id);

    const response = await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'contracts' } });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().removed, { clients: 0, contracts: 2 });
    assert.equal(db.prepare('SELECT count(*) n FROM contracts WHERE deleted_at IS NOT NULL').get().n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM notifications WHERE contract_id IN (?, ?)').get(notified.contract.id, clean.contract.id).n, 0, 'the notice dies with its contract');
    assert.equal(db.prepare('SELECT count(*) n FROM rate_schedules WHERE contract_id = ?').get(notified.contract.id).n, 0);
    const audit = (await app.inject({ method: 'GET', url: '/api/audit?limit=100', headers })).json();
    assert.equal(audit.filter(row => row.action === 'contract.purged').length, 2, 'both purges are audited, not only the clean one');
  } finally { app.config.backupDir = previous; await app.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('emptying clients works once its contracts are in the trash', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-purge-clients-'));
  const { app, db, headers } = await setup();
  const previous = app.config.backupDir;
  app.config.backupDir = directory;
  try {
    const client = await newClient(app, headers, 'Cliente Orfao', '11222333000181');
    const { contract } = await trashedContractWithNotification(app, db, headers, client.id);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/clients/${client.id}`, headers })).statusCode, 204);

    const otherClient = await newClient(app, headers, 'Cliente Fora da Seleção', '11444777000161');
    const unrelated = await trashedContractWithNotification(app, db, headers, otherClient.id);

    // Only this trashed client and its own trashed contract are within the requested scope.
    const response = await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'clients' } });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().removed, { clients: 1, contracts: 1 }, 'the client goes with its trashed contract');
    assert.equal(db.prepare('SELECT count(*) n FROM clients WHERE id = ?').get(client.id).n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM contracts WHERE id = ?').get(contract.id).n, 0, 'a contract cannot outlive its client');
    const audit = (await app.inject({ method: 'GET', url: '/api/audit?limit=100', headers })).json();
    assert.ok(audit.some(row => row.action === 'client.purged' && row.entityId === client.id));
    assert.ok(audit.some(row => row.action === 'contract.purged' && row.entityId === contract.id));
    assert.ok(!audit.some(row => row.action === 'contract.purged' && row.entityId === unrelated.contract.id));
    assert.ok(db.prepare('SELECT 1 FROM notifications WHERE contract_id = ?').get(unrelated.contract.id));
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    const before = new Database(response.json().backup, { readonly: true, fileMustExist: true });
    try {
      assert.equal(before.pragma('integrity_check', { simple: true }), 'ok');
      assert.deepEqual(before.pragma('foreign_key_check'), []);
      assert.equal(before.prepare('SELECT count(*) AS n FROM contracts WHERE id IN (?, ?)').get(contract.id, unrelated.contract.id).n, 2);
    } finally { before.close(); }
    const restored = await app.inject({ method: 'POST', url: `/api/contracts/${unrelated.contract.id}/restore`, headers });
    assert.equal(restored.statusCode, 200, restored.body);
    assert.equal(db.prepare('SELECT deleted_at FROM contracts WHERE id = ?').get(unrelated.contract.id).deleted_at, null);


    // A client that still holds a live contract keeps the business rule and its own message. The API
    // refuses to trash such a client, so the state is built here directly: the guard outlives the
    // current route rules and must never delete a client whose contract is still in use.
    const keeper = await newClient(app, headers, 'Cliente Ativo', '11222333000262');
    const live = await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId: keeper.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' } });
    assert.equal(live.statusCode, 201, live.body);
    db.prepare('UPDATE clients SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), keeper.id);
    const blocked = await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'clients' } });
    assert.equal(blocked.statusCode, 409);
    assert.equal(blocked.json().error, 'purge_blocked');
    assert.equal(db.prepare('SELECT deleted_at FROM contracts WHERE id = ?').get(live.json().id).deleted_at, null);
  } finally { app.config.backupDir = previous; await app.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('emptying everything removes clients, their contracts and the linked rows in one pass', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-purge-all-'));
  const { app, db, headers, clientId, contractId } = await setup();
  const previous = app.config.backupDir;
  app.config.backupDir = directory;
  try {
    // A closing and its payment survive on a *different* contract: the purge never touches live data.
    assert.equal((await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-10' } })).statusCode, 201);
    const owner = await newClient(app, headers, 'Descarte Um', '11222333000181');
    await trashedContractWithNotification(app, db, headers, owner.id);
    const discarded = await newClient(app, headers, 'Descarte Dois', '11444777000161');
    await trashedContractWithNotification(app, db, headers, discarded.id);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/clients/${discarded.id}`, headers })).statusCode, 204);
    const response = await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'all' } });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().removed, { clients: 1, contracts: 2 });
    assert.equal(db.prepare('SELECT count(*) n FROM clients WHERE id = ?').get(discarded.id).n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM clients WHERE id = ?').get(owner.id).n, 1);
    assert.equal(db.prepare('SELECT count(*) n FROM monthly_closings WHERE contract_id = ?').get(contractId).n, 1, 'live closings are untouched');
    assert.equal(db.prepare('SELECT count(*) n FROM clients WHERE id = ?').get(clientId).n, 1);
  } finally { app.config.backupDir = previous; await app.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('emptying contracts purges entries that still have parts', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-purge-parts-'));
  const { app, db, headers, clientId, contractId, equipmentId } = await setup();
  const previous = app.config.backupDir;
  app.config.backupDir = directory;
  try {
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    assert.equal(entry.statusCode, 201, entry.body);
    const time = new Date().toISOString();
    db.prepare('INSERT INTO parts (id, client_id, entry_id, equipment_id, name, cost_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), clientId, entry.json().id, equipmentId, 'Peça QA', 3750, time, time);
    db.prepare('UPDATE contracts SET deleted_at = ? WHERE id = ?').run(time, contractId);
    const response = await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'contracts' } });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().removed, { clients: 0, contracts: 1 });
    assert.equal(db.prepare('SELECT count(*) n FROM parts').get().n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM service_entries').get().n, 0);
  } finally { app.config.backupDir = previous; await app.close(); rmSync(directory, { recursive: true, force: true }); }
});
