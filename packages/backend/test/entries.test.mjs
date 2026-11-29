import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload } from './helpers.mjs';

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
