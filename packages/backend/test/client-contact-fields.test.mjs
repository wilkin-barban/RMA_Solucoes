import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

// Santa Clara D2 (29/12/2026): the client's optional contact fields — endereco
// and whatsapp. Additive and nullable: creating without them, keeping them by
// omitting them on update, and clearing them by sending them blank.
test('client contact fields: create, list, keep, update and clear', async () => {
  const { app, headers } = await setup();
  try {
    const created = await app.inject({
      method: 'POST', url: '/api/clients', headers,
      payload: { name: 'Mercado Contato', cnpj: '11.222.333/0001-81', endereco: '  Rua das Flores, 123  ', whatsapp: '(41) 99999-9999' },
    });
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().endereco, 'Rua das Flores, 123', 'the address is stored trimmed');
    assert.equal(created.json().whatsapp, '(41) 99999-9999');
    const id = created.json().id;

    const listed = (await app.inject({ method: 'GET', url: '/api/clients', headers })).json().find(client => client.id === id);
    assert.equal(listed.endereco, 'Rua das Flores, 123');
    assert.equal(listed.whatsapp, '(41) 99999-9999');

    // Omitting the fields on update keeps the stored values.
    const kept = await app.inject({ method: 'PUT', url: `/api/clients/${id}`, headers, payload: { name: 'Mercado Contato 2' } });
    assert.equal(kept.statusCode, 200);
    assert.equal(kept.json().endereco, 'Rua das Flores, 123');
    assert.equal(kept.json().whatsapp, '(41) 99999-9999');

    // Sending new values replaces them; sending blank clears.
    const updated = await app.inject({ method: 'PUT', url: `/api/clients/${id}`, headers, payload: { name: 'Mercado Contato 2', whatsapp: '(41) 98888-7777' } });
    assert.equal(updated.json().whatsapp, '(41) 98888-7777');
    assert.equal(updated.json().endereco, 'Rua das Flores, 123', 'an omitted field is still kept when another is sent');
    const cleared = await app.inject({ method: 'PUT', url: `/api/clients/${id}`, headers, payload: { name: 'Mercado Contato 2', endereco: '   ', whatsapp: '' } });
    assert.equal(cleared.json().endereco, null);
    assert.equal(cleared.json().whatsapp, null);

    // A client created without them reads nulls, and blank strings never store.
    const plain = await app.inject({
      method: 'POST', url: '/api/clients', headers,
      payload: { name: 'Sem Contato', cnpj: '11.444.777/0001-61', endereco: ' ', whatsapp: '' },
    });
    assert.equal(plain.statusCode, 201);
    assert.equal(plain.json().endereco, null);
    assert.equal(plain.json().whatsapp, null);

    // Overlong values are refused like any other invalid input.
    const tooLong = await app.inject({
      method: 'POST', url: '/api/clients', headers,
      payload: { name: 'Longo', cnpj: '11.222.333/0001-81', endereco: 'x'.repeat(301) },
    });
    assert.equal(tooLong.statusCode, 400);
  } finally { await app.close(); }
});
