import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { summarizeMonth } from '../services/calculation.js';
import { buildClosingPdf } from '../services/pdf.js';
import { nextPaymentSequence, paymentHistoryState, captureLegacyPaymentHistory, hasReservationConflict, normalizePixReference } from '../db.js';
import { normalizeCnpj, validCnpj } from './resources.js';
import { auditContext } from '../services/request-context.js';
import { syncNotificationInbox } from '../services/notification-inbox.js';

const now = () => new Date().toISOString();
// Fase 0.3: a closing that changes state is a mailbox fact; sweep it in (idempotent) on
// the success paths below. Guarded: the mailbox is a side record and must never break
// a closing, an invoice or a payment.
const sweepInbox = db => { try { syncNotificationInbox(db); } catch { /* side record only */ } };
const idParam = z.object({ id: z.uuid() });
const monthParam = z.object({ id: z.uuid(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });
const createInput = z.strictObject({ contractId: z.uuid(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });
const transitionInput = z.strictObject({ to: z.enum(['SENT', 'BILLED', 'PAID']), reason: z.string().min(1).max(500).optional() });
const reopenInput = z.strictObject({ reason: z.string().min(1).max(500) });
// OBS-05: the due date is negotiable, so the invoice may carry its own; without one it keeps
// deriving from the contract's payment term. The payment may record the day it was received.
const invoiceInput = z.strictObject({ number: z.string().min(1).max(200).regex(/\S/), totalCents: z.number().int().nonnegative().max(100_000_000), issuedAt: z.iso.date(), dueDate: z.iso.date().optional() });
const paymentInput = z.strictObject({
  amountCents: z.number().int().nonnegative().max(100_000_000),
  payerCnpj: z.string().max(20).regex(/^(?:[0-9A-Za-z]{12}\d{2}|[0-9A-Za-z]{2}\.[0-9A-Za-z]{3}\.[0-9A-Za-z]{3}\/[0-9A-Za-z]{4}-\d{2})$/),
  pixReference: z.string().min(1).max(200).regex(/\S/),
  note: z.string().max(500).optional(),
  paidAt: z.iso.date().optional(),
  previousPaymentId: z.uuid().nullable().optional()
});
// A payment date is the day the money arrived; the record still keeps a full timestamp so two
// payments on the same day stay in the order they were entered. A value with a clock keeps it.
const paidTimestamp = (value, fallback) => (value ? (String(value).length === 10 ? `${value}T${fallback.slice(11)}` : value) : fallback);
const nextState = { DRAFT: 'SENT', SENT: 'BILLED', BILLED: 'PAID' };
const bad = (reply, issues) => reply.code(400).send({ error: 'invalid_request', issues });
const missing = reply => reply.code(404).send({ error: 'not_found' });
const immediateClosing = (db, fn) => {
  try { return db.transaction(fn).immediate(); }
  catch (error) {
    if (error.code !== 'SQLITE_BUSY') throw error;
    return { status: 503, body: { error: 'closing_busy', message: 'Fechamento ocupado. Tente novamente.' } };
  }
};
const frozenValue = (row, key) => {
  if (row.state === 'DRAFT' || !row.snapshot_json) return null;
  try { const value = JSON.parse(row.snapshot_json)?.totals?.[key]; return Number.isSafeInteger(value) && value >= 0 ? value : null; }
  catch { return null; }
};
const frozenTotal = row => frozenValue(row, 'amountCents');
// The frozen snapshot also carries the month's parts and its visits: a history row names each part
// with the date of the visit it was changed in, crossed by entry id, so an archive reader (and the
// WhatsApp summary built from the row) sees which day each part entered the month. Drafts and rows
// without a snapshot have no frozen parts to name and answer an empty list, never a live guess.
const frozenParts = row => {
  if (row.state === 'DRAFT' || !row.snapshot_json) return [];
  try {
    const snapshot = JSON.parse(row.snapshot_json);
    const visits = snapshot?.breakdown?.visits ?? snapshot?.entries ?? [];
    const dates = new Map(visits.filter(visit => visit?.id && visit?.date).map(visit => [visit.id, visit.date]));
    return (Array.isArray(snapshot?.parts) ? snapshot.parts : []).map(part => ({
      name: String(part?.name ?? ''),
      costCents: Number.isSafeInteger(part?.costCents) ? part.costCents : null,
      date: dates.get(part?.entryId) ?? null
    }));
  } catch { return []; }
};
// The external invoice is evidence of what was issued outside the system, so a differing
// total may be recorded for correction. A smaller invoice must never advance the closing,
// though: billing or paying it would silently write off money still owed. A larger invoice
// stays the official amount to collect. Both gates share this rejection and write nothing.
const invoiceBelowTotal = (invoiceTotalCents, frozenTotalCents) => invoiceTotalCents == null || invoiceTotalCents >= frozenTotalCents ? null : {
  error: 'invoice_below_calculated_total', invoiceTotalCents, frozenTotalCents,
  differenceCents: invoiceTotalCents - frozenTotalCents,
  missingCents: frozenTotalCents - invoiceTotalCents,
  message: 'A fatura externa está abaixo do total apurado e falta valor a cobrar. Corrija ou reemita a fatura, ou reabra o fechamento para corrigir o cálculo, antes de marcar como faturado ou registrar o pagamento; nenhuma alteração foi feita.'
};
const mapPayment = row => ({
  id: row.id, closingId: row.closing_id, source: row.source, amountCents: row.amount_cents ?? null, payerCnpj: row.payer_cnpj ?? null,
  pixReference: row.pix_reference ?? null, paidAt: row.paid_at ?? null, paidBy: row.paid_by ?? null, note: row.note ?? null,
  invoiceNumber: row.invoice_number ?? null, invoiceTotalCents: row.invoice_total_cents ?? null,
  frozenTotalCents: row.frozen_total_cents ?? null, createdAt: row.created_at ?? null
});
// History is read through the shared helpers so previews and captures agree on identity:
// nothing here writes, and a preview never invents an id that differs from the allocator.
// A client name is matched word by word (R4-H05): "Cliente Teste QA 1" must not return the closings
// of "Cliente Teste QA 10". Every token but the last has to be a whole word; the last one may be a
// prefix of a word, except when it is a number — numbers identify, they are not words to complete.
const nameTokens = value => String(value).toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const nameMatches = (name, text) => {
  const words = nameTokens(name);
  const query = nameTokens(text).join(' ').replace(/(^| )qa (\d+)(?= |$)/g, '$1qa$2');
  if (!query) return true;
  const tokens = query.split(' ');
  return tokens.every((token, index) => {
    const compact = /^(qa)(\d+)$/.exec(token);
    if (compact) {
      // "QA16" names exactly the same identifier as "QA 16", never "QA 160"
      // or a separated QA and 16 elsewhere in the name.
      return words.some((word, i) => word === token || (word === compact[1] && words[i + 1] === compact[2]));
    }
    return index < tokens.length - 1 || /^\d+$/.test(token)
      ? words.includes(token)
      : words.some(word => word.startsWith(token));
  });
};

const historyFor = (db, row) => {
  const { status, payments, pendingPaymentId, preview } = paymentHistoryState(db, row);
  // Stored rows are mapped from columns; the pending preview already carries API shape and its
  // id is exactly the one the allocator will persist, never a conflicting identity.
  return { status, pendingPaymentId, preview, payments: [...payments.map(mapPayment), ...(preview ? [preview] : [])] };
};
const paymentsFor = (db, row) => historyFor(db, row).payments;
// Capture only runs on paths that already decided to mutate; it uses the persisted allocator.
const captureLegacyPayment = (db, row) => captureLegacyPaymentHistory(db, row);

const mapClosing = row => {
  const total = frozenTotal(row);
  const differenceCents = total == null || row.invoice_total_cents == null ? null : row.invoice_total_cents - total;
  const paid = row.state === 'PAID';
  return { id: row.id, contractId: row.contract_id, month: row.month, state: row.state, lockedAt: row.locked_at ?? null, reopenedReason: row.reopened_reason ?? null,
    invoiceNumber: row.invoice_number ?? null, invoiceTotalCents: row.invoice_total_cents ?? null, invoiceIssuedAt: row.invoice_issued_at ?? null, dueDate: row.due_date ?? null,
    differenceCents, matchesTotal: differenceCents == null ? null : differenceCents === 0,
    // Current payment denormalization is only meaningful while the closing is paid;
    // surviving payments stay available through the durable `payments` history.
    paidAt: paid ? row.paid_at ?? null : null, payerCnpj: paid ? row.payer_cnpj ?? null : null,
    pixReference: paid ? row.pix_reference ?? null : null, paidAmountCents: paid ? row.paid_amount_cents ?? null : null };
};

export function registerClosings(app, { db }) {
  app.register(async api => {
    api.addHook('onRequest', app.authenticate);

    api.get('/contracts/:id/months/:month/summary', async (request, reply) => {
      const params = monthParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const contract = db.prepare('SELECT client_id FROM contracts WHERE id = ? AND deleted_at IS NULL').get(params.data.id);
      if (!contract) return missing(reply);
      const client = db.prepare('SELECT name FROM clients WHERE id = ?').get(contract.client_id);
      return { ...summarizeMonth(db, params.data.id, params.data.month), clientName: client?.name ?? null };
    });

    // Archive defaults to closed months. includeDraft=true also exposes reopened/live
    // drafts, but never computes their totals or advertises an archival PDF. Results
    // are unpaginated; client text is a case-insensitive name or CNPJ-digits substring.
    api.get('/history', async (request, reply) => {
      const query = z.strictObject({
        client: z.string().trim().min(1).max(200).optional(), clientId: z.uuid().optional(), contractId: z.uuid().optional(),
        year: z.string().regex(/^(?!0000)\d{4}$/).optional(), month: z.string().regex(/^(0[1-9]|1[0-2])$/).optional(),
        contractType: z.enum(['VARIABLE', 'FIXED_MONTHLY']).optional(), paymentStatus: z.enum(['pending', 'paid']).optional(),
        includeDraft: z.enum(['true', 'false']).optional()
      }).safeParse(request.query);
      if (!query.success) return bad(reply, query.error.issues);
      const filters = query.data;
      const rows = db.prepare(`SELECT c.*, t.client_id, t.contract_type, t.billing_mode, cl.name AS client_name, cl.cnpj AS client_cnpj
        FROM monthly_closings c JOIN contracts t ON t.id = c.contract_id JOIN clients cl ON cl.id = t.client_id
        ORDER BY c.month DESC, c.contract_id ASC, c.id ASC`).all();
      const text = filters.client?.toLocaleLowerCase();
      const digits = text && /^[0-9a-z./\s-]+$/i.test(text) ? normalizeCnpj(text) : '';
      return rows.filter(row => {
        const paid = row.state === 'PAID';
        return (row.state !== 'DRAFT' || filters.includeDraft === 'true') &&
          (!filters.clientId || row.client_id === filters.clientId) &&
          (!filters.contractId || row.contract_id === filters.contractId) &&
          (!filters.year || row.month.slice(0, 4) === filters.year) &&
          (!filters.month || row.month.slice(5, 7) === filters.month) &&
          (!filters.contractType || row.contract_type === filters.contractType) &&
          (!filters.paymentStatus || (paid ? 'paid' : 'pending') === filters.paymentStatus) &&
          (!text || nameMatches(row.client_name, text) || (digits && normalizeCnpj(row.client_cnpj).includes(digits)));
      }).map(row => {
        const paid = row.state === 'PAID', total = frozenTotal(row);
        return { contractId: row.contract_id, clientId: row.client_id, clientName: row.client_name, clientCnpj: row.client_cnpj ?? null,
          contractType: row.contract_type, billingMode: row.billing_mode, month: row.month, closingId: row.id, state: row.state, calculatedTotalCents: total, totalMinutes: frozenValue(row, 'totalMinutes'),
          invoiceNumber: row.invoice_number ?? null, invoiceTotalCents: row.invoice_total_cents ?? null,
          invoiceIssuedAt: row.invoice_issued_at ?? null, dueDate: row.due_date ?? null,
          paymentStatus: paid ? 'paid' : 'pending', paidAt: paid ? row.paid_at ?? null : null,
          paidAmountCents: paid ? row.paid_amount_cents ?? null : null,
          pixReference: paid ? row.pix_reference ?? null : null, internalPdfAvailable: total !== null,
          parts: frozenParts(row) };
      });
    });

    api.get('/closings', async (request, reply) => {
      const query = z.strictObject({ contractId: z.uuid().optional(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() }).safeParse(request.query);
      if (!query.success) return bad(reply, query.error.issues);
      // The scope is filtered where the rows live instead of reading every closing of every
      // contract to answer one module (auditoria 17/12, H10); the shape and order are unchanged.
      const rows = db.prepare(`SELECT * FROM monthly_closings
        WHERE (? IS NULL OR contract_id = ?) AND (? IS NULL OR month = ?)
        ORDER BY month DESC, created_at DESC`)
        .all(query.data.contractId ?? null, query.data.contractId ?? null, query.data.month ?? null, query.data.month ?? null);
      return rows.map(mapClosing);
    });

    api.get('/closings/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const row = db.prepare('SELECT * FROM monthly_closings WHERE id = ?').get(params.data.id);
      if (!row) return missing(reply);
      const history = historyFor(db, row);
      return { ...mapClosing(row), payments: history.payments, previousPaymentId: history.payments.at(-1)?.id ?? null,
        paymentHistoryStatus: history.status, pendingPaymentId: history.pendingPaymentId,
        pendingPayment: history.preview ?? null,
        events: db.prepare(`SELECT e.action, e.from_state AS fromState, e.to_state AS toState, e.reason, e.created_at AS createdAt,
          e.actor_id AS actorId, u.name AS actorName, e.client_origin AS clientOrigin FROM closing_events e LEFT JOIN users u ON u.id = e.actor_id
          WHERE e.closing_id = ? ORDER BY e.created_at, e.rowid`).all(row.id) };
    });

    api.post('/closings', async (request, reply) => {
      const parsed = createInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      if (!db.prepare('SELECT 1 FROM contracts WHERE id = ? AND deleted_at IS NULL').get(parsed.data.contractId)) return missing(reply);
      if (db.prepare('SELECT 1 FROM monthly_closings WHERE contract_id = ? AND month = ?').get(parsed.data.contractId, parsed.data.month)) return reply.code(409).send({ error: 'closing_exists' });
      // A draft must stay live: validate that the month can be calculated, but
      // freeze the snapshot only when the closing leaves DRAFT.
      summarizeMonth(db, parsed.data.contractId, parsed.data.month);
      const id = randomUUID(), timestamp = now();
      db.transaction(() => {
        db.prepare(`INSERT INTO monthly_closings (id, contract_id, month, state, snapshot_json, created_at, updated_at) VALUES (?, ?, ?, 'DRAFT', ?, ?, ?)`)
          .run(id, parsed.data.contractId, parsed.data.month, null, timestamp, timestamp);
        db.prepare('INSERT INTO closing_events (id, closing_id, action, from_state, to_state, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), id, 'CREATE', null, 'DRAFT', request.user.sub, timestamp, auditContext(request).clientOrigin, auditContext(request).correlationId);
      })();
      return reply.code(201).send({ id, contractId: parsed.data.contractId, month: parsed.data.month, state: 'DRAFT' });
    });

    api.post('/closings/:id/transition', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = transitionInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const outcome = immediateClosing(db, () => {
        const row = db.prepare('SELECT * FROM monthly_closings WHERE id = ?').get(params.data.id);
        if (!row) return { status: 404, body: { error: 'not_found' } };
        if (nextState[row.state] !== parsed.data.to) return { status: 409, body: { error: 'invalid_transition', from: row.state, to: parsed.data.to } };
        // PAID is only reachable through the validated payment endpoint, so a legacy
        // caller receives a handled error instead of silently recording a payment.
        if (parsed.data.to === 'PAID') return { status: 409, body: { error: 'payment_validation_required', message: 'Registre o pagamento pelo endpoint de pagamento do fechamento.', paymentEndpoint: `/api/closings/${row.id}/payment` } };
        const summary = summarizeMonth(db, row.contract_id, row.month);
        if (parsed.data.to === 'BILLED') {
          // Billing requires the registered external invoice (product rule, Wilkin 25/12/2026):
          // without it there is no official document to bill against. This mirrors the
          // payment endpoint's own invoice_required guard below; the below-total check
          // still applies once an invoice exists.
          if (!row.invoice_number || row.invoice_total_cents == null) return { status: 409, body: { error: 'invoice_required', message: 'Registre a fatura externa antes de marcar o fechamento como faturado.' } };
          const mismatch = invoiceBelowTotal(row.invoice_total_cents, summary.totals.amountCents);
          if (mismatch) return { status: 409, body: mismatch };
        }
        const timestamp = now();
        db.prepare('UPDATE monthly_closings SET state = ?, snapshot_json = ?, locked_at = ?, updated_at = ? WHERE id = ?')
          .run(parsed.data.to, JSON.stringify(summary), timestamp, timestamp, row.id);
        db.prepare('INSERT INTO closing_events (id, closing_id, action, from_state, to_state, reason, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), row.id, 'TRANSITION', row.state, parsed.data.to, parsed.data.reason ?? null, request.user.sub, timestamp, auditContext(request).clientOrigin, auditContext(request).correlationId);
        return { body: { id: row.id, state: parsed.data.to } };
      });
      if (outcome.status) return reply.code(outcome.status).send(outcome.body);
      sweepInbox(db);
      return outcome.body;
    });

    api.post('/closings/:id/payment', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = paymentInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const payerCnpj = normalizeCnpj(parsed.data.payerCnpj);
      if (!validCnpj(payerCnpj)) return bad(reply, [{ path: ['payerCnpj'], message: 'Invalid CNPJ' }]);
      const pixReference = parsed.data.pixReference.trim();
      let outcome;
      try {
        outcome = immediateClosing(db, () => {
          // IMMEDIATE gives the whole validation and the unique insert one write lock, so a
          // concurrent request cannot slip between the reference check and the insert.
          const row = db.prepare(`SELECT c.*, cl.id AS client_id, cl.cnpj AS client_cnpj FROM monthly_closings c
            JOIN contracts t ON t.id = c.contract_id JOIN clients cl ON cl.id = t.client_id WHERE c.id = ?`).get(params.data.id);
          if (!row) return { status: 404, body: { error: 'not_found' } };
          if (row.state !== 'BILLED') return { status: 409, body: { error: 'invalid_transition', from: row.state, to: 'PAID' } };
          if (!row.invoice_number || row.invoice_total_cents == null) return { status: 409, body: { error: 'invoice_required', message: 'Registre a fatura externa antes de marcar o fechamento como pago.' } };
          const frozenCents = frozenTotal(row);
          if (frozenCents == null) return { status: 409, body: { error: 'invalid_closing_snapshot', message: 'O valor congelado do fechamento é inválido; reabra e congele o mês novamente antes de registrar o pagamento.' } };
          // Legacy BILLED rows may already carry a differing invoice: payment is the last
          // gate, so it re-checks instead of trusting the earlier transition.
          const mismatch = invoiceBelowTotal(row.invoice_total_cents, frozenCents);
          if (mismatch) return { status: 409, body: mismatch };
          const clientCnpj = normalizeCnpj(row.client_cnpj);
          if (!clientCnpj) return { status: 409, body: { error: 'client_cnpj_required', clientId: row.client_id, message: 'Complete o CNPJ do cliente antes de registrar o pagamento.' } };
          if (!validCnpj(clientCnpj)) return { status: 409, body: { error: 'client_cnpj_invalid', clientId: row.client_id, message: 'Corrija o CNPJ do cliente antes de registrar o pagamento.' } };
          if (payerCnpj !== clientCnpj) return { status: 409, body: { error: 'payer_cnpj_mismatch', expectedCnpj: clientCnpj, providedCnpj: payerCnpj } };
          if (parsed.data.amountCents !== row.invoice_total_cents) return { status: 409, body: { error: 'payment_amount_mismatch', expectedCents: row.invoice_total_cents, providedCents: parsed.data.amountCents } };
          // Compare every stored reference through the same canonical rule used for input
          // (JS whitespace trimming + case folding). Stored values are never rewritten.
          const storedReferences = db.prepare(`SELECT pix_reference AS reference FROM closing_payments WHERE pix_reference IS NOT NULL
            UNION ALL SELECT pix_reference AS reference FROM monthly_closings WHERE pix_reference IS NOT NULL`).all();
          if (storedReferences.some(stored => normalizePixReference(stored.reference) === normalizePixReference(pixReference))) {
            return { status: 409, body: { error: 'pix_reference_reused', pixReference } };
          }
          // A conflicting reservation cannot be resolved by supplying any id: fail closed.
          if (hasReservationConflict(db, row)) return { status: 409, body: { error: 'legacy_history_conflict', message: 'O histórico de pagamentos deste fechamento está inconsistente. Nenhuma alteração foi feita.' } };
          const expectedPrevious = paymentsFor(db, row).at(-1)?.id ?? null;
          if ((parsed.data.previousPaymentId ?? null) !== expectedPrevious) return { status: 409, body: { error: 'repayment_confirmation_required', previousPaymentId: expectedPrevious, message: 'Confirme o histórico de pagamentos antes de registrar um novo pagamento.' } };
          const timestamp = now(), paymentId = randomUUID();
          const paidAt = paidTimestamp(parsed.data.paidAt, timestamp);
          // A legacy closing paid before history existed is copied durably before its columns
          // are overwritten by this payment; rejection paths never reach this point.
          captureLegacyPayment(db, row);
          const sequence = nextPaymentSequence(db);
          let payment;
          try {
            db.prepare(`INSERT INTO closing_payments (id, closing_id, source, amount_cents, payer_cnpj, pix_reference, paid_at, paid_by, note, invoice_number, invoice_total_cents, frozen_total_cents, sequence, created_at)
              VALUES (?, ?, 'MANUAL', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(paymentId, row.id, parsed.data.amountCents, payerCnpj, pixReference, paidAt, request.user.sub,
              parsed.data.note ?? null, row.invoice_number, row.invoice_total_cents, frozenCents, sequence, timestamp);
            payment = db.prepare('SELECT * FROM closing_payments WHERE id = ?').get(paymentId);
          } catch (error) {
            // Rethrow so the whole transaction (including a legacy capture) rolls back.
            if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' && String(error.message).includes('pix_reference')) {
              throw Object.assign(new Error('pix_reference_reused'), { code: 'PAYMENT_REFERENCE_REUSED' });
            }
            throw error;
          }
          db.prepare(`UPDATE monthly_closings SET state = 'PAID', paid_at = ?, paid_by = ?, payer_cnpj = ?, pix_reference = ?, paid_amount_cents = ?, payment_note = ?, updated_at = ? WHERE id = ?`)
            .run(paidAt, request.user.sub, payerCnpj, pixReference, parsed.data.amountCents, parsed.data.note ?? null, timestamp, row.id);
          db.prepare('INSERT INTO closing_events (id, closing_id, action, from_state, to_state, reason, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(randomUUID(), row.id, 'PAYMENT', row.state, 'PAID', parsed.data.note ?? null, request.user.sub, timestamp, auditContext(request).clientOrigin, auditContext(request).correlationId);
          return { body: { id: row.id, state: 'PAID', payment: mapPayment(payment) } };
        });
      } catch (error) {
        if (error.code === 'PAYMENT_REFERENCE_REUSED') return reply.code(409).send({ error: 'pix_reference_reused', pixReference });
        throw error;
      }
      if (outcome.status) return reply.code(outcome.status).send(outcome.body);
      sweepInbox(db);
      return outcome.body;
    });

    api.put('/closings/:id/invoice', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = invoiceInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const outcome = immediateClosing(db, () => {
        const row = db.prepare('SELECT c.*, t.payment_term_days FROM monthly_closings c JOIN contracts t ON t.id = c.contract_id WHERE c.id = ?').get(params.data.id);
        if (!row) return { error: 'not_found', status: 404 };
        if (row.state === 'PAID') return { error: 'paid_closing_immutable', status: 409, body: { error: 'paid_closing_immutable', message: 'A fatura de um fechamento pago não pode ser alterada. Reabra o fechamento para corrigir a fatura.' } };
        if (row.state === 'DRAFT' || !row.snapshot_json) return { error: 'closing_not_frozen', status: 409 };
        const total = frozenTotal(row);
        if (total == null) return { error: 'invalid_closing_snapshot', status: 409 };
        const dueDate = parsed.data.dueDate ?? db.prepare("SELECT date(?, '+' || ? || ' days') AS value").get(parsed.data.issuedAt, row.payment_term_days).value;
        if (!dueDate) return { error: 'invalid_payment_term', status: 400 };
        const differenceCents = parsed.data.totalCents - total;
        // A save that changes nothing is a no-op, not a correction: re-registering the exact
        // invoice already on the closing must not rewrite the row nor plant a false
        // INVOICE_CORRECTED in the history. The effective due date is compared, so an omitted
        // dueDate only counts as unchanged when the derived date is the stored one.
        if (row.invoice_number === parsed.data.number && row.invoice_total_cents === parsed.data.totalCents && row.invoice_issued_at === parsed.data.issuedAt && row.due_date === dueDate) {
          return { invoiceNumber: parsed.data.number, invoiceTotalCents: parsed.data.totalCents, invoiceIssuedAt: parsed.data.issuedAt, dueDate, differenceCents, matchesTotal: differenceCents === 0 };
        }
        const timestamp = now();
        db.prepare('UPDATE monthly_closings SET invoice_number = ?, invoice_total_cents = ?, invoice_issued_at = ?, due_date = ?, updated_at = ? WHERE id = ?')
          .run(parsed.data.number, parsed.data.totalCents, parsed.data.issuedAt, dueDate, timestamp, row.id);
        db.prepare('INSERT INTO closing_events (id, closing_id, action, from_state, to_state, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run(randomUUID(), row.id, row.invoice_number == null ? 'INVOICE_REGISTERED' : 'INVOICE_CORRECTED', row.state, row.state, request.user.sub, timestamp, auditContext(request).clientOrigin, auditContext(request).correlationId);
        return { invoiceNumber: parsed.data.number, invoiceTotalCents: parsed.data.totalCents, invoiceIssuedAt: parsed.data.issuedAt, dueDate, differenceCents, matchesTotal: differenceCents === 0 };
      });
      if (outcome.body) return reply.code(outcome.status).send(outcome.body);
      if (outcome.error) return reply.code(outcome.status).send({ error: outcome.error });
      return outcome;
    });

    api.post('/closings/:id/reopen', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = reopenInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : parsed.error.issues);
      const outcome = immediateClosing(db, () => {
        const row = db.prepare('SELECT * FROM monthly_closings WHERE id = ?').get(params.data.id);
        if (!row) return { status: 404, body: { error: 'not_found' } };
        if (row.state === 'DRAFT') return { status: 409, body: { error: 'invalid_transition', from: row.state, to: 'DRAFT' } };
        if (hasReservationConflict(db, row)) return { status: 409, body: { error: 'legacy_history_conflict', message: 'O histórico de pagamentos deste fechamento está inconsistente. Nenhuma alteração foi feita.' } };
        // Preserve paid_* evidence from closings paid before payment history existed.
        captureLegacyPayment(db, row);
        const timestamp = now();
        db.prepare(`UPDATE monthly_closings SET state = 'DRAFT', snapshot_json = NULL, locked_at = NULL, reopened_reason = ?, reopened_at = ?, updated_at = ? WHERE id = ?`).run(parsed.data.reason, timestamp, timestamp, row.id);
        db.prepare('INSERT INTO closing_events (id, closing_id, action, from_state, to_state, reason, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), row.id, 'REOPEN', row.state, 'DRAFT', parsed.data.reason, request.user.sub, timestamp, auditContext(request).clientOrigin, auditContext(request).correlationId);
        return { body: { id: row.id, state: 'DRAFT' } };
      });
      if (outcome.status) return reply.code(outcome.status).send(outcome.body);
      sweepInbox(db);
      return outcome.body;
    });

    api.get('/closings/:id/pdf', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const row = db.prepare('SELECT c.*, cl.name AS client_name, cl.cnpj AS client_cnpj FROM monthly_closings c JOIN contracts ct ON ct.id = c.contract_id JOIN clients cl ON cl.id = ct.client_id WHERE c.id = ?').get(params.data.id);
      if (!row) return missing(reply);
      const summary = row.state !== 'DRAFT' && row.snapshot_json ? JSON.parse(row.snapshot_json) : summarizeMonth(db, row.contract_id, row.month);
      let pdf;
      try { pdf = await buildClosingPdf({ clientName: row.client_name, clientCnpj: row.client_cnpj, closing: row, summary: { ...summary, state: row.state } }); }
      catch (problem) {
        try { db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), 'closing', row.id, 'closing.pdf_failed', request.user.sub, now(), auditContext(request).clientOrigin, auditContext(request).correlationId); } catch { /* audit must not mask the failure */ }
        throw Object.assign(new Error('Não foi possível gerar o PDF do fechamento.'), { statusCode: 500, code: 'pdf_generation_failed', exposeDetail: true, detail: `O fechamento ${row.month} (${row.id.slice(0, 8)}) continua salvo. Tente novamente; se persistir, informe este código ao suporte.` });
      }
      return reply.header('Content-Type', 'application/pdf').header('Content-Disposition', `inline; filename="fechamento-${row.month}.pdf"`).send(pdf);
    });
  }, { prefix: '/api' });
}
