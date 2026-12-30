import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { clientSchema, contractSchema, effectiveRateScheduleSchema, equipmentSchema, holidaySchema } from '@rma/contracts';
import { nextHolidayRevision } from '../holidays.js';
import { cnpjKeySql, ensureClientCnpjProtection } from '../db.js';
import { auditContext } from '../services/request-context.js';

const idParam = z.object({ id: z.uuid() });
const now = () => new Date().toISOString();
const clientInput = z.strictObject({ name: z.string().min(1).max(200).regex(/\S/) });
const equipmentInput = clientInput.extend({ clientId: z.uuid(), category: z.string().min(1).max(80).default('other') });
// B3 follow-up (re-verification of Android 1.2.7, 2026-12-27): the duplicate
// rule compares the trimmed, case-folded name, and the name is STORED
// trimmed. The exact-match check let "  freezer horizontal 1  " create a
// second equipment next to "Freezer Horizontal 1": edge spaces are never
// part of a name, and keeping them is what made the duplicate invisible in
// the panel. The fold is done in JS, not SQL, so accented capitals fold too
// (SQLite lower() is ASCII-only). A legacy row stored untrimmed still
// blocks a new one: both sides are folded before comparing.
const equipmentNameKey = name => name.trim().toLowerCase();
// CNPJ alfanumérico (IN RFB 2.229/2024, Anexo XV): as 12 primeiras posições
// aceitam dígitos e letras maiúsculas e os dois dígitos verificadores são
// numéricos. O valor de cada posição é o código ASCII menos 48 ('0'=0 …
// '9'=9, 'A'=17 … 'Z'=42); CNPJs numéricos antigos seguem a mesma conta.
export const normalizeCnpj = value => String(value ?? '').replace(/[. /-]/g, '').toUpperCase();
export const validCnpj = value => {
  if (typeof value !== 'string') return false;
  const text = value.trim().toUpperCase();
  // Punctuation placement is presentation: a misgrouped mask that was accepted
  // before still reads as the same 14 positions once punctuation is removed.
  if (!/^[0-9A-Z./ -]+$/.test(text) || !/^[0-9A-Z]{12}\d{2}$/.test(normalizeCnpj(text))) return false;
  const positions = normalizeCnpj(text);
  // Séries repetidas (000…, AAA…) nunca são um CNPJ emitido.
  if (/^([0-9A-Z])\1{11}\d{2}$/.test(positions)) return false;
  const digit = length => {
    let weight = length - 7, sum = 0;
    for (let i = 0; i < length; i++) { sum += (positions.charCodeAt(i) - 48) * weight--; if (weight < 2) weight = 9; }
    const remainder = sum % 11; return remainder < 2 ? 0 : 11 - remainder;
  };
  return digit(12) === Number(positions[12]) && digit(13) === Number(positions[13]);
};
const cnpj = z.string().refine(validCnpj, 'Invalid CNPJ').transform(normalizeCnpj);
// Santa Clara D2 (29/12/2026): the client's optional contact fields — a free-text
// address and one WhatsApp number (Wilkin folded telefone/contato into WhatsApp).
// Blank or whitespace-only normalizes to null ("not provided"); on update, omitting
// the field keeps the stored value while sending it blank clears it.
const optionalContactText = max => z.string().max(max).transform(value => value.trim() || null).optional();
const newClientInput = clientInput.extend({ cnpj, endereco: optionalContactText(300), whatsapp: optionalContactText(32) });
const updateClientInput = clientInput.extend({ cnpj: cnpj.optional(), endereco: optionalContactText(300), whatsapp: optionalContactText(32) });
const holidayInput = holidaySchema.pick({ date: true, name: true }).extend({ scope: z.enum(['national', 'state', 'municipal']) });
// The revision is optional in the payload so legacy callers (imports, scripts, older clients)
// keep their unconditional behavior. That stays safe: an unconditional write still consumes a
// fresh database revision, so it can never make a stale conditional write match, and it can only
// overwrite values by explicitly omitting the revision. The web client always sends the revision
// it read, and a supplied stale revision is rejected without writing anything.
const holidayVersion = z.number().int().nonnegative().optional();
const holidayUpdateInput = z.strictObject({ name: holidayInput.shape.name, scope: holidayInput.shape.scope, version: holidayVersion });
const contractInput = z.strictObject({
  clientId: z.uuid(), billingMode: z.enum(['HOURLY_FROM_FIRST_VISIT', 'RETAINER_WITH_INCLUDED_VISITS']).optional(),
  includedVisits: z.number().int().nonnegative().default(0), retainerFeeCents: z.number().int().nonnegative().default(0),
  contractType: z.enum(['VARIABLE','FIXED_MONTHLY']).optional(), monthlyFeeCents: z.number().int().nonnegative().default(0), paymentTermDays: z.number().int().nonnegative().default(30)
});
const contractUpdateInput = z.strictObject({
  billingMode: z.enum(['HOURLY_FROM_FIRST_VISIT', 'RETAINER_WITH_INCLUDED_VISITS']).optional(),
  includedVisits: z.number().int().nonnegative().optional(), retainerFeeCents: z.number().int().nonnegative().optional(),
  contractType: z.enum(['VARIABLE','FIXED_MONTHLY']).optional(), monthlyFeeCents: z.number().int().nonnegative().optional(), paymentTermDays: z.number().int().nonnegative().optional()
});
const rateUpdateInput = z.strictObject({
  effectiveFrom: z.iso.date(), effectiveTo: z.iso.date().nullable().default(null),
  normalStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), normalEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), extraEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  normalRateCents: z.number().int().nonnegative(), extraRateCents: z.number().int().nonnegative(), specialRateCents: z.number().int().nonnegative(),
  lunchMinutes: z.number().int().nonnegative().max(1440).default(60), dinnerMinutes: z.number().int().nonnegative().max(1440).default(60)
});
const rateParams = z.object({ id: z.uuid(), rateId: z.uuid() });
const rateInput = z.strictObject({
  contractId: z.uuid(), effectiveFrom: z.iso.date(), effectiveTo: z.iso.date().nullable().default(null),
  normalStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), normalEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), extraEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  normalRateCents: z.number().int().nonnegative(), extraRateCents: z.number().int().nonnegative(), specialRateCents: z.number().int().nonnegative(),
  lunchMinutes: z.number().int().nonnegative().max(1440).default(60), dinnerMinutes: z.number().int().nonnegative().max(1440).default(60)
});

const mapClient = row => ({ id: row.id, name: row.name, cnpj: row.cnpj ?? null, endereco: row.endereco ?? null, whatsapp: row.whatsapp ?? null });
const mapEquipment = row => ({ id: row.id, clientId: row.client_id, name: row.name, category: row.category });
const mapHoliday = row => ({ date: row.date, name: row.name, scope: row.scope, enabled: row.enabled === 1, version: row.version ?? 0 });
const mapContract = row => ({ id: row.id, clientId: row.client_id, billingMode: row.billing_mode, includedVisits: row.included_visits, retainerFeeCents: row.retainer_fee_cents, contractType: row.contract_type, monthlyFeeCents: row.monthly_fee_cents, paymentTermDays: row.payment_term_days, active: row.active === 1, createdAt: row.created_at ?? null });
export const mapRate = row => ({
  id: row.id, contractId: row.contract_id, effectiveFrom: row.effective_from, effectiveTo: row.effective_to,
  normalStart: row.normal_start, normalEnd: row.normal_end, extraEnd: row.extra_end,
  normalRateCents: row.normal_rate_cents, extraRateCents: row.extra_rate_cents, specialRateCents: row.special_rate_cents,
  lunchMinutes: row.lunch_minutes, dinnerMinutes: row.dinner_minutes
});

const bad = (reply, issues) => reply.code(400).send({ error: 'invalid_request', issues });
const missing = reply => reply.code(404).send({ error: 'not_found' });
// S9: a stale expected revision is a conflict, never an overwrite. Nothing is written and the
// operator must review the current calendar before deciding to edit again.
const holidayConflict = reply => reply.code(409).send({
  error: 'holiday_version_conflict',
  message: 'O feriado foi alterado por outro operador. Atualize a lista e revise os valores atuais antes de salvar novamente.'
});
// The shared revision allocator runs inside the same IMMEDIATE transaction as each API write.

export function registerResources(app, { db }) {
  app.register(async api => {
    api.addHook('onRequest', app.authenticate);

    api.get('/trash', async () => ({
      clients: db.prepare(`SELECT c.id, c.name, c.deleted_at AS deletedAt, u.name AS deletedByName FROM clients c LEFT JOIN users u ON u.id = c.deleted_by WHERE c.deleted_at IS NOT NULL ORDER BY c.deleted_at DESC, c.id`).all(),
      contracts: db.prepare(`SELECT c.id, c.client_id AS clientId, cl.name AS clientName, c.billing_mode AS billingMode, c.included_visits AS includedVisits, c.retainer_fee_cents AS retainerFeeCents, c.deleted_at AS deletedAt, u.name AS deletedByName, cl.deleted_at AS clientDeletedAt FROM contracts c JOIN clients cl ON cl.id = c.client_id LEFT JOIN users u ON u.id = c.deleted_by WHERE c.deleted_at IS NOT NULL ORDER BY c.deleted_at DESC, c.id`).all().map(({ clientDeletedAt, ...row }) => ({ ...row, clientTrashed: clientDeletedAt !== null }))
    }));
    // A recoverable client reserves its CNPJ until permanent deletion. Keep the restore
    // check limited to active owners so two old trashed duplicates do not deadlock restoration.
    const cnpjOwner = (cnpj, id = '', includeTrash = true) => cnpj == null ? undefined : db.prepare(`
      SELECT id, name, deleted_at FROM clients WHERE id != ? AND ${cnpjKeySql('cnpj')} = ${cnpjKeySql('?')}
      AND (? = 1 OR deleted_at IS NULL) ORDER BY deleted_at IS NOT NULL, id LIMIT 1
    `).get(id, cnpj, Number(includeTrash));
    const cnpjConflict = owner => ({
      error: 'cnpj_already_used',
      message: owner.deleted_at == null
        ? `Este CNPJ já está cadastrado para o cliente ${owner.name}`
        : `Este CNPJ pertence ao cliente ${owner.name}, que está na Lixeira. Restaure esse cadastro em vez de criar outro.`,
      clientId: owner.id
    });
    api.post('/clients/cnpj-check', async (request, reply) => {
      const parsed = z.strictObject({ cnpj }).safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      const owner = cnpjOwner(parsed.data.cnpj);
      return owner ? reply.code(409).send(cnpjConflict(owner)) : reply.code(204).send();
    });
    api.get('/clients/cnpj-conflicts', async () => {
      const groups = new Map();
      for (const row of db.prepare(`SELECT id, name, cnpj, endereco, whatsapp, ${cnpjKeySql('cnpj')} AS key FROM clients WHERE deleted_at IS NULL AND cnpj IS NOT NULL ORDER BY name, id`).all()) {
        if (!groups.has(row.key)) groups.set(row.key, []);
        groups.get(row.key).push(mapClient(row));
      }
      return [...groups].filter(([, clients]) => clients.length > 1).map(([cnpj, clients]) => ({ cnpj, clients }));
    });
    api.get('/clients', async () => db.prepare('SELECT id, name, cnpj, endereco, whatsapp FROM clients WHERE deleted_at IS NULL ORDER BY name').all().map(mapClient));
    api.post('/clients', async (request, reply) => {
      const parsed = newClientInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      const record = { id: randomUUID(), name: parsed.data.name, cnpj: parsed.data.cnpj, endereco: parsed.data.endereco ?? null, whatsapp: parsed.data.whatsapp ?? null };
      const owner = db.transaction(() => {
        const existing = cnpjOwner(record.cnpj);
        if (existing) return existing;
        db.prepare('INSERT INTO clients (id, name, cnpj, endereco, whatsapp, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(record.id, record.name, record.cnpj, record.endereco, record.whatsapp, now());
      }).immediate();
      if (owner) return reply.code(409).send(cnpjConflict(owner));
      return reply.code(201).send(record);
    });
    api.put('/clients/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = updateClientInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const result = db.transaction(() => {
        const current = db.prepare('SELECT id, endereco, whatsapp FROM clients WHERE id = ? AND deleted_at IS NULL').get(params.data.id);
        if (!current) return {};
        // An unchanged CNPJ is not a new claim on the value: during a duplicate remediation the
        // operator must still be able to rename the client without first fixing the CNPJ.
        const stored = db.prepare(`SELECT ${cnpjKeySql('cnpj')} AS key FROM clients WHERE id = ?`).get(params.data.id)?.key;
        const submitted = parsed.data.cnpj == null ? stored : db.prepare(`SELECT ${cnpjKeySql('?')} AS key`).get(parsed.data.cnpj).key;
        const owner = submitted === stored ? undefined : cnpjOwner(parsed.data.cnpj, params.data.id);
        if (owner) return { owner };
        // D2 contact fields: an omitted field keeps the stored value; a sent one
        // (already normalized, blank → null) replaces it, so blank clears.
        const endereco = parsed.data.endereco === undefined ? current.endereco : parsed.data.endereco;
        const whatsapp = parsed.data.whatsapp === undefined ? current.whatsapp : parsed.data.whatsapp;
        db.prepare('UPDATE clients SET name = ?, cnpj = COALESCE(?, cnpj), endereco = ?, whatsapp = ? WHERE id = ?').run(parsed.data.name, parsed.data.cnpj ?? null, endereco, whatsapp, params.data.id);
        ensureClientCnpjProtection(db);
        return { client: mapClient(db.prepare('SELECT id, name, cnpj, endereco, whatsapp FROM clients WHERE id = ?').get(params.data.id)) };
      }).immediate();
      if (result.owner) return reply.code(409).send(cnpjConflict(result.owner));
      return result.client ?? missing(reply);
    });
    api.delete('/clients/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const result = db.transaction(() => {
        if (!db.prepare('SELECT 1 FROM clients WHERE id = ? AND deleted_at IS NULL').get(params.data.id)) return 'not_found';
        if (db.prepare('SELECT 1 FROM contracts WHERE client_id = ? AND deleted_at IS NULL').get(params.data.id)) return 'client_has_contracts';
        if (db.prepare('SELECT 1 FROM equipments WHERE client_id = ?').get(params.data.id)) return 'client_has_equipments';
        const timestamp = now();
        db.prepare('UPDATE clients SET deleted_at = ?, deleted_by = ? WHERE id = ?').run(timestamp, request.user.sub, params.data.id);
        ensureClientCnpjProtection(db);
        db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), 'client', params.data.id, 'client.trashed', request.user.sub, timestamp, auditContext(request).clientOrigin, auditContext(request).correlationId);
        return null;
      }).immediate();
      if (result === 'not_found') return missing(reply);
      if (result) return reply.code(409).send({ error: result });
      return reply.code(204).send();
    });

    api.post('/clients/:id/restore', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const result = db.transaction(() => {
        const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(params.data.id);
        if (!client) return { error: 'not_found' };
        if (!client.deleted_at) return { error: 'client_not_deleted' };
        const owner = cnpjOwner(client.cnpj, client.id, false);
        if (owner) return { owner };
        db.prepare('UPDATE clients SET deleted_at = NULL, deleted_by = NULL WHERE id = ?').run(client.id);
        db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), 'client', client.id, 'client.restored', request.user.sub, now(), auditContext(request).clientOrigin, auditContext(request).correlationId);
        return { client: mapClient(client) };
      }).immediate();
      if (result.error === 'not_found') return missing(reply);
      if (result.owner) return reply.code(409).send(cnpjConflict(result.owner));
      if (result.error) return reply.code(409).send({ error: result.error });
      return result.client;
    });

    api.get('/equipments', async (request, reply) => {
      const query = z.strictObject({ clientId: z.uuid().optional() }).safeParse(request.query);
      if (!query.success) return bad(reply, query.error.issues);
      const rows = query.data.clientId
        ? db.prepare('SELECT * FROM equipments WHERE client_id = ? ORDER BY name').all(query.data.clientId)
        : db.prepare('SELECT * FROM equipments ORDER BY name').all();
      const usageRows = db.prepare(`SELECT ee.equipment_id AS equipmentId, count(DISTINCT ee.entry_id) AS visits,
        max(se.date) AS lastVisit, group_concat(DISTINCT se.contract_id) AS contractIds
        FROM entry_equipments ee JOIN service_entries se ON se.id = ee.entry_id
        GROUP BY ee.equipment_id`).all();
      const usage = new Map(usageRows.map(row => [row.equipmentId, row]));
      return rows.map(row => {
        const stats = usage.get(row.id);
        return { ...mapEquipment(row), usage: { visits: stats?.visits ?? 0, lastVisit: stats?.lastVisit ?? null, contractIds: stats?.contractIds ? stats.contractIds.split(',') : [] } };
      });
    });
    api.post('/equipments', async (request, reply) => {
      const parsed = equipmentInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      if (!db.prepare('SELECT 1 FROM clients WHERE id = ? AND deleted_at IS NULL').get(parsed.data.clientId)) return missing(reply);
      // B3 (auditoria 2026-12): two equipments with the same name under one client
      // make the entry form's machine choice a guess, so the duplicate is
      // refused here and named in the panel; another client may reuse the name.
      const name = parsed.data.name.trim();
      const taken = db.prepare('SELECT name FROM equipments WHERE client_id = ?').all(parsed.data.clientId)
        .some(row => equipmentNameKey(row.name) === equipmentNameKey(name));
      if (taken) {
        return reply.code(409).send({ error: 'equipment_name_duplicated', message: 'Já existe um equipamento com este nome neste cliente. Equipamentos com o mesmo nome confundem a escolha da máquina nos lançamentos; escolha um nome diferente.' });
      }
      const record = { id: randomUUID(), ...parsed.data, name };
      db.prepare('INSERT INTO equipments (id, client_id, name, category, created_at) VALUES (?, ?, ?, ?, ?)').run(record.id, record.clientId, record.name, record.category, now());
      return reply.code(201).send(record);
    });
    api.get('/equipments/:id/usage', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const equipment = db.prepare('SELECT * FROM equipments WHERE id = ?').get(params.data.id);
      if (!equipment) return missing(reply);
      const visits = db.prepare(`SELECT se.id, se.date, se.start_time AS start, se.end_time AS end, se.attendance,
        se.contract_id AS contractId, c.billing_mode AS billingMode
        FROM entry_equipments ee JOIN service_entries se ON se.id = ee.entry_id
        JOIN contracts c ON c.id = se.contract_id
        WHERE ee.equipment_id = ? ORDER BY se.date DESC, se.created_at DESC`).all(params.data.id);
      const worked = visit => {
        if (visit.attendance === 'ABSENCE' || !visit.start || !visit.end) return 0;
        const [sh, sm] = visit.start.split(':').map(Number);
        const [eh, em] = visit.end.split(':').map(Number);
        const raw = eh * 60 + em - (sh * 60 + sm);
        return raw <= 0 ? raw + 1440 : raw;
      };
      return { ...mapEquipment(equipment), visits: visits.map(visit => ({ ...visit, workedMinutes: worked(visit) })) };
    });

    api.put('/equipments/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = equipmentInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const current = db.prepare('SELECT client_id FROM equipments WHERE id = ?').get(params.data.id);
      if (!current) return missing(reply);
      if (!db.prepare('SELECT 1 FROM clients WHERE id = ? AND deleted_at IS NULL').get(parsed.data.clientId)) return missing(reply);
      if (current.client_id !== parsed.data.clientId && (
        db.prepare('SELECT 1 FROM entry_equipments WHERE equipment_id = ? LIMIT 1').get(params.data.id)
        || db.prepare('SELECT 1 FROM parts WHERE equipment_id = ? LIMIT 1').get(params.data.id)
      )) {
        return reply.code(409).send({ error: 'equipment_has_entries', message: 'Este equipamento possui lançamentos vinculados e não pode ser movido para outro cliente. O histórico das visitas precisa ser preservado.' });
      }
      // B3: the rename (or a move into a client that already uses the name) meets
      // the same duplicate rule — trimmed and case-folded, like the create;
      // the equipment itself is excluded from the check.
      const name = parsed.data.name.trim();
      const taken = db.prepare('SELECT name FROM equipments WHERE client_id = ? AND id <> ?').all(parsed.data.clientId, params.data.id)
        .some(row => equipmentNameKey(row.name) === equipmentNameKey(name));
      if (taken) {
        return reply.code(409).send({ error: 'equipment_name_duplicated', message: 'Já existe um equipamento com este nome neste cliente. Equipamentos com o mesmo nome confundem a escolha da máquina nos lançamentos; escolha um nome diferente.' });
      }
      const result = db.prepare('UPDATE equipments SET client_id = ?, name = ?, category = ? WHERE id = ?').run(parsed.data.clientId, name, parsed.data.category, params.data.id);
      return result.changes ? { id: params.data.id, ...parsed.data, name } : missing(reply);
    });
    api.delete('/equipments/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      if (db.prepare('SELECT 1 FROM entry_equipments WHERE equipment_id = ? LIMIT 1').get(params.data.id)
        || db.prepare('SELECT 1 FROM parts WHERE equipment_id = ? LIMIT 1').get(params.data.id)) {
        return reply.code(409).send({ error: 'equipment_has_entries', message: 'Este equipamento possui lançamentos vinculados e não pode ser excluído. O histórico das visitas precisa ser preservado.' });
      }
      return db.prepare('DELETE FROM equipments WHERE id = ?').run(params.data.id).changes ? reply.code(204).send() : missing(reply);
    });

    const holidayInClosedMonth = date => Boolean(db.prepare("SELECT 1 FROM monthly_closings WHERE month = substr(?, 1, 7) AND state != 'DRAFT' LIMIT 1").get(date));
    const closedHoliday = reply => reply.code(409).send({ error: 'closed_month_immutable', message: 'Este feriado afeta um mês que já saiu do rascunho. Reabra o fechamento antes de alterar feriados desse mês.' });
    api.get('/holidays', async () => db.prepare('SELECT * FROM holidays ORDER BY date').all().map(mapHoliday));
    api.patch('/holidays/:date', async (request, reply) => {
      const params = z.object({ date: z.iso.date() }).safeParse(request.params);
      const parsed = z.strictObject({ enabled: z.boolean(), version: holidayVersion }).safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      // The read, the revision check and the write share one IMMEDIATE transaction, so a stale
      // writer is rejected deterministically and performs no write at all.
      const outcome = db.transaction(() => {
        if (holidayInClosedMonth(params.data.date)) return { status: 'closed_month' };
        const current = db.prepare('SELECT version FROM holidays WHERE date = ?').get(params.data.date);
        if (!current) return { status: 'missing' };
        if (parsed.data.version !== undefined && parsed.data.version !== current.version) return { status: 'conflict' };
        const version = nextHolidayRevision(db);
        const result = db.prepare('UPDATE holidays SET enabled = ?, version = ? WHERE date = ? AND version = ?').run(Number(parsed.data.enabled), version, params.data.date, current.version);
        if (!result.changes) return { status: 'conflict' };
        return { status: 'ok', holiday: mapHoliday(db.prepare('SELECT * FROM holidays WHERE date = ?').get(params.data.date)) };
      }).immediate();
      if (outcome.status === 'closed_month') return closedHoliday(reply);
      if (outcome.status === 'missing') return missing(reply);
      if (outcome.status === 'conflict') return holidayConflict(reply);
      return outcome.holiday;
    });
    api.put('/holidays/:date', async (request, reply) => {
      const params = z.object({ date: z.iso.date() }).safeParse(request.params);
      const parsed = holidayUpdateInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const outcome = db.transaction(() => {
        if (holidayInClosedMonth(params.data.date)) return { status: 'closed_month' };
        const current = db.prepare('SELECT version FROM holidays WHERE date = ?').get(params.data.date);
        if (!current) return { status: 'missing' };
        if (parsed.data.version !== undefined && parsed.data.version !== current.version) return { status: 'conflict' };
        const version = nextHolidayRevision(db);
        const result = db.prepare('UPDATE holidays SET name = ?, scope = ?, version = ? WHERE date = ? AND version = ?').run(parsed.data.name, parsed.data.scope, version, params.data.date, current.version);
        if (!result.changes) return { status: 'conflict' };
        return { status: 'ok', holiday: mapHoliday(db.prepare('SELECT * FROM holidays WHERE date = ?').get(params.data.date)) };
      }).immediate();
      if (outcome.status === 'closed_month') return closedHoliday(reply);
      if (outcome.status === 'missing') return missing(reply);
      if (outcome.status === 'conflict') return holidayConflict(reply);
      return outcome.holiday;
    });
    api.post('/holidays', async (request, reply) => {
      const parsed = holidayInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      // Creation keeps the historical upsert behavior and never changes the enabled state. The
      // upsert takes its revision from the same counter, so a recreated date starts above every
      // revision ever issued: a client holding the deleted row's revision cannot overwrite it.
      const outcome = db.transaction(() => {
        if (holidayInClosedMonth(parsed.data.date)) return { status: 'closed_month' };
        const version = nextHolidayRevision(db);
        db.prepare('INSERT INTO holidays (date, name, scope, version) VALUES (?, ?, ?, ?) ON CONFLICT(date) DO UPDATE SET name = excluded.name, scope = excluded.scope, version = excluded.version').run(parsed.data.date, parsed.data.name, parsed.data.scope, version);
        return { status: 'ok', holiday: mapHoliday(db.prepare('SELECT * FROM holidays WHERE date = ?').get(parsed.data.date)) };
      }).immediate();
      if (outcome.status === 'closed_month') return closedHoliday(reply);
      return reply.code(201).send(outcome.holiday);
    });
    api.delete('/holidays/:date', async (request, reply) => {
      const parsed = z.object({ date: z.iso.date() }).safeParse(request.params);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      const outcome = db.transaction(() => {
        if (holidayInClosedMonth(parsed.data.date)) return { status: 'closed_month' };
        return db.prepare('DELETE FROM holidays WHERE date = ?').run(parsed.data.date).changes ? { status: 'deleted' } : { status: 'missing' };
      }).immediate();
      if (outcome.status === 'closed_month') return closedHoliday(reply);
      return outcome.status === 'deleted' ? reply.code(204).send() : missing(reply);
    });

    api.get('/contracts', async (request, reply) => {
      const query = z.strictObject({ clientId: z.uuid().optional() }).safeParse(request.query);
      if (!query.success) return bad(reply, query.error.issues);
      const rows = query.data.clientId
        ? db.prepare('SELECT * FROM contracts WHERE client_id = ? AND deleted_at IS NULL AND EXISTS (SELECT 1 FROM clients WHERE id = contracts.client_id AND deleted_at IS NULL) ORDER BY created_at').all(query.data.clientId)
        : db.prepare('SELECT * FROM contracts WHERE deleted_at IS NULL AND EXISTS (SELECT 1 FROM clients WHERE id = contracts.client_id AND deleted_at IS NULL) ORDER BY created_at').all();
      return rows.map(mapContract);
    });
    api.get('/contracts/trash', async () => db.prepare(`SELECT c.*, clients.name AS client_name, users.name AS deleted_by_name FROM contracts c
      JOIN clients ON clients.id = c.client_id LEFT JOIN users ON users.id = c.deleted_by
      WHERE c.deleted_at IS NOT NULL ORDER BY c.deleted_at DESC, c.id`).all().map(row => ({
        id: row.id, clientId: row.client_id, clientName: row.client_name, billingMode: row.billing_mode,
        includedVisits: row.included_visits, retainerFeeCents: row.retainer_fee_cents, deletedAt: row.deleted_at, deletedBy: row.deleted_by, deletedByName: row.deleted_by_name ?? null
      })));
    api.post('/contracts', async (request, reply) => {
      const parsed = contractInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      const billingMode = parsed.data.billingMode ?? (parsed.data.contractType === 'VARIABLE' && (parsed.data.includedVisits > 0 || parsed.data.retainerFeeCents > 0) ? 'RETAINER_WITH_INCLUDED_VISITS' : 'HOURLY_FROM_FIRST_VISIT');
      const contract = contractSchema.safeParse({ id: randomUUID(), ...parsed.data, contractType: parsed.data.contractType ?? 'VARIABLE', billingMode });
      if (!contract.success) return bad(reply, contract.error.issues);
      if (!db.prepare('SELECT 1 FROM clients WHERE id = ? AND deleted_at IS NULL').get(parsed.data.clientId)) return missing(reply);
      db.prepare('INSERT INTO contracts (id, client_id, billing_mode, included_visits, retainer_fee_cents, contract_type, monthly_fee_cents, payment_term_days, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(contract.data.id, contract.data.clientId, contract.data.billingMode, contract.data.includedVisits, contract.data.retainerFeeCents, contract.data.contractType, contract.data.monthlyFeeCents, contract.data.paymentTermDays, now());
      return reply.code(201).send({ ...contract.data, active: true });
    });

    api.delete('/contracts/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const result = db.transaction(() => {
        const id = params.data.id;
        if (!db.prepare('SELECT 1 FROM contracts WHERE id = ? AND deleted_at IS NULL').get(id)) return 'not_found';
        if (db.prepare('SELECT 1 FROM service_entries WHERE contract_id = ?').get(id)) return 'contract_has_entries';
        // Events belong to a closing, so retaining every closing also retains its events.
        if (db.prepare('SELECT 1 FROM monthly_closings WHERE contract_id = ?').get(id)) return 'contract_has_closings';
        const timestamp = now();
        db.prepare('UPDATE contracts SET deleted_at = ?, deleted_by = ? WHERE id = ?').run(timestamp, request.user.sub, id);
        db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(randomUUID(), 'contract', id, 'contract.trashed', request.user.sub, timestamp, auditContext(request).clientOrigin, auditContext(request).correlationId);
        return null;
      }).immediate();
      if (result === 'not_found') return missing(reply);
      if (result) return reply.code(409).send({ error: result });
      return reply.code(204).send();
    });

    api.post('/contracts/:id/restore', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const result = db.transaction(() => {
        const contract = db.prepare('SELECT * FROM contracts WHERE id = ?').get(params.data.id);
        if (!contract) return { error: 'not_found' };
        if (!contract.deleted_at) return { error: 'contract_not_deleted' };
        if (db.prepare('SELECT 1 FROM clients WHERE id = ? AND deleted_at IS NOT NULL').get(contract.client_id)) return { error: 'client_trashed' };
        const timestamp = now();
        db.prepare('UPDATE contracts SET deleted_at = NULL, deleted_by = NULL WHERE id = ?').run(contract.id);
        db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(randomUUID(), 'contract', contract.id, 'contract.restored', request.user.sub, timestamp, auditContext(request).clientOrigin, auditContext(request).correlationId);
        return { contract: mapContract(contract) };
      }).immediate();
      if (result.error === 'not_found') return missing(reply);
      if (result.error) return reply.code(409).send({ error: result.error });
      return result.contract;
    });

    api.get('/contracts/:id/rates', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      return db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ? ORDER BY effective_from DESC').all(params.data.id).map(mapRate);
    });
    const dayBefore = date => db.prepare("SELECT date(?, '-1 day') AS day").get(date).day;
    const dayAfter = date => db.prepare("SELECT date(?, '+1 day') AS day").get(date).day;
    const selectedSchedule = (rows, day) => rows.find(rate => rate.effective_from <= day && (!rate.effective_to || rate.effective_to >= day))?.id;
    const signature = rate => `${rate.id}:${rate.normal_rate_cents ?? ''}:${rate.extra_rate_cents ?? ''}:${rate.special_rate_cents ?? ''}:${rate.normal_start ?? ''}:${rate.normal_end ?? ''}:${rate.extra_end ?? ''}:${rate.lunch_minutes ?? ''}:${rate.dinner_minutes ?? ''}`;
    const selectedSignature = (rows, day) => {
      const rate = rows.find(item => item.effective_from <= day && (!item.effective_to || item.effective_to >= day));
      return rate ? signature(rate) : undefined;
    };
    const unchangedInClosedMonths = (contractId, current, projected) => {
      const months = db.prepare("SELECT month FROM monthly_closings WHERE contract_id = ? AND state != 'DRAFT'").all(contractId);
      const daysInMonth = db.prepare(`WITH RECURSIVE days(day) AS (
        SELECT date(? || '-01') UNION ALL SELECT date(day, '+1 day') FROM days WHERE substr(date(day, '+1 day'), 1, 7) = ?
      ) SELECT day FROM days`);
      for (const { month } of months) {
        for (const { day } of daysInMonth.all(month, month)) {
          if (selectedSignature(current, day) !== selectedSignature(projected, day)) return false;
        }
      }
      return true;
    };
    const coversRange = (rows, start, stop) => {
      let day = start;
      for (const rate of [...rows].sort((a, b) => a.effective_from.localeCompare(b.effective_from))) {
        if (rate.effective_to && rate.effective_to < day) continue;
        if (rate.effective_from > day) return false;
        if (!rate.effective_to) return true;
        if (stop && rate.effective_to >= stop) return true;
        day = dayAfter(rate.effective_to);
      }
      return false;
    };
    api.put('/contracts/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = contractUpdateInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const existing = db.prepare('SELECT client_id, contract_type, billing_mode, monthly_fee_cents, payment_term_days, included_visits, retainer_fee_cents FROM contracts WHERE id = ? AND deleted_at IS NULL').get(params.data.id);
      if (!existing) return missing(reply);
      const contractType = parsed.data.contractType ?? existing.contract_type;
      const v2 = parsed.data.billingMode === undefined;
      const includedVisits = parsed.data.includedVisits ?? (v2 ? existing.included_visits : 0);
      const retainerFeeCents = parsed.data.retainerFeeCents ?? (v2 ? existing.retainer_fee_cents : 0);
      const unchangedTerms = includedVisits === existing.included_visits && retainerFeeCents === existing.retainer_fee_cents && contractType === existing.contract_type;
      const billingMode = parsed.data.billingMode ?? (unchangedTerms ? existing.billing_mode : contractType === 'VARIABLE' && (includedVisits > 0 || retainerFeeCents > 0) ? 'RETAINER_WITH_INCLUDED_VISITS' : 'HOURLY_FROM_FIRST_VISIT');
      const contract = contractSchema.safeParse({ id: params.data.id, clientId: existing.client_id, monthlyFeeCents: existing.monthly_fee_cents, paymentTermDays: existing.payment_term_days, ...parsed.data, contractType, billingMode, includedVisits, retainerFeeCents });
      if (!contract.success) return bad(reply, contract.error.issues);
      const calculationChanged = contract.data.billingMode !== existing.billing_mode
        || contract.data.includedVisits !== existing.included_visits
        || contract.data.retainerFeeCents !== existing.retainer_fee_cents
        || contract.data.contractType !== existing.contract_type
        || contract.data.monthlyFeeCents !== existing.monthly_fee_cents;
      const guarded = db.transaction(() => {
        if (calculationChanged && db.prepare("SELECT 1 FROM monthly_closings WHERE contract_id = ? AND state != 'DRAFT'").get(params.data.id)) return { error: 'closed_month_immutable' };
        if (contract.data.contractType !== existing.contract_type && db.prepare('SELECT 1 FROM service_entries WHERE contract_id = ? LIMIT 1').get(params.data.id)) return { error: 'contract_type_has_entries' };
        db.prepare('UPDATE contracts SET billing_mode = ?, included_visits = ?, retainer_fee_cents = ?, contract_type = ?, monthly_fee_cents = ?, payment_term_days = ? WHERE id = ?')
          .run(contract.data.billingMode, contract.data.includedVisits, contract.data.retainerFeeCents, contract.data.contractType, contract.data.monthlyFeeCents, contract.data.paymentTermDays, params.data.id);
        return {};
      }).immediate();
      if (guarded.error) return reply.code(409).send({ error: guarded.error });
      return { ...contract.data, active: true };
    });

    api.put('/contracts/:id/rates/:rateId', async (request, reply) => {
      const params = rateParams.safeParse(request.params);
      const parsed = rateUpdateInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const target = db.prepare('SELECT * FROM rate_schedules WHERE id = ? AND contract_id = ? AND EXISTS (SELECT 1 FROM contracts WHERE id = ? AND deleted_at IS NULL)').get(params.data.rateId, params.data.id, params.data.id);
      if (!target) return missing(reply);
      const schedule = effectiveRateScheduleSchema.safeParse({
        id: target.id, contractId: params.data.id, effectiveFrom: parsed.data.effectiveFrom, effectiveTo: parsed.data.effectiveTo,
        parameters: {
          normalStart: parsed.data.normalStart, normalEnd: parsed.data.normalEnd, extraEnd: parsed.data.extraEnd,
          normalRateCents: parsed.data.normalRateCents, extraRateCents: parsed.data.extraRateCents, specialRateCents: parsed.data.specialRateCents,
          lunchMinutes: parsed.data.lunchMinutes, dinnerMinutes: parsed.data.dinnerMinutes
        }
      });
      if (!schedule.success) return bad(reply, schedule.error.issues);
      const result = db.transaction(() => {
        const from = schedule.data.effectiveFrom;
        const clash = db.prepare('SELECT 1 FROM rate_schedules WHERE contract_id = ? AND id != ? AND effective_from = ?').get(params.data.id, target.id, from);
        if (clash) return { error: 'duplicate_effective_from' };
        const previous = db.prepare(`SELECT * FROM rate_schedules WHERE contract_id = ? AND id != ? AND effective_from < ?
          ORDER BY effective_from DESC, created_at DESC, id DESC LIMIT 1`).get(params.data.id, target.id, from);
        const next = db.prepare(`SELECT effective_from FROM rate_schedules WHERE contract_id = ? AND id != ? AND effective_from > ?
          ORDER BY effective_from LIMIT 1`).get(params.data.id, target.id, from);
        const end = schedule.data.effectiveTo ?? (next ? dayBefore(next.effective_from) : null);
        if (next && end && end >= next.effective_from) return { error: 'overlapping_rate_schedule' };
        if (previous && (!previous.effective_to || previous.effective_to >= from)) return { error: 'overlapping_rate_schedule' };
        const rates = db.prepare(`SELECT id, effective_from, effective_to, normal_start, normal_end, extra_end,
          normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes
          FROM rate_schedules WHERE contract_id = ? ORDER BY effective_from DESC, created_at DESC, id DESC`).all(params.data.id);
        const projected = rates.map(rate => {
          if (rate.id === target.id) return { ...rate, effective_from: from, effective_to: end,
            normal_start: schedule.data.parameters.normalStart, normal_end: schedule.data.parameters.normalEnd, extra_end: schedule.data.parameters.extraEnd,
            normal_rate_cents: schedule.data.parameters.normalRateCents, extra_rate_cents: schedule.data.parameters.extraRateCents,
            special_rate_cents: schedule.data.parameters.specialRateCents, lunch_minutes: schedule.data.parameters.lunchMinutes, dinner_minutes: schedule.data.parameters.dinnerMinutes };
          if (previous && rate.id === previous.id && previous.effective_to !== null && previous.effective_to < dayBefore(from)) return { ...rate, effective_to: dayBefore(from) };
          return rate;
        });
        projected.sort((a, b) => b.effective_from.localeCompare(a.effective_from));
        if (!coversRange(projected, target.effective_from, target.effective_to)) return { error: 'coverage_gap' };
        if (!unchangedInClosedMonths(params.data.id, rates, projected)) return { error: 'closed_month_immutable' };
        if (previous && previous.effective_to !== null && previous.effective_to < dayBefore(from)) db.prepare('UPDATE rate_schedules SET effective_to = ? WHERE id = ?').run(dayBefore(from), previous.id);
        db.prepare(`UPDATE rate_schedules SET effective_from = ?, effective_to = ?, normal_start = ?, normal_end = ?, extra_end = ?,
          normal_rate_cents = ?, extra_rate_cents = ?, special_rate_cents = ?, lunch_minutes = ?, dinner_minutes = ? WHERE id = ?`)
          .run(from, end, schedule.data.parameters.normalStart, schedule.data.parameters.normalEnd, schedule.data.parameters.extraEnd,
            schedule.data.parameters.normalRateCents, schedule.data.parameters.extraRateCents, schedule.data.parameters.specialRateCents,
            schedule.data.parameters.lunchMinutes, schedule.data.parameters.dinnerMinutes, target.id);
        return { end };
      }).immediate();
      if (result.error) return reply.code(409).send({ error: result.error });
      return mapRate(db.prepare('SELECT * FROM rate_schedules WHERE id = ?').get(target.id));
    });

    api.delete('/contracts/:id/rates/:rateId', async (request, reply) => {
      const params = rateParams.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const target = db.prepare('SELECT * FROM rate_schedules WHERE id = ? AND contract_id = ? AND EXISTS (SELECT 1 FROM contracts WHERE id = ? AND deleted_at IS NULL)').get(params.data.rateId, params.data.id, params.data.id);
      if (!target) return missing(reply);
      const result = db.transaction(() => {
        const rates = db.prepare('SELECT id, effective_from, effective_to FROM rate_schedules WHERE contract_id = ? ORDER BY effective_from DESC, created_at DESC, id DESC').all(params.data.id);
        if (rates.length <= 1) return { error: 'last_rate_schedule' };
        const previous = rates.find(rate => rate.id !== target.id && rate.effective_from < target.effective_from);
        const extendTo = previous ? (previous.effective_to === null || target.effective_to === null ? null : (previous.effective_to > target.effective_to ? previous.effective_to : target.effective_to)) : null;
        const projected = rates.filter(rate => rate.id !== target.id).map(rate => {
          if (previous && rate.id === previous.id) return { ...rate, effective_to: extendTo };
          return rate;
        });
        projected.sort((a, b) => b.effective_from.localeCompare(a.effective_from));
        // Deleting the oldest period removes the arrangement it described; it must never re-date the
        // following period to start earlier, which would silently price months it never covered
        // (R3-H01). Contiguity is therefore required only from the remaining earliest date on.
        const remainingStart = projected.at(-1)?.effective_from ?? null;
        if (!previous && projected.length && !coversRange(projected, remainingStart, null)) return { error: 'coverage_gap' };
        if (previous && !coversRange(projected, target.effective_from, target.effective_to)) return { error: 'coverage_gap' };
        if (!unchangedInClosedMonths(params.data.id, rates, projected)) return { error: 'closed_month_immutable' };
        if (previous) db.prepare('UPDATE rate_schedules SET effective_to = ? WHERE id = ?').run(extendTo, previous.id);
        db.prepare('DELETE FROM rate_schedules WHERE id = ?').run(target.id);
        return {};
      }).immediate();
      if (result.error) return reply.code(409).send({ error: result.error });
      return reply.code(204).send();
    });

    api.post('/contracts/:id/rates', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = rateInput.safeParse({ ...request.body, contractId: request.params.id });
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const contract = db.prepare('SELECT client_id FROM contracts WHERE id = ? AND deleted_at IS NULL').get(params.data.id);
      if (!contract) return missing(reply);
      const { contractId: _contractId, ...flat } = parsed.data;
      const schedule = effectiveRateScheduleSchema.safeParse({
        id: randomUUID(), contractId: params.data.id, effectiveFrom: flat.effectiveFrom, effectiveTo: flat.effectiveTo,
        parameters: {
          normalStart: flat.normalStart, normalEnd: flat.normalEnd, extraEnd: flat.extraEnd,
          normalRateCents: flat.normalRateCents, extraRateCents: flat.extraRateCents, specialRateCents: flat.specialRateCents,
          lunchMinutes: flat.lunchMinutes, dinnerMinutes: flat.dinnerMinutes
        }
      });
      if (!schedule.success) return bad(reply, schedule.error.issues);
      const result = db.transaction(() => {
        const from = schedule.data.effectiveFrom;
        if (db.prepare('SELECT 1 FROM rate_schedules WHERE contract_id = ? AND effective_from = ?').get(params.data.id, from)) return { error: 'duplicate_effective_from' };
        const previous = db.prepare(`SELECT * FROM rate_schedules WHERE contract_id = ? AND effective_from < ?
          ORDER BY effective_from DESC, created_at DESC, id DESC LIMIT 1`).get(params.data.id, from);
        const next = db.prepare(`SELECT effective_from FROM rate_schedules WHERE contract_id = ? AND effective_from > ?
          ORDER BY effective_from LIMIT 1`).get(params.data.id, from);
        const end = schedule.data.effectiveTo ?? (next ? dayBefore(next.effective_from) : null);
        if (next && end >= next.effective_from) return { error: 'overlapping_rate_schedule' };
        // Chaining (auditoria 1712I): an open previous vintage closes the day before
        // the new one starts whether or not the new vintage carries its own explicit
        // end. Requiring an empty «Válida até» made the explicit-end path a dead end —
        // the create was rejected as overlapping the still-open previous, and closing
        // the previous by hand was rejected as a coverage gap. A previous vintage with
        // its own explicit end is never shortened silently: a real overlap with it
        // still rejects in the overlap check below.
        const autoClose = previous?.effective_to === null;
        const overlap = db.prepare(`SELECT 1 FROM rate_schedules WHERE contract_id = ? AND id != ?
          AND effective_from <= coalesce(?, '9999-12-31') AND (effective_to IS NULL OR effective_to >= ?) LIMIT 1`)
          .get(params.data.id, autoClose ? previous.id : '', end, from);
        if (overlap) return { error: 'overlapping_rate_schedule' };
        // Compare the selected schedule on every closed date, including legacy fallback
        // after a later finite range. No stored rows are changed before this check.
        const rates = db.prepare(`SELECT id, effective_from, effective_to FROM rate_schedules WHERE contract_id = ?
          ORDER BY effective_from DESC, created_at DESC, id DESC`).all(params.data.id);
        const projected = rates.map(rate => autoClose && rate.id === previous.id
          ? { ...rate, effective_to: dayBefore(from) } : rate);
        projected.push({ id: schedule.data.id, effective_from: from, effective_to: end });
        // The new start is unique; stable sorting keeps the SQL tie order of legacy rows.
        projected.sort((a, b) => b.effective_from.localeCompare(a.effective_from));
        const selected = (rows, day) => rows.find(rate => rate.effective_from <= day && (!rate.effective_to || rate.effective_to >= day))?.id;
        const closed = db.prepare("SELECT month FROM monthly_closings WHERE contract_id = ? AND state != 'DRAFT' AND month >= substr(?, 1, 7)").all(params.data.id, from);
        const daysInMonth = db.prepare(`WITH RECURSIVE days(day) AS (
          SELECT date(? || '-01') UNION ALL SELECT date(day, '+1 day') FROM days WHERE substr(date(day, '+1 day'), 1, 7) = ?
        ) SELECT day FROM days`);
        for (const { month } of closed) {
          for (const { day } of daysInMonth.all(month, month)) {
            if (selected(rates, day) !== selected(projected, day)) return { error: 'closed_month_immutable' };
          }
        }
        if (autoClose) db.prepare('UPDATE rate_schedules SET effective_to = ? WHERE id = ?').run(dayBefore(from), previous.id);
        db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end,
          normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(schedule.data.id, params.data.id, from, end, schedule.data.parameters.normalStart, schedule.data.parameters.normalEnd, schedule.data.parameters.extraEnd, schedule.data.parameters.normalRateCents, schedule.data.parameters.extraRateCents, schedule.data.parameters.specialRateCents, schedule.data.parameters.lunchMinutes, schedule.data.parameters.dinnerMinutes, now());
        return { end };
      }).immediate();
      if (result.error) return reply.code(409).send({ error: result.error });
      return reply.code(201).send({ ...schedule.data, effectiveTo: result.end });
    });
  }, { prefix: '/api' });
}
