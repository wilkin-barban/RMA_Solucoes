import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setup, entryPayload } from './helpers.mjs';
import { hashPassword } from '../src/auth.js';

// Fase 0.3: the per-user notification mailbox at /api/inbox. It lives beside the web
// radar (/api/notifications, the open conditions) and must never change it: these tests
// pin the mailbox's own behavior — idempotent generation from server facts of any origin,
// per-user read state and isolation — and that the radar keeps its shape.
const req = (ctx, method, url, payload) => ctx.app.inject({ method, url, headers: ctx.headers, ...(payload === undefined ? {} : { payload }) });
const ok = (r, status = 200) => { assert.equal(r.statusCode, status, r.body); return r.json(); };
const TODAY = new Date().toISOString().slice(0, 10);
const MONTH = TODAY.slice(0, 7);
const PREV = (() => { const [y, m] = MONTH.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; })();

const inbox = async ctx => ok(await req(ctx, 'GET', '/api/inbox'));
const byKind = (page, kind) => page.items.filter(item => item.kind === kind);

// One full closing cycle for the helper contract in PREV, mirroring the radar test's
// fixture: entry, closing, SENT, invoice, then BILLED when the invoice matches.
async function closingCycle(ctx, { invoiceTotal = 'assessed' } = {}) {
  ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00', date: `${PREV}-02` })), 201);
  const closing = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: PREV }), 201);
  ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'SENT' }));
  const assessed = ok(await req(ctx, 'GET', `/api/contracts/${ctx.contractId}/months/${PREV}/summary`)).totals.amountCents;
  const totalCents = invoiceTotal === 'assessed' ? assessed : invoiceTotal;
  ok(await req(ctx, 'PUT', `/api/closings/${closing.id}/invoice`, { number: `NF-${PREV}`, totalCents, issuedAt: `${PREV}-01` }));
  return { closing, assessed };
}

test('radar conditions reach the mailbox once, and listing again never duplicates', async () => {
  const ctx = await setup();
  try {
    // The helper contract has a vigência and no closing for the previous month.
    const first = await inbox(ctx);
    const missing = byKind(first, 'missing_closing');
    assert.equal(missing.length, 1, 'the missing-closing condition is delivered');
    assert.equal(missing[0].month, PREV);
    assert.equal(missing[0].level, 'reminder');
    assert.equal(first.unreadCount, first.items.length, 'everything starts unread');

    const second = await inbox(ctx);
    assert.equal(second.items.length, first.items.length, 'a second sweep creates nothing new');
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const third = await inbox(ctx);
    assert.equal(third.items.length, first.items.length, 'the web refresh sweep is idempotent too');

    // The web radar itself keeps its exact contract: a bare array of open conditions.
    const radar = ok(await req(ctx, 'GET', '/api/notifications'));
    assert.ok(Array.isArray(radar), 'radar still answers a bare array');
    assert.ok(radar.some(n => n.rule === 'missing_closing'), 'radar still shows the condition');
  } finally { await ctx.app.close(); }
});

test('closing events generated from the web reach the mailbox with their origin (7A)', async () => {
  const ctx = await setup();
  try {
    ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run('11222333000181', ctx.clientId);
    const { closing, assessed } = await closingCycle(ctx);
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'BILLED' }));

    let page = await inbox(ctx);
    const billed = byKind(page, 'closing_billed');
    assert.equal(billed.length, 1, 'the BILLED transition is delivered');
    assert.equal(billed[0].closingId, closing.id);
    assert.equal(billed[0].clientOrigin, 'web', 'the fact carries the web origin of the session that caused it');

    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/payment`, { amountCents: assessed, payerCnpj: '11222333000181', pixReference: 'PIX-INBOX' }));
    page = await inbox(ctx);
    assert.equal(byKind(page, 'payment_registered').length, 1, 'the payment is delivered');
    const summary = byKind(page, 'month_summary');
    assert.equal(summary.length, 1, 'a fully paid month earns its summary');
    assert.equal(summary[0].month, PREV);
  } finally { await ctx.app.close(); }
});

test('a new session is an alert notice, stamped with its declared origin; rotation adds none', async () => {
  const ctx = await setup();
  try {
    let page = await inbox(ctx);
    const webSessions = byKind(page, 'session_started').filter(item => item.clientOrigin === 'web');
    assert.equal(webSessions.length, 1, 'the setup login (web) is recorded once');
    assert.equal(webSessions[0].level, 'alert');

    const login = await ctx.app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'op@example.com', password: 'integration-password', client: 'android', deviceName: 'Pixel 8' } });
    assert.equal(login.statusCode, 200, login.body);
    page = await inbox(ctx);
    const androidSessions = byKind(page, 'session_started').filter(item => item.clientOrigin === 'android');
    assert.equal(androidSessions.length, 1, 'the android login is recorded with its origin');
    assert.match(androidSessions[0].message, /Pixel 8/);

    // Refresh rotation must not create a second session notice.
    const refresh = await ctx.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: login.json().refreshToken } });
    assert.equal(refresh.statusCode, 200, refresh.body);
    page = await inbox(ctx);
    assert.equal(byKind(page, 'session_started').length, 2, 'rotation is not a new session');
  } finally { await ctx.app.close(); }
});

test('read state is per user: read one, read all, and the counter follows', async () => {
  const ctx = await setup();
  try {
    const page = await inbox(ctx);
    assert.ok(page.items.length >= 2, 'the fixture generates several notices');
    assert.equal(page.unreadCount, page.items.length);

    const target = page.items[0];
    const read = ok(await req(ctx, 'POST', `/api/inbox/${target.id}/read`));
    assert.ok(read.readAt, 'the item comes back read');
    const afterOne = await inbox(ctx);
    assert.equal(afterOne.unreadCount, page.unreadCount - 1);
    assert.equal(afterOne.items.find(item => item.id === target.id).readAt, read.readAt, 'the first read time is kept');

    const all = ok(await req(ctx, 'POST', '/api/inbox/read-all'));
    assert.equal(all.unreadCount, 0);
    assert.equal(all.updated, afterOne.unreadCount);
    const afterAll = await inbox(ctx);
    assert.equal(afterAll.unreadCount, 0);
    const again = ok(await req(ctx, 'POST', '/api/inbox/read-all'));
    assert.equal(again.updated, 0, 'read-all on a read mailbox changes nothing');
  } finally { await ctx.app.close(); }
});

test("another user's mailbox is invisible: not listed, and reading it answers 404", async () => {
  const ctx = await setup();
  try {
    const otherId = randomUUID();
    ctx.db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(otherId, 'other@example.com', 'Outra', hashPassword('integration-password'), new Date().toISOString());
    const foreignId = randomUUID();
    ctx.db.prepare(`INSERT INTO user_notifications (id, user_id, source_key, kind, level, title, message, created_at)
      VALUES (?, ?, 'session:foreign', 'session_started', 'alert', 'Nova sessão iniciada', 'Acesso pela web à conta.', ?)`)
      .run(foreignId, otherId, new Date().toISOString());

    const page = await inbox(ctx);
    assert.equal(page.items.some(item => item.id === foreignId), false, 'foreign items are never listed');
    const attempt = await req(ctx, 'POST', `/api/inbox/${foreignId}/read`);
    assert.equal(attempt.statusCode, 404, 'reading a foreign item is a plain not_found');
    const row = ctx.db.prepare('SELECT read_at FROM user_notifications WHERE id = ?').get(foreignId);
    assert.equal(row.read_at, null, 'the foreign item stays unread');

    assert.equal((await ctx.app.inject({ method: 'GET', url: '/api/inbox' })).statusCode, 401, 'the mailbox requires a session');
  } finally { await ctx.app.close(); }
});

test('an invoice below the assessed total is an alert, and billing it stays blocked', async () => {
  const ctx = await setup();
  try {
    const { closing, assessed } = await closingCycle(ctx, { invoiceTotal: 1 });
    assert.ok(assessed > 1);
    const blocked = await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'BILLED' });
    assert.equal(blocked.statusCode, 409);
    assert.equal(blocked.json().error, 'invoice_below_calculated_total');

    const page = await inbox(ctx);
    const below = byKind(page, 'invoice_below_total');
    assert.equal(below.length, 1, 'the below-total invoice is delivered once');
    assert.equal(below[0].level, 'alert');
    assert.equal(below[0].closingId, closing.id);
  } finally { await ctx.app.close(); }
});

test('a chargeable save refused for lack of vigência is recorded once per contract and date', async () => {
  const ctx = await setup();
  try {
    const bare = ok(await req(ctx, 'POST', '/api/contracts', { clientId: ctx.clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }), 201);
    const attempt = () => req(ctx, 'POST', '/api/entries', entryPayload({ contractId: bare.id, start: '08:00', end: '09:00', date: '2026-09-02' }));
    const refused = await attempt();
    assert.equal(refused.statusCode, 409, refused.body);
    assert.equal(refused.json().error, 'missing_rate_schedule');
    assert.equal(ctx.db.prepare('SELECT count(*) AS n FROM service_entries WHERE contract_id = ?').get(bare.id).n, 0, 'nothing was persisted');

    let page = await inbox(ctx);
    const notices = byKind(page, 'missing_rate_schedule').filter(item => item.contractId === bare.id);
    assert.equal(notices.length, 1, 'the refusal is in the mailbox');
    assert.equal(notices[0].clientOrigin, 'web');

    assert.equal((await attempt()).statusCode, 409);
    page = await inbox(ctx);
    assert.equal(byKind(page, 'missing_rate_schedule').filter(item => item.contractId === bare.id).length, 1, 'a repeated refusal does not duplicate the notice');
  } finally { await ctx.app.close(); }
});

test('a closing sent long ago earns the aging reminder only after the window', async () => {
  const ctx = await setup();
  try {
    const { closing } = await closingCycle(ctx);
    let page = await inbox(ctx);
    assert.equal(byKind(page, 'closing_sent_aging').length, 0, 'a fresh SENT closing is not aged');

    ctx.db.prepare("UPDATE closing_events SET created_at = ? WHERE closing_id = ? AND to_state = 'SENT'")
      .run(new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString(), closing.id);
    page = await inbox(ctx);
    const aging = byKind(page, 'closing_sent_aging');
    assert.equal(aging.length, 1);
    assert.equal(aging[0].level, 'reminder');
    assert.equal(aging[0].closingId, closing.id);
  } finally { await ctx.app.close(); }
});

test('a second vigência is news, the first is not, and neither duplicates', async () => {
  const ctx = await setup();
  try {
    let page = await inbox(ctx);
    assert.equal(byKind(page, 'rate_schedule_created').length, 0, "the contract's first vigência is its birth, not news");
    ok(await req(ctx, 'POST', `/api/contracts/${ctx.contractId}/rates`, {
      effectiveFrom: '2026-06-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00',
      normalRateCents: 21000, extraRateCents: 29000, specialRateCents: 34000, lunchMinutes: 60, dinnerMinutes: 60
    }), 201);
    page = await inbox(ctx);
    assert.equal(byKind(page, 'rate_schedule_created').length, 1);
    page = await inbox(ctx);
    assert.equal(byKind(page, 'rate_schedule_created').length, 1, 'still one after another sweep');
  } finally { await ctx.app.close(); }
});

test('cursor pagination walks the mailbox without overlaps', async () => {
  const ctx = await setup();
  try {
    // A third fact beyond the login and the missing closing: a second vigência.
    ok(await req(ctx, 'POST', `/api/contracts/${ctx.contractId}/rates`, {
      effectiveFrom: '2026-06-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00',
      normalRateCents: 21000, extraRateCents: 29000, specialRateCents: 34000, lunchMinutes: 60, dinnerMinutes: 60
    }), 201);
    const full = await inbox(ctx);
    assert.ok(full.items.length >= 3, 'the fixture generates at least three notices');
    const firstPage = ok(await req(ctx, 'GET', '/api/inbox?limit=2'));
    assert.equal(firstPage.items.length, 2);
    assert.deepEqual(firstPage.items.map(i => i.id), full.items.slice(0, 2).map(i => i.id));
    const cursor = firstPage.items.at(-1).id;
    const rest = ok(await req(ctx, 'GET', `/api/inbox?beforeId=${cursor}`));
    assert.deepEqual(rest.items.map(i => i.id), full.items.slice(2).map(i => i.id), 'beforeId continues where the page stopped');
    const newer = ok(await req(ctx, 'GET', `/api/inbox?afterId=${cursor}`));
    assert.deepEqual(newer.items.map(i => i.id), full.items.slice(0, 1).map(i => i.id), 'afterId returns only what is newer than the cursor');
    const bad = await req(ctx, 'GET', `/api/inbox?beforeId=${randomUUID()}`);
    assert.equal(bad.statusCode, 400, 'an unknown cursor is refused, not silently ignored');
  } finally { await ctx.app.close(); }
});

// The sent-without-invoice radar condition is deliberately NOT mirrored into the mailbox:
// it is the normal intermediate state of every closing (the invoice can only be registered
// once the closing is sent and frozen), so a delivery would be recorded for each closing
// ever sent and kept as history even when the invoice arrives minutes later. The radar
// carries the live condition; this pins that the mailbox stays silent for it.
test('the sent-without-invoice radar condition stays out of the mailbox', async () => {
  const ctx = await setup();
  try {
    ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00', date: `${PREV}-02` })), 201);
    const closing = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: PREV }), 201);
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'SENT' }));
    ok(await req(ctx, 'POST', '/api/notifications/refresh'));
    const radar = ok(await req(ctx, 'GET', '/api/notifications'));
    assert.ok(radar.some(n => n.rule === 'sent_without_invoice' && n.closingId === closing.id), 'the radar shows the live condition');
    const page = await inbox(ctx);
    assert.equal(byKind(page, 'sent_without_invoice').length, 0, 'no mailbox delivery for the transient condition');
  } finally { await ctx.app.close(); }
});
