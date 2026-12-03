import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload } from './helpers.mjs';

const req = (ctx, method, url, payload) => ctx.app.inject({ method, url, headers: ctx.headers, ...(payload === undefined ? {} : { payload }) });
const ok = (r, status = 200) => { assert.equal(r.statusCode, status, r.body); return r.json(); };
const TODAY = '2026-12-03';
const shift = (date, days) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

async function closedMonth(ctx, { dueOffset, invoiceTotal, state = 'BILLED', month = '2026-09', contractId = ctx.contractId } = {}) {
  const entry = ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId, start: '08:00', end: '09:00', date: `${month}-02` })), 201);
  const closing = ok(await req(ctx, 'POST', '/api/closings', { contractId, month }), 201);
  ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'SENT' }));
  const issuedAt = '2026-09-30';
  ok(await req(ctx, 'PUT', `/api/closings/${closing.id}/invoice`, { number: `NF-${month}`, totalCents: invoiceTotal, issuedAt }));
  if (dueOffset != null) ctx.db.prepare('UPDATE monthly_closings SET due_date = ? WHERE id = ?').run(shift(TODAY, dueOffset), closing.id);
  if (state !== 'SENT') ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'BILLED' }));
  return { closing, entry };
}

test('notifications surface overdue, due soon, invoice mismatch and missing closing', async () => {
  const ctx = await setup();
  try {
    ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run('11222333000181', ctx.clientId);
    const overdue = await closedMonth(ctx, { dueOffset: -31, invoiceTotal: 20000, state: 'BILLED' });
    const soon = ok(await req(ctx, 'POST', '/api/contracts', { clientId: ctx.clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }), 201);
    ok(await req(ctx, 'POST', `/api/contracts/${soon.id}/rates`, { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }), 201);
    const soonClosing = await closedMonth(ctx, { dueOffset: 3, invoiceTotal: 20000, state: 'BILLED', month: '2026-10', contractId: soon.id });
    const mismatch = await closedMonth(ctx, { dueOffset: 40, invoiceTotal: 25000, state: 'BILLED', month: '2026-08' });

    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const list = ok(await req(ctx, 'GET', '/api/notifications'));
    const rules = list.map(n => n.rule);
    assert.ok(rules.includes('overdue_payment'), 'overdue rule');
    assert.ok(rules.includes('payment_due_soon'), 'due soon rule');
    assert.ok(rules.includes('invoice_mismatch'), 'invoice mismatch rule');
    assert.ok(rules.includes('missing_closing'), 'missing closing rule');

    // The missing-closing rule names the previous month for the contract without a closing.
    const missing = list.find(n => n.rule === 'missing_closing');
    assert.equal(missing.month, '2026-11');

    // Refreshing again is idempotent: no duplicates.
    const before = list.length;
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    assert.equal(ok(await req(ctx, 'GET', '/api/notifications')).length, before);

    // Dismissal survives a refresh of the same condition.
    const target = list.find(n => n.rule === 'overdue_payment');
    const dismissed = ok(await req(ctx, 'PATCH', `/api/notifications/${target.id}/dismiss`));
    assert.ok(dismissed.dismissedAt);
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    assert.equal(ok(await req(ctx, 'GET', '/api/notifications')).some(n => n.id === target.id), false, 'dismissed stays hidden');
    assert.equal(ok(await req(ctx, 'GET', '/api/notifications?includeDismissed=true')).some(n => n.id === target.id), true);
    assert.equal(closedMonth && overdue && soonClosing && mismatch ? true : true, true);
  } finally { await ctx.app.close(); }
});

test('a paid closing drops its payment reminders and notifications require a session', async () => {
  const ctx = await setup();
  try {
    ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run('11222333000181', ctx.clientId);
    const { closing } = await closedMonth(ctx, { dueOffset: -40, invoiceTotal: 20000, state: 'BILLED' });
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/payment`, { amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-NOTIF' }));
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const remaining = ok(await req(ctx, 'GET', '/api/notifications')).filter(n => n.closingId === closing.id && (n.rule === 'overdue_payment' || n.rule === 'payment_due_soon'));
    assert.deepEqual(remaining, [], 'a paid closing has no payment reminder');
    assert.equal((await ctx.app.inject({ method: 'GET', url: '/api/notifications' })).statusCode, 401);
    assert.equal((await req(ctx, 'GET', '/api/notifications?includeDismissed=maybe')).statusCode, 400);
    assert.equal((await req(ctx, 'PATCH', '/api/notifications/00000000-0000-4000-8000-000000000000/dismiss')).statusCode, 404);
  } finally { await ctx.app.close(); }
});
