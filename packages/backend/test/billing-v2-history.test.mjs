import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setup, entryPayload } from './helpers.mjs';

const req = (ctx, method, url, payload) => ctx.app.inject({ method, url, headers: ctx.headers, ...(payload === undefined ? {} : { payload }) });
const ok = (r, status = 200) => { assert.equal(r.statusCode, status, r.body); return r.json(); };

test('history exposes frozen closed rows, filters, ordering and current payment state', async () => {
  const ctx = await setup();
  try {
    ok(await req(ctx, 'PUT', `/api/clients/${ctx.clientId}`, { name: 'Casa Croissant', cnpj: '11.222.333/0001-81' }));
    const other = ok(await req(ctx, 'POST', '/api/clients', { name: 'Casa Croissant', cnpj: '11.222.333/0002-62' }), 201);
    const contract = ok(await req(ctx, 'POST', '/api/contracts', { clientId: other.id, contractType: 'FIXED_MONTHLY', monthlyFeeCents: 5000 }), 201);
    const payload = entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00' });
    const visit = ok(await req(ctx, 'POST', '/api/entries', payload), 201);
    const closing = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: '2026-09' }), 201);
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'SENT' }));
    ok(await req(ctx, 'PUT', `/api/closings/${closing.id}/invoice`, { number: 'NF-1', totalCents: 20000, issuedAt: '2026-09-30' }));
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'BILLED' }));
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/payment`, { amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-HISTORY' }));
    // Simulate an external legacy change after the snapshot, which the public API normally prevents.
    ctx.db.prepare('UPDATE service_entries SET end_time = ? WHERE id = ?').run('10:00', visit.id);
    const newer = ok(await req(ctx, 'POST', '/api/closings', { contractId: contract.id, month: '2026-10' }), 201);
    ok(await req(ctx, 'POST', `/api/closings/${newer.id}/transition`, { to: 'SENT' }));
    const draft = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: '2026-11' }), 201);
    let rows = ok(await req(ctx, 'GET', '/api/history'));
    assert.deepEqual(rows.map(r => r.month), ['2026-10', '2026-09']);
    assert.deepEqual(rows[1], { contractId: ctx.contractId, clientId: ctx.clientId, clientName: 'Casa Croissant', clientCnpj: '11222333000181', contractType: 'VARIABLE', billingMode: 'HOURLY_FROM_FIRST_VISIT', month: '2026-09', closingId: closing.id, state: 'PAID', calculatedTotalCents: 20000, totalMinutes: 60, invoiceNumber: 'NF-1', invoiceTotalCents: 20000, invoiceIssuedAt: '2026-09-30', dueDate: '2026-10-30', paymentStatus: 'paid', paidAt: rows[1].paidAt, paidAmountCents: 20000, pixReference: 'PIX-HISTORY', internalPdfAvailable: true, parts: [] });
    assert.ok(rows[1].paidAt);
    assert.equal(rows[0].paidAmountCents, null, 'a pending row exposes no paid amount');
    for (const [query, ids] of [['client=croissant', [newer.id, closing.id]], [`clientId=${ctx.clientId}`, [closing.id]], [`clientId=${other.id}`, [newer.id]], ['client=222333', [newer.id, closing.id]], [`contractId=${contract.id}`, [newer.id]], ['year=2026&month=09', [closing.id]], ['contractType=FIXED_MONTHLY', [newer.id]], ['paymentStatus=paid', [closing.id]], ['paymentStatus=pending', [newer.id]]]) {
      assert.deepEqual(ok(await req(ctx, 'GET', `/api/history?${query}`)).map(r => r.closingId), ids, query);
    }
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/reopen`, { reason: 'Corrigir' }));
    rows = ok(await req(ctx, 'GET', '/api/history?includeDraft=true'));
    assert.deepEqual(rows.map(r => r.closingId), [draft.id, newer.id, closing.id]);
    assert.equal(rows[2].calculatedTotalCents, null);
    assert.equal(rows[2].totalMinutes, null);
    assert.equal(rows[2].paymentStatus, 'pending');
    assert.equal(rows[2].paidAt, null);
    assert.equal(rows[2].paidAmountCents, null);
    assert.equal(rows[2].pixReference, null);
    assert.equal(rows[2].internalPdfAvailable, false);
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'SENT' }));
    rows = ok(await req(ctx, 'GET', `/api/history?contractId=${ctx.contractId}`));
    assert.equal(rows[0].calculatedTotalCents, 40000, 'refreezing uses the edited live entry');
    assert.equal(rows[0].paidAt, null);
    // A corrupt legacy snapshot is not a license to recalculate from live entries.
    ctx.db.prepare('UPDATE monthly_closings SET snapshot_json = ? WHERE id = ?').run('{', closing.id);
    rows = ok(await req(ctx, 'GET', `/api/history?contractId=${ctx.contractId}`));
    assert.equal(rows[0].calculatedTotalCents, null);
    assert.equal(rows[0].internalPdfAvailable, false);
  } finally { await ctx.app.close(); }
});

test('history treats names containing digits as names, not partial CNPJs', async () => {
  const ctx = await setup();
  try {
    ok(await req(ctx, 'PUT', `/api/clients/${ctx.clientId}`, { name: 'Cliente Teste QA 1', cnpj: '11222333000181' }));
    const other = ok(await req(ctx, 'POST', '/api/clients', { name: 'Padaria Controle', cnpj: '11444777000161' }), 201);
    const contract = ok(await req(ctx, 'POST', '/api/contracts', { clientId: other.id, contractType: 'FIXED_MONTHLY', monthlyFeeCents: 5000 }), 201);
    const expected = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: '2026-09' }), 201);
    ok(await req(ctx, 'POST', '/api/closings', { contractId: contract.id, month: '2026-09' }), 201);
    const search = async text => ok(await req(ctx, 'GET', `/api/history?includeDraft=true&client=${encodeURIComponent(text)}`)).map(row => row.closingId).sort();
    // R4-H05: with QA10 and QA11 in the base, "Cliente Teste QA 1" used to return five closings,
    // because the filter matched any substring of the name ("QA 1" inside "QA 10").
    const sibling = ok(await req(ctx, 'POST', '/api/clients', { name: 'Cliente Teste QA 10 — Padaria Teste R4', cnpj: '22333444000181' }), 201);
    const siblingContract = ok(await req(ctx, 'POST', '/api/contracts', { clientId: sibling.id, contractType: 'FIXED_MONTHLY', monthlyFeeCents: 5000 }), 201);
    const siblingClosing = ok(await req(ctx, 'POST', '/api/closings', { contractId: siblingContract.id, month: '2026-09' }), 201);
    const both = [expected.id, siblingClosing.id].sort();
    const cases = [
      ['Cliente Teste QA 1', [expected.id]], ['ZZZ 1', []], ['Cliente Teste QA', both],
      ['Cliente Teste QA 10', [siblingClosing.id]], ['padaria teste r4', [siblingClosing.id]],
      ['qa1', [expected.id]], ['QA10', [siblingClosing.id]],
      ['Cliente Teste QA10', [siblingClosing.id]], ['qa100', []], ['qa10 teste r4', [siblingClosing.id]],
      ['11222333000181', [expected.id]], ['11.222.333/0001-81', [expected.id]], ['222333', [expected.id]]
    ];
    assert.deepEqual(await Promise.all(cases.map(async ([text]) => [text, await search(text)])), cases);
    ok(await req(ctx, 'PUT', `/api/clients/${other.id}`, { name: 'Padaria QA10', cnpj: '11444777000161' }));
    assert.deepEqual(await search('QA10'), await search('QA 10'), 'both match names with and without a space');
    assert.equal((await search('QA10')).length, 2);
  } finally { await ctx.app.close(); }
});

test('history includes contract type and billing mode even when the contract is absent from the active list', async () => {
  const ctx = await setup();
  try {
    const retainer = ok(await req(ctx, 'POST', '/api/contracts', { clientId: ctx.clientId, contractType: 'VARIABLE', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2, retainerFeeCents: 10000 }), 201);
    const fixed = ok(await req(ctx, 'POST', '/api/contracts', { clientId: ctx.clientId, contractType: 'FIXED_MONTHLY', monthlyFeeCents: 5000 }), 201);
    for (const contractId of [ctx.contractId, retainer.id, fixed.id]) {
      ok(await req(ctx, 'POST', '/api/closings', { contractId, month: '2026-09' }), 201);
    }
    ctx.db.prepare('UPDATE contracts SET deleted_at = ? WHERE id = ?').run('2026-10-01', retainer.id);
    assert.ok(!ok(await req(ctx, 'GET', '/api/contracts')).some(contract => contract.id === retainer.id));
    const rows = ok(await req(ctx, 'GET', '/api/history?includeDraft=true'));
    for (const [id, contractType, billingMode] of [[retainer.id, 'VARIABLE', 'RETAINER_WITH_INCLUDED_VISITS'], [ctx.contractId, 'VARIABLE', 'HOURLY_FROM_FIRST_VISIT'], [fixed.id, 'FIXED_MONTHLY', 'HOURLY_FROM_FIRST_VISIT']]) {
      const row = rows.find(item => item.contractId === id);
      assert.ok(row, id);
      assert.equal(row.contractType, contractType);
      assert.equal(row.billingMode, billingMode);
    }
  } finally { await ctx.app.close(); }
});

test('history requires authentication and rejects malformed or unknown filters', async () => {
  const ctx = await setup();
  try {
    assert.equal((await ctx.app.inject({ method: 'GET', url: '/api/history' })).statusCode, 401);
    for (const query of ['client=', 'client=%20', 'contractId=no', 'clientId=no', 'clientId=', 'year=20', 'year=0000', 'month=0', 'month=13', 'contractType=OTHER', 'paymentStatus=PAID', 'includeDraft=1', 'unknown=x', 'year=2026&year=2025']) {
      const response = await req(ctx, 'GET', `/api/history?${query}`);
      assert.equal(response.statusCode, 400, `${query}: ${response.body}`);
      assert.equal(response.json().error, 'invalid_request');
    }
  } finally { await ctx.app.close(); }
});

test('history rows itemize the frozen parts with the date of their visit', async () => {
  const ctx = await setup();
  try {
    const visit = ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00' })), 201);
    const equipment = ok(await req(ctx, 'POST', '/api/equipments', { clientId: ctx.clientId, name: 'Forno Histórico', category: 'history' }), 201);
    ctx.db.prepare('INSERT INTO parts (id,client_id,entry_id,equipment_id,name,cost_cents,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(randomUUID(), ctx.clientId, visit.id, equipment.id, 'Correia do forno', 3500, '2026-09-02', '2026-09-02');
    const closing = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: '2026-09' }), 201);
    // A draft has no frozen snapshot: its row names no parts instead of reading live data.
    let rows = ok(await req(ctx, 'GET', '/api/history?includeDraft=true'));
    assert.deepEqual(rows.find(row => row.closingId === closing.id)?.parts, []);
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'SENT' }));
    rows = ok(await req(ctx, 'GET', '/api/history'));
    // The visit day is entryPayload's 2026-09-02: the part is crossed with it from the frozen snapshot.
    assert.deepEqual(rows.find(row => row.closingId === closing.id)?.parts, [{ name: 'Correia do forno', costCents: 3500, date: '2026-09-02' }]);
  } finally { await ctx.app.close(); }
});
