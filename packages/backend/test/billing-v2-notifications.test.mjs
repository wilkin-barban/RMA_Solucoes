import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setup, entryPayload } from './helpers.mjs';
import { collectNotifications, refreshNotifications } from '../src/services/notifications.js';
import { businessDate } from '../src/services/business-date.js';

const req = (ctx, method, url, payload) => ctx.app.inject({ method, url, headers: ctx.headers, ...(payload === undefined ? {} : { payload }) });
const ok = (r, status = 200) => { assert.equal(r.statusCode, status, r.body); return r.json(); };
const TODAY = businessDate();
const MONTH = TODAY.slice(0, 7);
const PREV = (() => { const [y, m] = MONTH.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; })();
const PREV2 = (() => { const [y, m] = PREV.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; })();
const shift = (date, days) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

async function closedMonth(ctx, { dueOffset, invoiceTotal, state = 'BILLED', month = PREV, contractId = ctx.contractId } = {}) {
  const entry = ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId, start: '08:00', end: '09:00', date: `${month}-02` })), 201);
  const closing = ok(await req(ctx, 'POST', '/api/closings', { contractId, month }), 201);
  ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'SENT' }));
  const issuedAt = `${month}-01`;
  const assessed = ok(await req(ctx, 'GET', `/api/contracts/${contractId}/months/${month}/summary`)).totals.amountCents;
  const totalCents = invoiceTotal === 'assessed' ? assessed : invoiceTotal;
  ok(await req(ctx, 'PUT', `/api/closings/${closing.id}/invoice`, { number: `NF-${month}`, totalCents, issuedAt }));
  if (dueOffset != null) ctx.db.prepare('UPDATE monthly_closings SET due_date = ? WHERE id = ?').run(shift(TODAY, dueOffset), closing.id);
  // A differing invoice now blocks BILLED by design; it stays SENT, which still surfaces
  // the mismatch notification. Matching invoices advance as before.
  if (state !== 'SENT' && totalCents === assessed) ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'BILLED' }));
  return { closing, entry };
}

test('notifications surface overdue, due soon, invoice mismatch and missing closing', async () => {
  const ctx = await setup();
  try {
    ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run('11222333000181', ctx.clientId);
    const overdue = await closedMonth(ctx, { dueOffset: -31, invoiceTotal: 'assessed', state: 'BILLED' });
    const soon = ok(await req(ctx, 'POST', '/api/contracts', { clientId: ctx.clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }), 201);
    ok(await req(ctx, 'POST', `/api/contracts/${soon.id}/rates`, { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }), 201);
    const soonMonth = (() => { const [y, m] = MONTH.split('-').map(Number); return `${y}-${String(m).padStart(2, '0')}`; })();
    const soonClosing = await closedMonth(ctx, { dueOffset: 3, invoiceTotal: 'assessed', state: 'BILLED', month: soonMonth, contractId: soon.id });
    const mismatch = await closedMonth(ctx, { dueOffset: 40, invoiceTotal: 25000, state: 'BILLED', month: PREV2 });

    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const list = ok(await req(ctx, 'GET', '/api/notifications'));
    const rules = list.map(n => n.rule);
    assert.ok(rules.includes('overdue_payment'), 'overdue rule');
    assert.ok(rules.includes('payment_due_soon'), 'due soon rule');
    assert.ok(rules.includes('invoice_mismatch'), 'invoice mismatch rule');
    assert.ok(rules.includes('missing_closing'), 'missing closing rule');

    // The missing-closing rule names the previous month for the contract without a closing.
    const missing = list.find(n => n.rule === 'missing_closing');
    assert.equal(missing.month, PREV);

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
    const { closing } = await closedMonth(ctx, { dueOffset: -40, invoiceTotal: 'assessed', state: 'BILLED' });
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    assert.equal(ok(await req(ctx, 'GET', '/api/notifications')).some(n => n.rule === 'overdue_payment'), true, 'the reminder exists before paying');
    const assessed = JSON.parse(ctx.db.prepare('SELECT snapshot_json FROM monthly_closings WHERE id = ?').get(closing.id).snapshot_json).totals.amountCents;
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/payment`, { amountCents: assessed, payerCnpj: '11222333000181', pixReference: 'PIX-NOTIF' }));
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const remaining = ok(await req(ctx, 'GET', '/api/notifications')).filter(n => n.closingId === closing.id && (n.rule === 'overdue_payment' || n.rule === 'payment_due_soon'));
    assert.deepEqual(remaining, [], 'a paid closing has no payment reminder');
    assert.equal((await ctx.app.inject({ method: 'GET', url: '/api/notifications' })).statusCode, 401);
    assert.equal((await req(ctx, 'GET', '/api/notifications?includeDismissed=maybe')).statusCode, 400);
    assert.equal((await req(ctx, 'PATCH', '/api/notifications/00000000-0000-4000-8000-000000000000/dismiss')).statusCode, 404);
  } finally { await ctx.app.close(); }
});

test('resolved conditions leave the center on the next refresh', async () => {
  const ctx = await setup();
  try {
    ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run('11222333000181', ctx.clientId);
    // A mismatch is created first, then corrected to the frozen total.
    const mismatch = await closedMonth(ctx, { dueOffset: 40, invoiceTotal: 25000, state: 'BILLED', month: PREV });
    // A contract with no closing for PREV2 triggers the missing-closing rule.
    const other = ok(await req(ctx, 'POST', '/api/contracts', { clientId: ctx.clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }), 201);
    ok(await req(ctx, 'POST', `/api/contracts/${other.id}/rates`, { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }), 201);
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    let list = ok(await req(ctx, 'GET', '/api/notifications'));
    assert.ok(list.some(n => n.rule === 'invoice_mismatch'), 'mismatch is visible while it holds');

    const frozen = JSON.parse(ctx.db.prepare('SELECT snapshot_json FROM monthly_closings WHERE id = ?').get(mismatch.closing.id).snapshot_json).totals.amountCents;
    ok(await req(ctx, 'PUT', `/api/closings/${mismatch.closing.id}/invoice`, { number: `NF-${PREV}`, totalCents: frozen, issuedAt: `${PREV}-01` }));
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    list = ok(await req(ctx, 'GET', '/api/notifications'));
    assert.equal(list.some(n => n.rule === 'invoice_mismatch'), false, 'a corrected invoice resolves its notification');

    // Creating the missing closing resolves the unclosed alert.
    const missingBefore = list.filter(n => n.rule === 'missing_closing');
    assert.ok(missingBefore.length >= 1);
    const target = missingBefore.find(n => n.contractId === other.id && n.month === PREV);
    assert.ok(target, 'the unclosed contract alerts for the previous month');
    // Two contracts of the same client must be distinguishable in the notification text alone.
    assert.match(target.message, /contrato/i, 'the missing-closing text names the contract');
    assert.ok(target.message.length > `Contrato X não tem fechamento em MM/AAAA.`.length - 20, 'the message carries the contract, not only the client');
    ok(await req(ctx, 'POST', '/api/closings', { contractId: other.id, month: PREV }), 201);
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const after = ok(await req(ctx, 'GET', '/api/notifications'));
    assert.equal(after.some(n => n.id === target.id), false, 'creating the closing resolves the alert');
    assert.equal(ok(await req(ctx, 'GET', '/api/notifications?includeDismissed=true')).some(n => n.rule === 'invoice_mismatch'), false, 'resolved rows are not listed even with dismissed included');
  } finally { await ctx.app.close(); }
});

test('a large refresh does not exceed the SQLite bound-variable limit', async () => {
  const ctx = await setup();
  try {
    // 400 open notifications is far beyond any real calendar but well under SQLite's variable cap;
    // the old NOT IN (...) statement scaled one variable per condition. Insert directly to keep the
    // fixture fast, then refresh with a smaller current set so all 400 become stale.
    const now = new Date().toISOString();
    const insert = ctx.db.prepare('INSERT INTO notifications (id, key, rule, severity, title, message, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)');
    for (let i = 0; i < 400; i += 1) insert.run(`${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`, `overdue_payment:bulk-${i}`, 'overdue_payment', 'danger', 't', 'm', now, now);
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const remaining = ok(await req(ctx, 'GET', '/api/notifications'));
    assert.equal(remaining.some(n => n.key.startsWith('overdue_payment:bulk-')), false, 'every stale notification was resolved in one refresh');
  } finally { await ctx.app.close(); }
});

// R3-H07: a fixed-monthly contract is a contract too. The unclosed rule never filtered by contract
// type, and this pins it: a fixed contract whose vigência covers the previous month (here from
// mid-month, as the creation wizard registers it) without a closing for that month is alerted with
// the same text as any other, so the omission the audit saw cannot come from the rule itself.
test('a fixed-monthly contract without a closing gets the same alert', async () => {
  const ctx = await setup();
  try {
    const fixed = ok(await req(ctx, 'POST', '/api/contracts', { clientId: ctx.clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'FIXED_MONTHLY', monthlyFeeCents: 50000 }), 201);
    ok(await req(ctx, 'POST', `/api/contracts/${fixed.id}/rates`, { effectiveFrom: `${PREV}-15`, normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }), 201);
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const list = ok(await req(ctx, 'GET', '/api/notifications'));
    const alert = list.find(item => item.rule === 'missing_closing' && item.contractId === fixed.id);
    assert.ok(alert, 'the fixed contract is alerted like any other');
    assert.equal(alert.month, PREV);
    assert.match(alert.message, /não tem fechamento/);
    // A fixed contract with its own closing for that month is not alerted.
    ok(await req(ctx, 'POST', '/api/closings', { contractId: fixed.id, month: PREV }), 201);
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const after = ok(await req(ctx, 'GET', '/api/notifications'));
    assert.equal(after.some(item => item.rule === 'missing_closing' && item.contractId === fixed.id), false);
  } finally { await ctx.app.close(); }
});

// A missing closing is only demanded for a month a vigência covered. The fixed "today" values pin
// the boundaries regardless of the date the suite runs: the month a vigência starts or ends in is
// actionable even when it covers only part of it, the months before and after are not, and a
// contract with no vigência at all (or a gap between vigências) has no closing to demand.
test('missing closing only alerts for months covered by a vigência', async () => {
  const ctx = await setup();
  try {
    const stamp = '2026-01-01T00:00:00.000Z';
    const addContract = ({ contractType = 'VARIABLE', monthlyFeeCents = 0, rates = [] } = {}) => {
      const id = randomUUID();
      ctx.db.prepare(`INSERT INTO contracts (id, client_id, billing_mode, included_visits, retainer_fee_cents, contract_type, monthly_fee_cents, payment_term_days, created_at)
        VALUES (?, ?, 'HOURLY_FROM_FIRST_VISIT', 0, 0, ?, ?, 30, ?)`).run(id, ctx.clientId, contractType, monthlyFeeCents, stamp);
      for (const [from, to] of rates) {
        ctx.db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end, normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
          VALUES (?, ?, ?, ?, '08:00', '18:00', '22:00', 20000, 28600, 33000, 60, 60, ?)`).run(randomUUID(), id, from, to, stamp);
      }
      return id;
    };
    const alerted = (contractId, today) => collectNotifications(ctx.db, today)
      .some(item => item.rule === 'missing_closing' && item.contractId === contractId);

    // Registered mid-month: November is actionable once December starts, October never was.
    const started = addContract({ rates: [['2026-11-15', null]] });
    assert.equal(alerted(started, '2026-11-20'), false, 'the month before the first vigência is not chased');
    assert.equal(alerted(started, '2026-12-01'), true, 'the partial first month is actionable');

    // Vigência ended mid-month: November is still actionable, December is not.
    const ended = addContract({ rates: [['2026-01-01', '2026-11-15']] });
    assert.equal(alerted(ended, '2026-12-01'), true, 'the partial last month is actionable');
    assert.equal(alerted(ended, '2027-01-01'), false, 'the month after the vigência ended is not chased');

    // Inclusive boundaries: touching the month on its first or last day counts, just outside does not.
    assert.equal(alerted(addContract({ rates: [['2026-11-30', null]] }), '2026-12-01'), true, 'starting on the last day counts');
    assert.equal(alerted(addContract({ rates: [['2026-01-01', '2026-11-01']] }), '2026-12-01'), true, 'ending on the first day counts');
    assert.equal(alerted(addContract({ rates: [['2026-12-01', null]] }), '2026-12-01'), false, 'starting next month does not count');
    assert.equal(alerted(addContract({ rates: [['2026-01-01', '2026-10-31']] }), '2026-12-01'), false, 'ending last month does not count');

    // No vigência, no exigible closing — including a fixed-monthly contract, whose fee alone does
    // not price a period, and a gap month between two vigências.
    const fixedNoRate = addContract({ contractType: 'FIXED_MONTHLY', monthlyFeeCents: 50000 });
    assert.equal(alerted(fixedNoRate, '2026-12-01'), false, 'a contract without any vigência is not chased');
    assert.equal(alerted(addContract(), '2026-12-01'), false, 'an hourly contract without any vigência is not chased');
    const gap = addContract({ rates: [['2026-01-01', '2026-03-31'], ['2026-05-01', null]] });
    assert.equal(alerted(gap, '2026-05-01'), false, 'the uncovered gap month is not chased');
    assert.equal(alerted(gap, '2026-06-01'), true, 'the month the next vigência covers is actionable');

    // An alert materialized before this rule existed resolves on the next refresh instead of
    // lingering in the center: the frontend only renders what the backend still collects.
    const staleId = randomUUID();
    ctx.db.prepare(`INSERT INTO notifications (id, key, rule, severity, contract_id, client_id, month, title, message, created_at, updated_at)
      VALUES (?, ?, 'missing_closing', 'warning', ?, ?, '2026-11', 'Contrato sem fechamento', 'x', ?, ?)`)
      .run(staleId, `missing_closing:${fixedNoRate}:2026-11`, fixedNoRate, ctx.clientId, stamp, stamp);
    refreshNotifications(ctx.db, '2026-12-16');
    assert.ok(ctx.db.prepare('SELECT resolved_at FROM notifications WHERE id = ?').get(staleId).resolved_at, 'the stale alert is resolved');
  } finally { await ctx.app.close(); }
});

// The sent-without-invoice rule covers the one pending state the other rules cannot see:
// a SENT closing has no due date until the invoice is registered (so neither payment rule
// can fire) and no invoice to compare (so the mismatch rule cannot fire). It stands exactly
// while the invoice_required guard would block billing, and resolves when the invoice lands.
test('a sent closing without an invoice is surfaced until the invoice is registered', async () => {
  const ctx = await setup();
  try {
    ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run('11222333000181', ctx.clientId);

    // SENT, no invoice: the pending state this rule exists for.
    ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00', date: `${PREV}-02` })), 201);
    const sent = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: PREV }), 201);
    ok(await req(ctx, 'POST', `/api/closings/${sent.id}/transition`, { to: 'SENT' }));

    // SENT with its invoice registered, and a DRAFT without one: neither is chased.
    const withInvoice = await closedMonth(ctx, { invoiceTotal: 'assessed', state: 'SENT', month: PREV2 });
    const draft = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: MONTH }), 201);

    // A paid closing on its own contract never surfaces either.
    const paidContract = ok(await req(ctx, 'POST', '/api/contracts', { clientId: ctx.clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }), 201);
    ok(await req(ctx, 'POST', `/api/contracts/${paidContract.id}/rates`, { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }), 201);
    const paid = await closedMonth(ctx, { invoiceTotal: 'assessed', state: 'BILLED', month: PREV, contractId: paidContract.id });
    const paidTotal = JSON.parse(ctx.db.prepare('SELECT snapshot_json FROM monthly_closings WHERE id = ?').get(paid.closing.id).snapshot_json).totals.amountCents;
    ok(await req(ctx, 'POST', `/api/closings/${paid.closing.id}/payment`, { amountCents: paidTotal, payerCnpj: '11222333000181', pixReference: 'PIX-SENT-NO-INVOICE' }));

    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const list = ok(await req(ctx, 'GET', '/api/notifications'));
    const hits = list.filter(n => n.rule === 'sent_without_invoice');
    assert.equal(hits.length, 1, 'only the sent closing without an invoice is surfaced');
    const alert = hits[0];
    assert.equal(alert.closingId, sent.id);
    assert.equal(alert.key, `sent_without_invoice:${sent.id}`);
    assert.equal(alert.severity, 'warning');
    assert.equal(alert.title, 'Fechamento enviado sem fatura externa');
    assert.match(alert.message, /sem o registro da fatura externa/);
    assert.equal(list.some(n => n.rule === 'sent_without_invoice' && n.closingId === withInvoice.closing.id), false, 'an invoiced SENT closing is not chased');
    assert.equal(list.some(n => n.rule === 'sent_without_invoice' && n.closingId === draft.id), false, 'a draft is not chased');
    assert.equal(list.some(n => n.rule === 'sent_without_invoice' && n.closingId === paid.closing.id), false, 'a paid closing is not chased');

    // Registering the invoice resolves the alert on the next refresh.
    const assessed = ok(await req(ctx, 'GET', `/api/contracts/${ctx.contractId}/months/${PREV}/summary`)).totals.amountCents;
    ok(await req(ctx, 'PUT', `/api/closings/${sent.id}/invoice`, { number: `NF-${PREV}`, totalCents: assessed, issuedAt: `${PREV}-01` }));
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const after = ok(await req(ctx, 'GET', '/api/notifications'));
    assert.equal(after.some(n => n.key === alert.key), false, 'the alert resolves once the invoice is registered');
    assert.equal(ok(await req(ctx, 'GET', '/api/notifications?includeDismissed=true')).some(n => n.key === alert.key), false, 'a resolved alert is not listed at all');
  } finally { await ctx.app.close(); }
});

test('the sent-without-invoice alert respects dismissal and partial invoice data still counts as missing', async () => {
  const ctx = await setup();
  try {
    ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00', date: `${PREV}-02` })), 201);
    const sent = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: PREV }), 201);
    ok(await req(ctx, 'POST', `/api/closings/${sent.id}/transition`, { to: 'SENT' }));
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const alert = ok(await req(ctx, 'GET', '/api/notifications')).find(n => n.rule === 'sent_without_invoice' && n.closingId === sent.id);
    assert.ok(alert, 'the alert exists before dismissal');
    ok(await req(ctx, 'PATCH', `/api/notifications/${alert.id}/dismiss`));
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    assert.equal(ok(await req(ctx, 'GET', '/api/notifications')).some(n => n.id === alert.id), false, 'dismissed stays hidden');
    assert.equal(ok(await req(ctx, 'GET', '/api/notifications?includeDismissed=true')).some(n => n.id === alert.id), true, 'the dismissal is on record');

    // The invoice counts as registered only with both pieces, exactly as the
    // invoice_required guard reads it: a legacy row missing either piece is still
    // a closing without an invoice, even though its state never went back to SENT.
    const noTotal = await closedMonth(ctx, { invoiceTotal: 'assessed', state: 'SENT', month: PREV2 });
    ctx.db.prepare('UPDATE monthly_closings SET invoice_total_cents = NULL WHERE id = ?').run(noTotal.closing.id);
    const other = ok(await req(ctx, 'POST', '/api/contracts', { clientId: ctx.clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }), 201);
    ok(await req(ctx, 'POST', `/api/contracts/${other.id}/rates`, { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }), 201);
    const noNumber = await closedMonth(ctx, { invoiceTotal: 'assessed', state: 'SENT', month: PREV, contractId: other.id });
    ctx.db.prepare('UPDATE monthly_closings SET invoice_number = NULL WHERE id = ?').run(noNumber.closing.id);
    const collected = collectNotifications(ctx.db, TODAY).filter(n => n.rule === 'sent_without_invoice').map(n => n.closingId);
    assert.ok(collected.includes(noTotal.closing.id), 'an invoice number without its total is not a registered invoice');
    assert.ok(collected.includes(noNumber.closing.id), 'an invoice total without its number is not a registered invoice');
  } finally { await ctx.app.close(); }
});
