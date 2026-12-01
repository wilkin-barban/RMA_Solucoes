import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { openDatabase } from '../src/db.js';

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
