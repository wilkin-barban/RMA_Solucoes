import test from 'node:test';
import assert from 'node:assert/strict';
import { operationalGuidance, operationalRadar } from '../src/services/support-operational.js';
import { openDatabase } from '../src/db.js';

// Reauditoria 17/12/2026, N1: the mascot's facts must describe the closing as
// it is now. A registered invoice below the frozen total blocks billing and
// payment, so the guidance and the radar name that block instead of reading
// "invoice registered" as "ready to bill".
const now = '2026-01-01T00:00:00.000Z';
const month = '2020-01';
const snapshot = JSON.stringify({ totals: { amountCents: 120000 } });

function fixture() {
  const db = openDatabase(':memory:');
  db.prepare('INSERT INTO clients(id,name,created_at) VALUES(?,?,?)').run('c1', 'Cliente N1', now);
  db.prepare("INSERT INTO contracts(id,client_id,billing_mode,created_at) VALUES('k1','c1','HOURLY_FROM_FIRST_VISIT',?)").run(now);
  db.prepare(`INSERT INTO service_entries(id,client_uuid,contract_id,date,attendance,start_time,end_time,created_at,updated_at)
    VALUES('e1','u1','k1','2020-01-02','BILLED','08:00','10:00',?,?)`).run(now, now);
  return db;
}
const addClosing = (db, { state, invoiceNumber = null, invoiceTotalCents = null, snap = null }) =>
  db.prepare(`INSERT INTO monthly_closings(id,contract_id,month,state,snapshot_json,invoice_number,invoice_total_cents,created_at,updated_at)
    VALUES('f1','k1',?,?,?,?,?,?,?)`).run(month, state, snap, invoiceNumber, invoiceTotalCents, now, now);
const guidance = db => operationalGuidance(db, { clientId: 'c1', contractId: 'k1', month });

test('N1: guidance follows the closing state as it changes', () => {
  const db = fixture();
  try {
    assert.equal(guidance(db).reminder, 'create_closing', 'visits without a closing ask for the draft');
    addClosing(db, { state: 'DRAFT' });
    assert.equal(guidance(db).reminder, 'review_draft', 'an existing draft is never "no closing yet"');
    db.prepare("UPDATE monthly_closings SET state='SENT', snapshot_json=? WHERE id='f1'").run(snapshot);
    assert.equal(guidance(db).reminder, 'register_invoice');
    db.prepare("UPDATE monthly_closings SET invoice_number='NF-1', invoice_total_cents=110000 WHERE id='f1'").run();
    assert.equal(guidance(db).reminder, 'invoice_below_total', 'a smaller invoice names the block, not the advance');
    db.prepare("UPDATE monthly_closings SET invoice_total_cents=120000 WHERE id='f1'").run();
    assert.equal(guidance(db).reminder, 'mark_billed', 'an invoice at the total is ready to bill');
    db.prepare("UPDATE monthly_closings SET invoice_total_cents=130000 WHERE id='f1'").run();
    assert.equal(guidance(db).reminder, 'mark_billed', 'a larger invoice stays the official document');
    db.prepare("UPDATE monthly_closings SET state='PAID' WHERE id='f1'").run();
    assert.equal(guidance(db).reminder, null, 'a paid month has no reminder');
  } finally { db.close(); }
});

test('N1: radar names a below-total invoice before a plain sent review', () => {
  const db = fixture();
  try {
    addClosing(db, { state: 'SENT', invoiceNumber: 'NF-1', invoiceTotalCents: 110000, snap: snapshot });
    const below = operationalRadar(db, new Date(), { clientId: 'c1', contractId: 'k1', month });
    assert.deepEqual(below.items.map(item => item.code), ['invoice_below_total']);
    db.prepare("UPDATE monthly_closings SET invoice_total_cents=120000 WHERE id='f1'").run();
    const ok = operationalRadar(db, new Date(), { clientId: 'c1', contractId: 'k1', month });
    assert.deepEqual(ok.items.map(item => item.code), ['review_sent'], 'at the total the radar goes back to the plain review');
  } finally { db.close(); }
});

test('H2 (post-#52): the radar keeps its three-item limit and reports the full total', () => {
  const db = openDatabase(':memory:');
  const stamp = new Date().toISOString();
  const currentMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(new Date());
  const cid = n => 'a0000000-0000-4000-8000-00000000000' + n;
  const kid = n => 'a1000000-0000-4000-8000-00000000000' + n;
  const make = (n, state) => {
    db.prepare('INSERT INTO clients(id,name,created_at) VALUES(?,?,?)').run(cid(n), 'Cliente H2 ' + n, stamp);
    db.prepare("INSERT INTO contracts(id,client_id,billing_mode,created_at) VALUES(?,?,'HOURLY_FROM_FIRST_VISIT',?)").run(kid(n), cid(n), stamp);
    if (state) db.prepare('INSERT INTO monthly_closings(id,contract_id,month,state,created_at,updated_at) VALUES(?,?,?,?,?,?)').run('a2000000-0000-4000-8000-00000000000' + n, kid(n), currentMonth, state, stamp, stamp);
  };
  make(1, 'SENT'); make(2, 'SENT'); make(3, 'SENT'); make(4, 'DRAFT'); make(5, 'DRAFT'); make(6, null);
  try {
    const global = operationalRadar(db);
    assert.equal(global.items.length, 3, 'the listing stays limited to the three most urgent');
    assert.equal(global.total, 5, 'the total counts every pendency, listed or not');
    const scoped = operationalRadar(db, new Date(), { clientId: cid(4), contractId: kid(4), month: currentMonth });
    assert.equal(scoped.items.length, 1, 'the scope still sees its own pendency');
    assert.equal(scoped.total, 1, 'the total respects the same scope as the listing');
  } finally { db.close(); }
});
