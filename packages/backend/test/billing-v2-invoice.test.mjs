import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload } from './helpers.mjs';

test('external invoice is reconciled against frozen total and due date uses contract terms', async () => {
  const { app, headers, db, contractId } = await setup();
  try {
    db.prepare('UPDATE contracts SET payment_term_days=45 WHERE id=?').run(contractId);
    const visit = await app.inject({method:'POST',url:'/api/entries',headers,payload:entryPayload({contractId,start:'08:00',end:'09:00'})});
    assert.equal(visit.statusCode,201);
    const created = await app.inject({method:'POST',url:'/api/closings',headers,payload:{contractId,month:'2026-09'}});
    assert.equal(created.statusCode,201);
    const id=created.json().id;
    const draftInvoice = await app.inject({method:'PUT',url:`/api/closings/${id}/invoice`,headers,payload:{number:'NF-1',totalCents:20000,issuedAt:'2026-09-30'}});
    assert.equal(draftInvoice.statusCode,409); assert.equal(draftInvoice.json().error,'closing_not_frozen');
    assert.equal((await app.inject({method:'PUT',url:`/api/closings/${id}/invoice`,payload:{number:'NF-1',totalCents:20000,issuedAt:'2026-09-30'}})).statusCode,401);
    assert.equal((await app.inject({method:'POST',url:`/api/closings/${id}/transition`,headers,payload:{to:'SENT'}})).statusCode,200);
    const update = await app.inject({method:'PUT',url:`/api/closings/${id}/invoice`,headers,payload:{number:'NF-1',totalCents:21000,issuedAt:'2026-09-30'}});
    assert.equal(update.statusCode,200); assert.equal(update.json().dueDate,'2026-11-14');
    assert.equal(update.json().differenceCents,1000); assert.equal(update.json().matchesTotal,false);
    const equal = await app.inject({method:'PUT',url:`/api/closings/${id}/invoice`,headers,payload:{number:'NF-1',totalCents:20000,issuedAt:'2026-09-30'}});
    assert.equal(equal.json().matchesTotal,true); assert.equal(equal.json().differenceCents,0);
    await app.inject({method:'PUT',url:`/api/closings/${id}/invoice`,headers,payload:{number:'NF-1',totalCents:21000,issuedAt:'2026-09-30'}});
    const row = await app.inject({method:'GET',url:`/api/closings/${id}`,headers});
    assert.equal(row.json().invoiceNumber,'NF-1'); assert.equal(row.json().invoiceTotalCents,21000);
    assert.equal(row.json().differenceCents,1000); assert.equal(row.json().matchesTotal,false);
    const summary = await app.inject({method:'GET',url:`/api/contracts/${contractId}/months/2026-09/summary`,headers});
    assert.equal(summary.json().totals.amountCents,20000);
    const invalidDate = await app.inject({method:'PUT',url:`/api/closings/${id}/invoice`,headers,payload:{number:'NF-2',totalCents:20000,issuedAt:'2026-02-30'}});
    assert.equal(invalidDate.statusCode,400);
    const invalid = await app.inject({method:'PUT',url:`/api/closings/${id}/invoice`,headers,payload:{number:'NF-2',totalCents:-1,issuedAt:'2026-09-30'}});
    assert.equal(invalid.statusCode,400);
    assert.equal((await app.inject({method:'GET',url:`/api/closings/${id}`,headers})).json().invoiceNumber,'NF-1');
    const reopened = await app.inject({method:'POST',url:`/api/closings/${id}/reopen`,headers,payload:{reason:'Correct visit'}});
    assert.equal(reopened.statusCode,200);
    assert.equal((await app.inject({method:'GET',url:`/api/closings/${id}`,headers})).json().differenceCents,null);
    const change = await app.inject({method:'PUT',url:`/api/entries/${visit.json().id}`,headers,payload:entryPayload({clientUuid:visit.json().clientUuid,contractId,start:'08:00',end:'10:00'})});
    assert.equal(change.statusCode,200);
    assert.equal((await app.inject({method:'POST',url:`/api/closings/${id}/transition`,headers,payload:{to:'SENT'}})).statusCode,200);
    const revised = await app.inject({method:'GET',url:`/api/closings/${id}`,headers});
    assert.equal(revised.json().differenceCents,-19000); assert.equal(revised.json().matchesTotal,false);
    db.prepare("UPDATE monthly_closings SET snapshot_json = '{}' WHERE id = ?").run(id);
    const corrupt = await app.inject({method:'PUT',url:`/api/closings/${id}/invoice`,headers,payload:{number:'NF-X',totalCents:20000,issuedAt:'2026-09-30'}});
    assert.equal(corrupt.statusCode,409); assert.equal(corrupt.json().error,'invalid_closing_snapshot');
    assert.equal((await app.inject({method:'GET',url:`/api/closings/${id}`,headers})).json().invoiceNumber,'NF-1');
  } finally { await app.close(); }
});

// OBS-05: a negotiated due date is recorded as given; without one the contract term still decides.
test('an invoice accepts a negotiated due date and keeps deriving it when omitted', async () => {
  const { app, headers, db, contractId } = await setup();
  try {
    db.prepare('UPDATE contracts SET payment_term_days=30 WHERE id=?').run(contractId);
    await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, start: '08:00', end: '09:00' }) });
    const id = (await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } })).json().id;
    await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'SENT' } });
    const derived = await app.inject({ method: 'PUT', url: `/api/closings/${id}/invoice`, headers, payload: { number: 'NF-1', totalCents: 20000, issuedAt: '2026-09-30' } });
    assert.equal(derived.statusCode, 200);
    assert.equal(derived.json().dueDate, '2026-10-30', 'the contract term still decides when no date is given');
    const negotiated = await app.inject({ method: 'PUT', url: `/api/closings/${id}/invoice`, headers, payload: { number: 'NF-1', totalCents: 20000, issuedAt: '2026-09-30', dueDate: '2026-11-20' } });
    assert.equal(negotiated.statusCode, 200, negotiated.body);
    assert.equal(negotiated.json().dueDate, '2026-11-20');
    const stored = await app.inject({ method: 'GET', url: `/api/closings/${id}`, headers });
    assert.equal(stored.json().dueDate, '2026-11-20', 'the negotiated date survives a fresh read');
    const impossible = await app.inject({ method: 'PUT', url: `/api/closings/${id}/invoice`, headers, payload: { number: 'NF-1', totalCents: 20000, issuedAt: '2026-09-30', dueDate: '2026-02-30' } });
    assert.equal(impossible.statusCode, 400, 'an impossible date is refused');
  } finally { await app.close(); }
});

test('a differing invoice blocks marking billed until it matches the assessed total', async () => {
  const { app, headers, contractId } = await setup();
  try {
    await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, start: '08:00', end: '09:00' }) });
    const id = (await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } })).json().id;
    assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'SENT' } })).statusCode, 200);
    // The differing invoice is recorded as evidence (328500-style shortfall scaled to the
    // fixture), but the closing must not advance while money is missing.
    assert.equal((await app.inject({ method: 'PUT', url: `/api/closings/${id}/invoice`, headers, payload: { number: 'NF-SHORT', totalCents: 19900, issuedAt: '2026-09-30' } })).statusCode, 200);
    const blocked = await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'BILLED' } });
    assert.equal(blocked.statusCode, 409);
    assert.equal(blocked.json().error, 'invoice_below_calculated_total');
    assert.equal(blocked.json().invoiceTotalCents, 19900);
    assert.equal(blocked.json().frozenTotalCents, 20000);
    assert.equal(blocked.json().differenceCents, -100);
    assert.equal((await app.inject({ method: 'GET', url: `/api/closings/${id}`, headers })).json().state, 'SENT');
    assert.equal((await app.inject({ method: 'PUT', url: `/api/closings/${id}/invoice`, headers, payload: { number: 'NF-SHORT', totalCents: 20000, issuedAt: '2026-09-30' } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'BILLED' } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: `/api/closings/${id}`, headers })).json().state, 'BILLED');
  } finally { await app.close(); }
});

test('re-registering the identical invoice is a no-op: same answer, no event, no row rewrite', async () => {
  const { app, headers, db, contractId } = await setup();
  try {
    await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, start: '08:00', end: '09:00' }) });
    const id = (await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } })).json().id;
    assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'SENT' } })).statusCode, 200);
    const url = `/api/closings/${id}/invoice`;
    const payload = { number: 'NF-1', totalCents: 20000, issuedAt: '2026-09-30' };
    const first = await app.inject({ method: 'PUT', url, headers, payload });
    assert.equal(first.statusCode, 200);
    const state = () => ({ row: db.prepare('SELECT * FROM monthly_closings WHERE id = ?').get(id), events: db.prepare('SELECT * FROM closing_events WHERE closing_id = ? ORDER BY rowid').all(id) });
    const before = state();
    // The identical payload again (dueDate omitted, so the derived date is the stored one):
    // the answer is the same and nothing is written, not even updated_at.
    const again = await app.inject({ method: 'PUT', url, headers, payload });
    assert.equal(again.statusCode, 200);
    assert.deepEqual(again.json(), first.json());
    assert.deepEqual(state(), before, 'an identical save must not rewrite the row or add an event');
    // Spelling out the stored due date is still the identical invoice.
    const spelled = await app.inject({ method: 'PUT', url, headers, payload: { ...payload, dueDate: first.json().dueDate } });
    assert.equal(spelled.statusCode, 200);
    assert.deepEqual(state(), before, 'the stored due date spelled out is still a no-op');
    // A real change still corrects and records exactly one correction event.
    const changed = await app.inject({ method: 'PUT', url, headers, payload: { ...payload, dueDate: '2026-12-25' } });
    assert.equal(changed.statusCode, 200);
    assert.equal(changed.json().dueDate, '2026-12-25');
    const actions = state().events.filter(e => e.action.startsWith('INVOICE_')).map(e => e.action);
    assert.deepEqual(actions, ['INVOICE_REGISTERED', 'INVOICE_CORRECTED']);
  } finally { await app.close(); }
});

test('billing requires the registered external invoice: SENT without one is refused and stays SENT', async () => {
  const { app, headers, contractId } = await setup();
  try {
    await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, start: '08:00', end: '09:00' }) });
    const id = (await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } })).json().id;
    assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'SENT' } })).statusCode, 200);
    const refused = await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'BILLED' } });
    assert.equal(refused.statusCode, 409);
    assert.equal(refused.json().error, 'invoice_required');
    assert.equal(refused.json().message, 'Registre a fatura externa antes de marcar o fechamento como faturado.');
    assert.equal((await app.inject({ method: 'GET', url: `/api/closings/${id}`, headers })).json().state, 'SENT', 'the closing stays SENT');
    assert.equal((await app.inject({ method: 'PUT', url: `/api/closings/${id}/invoice`, headers, payload: { number: 'NF-1', totalCents: 20000, issuedAt: '2026-09-30' } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'BILLED' } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: `/api/closings/${id}`, headers })).json().state, 'BILLED');
  } finally { await app.close(); }
});


test('invoice number accepts the 200-character contract limit', async () => {
  const { app, headers, contractId } = await setup();
  try {
    await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, start: '08:00', end: '09:00' }) });
    const id = (await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } })).json().id;
    assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'SENT' } })).statusCode, 200);
    const number = 'N'.repeat(200);
    const accepted = await app.inject({ method: 'PUT', url: `/api/closings/${id}/invoice`, headers, payload: { number, totalCents: 20000, issuedAt: '2026-09-30' } });
    assert.equal(accepted.statusCode, 200, accepted.body);
    assert.equal(accepted.json().invoiceNumber, number);
    const tooLong = await app.inject({ method: 'PUT', url: `/api/closings/${id}/invoice`, headers, payload: { number: 'N'.repeat(201), totalCents: 20000, issuedAt: '2026-09-30' } });
    assert.equal(tooLong.statusCode, 400);
  } finally { await app.close(); }
});
