import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload } from './helpers.mjs';
import { invoiceModel } from '../src/services/pdf.js';

test('fixed contract includes ordinary visits without limit and charges explicit extras', async () => {
  const { app, headers, clientId, contractId } = await setup();
  try {
    const contract = await app.inject({ method:'POST', url:'/api/contracts', headers, payload:{ clientId, billingMode:'HOURLY_FROM_FIRST_VISIT', contractType:'FIXED_MONTHLY', monthlyFeeCents:120000, paymentTermDays:45 } });
    assert.equal(contract.statusCode,201); assert.equal(contract.json().contractType,'FIXED_MONTHLY');
    const id = contract.json().id;
    const missing = await app.inject({ method:'POST', url:'/api/entries', headers, payload:entryPayload({ contractId:id }) });
    assert.equal(missing.statusCode,400); assert.equal(missing.json().error,'charge_treatment_required');
    // No vigência registered yet: the month carries no fee (auditoria
    // Android 30/12/2026, H2 — the fee is money of the month only when a
    // vigência covers some day of it).
    const emptySummary = await app.inject({ method:'GET', url:`/api/contracts/${id}/months/2026-10/summary`, headers });
    assert.equal(emptySummary.json().totals.amountCents,0);
    assert.equal(emptySummary.json().breakdown.fixedFeeCents,0);
    const rate = await app.inject({ method:'POST', url:`/api/contracts/${id}/rates`, headers, payload:{ effectiveFrom:'2026-01-01', normalStart:'08:00', normalEnd:'18:00', extraEnd:'22:00', normalRateCents:20000, extraRateCents:28600, specialRateCents:33000, lunchMinutes:60, dinnerMinutes:60 } });
    assert.equal(rate.statusCode,201);
    // The vigência (from 2026-01-01, open) covers October: the fee is the month's.
    const coveredSummary = await app.inject({ method:'GET', url:`/api/contracts/${id}/months/2026-10/summary`, headers });
    assert.equal(coveredSummary.json().totals.amountCents,120000);
    assert.equal(coveredSummary.json().breakdown.fixedFeeCents,120000);
    for (const date of ['2026-09-02','2026-09-03','2026-09-04']) {
      const entry = await app.inject({ method:'POST', url:'/api/entries', headers, payload:entryPayload({ contractId:id, date, start:'08:00', end:'09:00', chargeTreatment:'INCLUDED' }) });
      assert.equal(entry.statusCode,201); assert.equal(entry.json().chargeTreatment,'INCLUDED');
      const calc = await app.inject({ method:'GET', url:`/api/entries/${entry.json().id}/calculation`, headers });
      assert.equal(calc.json().amountCents,0);
    }
    const extra = await app.inject({ method:'POST', url:'/api/entries', headers, payload:entryPayload({ contractId:id, date:'2026-09-08', start:'08:00', end:'09:00', chargeTreatment:'EXTRA' }) });
    assert.equal(extra.statusCode,201);
    const moved = await app.inject({ method:'PUT', url:`/api/entries/${extra.json().id}`, headers, payload:entryPayload({ clientUuid:extra.json().clientUuid, contractId }) });
    assert.equal(moved.statusCode,400); assert.equal(moved.json().error,'charge_treatment_not_supported');
    const free = await app.inject({ method:'POST', url:'/api/entries', headers, payload:entryPayload({ contractId:id, date:'2026-09-09', attendance:'UNBILLED_SERVICE', start:'08:00', end:'09:00', chargeTreatment:'INCLUDED' }) });
    assert.equal(free.statusCode,201);
    const summary = await app.inject({ method:'GET', url:`/api/contracts/${id}/months/2026-09/summary`, headers });
    assert.equal(summary.statusCode,200); assert.equal(summary.json().totals.amountCents,140000);
    assert.equal(summary.json().breakdown.modality,'FIXED_MONTHLY');
    assert.equal(summary.json().breakdown.fixedFeeCents,120000);
    assert.equal(summary.json().breakdown.bands.normal.amountCents,20000);
    const model = invoiceModel(summary.json(), { clientName:'Client' });
    assert.equal(model.modality,'Contrato fixo mensal'); assert.equal(model.fixedFeeCents,120000);
    assert.ok(model.visitRows.some(row => row.label === 'incluída no valor fixo'));
    assert.ok(model.visitRows.some(row => row.label === 'sem cobrança'));
    const edited = await app.inject({ method:'PUT', url:`/api/contracts/${id}`, headers, payload:{ billingMode:'HOURLY_FROM_FIRST_VISIT', contractType:'FIXED_MONTHLY', monthlyFeeCents:130000, paymentTermDays:60 } });
    assert.equal(edited.statusCode,200); assert.equal(edited.json().monthlyFeeCents,130000); assert.equal(edited.json().paymentTermDays,60);
    const revised = await app.inject({ method:'GET', url:`/api/contracts/${id}/months/2026-09/summary`, headers });
    assert.equal(revised.json().totals.amountCents,150000);
  } finally { await app.close(); }
});

test('variable contracts reject explicit charge treatments on preview, create and edit', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const payload = entryPayload({ contractId });
    const created = await app.inject({ method:'POST', url:'/api/entries', headers, payload });
    assert.equal(created.statusCode,201);
    for (const [method, url] of [['POST','/api/entries/preview'], ['POST','/api/entries'], ['PUT',`/api/entries/${created.json().id}`]]) {
      const response = await app.inject({ method, url, headers, payload:{ ...payload, chargeTreatment:'EXTRA', ...(method === 'POST' ? {clientUuid:crypto.randomUUID()} : {}) } });
      assert.equal(response.statusCode,400); assert.equal(response.json().error,'charge_treatment_not_supported');
    }
    const retry = await app.inject({ method:'POST', url:'/api/entries', headers, payload:{ ...payload, chargeTreatment:'INCLUDED' } });
    assert.equal(retry.statusCode,400); assert.equal(retry.json().error,'charge_treatment_not_supported');
    assert.equal((await app.inject({ method:'GET', url:`/api/entries/${created.json().id}`, headers })).json().chargeTreatment,null);
  } finally { await app.close(); }
});

test('contract type changes with existing entries and fixed retainers are rejected', async () => {
  const { app, headers, clientId, contractId } = await setup();
  try {
    const visit = await app.inject({ method:'POST', url:'/api/entries', headers, payload:entryPayload({ contractId }) });
    assert.equal(visit.statusCode,201);
    const change = await app.inject({ method:'PUT', url:`/api/contracts/${contractId}`, headers, payload:{ billingMode:'HOURLY_FROM_FIRST_VISIT', contractType:'FIXED_MONTHLY', monthlyFeeCents:100000 } });
    assert.equal(change.statusCode,409); assert.equal(change.json().error,'contract_type_has_entries');
    const bad = await app.inject({ method:'POST', url:'/api/contracts', headers, payload:{ clientId, billingMode:'RETAINER_WITH_INCLUDED_VISITS', includedVisits:2, retainerFeeCents:1000, contractType:'FIXED_MONTHLY', monthlyFeeCents:100000 } });
    assert.equal(bad.statusCode,400);
  } finally { await app.close(); }
});
