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
