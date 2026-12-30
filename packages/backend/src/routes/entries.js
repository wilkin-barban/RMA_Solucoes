import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { serviceEntrySchema } from '@rma/contracts';
import { calculateEntry, resolveSchedule } from '../services/calculation.js';
import { recordMissingScheduleNotice } from '../services/notification-inbox.js';
import { auditContext } from '../services/request-context.js';

const now = () => new Date().toISOString();
const idParam = z.object({ id: z.uuid() });
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const entryInput = z.strictObject({
  clientUuid: z.uuid(), contractId: z.uuid(), date: z.iso.date(),
  attendance: z.enum(['BILLED', 'UNBILLED_SERVICE', 'ABSENCE']),
  start: time.optional(), end: time.optional(), lunch: z.boolean().default(false), dinner: z.boolean().default(false),
  lunchMinutes: z.number().int().min(0).max(1440).nullable().optional(), dinnerMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  holiday: z.boolean().default(false), chargeTreatment: z.enum(['INCLUDED','EXTRA']).optional(), note: z.string().max(2000).optional(),
  equipmentIds: z.array(z.uuid()).default([]),
  materials: z.array(z.strictObject({ description: z.string().min(1).max(200), quantity: z.number().positive(), unitPriceCents: z.number().int().nonnegative().optional() })).default([])
}).refine(value => !(value.lunch && value.lunchMinutes === 0) && !(value.dinner && value.dinnerMinutes === 0), 'Selected meal duration must be positive');
const previewEntryInput = entryInput.extend({ id: z.uuid().optional() });
const invalidHoliday = (db, entry) => entry.holiday && !db.prepare('SELECT 1 FROM holidays WHERE date = ? AND enabled = 1').get(entry.date);
const closed = (db, contractId, date) => db.prepare(`SELECT 1 FROM monthly_closings WHERE contract_id = ? AND month = ? AND state != 'DRAFT'`).get(contractId, date.slice(0, 7));
const bad = (reply, issues) => reply.code(400).send({ error: 'invalid_request', issues });
const missing = reply => reply.code(404).send({ error: 'not_found' });

export const mapEntry = row => ({
  id: row.id, clientUuid: row.client_uuid, contractId: row.contract_id, date: row.date, attendance: row.attendance,
  start: row.start_time ?? null, end: row.end_time ?? null, lunch: row.lunch === 1, dinner: row.dinner === 1,
  lunchMinutes: row.lunch_minutes_explicit === 1 ? row.lunch_minutes : null, dinnerMinutes: row.dinner_minutes_explicit === 1 ? row.dinner_minutes : null,
  holiday: row.holiday === 1, chargeTreatment: row.charge_treatment ?? null, note: row.note ?? null, createdAt: row.created_at
});

function loadEntry(db, id) {
  const entry = db.prepare('SELECT * FROM service_entries WHERE id = ?').get(id);
  if (!entry) return null;
  entry.equipmentIds = db.prepare('SELECT equipment_id FROM entry_equipments WHERE entry_id = ?').all(id).map(row => row.equipment_id);
  entry.materials = db.prepare('SELECT id, description, quantity, unit_price_cents AS unitPriceCents FROM entry_materials WHERE entry_id = ?').all(id);
  entry.attachments = db.prepare('SELECT id, filename, content_type AS contentType FROM entry_attachments WHERE entry_id = ?').all(id);
  return { ...mapEntry(entry), equipmentIds: entry.equipmentIds, materials: entry.materials, attachments: entry.attachments };
}

export function registerEntries(app, { db }) {
  const dateBR = iso => iso ? iso.split('-').reverse().join('/') : '';
  const quotaShiftBlocked = (contractId, date, excludeId = '') => {
    const contract = db.prepare('SELECT billing_mode, included_visits, contract_type FROM contracts WHERE id = ?').get(contractId);
    if (!contract || contract.contract_type === 'FIXED_MONTHLY' || contract.billing_mode !== 'RETAINER_WITH_INCLUDED_VISITS' || contract.included_visits <= 0) return null;
    const month = date.slice(0, 7);
    const later = db.prepare(`SELECT 1 FROM service_entries WHERE contract_id = ? AND attendance = 'BILLED'
      AND date >= ? AND date <= ? AND date > ? AND id != ? LIMIT 1`).get(contractId, `${month}-01`, `${month}-31`, date, excludeId);
    if (!later) return null;
    const rows = db.prepare(`SELECT id, date FROM service_entries WHERE contract_id = ? AND date >= ? AND date <= ?
      AND attendance = 'BILLED' ORDER BY date, rowid`).all(contractId, `${month}-01`, `${month}-31`);
    for (let index = contract.included_visits; index < rows.length; index += 1) {
      try { resolveSchedule(db, contractId, rows[index].date); }
      catch (problem) { if (problem.code === 'missing_rate_schedule') return rows[index].date; throw problem; }
    }
    return null;
  };
  const quotaShiftError = affectedDate => reply => reply.code(409).send({
    error: 'quota_shift_requires_rate',
    message: `A visita de ${dateBR(affectedDate)} passaria a ser excedente e não há vigência que cubra essa data.`,
    detail: 'Cadastre uma vigência em Parâmetros › Histórico de tarifas ou registre a visita como serviço sem cobrança e tente novamente.'
  });
  // Exact repetition guard (decisão de Wilkin, 26/12/2026): two real services on the
  // same day, each with its own schedule, are legitimate and stay allowed; a visit
  // that repeats another one of the same contract field for field — same date, same
  // start, same end, same attendance type — is a duplicated launch that would bill
  // the month twice in silence, so the write is refused outright. The clientUuid
  // idempotent replay is untouched: it is answered earlier in the create handler,
  // so a retry of the same draft still returns 200 with the stored entry, never
  // this 409. IS (not =) so a time-less absence
  // also compares equal to another time-less absence.
  const duplicateVisit = (contractId, data, excludeId = '') => db.prepare(`SELECT date, start_time, end_time FROM service_entries
    WHERE contract_id = ? AND date = ? AND start_time IS ? AND end_time IS ? AND attendance = ? AND id != ? LIMIT 1`)
    .get(contractId, data.date, data.start ?? null, data.end ?? null, data.attendance, excludeId);
  const duplicateVisitError = existing => reply => reply.code(409).send({
    error: 'duplicate_visit',
    message: `Já existe uma visita com a mesma data, o mesmo horário e o mesmo tipo: ${dateBR(existing.date)}${existing.start_time && existing.end_time ? `, das ${existing.start_time} às ${existing.end_time}` : ''}.`,
    detail: 'Se o lançamento foi repetido por engano, edite a visita existente em vez de criar outra; para um segundo atendimento no mesmo dia, lance com o horário real dele.'
  });

  // Equal-window guard (auditoria 2026-12, B9 — decisão de Wilkin, 26/12/2026): an
  // overnight visit is real — end before start crosses midnight and calculates its
  // hours — but a window that starts and ends at the same time is a typing slip, not
  // a 24-hour shift and not a zero-length one. The two readings of it disagreed
  // (calculateVisit read 0 minutes, workedMinutes read 1440), so the write itself is
  // refused and the window becomes unreachable; the arithmetic is left untouched.
  // An absence has no clock window, so the rule never reaches it. On create the
  // guard sits after the clientUuid replay: a retry of a stored draft still answers
  // 200 with the stored entry, never this 409.
  const equalWindow = data => data.attendance !== 'ABSENCE' && data.start != null && data.start === data.end;
  const equalStartEndError = start => reply => reply.code(409).send({
    error: 'equal_start_end',
    message: `O início e o fim da visita são o mesmo horário (${start}).`,
    detail: 'Uma visita com início igual ao fim não tem duração para calcular: corrija o horário de fim. Se o atendimento cruza a meia-noite, o fim é o horário do dia seguinte — por exemplo, início às 22:00 e fim às 02:00.'
  });

  app.register(async api => {
    api.addHook('onRequest', app.authenticate);

    api.get('/entries', async (request, reply) => {
      const query = z.strictObject({ contractId: z.uuid().optional(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() }).safeParse(request.query);
      if (!query.success) return bad(reply, query.error.issues);
      if (Boolean(query.data.contractId) !== Boolean(query.data.month)) return reply.code(400).send({ error: 'invalid_request' });
      const rows = query.data.contractId
        ? db.prepare('SELECT id FROM service_entries WHERE contract_id = ? AND date >= ? AND date <= ? ORDER BY date, created_at').all(query.data.contractId, `${query.data.month}-01`, `${query.data.month}-31`)
        : db.prepare('SELECT id FROM service_entries ORDER BY date DESC LIMIT 200').all();
      return rows.map(row => loadEntry(db, row.id));
    });

    api.get('/entries/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const entry = loadEntry(db, params.data.id);
      return entry ?? missing(reply);
    });

    api.get('/entries/:id/calculation', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const row = db.prepare(`SELECT e.*, c.billing_mode, c.included_visits FROM service_entries e JOIN contracts c ON c.id = e.contract_id WHERE e.id = ?`).get(params.data.id);
      if (!row) return missing(reply);
      return calculateEntry(db, row.contract_id, row);
    });

    api.post('/entries/preview', async (request, reply) => {
      const parsed = previewEntryInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      const { id, ...input } = parsed.data;
      if (invalidHoliday(db, input)) return reply.code(400).send({ error: 'invalid_holiday' });
      if (equalWindow(input)) return equalStartEndError(input.start)(reply);
      const entry = serviceEntrySchema.safeParse({ id: randomUUID(), ...input });
      if (!entry.success) return bad(reply, entry.error.issues);
      const contract = db.prepare('SELECT contract_type FROM contracts WHERE id = ? AND deleted_at IS NULL').get(input.contractId);
      if (!contract) return missing(reply);
      if (contract.contract_type !== 'FIXED_MONTHLY' && input.chargeTreatment) return reply.code(400).send({ error: 'charge_treatment_not_supported' });
      if (contract.contract_type === 'FIXED_MONTHLY' && !input.chargeTreatment) return reply.code(400).send({ error: 'charge_treatment_required' });
      return calculateEntry(db, input.contractId, {
        id, date: input.date, start_time: input.start ?? null, end_time: input.end ?? null,
        attendance: input.attendance, charge_treatment: input.chargeTreatment ?? null, lunch: Number(input.lunch), dinner: Number(input.dinner), lunch_minutes: input.lunchMinutes ?? null, dinner_minutes: input.dinnerMinutes ?? null, lunch_minutes_explicit: Number(input.lunchMinutes != null), dinner_minutes_explicit: Number(input.dinnerMinutes != null), holiday: Number(input.holiday)
      });
    });

    api.post('/entries', async (request, reply) => {
      const parsed = entryInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      const entry = serviceEntrySchema.safeParse({ id: randomUUID(), ...parsed.data });
      if (!entry.success) return bad(reply, entry.error.issues);
      if (parsed.data.chargeTreatment && db.prepare("SELECT 1 FROM contracts WHERE id = ? AND contract_type != 'FIXED_MONTHLY'").get(parsed.data.contractId)) return reply.code(400).send({ error: 'charge_treatment_not_supported' });
      const existing = db.prepare('SELECT * FROM service_entries WHERE client_uuid = ?').get(parsed.data.clientUuid);
      if (existing) {
        // The replay carries the amount too when the stored row still calculates, so the panel
        // shows the saved value at once; a legacy row that no longer calculates (the error state
        // the list renders per row) keeps the plain replay it always had.
        let amountCents;
        try { amountCents = calculateEntry(db, existing.contract_id, existing).amountCents; } catch { amountCents = undefined; }
        return reply.code(200).send({ ...loadEntry(db, existing.id), ...(amountCents == null ? {} : { amountCents }), idempotent: true });
      }
      if (equalWindow(parsed.data)) return equalStartEndError(parsed.data.start)(reply);
      if (invalidHoliday(db, parsed.data)) return reply.code(400).send({ error: 'invalid_holiday' });
      if (new Set(parsed.data.equipmentIds).size !== parsed.data.equipmentIds.length) return reply.code(400).send({ error: 'duplicate_equipment' });
      const contract = db.prepare('SELECT client_id, contract_type FROM contracts WHERE id = ? AND deleted_at IS NULL').get(parsed.data.contractId);
      if (!contract) return missing(reply);
      if (contract.contract_type !== 'FIXED_MONTHLY' && parsed.data.chargeTreatment) return reply.code(400).send({ error: 'charge_treatment_not_supported' });
      if (contract.contract_type === 'FIXED_MONTHLY' && !parsed.data.chargeTreatment) return reply.code(400).send({ error: 'charge_treatment_required' });
      if (closed(db, parsed.data.contractId, parsed.data.date)) return reply.code(409).send({ error: 'closed_month_immutable' });
      const duplicate = duplicateVisit(parsed.data.contractId, parsed.data);
      if (duplicate) return duplicateVisitError(duplicate)(reply);
      for (const equipmentId of parsed.data.equipmentIds) {
        if (!db.prepare('SELECT 1 FROM equipments WHERE id = ? AND client_id = ?').get(equipmentId, contract.client_id)) return reply.code(400).send({ error: 'equipment_client_mismatch', equipmentId });
      }
      const id = entry.data.id;
      let affectedDate = null;
      let savedAmountCents = null;
      try { db.transaction(() => {
        db.prepare(`INSERT INTO service_entries (id, client_uuid, contract_id, date, attendance, start_time, end_time, lunch, dinner, lunch_minutes, dinner_minutes, lunch_minutes_explicit, dinner_minutes_explicit, holiday, holiday_legacy, charge_treatment, note, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`)
          .run(id, entry.data.clientUuid, entry.data.contractId, entry.data.date, entry.data.attendance, entry.data.start ?? null, entry.data.end ?? null, Number(entry.data.lunch ?? false), Number(entry.data.dinner ?? false), entry.data.lunch ? entry.data.lunchMinutes ?? null : null, entry.data.dinner ? entry.data.dinnerMinutes ?? null : null, Number(Boolean(entry.data.lunch) && entry.data.lunchMinutes != null), Number(Boolean(entry.data.dinner) && entry.data.dinnerMinutes != null), Number(entry.data.holiday ?? false), entry.data.chargeTreatment ?? null, entry.data.note ?? null, now(), now());
        for (const equipmentId of parsed.data.equipmentIds) db.prepare('INSERT INTO entry_equipments (entry_id, equipment_id) VALUES (?, ?)').run(id, equipmentId);
        for (const material of parsed.data.materials) db.prepare('INSERT INTO entry_materials (id, entry_id, description, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), id, material.description, material.quantity, material.unitPriceCents ?? null);
        affectedDate = entry.data.attendance === 'BILLED' ? quotaShiftBlocked(entry.data.contractId, entry.data.date) : null;
        if (affectedDate) throw Object.assign(new Error('quota shift'), { code: 'quota_shift_requires_rate' });
        // E4 (auditoria 1712I): this save path never calculated the entry itself, so a
        // chargeable visit on a date with no covering vigência persisted and only
        // failed later, per row, as «Erro · recalcular» — while the preview had already
        // answered 409. Calculate the stored row inside the transaction: a missing
        // schedule aborts the write, nothing is persisted, and the operator gets the
        // same actionable 409 the preview gives. Visits the calculation tolerates
        // without a schedule (incluída na cota, sem cobrança, ausência) keep saving.
        // The result rides the response as amountCents (auditoria 1712J, H1): the panel was
        // throwing this value away and asking for it again row by row after every save.
        savedAmountCents = calculateEntry(db, entry.data.contractId, db.prepare('SELECT * FROM service_entries WHERE id = ?').get(id)).amountCents;
      })(); } catch (problem) {
        // Fase 0.3: a chargeable save refused for lack of a covering vigência persists
        // nothing, so the mailbox sweep can never see it; report the refusal (guarded,
        // once per contract and date) and let the same 409 leave exactly as before.
        if (problem.code === 'missing_rate_schedule') recordMissingScheduleNotice(db, { contractId: parsed.data.contractId, date: parsed.data.date, ...auditContext(request) });
        if (problem.code !== 'quota_shift_requires_rate') throw problem;
      }
      if (affectedDate) return quotaShiftError(affectedDate)(reply);
      return reply.code(201).send({ ...loadEntry(db, id), amountCents: savedAmountCents });
    });

    api.put('/entries/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = entryInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const current = db.prepare('SELECT * FROM service_entries WHERE id = ?').get(params.data.id);
      if (!current) return missing(reply);
      const currentContract = db.prepare('SELECT client_id FROM contracts WHERE id = ?').get(current.contract_id);
      if (!currentContract) return missing(reply);
      if (invalidHoliday(db, parsed.data) && !(current.holiday === 1 && current.date === parsed.data.date)) return reply.code(400).send({ error: 'invalid_holiday' });
      if (new Set(parsed.data.equipmentIds).size !== parsed.data.equipmentIds.length) return reply.code(400).send({ error: 'duplicate_equipment' });
      if (closed(db, current.contract_id, current.date) || closed(db, parsed.data.contractId, parsed.data.date)) return reply.code(409).send({ error: 'closed_month_immutable' });
      const contract = db.prepare('SELECT client_id, contract_type FROM contracts WHERE id = ? AND deleted_at IS NULL').get(parsed.data.contractId);
      if (!contract) return missing(reply);
      // A visit belongs to one client: moving it to a contract of another client would
      // drag its equipment, parts and monthly totals across the tenant boundary. Only
      // another contract of the same client is a legitimate edit.
      if (contract.client_id !== currentContract.client_id) return reply.code(400).send({ error: 'contract_client_mismatch' });
      if (contract.contract_type !== 'FIXED_MONTHLY' && (parsed.data.chargeTreatment || (current.contract_id !== parsed.data.contractId && current.charge_treatment))) return reply.code(400).send({ error: 'charge_treatment_not_supported' });
      if (contract.contract_type === 'FIXED_MONTHLY' && !(parsed.data.chargeTreatment ?? (current.contract_id === parsed.data.contractId ? current.charge_treatment : null))) return reply.code(400).send({ error: 'charge_treatment_required' });
      if (equalWindow(parsed.data)) return equalStartEndError(parsed.data.start)(reply);
      const duplicate = duplicateVisit(parsed.data.contractId, parsed.data, params.data.id);
      if (duplicate) return duplicateVisitError(duplicate)(reply);
      for (const equipmentId of parsed.data.equipmentIds) {
        if (!db.prepare('SELECT 1 FROM equipments WHERE id = ? AND client_id = ?').get(equipmentId, contract.client_id)) return reply.code(400).send({ error: 'equipment_client_mismatch', equipmentId });
      }
      const entry = serviceEntrySchema.safeParse({ id: params.data.id, ...parsed.data });
      if (!entry.success) return bad(reply, entry.error.issues);
      const lunchMinutes = parsed.data.lunch ? (parsed.data.lunchMinutes === undefined ? current.lunch_minutes : parsed.data.lunchMinutes) : null;
      const dinnerMinutes = parsed.data.dinner ? (parsed.data.dinnerMinutes === undefined ? current.dinner_minutes : parsed.data.dinnerMinutes) : null;
      const lunchExplicit = parsed.data.lunch && (parsed.data.lunchMinutes === undefined ? current.lunch_minutes_explicit : parsed.data.lunchMinutes != null);
      const dinnerExplicit = parsed.data.dinner && (parsed.data.dinnerMinutes === undefined ? current.dinner_minutes_explicit : parsed.data.dinnerMinutes != null);
      let affectedDate = null;
      let savedAmountCents = null;
      try { db.transaction(() => {
        db.prepare(`UPDATE service_entries SET contract_id = ?, date = ?, attendance = ?, start_time = ?, end_time = ?, lunch = ?, dinner = ?, lunch_minutes = ?, dinner_minutes = ?, lunch_minutes_explicit = ?, dinner_minutes_explicit = ?, holiday = ?, holiday_legacy = ?, charge_treatment = ?, note = ?, updated_at = ? WHERE id = ?`)
          .run(entry.data.contractId, entry.data.date, entry.data.attendance, entry.data.start ?? null, entry.data.end ?? null, Number(entry.data.lunch ?? false), Number(entry.data.dinner ?? false), lunchMinutes, dinnerMinutes, Number(lunchExplicit), Number(dinnerExplicit), Number(entry.data.holiday ?? false), current.date === entry.data.date && current.holiday === 1 && entry.data.holiday ? current.holiday_legacy : 0, entry.data.chargeTreatment ?? current.charge_treatment, entry.data.note ?? null, now(), params.data.id);
        db.prepare('DELETE FROM entry_equipments WHERE entry_id = ?').run(params.data.id);
        db.prepare('DELETE FROM entry_materials WHERE entry_id = ?').run(params.data.id);
        for (const equipmentId of parsed.data.equipmentIds) db.prepare('INSERT INTO entry_equipments (entry_id, equipment_id) VALUES (?, ?)').run(params.data.id, equipmentId);
        for (const material of parsed.data.materials) db.prepare('INSERT INTO entry_materials (id, entry_id, description, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), params.data.id, material.description, material.quantity, material.unitPriceCents ?? null);
        affectedDate = entry.data.attendance === 'BILLED' ? quotaShiftBlocked(entry.data.contractId, entry.data.date, params.data.id) : null;
        if (affectedDate) throw Object.assign(new Error('quota shift'), { code: 'quota_shift_requires_rate' });
        // Same E4 gate as the create path: an edit that leaves a chargeable visit on a
        // date with no covering vigência aborts, and the stored visit keeps its data.
        // Its amount rides the response too, for the same 1712J-H1 reason as the create path.
        savedAmountCents = calculateEntry(db, entry.data.contractId, db.prepare('SELECT * FROM service_entries WHERE id = ?').get(params.data.id)).amountCents;
      })(); } catch (problem) {
        // Fase 0.3: a chargeable save refused for lack of a covering vigência persists
        // nothing, so the mailbox sweep can never see it; report the refusal (guarded,
        // once per contract and date) and let the same 409 leave exactly as before.
        if (problem.code === 'missing_rate_schedule') recordMissingScheduleNotice(db, { contractId: parsed.data.contractId, date: parsed.data.date, ...auditContext(request) });
        if (problem.code !== 'quota_shift_requires_rate') throw problem;
      }
      if (affectedDate) return quotaShiftError(affectedDate)(reply);
      return { ...loadEntry(db, params.data.id), amountCents: savedAmountCents };
    });

    api.delete('/entries/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const current = db.prepare('SELECT contract_id, date FROM service_entries WHERE id = ?').get(params.data.id);
      if (!current) return missing(reply);
      if (closed(db, current.contract_id, current.date)) return reply.code(409).send({ error: 'closed_month_immutable' });
      // Parts reference the entry without ON DELETE CASCADE: deleting first
      // used to explode as an unhandled FK 500 behind the generic panel
      // message (QA 1512, 16/12/2026). Name the blocker and the way out.
      const parts = db.prepare('SELECT count(*) AS n FROM parts WHERE entry_id = ?').get(params.data.id).n;
      if (parts > 0) return reply.code(409).send({ error: 'entry_has_parts', parts });
      // Attachments are managed only in the Android app: letting the entry go
      // would cascade and silently destroy evidence no other client can
      // restore or manage. Name the blocker and the way out, like parts above.
      const attachments = db.prepare('SELECT count(*) AS n FROM entry_attachments WHERE entry_id = ?').get(params.data.id).n;
      if (attachments > 0) return reply.code(409).send({ error: 'entry_has_attachments', attachments });
      // With parts and attachments both refused above, no stored file can
      // belong to the entry anymore, so nothing remains to clean from disk.
      db.prepare('DELETE FROM service_entries WHERE id = ?').run(params.data.id);
      return reply.code(204).send();
    });
  }, { prefix: '/api' });
}
