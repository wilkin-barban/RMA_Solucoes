import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload } from './helpers.mjs';

test('variable contracts support hourly billing and an optional retainer through one contract type', async () => {
  const { app, headers, clientId } = await setup();
  try {
    const hourly = await app.inject({method:'POST',url:'/api/contracts',headers,payload:{clientId,contractType:'VARIABLE'}});
    assert.equal(hourly.statusCode,201); assert.equal(hourly.json().billingMode,'HOURLY_FROM_FIRST_VISIT');
    const retained = await app.inject({method:'POST',url:'/api/contracts',headers,payload:{clientId,contractType:'VARIABLE',includedVisits:1,retainerFeeCents:50000}});
    assert.equal(retained.statusCode,201); assert.equal(retained.json().billingMode,'RETAINER_WITH_INCLUDED_VISITS');
    const edited = await app.inject({method:'PUT',url:`/api/contracts/${hourly.json().id}`,headers,payload:{contractType:'VARIABLE',includedVisits:2,retainerFeeCents:30000}});
    assert.equal(edited.statusCode,200); assert.equal(edited.json().billingMode,'RETAINER_WITH_INCLUDED_VISITS');
    const id=retained.json().id;
    const terms = await app.inject({method:'PUT',url:`/api/contracts/${id}`,headers,payload:{contractType:'VARIABLE',paymentTermDays:45}});
    assert.equal(terms.statusCode,200); assert.equal(terms.json().retainerFeeCents,50000); assert.equal(terms.json().includedVisits,1);
    const visit=await app.inject({method:'POST',url:'/api/entries',headers,payload:entryPayload({contractId:id,start:'08:00',end:'09:00'})});
    assert.equal(visit.statusCode,201);
    const summary=await app.inject({method:'GET',url:`/api/contracts/${id}/months/2026-09/summary`,headers});
    assert.equal(summary.statusCode,200); assert.equal(summary.json().totals.amountCents,50000);
    const zero = await app.inject({method:'POST',url:'/api/contracts',headers,payload:{clientId,billingMode:'RETAINER_WITH_INCLUDED_VISITS',includedVisits:0,retainerFeeCents:0}});
    assert.equal(zero.statusCode,201);
    const zeroEdit = await app.inject({method:'PUT',url:`/api/contracts/${zero.json().id}`,headers,payload:{contractType:'VARIABLE',paymentTermDays:20}});
    assert.equal(zeroEdit.statusCode,200); assert.equal(zeroEdit.json().billingMode,'RETAINER_WITH_INCLUDED_VISITS');
    const noChange = await app.inject({method:'PUT',url:`/api/contracts/${zero.json().id}`,headers,payload:{contractType:'VARIABLE',includedVisits:0,retainerFeeCents:0}});
    assert.equal(noChange.statusCode,200); assert.equal(noChange.json().billingMode,'RETAINER_WITH_INCLUDED_VISITS');
    const invalid=await app.inject({method:'POST',url:'/api/contracts',headers,payload:{clientId,contractType:'VARIABLE',billingMode:'HOURLY_FROM_FIRST_VISIT',includedVisits:1,retainerFeeCents:50000}});
    assert.equal(invalid.statusCode,400);
  } finally { await app.close(); }
});
