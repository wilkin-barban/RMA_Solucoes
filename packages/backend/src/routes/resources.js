import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { clientSchema, contractSchema, effectiveRateScheduleSchema, equipmentSchema, holidaySchema } from '@rma/contracts';

const idParam = z.object({ id: z.uuid() });
const now = () => new Date().toISOString();
const clientInput = z.strictObject({ name: z.string().min(1).max(200).regex(/\S/) });
const equipmentInput = clientInput.extend({ clientId: z.uuid(), category: z.string().min(1).max(40).default('other') });
const holidayInput = holidaySchema.pick({ date: true, name: true }).extend({ scope: z.enum(['national', 'state', 'municipal']) });
const contractInput = z.strictObject({
  clientId: z.uuid(), billingMode: z.enum(['HOURLY_FROM_FIRST_VISIT', 'RETAINER_WITH_INCLUDED_VISITS']),
  includedVisits: z.number().int().nonnegative().default(0), retainerFeeCents: z.number().int().nonnegative().default(0)
});
const rateInput = z.strictObject({
  contractId: z.uuid(), effectiveFrom: z.iso.date(), effectiveTo: z.iso.date().nullable().default(null),
  normalStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), normalEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), extraEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  normalRateCents: z.number().int().nonnegative(), extraRateCents: z.number().int().nonnegative(), specialRateCents: z.number().int().nonnegative(),
  lunchMinutes: z.number().int().nonnegative().max(1440).default(60), dinnerMinutes: z.number().int().nonnegative().max(1440).default(60)
});

const mapClient = row => ({ id: row.id, name: row.name });
const mapEquipment = row => ({ id: row.id, clientId: row.client_id, name: row.name, category: row.category });
const mapHoliday = row => ({ date: row.date, name: row.name, scope: row.scope });
const mapContract = row => ({ id: row.id, clientId: row.client_id, billingMode: row.billing_mode, includedVisits: row.included_visits, retainerFeeCents: row.retainer_fee_cents, active: row.active === 1 });
export const mapRate = row => ({
  id: row.id, contractId: row.contract_id, effectiveFrom: row.effective_from, effectiveTo: row.effective_to,
  normalStart: row.normal_start, normalEnd: row.normal_end, extraEnd: row.extra_end,
  normalRateCents: row.normal_rate_cents, extraRateCents: row.extra_rate_cents, specialRateCents: row.special_rate_cents,
  lunchMinutes: row.lunch_minutes, dinnerMinutes: row.dinner_minutes
});

const bad = (reply, issues) => reply.code(400).send({ error: 'invalid_request', issues });
const missing = reply => reply.code(404).send({ error: 'not_found' });

export function registerResources(app, { db }) {
  app.register(async api => {
    api.addHook('onRequest', app.authenticate);

    api.get('/clients', async () => db.prepare('SELECT id, name FROM clients ORDER BY name').all().map(mapClient));
    api.post('/clients', async (request, reply) => {
      const parsed = clientInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      const record = { id: randomUUID(), name: parsed.data.name };
      db.prepare('INSERT INTO clients (id, name, created_at) VALUES (?, ?, ?)').run(record.id, record.name, now());
      return reply.code(201).send(record);
    });
    api.put('/clients/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = clientInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const result = db.prepare('UPDATE clients SET name = ? WHERE id = ?').run(parsed.data.name, params.data.id);
      return result.changes ? { id: params.data.id, name: parsed.data.name } : missing(reply);
    });
    api.delete('/clients/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const result = db.transaction(() => {
        if (db.prepare('SELECT 1 FROM contracts WHERE client_id = ?').get(params.data.id)) return 'client_has_contracts';
        if (db.prepare('SELECT 1 FROM equipments WHERE client_id = ?').get(params.data.id)) return 'client_has_equipments';
        return db.prepare('DELETE FROM clients WHERE id = ?').run(params.data.id).changes ? null : 'not_found';
      }).immediate();
      if (result === 'not_found') return missing(reply);
      if (result) return reply.code(409).send({ error: result });
      return reply.code(204).send();
    });

    api.get('/equipments', async request => {
      const clientId = z.uuid().optional().safeParse(request.query.clientId);
      const rows = clientId.success && clientId.data
        ? db.prepare('SELECT * FROM equipments WHERE client_id = ? ORDER BY name').all(clientId.data)
        : db.prepare('SELECT * FROM equipments ORDER BY name').all();
      return rows.map(mapEquipment);
    });
    api.post('/equipments', async (request, reply) => {
      const parsed = equipmentInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      if (!db.prepare('SELECT 1 FROM clients WHERE id = ?').get(parsed.data.clientId)) return missing(reply);
      const record = { id: randomUUID(), ...parsed.data };
      db.prepare('INSERT INTO equipments (id, client_id, name, category, created_at) VALUES (?, ?, ?, ?, ?)').run(record.id, record.clientId, record.name, record.category, now());
      return reply.code(201).send(record);
    });
    api.put('/equipments/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = equipmentInput.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const result = db.prepare('UPDATE equipments SET client_id = ?, name = ?, category = ? WHERE id = ?').run(parsed.data.clientId, parsed.data.name, parsed.data.category, params.data.id);
      return result.changes ? { id: params.data.id, ...parsed.data } : missing(reply);
    });
    api.delete('/equipments/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      return db.prepare('DELETE FROM equipments WHERE id = ?').run(params.data.id).changes ? reply.code(204).send() : missing(reply);
    });

    api.get('/holidays', async () => db.prepare('SELECT * FROM holidays ORDER BY date').all().map(mapHoliday));
    api.post('/holidays', async (request, reply) => {
      const parsed = holidayInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      db.prepare('INSERT INTO holidays (date, name, scope) VALUES (?, ?, ?) ON CONFLICT(date) DO UPDATE SET name = excluded.name, scope = excluded.scope').run(parsed.data.date, parsed.data.name, parsed.data.scope);
      return reply.code(201).send(parsed.data);
    });
    api.delete('/holidays/:date', async (request, reply) => {
      const parsed = z.object({ date: z.iso.date() }).safeParse(request.params);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      return db.prepare('DELETE FROM holidays WHERE date = ?').run(parsed.data.date).changes ? reply.code(204).send() : missing(reply);
    });

    api.get('/contracts', async request => {
      const clientId = z.uuid().optional().safeParse(request.query.clientId);
      const rows = clientId.success && clientId.data
        ? db.prepare('SELECT * FROM contracts WHERE client_id = ? ORDER BY created_at').all(clientId.data)
        : db.prepare('SELECT * FROM contracts ORDER BY created_at').all();
      return rows.map(mapContract);
    });
    api.post('/contracts', async (request, reply) => {
      const parsed = contractInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      const contract = contractSchema.safeParse({ id: randomUUID(), ...parsed.data });
      if (!contract.success) return bad(reply, contract.error.issues);
      if (!db.prepare('SELECT 1 FROM clients WHERE id = ?').get(parsed.data.clientId)) return missing(reply);
      db.prepare('INSERT INTO contracts (id, client_id, billing_mode, included_visits, retainer_fee_cents, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(contract.data.id, contract.data.clientId, contract.data.billingMode, contract.data.includedVisits, contract.data.retainerFeeCents, now());
      return reply.code(201).send({ ...contract.data, active: true });
    });

    api.get('/contracts/:id/rates', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      return db.prepare('SELECT * FROM rate_schedules WHERE contract_id = ? ORDER BY effective_from DESC').all(params.data.id).map(mapRate);
    });
    api.post('/contracts/:id/rates', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = rateInput.safeParse({ ...request.body, contractId: request.params.id });
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const contract = db.prepare('SELECT client_id FROM contracts WHERE id = ?').get(params.data.id);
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
        const dayBefore = date => db.prepare("SELECT date(?, '-1 day') AS day").get(date).day;
        const end = schedule.data.effectiveTo ?? (next ? dayBefore(next.effective_from) : null);
        if (next && end >= next.effective_from) return { error: 'overlapping_rate_schedule' };
        const autoClose = schedule.data.effectiveTo == null && previous?.effective_to === null;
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
