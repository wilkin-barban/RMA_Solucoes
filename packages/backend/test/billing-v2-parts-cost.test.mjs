import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setup, entryPayload } from './helpers.mjs';
import { invoiceModel } from '../src/services/pdf.js';

test('part cost is added to the monthly total and frozen in the closing snapshot', async () => {
  const { app, headers, db, contractId, clientId, equipmentId } = await setup();
  try {
    const entry = await app.inject({ method:'POST', url:'/api/entries', headers, payload:entryPayload({ contractId, start:'08:00', end:'09:00' }) });
    assert.equal(entry.statusCode,201);
    db.prepare('INSERT INTO parts (id,client_id,entry_id,equipment_id,name,cost_cents,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').run(randomUUID(),clientId,entry.json().id,equipmentId,'Part',3500,'2020','2020');
    const url = `/api/contracts/${contractId}/months/2026-09/summary`;
    const live = await app.inject({ method:'GET', url, headers });
    assert.equal(live.statusCode,200); assert.equal(live.json().partsTotalCents,3500); assert.equal(live.json().totals.amountCents,23500);
    const model = invoiceModel(live.json(), {clientName:'Client'});
    assert.equal(model.partsTotalCents,3500); assert.ok(model.notes.some(note => note.includes('peças')));
    const closing = await app.inject({ method:'POST', url:'/api/closings', headers, payload:{contractId,month:'2026-09'} });
    assert.equal(closing.statusCode,201);
    const closed = await app.inject({ method:'POST', url:`/api/closings/${closing.json().id}/transition`, headers, payload:{to:'SENT'} });
    assert.equal(closed.statusCode,200);
    db.prepare('UPDATE parts SET cost_cents=5000').run();
    const frozen = await app.inject({ method:'GET', url, headers });
    assert.equal(frozen.json().partsTotalCents,3500); assert.equal(frozen.json().totals.amountCents,23500);
  } finally { await app.close(); }
});
