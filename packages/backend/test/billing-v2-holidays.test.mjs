import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload } from './helpers.mjs';

test('fresh seeded calendar excludes the manually created example holiday', async () => {
  const { app, headers } = await setup();
  try {
    const response = await app.inject({ method: 'GET', url: '/api/holidays', headers });
    assert.equal(response.statusCode, 200);
    const holidays = response.json();
    assert.ok(holidays.some(holiday => holiday.date === '2026-12-25'));
    assert.ok(holidays.every(holiday => holiday.date !== '2026-12-08' && holiday.name !== 'Aniversário da cidade (exemplo)'));
  } finally { await app.close(); }
});

test('holidays are automatic and administrator can disable and re-enable them', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const payload = entryPayload({ contractId, date:'2027-04-21', start:'08:00', end:'09:00', holiday:false });
    const preview = () => app.inject({ method:'POST', url:'/api/entries/preview', headers, payload });
    let result = await preview(); assert.equal(result.statusCode,200); assert.equal(result.json().holiday,true); assert.equal(result.json().specialMinutes,60);
    const disabled = await app.inject({ method:'PATCH', url:'/api/holidays/2027-04-21', headers, payload:{ enabled:false } });
    assert.equal(disabled.statusCode,200); assert.equal(disabled.json().enabled,false);
    const list = await app.inject({ method:'GET', url:'/api/holidays', headers });
    assert.equal(list.json().find(h => h.date === '2027-04-21').enabled,false);
    result = await preview(); assert.equal(result.json().holiday,false); assert.equal(result.json().normalMinutes,60);
    const enabled = await app.inject({ method:'PATCH', url:'/api/holidays/2027-04-21', headers, payload:{ enabled:true } });
    assert.equal(enabled.statusCode,200); assert.equal(enabled.json().enabled,true);
    result = await preview(); assert.equal(result.json().holiday,true); assert.equal(result.json().specialMinutes,60);
  } finally { await app.close(); }
});

test('an overnight visit applies the next calendar day holiday only to that day', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const response = await app.inject({ method:'POST', url:'/api/entries/preview', headers, payload:entryPayload({ contractId, date:'2027-04-20', start:'17:00', end:'08:30' }) });
    assert.equal(response.statusCode,200); assert.equal(response.json().normalMinutes,60); assert.equal(response.json().extraMinutes,240); assert.equal(response.json().specialMinutes,630);
  } finally { await app.close(); }
});

test('legacy manual holidays and idempotent retries remain safe when the calendar changes', async () => {
  const { app, headers, db, contractId } = await setup();
  try {
    const legacy = entryPayload({ contractId, date:'2026-09-02', start:'08:00', end:'09:00' });
    const old = await app.inject({ method:'POST', url:'/api/entries', headers, payload:legacy });
    assert.equal(old.statusCode,201);
    db.prepare('UPDATE service_entries SET holiday=1, holiday_legacy=1 WHERE id=?').run(old.json().id);
    const oldCalc = await app.inject({ method:'GET', url:`/api/entries/${old.json().id}/calculation`, headers });
    assert.equal(oldCalc.json().specialMinutes,60);
    const moved = await app.inject({ method:'PUT', url:`/api/entries/${old.json().id}`, headers, payload:{ ...legacy, date:'2027-04-21', holiday:true } });
    assert.equal(moved.statusCode,200);
    const removed = await app.inject({ method:'DELETE', url:'/api/holidays/2027-04-21', headers });
    assert.equal(removed.statusCode,204);
    const afterMove = await app.inject({ method:'GET', url:`/api/entries/${old.json().id}/calculation`, headers });
    assert.equal(afterMove.json().normalMinutes,60);
    await app.inject({ method:'POST', url:'/api/holidays', headers, payload:{ date:'2027-04-21', name:'Tiradentes', scope:'national' } });
    // Its own slot, distinct from the moved visit above (08:00-09:00): an exact
    // repetition of that visit is now refused as duplicate_visit, and this test
    // only needs a second stored visit of its own to mark as legacy.
    const otherPayload = entryPayload({ contractId, date:'2027-04-21', start:'10:00', end:'11:00', holiday:false });
    const other = await app.inject({ method:'POST', url:'/api/entries', headers, payload:otherPayload });
    db.prepare('UPDATE service_entries SET holiday_legacy=1 WHERE id=?').run(other.json().id);
    const newlyMarked = await app.inject({ method:'PUT', url:`/api/entries/${other.json().id}`, headers, payload:{ ...otherPayload, holiday:true } });
    assert.equal(newlyMarked.statusCode,200);
    await app.inject({ method:'DELETE', url:'/api/holidays/2027-04-21', headers });
    const otherCalc = await app.inject({ method:'GET', url:`/api/entries/${other.json().id}/calculation`, headers });
    assert.equal(otherCalc.json().normalMinutes,60);
    await app.inject({ method:'POST', url:'/api/holidays', headers, payload:{ date:'2027-04-21', name:'Tiradentes', scope:'national' } });
    const payload = entryPayload({ contractId, date:'2027-04-21', holiday:true });
    const created = await app.inject({ method:'POST', url:'/api/entries', headers, payload });
    assert.equal(created.statusCode,201);
    await app.inject({ method:'PATCH', url:'/api/holidays/2027-04-21', headers, payload:{enabled:false} });
    const retry = await app.inject({ method:'POST', url:'/api/entries', headers, payload });
    assert.equal(retry.statusCode,200); assert.equal(retry.json().id,created.json().id);
    const invalidRetry = await app.inject({ method:'POST', url:'/api/entries', headers, payload:{ ...payload, start:undefined, end:undefined } });
    assert.equal(invalidRetry.statusCode,400); assert.equal(invalidRetry.json().error,'invalid_request');
  } finally { await app.close(); }
});

test('arbitrary holiday selection is rejected before any entry is stored', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const payload = entryPayload({ contractId, date:'2026-09-02', holiday:true });
    for (const url of ['/api/entries/preview','/api/entries']) {
      const response = await app.inject({ method:'POST', url, headers, payload });
      assert.equal(response.statusCode,400); assert.equal(response.json().error,'invalid_holiday');
    }
    const list = await app.inject({ method:'GET', url:'/api/entries', headers });
    assert.deepEqual(list.json(),[]);
  } finally { await app.close(); }
});
