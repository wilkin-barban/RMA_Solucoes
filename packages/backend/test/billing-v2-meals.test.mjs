import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload } from './helpers.mjs';

test('explicit meal minutes affect preview, persisted calculations, edits and summary', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const payload = entryPayload({ contractId, start:'08:00', end:'12:00', lunch:true, lunchMinutes:30 });
    const preview = await app.inject({ method:'POST', url:'/api/entries/preview', headers, payload });
    assert.equal(preview.statusCode, 200); assert.equal(preview.json().totalMinutes, 210); assert.equal(preview.json().amountCents, 70000);
    const created = await app.inject({ method:'POST', url:'/api/entries', headers, payload });
    assert.equal(created.statusCode, 201); assert.equal(created.json().lunchMinutes, 30);
    const id = created.json().id;
    let calculation = await app.inject({ method:'GET', url:`/api/entries/${id}/calculation`, headers });
    assert.equal(calculation.json().totalMinutes, 210);
    const updated = await app.inject({ method:'PUT', url:`/api/entries/${id}`, headers, payload:{ ...payload, lunchMinutes:45 } });
    assert.equal(updated.statusCode, 200); assert.equal(updated.json().lunchMinutes, 45);
    calculation = await app.inject({ method:'GET', url:`/api/entries/${id}/calculation`, headers });
    assert.equal(calculation.json().totalMinutes, 195); assert.equal(calculation.json().amountCents, 65000);
    const summary = await app.inject({ method:'GET', url:`/api/contracts/${contractId}/months/2026-09/summary`, headers });
    assert.equal(summary.json().totals.totalMinutes,195); assert.equal(summary.json().totals.amountCents,65000);
  } finally { await app.close(); }
});

test('explicit meal duration is clamped across time bands and ignored when unselected', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const payload = entryPayload({ contractId, start:'17:30', end:'19:00', lunch:true, lunchMinutes:60 });
    const preview = await app.inject({ method:'POST', url:'/api/entries/preview', headers, payload });
    assert.equal(preview.statusCode, 200); assert.equal(preview.json().totalMinutes, 30);
    assert.equal(preview.json().normalMinutes + preview.json().extraMinutes + preview.json().specialMinutes, 30);
    const unselected = await app.inject({ method:'POST', url:'/api/entries/preview', headers, payload:{ ...payload, lunch:false } });
    assert.equal(unselected.statusCode,200); assert.equal(unselected.json().totalMinutes,90);
  } finally { await app.close(); }
});

test('legacy backfilled minutes preserve old calculation and old clients preserve explicit values on edit', async () => {
  const { app, headers, db, contractId } = await setup();
  try {
    const legacy = entryPayload({ contractId, start:'17:30', end:'19:00', lunch:true });
    const created = await app.inject({ method:'POST', url:'/api/entries', headers, payload:legacy });
    assert.equal(created.statusCode,201);
    db.prepare('UPDATE service_entries SET lunch_minutes=60 WHERE id=?').run(created.json().id);
    const calculated = await app.inject({ method:'GET', url:`/api/entries/${created.json().id}/calculation`, headers });
    assert.equal(calculated.json().totalMinutes,60);
    const explicit = await app.inject({ method:'POST', url:'/api/entries', headers, payload:entryPayload({ contractId, lunch:true, lunchMinutes:30 }) });
    assert.equal(explicit.statusCode,201);
    const updated = await app.inject({ method:'PUT', url:`/api/entries/${explicit.json().id}`, headers, payload:entryPayload({ clientUuid:explicit.json().clientUuid, contractId, lunch:true }) });
    assert.equal(updated.statusCode,200); assert.equal(updated.json().lunchMinutes,30);
    const nullReset = await app.inject({ method:'PUT', url:`/api/entries/${explicit.json().id}`, headers, payload:entryPayload({ clientUuid:explicit.json().clientUuid, contractId, lunch:true, lunchMinutes:null }) });
    assert.equal(nullReset.statusCode,200); assert.equal(nullReset.json().lunchMinutes,null);
    const deselect = await app.inject({ method:'PUT', url:`/api/entries/${explicit.json().id}`, headers, payload:entryPayload({ clientUuid:explicit.json().clientUuid, contractId, lunch:false, lunchMinutes:30 }) });
    assert.equal(deselect.statusCode,200); assert.equal(deselect.json().lunchMinutes,null);
  } finally { await app.close(); }
});

test('meal duration validation rejects invalid input without changing stored visits', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const payload = entryPayload({ contractId, lunch:true, lunchMinutes:30 });
    const created = await app.inject({ method:'POST', url:'/api/entries', headers, payload });
    assert.equal(created.statusCode, 201);
    const id = created.json().id;
    for (const bad of [{ lunchMinutes:0 }, { lunchMinutes:-1 }, { lunchMinutes:1441 }, { lunchMinutes:1.5 }]) {
      const result = await app.inject({ method:'PUT', url:`/api/entries/${id}`, headers, payload:{ ...payload, ...bad } });
      assert.equal(result.statusCode,400); assert.equal(result.json().error,'invalid_request');
      assert.equal((await app.inject({ method:'GET', url:`/api/entries/${id}`, headers })).json().lunchMinutes,30);
    }
  } finally { await app.close(); }
});
