import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload } from './helpers.mjs';

test('invoice writes audit registration and correction atomically and rejects without changes', async () => {
  const { app, headers, db, contractId } = await setup();
  try {
    assert.equal((await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, start: '08:00', end: '09:00' }) })).statusCode, 201);
    const id = (await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } })).json().id;
    const url = `/api/closings/${id}/invoice`;
    const payload = { number: 'NF-1', totalCents: 20000, issuedAt: '2026-09-30' };
    const snapshot = () => ({ row: db.prepare('SELECT * FROM monthly_closings WHERE id = ?').get(id), events: db.prepare('SELECT * FROM closing_events WHERE closing_id = ? ORDER BY rowid').all(id) });
    let before = snapshot();
    assert.equal((await app.inject({ method: 'PUT', url, headers, payload })).statusCode, 409);
    assert.deepEqual(snapshot(), before);
    assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'SENT' } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'PUT', url, headers, payload })).statusCode, 200);
    assert.equal((await app.inject({ method: 'PUT', url, headers, payload: { ...payload, number: 'NF-2' } })).statusCode, 200);
    const detail = (await app.inject({ method: 'GET', url: `/api/closings/${id}`, headers })).json();
    const events = detail.events.filter(e => e.action.startsWith('INVOICE_'));
    assert.deepEqual(events.map(e => e.action), ['INVOICE_REGISTERED', 'INVOICE_CORRECTED']);
    const user = db.prepare('SELECT id, name FROM users LIMIT 1').get();
    for (const event of events) {
      assert.equal(event.actorId, user.id); assert.equal(event.actorName, user.name);
      assert.ok(!Number.isNaN(Date.parse(event.createdAt)));
    }
    assert.equal(detail.events[0].actorId, user.id); assert.equal(detail.events[0].actorName, user.name);
    before = snapshot();
    assert.equal((await app.inject({ method: 'PUT', url, headers, payload: { ...payload, totalCents: -1 } })).statusCode, 400);
    assert.equal((await app.inject({ method: 'PUT', url, payload })).statusCode, 401);
    assert.deepEqual(snapshot(), before);
    db.prepare("UPDATE monthly_closings SET snapshot_json = '{}' WHERE id = ?").run(id);
    before = snapshot();
    assert.equal((await app.inject({ method: 'PUT', url, headers, payload })).statusCode, 409);
    assert.deepEqual(snapshot(), before);
    db.prepare("UPDATE monthly_closings SET state = 'PAID' WHERE id = ?").run(id);
    before = snapshot();
    assert.equal((await app.inject({ method: 'PUT', url, headers, payload })).statusCode, 409);
    assert.deepEqual(snapshot(), before);
    db.prepare('UPDATE monthly_closings SET state = ?, snapshot_json = ? WHERE id = ?').run('SENT', JSON.stringify({ totals: { amountCents: 20000 } }), id);
    before = snapshot();
    db.exec("CREATE TRIGGER reject_invoice_event BEFORE INSERT ON closing_events WHEN NEW.action = 'INVOICE_CORRECTED' BEGIN SELECT RAISE(ABORT, 'audit failure'); END");
    assert.equal((await app.inject({ method: 'PUT', url, headers, payload })).statusCode, 500);
    assert.deepEqual(snapshot(), before);
  } finally { await app.close(); }
});
