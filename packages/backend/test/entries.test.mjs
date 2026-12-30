import test from 'node:test';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { setup, entryPayload, config } from './helpers.mjs';

test('service entries are idempotent by client_uuid and expose a live calculation', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const clientUuid = randomUUID();
    const first = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ clientUuid, contractId }) });
    assert.equal(first.statusCode, 201);
    const second = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ clientUuid, contractId }) });
    assert.equal(second.statusCode, 200);
    assert.equal(second.json().id, first.json().id);
    assert.equal(second.json().idempotent, true);
    const calculation = await app.inject({ method: 'GET', url: `/api/entries/${first.json().id}/calculation`, headers });
    assert.equal(calculation.json().normalMinutes, 300);
    assert.equal(calculation.json().extraMinutes, 35);
    assert.equal(calculation.json().amountCents, 116683);
    const summary = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers });
    assert.equal(summary.json().totals.amountCents, 116683);
    assert.equal(summary.json().clientName, 'Casa Croissant');
  } finally { await app.close(); }
});
test('the save responses carry the amount calculated inside the write (1712J-H1)', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().amountCents, 116683, 'the create response carries the final amount, with no second round trip');
    const id = created.json().id;
    const replay = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, clientUuid: created.json().clientUuid }) });
    assert.equal(replay.statusCode, 200);
    assert.equal(replay.json().idempotent, true);
    assert.equal(replay.json().amountCents, 116683, 'the idempotent replay carries it too');
    const updated = await app.inject({ method: 'PUT', url: `/api/entries/${id}`, headers, payload: entryPayload({ contractId, clientUuid: created.json().clientUuid, start: '13:00', end: '14:00' }) });
    assert.equal(updated.statusCode, 200, updated.body);
    assert.equal(updated.json().amountCents, 20000, 'the update response carries the recalculated amount');
    const calculation = await app.inject({ method: 'GET', url: `/api/entries/${id}/calculation`, headers });
    assert.equal(updated.json().amountCents, calculation.json().amountCents, 'and it matches the live calculation');
  } finally { await app.close(); }
});

test('rate schedules resolve by start date and hours are configurable', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const next = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-10-01', effectiveTo: null, normalStart: '09:00', normalEnd: '17:00', extraEnd: '20:00',
      normalRateCents: 21000, extraRateCents: 30000, specialRateCents: 34000, lunchMinutes: 60, dinnerMinutes: 60
    } });
    assert.equal(next.statusCode, 201);
    assert.equal((await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-11-01', effectiveTo: '2026-10-01', normalStart: '09:00', normalEnd: '17:00', extraEnd: '20:00',
      normalRateCents: 1, extraRateCents: 1, specialRateCents: 1
    } })).statusCode, 400);
    const september = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-02' }) });
    const october = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-10-05', start: '08:00', end: '10:00' }) });
    assert.equal((await app.inject({ method: 'GET', url: `/api/entries/${september.json().id}/calculation`, headers })).json().amountCents, 116683);
    assert.equal((await app.inject({ method: 'GET', url: `/api/entries/${october.json().id}/calculation`, headers })).json().amountCents, 55000);
  } finally { await app.close(); }
});

test('retainer includes the first visit and bills a second visit on the same day', async () => {
  const { app, headers, db, contractId } = await setup();
  try {
    db.prepare('UPDATE contracts SET billing_mode = ?, included_visits = 1 WHERE id = ?').run('RETAINER_WITH_INCLUDED_VISITS', contractId);
    const included = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-10', start: '09:00', end: '10:00' }) });
    const excess = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-10', start: '14:00', end: '15:00' }) });
    assert.equal((await app.inject({ method: 'GET', url: `/api/entries/${included.json().id}/calculation`, headers })).json().amountCents, 0);
    const billed = (await app.inject({ method: 'GET', url: `/api/entries/${excess.json().id}/calculation`, headers })).json();
    assert.equal(billed.amountCents, 20000);
    const summary = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers })).json();
    assert.equal(summary.totals.amountCents, 20000);
    assert.equal(summary.breakdown.bands.normal.minutes, 120, 'band minutes cover the included visit too');
    assert.equal(summary.breakdown.bands.normal.amountCents, 20000, 'band value is the excess only, never the quota again');
  } finally { await app.close(); }
});

test('preview endpoint calculates an unsaved visit without persisting it', async () => {
  const { app, headers, db, contractId } = await setup();
  try {
    const preview = await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload: entryPayload({ contractId }) });
    assert.equal(preview.statusCode, 200);
    assert.equal(preview.json().amountCents, 116683);
    assert.equal(db.prepare('SELECT count(*) c FROM service_entries').get().c, 0);
    assert.equal((await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload: entryPayload({ contractId, start: undefined, end: undefined }) })).statusCode, 400);
  } finally { await app.close(); }
});

test('same-millisecond visits keep insertion order for the retainer limit', async () => {
  const { app, headers, db, contractId } = await setup();
  try {
    db.prepare('UPDATE contracts SET billing_mode = ?, included_visits = 1 WHERE id = ?').run('RETAINER_WITH_INCLUDED_VISITS', contractId);
    const first = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-11', start: '09:00', end: '10:00' }) });
    const second = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-11', start: '14:00', end: '15:00' }) });
    db.prepare('UPDATE service_entries SET created_at = ? WHERE contract_id = ?').run('2026-09-11T12:00:00.000Z', contractId);
    const amounts = [];
    for (const entry of [first, second]) amounts.push((await app.inject({ method: 'GET', url: `/api/entries/${entry.json().id}/calculation`, headers })).json().amountCents);
    assert.deepEqual(amounts.sort((a, b) => a - b), [0, 20000]);
    const summary = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers })).json();
    assert.equal(summary.totals.amountCents, 20000);
  } finally { await app.close(); }
});

test('absence without times calculates zero instead of failing the monthly summary', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-03', attendance: 'ABSENCE', start: undefined, end: undefined }) });
    assert.equal(created.statusCode, 201);
    const calculation = await app.inject({ method: 'GET', url: `/api/entries/${created.json().id}/calculation`, headers });
    assert.equal(calculation.statusCode, 200);
    assert.equal(calculation.json().totalMinutes, 0);
    assert.equal(calculation.json().amountCents, 0);
    const summary = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers });
    assert.equal(summary.statusCode, 200);
  } finally { await app.close(); }
});

test('the database rejects billable rows without times, so only absences may omit them', async () => {
  const { app, db, contractId } = await setup();
  try {
    assert.throws(() => db.prepare(`INSERT INTO service_entries (id, client_uuid, contract_id, date, attendance, start_time, end_time, lunch, dinner, holiday, created_at, updated_at)
      VALUES (?, ?, ?, '2026-09-04', 'BILLED', NULL, NULL, 0, 0, 0, '2026-09-04T10:00:00.000Z', '2026-09-04T10:00:00.000Z')`).run(randomUUID(), randomUUID(), contractId), /CHECK constraint failed/);
  } finally { await app.close(); }
});

test('abono sem vigência registra visitas incluídas e fecha; excedente explica o problema', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE contracts SET billing_mode = 'RETAINER_WITH_INCLUDED_VISITS', included_visits = 1, retainer_fee_cents = 90000 WHERE id = ?").run(contractId);
    db.prepare('DELETE FROM rate_schedules WHERE contract_id = ?').run(contractId);
    const payload = entryPayload({ contractId });
    const preview = await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload });
    assert.equal(preview.statusCode, 200, preview.body);
    assert.equal(preview.json().included, true);
    assert.equal(preview.json().schedule, null);
    assert.equal((await app.inject({ method: 'POST', url: '/api/entries', headers, payload })).statusCode, 201);
    const summary = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers });
    assert.equal(summary.statusCode, 200, summary.body);
    const { breakdown, totals } = summary.json();
    assert.equal(breakdown.includedUsed, 1);
    assert.equal(breakdown.excessVisits, 0);
    assert.deepEqual([breakdown.visits[0].date, breakdown.visits[0].start, breakdown.visits[0].end, breakdown.visits[0].included], ['2026-09-02', '13:00', '18:35', true]);
    assert.equal(totals.amountCents, breakdown.retainerFeeCents + breakdown.visits.reduce((s, v) => s + v.amountCents, 0));
    const excess = await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload: entryPayload({ contractId, date: '2026-09-03' }) });
    assert.equal(excess.statusCode, 409);
    assert.equal(excess.json().error, 'missing_rate_schedule');
    assert.match(excess.json().detail, /vigência/i);
    const closing = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
    assert.equal(closing.statusCode, 201, closing.body);
    const sent = await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/transition`, headers, payload: { to: 'SENT' } });
    assert.equal(sent.statusCode, 200, sent.body);
  } finally { await app.close(); }
});

test('hora mantém cálculo e detalha vigência aplicada', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const payload = entryPayload({ contractId });
    const preview = await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload });
    assert.equal(preview.statusCode, 200, preview.body);
    assert.equal(preview.json().amountCents, 116683);
    assert.equal(preview.json().included, false);
    assert.equal(preview.json().schedule.effectiveFrom, '2026-01-01');
    await app.inject({ method: 'POST', url: '/api/entries', headers, payload });
    const result = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers })).json();
    assert.equal(result.totals.amountCents, result.breakdown.visits[0].amountCents);
    assert.equal(result.breakdown.bands.normal.rateCents, 20000);
  } finally { await app.close(); }
});

test('ausência e serviço não cobrado não exigem vigência nem consomem a franquia', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE contracts SET billing_mode = 'RETAINER_WITH_INCLUDED_VISITS', included_visits = 1, retainer_fee_cents = 90000 WHERE id = ?").run(contractId);
    db.prepare('DELETE FROM rate_schedules WHERE contract_id = ?').run(contractId);
    for (const attendance of ['ABSENCE', 'UNBILLED_SERVICE']) {
      const payload = entryPayload({ contractId, attendance });
      const preview = await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload });
      assert.equal(preview.statusCode, 200, preview.body);
      assert.equal(preview.json().included, false);
      assert.equal(preview.json().schedule, null);
      assert.equal(preview.json().amountCents, 0);
      assert.equal((await app.inject({ method: 'POST', url: '/api/entries', headers, payload })).statusCode, 201);
    }
    const preview = await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload: entryPayload({ contractId }) });
    assert.equal(preview.json().included, true);
  } finally { await app.close(); }
});

test('bandas agregam tarifas mistas e arredondam contribuição apenas no fim', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare('UPDATE rate_schedules SET normal_rate_cents = 1 WHERE contract_id = ?').run(contractId);
    const next = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-09-03', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 2, extraRateCents: 28600, specialRateCents: 33000
    } });
    assert.equal(next.statusCode, 201, next.body);
    for (const date of ['2026-09-02', '2026-09-03']) {
      const response = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date, start: '10:00', end: '10:20' }) });
      assert.equal(response.statusCode, 201, response.body);
    }
    const response = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers });
    assert.equal(response.statusCode, 200, response.body);
    const { breakdown, totals } = response.json();
    assert.deepEqual(breakdown.bands.normal, { minutes: 40, rateCents: null, mixedRates: true, amountCents: 1 });
    assert.equal(totals.amountCents, breakdown.visits.reduce((sum, visit) => sum + visit.amountCents, 0));
    assert.equal(totals.amountCents, 1);
    assert.notEqual(breakdown.visits[0].schedule.id, breakdown.visits[1].schedule.id);
  } finally { await app.close(); }
});

test('an included visit keeps its worked minutes when a rate period exists', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE contracts SET billing_mode = 'RETAINER_WITH_INCLUDED_VISITS', included_visits = 2, retainer_fee_cents = 95000 WHERE id = ?").run(contractId);
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-02' }) });
    const calc = (await app.inject({ method: 'GET', url: `/api/entries/${created.json().id}/calculation`, headers })).json();
    assert.equal(calc.included, true);
    assert.equal(calc.amountCents, 0);
    assert.equal(calc.totalMinutes, 335);
    const summary = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers })).json();
    assert.equal(summary.breakdown.includedUsed, 1);
    assert.equal(summary.breakdown.visits[0].start, '13:00');
    assert.equal(summary.breakdown.visits[0].end, '18:35');
    assert.equal(summary.breakdown.visits[0].workedMinutes, 335);
  } finally { await app.close(); }
});

test('an unbilled service with a rate period keeps its worked minutes', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-03', attendance: 'UNBILLED_SERVICE' }) });
    const calc = (await app.inject({ method: 'GET', url: `/api/entries/${created.json().id}/calculation`, headers })).json();
    assert.equal(calc.amountCents, 0);
    assert.equal(calc.totalMinutes, 335);
    const summary = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers })).json();
    assert.ok(summary.breakdown.workedMinutes >= 335);
  } finally { await app.close(); }
});

test('inserting an earlier visit cannot silently push a later visit out of the quota without a rate', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE contracts SET billing_mode = 'RETAINER_WITH_INCLUDED_VISITS', included_visits = 1, retainer_fee_cents = 95000 WHERE id = ?").run(contractId);
    db.prepare('DELETE FROM rate_schedules WHERE contract_id = ?').run(contractId);
    const later = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-18' }) });
    assert.equal(later.statusCode, 201);
    const earlier = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-10' }) });
    assert.equal(earlier.statusCode, 409);
    assert.equal(earlier.json().error, 'quota_shift_requires_rate');
    assert.match(earlier.json().message, /18\/09\/2026/);
    assert.match(earlier.json().detail, /vigência/i);
    assert.equal(db.prepare('SELECT count(*) n FROM service_entries WHERE contract_id = ?').get(contractId).n, 1);
    const summary = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers });
    assert.equal(summary.statusCode, 200);
    assert.equal(summary.json().breakdown.includedUsed, 1);
  } finally { await app.close(); }
});

test('an earlier visit is accepted when a rate covers the shifted visit', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE contracts SET billing_mode = 'RETAINER_WITH_INCLUDED_VISITS', included_visits = 1, retainer_fee_cents = 95000 WHERE id = ?").run(contractId);
    const later = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-18' }) });
    const earlier = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-10' }) });
    assert.equal(earlier.statusCode, 201);
    const summary = (await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers })).json();
    assert.equal(summary.breakdown.includedUsed, 1);
    assert.equal(summary.breakdown.excessVisits, 1);
    assert.equal(summary.totals.amountCents, 95000 + 116683);
    assert.equal(summary.breakdown.visits.find(visit => visit.date === '2026-09-18').included, false);
    assert.equal(later.statusCode, 201);
  } finally { await app.close(); }
});

test('hourly contracts keep accepting earlier visits without a rate period', async () => {
  const { app, headers, contractId } = await setup();
  try {
    await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-20' }) });
    const earlier = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-10' }) });
    assert.equal(earlier.statusCode, 201);
  } finally { await app.close(); }
});

test('moving a visit into an earlier date is rejected when it would shift the quota', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE contracts SET billing_mode = 'RETAINER_WITH_INCLUDED_VISITS', included_visits = 1, retainer_fee_cents = 95000 WHERE id = ?").run(contractId);
    db.prepare('DELETE FROM rate_schedules WHERE contract_id = ?').run(contractId);
    const september = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-18' }) });
    const august = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-08-20' }) });
    const moved = await app.inject({ method: 'PUT', url: `/api/entries/${august.json().id}`, headers, payload: entryPayload({ contractId, clientUuid: august.json().clientUuid, date: '2026-09-10' }) });
    assert.equal(moved.statusCode, 409);
    assert.equal(moved.json().error, 'quota_shift_requires_rate');
    assert.equal(db.prepare('SELECT date FROM service_entries WHERE id = ?').get(august.json().id).date, '2026-08-20');
    assert.equal(september.statusCode, 201);
  } finally { await app.close(); }
});

test('an earlier absence or unbilled service never triggers the quota shift check', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE contracts SET billing_mode = 'RETAINER_WITH_INCLUDED_VISITS', included_visits = 1, retainer_fee_cents = 95000 WHERE id = ?").run(contractId);
    db.prepare('DELETE FROM rate_schedules WHERE contract_id = ?').run(contractId);
    await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-25' }) });
    const absence = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-05', attendance: 'ABSENCE', start: undefined, end: undefined }) });
    assert.equal(absence.statusCode, 201);
    const unbilled = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-06', attendance: 'UNBILLED_SERVICE' }) });
    assert.equal(unbilled.statusCode, 201);
  } finally { await app.close(); }
});

test('entry equipment must belong to the contract client', async () => {
  const { app, db, headers, contractId, equipmentId } = await setup();
  try {
    const client = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Outro cliente', cnpj: '11222333000181' } });
    const foreign = await app.inject({ method: 'POST', url: '/api/equipments', headers, payload: { clientId: client.json().id, name: 'Equipamento alheio', category: 'flow' } });
    const rejected = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, equipmentIds: [foreign.json().id] }) });
    assert.equal(rejected.statusCode, 400);
    assert.equal(rejected.json().error, 'equipment_client_mismatch');
    assert.equal(db.prepare('SELECT count(*) AS n FROM service_entries WHERE contract_id = ?').get(contractId).n, 0);
    const accepted = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, equipmentIds: [equipmentId] }) });
    assert.equal(accepted.statusCode, 201);
    const changed = await app.inject({ method: 'PUT', url: `/api/entries/${accepted.json().id}`, headers, payload: entryPayload({ contractId, clientUuid: accepted.json().clientUuid, equipmentIds: [foreign.json().id] }) });
    assert.equal(changed.statusCode, 400);
    assert.equal(changed.json().error, 'equipment_client_mismatch');
    assert.deepEqual(db.prepare('SELECT equipment_id FROM entry_equipments WHERE entry_id = ?').all(accepted.json().id).map(row => row.equipment_id), [equipmentId]);
  } finally { await app.close(); }
});

test('a visit cannot move to a contract of another client, with or without parts', async () => {
  const { app, db, headers, clientId, contractId, equipmentId } = await setup();
  try {
    const otherClient = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Outro cliente', cnpj: '11222333000181' } });
    assert.equal(otherClient.statusCode, 201);
    const otherContract = await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId: otherClient.json().id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' } });
    assert.equal(otherContract.statusCode, 201);
    const otherEquipment = await app.inject({ method: 'POST', url: '/api/equipments', headers, payload: { clientId: otherClient.json().id, name: 'Equipamento alheio', category: 'flow' } });
    assert.equal(otherEquipment.statusCode, 201);
    const otherRate = await app.inject({ method: 'POST', url: `/api/contracts/${otherContract.json().id}/rates`, headers, payload: { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 } });
    assert.equal(otherRate.statusCode, 201, otherRate.body);

    const withoutPart = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, equipmentIds: [equipmentId] }) });
    assert.equal(withoutPart.statusCode, 201);
    const rejected = await app.inject({ method: 'PUT', url: `/api/entries/${withoutPart.json().id}`, headers, payload: entryPayload({
      clientUuid: withoutPart.json().clientUuid, contractId: otherContract.json().id, equipmentIds: [otherEquipment.json().id]
    }) });
    assert.equal(rejected.statusCode, 400, rejected.body);
    assert.equal(rejected.json().error, 'contract_client_mismatch');
    const stored = db.prepare('SELECT contract_id, client_uuid FROM service_entries WHERE id = ?').get(withoutPart.json().id);
    assert.equal(stored.contract_id, contractId, 'the rejected move keeps the original contract');
    assert.equal(stored.client_uuid, withoutPart.json().clientUuid);
    const foreignPart = await app.inject({ method: 'POST', url: '/api/parts', headers, payload: { entryId: withoutPart.json().id, equipmentId: otherEquipment.json().id, name: 'Peça alheia', costCents: 1000 } });
    assert.equal(foreignPart.statusCode, 400);
    assert.equal(foreignPart.json().error, 'equipment_client_mismatch');
    assert.equal(db.prepare('SELECT count(*) AS n FROM parts WHERE entry_id = ?').get(withoutPart.json().id).n, 0);

    const part = await app.inject({ method: 'POST', url: '/api/parts', headers, payload: { entryId: withoutPart.json().id, equipmentId, name: 'Peça original', costCents: 1500 } });
    assert.equal(part.statusCode, 201, part.body);
    const withPart = await app.inject({ method: 'PUT', url: `/api/entries/${withoutPart.json().id}`, headers, payload: entryPayload({
      clientUuid: withoutPart.json().clientUuid, contractId: otherContract.json().id, equipmentIds: [otherEquipment.json().id]
    }) });
    assert.equal(withPart.statusCode, 400, withPart.body);
    assert.equal(withPart.json().error, 'contract_client_mismatch');
    assert.equal(db.prepare('SELECT contract_id FROM service_entries WHERE id = ?').get(withoutPart.json().id).contract_id, contractId);
    assert.deepEqual(db.prepare('SELECT equipment_id, entry_id FROM entry_equipments WHERE entry_id = ?').all(withoutPart.json().id).map(row => row.equipment_id), [equipmentId]);
    assert.deepEqual(db.prepare('SELECT equipment_id, entry_id, client_id FROM parts WHERE entry_id = ?').all(withoutPart.json().id).map(row => [row.equipment_id, row.entry_id, row.client_id]), [[equipmentId, withoutPart.json().id, clientId]]);
  } finally { await app.close(); }
});

test('a visit can still move between contracts of its own client', async () => {
  const { app, headers, clientId, contractId } = await setup();
  try {
    const sibling = await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' } });
    assert.equal(sibling.statusCode, 201);
    const rate = await app.inject({ method: 'POST', url: `/api/contracts/${sibling.json().id}/rates`, headers, payload: { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 } });
    assert.equal(rate.statusCode, 201);
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    assert.equal(created.statusCode, 201);
    const moved = await app.inject({ method: 'PUT', url: `/api/entries/${created.json().id}`, headers, payload: entryPayload({ contractId: sibling.json().id, clientUuid: created.json().clientUuid }) });
    assert.equal(moved.statusCode, 200, moved.body);
    assert.equal(moved.json().contractId, sibling.json().id);
  } finally { await app.close(); }
});

test('duplicate equipment ids are rejected without writing', async () => {
  const { app, db, headers, contractId, equipmentId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, equipmentIds: [equipmentId] }) });
    assert.equal(created.statusCode, 201);
    const duplicate = await app.inject({ method: 'PUT', url: `/api/entries/${created.json().id}`, headers, payload: entryPayload({ contractId, clientUuid: created.json().clientUuid, equipmentIds: [equipmentId, equipmentId] }) });
    assert.equal(duplicate.statusCode, 400);
    assert.equal(duplicate.json().error, 'duplicate_equipment');
    assert.equal(db.prepare('SELECT count(*) AS n FROM entry_equipments WHERE entry_id = ?').get(created.json().id).n, 1);
    assert.equal((await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-03', equipmentIds: [equipmentId, equipmentId] }) })).statusCode, 400);
  } finally { await app.close(); }
});

test('entries can be edited and deleted while the month is open', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    assert.equal(created.statusCode, 201);
    const updated = await app.inject({ method: 'PUT', url: `/api/entries/${created.json().id}`, headers, payload: entryPayload({ contractId, clientUuid: created.json().clientUuid, end: '19:00' }) });
    assert.equal(updated.statusCode, 200);
    assert.equal(updated.json().end, '19:00');
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/entries/${created.json().id}`, headers })).statusCode, 204);
    const list = await app.inject({ method: 'GET', url: `/api/entries?contractId=${contractId}&month=2026-09`, headers });
    assert.equal(list.statusCode, 200);
    assert.deepEqual(list.json(), []);
  } finally { await app.close(); }
});

test('entries list requires a valid contract and month', async () => {
  const { app, headers } = await setup();
  try {
    assert.equal((await app.inject({ method: 'GET', url: '/api/entries', headers })).statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: '/api/entries?contractId=00000000-0000-4000-8000-000000000000', headers })).statusCode, 400);
    assert.equal((await app.inject({ method: 'GET', url: '/api/entries?month=2026-09', headers })).statusCode, 400);
    assert.equal((await app.inject({ method: 'GET', url: '/api/entries?contractId=not-a-uuid&month=2026-09', headers })).statusCode, 400);
    assert.equal((await app.inject({ method: 'GET', url: '/api/entries?contractId=00000000-0000-4000-8000-000000000000&month=2026-99', headers })).statusCode, 400);
  } finally { await app.close(); }
});

test('deleting an entry with parts names the blocker instead of a generic 500', async () => {
  const { app, db, headers, clientId, contractId, equipmentId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    assert.equal(created.statusCode, 201);
    const partId = randomUUID();
    const time = new Date().toISOString();
    db.prepare('INSERT INTO parts (id, client_id, entry_id, equipment_id, name, cost_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(partId, clientId, created.json().id, equipmentId, 'Peça QA', 3750, time, time);
    const blocked = await app.inject({ method: 'DELETE', url: `/api/entries/${created.json().id}`, headers });
    assert.equal(blocked.statusCode, 409, blocked.body);
    assert.equal(blocked.json().error, 'entry_has_parts');
    assert.equal(blocked.json().parts, 1);
    assert.equal(db.prepare('SELECT count(*) AS n FROM service_entries WHERE id = ?').get(created.json().id).n, 1, 'nothing was deleted');
    db.prepare('DELETE FROM parts WHERE id = ?').run(partId);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/entries/${created.json().id}`, headers })).statusCode, 204);
  } finally { await app.close(); }
});

test('deleting an entry with attachments names the blocker instead of cascading evidence away', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    assert.equal(created.statusCode, 201);
    const attachmentId = randomUUID();
    const time = new Date().toISOString();
    db.prepare('INSERT INTO entry_attachments (id, entry_id, filename, content_type, stored_path, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(attachmentId, created.json().id, 'evidencia.png', 'image/png', '/tmp/rma-inexistente.png', time);
    const blocked = await app.inject({ method: 'DELETE', url: `/api/entries/${created.json().id}`, headers });
    assert.equal(blocked.statusCode, 409, blocked.body);
    assert.equal(blocked.json().error, 'entry_has_attachments');
    assert.equal(blocked.json().attachments, 1);
    assert.equal(db.prepare('SELECT count(*) AS n FROM service_entries WHERE id = ?').get(created.json().id).n, 1, 'nothing was deleted');
    assert.equal(db.prepare('SELECT count(*) AS n FROM entry_attachments WHERE id = ?').get(attachmentId).n, 1, 'the attachment row survives');
    db.prepare('DELETE FROM entry_attachments WHERE id = ?').run(attachmentId);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/entries/${created.json().id}`, headers })).statusCode, 204);
  } finally { await app.close(); }
});

test('an exact repetition of a visit is refused with duplicate_visit, on create and on edit', async () => {
  const { app, headers, db, contractId } = await setup();
  try {
    const slot = { contractId, date: '2026-09-14', start: '09:00', end: '10:00' };
    const first = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload(slot) });
    assert.equal(first.statusCode, 201, first.body);

    // The same contract, date, start, end and type under a fresh draft is a duplicated
    // launch, not a second service: refused, naming the visit that already exists.
    const repeated = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload(slot) });
    assert.equal(repeated.statusCode, 409, repeated.body);
    assert.equal(repeated.json().error, 'duplicate_visit');
    assert.match(repeated.json().message, /14\/09\/2026/);
    assert.match(repeated.json().message, /09:00/);
    assert.match(repeated.json().message, /10:00/);
    assert.equal(db.prepare('SELECT count(*) AS n FROM service_entries WHERE contract_id = ?').get(contractId).n, 1, 'nothing extra was stored');

    // The idempotent replay of the same draft keeps answering 200, never the 409.
    const replay = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ ...slot, clientUuid: first.json().clientUuid }) });
    assert.equal(replay.statusCode, 200, replay.body);
    assert.equal(replay.json().idempotent, true);

    // The legitimate cases stay allowed: same day with its own schedule, and the
    // same slot under another attendance type.
    const secondService = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-14', start: '14:00', end: '15:00' }) });
    assert.equal(secondService.statusCode, 201, secondService.body);
    const otherType = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ ...slot, attendance: 'UNBILLED_SERVICE' }) });
    assert.equal(otherType.statusCode, 201, otherType.body);

    // Editing a visit onto the exact slot of another one is refused the same way…
    const clash = await app.inject({ method: 'PUT', url: `/api/entries/${secondService.json().id}`, headers, payload: entryPayload({ ...slot, clientUuid: secondService.json().clientUuid }) });
    assert.equal(clash.statusCode, 409, clash.body);
    assert.equal(clash.json().error, 'duplicate_visit');
    const stored = await app.inject({ method: 'GET', url: `/api/entries/${secondService.json().id}`, headers });
    assert.equal(stored.json().start, '14:00', 'the refused edit left the stored visit untouched');

    // …while saving a visit with its own unchanged slot is not a duplicate of itself.
    const itself = await app.inject({ method: 'PUT', url: `/api/entries/${first.json().id}`, headers, payload: entryPayload({ ...slot, clientUuid: first.json().clientUuid }) });
    assert.equal(itself.statusCode, 200, itself.body);
  } finally { await app.close(); }
});

test('a visit whose end equals its start is refused with equal_start_end, on create, preview and edit', async () => {
  const { app, headers, db, contractId } = await setup();
  try {
    // The settled semantics (auditoria 2026-12, B9): an overnight visit is real
    // — end before start crosses midnight — but a window that starts and ends
    // at the same time is a typing slip, not a 24-hour shift and not a
    // zero-length one; the calculation used to read it as 0 minutes while
    // workedMinutes read 1440, two answers for one visit. The write is refused.
    const equal = { contractId, date: '2026-09-14', start: '08:00', end: '08:00' };
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload(equal) });
    assert.equal(created.statusCode, 409, created.body);
    assert.equal(created.json().error, 'equal_start_end');
    assert.match(created.json().message, /08:00/);
    assert.match(created.json().detail, /meia-noite/);
    assert.equal(db.prepare('SELECT count(*) AS n FROM service_entries WHERE contract_id = ?').get(contractId).n, 0, 'nothing was stored');

    // The preview refuses the same window, so the panel never calculates it.
    const preview = await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload: entryPayload(equal) });
    assert.equal(preview.statusCode, 409, preview.body);
    assert.equal(preview.json().error, 'equal_start_end');

    // A charged visit is not the only one with a window: sem cobrança igual.
    const unbilled = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ ...equal, attendance: 'UNBILLED_SERVICE' }) });
    assert.equal(unbilled.statusCode, 409, unbilled.body);
    assert.equal(unbilled.json().error, 'equal_start_end');

    // Editing a stored visit onto equal times is refused and leaves it untouched.
    const stored = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-14', start: '09:00', end: '10:00' }) });
    assert.equal(stored.statusCode, 201, stored.body);
    const edited = await app.inject({ method: 'PUT', url: `/api/entries/${stored.json().id}`, headers, payload: entryPayload({ contractId, clientUuid: stored.json().clientUuid, date: '2026-09-14', start: '09:00', end: '09:00' }) });
    assert.equal(edited.statusCode, 409, edited.body);
    assert.equal(edited.json().error, 'equal_start_end');
    const after = await app.inject({ method: 'GET', url: `/api/entries/${stored.json().id}`, headers });
    assert.equal(after.json().end, '10:00', 'the refused edit left the stored visit untouched');

    // An absence has no clock window to settle, so the rule does not reach it.
    const absence = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-16', attendance: 'ABSENCE', start: undefined, end: undefined }) });
    assert.equal(absence.statusCode, 201, absence.body);

    // The legitimate night shift keeps working: 22:00 → 02:00 crosses midnight
    // and calculates its real 240 minutes, in the total and in worked minutes.
    const night = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-15', start: '22:00', end: '02:00' }) });
    assert.equal(night.statusCode, 201, night.body);
    const calculation = await app.inject({ method: 'GET', url: `/api/entries/${night.json().id}/calculation`, headers });
    assert.equal(calculation.json().totalMinutes, 240);
    assert.equal(calculation.json().workedMinutes, 240);
  } finally { await app.close(); }
});

test('editing preview with id excludes the entry itself from the retainer quota', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE contracts SET billing_mode = 'RETAINER_WITH_INCLUDED_VISITS', included_visits = 1, retainer_fee_cents = 90000 WHERE id = ?").run(contractId);
    db.prepare('DELETE FROM rate_schedules WHERE contract_id = ?').run(contractId);
    const payload = entryPayload({ contractId });
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload });
    assert.equal(created.statusCode, 201, created.body);
    const edited = await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload: { ...payload, id: created.json().id } });
    assert.equal(edited.statusCode, 200, edited.body);
    assert.equal(edited.json().included, true);
    assert.equal(edited.json().schedule, null);
    const selfCounted = await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload });
    assert.equal(selfCounted.statusCode, 409, selfCounted.body);
    assert.equal(selfCounted.json().error, 'missing_rate_schedule');
    const invalid = await app.inject({ method: 'POST', url: '/api/entries/preview', headers, payload: { ...payload, id: 'not-a-uuid' } });
    assert.equal(invalid.statusCode, 400, invalid.body);
    assert.equal(invalid.json().error, 'invalid_request');
  } finally { await app.close(); }
});
