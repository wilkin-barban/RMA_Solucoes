import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

const list = async (app, headers) => (await app.inject({ method: 'GET', url: '/api/holidays', headers })).json();
const find = async (app, headers, date) => (await list(app, headers)).find(item => item.date === date) ?? null;

test('editing an existing holiday changes only name and scope and preserves the enabled state', async () => {
  const { app, headers } = await setup();
  try {
    const disabled = await app.inject({ method: 'PATCH', url: '/api/holidays/2027-04-21', headers, payload: { enabled: false } });
    assert.equal(disabled.statusCode, 200);

    const edited = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Tiradentes (feriado nacional)', scope: 'state' } });
    assert.equal(edited.statusCode, 200);
    assert.deepEqual(edited.json(), { date: '2027-04-21', name: 'Tiradentes (feriado nacional)', scope: 'state', enabled: false });

    const stored = await find(app, headers, '2027-04-21');
    assert.deepEqual(stored, { date: '2027-04-21', name: 'Tiradentes (feriado nacional)', scope: 'state', enabled: false });

    const enabledAgain = await app.inject({ method: 'PATCH', url: '/api/holidays/2027-04-21', headers, payload: { enabled: true } });
    assert.equal(enabledAgain.statusCode, 200);
    const afterReenable = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Tiradentes', scope: 'national' } });
    assert.equal(afterReenable.statusCode, 200);
    assert.equal(afterReenable.json().enabled, true);
    assert.equal(afterReenable.json().name, 'Tiradentes');
  } finally { await app.close(); }
});

test('editing a holiday that does not exist returns 404 and never recreates it', async () => {
  const { app, headers } = await setup();
  try {
    const before = (await list(app, headers)).length;
    const missing = await app.inject({ method: 'PUT', url: '/api/holidays/2028-03-15', headers, payload: { name: 'Feriado inventado', scope: 'national' } });
    assert.equal(missing.statusCode, 404);
    assert.deepEqual(missing.json(), { error: 'not_found' });
    assert.equal(await find(app, headers, '2028-03-15'), null);
    assert.equal((await list(app, headers)).length, before);

    const removed = await app.inject({ method: 'DELETE', url: '/api/holidays/2027-04-21', headers });
    assert.equal(removed.statusCode, 204);
    const afterDelete = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Tiradentes', scope: 'national' } });
    assert.equal(afterDelete.statusCode, 404);
    assert.equal(await find(app, headers, '2027-04-21'), null);
    assert.equal((await list(app, headers)).length, before - 1, 'only the deleted holiday is missing; the rejected edit must not recreate it');
  } finally { await app.close(); }
});

test('editing a holiday rejects malformed input without writing anything', async () => {
  const { app, headers } = await setup();
  try {
    const before = await find(app, headers, '2027-04-21');
    for (const [label, payload] of [
      ['missing scope', { name: 'Tiradentes' }],
      ['unknown field', { name: 'Tiradentes', scope: 'national', enabled: false }],
      ['blank name', { name: '   ', scope: 'national' }],
      ['invalid scope', { name: 'Tiradentes', scope: 'country' }]
    ]) {
      const rejected = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload });
      assert.equal(rejected.statusCode, 400, label);
      assert.equal(rejected.json().error, 'invalid_request', label);
      assert.deepEqual(await find(app, headers, '2027-04-21'), before, label);
    }
    const invalidDate = await app.inject({ method: 'PUT', url: '/api/holidays/2027-02-30', headers, payload: { name: 'Tiradentes', scope: 'national' } });
    assert.equal(invalidDate.statusCode, 400);
  } finally { await app.close(); }
});

test('creating a holiday keeps the upsert behavior and never changes the enabled state', async () => {
  const { app, headers } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/holidays', headers, payload: { date: '2028-03-15', name: 'Feriado novo', scope: 'municipal' } });
    assert.equal(created.statusCode, 201);
    assert.deepEqual(created.json(), { date: '2028-03-15', name: 'Feriado novo', scope: 'municipal', enabled: true });

    await app.inject({ method: 'PATCH', url: '/api/holidays/2028-03-15', headers, payload: { enabled: false } });
    const upserted = await app.inject({ method: 'POST', url: '/api/holidays', headers, payload: { date: '2028-03-15', name: 'Feriado novo revisado', scope: 'state' } });
    assert.equal(upserted.statusCode, 201);
    assert.deepEqual(upserted.json(), { date: '2028-03-15', name: 'Feriado novo revisado', scope: 'state', enabled: false });
  } finally { await app.close(); }
});
