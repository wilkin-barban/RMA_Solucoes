import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload, config } from './helpers.mjs';

test('private routes reject missing sessions and CRUD requires valid payloads', async () => {
  const { app, headers, clientId, equipmentId } = await setup();
  try {
    assert.equal((await app.inject({ method: 'GET', url: '/api/clients' })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: ' ' } })).statusCode, 400);
    const created = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Padaria Nova' } });
    assert.equal(created.statusCode, 201);
    assert.equal((await app.inject({ method: 'GET', url: '/api/clients', headers })).json().length, 2);
    assert.equal((await app.inject({ method: 'PUT', url: `/api/clients/${clientId}`, headers, payload: { name: 'Casa Croissant II' } })).json().name, 'Casa Croissant II');
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/clients/${clientId}`, headers })).statusCode, 409);
    assert.equal((await app.inject({ method: 'GET', url: `/api/equipments?clientId=${clientId}`, headers })).json()[0].name, 'Forno Ramalhos');
    assert.equal((await app.inject({ method: 'POST', url: '/api/equipments', headers, payload: { clientId, name: 'Novo', category: 'fria' } })).statusCode, 201);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/equipments/${equipmentId}`, headers })).statusCode, 204);
    assert.equal((await app.inject({ method: 'POST', url: '/api/holidays', headers, payload: { date: '2026-09-07', name: 'Independência', scope: 'national' } })).statusCode, 201);
    assert.equal((await app.inject({ method: 'GET', url: '/api/holidays', headers })).json()[0].date, '2026-09-07');
  } finally { await app.close(); }
});
