import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const now = () => new Date().toISOString();
const idParam = z.object({ id: z.uuid() });
const partInput = z.strictObject({
  entryId: z.uuid(),
  equipmentId: z.uuid(),
  name: z.string().min(1).max(200).regex(/\S/),
  costCents: z.number().int().nonnegative().max(100_000_000),
  notes: z.string().max(2000).optional()
});
const partUpdate = z.strictObject({
  equipmentId: z.uuid(),
  name: z.string().min(1).max(200).regex(/\S/),
  costCents: z.number().int().nonnegative().max(100_000_000),
  notes: z.string().max(2000).optional()
});
const listQuery = z.strictObject({ entryId: z.uuid() });

const bad = (reply, issues) => reply.code(400).send({ error: 'invalid_request', issues });

// A part is only valid while its month is still a draft: a closed month keeps its frozen
// snapshot, so changing its parts after the fact would silently diverge from the invoice.
const entryContext = (db, entryId) => db.prepare(
  `SELECT e.id, e.contract_id, e.date, c.client_id AS client_id, c.billing_mode
   FROM service_entries e JOIN contracts c ON c.id = e.contract_id WHERE e.id = ?`
).get(entryId);
const monthClosed = (db, contractId, date) => Boolean(db.prepare(
  `SELECT 1 FROM monthly_closings WHERE contract_id = ? AND month = ? AND state != 'DRAFT'`
).get(contractId, String(date).slice(0, 7)));
const sameClient = (db, entry, equipmentId) => db.prepare(
  'SELECT id FROM equipments WHERE id = ? AND client_id = ?'
).get(equipmentId, entry.client_id);
// The part history is part of the operation, not a best-effort side effect: the audit insert runs
// inside the same transaction, so a failure rolls the mutation back instead of committing a part
// with no trace of who created, changed or deleted it.
const audit = (db, request, action, partId) => {
  db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), 'part', partId, action, request.user.sub, now());
};
const mapPart = row => ({
  id: row.id, entryId: row.entry_id, clientId: row.client_id, equipmentId: row.equipment_id,
  name: row.name, costCents: row.cost_cents, notes: row.notes ?? null,
  createdAt: row.created_at, updatedAt: row.updated_at,
  photos: Number(row.photo_count ?? 0)
});

export function registerParts(app, { db }) {
  app.register(async api => {
    api.addHook('onRequest', app.authenticate);

    api.get('/parts', async (request, reply) => {
      const query = listQuery.safeParse(request.query);
      if (!query.success) return bad(reply, query.error.issues);
      return db.prepare(
        `SELECT p.*, (SELECT count(*) FROM part_photos ph WHERE ph.part_id = p.id) AS photo_count
         FROM parts p WHERE p.entry_id = ? ORDER BY p.created_at, p.rowid`
      ).all(query.data.entryId).map(mapPart);
    });

    api.get('/equipments/:id/parts', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const equipment = db.prepare('SELECT id FROM equipments WHERE id = ?').get(params.data.id);
      if (!equipment) return reply.code(404).send({ error: 'not_found' });
      return db.prepare(
        `SELECT p.*, e.date AS entry_date, e.contract_id,
                (SELECT count(*) FROM part_photos ph WHERE ph.part_id = p.id) AS photo_count
         FROM parts p JOIN service_entries e ON e.id = p.entry_id
         WHERE p.equipment_id = ? ORDER BY e.date DESC, p.created_at DESC, p.rowid DESC`
      ).all(params.data.id).map(row => ({ ...mapPart(row), entryDate: row.entry_date, contractId: row.contract_id }));
    });

    api.post('/parts', async (request, reply) => {
      const parsed = partInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      const outcome = db.transaction(() => {
        const entry = entryContext(db, parsed.data.entryId);
        if (!entry) return { status: 400, body: { error: 'entry_required' } };
        if (monthClosed(db, entry.contract_id, entry.date)) return { status: 409, body: { error: 'closing_closed' } };
        if (!sameClient(db, entry, parsed.data.equipmentId)) return { status: 400, body: { error: 'equipment_client_mismatch' } };
        const id = randomUUID(), timestamp = now();
        db.prepare('INSERT INTO parts (id, client_id, entry_id, equipment_id, name, cost_cents, notes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(id, entry.client_id, entry.id, parsed.data.equipmentId, parsed.data.name, parsed.data.costCents, parsed.data.notes ?? null, timestamp, timestamp);
        audit(db, request, 'part.created', id);
        return { status: 201, body: mapPart(db.prepare('SELECT * FROM parts WHERE id = ?').get(id)) };
      }).immediate();
      return reply.code(outcome.status).send(outcome.body);
    });

    api.put('/parts/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = partUpdate.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const outcome = db.transaction(() => {
        const current = db.prepare('SELECT * FROM parts WHERE id = ?').get(params.data.id);
        if (!current) return { status: 404, body: { error: 'not_found' } };
        const entry = entryContext(db, current.entry_id);
        if (monthClosed(db, entry.contract_id, entry.date)) return { status: 409, body: { error: 'closing_closed' } };
        if (!sameClient(db, entry, parsed.data.equipmentId)) return { status: 400, body: { error: 'equipment_client_mismatch' } };
        db.prepare('UPDATE parts SET equipment_id = ?, name = ?, cost_cents = ?, notes = ?, updated_at = ? WHERE id = ?')
          .run(parsed.data.equipmentId, parsed.data.name, parsed.data.costCents, parsed.data.notes ?? null, now(), params.data.id);
        audit(db, request, 'part.updated', params.data.id);
        return { status: 200, body: mapPart(db.prepare(`SELECT p.*, (SELECT count(*) FROM part_photos ph WHERE ph.part_id = p.id) AS photo_count FROM parts p WHERE p.id = ?`).get(params.data.id)) };
      }).immediate();
      return reply.code(outcome.status).send(outcome.body);
    });

    api.delete('/parts/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const outcome = db.transaction(() => {
        const current = db.prepare('SELECT * FROM parts WHERE id = ?').get(params.data.id);
        if (!current) return { status: 404, body: { error: 'not_found' } };
        const entry = entryContext(db, current.entry_id);
        if (monthClosed(db, entry.contract_id, entry.date)) return { status: 409, body: { error: 'closing_closed' } };
        db.prepare('DELETE FROM parts WHERE id = ?').run(params.data.id);
        audit(db, request, 'part.deleted', params.data.id);
        return { status: 204 };
      }).immediate();
      if (outcome.status === 204) return reply.code(204).send();
      return reply.code(outcome.status).send(outcome.body);
    });
  }, { prefix: '/api' });
}
