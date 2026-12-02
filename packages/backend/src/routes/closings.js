import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { summarizeMonth } from '../services/calculation.js';
import { buildClosingPdf } from '../services/pdf.js';

const now = () => new Date().toISOString();
const idParam = z.object({ id: z.uuid() });
const monthParam = z.object({ id: z.uuid(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });
const createInput = z.strictObject({ contractId: z.uuid(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });
const transitionInput = z.strictObject({ to: z.enum(['SENT', 'BILLED', 'PAID']), reason: z.string().min(1).max(500).optional() });
const reopenInput = z.strictObject({ reason: z.string().min(1).max(500) });
const invoiceInput = z.strictObject({ number: z.string().min(1).max(200).regex(/\S/), totalCents: z.number().int().nonnegative().max(100_000_000), issuedAt: z.iso.date() });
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
const frozenTotal = row => {
  if (row.state === 'DRAFT' || !row.snapshot_json) return null;
  try { const value = JSON.parse(row.snapshot_json)?.totals?.amountCents; return Number.isSafeInteger(value) && value >= 0 ? value : null; }
  catch { return null; }
};
const mapClosing = row => {
  const total = frozenTotal(row);
  const differenceCents = total == null || row.invoice_total_cents == null ? null : row.invoice_total_cents - total;
  return { id: row.id, contractId: row.contract_id, month: row.month, state: row.state, lockedAt: row.locked_at ?? null, reopenedReason: row.reopened_reason ?? null,
    invoiceNumber: row.invoice_number ?? null, invoiceTotalCents: row.invoice_total_cents ?? null, invoiceIssuedAt: row.invoice_issued_at ?? null, dueDate: row.due_date ?? null,
    differenceCents, matchesTotal: differenceCents == null ? null : differenceCents === 0 };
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

    api.get('/closings', async (request, reply) => {
      const query = z.strictObject({ contractId: z.uuid().optional(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() }).safeParse(request.query);
      if (!query.success) return bad(reply, query.error.issues);
      const rows = db.prepare('SELECT * FROM monthly_closings ORDER BY month DESC, created_at DESC').all();
      return rows.filter(row => (!query.data.contractId || row.contract_id === query.data.contractId) && (!query.data.month || row.month === query.data.month)).map(mapClosing);
    });

    api.get('/closings/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const row = db.prepare('SELECT * FROM monthly_closings WHERE id = ?').get(params.data.id);
      if (!row) return missing(reply);
      return { ...mapClosing(row), events: db.prepare('SELECT action, from_state AS fromState, to_state AS toState, reason, created_at AS createdAt FROM closing_events WHERE closing_id = ? ORDER BY created_at').all(row.id) };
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
        db.prepare('INSERT INTO closing_events (id, closing_id, action, from_state, to_state, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), id, 'CREATE', null, 'DRAFT', timestamp);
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
        const timestamp = now();
        db.prepare('UPDATE monthly_closings SET state = ?, snapshot_json = ?, locked_at = ?, updated_at = ? WHERE id = ?')
          .run(parsed.data.to, JSON.stringify(summarizeMonth(db, row.contract_id, row.month)), timestamp, timestamp, row.id);
        db.prepare('INSERT INTO closing_events (id, closing_id, action, from_state, to_state, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), row.id, 'TRANSITION', row.state, parsed.data.to, parsed.data.reason ?? null, timestamp);
        return { body: { id: row.id, state: parsed.data.to } };
      });
      if (outcome.status) return reply.code(outcome.status).send(outcome.body);
      return outcome.body;
    });

    api.put('/closings/:id/invoice', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = invoiceInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const outcome = immediateClosing(db, () => {
        const row = db.prepare('SELECT c.*, t.payment_term_days FROM monthly_closings c JOIN contracts t ON t.id = c.contract_id WHERE c.id = ?').get(params.data.id);
        if (!row) return { error: 'not_found', status: 404 };
        if (row.state === 'DRAFT' || !row.snapshot_json) return { error: 'closing_not_frozen', status: 409 };
        const total = frozenTotal(row);
        if (total == null) return { error: 'invalid_closing_snapshot', status: 409 };
        const dueDate = db.prepare("SELECT date(?, '+' || ? || ' days') AS value").get(parsed.data.issuedAt, row.payment_term_days).value;
        if (!dueDate) return { error: 'invalid_payment_term', status: 400 };
        db.prepare('UPDATE monthly_closings SET invoice_number = ?, invoice_total_cents = ?, invoice_issued_at = ?, due_date = ?, updated_at = ? WHERE id = ?')
          .run(parsed.data.number, parsed.data.totalCents, parsed.data.issuedAt, dueDate, now(), row.id);
        const differenceCents = parsed.data.totalCents - total;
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
        const timestamp = now();
        db.prepare(`UPDATE monthly_closings SET state = 'DRAFT', snapshot_json = NULL, locked_at = NULL, reopened_reason = ?, reopened_at = ?, updated_at = ? WHERE id = ?`).run(parsed.data.reason, timestamp, timestamp, row.id);
        db.prepare('INSERT INTO closing_events (id, closing_id, action, from_state, to_state, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), row.id, 'REOPEN', row.state, 'DRAFT', parsed.data.reason, timestamp);
        return { body: { id: row.id, state: 'DRAFT' } };
      });
      if (outcome.status) return reply.code(outcome.status).send(outcome.body);
      return outcome.body;
    });

    api.get('/closings/:id/pdf', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const row = db.prepare('SELECT c.*, cl.name AS client_name FROM monthly_closings c JOIN contracts ct ON ct.id = c.contract_id JOIN clients cl ON cl.id = ct.client_id WHERE c.id = ?').get(params.data.id);
      if (!row) return missing(reply);
      const summary = row.state !== 'DRAFT' && row.snapshot_json ? JSON.parse(row.snapshot_json) : summarizeMonth(db, row.contract_id, row.month);
      let pdf;
      try { pdf = await buildClosingPdf({ clientName: row.client_name, closing: row, summary: { ...summary, state: row.state } }); }
      catch (problem) {
        try { db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), 'closing', row.id, 'closing.pdf_failed', request.user.sub, now()); } catch { /* audit must not mask the failure */ }
        throw Object.assign(new Error('Não foi possível gerar o PDF do fechamento.'), { statusCode: 500, code: 'pdf_generation_failed', exposeDetail: true, detail: `O fechamento ${row.month} (${row.id.slice(0, 8)}) continua salvo. Tente novamente; se persistir, informe este código ao suporte.` });
      }
      return reply.header('Content-Type', 'application/pdf').header('Content-Disposition', `inline; filename="fechamento-${row.month}.pdf"`).send(pdf);
    });
  }, { prefix: '/api' });
}
