import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { openDatabase, legacyPaymentId } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { hashPassword } from '../src/auth.js';
import Database from 'better-sqlite3';
import { setup, entryPayload } from './helpers.mjs';

const CLIENT_CNPJ = '11222333000181';
const FORMATTED_CLIENT_CNPJ = '11.222.333/0001-81';
const OTHER_VALID_CNPJ = '04252011000110';
const RATE_CENTS = 20000; // one normal hour in the fixture rate schedule
const SECRET = 'payment-tests-secret-32-characters!!';
const LEGACY_PAID_AT = '2026-08-31T12:00:00.000Z';

if (!isMainThread) {
  let db;
  try {
    db = openDatabase(workerData.path);
  } catch (error) {
    parentPort.postMessage({ openError: { message: error.message, code: error.code, stack: error.stack } });
    throw error;
  }
  if (workerData.openOnly) {
    parentPort.postMessage({ opened: true });
  } else {
    if (workerData.busyTimeout != null) db.pragma(`busy_timeout = ${workerData.busyTimeout}`);
    if (workerData.failOn) {
      const prepare = db.prepare.bind(db);
      db.prepare = sql => {
        if (String(sql).includes(workerData.failOn)) throw Object.assign(new Error('synthetic database failure'), { code: 'SQLITE_IOERR' });
        return prepare(sql);
      };
    }
    if (workerData.pause || workerData.signalStart) {
      const transaction = db.transaction.bind(db);
      db.transaction = fn => {
        const wrapped = transaction(fn);
        const gate = call => (...args) => {
          if (workerData.pause) {
            parentPort.postMessage({ paused: true });
            if (Atomics.wait(new Int32Array(workerData.barrier), 0, 0, 15000) === 'timed-out') throw new Error('barrier timed out');
          }
          if (workerData.signalStart) parentPort.postMessage({ started: true });
          return call(...args);
        };
        const invoke = gate(wrapped);
        invoke.immediate = gate(wrapped.immediate);
        return invoke;
      };
    }
    const app = buildApp({ db, config: loadConfig({ JWT_SECRET: SECRET, PHOTOS_DIR: join(dirname(workerData.path), 'photos') }) });
    await app.ready();
    parentPort.postMessage({ ready: true });
    parentPort.on('message', async request => {
      try {
        const response = await app.inject(request);
        parentPort.postMessage({ status: response.statusCode, body: response.json() });
      } catch (error) { parentPort.postMessage({ error: error.message, code: error.code, stack: error.stack }); }
    });
  }
} else {
  const next = worker => new Promise((resolve, reject) => {
    worker.once('message', resolve);
    worker.once('error', reject);
  });

  async function billableClosing(ctx, { month = '2026-09', date = '2026-09-02', invoiceTotalCents = RATE_CENTS } = {}) {
    const visit = await ctx.app.inject({ method: 'POST', url: '/api/entries', headers: ctx.headers, payload: entryPayload({ contractId: ctx.contractId, date, start: '08:00', end: '09:00' }) });
    assert.equal(visit.statusCode, 201, JSON.stringify(visit.json()));
    const created = await ctx.app.inject({ method: 'POST', url: '/api/closings', headers: ctx.headers, payload: { contractId: ctx.contractId, month } });
    assert.equal(created.statusCode, 201);
    const closingId = created.json().id;
    const sent = await ctx.app.inject({ method: 'POST', url: `/api/closings/${closingId}/transition`, headers: ctx.headers, payload: { to: 'SENT' } });
    assert.equal(sent.statusCode, 200);
    // Legal path since 25/12/2026: the external invoice is registered while SENT, before billing.
    const invoice = await ctx.app.inject({ method: 'PUT', url: `/api/closings/${closingId}/invoice`, headers: ctx.headers, payload: { number: `NF-${month}`, totalCents: invoiceTotalCents, issuedAt: `${month}-30` } });
    assert.equal(invoice.statusCode, 200);
    const billed = await ctx.app.inject({ method: 'POST', url: `/api/closings/${closingId}/transition`, headers: ctx.headers, payload: { to: 'BILLED' } });
    assert.equal(billed.statusCode, 200);
    return { closingId, visit: visit.json(), invoice: invoice.json() };
  }

  async function payable({ clientCnpj = CLIENT_CNPJ, invoiceTotalCents = RATE_CENTS } = {}) {
    const ctx = await setup();
    ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run(clientCnpj, ctx.clientId);
    const closing = await billableClosing(ctx, { invoiceTotalCents });
    return { ...ctx, ...closing };
  }

  const paymentPayload = extra => ({ amountCents: RATE_CENTS, payerCnpj: FORMATTED_CLIENT_CNPJ, pixReference: `PIX-${randomUUID()}`, ...extra });
  const pay = (ctx, payload = paymentPayload(), closingId = ctx.closingId) =>
    ctx.app.inject({ method: 'POST', url: `/api/closings/${closingId}/payment`, headers: ctx.headers, payload });
  const transition = (ctx, to, closingId = ctx.closingId) =>
    ctx.app.inject({ method: 'POST', url: `/api/closings/${closingId}/transition`, headers: ctx.headers, payload: { to } });
  const closingDetail = (ctx, closingId = ctx.closingId) =>
    ctx.app.inject({ method: 'GET', url: `/api/closings/${closingId}`, headers: ctx.headers });
  const closeEvents = (db, closingId) =>
    db.prepare('SELECT action, from_state, to_state FROM closing_events WHERE closing_id = ? ORDER BY rowid').all(closingId);
  const storedPayments = (db, closingId) =>
    db.prepare('SELECT * FROM closing_payments WHERE closing_id = ? ORDER BY rowid').all(closingId);
  const closingRow = (db, closingId) => db.prepare('SELECT * FROM monthly_closings WHERE id = ?').get(closingId);
  const storedState = db => ({
    closings: db.prepare('SELECT * FROM monthly_closings ORDER BY id').all(),
    payments: db.prepare('SELECT * FROM closing_payments ORDER BY id').all(),
    events: db.prepare('SELECT * FROM closing_events ORDER BY id').all(),
    audits: db.prepare('SELECT * FROM audit_events ORDER BY id').all()
  });

  test('payment requires a billed closing with a registered external invoice', async () => {
    const ctx = await setup();
    try {
      ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run(CLIENT_CNPJ, ctx.clientId);
      const visit = await ctx.app.inject({ method: 'POST', url: '/api/entries', headers: ctx.headers, payload: entryPayload({ contractId: ctx.contractId, date: '2026-09-02', start: '08:00', end: '09:00' }) });
      assert.equal(visit.statusCode, 201);
      const created = await ctx.app.inject({ method: 'POST', url: '/api/closings', headers: ctx.headers, payload: { contractId: ctx.contractId, month: '2026-09' } });
      assert.equal(created.statusCode, 201);
      const closingId = created.json().id;
      const anonymous = await ctx.app.inject({ method: 'POST', url: `/api/closings/${closingId}/payment`, payload: paymentPayload() });
      assert.equal(anonymous.statusCode, 401);
      let before = storedState(ctx.db);
      const draft = await pay(ctx, paymentPayload(), closingId);
      assert.equal(draft.statusCode, 409);
      assert.deepEqual(draft.json(), { error: 'invalid_transition', from: 'DRAFT', to: 'PAID' });
      assert.deepEqual(storedState(ctx.db), before);
      assert.equal((await transition(ctx, 'SENT', closingId)).statusCode, 200);
      before = storedState(ctx.db);
      const sent = await pay(ctx, paymentPayload(), closingId);
      assert.equal(sent.statusCode, 409);
      assert.deepEqual(sent.json(), { error: 'invalid_transition', from: 'SENT', to: 'PAID' });
      assert.deepEqual(storedState(ctx.db), before);
      // Billing itself now requires the registered invoice (rule of 25/12/2026): the SENT
      // closing cannot move to BILLED yet, and stays SENT with nothing stored.
      before = storedState(ctx.db);
      const unbillable = await transition(ctx, 'BILLED', closingId);
      assert.equal(unbillable.statusCode, 409);
      assert.equal(unbillable.json().error, 'invoice_required');
      assert.deepEqual(storedState(ctx.db), before);
      assert.equal((await closingDetail(ctx, closingId)).json().state, 'SENT');
      assert.equal((await ctx.app.inject({ method: 'PUT', url: `/api/closings/${closingId}/invoice`, headers: ctx.headers, payload: { number: 'NF-1', totalCents: RATE_CENTS, issuedAt: '2026-09-30' } })).statusCode, 200);
      assert.equal((await transition(ctx, 'BILLED', closingId)).statusCode, 200);
      // The payment endpoint keeps its own invoice guard as defense for legacy BILLED rows
      // that predate the billing rule: simulate one by clearing the invoice in the database,
      // then restore it the same way so the rest of the test runs on the legal closing.
      const invoicedRow = closingRow(ctx.db, closingId);
      ctx.db.prepare('UPDATE monthly_closings SET invoice_number = NULL, invoice_total_cents = NULL, invoice_issued_at = NULL, due_date = NULL WHERE id = ?').run(closingId);
      before = storedState(ctx.db);
      const uninvoiced = await pay(ctx, paymentPayload(), closingId);
      assert.equal(uninvoiced.statusCode, 409);
      assert.equal(uninvoiced.json().error, 'invoice_required');
      assert.deepEqual(storedState(ctx.db), before);
      assert.equal((await closingDetail(ctx, closingId)).json().state, 'BILLED');
      assert.deepEqual(storedPayments(ctx.db, closingId), []);
      assert.deepEqual(closeEvents(ctx.db, closingId).map(event => event.action), ['CREATE', 'TRANSITION', 'INVOICE_REGISTERED', 'TRANSITION']);
      ctx.db.prepare('UPDATE monthly_closings SET invoice_number = ?, invoice_total_cents = ?, invoice_issued_at = ?, due_date = ? WHERE id = ?')
        .run(invoicedRow.invoice_number, invoicedRow.invoice_total_cents, invoicedRow.invoice_issued_at, invoicedRow.due_date, closingId);
      const frozenSnapshot = closingRow(ctx.db, closingId).snapshot_json;
      ctx.db.prepare("UPDATE monthly_closings SET snapshot_json = '{}' WHERE id = ?").run(closingId);
      before = storedState(ctx.db);
      const corrupt = await pay(ctx, paymentPayload(), closingId);
      assert.equal(corrupt.statusCode, 409);
      assert.equal(corrupt.json().error, 'invalid_closing_snapshot');
      assert.deepEqual(storedState(ctx.db), before);
      assert.deepEqual(storedPayments(ctx.db, closingId), []);
      ctx.db.prepare('UPDATE monthly_closings SET snapshot_json = ? WHERE id = ?').run(frozenSnapshot, closingId);
      const paid = await pay(ctx, paymentPayload({ note: 'PIX recebido' }), closingId);
      assert.equal(paid.statusCode, 200);
      const body = paid.json();
      assert.equal(body.id, closingId);
      assert.equal(body.state, 'PAID');
      assert.equal(body.payment.closingId, closingId);
      assert.equal(body.payment.amountCents, RATE_CENTS);
      assert.equal(body.payment.payerCnpj, CLIENT_CNPJ);
      assert.equal(body.payment.invoiceNumber, 'NF-1');
      assert.equal(body.payment.invoiceTotalCents, RATE_CENTS);
      assert.equal(body.payment.frozenTotalCents, RATE_CENTS);
      assert.equal(body.payment.note, 'PIX recebido');
      assert.match(body.payment.pixReference, /^PIX-/);
      assert.ok(body.payment.paidAt);
      assert.equal(body.payment.paidBy, ctx.db.prepare('SELECT id FROM users').get().id);
      const row = closingRow(ctx.db, closingId);
      assert.equal(row.state, 'PAID');
      assert.ok(row.paid_at);
      assert.equal(row.paid_by, body.payment.paidBy);
      assert.equal(row.payer_cnpj, CLIENT_CNPJ);
      assert.equal(row.pix_reference, body.payment.pixReference);
      assert.equal(row.paid_amount_cents, RATE_CENTS);
      assert.equal(row.payment_note, 'PIX recebido');
      assert.deepEqual(closeEvents(ctx.db, closingId).map(event => event.action), ['CREATE', 'TRANSITION', 'INVOICE_REGISTERED', 'TRANSITION', 'PAYMENT']);
      const alreadyPaid = await pay(ctx, paymentPayload(), closingId);
      assert.equal(alreadyPaid.statusCode, 409);
      assert.deepEqual(alreadyPaid.json(), { error: 'invalid_transition', from: 'PAID', to: 'PAID' });
      assert.equal(storedPayments(ctx.db, closingId).length, 1);
      const afterPaid = storedState(ctx.db);
      assert.equal((await pay(ctx, paymentPayload(), closingId)).statusCode, 409);
      assert.deepEqual(storedState(ctx.db), afterPaid);
    } finally { await ctx.app.close(); }
  });

  test('payment must equal the external invoice total, including an invoice above the assessed total', async () => {
    const ctx = await payable({ invoiceTotalCents: 21000 });
    try {
      const before = storedState(ctx.db);
      const partial = await pay(ctx, paymentPayload({ amountCents: RATE_CENTS }));
      assert.equal(partial.statusCode, 409);
      assert.equal(partial.json().error, 'payment_amount_mismatch');
      assert.equal(partial.json().expectedCents, 21000);
      assert.equal(partial.json().providedCents, RATE_CENTS);
      const over = await pay(ctx, paymentPayload({ amountCents: 21001 }));
      assert.equal(over.statusCode, 409);
      assert.equal(over.json().error, 'payment_amount_mismatch');
      const override = await pay(ctx, paymentPayload({ amountCents: RATE_CENTS, override: true }));
      assert.equal(override.statusCode, 400);
      assert.equal(override.json().error, 'invalid_request');
      assert.deepEqual(storedState(ctx.db), before);
      const exact = await pay(ctx, paymentPayload({ amountCents: 21000 }));
      assert.equal(exact.statusCode, 200);
      assert.equal(exact.json().payment.amountCents, 21000);
      assert.equal(exact.json().payment.invoiceTotalCents, 21000);
      assert.equal(exact.json().payment.frozenTotalCents, RATE_CENTS);
      const detail = (await closingDetail(ctx)).json();
      assert.equal(detail.state, 'PAID');
      assert.equal(detail.differenceCents, 1000);
      assert.equal(detail.matchesTotal, false);
    } finally { await ctx.app.close(); }
  });

  test('an invoice below the assessed total never pays the closing short', async () => {
    const ctx = await payable();
    try {
      // A below-total invoice can no longer reach BILLED through the API (the billing
      // transition refuses it first), so this simulates the legacy BILLED row the payment
      // endpoint still defends against by lowering the stored invoice in the database.
      ctx.db.prepare('UPDATE monthly_closings SET invoice_total_cents = ? WHERE id = ?').run(RATE_CENTS - 100, ctx.closingId);
      const before = storedState(ctx.db);
      const refused = await pay(ctx, paymentPayload({ amountCents: RATE_CENTS - 100 }));
      assert.equal(refused.statusCode, 409);
      assert.equal(refused.json().error, 'invoice_below_calculated_total');
      assert.equal(refused.json().differenceCents, -100);
      assert.equal(refused.json().missingCents, 100);
      assert.deepEqual(storedState(ctx.db), before);
      assert.equal((await closingDetail(ctx)).json().state, 'BILLED');
      assert.deepEqual(storedPayments(ctx.db, ctx.closingId), []);
    } finally { await ctx.app.close(); }
  });

  test('payment requires the client CNPJ and a valid matching payer CNPJ', async () => {
    const ctx = await payable({ clientCnpj: null });
    try {
      let before = storedState(ctx.db);
      const missingClient = await pay(ctx);
      assert.equal(missingClient.statusCode, 409);
      assert.equal(missingClient.json().error, 'client_cnpj_required');
      assert.equal(missingClient.json().clientId, ctx.clientId);
      assert.deepEqual(storedState(ctx.db), before);
      ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run('123', ctx.clientId);
      before = storedState(ctx.db);
      const invalidClient = await pay(ctx);
      assert.equal(invalidClient.statusCode, 409);
      assert.equal(invalidClient.json().error, 'client_cnpj_invalid');
      assert.deepEqual(storedState(ctx.db), before);
      ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run(CLIENT_CNPJ, ctx.clientId);
      before = storedState(ctx.db);
      const invalidPayer = await pay(ctx, paymentPayload({ payerCnpj: '11.222.333/0001-71' }));
      assert.equal(invalidPayer.statusCode, 400);
      assert.equal(invalidPayer.json().error, 'invalid_request');
      const mismatch = await pay(ctx, paymentPayload({ payerCnpj: OTHER_VALID_CNPJ }));
      assert.equal(mismatch.statusCode, 409);
      assert.equal(mismatch.json().error, 'payer_cnpj_mismatch');
      assert.equal(mismatch.json().expectedCnpj, CLIENT_CNPJ);
      assert.equal(mismatch.json().providedCnpj, OTHER_VALID_CNPJ);
      assert.deepEqual(storedState(ctx.db), before);
      assert.equal((await closingDetail(ctx)).json().state, 'BILLED');
      assert.deepEqual(storedPayments(ctx.db, ctx.closingId), []);
      const accepted = await pay(ctx, paymentPayload({ payerCnpj: CLIENT_CNPJ }));
      assert.equal(accepted.statusCode, 200);
      assert.equal(accepted.json().payment.payerCnpj, CLIENT_CNPJ);
    } finally { await ctx.app.close(); }
  });

  test('PIX reference is required and unique even for case and whitespace variants', async () => {
    const ctx = await payable();
    try {
      const second = await billableClosing(ctx, { month: '2026-10', date: '2026-10-05' });
      let before = storedState(ctx.db);
      const missing = await pay(ctx, paymentPayload({ pixReference: undefined }));
      assert.equal(missing.statusCode, 400);
      const blank = await pay(ctx, paymentPayload({ pixReference: '   ' }));
      assert.equal(blank.statusCode, 400);
      assert.deepEqual(storedState(ctx.db), before);
      assert.equal((await pay(ctx, paymentPayload({ pixReference: 'PIX-REF-1' }))).statusCode, 200);
      before = storedState(ctx.db);
      const reused = await pay(ctx, paymentPayload({ pixReference: 'PIX-REF-1' }), second.closingId);
      assert.equal(reused.statusCode, 409);
      assert.equal(reused.json().error, 'pix_reference_reused');
      const variant = await pay(ctx, paymentPayload({ pixReference: ' pix-ref-1 ' }), second.closingId);
      assert.equal(variant.statusCode, 409);
      assert.equal(variant.json().error, 'pix_reference_reused');
      assert.deepEqual(storedState(ctx.db), before);
      assert.equal((await closingDetail(ctx, second.closingId)).json().state, 'BILLED');
      assert.deepEqual(storedPayments(ctx.db, second.closingId), []);
      const unique = await pay(ctx, paymentPayload({ pixReference: 'PIX-REF-2' }), second.closingId);
      assert.equal(unique.statusCode, 200);
      assert.equal(unique.json().payment.pixReference, 'PIX-REF-2');
    } finally { await ctx.app.close(); }
  });

  test('the legacy transition route can no longer mark a closing as paid', async () => {
    const ctx = await payable();
    try {
      const before = storedState(ctx.db);
      const legacyPaid = await ctx.app.inject({ method: 'POST', url: `/api/closings/${ctx.closingId}/transition`, headers: ctx.headers, payload: { to: 'PAID', reason: 'Pago no PIX' } });
      assert.equal(legacyPaid.statusCode, 409);
      assert.equal(legacyPaid.json().error, 'payment_validation_required');
      assert.equal(legacyPaid.json().paymentEndpoint, `/api/closings/${ctx.closingId}/payment`);
      assert.equal((await closingDetail(ctx)).json().state, 'BILLED');
      assert.deepEqual(storedPayments(ctx.db, ctx.closingId), []);
      assert.deepEqual(storedState(ctx.db), before);
      assert.equal((await pay(ctx)).statusCode, 200);
    } finally { await ctx.app.close(); }
  });

  test('non-paid transitions keep their legacy contract', async () => {
    const ctx = await setup();
    try {
      const visit = await ctx.app.inject({ method: 'POST', url: '/api/entries', headers: ctx.headers, payload: entryPayload({ contractId: ctx.contractId, date: '2026-09-02', start: '08:00', end: '09:00' }) });
      assert.equal(visit.statusCode, 201);
      const created = await ctx.app.inject({ method: 'POST', url: '/api/closings', headers: ctx.headers, payload: { contractId: ctx.contractId, month: '2026-09' } });
      const closingId = created.json().id;
      const sent = await transition(ctx, 'SENT', closingId);
      assert.equal(sent.statusCode, 200);
      assert.deepEqual(sent.json(), { id: closingId, state: 'SENT' });
      // Legal path since 25/12/2026: the invoice is registered before billing.
      assert.equal((await ctx.app.inject({ method: 'PUT', url: `/api/closings/${closingId}/invoice`, headers: ctx.headers, payload: { number: 'NF-1', totalCents: RATE_CENTS, issuedAt: '2026-09-30' } })).statusCode, 200);
      const billed = await transition(ctx, 'BILLED', closingId);
      assert.equal(billed.statusCode, 200);
      assert.deepEqual(billed.json(), { id: closingId, state: 'BILLED' });
      const invalid = await transition(ctx, 'SENT', closingId);
      assert.equal(invalid.statusCode, 409);
      assert.deepEqual(invalid.json(), { error: 'invalid_transition', from: 'BILLED', to: 'SENT' });
    } finally { await ctx.app.close(); }
  });

  test('reopening a paid closing keeps payment history and requires a fresh confirmation', async () => {
    const ctx = await payable();
    try {
      const snapshotBeforePayment = closingRow(ctx.db, ctx.closingId).snapshot_json;
      const first = await pay(ctx, paymentPayload({ pixReference: 'PIX-CYCLE-1' }));
      assert.equal(first.statusCode, 200);
      const firstPayment = first.json().payment;
      assert.equal(closingRow(ctx.db, ctx.closingId).snapshot_json, snapshotBeforePayment);
      let detail = (await closingDetail(ctx)).json();
      assert.equal(detail.state, 'PAID');
      assert.equal(detail.payments.length, 1);
      assert.equal(detail.payments[0].id, firstPayment.id);
      assert.equal(detail.payments[0].pixReference, 'PIX-CYCLE-1');
      assert.equal(detail.previousPaymentId, firstPayment.id);
      const reopened = await ctx.app.inject({ method: 'POST', url: `/api/closings/${ctx.closingId}/reopen`, headers: ctx.headers, payload: { reason: 'Pagamento estornado' } });
      assert.equal(reopened.statusCode, 200);
      detail = (await closingDetail(ctx)).json();
      assert.equal(detail.state, 'DRAFT');
      assert.equal(detail.paidAt, null);
      assert.equal(detail.differenceCents, null);
      assert.equal(detail.payments.length, 1);
      assert.equal(detail.payments[0].id, firstPayment.id);
      assert.equal(detail.previousPaymentId, firstPayment.id);
      assert.deepEqual(
        { snapshot_json: closingRow(ctx.db, ctx.closingId).snapshot_json, locked_at: closingRow(ctx.db, ctx.closingId).locked_at },
        { snapshot_json: null, locked_at: null }
      );
      assert.deepEqual(closeEvents(ctx.db, ctx.closingId).map(event => event.action), ['CREATE', 'TRANSITION', 'INVOICE_REGISTERED', 'TRANSITION', 'PAYMENT', 'REOPEN']);
      assert.equal((await transition(ctx, 'SENT')).statusCode, 200);
      assert.equal((await transition(ctx, 'BILLED')).statusCode, 200);
      const beforeRejections = storedState(ctx.db);
      const reused = await pay(ctx, paymentPayload({ pixReference: 'PIX-CYCLE-1' }));
      assert.equal(reused.statusCode, 409);
      assert.equal(reused.json().error, 'pix_reference_reused');
      const unconfirmed = await pay(ctx, paymentPayload({ pixReference: 'PIX-CYCLE-2' }));
      assert.equal(unconfirmed.statusCode, 409);
      assert.equal(unconfirmed.json().error, 'repayment_confirmation_required');
      assert.equal(unconfirmed.json().previousPaymentId, firstPayment.id);
      const stale = await pay(ctx, paymentPayload({ pixReference: 'PIX-CYCLE-2', previousPaymentId: randomUUID() }));
      assert.equal(stale.statusCode, 409);
      assert.equal(stale.json().error, 'repayment_confirmation_required');
      assert.deepEqual(storedState(ctx.db), beforeRejections);
      assert.equal((await closingDetail(ctx)).json().state, 'BILLED');
      assert.deepEqual(storedPayments(ctx.db, ctx.closingId).map(payment => payment.id), [firstPayment.id]);
      const second = await pay(ctx, paymentPayload({ pixReference: 'PIX-CYCLE-2', previousPaymentId: firstPayment.id, note: 'Repagamento' }));
      assert.equal(second.statusCode, 200);
      const secondPayment = second.json().payment;
      assert.notEqual(secondPayment.id, firstPayment.id);
      detail = (await closingDetail(ctx)).json();
      assert.equal(detail.state, 'PAID');
      assert.deepEqual(detail.payments.map(payment => payment.id), [firstPayment.id, secondPayment.id]);
      assert.equal(detail.previousPaymentId, secondPayment.id);
      assert.equal((await ctx.app.inject({ method: 'POST', url: `/api/closings/${ctx.closingId}/reopen`, headers: ctx.headers, payload: { reason: 'Segundo estorno' } })).statusCode, 200);
      detail = (await closingDetail(ctx)).json();
      assert.equal(detail.payments.length, 2);
      assert.deepEqual(storedPayments(ctx.db, ctx.closingId).map(payment => payment.pix_reference), ['PIX-CYCLE-1', 'PIX-CYCLE-2']);
    } finally { await ctx.app.close(); }
  });

  const UUID_V8 = /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  // Mirrors the documented deterministic scheme: sha256('rma-legacy-payment:' + salt + closingId).
  const derivedSalts = closingId => [''].concat([1, 2, 3, 4].map(attempt => `${attempt}:`)).map(salt => {
    const hash = createHash('sha256').update(`rma-legacy-payment:${salt}${closingId}`).digest('hex');
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  });


  function seedFullSchema(path) {
    const db = openDatabase(path);
    const timestamp = '2026-01-01T00:00:00.000Z';
    const user = randomUUID(), client = randomUUID(), contract = randomUUID();
    db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(user, 'legacy@example.invalid', 'QA', hashPassword('test-password-only'), timestamp);
    db.prepare('INSERT INTO clients (id, name, cnpj, created_at) VALUES (?, ?, ?, ?)').run(client, 'Legacy Client', CLIENT_CNPJ, timestamp);
    db.prepare("INSERT INTO contracts (id, client_id, billing_mode, included_visits, retainer_fee_cents, created_at) VALUES (?, ?, 'HOURLY_FROM_FIRST_VISIT', 0, 0, ?)").run(contract, client, timestamp);
    db.prepare("INSERT INTO rate_schedules (id, contract_id, effective_from, normal_start, normal_end, extra_end, normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at) VALUES (?, ?, '2026-01-01', '08:00', '18:00', '22:00', 20000, 28600, 33000, 60, 60, ?)").run(randomUUID(), contract, timestamp);
    return { db, user, client, contract };
  }

  const seedClosing = (db, contractId, { id = randomUUID(), month = '2026-07', state = 'PAID', snapshot = '{"totals":{"amountCents":0}}', invoiceNumber = null, invoiceTotalCents = null, invoiceIssuedAt = null, dueDate = null, paidAt = null, paidBy = null, payerCnpj = null, pixReference = null, paidAmountCents = null, paymentNote = null } = {}) => {
    db.prepare(`INSERT INTO monthly_closings (id, contract_id, month, state, snapshot_json, locked_at, created_at, updated_at,
      invoice_number, invoice_total_cents, invoice_issued_at, due_date, paid_at, paid_by, payer_cnpj, pix_reference, paid_amount_cents, payment_note)
      VALUES (?, ?, ?, ?, ?, '2026-02-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z',
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, contractId, month, state, snapshot, invoiceNumber, invoiceTotalCents, invoiceIssuedAt, dueDate, paidAt, paidBy, payerCnpj, pixReference, paidAmountCents, paymentNote);
    return id;
  };

  async function openLegacyApp(path) {
    const db = openDatabase(path);
    const app = buildApp({ db, config: loadConfig({ JWT_SECRET: SECRET, PHOTOS_DIR: join(dirname(path), 'photos') }) });
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'legacy@example.invalid', password: 'test-password-only' } });
    assert.equal(login.statusCode, 200);
    return { db, app, headers: { authorization: `Bearer ${login.json().accessToken}` } };
  }

  test('legacy paid fields surface as PAID evidence and are captured durably on reopen', async () => {
    const ctx = await setup();
    const legacyId = randomUUID();
    try {
      ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run(CLIENT_CNPJ, ctx.clientId);
      seedClosing(ctx.db, ctx.contractId, { id: legacyId, month: '2026-08', state: 'PAID', snapshot: '{"totals":{"amountCents":12345}}', paidAt: LEGACY_PAID_AT, paidBy: 'legacy-user', payerCnpj: CLIENT_CNPJ, pixReference: 'LEGACY-PIX-1', paidAmountCents: 12345, paymentNote: 'Pagamento legado' });
      let detail = (await closingDetail(ctx, legacyId)).json();
      assert.equal(detail.state, 'PAID');
      assert.equal(detail.payments.length, 1);
      const entry = detail.payments[0];
      assert.equal(entry.source, 'LEGACY_PAID');
      assert.match(entry.id, UUID_V8);
      assert.notEqual(entry.id, legacyId);
      assert.equal(entry.amountCents, 12345);
      assert.equal(entry.payerCnpj, CLIENT_CNPJ);
      assert.equal(entry.pixReference, 'LEGACY-PIX-1');
      assert.equal(entry.paidAt, LEGACY_PAID_AT);
      assert.equal(entry.paidBy, 'legacy-user');
      assert.equal(entry.note, 'Pagamento legado');
      assert.equal(entry.createdAt, LEGACY_PAID_AT);
      assert.equal(detail.previousPaymentId, entry.id);
      assert.deepEqual(storedState(ctx.db).payments, []);
      const second = await billableClosing(ctx, { month: '2026-10', date: '2026-10-05' });
      let before = storedState(ctx.db);
      const reused = await pay(ctx, paymentPayload({ pixReference: 'LEGACY-PIX-1' }), second.closingId);
      assert.equal(reused.statusCode, 409);
      assert.equal(reused.json().error, 'pix_reference_reused');
      assert.deepEqual(storedState(ctx.db), before);
      assert.equal((await ctx.app.inject({ method: 'POST', url: `/api/closings/${legacyId}/reopen`, headers: ctx.headers, payload: { reason: 'Ajuste legado' } })).statusCode, 200);
      const [captured] = storedPayments(ctx.db, legacyId);
      assert.deepEqual({ ...captured, sequence: undefined }, {
        id: entry.id, closing_id: legacyId, source: 'LEGACY_PAID', amount_cents: 12345, payer_cnpj: CLIENT_CNPJ,
        pix_reference: 'LEGACY-PIX-1', paid_at: LEGACY_PAID_AT, paid_by: 'legacy-user', note: 'Pagamento legado',
        invoice_number: null, invoice_total_cents: null, frozen_total_cents: null, sequence: undefined, created_at: LEGACY_PAID_AT
      });
      assert.equal(typeof captured.sequence, 'number');
      detail = (await closingDetail(ctx, legacyId)).json();
      assert.equal(detail.payments[0].id, entry.id);
      assert.equal(detail.previousPaymentId, entry.id);
      before = storedState(ctx.db);
      const replayed = await ctx.app.inject({ method: 'POST', url: `/api/closings/${legacyId}/reopen`, headers: ctx.headers, payload: { reason: 'Repetido' } });
      assert.equal(replayed.statusCode, 409);
      assert.deepEqual(storedState(ctx.db), before);
      // The pending preview must report exactly the id the allocator persisted.
      assert.equal(detail.paymentHistoryStatus, 'ok');
      assert.equal(detail.pendingPayment, null);
    } finally { await ctx.app.close(); }
  });

  test('migration imports legacy evidence with explicit provenance and preserves legacy values', () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-migration-'));
    const path = join(dir, 'db.sqlite');
    const full = randomUUID(), partial = randomUUID(), ambiguous = randomUUID(), modern = randomUUID();
    try {
      const seed = seedFullSchema(path);
      seedClosing(seed.db, seed.contract, { id: full, month: '2026-02', state: 'PAID', paidAt: LEGACY_PAID_AT, paidBy: 'legacy-user', payerCnpj: CLIENT_CNPJ, pixReference: 'LEGACY-PIX-1', paidAmountCents: 12345, paymentNote: 'Legado' });
      seedClosing(seed.db, seed.contract, { id: partial, month: '2026-03', state: 'PAID', paidAmountCents: 500 });
      seedClosing(seed.db, seed.contract, { id: ambiguous, month: '2026-04', state: 'BILLED', payerCnpj: CLIENT_CNPJ, pixReference: 'AMBIGUOUS-PIX', paymentNote: 'Dado antigo' });
      seedClosing(seed.db, seed.contract, { id: modern, month: '2026-05', state: 'PAID' });
      seed.db.exec('DROP TABLE closing_payments');
      seed.db.close();

      let db = openDatabase(path);
      try {
        const paymentIdOf = closingId => db.prepare('SELECT id FROM closing_payments WHERE closing_id = ?').get(closingId).id;
        const rows = db.prepare('SELECT * FROM closing_payments ORDER BY closing_id').all();
        assert.equal(rows.length, 4);
        for (const row of rows) assert.notEqual(row.id, row.closing_id);
        assert.deepEqual(db.prepare('SELECT * FROM closing_payments WHERE closing_id = ?').get(full), {
          id: paymentIdOf(full), closing_id: full, source: 'LEGACY_PAID', amount_cents: 12345, payer_cnpj: CLIENT_CNPJ,
          pix_reference: 'LEGACY-PIX-1', paid_at: LEGACY_PAID_AT, paid_by: 'legacy-user', note: 'Legado',
          invoice_number: null, invoice_total_cents: null, frozen_total_cents: null, sequence: 1, created_at: LEGACY_PAID_AT
        });
        const partialRow = db.prepare('SELECT * FROM closing_payments WHERE closing_id = ?').get(partial);
        assert.equal(partialRow.source, 'LEGACY_PAID');
        assert.deepEqual({
          amount_cents: partialRow.amount_cents, payer_cnpj: partialRow.payer_cnpj, pix_reference: partialRow.pix_reference,
          paid_at: partialRow.paid_at, paid_by: partialRow.paid_by, note: partialRow.note, created_at: partialRow.created_at
        }, { amount_cents: 500, payer_cnpj: null, pix_reference: null, paid_at: null, paid_by: null, note: null, created_at: null });
        const ambiguousRow = db.prepare('SELECT * FROM closing_payments WHERE closing_id = ?').get(ambiguous);
        assert.equal(ambiguousRow.source, 'LEGACY_AMBIGUOUS');
        assert.deepEqual({
          payer_cnpj: ambiguousRow.payer_cnpj, pix_reference: ambiguousRow.pix_reference, note: ambiguousRow.note, paid_at: ambiguousRow.paid_at
        }, { payer_cnpj: CLIENT_CNPJ, pix_reference: 'AMBIGUOUS-PIX', note: 'Dado antigo', paid_at: null });
        const modernRow = db.prepare('SELECT * FROM closing_payments WHERE closing_id = ?').get(modern);
        assert.equal(modernRow.source, 'LEGACY_PAID');
        assert.equal(modernRow.amount_cents, null);
        assert.equal(modernRow.payer_cnpj, null);
        assert.equal(modernRow.pix_reference, null);
        assert.equal(modernRow.paid_at, null);
        assert.equal(modernRow.paid_by, null);
        assert.equal(modernRow.note, null);
        // Legacy closing columns are never rewritten by the import.
        assert.deepEqual(db.prepare('SELECT paid_at, paid_by, payer_cnpj, pix_reference, paid_amount_cents, payment_note FROM monthly_closings WHERE id = ?').get(full), {
          paid_at: LEGACY_PAID_AT, paid_by: 'legacy-user', payer_cnpj: CLIENT_CNPJ, pix_reference: 'LEGACY-PIX-1', paid_amount_cents: 12345, payment_note: 'Legado'
        });
      } finally { db.close(); }
      // Reopening the database must not duplicate history nor renumber append order.
      db = openDatabase(path);
      try {
        assert.equal(db.prepare('SELECT count(*) AS total FROM closing_payments').get().total, 4);
        const order = db.prepare('SELECT closing_id, sequence FROM closing_payments ORDER BY sequence').all();
        assert.deepEqual(order.map(row => row.closing_id).sort(), [full, partial, ambiguous, modern].sort());
        assert.equal(new Set(order.map(row => row.sequence)).size, 4);
      } finally { db.close(); }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('an incompatible pre-existing payment table fails safely without mutation', () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-incompatible-'));
    const path = join(dir, 'db.sqlite');
    const seed = seedFullSchema(path);
    const closingId = seedClosing(seed.db, seed.contract, { month: '2026-02', state: 'PAID', paidAt: LEGACY_PAID_AT, payerCnpj: CLIENT_CNPJ, pixReference: 'LEGACY-PIX-1', paidAmountCents: 100, paymentNote: 'Legado' });
    seed.db.exec('DROP TABLE closing_payments');
    seed.db.exec('CREATE TABLE closing_payments (id TEXT PRIMARY KEY, closing_id TEXT NOT NULL, amount_cents INTEGER, payer_cnpj TEXT, pix_reference TEXT, paid_at TEXT, paid_by TEXT, note TEXT, invoice_number TEXT, invoice_total_cents INTEGER, frozen_total_cents INTEGER, created_at TEXT NOT NULL)');
    seed.db.prepare(`INSERT INTO closing_payments (id, closing_id, amount_cents, payer_cnpj, pix_reference, paid_at, paid_by, note, created_at)
      VALUES ('foreign-id', ?, 100, ?, 'LEGACY-PIX-1', ?, 'legacy-user', 'Legado', ?)`).run(closingId, CLIENT_CNPJ, LEGACY_PAID_AT, LEGACY_PAID_AT);
    const schemaBefore = seed.db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name = 'closing_payments' ORDER BY type, name").all();
    const rowsBefore = seed.db.prepare('SELECT * FROM closing_payments ORDER BY rowid').all();
    seed.db.close();
    try {
      // The incompatibility is detected and reported; nothing about the table or rows changes.
      assert.throws(() => openDatabase(path), error => error?.code === 'payment_history_incompatible' && /closing_payments/.test(error.message), 'openDatabase must refuse an incompatible payment table');
      // A second attempt reports the same failure (idempotent refusal, no partial migration).
      assert.throws(() => openDatabase(path), error => error?.code === 'payment_history_incompatible');
      const inspect = new Database(path, { readonly: true });
      try {
        assert.deepEqual(inspect.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name = 'closing_payments' ORDER BY type, name").all(), schemaBefore);
        assert.deepEqual(inspect.prepare('SELECT * FROM closing_payments ORDER BY rowid').all(), rowsBefore);
        assert.ok(!inspect.prepare("SELECT 1 FROM sqlite_master WHERE name = 'closing_payments_interim'").get());
        assert.deepEqual(inspect.prepare('SELECT state, pix_reference, paid_amount_cents, payment_note FROM monthly_closings').all(), [{ state: 'PAID', pix_reference: 'LEGACY-PIX-1', paid_amount_cents: 100, payment_note: 'Legado' }]);
        assert.equal(inspect.pragma('integrity_check', { simple: true }), 'ok');
      } finally { inspect.close(); }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('closings paid before this feature keep their data when only additive columns exist', () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-backcompat-'));
    const path = join(dir, 'db.sqlite');
    try {
      // Released shape: the closing table exists with paid_* columns but no payment history,
      // which is exactly what openDatabase must migrate on first start.
      const seed = seedFullSchema(path);
      const closingId = seedClosing(seed.db, seed.contract, { month: '2026-02', state: 'PAID', paidAt: LEGACY_PAID_AT, paidBy: 'legacy-user', payerCnpj: CLIENT_CNPJ, pixReference: 'RELEASED-PIX', paidAmountCents: 700, paymentNote: 'Liberado' });
      seed.db.exec('DROP TABLE closing_payments');
      seed.db.close();
      const migrated = openDatabase(path);
      try {
        const history = migrated.prepare('SELECT * FROM closing_payments WHERE closing_id = ?').all(closingId);
        assert.equal(history.length, 1);
        assert.equal(history[0].source, 'LEGACY_PAID');
        assert.equal(history[0].amount_cents, 700);
        assert.equal(history[0].pix_reference, 'RELEASED-PIX');
        assert.equal(history[0].paid_at, LEGACY_PAID_AT);
        assert.deepEqual(migrated.prepare('SELECT state, paid_at, paid_by, payer_cnpj, pix_reference, paid_amount_cents, payment_note FROM monthly_closings WHERE id = ?').get(closingId), {
          state: 'PAID', paid_at: LEGACY_PAID_AT, paid_by: 'legacy-user', payer_cnpj: CLIENT_CNPJ,
          pix_reference: 'RELEASED-PIX', paid_amount_cents: 700, payment_note: 'Liberado'
        });
      } finally { migrated.close(); }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('legacy history order is stable across process restarts', () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-restart-'));
    const path = join(dir, 'db.sqlite');
    const seed = seedFullSchema(path);
    const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    ids.forEach((id, index) => seedClosing(seed.db, seed.contract, {
      id, month: `2026-0${index + 1}`, state: 'PAID', paidAt: index % 2 ? null : `2026-0${index + 1}-15T00:00:00.000Z`,
      paidAmountCents: 100 + index, payerCnpj: index % 2 ? null : CLIENT_CNPJ, pixReference: index % 2 ? null : `RESTART-PIX-${index}`, paymentNote: index % 2 ? null : `Nota ${index}`
    }));
    seed.db.close();
    try {
      let expected = null;
      for (let open = 0; open < 3; open++) {
        const db = openDatabase(path);
        try {
          const order = db.prepare('SELECT closing_id FROM closing_payments ORDER BY rowid').all().map(row => row.closing_id);
          assert.deepEqual(order, ids);
          if (expected) assert.deepEqual(order, expected);
          expected = order;
          const total = db.prepare('SELECT count(*) AS total FROM closing_payments').get().total;
          assert.equal(total, ids.length);
        } finally { db.close(); }
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  async function legacyFileFixture() {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-legacy-'));
    const path = join(dir, 'fixture.sqlite');
    const seed = seedFullSchema(path);
    const fullId = seedClosing(seed.db, seed.contract, {
      month: '2026-07', state: 'PAID', snapshot: '{"totals":{"amountCents":20000}}', invoiceNumber: 'NF-7', invoiceTotalCents: 20000,
      invoiceIssuedAt: '2026-07-31', dueDate: '2026-08-30', paidAt: LEGACY_PAID_AT, paidBy: 'legacy-user', payerCnpj: CLIENT_CNPJ,
      pixReference: 'LEGACY-PIX-FULL', paidAmountCents: 20000, paymentNote: 'Pagamento legado completo'
    });
    const partialId = seedClosing(seed.db, seed.contract, { month: '2026-08', state: 'PAID', paidAmountCents: 12345 });
    // One assessed hour backs the retained invoice, so reopening and refreezing July
    // reproduces the same R$ 200,00 total the invoice and legacy payment carry.
    seed.db.prepare("INSERT INTO service_entries (id, client_uuid, contract_id, date, attendance, start_time, end_time, created_at, updated_at) VALUES (?, ?, ?, '2026-07-02', 'BILLED', '08:00', '09:00', '2026-07-02T00:00:00.000Z', '2026-07-02T00:00:00.000Z')").run(randomUUID(), randomUUID(), seed.contract);
    seed.db.close();
    const { db, app, headers } = await openLegacyApp(path);
    return { dir, path, db, app, headers, contractId: seed.contract, clientId: seed.client, fullId, partialId };
  }

  test('legacy paid evidence is durable, nullable-safe and confirmed before repayment', async () => {
    const fixture = await legacyFileFixture();
    try {
      let detail = (await closingDetail(fixture, fixture.fullId)).json();
      assert.equal(detail.state, 'PAID');
      assert.equal(detail.payments.length, 1);
      const legacyFull = detail.payments[0];
      assert.equal(legacyFull.source, 'LEGACY_PAID');
      assert.match(legacyFull.id, UUID_V8);
      assert.notEqual(legacyFull.id, fixture.fullId);
      assert.deepEqual({
        amountCents: legacyFull.amountCents, payerCnpj: legacyFull.payerCnpj, pixReference: legacyFull.pixReference,
        paidAt: legacyFull.paidAt, paidBy: legacyFull.paidBy, note: legacyFull.note
      }, { amountCents: 20000, payerCnpj: CLIENT_CNPJ, pixReference: 'LEGACY-PIX-FULL', paidAt: LEGACY_PAID_AT, paidBy: 'legacy-user', note: 'Pagamento legado completo' });
      assert.equal(detail.previousPaymentId, legacyFull.id);
      detail = (await closingDetail(fixture, fixture.partialId)).json();
      const legacyPartial = detail.payments[0];
      assert.equal(legacyPartial.source, 'LEGACY_PAID');
      assert.match(legacyPartial.id, UUID_V8);
      assert.deepEqual({
        amountCents: legacyPartial.amountCents, payerCnpj: legacyPartial.payerCnpj, pixReference: legacyPartial.pixReference,
        paidAt: legacyPartial.paidAt, paidBy: legacyPartial.paidBy, note: legacyPartial.note
      }, { amountCents: 12345, payerCnpj: null, pixReference: null, paidAt: null, paidBy: null, note: null });
      assert.equal(legacyPartial.createdAt, null);
      assert.equal(detail.previousPaymentId, legacyPartial.id);
      assert.equal((await fixture.app.inject({ method: 'POST', url: `/api/closings/${fixture.fullId}/reopen`, headers: fixture.headers, payload: { reason: 'Revisar pagamento legado' } })).statusCode, 200);
      detail = (await closingDetail(fixture, fixture.fullId)).json();
      assert.equal(detail.invoiceNumber, 'NF-7');
      assert.equal(detail.invoiceTotalCents, 20000);
      assert.equal(detail.invoiceIssuedAt, '2026-07-31');
      assert.equal(detail.dueDate, '2026-08-30');
      assert.equal(detail.payments.length, 1);
      assert.equal(detail.payments[0].id, legacyFull.id);
      assert.equal((await transition(fixture, 'SENT', fixture.fullId)).statusCode, 200);
      assert.equal((await transition(fixture, 'BILLED', fixture.fullId)).statusCode, 200);
      let before = storedState(fixture.db);
      const reused = await pay(fixture, paymentPayload({ amountCents: 20000, pixReference: 'LEGACY-PIX-FULL' }), fixture.fullId);
      assert.equal(reused.statusCode, 409);
      assert.equal(reused.json().error, 'pix_reference_reused');
      assert.deepEqual(storedState(fixture.db), before);
      const unconfirmed = await pay(fixture, paymentPayload({ amountCents: 20000, pixReference: 'PIX-AFTER-LEGACY' }), fixture.fullId);
      assert.equal(unconfirmed.statusCode, 409);
      assert.equal(unconfirmed.json().error, 'repayment_confirmation_required');
      assert.equal(unconfirmed.json().previousPaymentId, legacyFull.id);
      const stale = await pay(fixture, paymentPayload({ amountCents: 20000, pixReference: 'PIX-AFTER-LEGACY', previousPaymentId: randomUUID() }), fixture.fullId);
      assert.equal(stale.statusCode, 409);
      assert.deepEqual(storedState(fixture.db), before);
      const confirmed = await pay(fixture, paymentPayload({ amountCents: 20000, pixReference: 'PIX-AFTER-LEGACY', previousPaymentId: legacyFull.id, note: 'Repagamento' }), fixture.fullId);
      assert.equal(confirmed.statusCode, 200);
      detail = (await closingDetail(fixture, fixture.fullId)).json();
      assert.deepEqual(detail.payments.map(payment => [payment.source, payment.pixReference]), [
        ['LEGACY_PAID', 'LEGACY-PIX-FULL'], ['MANUAL', 'PIX-AFTER-LEGACY']
      ]);
      assert.equal(detail.payments[0].id, legacyFull.id);
      assert.equal(detail.payments[0].amountCents, 20000);
      assert.equal(detail.payments[0].paidAt, LEGACY_PAID_AT);
      assert.equal(detail.payments[0].paidBy, 'legacy-user');
      assert.equal(detail.payments[0].payerCnpj, CLIENT_CNPJ);
      assert.equal(detail.payments[0].note, 'Pagamento legado completo');
      assert.equal(closingRow(fixture.db, fixture.fullId).pix_reference, 'PIX-AFTER-LEGACY');
      assert.equal(storedPayments(fixture.db, fixture.fullId).length, 2);
    } finally {
      await fixture.app.close();
      fixture.db.close();
      rmSync(fixture.dir, { recursive: true, force: true });
    }
  });

  test('a paid legacy closing with no payment fields still requires explicit prior confirmation', async () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-null-'));
    const path = join(dir, 'fixture.sqlite');
    const seed = seedFullSchema(path);
    const closingId = seedClosing(seed.db, seed.contract, { month: '2026-06', state: 'PAID' });
    seed.db.close();
    const { db, app, headers } = await openLegacyApp(path);
    try {
      let detail = (await closingDetail({ app, headers }, closingId)).json();
      assert.equal(detail.payments.length, 1);
      const legacy = detail.payments[0];
      assert.equal(legacy.source, 'LEGACY_PAID');
      assert.match(legacy.id, UUID_V8);
      assert.notEqual(legacy.id, closingId);
      assert.deepEqual({
        amountCents: legacy.amountCents, payerCnpj: legacy.payerCnpj, pixReference: legacy.pixReference,
        paidAt: legacy.paidAt, paidBy: legacy.paidBy, note: legacy.note
      }, { amountCents: null, payerCnpj: null, pixReference: null, paidAt: null, paidBy: null, note: null });
      assert.equal(detail.previousPaymentId, legacy.id);
      assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${closingId}/reopen`, headers, payload: { reason: 'Revisar pagamento sem dados' } })).statusCode, 200);
      detail = (await closingDetail({ app, headers }, closingId)).json();
      assert.equal(detail.state, 'DRAFT');
      assert.equal(detail.payments.length, 1);
      assert.equal(detail.payments[0].id, legacy.id);
      assert.equal(detail.payments[0].source, 'LEGACY_PAID');
      assert.equal(detail.previousPaymentId, legacy.id);
      assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${closingId}/transition`, headers, payload: { to: 'SENT' } })).statusCode, 200);
      // Legal path since 25/12/2026: the invoice is registered before billing.
      assert.equal((await app.inject({ method: 'PUT', url: `/api/closings/${closingId}/invoice`, headers, payload: { number: 'NF-0', totalCents: 0, issuedAt: '2026-07-01' } })).statusCode, 200);
      assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${closingId}/transition`, headers, payload: { to: 'BILLED' } })).statusCode, 200);
      const payload = { amountCents: 0, payerCnpj: FORMATTED_CLIENT_CNPJ, pixReference: `PIX-${randomUUID()}` };
      const unconfirmed = await app.inject({ method: 'POST', url: `/api/closings/${closingId}/payment`, headers, payload });
      assert.equal(unconfirmed.statusCode, 409);
      assert.equal(unconfirmed.json().error, 'repayment_confirmation_required');
      assert.equal(unconfirmed.json().previousPaymentId, legacy.id);
      const confirmed = await app.inject({ method: 'POST', url: `/api/closings/${closingId}/payment`, headers, payload: { ...payload, previousPaymentId: legacy.id } });
      assert.equal(confirmed.statusCode, 200, JSON.stringify(confirmed.json()));
      detail = (await closingDetail({ app, headers }, closingId)).json();
      assert.deepEqual(detail.payments.map(payment => payment.source), ['LEGACY_PAID', 'MANUAL']);
      assert.equal(detail.payments[0].amountCents, null);
      assert.equal(detail.payments[0].payerCnpj, null);
      assert.equal(detail.payments[0].pixReference, null);
      assert.equal(detail.payments[0].paidAt, null);
      assert.equal(detail.payments[1].amountCents, 0);
      assert.equal(detail.previousPaymentId, detail.payments[1].id);
    } finally {
      await app.close();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('paid_* data on a non-paid legacy closing is preserved as ambiguous evidence', async () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-ambiguous-'));
    const path = join(dir, 'fixture.sqlite');
    const seed = seedFullSchema(path);
    const closingId = seedClosing(seed.db, seed.contract, {
      month: '2026-05', state: 'BILLED', invoiceNumber: 'NF-5', invoiceTotalCents: 0, invoiceIssuedAt: '2026-06-01', dueDate: '2026-07-01',
      paidAt: '2026-04-01T00:00:00.000Z', paidBy: 'legacy-user', payerCnpj: CLIENT_CNPJ, pixReference: 'AMBIGUOUS-PIX-1', paidAmountCents: 0, paymentNote: 'Dado sem comprovante'
    });
    const otherId = seedClosing(seed.db, seed.contract, { month: '2026-09', state: 'BILLED', invoiceNumber: 'NF-9', invoiceTotalCents: 0, invoiceIssuedAt: '2026-10-01', dueDate: '2026-11-01' });
    seed.db.close();
    const { db, app, headers } = await openLegacyApp(path);
    try {
      let detail = (await closingDetail({ app, headers }, closingId)).json();
      assert.equal(detail.state, 'BILLED');
      assert.equal(detail.payments.length, 1);
      const legacy = detail.payments[0];
      assert.equal(legacy.source, 'LEGACY_AMBIGUOUS');
      assert.equal(legacy.payerCnpj, CLIENT_CNPJ);
      assert.equal(legacy.pixReference, 'AMBIGUOUS-PIX-1');
      assert.equal(legacy.paidAt, '2026-04-01T00:00:00.000Z');
      assert.equal(legacy.note, 'Dado sem comprovante');
      assert.equal(detail.previousPaymentId, legacy.id);
      const reused = await app.inject({ method: 'POST', url: `/api/closings/${otherId}/payment`, headers, payload: { amountCents: 0, payerCnpj: FORMATTED_CLIENT_CNPJ, pixReference: 'AMBIGUOUS-PIX-1' } });
      assert.equal(reused.statusCode, 409);
      assert.equal(reused.json().error, 'pix_reference_reused');
      const payload = { amountCents: 0, payerCnpj: FORMATTED_CLIENT_CNPJ, pixReference: `PIX-${randomUUID()}` };
      const unconfirmed = await app.inject({ method: 'POST', url: `/api/closings/${closingId}/payment`, headers, payload });
      assert.equal(unconfirmed.statusCode, 409);
      assert.equal(unconfirmed.json().error, 'repayment_confirmation_required');
      assert.equal(unconfirmed.json().previousPaymentId, legacy.id);
      const confirmed = await app.inject({ method: 'POST', url: `/api/closings/${closingId}/payment`, headers, payload: { ...payload, previousPaymentId: legacy.id } });
      assert.equal(confirmed.statusCode, 200, JSON.stringify(confirmed.json()));
      detail = (await closingDetail({ app, headers }, closingId)).json();
      assert.deepEqual(detail.payments.map(payment => [payment.source, payment.pixReference]), [
        ['LEGACY_AMBIGUOUS', 'AMBIGUOUS-PIX-1'], ['MANUAL', payload.pixReference]
      ]);
      assert.equal(detail.payments[0].payerCnpj, CLIENT_CNPJ);
      assert.equal(detail.payments[0].note, 'Dado sem comprovante');
    } finally {
      await app.close();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('derived legacy history ids never collide with existing payment ids', () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-ids-'));
    const path = join(dir, 'fixture.sqlite');
    const seed = seedFullSchema(path);
    const legacyId = randomUUID(), otherId = randomUUID();
    const nonUuidId = 'legacy-closing-non-uuid';
    seedClosing(seed.db, seed.contract, { id: legacyId, month: '2026-02', state: 'PAID', paidAt: LEGACY_PAID_AT, payerCnpj: CLIENT_CNPJ, pixReference: 'LEGACY-ID-PIX', paidAmountCents: 100, paymentNote: 'Legado' });
    seedClosing(seed.db, seed.contract, { id: otherId, month: '2026-03', state: 'SENT' });
    seedClosing(seed.db, seed.contract, { id: nonUuidId, month: '2026-04', state: 'PAID', paidAmountCents: 200 });
    // An unrelated recorded payment already owns the exact id the importer would derive.
    const candidateId = legacyPaymentId(legacyId);
    seed.db.prepare(`INSERT INTO closing_payments (id, closing_id, source, amount_cents, payer_cnpj, pix_reference, paid_at, paid_by, note, invoice_number, invoice_total_cents, frozen_total_cents, sequence, created_at)
      VALUES (?, ?, 'MANUAL', 100, ?, 'COLLIDING-MANUAL', ?, 'operator', null, null, null, null, 1, ?)`).run(candidateId, otherId, CLIENT_CNPJ, LEGACY_PAID_AT, LEGACY_PAID_AT);
    seed.db.close();
    try {
      const db = openDatabase(path);
      const before = db.prepare('SELECT id, closing_id, source, pix_reference, amount_cents FROM closing_payments ORDER BY sequence').all();
      const manual = db.prepare('SELECT * FROM closing_payments WHERE id = ?').get(candidateId);
      assert.equal(manual.closing_id, otherId);
      assert.equal(manual.source, 'MANUAL');
      assert.equal(manual.pix_reference, 'COLLIDING-MANUAL');
      const legacy = db.prepare('SELECT * FROM closing_payments WHERE closing_id = ?').get(legacyId);
      assert.equal(legacy.source, 'LEGACY_PAID');
      assert.notEqual(legacy.id, candidateId);
      assert.notEqual(legacy.id, legacyId);
      assert.equal(legacy.pix_reference, 'LEGACY-ID-PIX');
      assert.equal(legacy.amount_cents, 100);
      const nonUuid = db.prepare('SELECT * FROM closing_payments WHERE closing_id = ?').get(nonUuidId);
      assert.equal(nonUuid.source, 'LEGACY_PAID');
      assert.notEqual(nonUuid.id, nonUuidId);
      assert.equal(nonUuid.amount_cents, 200);
      assert.equal(db.prepare('SELECT count(*) AS total FROM closing_payments').get().total, 3);
      assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
      assert.deepEqual(db.prepare('SELECT closing_id, payment_id FROM closing_payment_ids ORDER BY closing_id').all().length, 2);
      // Restart: identities and append order must be identical (no re-key, no reorder).
      db.close();
      const reopened = openDatabase(path);
      try {
        assert.deepEqual(reopened.prepare('SELECT id, closing_id, source, pix_reference, amount_cents FROM closing_payments ORDER BY sequence').all(), before);
        assert.equal(reopened.prepare('SELECT count(*) AS total FROM closing_payments').get().total, 3);
        assert.equal(reopened.prepare('SELECT count(*) AS total FROM closing_payment_ids').get().total, 2);
      } finally { reopened.close(); }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('previous payment follows append order, not externally supplied legacy timestamps', async () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-order-'));
    const path = join(dir, 'fixture.sqlite');
    const seed = seedFullSchema(path);
    const closingId = seedClosing(seed.db, seed.contract, {
      month: '2026-02', state: 'PAID', invoiceNumber: 'NF-FUTURE', invoiceTotalCents: 0, invoiceIssuedAt: '2026-02-01', dueDate: '2026-03-01',
      paidAt: '2099-01-01T00:00:00.000Z', paidBy: 'legacy-user', payerCnpj: CLIENT_CNPJ, pixReference: 'FUTURE-PIX', paidAmountCents: 0, paymentNote: 'Data externa'
    });
    seed.db.close();
    const { db, app, headers } = await openLegacyApp(path);
    try {
      let detail = (await closingDetail({ app, headers }, closingId)).json();
      const legacy = detail.payments[0];
      assert.equal(legacy.source, 'LEGACY_PAID');
      assert.equal(legacy.paidAt, '2099-01-01T00:00:00.000Z');
      assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${closingId}/reopen`, headers, payload: { reason: 'Repagar' } })).statusCode, 200);
      for (const to of ['SENT', 'BILLED']) assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${closingId}/transition`, headers, payload: { to } })).statusCode, 200);
      const payload = { amountCents: 0, payerCnpj: FORMATTED_CLIENT_CNPJ, pixReference: `PIX-${randomUUID()}`, previousPaymentId: legacy.id };
      const paid = await app.inject({ method: 'POST', url: `/api/closings/${closingId}/payment`, headers, payload });
      assert.equal(paid.statusCode, 200, JSON.stringify(paid.json()));
      const manualId = paid.json().payment.id;
      detail = (await closingDetail({ app, headers }, closingId)).json();
      assert.deepEqual(detail.payments.map(payment => payment.source), ['LEGACY_PAID', 'MANUAL']);
      assert.equal(detail.payments.at(-1).id, manualId);
      assert.equal(detail.previousPaymentId, manualId);
      assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${closingId}/reopen`, headers, payload: { reason: 'Nova conferência' } })).statusCode, 200);
      detail = (await closingDetail({ app, headers }, closingId)).json();
      assert.equal(detail.previousPaymentId, manualId);
    } finally {
      await app.close();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('payment migration tolerates legacy schemas without monthly_closings', () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-partial-'));
    const path = join(dir, 'db.sqlite');
    try {
      const legacy = new Database(path);
      legacy.exec(`CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE contracts (id TEXT PRIMARY KEY, client_id TEXT NOT NULL, billing_mode TEXT NOT NULL, included_visits INTEGER NOT NULL DEFAULT 0, retainer_fee_cents INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
        CREATE TABLE rate_schedules (id TEXT PRIMARY KEY, contract_id TEXT NOT NULL, effective_from TEXT NOT NULL, effective_to TEXT, normal_start TEXT NOT NULL, normal_end TEXT NOT NULL, extra_end TEXT NOT NULL, normal_rate_cents INTEGER NOT NULL, extra_rate_cents INTEGER NOT NULL, special_rate_cents INTEGER NOT NULL, lunch_minutes INTEGER NOT NULL DEFAULT 60, dinner_minutes INTEGER NOT NULL DEFAULT 60, created_at TEXT NOT NULL);
        CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
        INSERT INTO clients VALUES ('c', 'Legacy', '2020');
        INSERT INTO contracts VALUES ('k', 'c', 'HOURLY_FROM_FIRST_VISIT', 0, 0, 1, '2020');
        INSERT INTO rate_schedules VALUES ('r', 'k', '2026-01-01', NULL, '08:00', '18:00', '22:00', 20000, 28600, 33000, 60, 60, '2020');
        INSERT INTO users VALUES ('u', 'u@example.invalid', 'User', 'hash', '2020');
        PRAGMA user_version = 1;`);
      legacy.close();
      let db = openDatabase(path);
      try {
        assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'closing_payments'").all(), []);
        assert.equal(db.prepare('SELECT count(*) AS total FROM clients').get().total, 1);
        assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
      } finally { db.close(); }
      db = openDatabase(path);
      try { assert.equal(db.pragma('integrity_check', { simple: true }), 'ok'); } finally { db.close(); }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('a paid closing cannot change its registered invoice until reopened', async () => {
    const ctx = await payable({ invoiceTotalCents: RATE_CENTS });
    try {
      const billedUpdate = await ctx.app.inject({ method: 'PUT', url: `/api/closings/${ctx.closingId}/invoice`, headers: ctx.headers, payload: { number: 'NF-BILLED', totalCents: RATE_CENTS, issuedAt: '2026-10-01' } });
      assert.equal(billedUpdate.statusCode, 200);
      assert.equal(billedUpdate.json().invoiceNumber, 'NF-BILLED');
      assert.equal(billedUpdate.json().dueDate, '2026-10-31');
      assert.equal((await pay(ctx, paymentPayload({ amountCents: RATE_CENTS }))).statusCode, 200);
      const paidRow = closingRow(ctx.db, ctx.closingId);
      const before = storedState(ctx.db);
      const rejected = await ctx.app.inject({ method: 'PUT', url: `/api/closings/${ctx.closingId}/invoice`, headers: ctx.headers, payload: { number: 'NF-PAID', totalCents: 999, issuedAt: '2026-11-01' } });
      assert.equal(rejected.statusCode, 409);
      assert.equal(rejected.json().error, 'paid_closing_immutable');
      assert.deepEqual(storedState(ctx.db), before);
      assert.deepEqual(closingRow(ctx.db, ctx.closingId), paidRow);
      assert.equal((await ctx.app.inject({ method: 'POST', url: `/api/closings/${ctx.closingId}/reopen`, headers: ctx.headers, payload: { reason: 'Corrigir fatura paga' } })).statusCode, 200);
      let detail = (await closingDetail(ctx)).json();
      assert.equal(detail.invoiceNumber, 'NF-BILLED');
      assert.equal(detail.invoiceTotalCents, RATE_CENTS);
      assert.equal(detail.invoiceIssuedAt, '2026-10-01');
      assert.equal(detail.dueDate, '2026-10-31');
      assert.equal((await transition(ctx, 'SENT')).statusCode, 200);
      assert.equal((await transition(ctx, 'BILLED')).statusCode, 200);
      const afterReopen = await ctx.app.inject({ method: 'PUT', url: `/api/closings/${ctx.closingId}/invoice`, headers: ctx.headers, payload: { number: 'NF-CORRIGIDA', totalCents: RATE_CENTS, issuedAt: '2026-10-02' } });
      assert.equal(afterReopen.statusCode, 200);
      assert.equal(afterReopen.json().invoiceNumber, 'NF-CORRIGIDA');
    } finally { await ctx.app.close(); }
  });

  test('concurrent startup migrations serialize instead of failing with SQLITE_BUSY', { timeout: 120000 }, async () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-startup-'));
    try {
      for (const fresh of [true, false]) {
        const path = join(dir, fresh ? 'fresh.sqlite' : 'existing.sqlite');
        if (!fresh) openDatabase(path).close();
        for (let round = 0; round < 3; round++) {
          const workers = Array.from({ length: 6 }, () => new Worker(new URL(import.meta.url), { workerData: { path, openOnly: true } }));
          try {
            const results = await Promise.all(workers.map(worker => next(worker)));
            for (const result of results) assert.deepEqual(result, { opened: true });
          } finally {
            await Promise.all(workers.map(worker => worker.terminate()));
          }
          const db = openDatabase(path);
          try {
            assert.equal(db.pragma('user_version', { simple: true }), 1);
            assert.equal(db.prepare('SELECT count(*) AS total FROM holidays').get().total, 16);
            assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
          } finally { db.close(); }
        }
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('a legacy closing without any timestamp keeps history without inventing paidAt', async () => {
    const ctx = await setup();
    const legacyId = randomUUID();
    try {
      ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run(CLIENT_CNPJ, ctx.clientId);
      // created_at is NOT NULL in the schema, but no paid_* column exists: the import must not
      // invent a paid timestamp from the row creation time.
      ctx.db.prepare(`INSERT INTO monthly_closings (id, contract_id, month, state, snapshot_json, created_at, updated_at)
        VALUES (?, ?, '2026-06', 'PAID', '{"totals":{"amountCents":999}}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`).run(legacyId, ctx.contractId);
      let detail = (await closingDetail(ctx, legacyId)).json();
      assert.equal(detail.state, 'PAID');
      assert.equal(detail.payments.length, 1);
      const legacy = detail.payments[0];
      assert.equal(legacy.source, 'LEGACY_PAID');
      assert.equal(legacy.paidAt, null);
      assert.equal(legacy.createdAt, null);
      assert.equal(legacy.amountCents, null);
      assert.equal(legacy.pixReference, null);
      assert.equal(detail.previousPaymentId, legacy.id);
      assert.equal((await ctx.app.inject({ method: 'POST', url: `/api/closings/${legacyId}/reopen`, headers: ctx.headers, payload: { reason: 'Sem data' } })).statusCode, 200);
      detail = (await closingDetail(ctx, legacyId)).json();
      assert.equal(detail.payments.length, 1);
      assert.equal(detail.payments[0].id, legacy.id);
      assert.equal(detail.payments[0].createdAt, null);
      const stored = storedPayments(ctx.db, legacyId);
      assert.equal(stored.length, 1);
      assert.equal(stored[0].paid_at, null);
      assert.equal(stored[0].created_at, null);
    } finally { await ctx.app.close(); }
  });

  test('runtime legacy capture uses the persisted allocator and never diverges from history', async () => {
    const ctx = await setup();
    const legacyId = randomUUID(), conflictingId = randomUUID();
    try {
      ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run(CLIENT_CNPJ, ctx.clientId);
      seedClosing(ctx.db, ctx.contractId, { id: legacyId, month: '2026-07', state: 'PAID', snapshot: '{"totals":{"amountCents":900}}', paidAt: LEGACY_PAID_AT, paidBy: 'legacy-user', payerCnpj: CLIENT_CNPJ, pixReference: 'RUNTIME-LEGACY', paidAmountCents: 900, paymentNote: 'Legado' });
      // The occupying closing bills on the legal path, so its invoice matches the assessed
      // total of its visit (RATE_CENTS); the fabricated payment row below uses the same total.
      const occupiedClosing = await billableClosing(ctx, { month: '2026-10', date: '2026-10-05', invoiceTotalCents: RATE_CENTS });
      // Runtime collisions: the derived candidate is owned by another payment and the next
      // candidate is reserved by that same closing, which holds no payment for it.
      ctx.db.prepare('DELETE FROM closing_payments WHERE closing_id = ?').run(legacyId);
      ctx.db.prepare('DELETE FROM closing_payment_ids WHERE closing_id = ?').run(legacyId);
      const [candidateId, firstCandidate, secondCandidate] = derivedSalts(legacyId);
      ctx.db.prepare(`INSERT INTO closing_payments (id, closing_id, source, amount_cents, payer_cnpj, pix_reference, paid_at, paid_by, note, invoice_number, invoice_total_cents, frozen_total_cents, sequence, created_at)
        VALUES (?, ?, 'MANUAL', 20000, ?, 'OCCUPYING-PIX', ?, 'operator', null, 'NF-10', 20000, 20000, 1, ?)`).run(candidateId, occupiedClosing.closingId, CLIENT_CNPJ, LEGACY_PAID_AT, LEGACY_PAID_AT);
      ctx.db.prepare('INSERT INTO closing_payment_ids (closing_id, payment_id, created_at) VALUES (?, ?, ?)').run(occupiedClosing.closingId, firstCandidate, LEGACY_PAID_AT);
      const snapshot = storedState(ctx.db);
      let detail = (await closingDetail(ctx, legacyId)).json();
      assert.equal(detail.paymentHistoryStatus, 'pending_capture');
      assert.equal(detail.pendingPaymentId, secondCandidate);
      assert.deepEqual(storedState(ctx.db), snapshot);
      assert.equal((await ctx.app.inject({ method: 'POST', url: `/api/closings/${legacyId}/reopen`, headers: ctx.headers, payload: { reason: 'Reprocessar legado' } })).statusCode, 200);
      const captured = storedPayments(ctx.db, legacyId);
      assert.deepEqual(captured.map(row => row.id), [secondCandidate]);
      assert.equal(captured[0].pix_reference, 'RUNTIME-LEGACY');
      assert.equal(captured[0].amount_cents, 900);
      assert.deepEqual(ctx.db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').all(legacyId), [{ payment_id: secondCandidate }]);
      assert.deepEqual(storedPayments(ctx.db, occupiedClosing.closingId).map(row => [row.id, row.pix_reference]), [[candidateId, 'OCCUPYING-PIX']]);
      assert.deepEqual(ctx.db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').all(occupiedClosing.closingId), [{ payment_id: firstCandidate }]);
      detail = (await closingDetail(ctx, legacyId)).json();
      assert.equal(detail.payments.length, 1);
      assert.equal(detail.payments[0].id, secondCandidate);
      assert.equal(detail.previousPaymentId, secondCandidate);
      assert.equal(detail.paymentHistoryStatus, 'ok');
      // A divergent reservation (payment owned by another closing) fails closed everywhere.
      seedClosing(ctx.db, ctx.contractId, { id: conflictingId, month: '2026-05', state: 'PAID', snapshot: '{"totals":{"amountCents":100}}', paidAt: LEGACY_PAID_AT, payerCnpj: CLIENT_CNPJ, pixReference: 'RUNTIME-LEGACY-2', paidAmountCents: 100, paymentNote: 'Segundo' });
      ctx.db.prepare('DELETE FROM closing_payment_ids WHERE closing_id = ?').run(conflictingId);
      ctx.db.prepare('INSERT INTO closing_payment_ids (closing_id, payment_id, created_at) VALUES (?, ?, ?)').run(conflictingId, candidateId, LEGACY_PAID_AT);
      const conflictBefore = storedState(ctx.db);
      const conflictPreview = (await closingDetail(ctx, conflictingId)).json();
      assert.equal(conflictPreview.paymentHistoryStatus, 'reservation_conflict');
      assert.equal(conflictPreview.pendingPayment, null);
      assert.equal(conflictPreview.previousPaymentId, null);
      assert.equal((await ctx.app.inject({ method: 'POST', url: `/api/closings/${conflictingId}/reopen`, headers: ctx.headers, payload: { reason: 'Conflito' } })).statusCode, 409);
      assert.deepEqual(storedState(ctx.db), conflictBefore);
      // A second reopen cycle keeps the persisted id.
      assert.equal((await transition(ctx, 'SENT', legacyId)).statusCode, 200);
      // Legal path since 25/12/2026: the invoice is registered before billing again.
      assert.equal((await ctx.app.inject({ method: 'PUT', url: `/api/closings/${legacyId}/invoice`, headers: ctx.headers, payload: { number: 'NF-LEG', totalCents: 900, issuedAt: '2026-07-31' } })).statusCode, 200);
      assert.equal((await transition(ctx, 'BILLED', legacyId)).statusCode, 200);
      assert.equal((await ctx.app.inject({ method: 'POST', url: `/api/closings/${legacyId}/reopen`, headers: ctx.headers, payload: { reason: 'Segundo ciclo' } })).statusCode, 200);
      assert.deepEqual(ctx.db.prepare('SELECT id FROM closing_payments WHERE closing_id = ?').all(legacyId).map(row => row.id), [secondCandidate]);
    } finally { await ctx.app.close(); }
  });

  test('an orphan registry reservation is reused instead of leaking a second identity', () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-orphan-'));
    const path = join(dir, 'db.sqlite');
    const seed = seedFullSchema(path);
    const closingId = seedClosing(seed.db, seed.contract, { month: '2026-02', state: 'PAID', paidAt: LEGACY_PAID_AT, payerCnpj: CLIENT_CNPJ, pixReference: 'ORPHAN-PIX', paidAmountCents: 300, paymentNote: 'Órfão' });
    seed.db.exec('DROP TABLE closing_payments');
    seed.db.close();
    // First open imports and persists a reservation, then the payment row disappears while
    // the reservation remains (crash/rollback artefact in the additive registry).
    let db = openDatabase(path);
    const reserved = db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').get(closingId).payment_id;
    db.exec('PRAGMA foreign_keys = OFF');
    db.prepare('DELETE FROM closing_payments WHERE closing_id = ?').run(closingId);
    db.close();
    try {
      db = openDatabase(path);
      try {
        const rows = db.prepare('SELECT * FROM closing_payments WHERE closing_id = ?').all(closingId);
        assert.equal(rows.length, 1);
        assert.equal(rows[0].id, reserved);
        assert.equal(rows[0].pix_reference, 'ORPHAN-PIX');
        assert.equal(rows[0].amount_cents, 300);
        assert.deepEqual(db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').all(closingId), [{ payment_id: reserved }]);
      } finally { db.close(); }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('an inconsistent registry fails closed without changing payments or identities', () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-registry-'));
    const path = join(dir, 'db.sqlite');
    const seed = seedFullSchema(path);
    const closingId = seedClosing(seed.db, seed.contract, { month: '2026-02', state: 'PAID', paidAt: LEGACY_PAID_AT, payerCnpj: CLIENT_CNPJ, pixReference: 'REGISTRY-PIX', paidAmountCents: 300, paymentNote: 'Conflito' });
    const otherClosing = seedClosing(seed.db, seed.contract, { month: '2026-03', state: 'SENT' });
    seed.db.exec('DROP TABLE closing_payments');
    seed.db.close();
    let db = openDatabase(path);
    const reserved = db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').get(closingId).payment_id;
    // Move the reserved payment onto another closing so the registry points at an id owned by
    // a different payment: an inconsistent reservation that must fail closed.
    db.prepare('UPDATE closing_payments SET closing_id = ?, pix_reference = ? WHERE id = ?').run(otherClosing, 'OTHER-PIX', reserved);
    const rowsBefore = db.prepare('SELECT * FROM closing_payments ORDER BY sequence').all();
    const registryBefore = db.prepare('SELECT * FROM closing_payment_ids ORDER BY closing_id').all();
    db.close();
    try {
      assert.throws(() => openDatabase(path), error => error?.code === 'payment_history_inconsistent' && /closing_payment_ids/.test(error.message), 'the registry conflict must fail closed');
      const inspect = new Database(path, { readonly: true });
      try {
        assert.deepEqual(inspect.prepare('SELECT * FROM closing_payments ORDER BY sequence').all(), rowsBefore);
        assert.deepEqual(inspect.prepare('SELECT * FROM closing_payment_ids ORDER BY closing_id').all(), registryBefore);
        assert.equal(inspect.pragma('integrity_check', { simple: true }), 'ok');
      } finally { inspect.close(); }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('compatible payment history requires identity, constraints, foreign keys and indexes', () => {
    const cases = [
      { name: 'missing primary key', ddl: `CREATE TABLE closing_payments (id TEXT, closing_id TEXT NOT NULL, source TEXT NOT NULL CHECK (source IN ('MANUAL','LEGACY_PAID','LEGACY_AMBIGUOUS')), amount_cents INTEGER, payer_cnpj TEXT, pix_reference TEXT, paid_at TEXT, paid_by TEXT, note TEXT, invoice_number TEXT, invoice_total_cents INTEGER, frozen_total_cents INTEGER, sequence INTEGER NOT NULL, created_at TEXT)` },
      { name: 'nullable sequence', ddl: `CREATE TABLE closing_payments (id TEXT PRIMARY KEY, closing_id TEXT NOT NULL, source TEXT NOT NULL CHECK (source IN ('MANUAL','LEGACY_PAID','LEGACY_AMBIGUOUS')), amount_cents INTEGER, payer_cnpj TEXT, pix_reference TEXT, paid_at TEXT, paid_by TEXT, note TEXT, invoice_number TEXT, invoice_total_cents INTEGER, frozen_total_cents INTEGER, sequence INTEGER, created_at TEXT)` },
      { name: 'missing closing foreign key', ddl: `CREATE TABLE closing_payments (id TEXT PRIMARY KEY, closing_id TEXT NOT NULL, source TEXT NOT NULL CHECK (source IN ('MANUAL','LEGACY_PAID','LEGACY_AMBIGUOUS')), amount_cents INTEGER, payer_cnpj TEXT, pix_reference TEXT, paid_at TEXT, paid_by TEXT, note TEXT, invoice_number TEXT, invoice_total_cents INTEGER, frozen_total_cents INTEGER, sequence INTEGER NOT NULL, created_at TEXT)` },
      { name: 'unconstrained source', ddl: `CREATE TABLE closing_payments (id TEXT PRIMARY KEY, closing_id TEXT NOT NULL REFERENCES monthly_closings(id) ON DELETE CASCADE, source TEXT NOT NULL, amount_cents INTEGER, payer_cnpj TEXT, pix_reference TEXT, paid_at TEXT, paid_by TEXT, note TEXT, invoice_number TEXT, invoice_total_cents INTEGER, frozen_total_cents INTEGER, sequence INTEGER NOT NULL, created_at TEXT)` }
    ];
    for (const sample of cases) {
      const dir = mkdtempSync(join('/tmp', 'rma-payment-shape-'));
      const path = join(dir, 'db.sqlite');
      const seed = seedFullSchema(path);
      seedClosing(seed.db, seed.contract, { month: '2026-02', state: 'PAID', paidAt: LEGACY_PAID_AT, payerCnpj: CLIENT_CNPJ, pixReference: 'SHAPE-PIX', paidAmountCents: 100, paymentNote: 'Forma' });
      seed.db.exec('DROP TABLE closing_payments');
      seed.db.exec(sample.ddl);
      seed.db.prepare(`INSERT INTO closing_payments (id, closing_id, source, amount_cents, payer_cnpj, pix_reference, paid_at, paid_by, note, sequence, created_at)
        SELECT 'shape-1', id, 'MANUAL', 100, ?, 'SHAPE-PIX', ?, 'operator', null, 7, ? FROM monthly_closings`).run(CLIENT_CNPJ, LEGACY_PAID_AT, LEGACY_PAID_AT);
      const schemaBefore = seed.db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE tbl_name = 'closing_payments' ORDER BY type, name").all();
      const rowsBefore = seed.db.prepare('SELECT * FROM closing_payments ORDER BY rowid').all();
      seed.db.close();
      try {
        assert.throws(() => openDatabase(path), error => error?.code === 'payment_history_incompatible', `${sample.name} must be refused`);
        const inspect = new Database(path, { readonly: true });
        try {
          assert.deepEqual(inspect.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE tbl_name = 'closing_payments' ORDER BY type, name").all(), schemaBefore, `${sample.name}: schema unchanged`);
          assert.deepEqual(inspect.prepare('SELECT * FROM closing_payments ORDER BY rowid').all(), rowsBefore, `${sample.name}: rows unchanged`);
        } finally { inspect.close(); }
      } finally { rmSync(dir, { recursive: true, force: true }); }
    }
  });

  test('partial monthly_closings without created_at or paid dates still migrates and imports', async () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-partial-closing-'));
    const path = join(dir, 'db.sqlite');
    try {
      const legacy = new Database(path);
      legacy.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE contracts (id TEXT PRIMARY KEY, client_id TEXT NOT NULL, billing_mode TEXT NOT NULL, included_visits INTEGER NOT NULL DEFAULT 0, retainer_fee_cents INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
        CREATE TABLE rate_schedules (id TEXT PRIMARY KEY, contract_id TEXT NOT NULL, effective_from TEXT NOT NULL, effective_to TEXT, normal_start TEXT NOT NULL, normal_end TEXT NOT NULL, extra_end TEXT NOT NULL, normal_rate_cents INTEGER NOT NULL, extra_rate_cents INTEGER NOT NULL, special_rate_cents INTEGER NOT NULL, lunch_minutes INTEGER NOT NULL DEFAULT 60, dinner_minutes INTEGER NOT NULL DEFAULT 60, created_at TEXT NOT NULL);
        CREATE TABLE monthly_closings (id TEXT PRIMARY KEY, contract_id TEXT NOT NULL, month TEXT NOT NULL, state TEXT NOT NULL, snapshot_json TEXT, locked_at TEXT);
        INSERT INTO users VALUES ('u', 'partial@example.invalid', 'User', 'hash', '2020');
        INSERT INTO clients VALUES ('c', 'Partial', '2020');
        INSERT INTO contracts VALUES ('k', 'c', 'HOURLY_FROM_FIRST_VISIT', 0, 0, 1, '2020');
        INSERT INTO rate_schedules VALUES ('r', 'k', '2026-01-01', NULL, '08:00', '18:00', '22:00', 20000, 28600, 33000, 60, 60, '2020');
        INSERT INTO monthly_closings VALUES ('11111111-1111-4111-8111-111111111111', 'k', '2026-02', 'PAID', '{"totals":{"amountCents":400}}', '2026-02-28');
        PRAGMA user_version = 1;`);
      legacy.close();
      let db = openDatabase(path);
      try {
        // Missing optional closing columns are added additively, and no payment date is invented.
        assert.ok(db.pragma('table_info(monthly_closings)').some(column => column.name === 'created_at'));
        const history = db.prepare('SELECT * FROM closing_payments ORDER BY sequence').all();
        assert.equal(history.length, 1);
        assert.equal(history[0].source, 'LEGACY_PAID');
        assert.equal(history[0].paid_at, null);
        assert.equal(history[0].created_at, null);
        assert.equal(history[0].amount_cents, null);
        assert.equal(history[0].pix_reference, null);
        assert.equal(history[0].payer_cnpj, null);
      } finally { db.close(); }
      db = openDatabase(path);
      try {
        assert.equal(db.prepare('SELECT count(*) AS total FROM closing_payments').get().total, 1);
        assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
      } finally { db.close(); }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('preview id matches the allocator under payment and registry collisions', async () => {
    const ctx = await setup();
    const legacyId = randomUUID(), otherId = randomUUID();
    try {
      ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run(CLIENT_CNPJ, ctx.clientId);
      seedClosing(ctx.db, ctx.contractId, { id: legacyId, month: '2026-02', state: 'PAID', paidAt: LEGACY_PAID_AT, payerCnpj: CLIENT_CNPJ, pixReference: 'PREVIEW-PIX', paidAmountCents: 400, paymentNote: 'Prévia' });
      seedClosing(ctx.db, ctx.contractId, { id: otherId, month: '2026-03', state: 'SENT' });
      // Runtime state: evidence not yet captured, the derived candidate owned by a payment of
      // another closing, and the next candidate reserved by that same closing with no payment.
      ctx.db.prepare('DELETE FROM closing_payments WHERE closing_id = ?').run(legacyId);
      ctx.db.prepare('DELETE FROM closing_payment_ids WHERE closing_id = ?').run(legacyId);
      const [candidateId, firstCandidate, secondCandidate] = derivedSalts(legacyId);
      ctx.db.prepare(`INSERT INTO closing_payments (id, closing_id, source, amount_cents, payer_cnpj, pix_reference, paid_at, paid_by, note, invoice_number, invoice_total_cents, frozen_total_cents, sequence, created_at)
        VALUES (?, ?, 'MANUAL', 400, ?, 'OWNER-PIX', ?, 'operator', null, null, null, null, 5, ?)`).run(candidateId, otherId, CLIENT_CNPJ, LEGACY_PAID_AT, LEGACY_PAID_AT);
      ctx.db.prepare('INSERT INTO closing_payment_ids (closing_id, payment_id, created_at) VALUES (?, ?, ?)').run(otherId, firstCandidate, LEGACY_PAID_AT);
      const snapshot = storedState(ctx.db);
      let detail = (await closingDetail(ctx, legacyId)).json();
      assert.equal(detail.paymentHistoryStatus, 'pending_capture');
      assert.equal(detail.pendingPaymentId, secondCandidate);
      assert.equal(detail.pendingPayment.id, secondCandidate);
      assert.equal(detail.pendingPayment.pixReference, 'PREVIEW-PIX');
      assert.equal(detail.previousPaymentId, secondCandidate);
      assert.deepEqual(detail.payments.map(payment => payment.id), [secondCandidate]);
      // Reading writes nothing.
      assert.deepEqual(storedState(ctx.db), snapshot);
      // The persisted capture uses exactly the previewed id, and foreign identities survive.
      assert.equal((await ctx.app.inject({ method: 'POST', url: `/api/closings/${legacyId}/reopen`, headers: ctx.headers, payload: { reason: 'Capturar prévia' } })).statusCode, 200);
      assert.deepEqual(storedPayments(ctx.db, legacyId).map(row => row.id), [secondCandidate]);
      assert.deepEqual(ctx.db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').all(legacyId), [{ payment_id: secondCandidate }]);
      assert.deepEqual(storedPayments(ctx.db, otherId).map(row => [row.id, row.pix_reference]), [[candidateId, 'OWNER-PIX']]);
      assert.deepEqual(ctx.db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').all(otherId), [{ payment_id: firstCandidate }]);
      detail = (await closingDetail(ctx, legacyId)).json();
      assert.equal(detail.paymentHistoryStatus, 'ok');
      assert.deepEqual(detail.payments.map(payment => payment.id), [secondCandidate]);
      assert.equal(detail.previousPaymentId, secondCandidate);
    } finally { await ctx.app.close(); }
  });

  test('a reservation conflict fails closed and a direct BILLED payment is not accepted', async () => {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-conflict-'));
    const path = join(dir, 'fixture.sqlite');
    const seed = seedFullSchema(path);
    const legacyId = randomUUID(), otherId = randomUUID();
    seedClosing(seed.db, seed.contract, {
      id: legacyId, month: '2026-01', state: 'BILLED', invoiceNumber: 'NF-CONFLICT', invoiceTotalCents: 0,
      invoiceIssuedAt: '2026-02-01', dueDate: '2026-03-03', paidAt: LEGACY_PAID_AT,
      payerCnpj: CLIENT_CNPJ, pixReference: 'CONFLICT-PIX', paidAmountCents: 0, paymentNote: 'Evidência antiga'
    });
    seedClosing(seed.db, seed.contract, { id: otherId, month: '2026-02', state: 'SENT' });
    seed.db.close();
    // The application starts from a consistent database; the conflict appears afterwards, as a
    // runtime condition, and must not be rescuable by supplying any confirmation id.
    const { app, headers } = await openLegacyApp(path);
    const db = openDatabase(path);
    const reserved = db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').get(legacyId).payment_id;
    db.prepare('DELETE FROM closing_payments WHERE closing_id = ?').run(legacyId);
    db.prepare(`INSERT INTO closing_payments (id, closing_id, source, amount_cents, payer_cnpj, pix_reference, paid_at, paid_by, note, invoice_number, invoice_total_cents, frozen_total_cents, sequence, created_at)
      VALUES (?, ?, 'MANUAL', 0, ?, 'FOREIGN-PIX', ?, 'operator', null, null, null, null, 11, ?)`).run(reserved, otherId, CLIENT_CNPJ, LEGACY_PAID_AT, LEGACY_PAID_AT);
    const snapshot = storedState(db);
    const payload = { amountCents: 0, payerCnpj: FORMATTED_CLIENT_CNPJ, pixReference: `PIX-${randomUUID()}` };
    try {
      let detail = (await closingDetail({ app, headers }, legacyId)).json();
      assert.equal(detail.paymentHistoryStatus, 'reservation_conflict');
      assert.equal(detail.pendingPayment, null);
      assert.equal(detail.pendingPaymentId, null);
      assert.equal(detail.previousPaymentId, null);
      assert.deepEqual(detail.payments, []);
      const rejected = await app.inject({ method: 'POST', url: `/api/closings/${legacyId}/payment`, headers, payload });
      assert.equal(rejected.statusCode, 409);
      assert.equal(rejected.json().error, 'legacy_history_conflict');
      assert.deepEqual(storedState(db), snapshot);
      const confirmed = await app.inject({ method: 'POST', url: `/api/closings/${legacyId}/payment`, headers, payload: { ...payload, previousPaymentId: reserved } });
      assert.equal(confirmed.statusCode, 409);
      assert.equal(confirmed.json().error, 'legacy_history_conflict');
      assert.deepEqual(storedState(db), snapshot);
      assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${legacyId}/transition`, headers, payload: { to: 'PAID' } })).json().error, 'payment_validation_required');
      assert.deepEqual(storedState(db), snapshot);
      const reopen = await app.inject({ method: 'POST', url: `/api/closings/${legacyId}/reopen`, headers, payload: { reason: 'Conflito' } });
      assert.equal(reopen.statusCode, 409);
      assert.equal(reopen.json().error, 'legacy_history_conflict');
      assert.deepEqual(storedState(db), snapshot);
      detail = (await closingDetail({ app, headers }, legacyId)).json();
      assert.equal(detail.state, 'BILLED');
      assert.deepEqual(storedPayments(db, legacyId), []);
      assert.deepEqual(storedPayments(db, otherId).map(row => [row.id, row.pix_reference]), [[reserved, 'FOREIGN-PIX']]);
    } finally {
      db.close();
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('allocation checks registry reservations of other closings without payments', async () => {
    const ctx = await setup();
    const legacyId = randomUUID(), reservingId = randomUUID();
    try {
      ctx.db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run(CLIENT_CNPJ, ctx.clientId);
      seedClosing(ctx.db, ctx.contractId, { id: legacyId, month: '2026-02', state: 'PAID', paidAt: LEGACY_PAID_AT, payerCnpj: CLIENT_CNPJ, pixReference: 'RESERVE-PIX', paidAmountCents: 500, paymentNote: 'Reserva' });
      seedClosing(ctx.db, ctx.contractId, { id: reservingId, month: '2026-03', state: 'SENT' });
      ctx.db.prepare('DELETE FROM closing_payments WHERE closing_id = ?').run(legacyId);
      ctx.db.prepare('DELETE FROM closing_payment_ids WHERE closing_id = ?').run(legacyId);
      // Another closing reserves the exact derived candidate and holds no payment row at all.
      const [candidateId, firstCandidate] = derivedSalts(legacyId);
      ctx.db.prepare('INSERT INTO closing_payment_ids (closing_id, payment_id, created_at) VALUES (?, ?, ?)').run(reservingId, candidateId, LEGACY_PAID_AT);
      const snapshot = storedState(ctx.db);
      let detail = (await closingDetail(ctx, legacyId)).json();
      assert.equal(detail.paymentHistoryStatus, 'pending_capture');
      assert.equal(detail.pendingPaymentId, firstCandidate);
      assert.deepEqual(storedState(ctx.db), snapshot);
      assert.equal((await ctx.app.inject({ method: 'POST', url: `/api/closings/${legacyId}/reopen`, headers: ctx.headers, payload: { reason: 'Capturar' } })).statusCode, 200);
      const captured = storedPayments(ctx.db, legacyId);
      assert.deepEqual(captured.map(row => row.id), [firstCandidate]);
      assert.equal(captured[0].pix_reference, 'RESERVE-PIX');
      // The foreign closing keeps its reservation untouched.
      assert.deepEqual(ctx.db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').all(reservingId), [{ payment_id: candidateId }]);
      detail = (await closingDetail(ctx, legacyId)).json();
      assert.equal(detail.payments[0].id, firstCandidate);
      assert.equal(detail.previousPaymentId, firstCandidate);
    } finally { await ctx.app.close(); }
  });

  test('preexisting payment and registry constraints are validated before any change', () => {
    const cases = [
      { name: 'sequence unique index missing', mutate: db => db.exec('DROP INDEX closing_payments_sequence_unique') },
      { name: 'sequence not unique', mutate: db => { db.exec('DROP INDEX closing_payments_sequence_unique'); db.exec('CREATE INDEX closing_payments_sequence_unique ON closing_payments(sequence)'); } },
      { name: 'registry without closing foreign key', mutate: db => { db.exec('DROP TABLE closing_payment_ids'); db.exec('CREATE TABLE closing_payment_ids (closing_id TEXT PRIMARY KEY, payment_id TEXT NOT NULL UNIQUE, created_at TEXT)'); } },
      { name: 'registry without unique payment reservation', mutate: db => { db.exec('DROP TABLE closing_payment_ids'); db.exec('CREATE TABLE closing_payment_ids (closing_id TEXT PRIMARY KEY, payment_id TEXT NOT NULL, created_at TEXT)'); } },
      { name: 'payment closing foreign key without cascade', mutate: db => {
        db.exec('PRAGMA foreign_keys = OFF');
        db.exec(`CREATE TABLE closing_payments_next (
          id TEXT PRIMARY KEY, closing_id TEXT NOT NULL REFERENCES monthly_closings(id), source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL','LEGACY_PAID','LEGACY_AMBIGUOUS')),
          amount_cents INTEGER, payer_cnpj TEXT, pix_reference TEXT, paid_at TEXT, paid_by TEXT, note TEXT, invoice_number TEXT,
          invoice_total_cents INTEGER, frozen_total_cents INTEGER, sequence INTEGER NOT NULL, created_at TEXT)`);
        db.exec('INSERT INTO closing_payments_next SELECT id, closing_id, source, amount_cents, payer_cnpj, pix_reference, paid_at, paid_by, note, invoice_number, invoice_total_cents, frozen_total_cents, sequence, created_at FROM closing_payments');
        db.exec('DROP TABLE closing_payments');
        db.exec('ALTER TABLE closing_payments_next RENAME TO closing_payments');
        db.exec(`CREATE UNIQUE INDEX closing_payments_manual_pix_reference ON closing_payments(pix_reference COLLATE NOCASE) WHERE source = 'MANUAL';
          CREATE UNIQUE INDEX closing_payments_legacy_closing ON closing_payments(closing_id) WHERE source <> 'MANUAL';
          CREATE UNIQUE INDEX closing_payments_sequence_unique ON closing_payments(sequence)`);
        db.exec('PRAGMA foreign_keys = ON');
      } }
    ];
    for (const sample of cases) {
      const dir = mkdtempSync(join('/tmp', 'rma-payment-constraints-'));
      const path = join(dir, 'db.sqlite');
      const seed = seedFullSchema(path);
      seedClosing(seed.db, seed.contract, { month: '2026-02', state: 'PAID', paidAt: LEGACY_PAID_AT, payerCnpj: CLIENT_CNPJ, pixReference: 'CONSTRAINT-PIX', paidAmountCents: 100, paymentNote: 'Forma' });
      seed.db.close();
      const prepare = openDatabase(path);
      sample.mutate(prepare);
      prepare.close();
      const inspectBefore = new Database(path, { readonly: true });
      const schemaBefore = inspectBefore.prepare("SELECT type, name, sql FROM sqlite_master WHERE tbl_name IN ('closing_payments','closing_payment_ids') ORDER BY type, name").all();
      const rowsBefore = inspectBefore.prepare('SELECT * FROM closing_payments ORDER BY sequence').all();
      const registryBefore = inspectBefore.prepare('SELECT * FROM closing_payment_ids ORDER BY closing_id').all();
      inspectBefore.close();
      try {
        assert.throws(() => openDatabase(path), error => ['payment_history_incompatible', 'payment_history_inconsistent'].includes(error?.code), `${sample.name} must be refused`);
        const inspect = new Database(path, { readonly: true });
        try {
          assert.deepEqual(inspect.prepare("SELECT type, name, sql FROM sqlite_master WHERE tbl_name IN ('closing_payments','closing_payment_ids') ORDER BY type, name").all(), schemaBefore, `${sample.name}: schema unchanged`);
          assert.deepEqual(inspect.prepare('SELECT * FROM closing_payments ORDER BY sequence').all(), rowsBefore, `${sample.name}: rows unchanged`);
          assert.deepEqual(inspect.prepare('SELECT * FROM closing_payment_ids ORDER BY closing_id').all(), registryBefore, `${sample.name}: registry unchanged`);
        } finally { inspect.close(); }
      } finally { rmSync(dir, { recursive: true, force: true }); }
    }
  });

  test('PIX references are compared with the same canonical trimming for tabs and newlines', async () => {
    const ctx = await payable();
    const second = await billableClosing(ctx, { month: '2026-10', date: '2026-10-05' });
    try {
      assert.equal((await pay(ctx, paymentPayload({ pixReference: ' PIX-CANONICAL \t' }))).statusCode, 200);
      const before = storedState(ctx.db);
      for (const reference of ['PIX-CANONICAL', 'PIX-CANONICAL\n', '\tPIX-CANONICAL ', '\n PIX-CANONICAL \t']) {
        const response = await pay(ctx, paymentPayload({ pixReference: reference }), second.closingId);
        assert.equal(response.statusCode, 409, JSON.stringify(reference));
        assert.equal(response.json().error, 'pix_reference_reused');
        assert.deepEqual(storedState(ctx.db), before);
      }
      // Legacy rows stored with surrounding tabs/newlines stay untouched but block reuse.
      ctx.db.prepare(`INSERT INTO closing_payments (id, closing_id, source, amount_cents, payer_cnpj, pix_reference, paid_at, paid_by, note, invoice_number, invoice_total_cents, frozen_total_cents, sequence, created_at)
        VALUES (?, ?, 'LEGACY_PAID', 1, ?, ?, ?, null, null, null, null, null, 900, ?)`)
        .run(randomUUID(), second.closingId, CLIENT_CNPJ, '\tLEGACY-TAB-PIX\n', LEGACY_PAID_AT, LEGACY_PAID_AT);
      const legacyBefore = ctx.db.prepare('SELECT pix_reference FROM closing_payments WHERE sequence = 900').get();
      const blocked = await pay(ctx, paymentPayload({ pixReference: 'LEGACY-TAB-PIX' }), second.closingId);
      assert.equal(blocked.statusCode, 409);
      assert.equal(blocked.json().error, 'pix_reference_reused');
      assert.deepEqual(ctx.db.prepare('SELECT pix_reference FROM closing_payments WHERE sequence = 900').get(), legacyBefore);
      const stored = ctx.db.prepare('SELECT pix_reference FROM closing_payments WHERE sequence = 900').get().pix_reference;
      assert.equal(stored, '\tLEGACY-TAB-PIX\n');
      // A genuinely new reference still pays, proving the blocker is canonical equality only.
      const third = await billableClosing(ctx, { month: '2026-11', date: '2026-11-05' });
      assert.equal((await pay(ctx, paymentPayload({ pixReference: 'PIX-UNIQUE-AFTER-LEGACY' }), third.closingId)).statusCode, 200);
    } finally { await ctx.app.close(); }
  });

  async function raceFixture() {
    const dir = mkdtempSync(join('/tmp', 'rma-payment-race-'));
    const path = join(dir, 'fixture.sqlite');
    const db = openDatabase(path), timestamp = new Date().toISOString();
    const user = randomUUID(), client = randomUUID(), contract = randomUUID();
    db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(user, 'payment-race@example.invalid', 'QA', hashPassword('test-password-only'), timestamp);
    db.prepare('INSERT INTO clients (id, name, cnpj, created_at) VALUES (?, ?, ?, ?)').run(client, 'Fixture', CLIENT_CNPJ, timestamp);
    db.prepare("INSERT INTO contracts (id, client_id, billing_mode, included_visits, retainer_fee_cents, created_at) VALUES (?, ?, 'HOURLY_FROM_FIRST_VISIT', 0, 0, ?)").run(contract, client, timestamp);
    db.prepare("INSERT INTO rate_schedules (id, contract_id, effective_from, normal_start, normal_end, extra_end, normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at) VALUES (?, ?, '2026-01-01', '08:00', '18:00', '22:00', 20000, 28600, 33000, 60, 60, ?)").run(randomUUID(), contract, timestamp);
    const app = buildApp({ db, config: loadConfig({ JWT_SECRET: SECRET, PHOTOS_DIR: join(dir, 'photos') }) });
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'payment-race@example.invalid', password: 'test-password-only' } });
    assert.equal(login.statusCode, 200);
    const ctx = { app, db, headers: { authorization: `Bearer ${login.json().accessToken}` }, contractId: contract, clientId: client };
    const first = await billableClosing(ctx, { month: '2026-09', date: '2026-09-02' });
    const second = await billableClosing(ctx, { month: '2026-10', date: '2026-10-05' });
    return { dir, path, ctx, first: first.closingId, second: second.closingId };
  }

  test('concurrent payments cannot reuse the same PIX reference', { timeout: 120000 }, async () => {
    const fixture = await raceFixture();
    const barrier = new SharedArrayBuffer(4);
    let paused, competing;
    try {
      paused = new Worker(new URL(import.meta.url), { workerData: { path: fixture.path, pause: true, barrier } });
      competing = new Worker(new URL(import.meta.url), { workerData: { path: fixture.path, pause: false, barrier } });
      // Attach both listeners immediately: a worker that posts its readiness while the
      // test is awaiting the other worker would otherwise lose the message.
      const ready = Promise.all([next(paused), next(competing)]);
      await ready;
      let pending = next(paused);
      paused.postMessage({ method: 'POST', url: `/api/closings/${fixture.first}/payment`, headers: fixture.ctx.headers, payload: { amountCents: RATE_CENTS, payerCnpj: FORMATTED_CLIENT_CNPJ, pixReference: 'PIX-RACE-1' } });
      assert.deepEqual(await pending, { paused: true });
      pending = next(competing);
      competing.postMessage({ method: 'POST', url: `/api/closings/${fixture.second}/payment`, headers: fixture.ctx.headers, payload: { amountCents: RATE_CENTS, payerCnpj: FORMATTED_CLIENT_CNPJ, pixReference: 'PIX-RACE-1' } });
      const winner = await pending;
      assert.equal(winner.status, 200, JSON.stringify(winner));
      pending = next(paused);
      Atomics.store(new Int32Array(barrier), 0, 1);
      Atomics.notify(new Int32Array(barrier), 0);
      const loser = await pending;
      assert.equal(loser.status, 409);
      assert.equal(loser.body.error, 'pix_reference_reused');
      assert.deepEqual(fixture.ctx.db.prepare('SELECT closing_id, pix_reference FROM closing_payments').all(), [{ closing_id: fixture.second, pix_reference: 'PIX-RACE-1' }]);
      assert.equal(fixture.ctx.db.prepare('SELECT state FROM monthly_closings WHERE id = ?').get(fixture.first).state, 'BILLED');
      assert.equal(fixture.ctx.db.prepare('SELECT state FROM monthly_closings WHERE id = ?').get(fixture.second).state, 'PAID');
      assert.equal(fixture.ctx.db.prepare("SELECT count(*) AS total FROM closing_events WHERE action = 'PAYMENT'").get().total, 1);
      assert.equal(fixture.ctx.db.prepare("SELECT count(*) AS total FROM closing_events WHERE closing_id = ? AND action = 'PAYMENT'").get(fixture.second).total, 1);
      assert.equal(fixture.ctx.db.prepare("SELECT count(*) AS total FROM closing_events WHERE closing_id = ? AND action = 'PAYMENT'").get(fixture.first).total, 0);
    } finally {
      Atomics.store(new Int32Array(barrier), 0, 1);
      Atomics.notify(new Int32Array(barrier), 0);
      await Promise.all([paused.terminate(), competing.terminate()]);
      await fixture.ctx.app.close();
      fixture.ctx.db.close();
      rmSync(fixture.dir, { recursive: true, force: true });
    }
  });

  test('payment waits for a held SQLite write lock and then commits once', { timeout: 120000 }, async () => {
    const fixture = await raceFixture();
    const worker = new Worker(new URL(import.meta.url), { workerData: { path: fixture.path, signalStart: true } });
    let locked = false;
    try {
      await next(worker);
      fixture.ctx.db.exec('BEGIN IMMEDIATE'); locked = true;
      const request = { method: 'POST', url: `/api/closings/${fixture.first}/payment`, headers: fixture.ctx.headers, payload: { amountCents: RATE_CENTS, payerCnpj: FORMATTED_CLIENT_CNPJ, pixReference: 'PIX-LOCK-1' } };
      let pending = next(worker);
      worker.postMessage(request);
      assert.deepEqual(await pending, { started: true });
      pending = next(worker);
      const early = await Promise.race([pending.then(() => 'finished'), new Promise(resolve => setTimeout(() => resolve('waiting'), 200))]);
      assert.equal(early, 'waiting');
      const before = storedState(fixture.ctx.db);
      fixture.ctx.db.exec('COMMIT'); locked = false;
      const response = await pending;
      assert.equal(response.status, 200);
      assert.equal(response.body.payment.pixReference, 'PIX-LOCK-1');
      assert.equal(fixture.ctx.db.prepare('SELECT state FROM monthly_closings WHERE id = ?').get(fixture.first).state, 'PAID');
      assert.equal(fixture.ctx.db.prepare('SELECT count(*) AS total FROM closing_payments WHERE closing_id = ?').get(fixture.first).total, 1);
      assert.equal(before.payments.length, 0);
    } finally {
      if (locked) fixture.ctx.db.exec('ROLLBACK');
      await worker.terminate();
      await fixture.ctx.app.close();
      fixture.ctx.db.close();
      rmSync(fixture.dir, { recursive: true, force: true });
    }
  });

  test('a busy payment write lock is retryable and leaves stored state unchanged', { timeout: 120000 }, async () => {
    const fixture = await raceFixture();
    const worker = new Worker(new URL(import.meta.url), { workerData: { path: fixture.path, busyTimeout: 100 } });
    let locked = false;
    try {
      await next(worker);
      const before = storedState(fixture.ctx.db);
      fixture.ctx.db.exec('BEGIN IMMEDIATE'); locked = true;
      const request = { method: 'POST', url: `/api/closings/${fixture.first}/payment`, headers: fixture.ctx.headers, payload: { amountCents: RATE_CENTS, payerCnpj: FORMATTED_CLIENT_CNPJ, pixReference: 'PIX-BUSY-1' } };
      let pending = next(worker);
      worker.postMessage(request);
      assert.deepEqual(await pending, { status: 503, body: { error: 'closing_busy', message: 'Fechamento ocupado. Tente novamente.' } });
      assert.deepEqual(storedState(fixture.ctx.db), before);
      fixture.ctx.db.exec('COMMIT'); locked = false;
      pending = next(worker);
      worker.postMessage(request);
      const succeeded = await pending;
      assert.equal(succeeded.status, 200);
      assert.equal(succeeded.body.payment.pixReference, 'PIX-BUSY-1');
      const afterSuccess = storedState(fixture.ctx.db);
      pending = next(worker);
      worker.postMessage(request);
      assert.equal((await pending).status, 409);
      assert.deepEqual(storedState(fixture.ctx.db), afterSuccess);
    } finally {
      if (locked) fixture.ctx.db.exec('ROLLBACK');
      await worker.terminate();
      await fixture.ctx.app.close();
      fixture.ctx.db.close();
      rmSync(fixture.dir, { recursive: true, force: true });
    }
  });

  test('a failure after the first payment write rolls back every change', { timeout: 120000 }, async () => {
    const fixture = await raceFixture();
    const worker = new Worker(new URL(import.meta.url), { workerData: { path: fixture.path, failOn: "UPDATE monthly_closings SET state = 'PAID'" } });
    try {
      await next(worker);
      const before = storedState(fixture.ctx.db);
      const pending = next(worker);
      worker.postMessage({ method: 'POST', url: `/api/closings/${fixture.first}/payment`, headers: fixture.ctx.headers, payload: { amountCents: RATE_CENTS, payerCnpj: FORMATTED_CLIENT_CNPJ, pixReference: 'PIX-FAIL-1' } });
      const response = await pending;
      assert.equal(response.status, 500);
      assert.equal(response.body.error, 'internal_error');
      assert.deepEqual(storedState(fixture.ctx.db), before);
      assert.equal(closingRow(fixture.ctx.db, fixture.first).state, 'BILLED');
      assert.deepEqual(storedPayments(fixture.ctx.db, fixture.first), []);
      assert.equal(fixture.ctx.db.prepare("SELECT count(*) AS total FROM closing_events WHERE closing_id = ? AND action = 'PAYMENT'").get(fixture.first).total, 0);
    } finally {
      await worker.terminate();
      await fixture.ctx.app.close();
      fixture.ctx.db.close();
      rmSync(fixture.dir, { recursive: true, force: true });
    }
  });

  // OBS-05: a payment may record the day the money was received, not only the day it was typed.
  test('a payment records the received date it is given and keeps a timestamp when omitted', async () => {
    const today = await payable();
    try {
      const response = await pay(today, paymentPayload());
      assert.equal(response.statusCode, 200, JSON.stringify(response.json()));
      assert.match(closingRow(today.db, today.closingId).paid_at, /^\d{4}-\d{2}-\d{2}T/, 'without a date the record keeps a full timestamp');
    } finally { await today.app.close(); }
    const dated = await payable();
    try {
      const response = await pay(dated, paymentPayload({ paidAt: '2026-12-01' }));
      assert.equal(response.statusCode, 200, JSON.stringify(response.json()));
      const row = closingRow(dated.db, dated.closingId);
      assert.match(row.paid_at, /^2026-12-01T/, 'the received day is the one recorded');
      assert.equal(response.json().payment.paidAt, row.paid_at, 'the payment carries the same reading');
      const detail = await closingDetail(dated);
      assert.equal(detail.json().paidAt.slice(0, 10), '2026-12-01');
      const history = await dated.app.inject({ method: 'GET', url: '/api/history', headers: dated.headers });
      const listed = history.json().find(item => item.closingId === dated.closingId);
      assert.equal(listed.paidAt.slice(0, 10), '2026-12-01', 'the history shows that day');
      const impossible = await pay(dated, paymentPayload({ paidAt: '2026-02-30' }));
      assert.equal(impossible.statusCode, 400, 'an impossible date is refused');
    } finally { await dated.app.close(); }
  });

}
