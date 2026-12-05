import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/db.js';
import Database from 'better-sqlite3';

test('meal and collection fields migrate without changing legacy closing snapshots', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-closing-v2-'));
  try {
    const path = join(dir, 'db.sqlite');
    let db = openDatabase(path);
    // Reconstruct the pre-v2 schema regardless of whether this test runs before or after migration.
    for (const [table, names] of Object.entries({ service_entries: ['lunch_minutes','dinner_minutes','charge_treatment'], monthly_closings: ['collection_status','invoice_issued_at','due_date'] })) {
      const existing = new Set(db.pragma(`table_xinfo(${table})`).map(column => column.name));
      for (const name of names) if (existing.has(name)) db.exec(`ALTER TABLE ${table} DROP COLUMN ${name}`);
    }
    db.exec(`INSERT INTO clients (id,name,created_at) VALUES ('c','Client','2020');
      INSERT INTO contracts (id,client_id,billing_mode,created_at) VALUES ('k','c','HOURLY_FROM_FIRST_VISIT','2020');
      INSERT INTO rate_schedules (id,contract_id,effective_from,normal_start,normal_end,extra_end,normal_rate_cents,extra_rate_cents,special_rate_cents,lunch_minutes,dinner_minutes,created_at) VALUES ('rate','k','2026-01-01','08:00','18:00','22:00',1,1,1,45,30,'2020');
      INSERT INTO rate_schedules (id,contract_id,effective_from,normal_start,normal_end,extra_end,normal_rate_cents,extra_rate_cents,special_rate_cents,lunch_minutes,dinner_minutes,created_at) VALUES ('rate2','k','2026-02-01','08:00','18:00','22:00',1,1,1,90,90,'2020');
      INSERT INTO service_entries (id,client_uuid,contract_id,date,attendance,start_time,end_time,lunch,dinner,created_at,updated_at) VALUES ('open','u1','k','2026-01-02','BILLED','08:00','12:00',1,0,'2020','2020'), ('closed','u2','k','2026-02-02','BILLED','08:00','12:00',1,1,'2020','2020'), ('overnight','u3','k','2026-01-31','BILLED','23:00','01:00',1,0,'2020','2020');
      INSERT INTO monthly_closings (id,contract_id,month,state,snapshot_json,created_at,updated_at) VALUES ('cl','k','2026-02','PAID','{"amount":123}','2020','2020')`);
    db.close();
    db = openDatabase(path);
    try {
      assert.deepEqual(db.prepare('SELECT DISTINCT charge_treatment FROM service_entries').all(), [{ charge_treatment:null }]);
      assert.deepEqual(db.prepare('SELECT id,lunch_minutes,dinner_minutes FROM service_entries ORDER BY id').all(), [{ id:'closed', lunch_minutes:90, dinner_minutes:90 }, { id:'open', lunch_minutes:45, dinner_minutes:0 }, { id:'overnight', lunch_minutes:45, dinner_minutes:0 }]);
      assert.deepEqual(db.prepare("SELECT state,collection_status,snapshot_json,invoice_issued_at,due_date FROM monthly_closings WHERE id='cl'").get(), { state:'PAID', collection_status:'PAGO', snapshot_json:'{"amount":123}', invoice_issued_at:null, due_date:null });
      assert.deepEqual(db.prepare("SELECT invoice_number,invoice_total_cents,paid_at,paid_by,payer_cnpj,pix_reference,paid_amount_cents,payment_note FROM monthly_closings WHERE id='cl'").get(), { invoice_number:null, invoice_total_cents:null, paid_at:null, paid_by:null, payer_cnpj:null, pix_reference:null, paid_amount_cents:null, payment_note:null });
      db.prepare("UPDATE monthly_closings SET state='DRAFT' WHERE id='cl'").run();
      assert.equal(db.prepare("SELECT collection_status FROM monthly_closings WHERE id='cl'").get().collection_status, 'ABIERTO');
      assert.deepEqual(db.prepare("SELECT lunch_minutes,dinner_minutes FROM service_entries WHERE id='closed'").get(), { lunch_minutes:90, dinner_minutes:90 });
    } finally { db.close(); }
  } finally { rmSync(dir, { recursive:true, force:true }); }
});

test('a frozen closing reports its own state, never the state captured in the snapshot', async () => {
  const assert = (await import('node:assert/strict')).default;
  const { openDatabase } = await import('../src/db.js');
  const { summarizeMonth } = await import('../src/services/calculation.js');
  const db = openDatabase(':memory:');
  const now = new Date().toISOString();
  const client = 'c1', contract = 'k1';
  db.prepare('INSERT INTO clients (id,name,created_at) VALUES (?,?,?)').run(client, 'Cliente', now);
  db.prepare("INSERT INTO contracts (id,client_id,billing_mode,included_visits,retainer_fee_cents,contract_type,created_at) VALUES (?,?,'HOURLY_FROM_FIRST_VISIT',0,0,'VARIABLE',?)").run(contract, client, now);
  // A snapshot written while the closing was a draft, then frozen and paid.
  const snapshot = JSON.stringify({ totals: { normalMinutes: 60, extraMinutes: 0, specialMinutes: 0, totalMinutes: 60, amountCents: 20000 }, state: 'DRAFT', breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', bands: {}, visits: [] } });
  for (const state of ['SENT', 'BILLED', 'PAID']) {
    db.prepare('DELETE FROM monthly_closings').run();
    db.prepare("INSERT INTO monthly_closings (id,contract_id,month,state,snapshot_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").run(`m-${state}`, contract, '2026-12', state, snapshot, now, now);
    const summary = summarizeMonth(db, contract, '2026-12');
    assert.equal(summary.state, state, `the closing in ${state} must report ${state}`);
    assert.equal(summary.totals.amountCents, 20000, 'the frozen total is preserved');
  }
  db.close();
});
