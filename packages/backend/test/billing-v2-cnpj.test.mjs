import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

test('new clients require valid CNPJ and legacy clients stay editable', async () => {
  const { app, headers, clientId } = await setup();
  try {
    const before = await app.inject({ method:'GET', url:'/api/clients', headers });
    for (const cnpj of [undefined,'11.222.333/0001-82','11.222.333/0001-71','11.111.111/1111-11','invalid']) {
      const response = await app.inject({ method:'POST', url:'/api/clients', headers, payload:{ name:'New', ...(cnpj ? {cnpj} : {}) } });
      assert.equal(response.statusCode,400); assert.equal(response.json().error,'invalid_request');
    }
    assert.deepEqual((await app.inject({ method:'GET', url:'/api/clients', headers })).json(),before.json());
    const valid = await app.inject({ method:'POST', url:'/api/clients', headers, payload:{ name:'New', cnpj:'11.222.333/0001-81' } });
    assert.equal(valid.statusCode,201); assert.equal(valid.json().cnpj,'11222333000181');
    const edited = await app.inject({ method:'PUT', url:`/api/clients/${valid.json().id}`, headers, payload:{ name:'Updated' } });
    assert.equal(edited.statusCode,200); assert.equal(edited.json().cnpj,'11222333000181');
    const legacyEdit = await app.inject({ method:'PUT', url:`/api/clients/${clientId}`, headers, payload:{ name:'Legacy updated' } });
    assert.equal(legacyEdit.statusCode,200); assert.equal(legacyEdit.json().cnpj,null);
    const addToLegacy = await app.inject({ method:'PUT', url:`/api/clients/${clientId}`, headers, payload:{ name:'Legacy updated', cnpj:'11222333000181' } });
    assert.equal(addToLegacy.statusCode,200); assert.equal(addToLegacy.json().cnpj,'11222333000181');
  } finally { await app.close(); }
});
