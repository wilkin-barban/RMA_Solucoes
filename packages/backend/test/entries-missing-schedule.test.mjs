import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setup, entryPayload } from './helpers.mjs';

// Auditoria 1712I, E4: the save path never calculated the entry itself, so a
// chargeable visit on a date with no covering vigência persisted and only
// failed later, per row, as «Erro · recalcular». Saving now runs the same
// calculation the preview runs, inside the write transaction: a missing
// schedule aborts the write and nothing is persisted. Visits the calculation
// tolerates without a schedule (incluída na cota, sem cobrança, ausência)
// keep saving at R$ 0,00.
const countEntries = (db, contractId) => db.prepare('SELECT count(*) c FROM service_entries WHERE contract_id = ?').get(contractId).c;
const dropSchedules = db => db.prepare('DELETE FROM rate_schedules').run();

test('cobrado antes da primeira vigência é recusado ao salvar e nada persiste', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    // The seeded vigência starts 2026-01-01; 2025-12-15 has no covering schedule.
    const refused = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2025-12-15' }) });
    assert.equal(refused.statusCode, 409, refused.body);
    assert.equal(refused.json().error, 'missing_rate_schedule');
    assert.match(refused.json().detail, /2025-12-15/);
    assert.equal(countEntries(db, contractId), 0);
    dropSchedules(db);
    const noScheduleAtAll = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    assert.equal(noScheduleAtAll.statusCode, 409, noScheduleAtAll.body);
    assert.equal(noScheduleAtAll.json().error, 'missing_rate_schedule');
    assert.equal(countEntries(db, contractId), 0);
  } finally { await app.close(); }
});

test('sem cobrança e ausência salvam sem vigência, a zero', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    dropSchedules(db);
    const unbilled = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, attendance: 'UNBILLED_SERVICE' }) });
    assert.equal(unbilled.statusCode, 201, unbilled.body);
    const calculation = await app.inject({ method: 'GET', url: `/api/entries/${unbilled.json().id}/calculation`, headers });
    assert.equal(calculation.statusCode, 200, calculation.body);
    assert.equal(calculation.json().amountCents, 0);
    const absence = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-03', attendance: 'ABSENCE', start: undefined, end: undefined }) });
    assert.equal(absence.statusCode, 201, absence.body);
    assert.equal(countEntries(db, contractId), 2);
  } finally { await app.close(); }
});

test('abono sem vigência: a incluída salva; a excedente é recusada e não persiste', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE contracts SET billing_mode = 'RETAINER_WITH_INCLUDED_VISITS', included_visits = 1, retainer_fee_cents = 90000 WHERE id = ?").run(contractId);
    dropSchedules(db);
    const included = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-02' }) });
    assert.equal(included.statusCode, 201, included.body);
    const excess = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-03' }) });
    assert.equal(excess.statusCode, 409, excess.body);
    assert.equal(excess.json().error, 'missing_rate_schedule');
    assert.equal(countEntries(db, contractId), 1);
  } finally { await app.close(); }
});

test('mensal fixo sem vigência: a incluída salva; a extra é recusada e não persiste', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    db.prepare("UPDATE contracts SET contract_type = 'FIXED_MONTHLY', monthly_fee_cents = 195000 WHERE id = ?").run(contractId);
    dropSchedules(db);
    const included = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-02', chargeTreatment: 'INCLUDED' }) });
    assert.equal(included.statusCode, 201, included.body);
    const extra = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-03', chargeTreatment: 'EXTRA' }) });
    assert.equal(extra.statusCode, 409, extra.body);
    assert.equal(extra.json().error, 'missing_rate_schedule');
    assert.equal(countEntries(db, contractId), 1);
  } finally { await app.close(); }
});

test('editar visita cobrada para data sem vigência é recusado e o dado fica', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    assert.equal(created.statusCode, 201, created.body);
    const refused = await app.inject({ method: 'PUT', url: `/api/entries/${created.json().id}`, headers, payload: entryPayload({ clientUuid: created.json().clientUuid, contractId, date: '2025-12-15' }) });
    assert.equal(refused.statusCode, 409, refused.body);
    assert.equal(refused.json().error, 'missing_rate_schedule');
    const stored = await app.inject({ method: 'GET', url: `/api/entries/${created.json().id}`, headers });
    assert.equal(stored.json().date, '2026-09-02');
    assert.equal(countEntries(db, contractId), 1);
  } finally { await app.close(); }
});

test('fechamento não avança mês com visita em erro legada (defesa em profundidade)', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    // A row persisted before the save gate existed: chargeable, on a date the
    // seeded vigência (from 2026-01-01) does not cover. Inserted directly,
    // as legacy data would be.
    const insertLegacy = db.prepare(`INSERT INTO service_entries (id, client_uuid, contract_id, date, attendance, start_time, end_time, lunch, dinner, holiday, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'BILLED', '08:00', '10:00', 0, 0, 0, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`);
    insertLegacy.run(randomUUID(), randomUUID(), contractId, '2025-12-10');
    const create = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2025-12' } });
    assert.equal(create.statusCode, 409, create.body);
    assert.equal(create.json().error, 'missing_rate_schedule');

    const draft = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2025-11' } });
    assert.equal(draft.statusCode, 201, draft.body);
    insertLegacy.run(randomUUID(), randomUUID(), contractId, '2025-11-10');
    const sent = await app.inject({ method: 'POST', url: `/api/closings/${draft.json().id}/transition`, headers, payload: { to: 'SENT' } });
    assert.equal(sent.statusCode, 409, sent.body);
    assert.equal(sent.json().error, 'missing_rate_schedule');
    assert.equal(db.prepare('SELECT state FROM monthly_closings WHERE id = ?').get(draft.json().id).state, 'DRAFT');
  } finally { await app.close(); }
});
