import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload } from './helpers.mjs';

const request = (ctx, method, url, payload) => ctx.app.inject({ method, url, headers: ctx.headers, ...(payload === undefined ? {} : { payload }) });
const ok = (response, status = 200) => { assert.equal(response.statusCode, status, response.body); return response.json(); };
const detail = async (ctx, id) => ok(await request(ctx, 'GET', `/api/closings/${id}`));
const transition = (ctx, id, to) => request(ctx, 'POST', `/api/closings/${id}/transition`, { to });
const reopen = (ctx, id) => request(ctx, 'POST', `/api/closings/${id}/reopen`, { reason: 'Corrigir fechamento' });
const summary = async (ctx, contractId) => ok(await request(ctx, 'GET', `/api/contracts/${contractId}/months/2026-09/summary`));
const events = d => d.events.map(e => [e.action, e.fromState, e.toState]);

for (const fixed of [false, true]) {
  test(`${fixed ? 'fixed' : 'hourly'} closing reopens live with retained invoice and refreezes a new difference`, async () => {
    const ctx = await setup();
    try {
      let contractId = ctx.contractId;
      if (fixed) {
        contractId = ok(await request(ctx, 'POST', '/api/contracts', { clientId: ctx.clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'FIXED_MONTHLY', monthlyFeeCents: 120000 }), 201).id;
        ok(await request(ctx, 'POST', `/api/contracts/${contractId}/rates`, { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }), 201);
      }
      const payload = entryPayload({ contractId, start: '08:00', end: '09:00', ...(fixed ? { chargeTreatment: 'EXTRA' } : {}) });
      const visit = ok(await request(ctx, 'POST', '/api/entries', payload), 201);
      const id = ok(await request(ctx, 'POST', '/api/closings', { contractId, month: '2026-09' }), 201).id;
      const base = fixed ? 140000 : 20000;
      assert.equal((await detail(ctx, id)).lockedAt, null);
      ok(await request(ctx, 'PUT', `/api/entries/${visit.id}`, { ...payload, end: '10:00' }));
      assert.equal((await summary(ctx, contractId)).totals.amountCents, base + 20000);
      ok(await transition(ctx, id, 'SENT'));
      assert.ok((await detail(ctx, id)).lockedAt);
      ok(await request(ctx, 'PUT', `/api/closings/${id}/invoice`, { number: 'NF-REOPEN', totalCents: base + 21000, issuedAt: '2026-09-30' }));
      assert.equal((await detail(ctx, id)).differenceCents, 1000);
      ok(await reopen(ctx, id));
      let d = await detail(ctx, id);
      assert.equal(d.state, 'DRAFT'); assert.equal(d.lockedAt, null); assert.equal(d.invoiceNumber, 'NF-REOPEN'); assert.equal(d.differenceCents, null);
      ok(await request(ctx, 'PUT', `/api/entries/${visit.id}`, { ...payload, end: '09:00' }));
      assert.equal((await summary(ctx, contractId)).totals.amountCents, base);
      ok(await transition(ctx, id, 'SENT'));
      d = await detail(ctx, id);
      assert.equal(d.state, 'SENT'); assert.ok(d.lockedAt); assert.equal(d.differenceCents, 21000);
      assert.deepEqual(events(d), [['CREATE', null, 'DRAFT'], ['TRANSITION', 'DRAFT', 'SENT'], ['INVOICE_REGISTERED', 'SENT', 'SENT'], ['REOPEN', 'SENT', 'DRAFT'], ['TRANSITION', 'DRAFT', 'SENT']]);
    } finally { await ctx.app.close(); }
  });
}

test('edit and transition matrix protects frozen months and payment history', async () => {
  const ctx = await setup();
  try {
    ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run('11222333000181', ctx.clientId);
    const payload = entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00' });
    const visit = ok(await request(ctx, 'POST', '/api/entries', payload), 201);
    const id = ok(await request(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: '2026-09' }), 201).id;
    const edit = () => request(ctx, 'PUT', `/api/entries/${visit.id}`, { ...payload, end: '10:00' });
    assert.equal((await transition(ctx, id, 'BILLED')).statusCode, 409);
    ok(await edit()); assert.equal((await detail(ctx, id)).lockedAt, null);
    ok(await transition(ctx, id, 'SENT'));
    assert.equal((await edit()).statusCode, 409);
    assert.equal((await transition(ctx, id, 'PAID')).statusCode, 409);
    ok(await request(ctx, 'PUT', `/api/closings/${id}/invoice`, { number: 'NF-PAID', totalCents: 40000, issuedAt: '2026-09-30' }));
    ok(await transition(ctx, id, 'BILLED'));
    assert.equal((await edit()).statusCode, 409);
    assert.equal((await transition(ctx, id, 'PAID')).statusCode, 409);
    const pay = extra => request(ctx, 'POST', `/api/closings/${id}/payment`, { amountCents: 40000, payerCnpj: '11222333000181', pixReference: 'PIX-STATE-1', ...extra });
    const first = ok(await pay()).payment;
    assert.equal((await transition(ctx, id, 'SENT')).statusCode, 409);
    ok(await reopen(ctx, id));
    let d = await detail(ctx, id);
    assert.equal(d.state, 'DRAFT'); assert.equal(d.differenceCents, null); assert.equal(d.lockedAt, null); assert.deepEqual(d.payments.map(p => p.id), [first.id]);
    ok(await edit()); ok(await transition(ctx, id, 'SENT')); ok(await transition(ctx, id, 'BILLED'));
    const missing = await pay({ pixReference: 'PIX-STATE-2' });
    assert.equal(missing.statusCode, 409); assert.equal(missing.json().error, 'repayment_confirmation_required');
    const second = ok(await pay({ pixReference: 'PIX-STATE-2', previousPaymentId: first.id })).payment;
    d = await detail(ctx, id);
    assert.equal(d.state, 'PAID'); assert.deepEqual(d.payments.map(p => p.id), [first.id, second.id]);
    assert.deepEqual(events(d).map(e => e[0]), ['CREATE', 'TRANSITION', 'INVOICE_REGISTERED', 'TRANSITION', 'PAYMENT', 'REOPEN', 'TRANSITION', 'TRANSITION', 'PAYMENT']);
  } finally { await ctx.app.close(); }
});

test('an edit is rejected while the closing is PAID and the paid history is untouched', async () => {
  const ctx = await setup();
  try {
    // The CNPJ is completed through the public client update route, exactly like the operator does.
    ok(await request(ctx, 'PUT', `/api/clients/${ctx.clientId}`, { name: 'Casa Croissant', cnpj: '11.222.333/0001-81' }));
    const payload = entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00' });
    const visit = ok(await request(ctx, 'POST', '/api/entries', payload), 201);
    const id = ok(await request(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: '2026-09' }), 201).id;
    ok(await transition(ctx, id, 'SENT'));
    ok(await request(ctx, 'PUT', `/api/closings/${id}/invoice`, { number: 'NF-PAID-EDIT', totalCents: 20000, issuedAt: '2026-09-30' }));
    ok(await transition(ctx, id, 'BILLED'));
    const payment = ok(await request(ctx, 'POST', `/api/closings/${id}/payment`, { amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-PAID-EDIT' })).payment;
    const before = await detail(ctx, id);
    const edit = await request(ctx, 'PUT', `/api/entries/${visit.id}`, { ...payload, end: '10:00' });
    assert.equal(edit.statusCode, 409);
    assert.equal((await request(ctx, 'PUT', `/api/closings/${id}/invoice`, { number: 'NF-OTHER', totalCents: 20000, issuedAt: '2026-09-30' })).json().error, 'paid_closing_immutable');
    const after = await detail(ctx, id);
    assert.equal(after.state, 'PAID');
    assert.deepEqual(after.payments.map(p => p.id), [payment.id]);
    assert.equal(after.invoiceNumber, before.invoiceNumber);
    assert.deepEqual(events(after), events(before), 'a rejected edit never records an event');
  } finally { await ctx.app.close(); }
});
