import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setup } from './helpers.mjs';

// Audit 2026-12 · A1 (T2): emptying the trash failed with 500 purge_failed whenever a
// per-user inbox notice (user_notifications) still pointed at the entity being purged.
// trash.js deleted the radar `notifications` rows but never the mailbox rows, whose
// closing_id / contract_id / client_id foreign keys have no ON DELETE, so the purge
// transaction aborted and the trash stayed exactly as it was. Production holds the
// shape: an `invoice_below_total` notice referencing Padaria's contract and closing.

function inboxNotice(db, refs) {
  const userId = db.prepare('SELECT id FROM users LIMIT 1').get().id;
  const time = new Date().toISOString();
  db.prepare(`INSERT INTO user_notifications (id, user_id, source_key, kind, level, title, message,
      closing_id, contract_id, client_id, month, created_at)
    VALUES (?, ?, ?, 'invoice_below_total', 'alert', 'Fatura divergente', 'x', ?, ?, ?, '2026-12', ?)`)
    .run(randomUUID(), userId, `probe:${randomUUID()}`, refs.closingId ?? null, refs.contractId ?? null, refs.clientId ?? null, time);
}

test('purging a contract removes inbox notices that reference it and its closings', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-purge-inbox-contract-'));
  const { app, db, headers, clientId, contractId } = await setup();
  const previous = app.config.backupDir;
  app.config.backupDir = directory;
  try {
    const closing = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-10' } });
    assert.equal(closing.statusCode, 201, closing.body);
    const closingId = db.prepare('SELECT id FROM monthly_closings WHERE contract_id = ?').get(contractId).id;
    // One notice per reference shape the mailbox can carry for this contract.
    inboxNotice(db, { contractId, clientId });
    inboxNotice(db, { closingId, contractId, clientId });
    // A notice about the client alone is not the contract's: it must survive a contracts purge.
    inboxNotice(db, { clientId });

    // The API refuses to trash a contract that holds closings (contract_has_closings),
    // so the trashed state is built directly, as in the parts purge test: the purge
    // deletes the closings itself and must not be stopped by the notices pointing
    // at them — the production seed row has exactly this shape.
    db.prepare('UPDATE contracts SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), contractId);
    const response = await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'contracts' } });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().removed, { clients: 0, contracts: 1 });
    assert.equal(db.prepare('SELECT count(*) n FROM contracts WHERE id = ?').get(contractId).n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM monthly_closings WHERE id = ?').get(closingId).n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM user_notifications WHERE contract_id = ? OR closing_id = ?').get(contractId, closingId).n, 0, 'the notices die with the purged contract and its closings');
    assert.equal(db.prepare('SELECT count(*) n FROM user_notifications WHERE client_id = ?').get(clientId).n, 1, 'the client-only notice survives: its client is alive');
    assert.deepEqual(db.pragma('foreign_key_check'), []);
  } finally { app.config.backupDir = previous; await app.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('purging a client removes inbox notices that reference the client and its contracts', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-purge-inbox-client-'));
  const { app, db, headers } = await setup();
  const previous = app.config.backupDir;
  app.config.backupDir = directory;
  try {
    const client = (await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Cliente Aviso', cnpj: '11222333000181' } })).json();
    const contract = (await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' } })).json();
    inboxNotice(db, { clientId: client.id });
    inboxNotice(db, { contractId: contract.id, clientId: client.id });
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/contracts/${contract.id}`, headers })).statusCode, 204);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/clients/${client.id}`, headers })).statusCode, 204);

    const response = await app.inject({ method: 'POST', url: '/api/trash/purge', headers, payload: { kind: 'clients' } });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().removed, { clients: 1, contracts: 1 });
    assert.equal(db.prepare('SELECT count(*) n FROM clients WHERE id = ?').get(client.id).n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM user_notifications WHERE client_id = ? OR contract_id = ?').get(client.id, contract.id).n, 0, 'no orphan notice points at the purged client or its contract');
    assert.deepEqual(db.pragma('foreign_key_check'), []);
  } finally { app.config.backupDir = previous; await app.close(); rmSync(directory, { recursive: true, force: true }); }
});
