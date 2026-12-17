import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

test('client panel identifies legacy duplicates and explains the explicit correction path', async () => {
  const require = createRequire(import.meta.url), React = require('react'), { renderToStaticMarkup } = require('react-dom/server');
  const bundle = await build({ entryPoints: ['packages/web/src/modules/parameters/ClientPanel.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
  const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
  const html = renderToStaticMarkup(React.createElement(module.exports.default, { clients: [{ id: 'a', name: 'First', cnpj: '11222333000181' }, { id: 'b', name: 'Second', cnpj: ' 11.222.333/0001-81 ' }], newName: '', newCnpj: '' }));
  assert.match(html, /CNPJ duplicado/); assert.match(html, /First \(a\)/); assert.match(html, /Second \(b\)/); assert.match(html, /confirme/i);
});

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
    const addToLegacy = await app.inject({ method:'PUT', url:`/api/clients/${clientId}`, headers, payload:{ name:'Legacy updated', cnpj:'11444777000161' } });
    assert.equal(addToLegacy.statusCode,200); assert.equal(addToLegacy.json().cnpj,'11444777000161');
  } finally { await app.close(); }
});

test('spaced legacy CNPJ conflicts on create and edit without changing its stored value', async () => {
  const { app, db, headers, clientId } = await setup();
  try {
    const legacy = ' 11.222.333/0001-81 ';
    db.prepare('UPDATE clients SET cnpj = ? WHERE id = ?').run(legacy, clientId);
    const other = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Mercado', cnpj: '11444777000161' } });
    assert.equal(other.statusCode, 201, other.body);
    for (const request of [
      { method: 'POST', url: '/api/clients', payload: { name: 'Outra', cnpj: '11222333000181' } },
      { method: 'PUT', url: `/api/clients/${other.json().id}`, payload: { name: 'Mercado', cnpj: '11.222.333/0001-81' } }
    ]) {
      const result = await app.inject({ ...request, headers });
      assert.equal(result.statusCode, 409, result.body);
      assert.equal(result.json().error, 'cnpj_already_used');
      assert.match(result.json().message, /Casa Croissant/);
    }
    assert.equal((await app.inject({ method: 'GET', url: '/api/clients', headers })).json().find(row => row.id === clientId).cnpj, legacy);
    assert.equal((await app.inject({ method: 'GET', url: '/api/clients', headers })).json().find(row => row.id === other.json().id).cnpj, '11444777000161');
  } finally { await app.close(); }
});

test('restoring a spaced legacy CNPJ rejects a live owner and keeps the client in trash', async () => {
  const { app, db, headers, clientId } = await setup();
  try {
    const legacy = ' 11.222.333/0001-81 ';
    db.prepare('UPDATE clients SET cnpj = ?, deleted_at = ? WHERE id = ?').run(legacy, '2020', clientId);
    // This active duplicate predates CNPJ reservation in the trash. The historical rows
    // remain intact on upgrade and restoring the trashed client must still be refused.
    db.prepare('INSERT INTO clients (id, name, cnpj, created_at) VALUES (?, ?, ?, ?)').run(
      '33333333-3333-4333-8333-333333333333', 'Aurora', '11222333000181', '2021'
    );
    const result = await app.inject({ method: 'POST', url: `/api/clients/${clientId}/restore`, headers });
    assert.equal(result.statusCode, 409, result.body);
    assert.equal(result.json().error, 'cnpj_already_used');
    assert.match(result.json().message, /Aurora/);
    assert.equal((await app.inject({ method: 'GET', url: '/api/trash', headers })).json().clients.some(client => client.id === clientId), true);
    assert.equal(db.prepare('SELECT cnpj FROM clients WHERE id = ?').get(clientId).cnpj, legacy);
  } finally { await app.close(); }
});

test('a CNPJ already used by a live client cannot be used again', async () => {
  const { setup } = await import('./helpers.mjs');
  const ctx = await setup();
  try {
    const headers = { ...ctx.headers };
    const first = await ctx.app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Aurora', cnpj: '11222333000181' } });
    assert.equal(first.statusCode, 201, first.body);

    const duplicate = await ctx.app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Outra padaria', cnpj: '11222333000181' } });
    assert.equal(duplicate.statusCode, 409, 'a second live client with the same CNPJ is refused');
    assert.equal(duplicate.json().error, 'cnpj_already_used');
    assert.match(duplicate.json().message, /Aurora/, 'the message names the client that already holds the CNPJ');

    // Editing another client into the same CNPJ is refused too.
    const other = (await ctx.app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Mercado', cnpj: '11444777000161' } })).json();
    const clash = await ctx.app.inject({ method: 'PUT', url: `/api/clients/${other.id}`, headers, payload: { name: 'Mercado', cnpj: '11222333000181' } });
    assert.equal(clash.statusCode, 409);
    assert.equal(clash.json().error, 'cnpj_already_used');

    // Saving the same client again with its own CNPJ is not a conflict.
    const same = await ctx.app.inject({ method: 'PUT', url: `/api/clients/${other.id}`, headers, payload: { name: 'Mercado Bom Dia', cnpj: '11444777000161' } });
    assert.equal(same.statusCode, 200, same.body);

    const id = first.json().id;
    const check = (cnpj, auth = headers) => ctx.app.inject({ method: 'POST', url: '/api/clients/cnpj-check', headers: auth, payload: { cnpj } });
    assert.equal((await check('11222333000181', {})).statusCode, 401);
    assert.equal((await check('11222333000182')).statusCode, 400);
    assert.equal((await check('11.222.333/0001-81')).statusCode, 409);

    const trashed = await ctx.app.inject({ method: 'DELETE', url: `/api/clients/${id}`, headers });
    assert.equal(trashed.statusCode, 204);
    const before = ctx.db.prepare('SELECT count(*) n FROM clients').get().n;
    for (const result of [
      await check('11.222.333/0001-81'),
      await ctx.app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Padaria nova', cnpj: '11222333000181' } }),
      await ctx.app.inject({ method: 'PUT', url: `/api/clients/${other.id}`, headers, payload: { name: 'Mercado', cnpj: '11.222.333/0001-81' } })
    ]) {
      assert.equal(result.statusCode, 409, result.body);
      assert.equal(result.json().error, 'cnpj_already_used');
      assert.equal(result.json().clientId, id);
      assert.match(result.json().message, /Aurora.*Lixeira.*Restaure/);
    }
    assert.equal(ctx.db.prepare('SELECT count(*) n FROM clients').get().n, before, 'the check and conflicts write nothing');
    assert.equal(ctx.db.prepare('SELECT cnpj FROM clients WHERE id = ?').get(other.id).cnpj, '11444777000161');
    const restore = await ctx.app.inject({ method: 'POST', url: `/api/clients/${id}/restore`, headers });
    assert.equal(restore.statusCode, 200, restore.body);
    assert.equal(restore.json().id, id);
    // A hard-deleted identifier is free; this SQL changes only the disposable test database.
    ctx.db.prepare('DELETE FROM clients WHERE id = ?').run(id);
    assert.equal((await check('11222333000181')).statusCode, 204);
    assert.equal((await ctx.app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Novo', cnpj: '11222333000181' } })).statusCode, 201);
  } finally { await ctx.app.close(); }
});

test('a legacy duplicate CNPJ still allows renaming the client while the conflict is being resolved', async () => {
  const { setup } = await import('./helpers.mjs');
  const { ensureClientCnpjProtection } = await import('../src/db.js');
  const ctx = await setup();
  try {
    // Two live clients already share a CNPJ, exactly the state the migration preserves for an
    // explicit remediation. Neither must be editable-blocked in the meantime.
    const clash = '11222333000181';
    const a = (await ctx.app.inject({ method: 'POST', url: '/api/clients', headers: ctx.headers, payload: { name: 'Aurora', cnpj: clash } })).json();
    // Rebuild the exact legacy state: no unique index, no guards, two live rows sharing a CNPJ.
    ctx.db.exec('DROP INDEX IF EXISTS clients_live_cnpj_normalized_unique; DROP TRIGGER IF EXISTS clients_cnpj_guard_insert; DROP TRIGGER IF EXISTS clients_cnpj_guard_update');
    ctx.db.prepare('INSERT INTO clients (id, name, cnpj, created_at) VALUES (?, ?, ?, ?)').run('11111111-1111-4111-8111-111111111111', 'Padaria Antiga', clash, new Date().toISOString());
    ensureClientCnpjProtection(ctx.db);
    assert.equal(ctx.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'clients_live_cnpj_normalized_unique'").get().n, 0, 'the index stays off while duplicates exist');

    const renamed = await ctx.app.inject({ method: 'PUT', url: `/api/clients/${a.id}`, headers: ctx.headers, payload: { name: 'Aurora Renomeada', cnpj: clash } });
    assert.equal(renamed.statusCode, 200, `renaming with the unchanged CNPJ must keep working: ${renamed.body}`);
    assert.equal(renamed.json().name, 'Aurora Renomeada');

    const renamedLegacy = await ctx.app.inject({ method: 'PUT', url: '/api/clients/11111111-1111-4111-8111-111111111111', headers: ctx.headers, payload: { name: 'Padaria Renomeada', cnpj: clash } });
    assert.equal(renamedLegacy.statusCode, 200, `the legacy duplicate can also be renamed: ${renamedLegacy.body}`);

    // A genuine CNPJ change that collides is still refused.
    const other = (await ctx.app.inject({ method: 'POST', url: '/api/clients', headers: ctx.headers, payload: { name: 'Mercado', cnpj: '11444777000161' } })).json();
    const moved = await ctx.app.inject({ method: 'PUT', url: `/api/clients/${other.id}`, headers: ctx.headers, payload: { name: 'Mercado', cnpj: clash } });
    assert.equal(moved.statusCode, 409, 'changing to a CNPJ another live client owns is still refused');
    assert.equal(moved.json().error, 'cnpj_already_used');
  } finally { await ctx.app.close(); }
});

test('editing a legacy duplicate client through the form path still succeeds when the CNPJ is reformatted', async () => {
  const { setup } = await import('./helpers.mjs');
  const { ensureClientCnpjProtection } = await import('../src/db.js');
  const ctx = await setup();
  try {
    const a = (await ctx.app.inject({ method: 'POST', url: '/api/clients', headers: ctx.headers, payload: { name: 'Aurora', cnpj: '11.222.333/0001-81' } })).json();
    ctx.db.exec('DROP INDEX IF EXISTS clients_live_cnpj_normalized_unique; DROP TRIGGER IF EXISTS clients_cnpj_guard_insert; DROP TRIGGER IF EXISTS clients_cnpj_guard_update');
    ctx.db.prepare('INSERT INTO clients (id, name, cnpj, created_at) VALUES (?, ?, ?, ?)').run('22222222-2222-4222-8222-222222222222', 'Padaria Antiga', '11222333000181', new Date().toISOString());
    ensureClientCnpjProtection(ctx.db);

    // The form resubmits the CNPJ exactly as it was displayed to the operator.
    for (const sent of ['11.222.333/0001-81', '11222333000181']) {
      const renamed = await ctx.app.inject({ method: 'PUT', url: `/api/clients/${a.id}`, headers: ctx.headers, payload: { name: `Aurora ${sent.length}`, cnpj: sent } });
      assert.equal(renamed.statusCode, 200, `reformatted-unchanged CNPJ ${sent} must not block the edit: ${renamed.body}`);
    }
  } finally { await ctx.app.close(); }
});

test('alphanumeric CNPJ (IN RFB 2.229/2024) creates, checks, edits and stays unique', async () => {
  const { app, headers } = await setup();
  try {
    // Official example, typed lowercase: stored normalized uppercase without punctuation.
    const created = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Alfanumérico', cnpj: '12.abc.345/01de-35' } });
    assert.equal(created.statusCode, 201, created.body);
    assert.equal(created.json().cnpj, '12ABC34501DE35');
    const id = created.json().id;
    // Same CNPJ in another spelling is a duplicate, on check and on create.
    for (const request of [
      { method: 'POST', url: '/api/clients/cnpj-check', payload: { cnpj: '12ABC34501DE35' } },
      { method: 'POST', url: '/api/clients', payload: { name: 'Outra', cnpj: '12.ABC.345/01DE-35' } }
    ]) {
      const result = await app.inject({ ...request, headers });
      assert.equal(result.statusCode, 409, result.body);
      assert.equal(result.json().error, 'cnpj_already_used');
    }
    // Renaming keeps the alphanumeric CNPJ; a wrong check digit and a repeated
    // series are refused without writing.
    const renamed = await app.inject({ method: 'PUT', url: `/api/clients/${id}`, headers, payload: { name: 'Alfanumérico 2' } });
    assert.equal(renamed.statusCode, 200, renamed.body);
    assert.equal(renamed.json().cnpj, '12ABC34501DE35');
    for (const cnpj of ['12.ABC.345/01DE-36', 'AAAAAAAAAAAA00', '12.ABC.345/01DE-3A', '00000000000000']) {
      const result = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Inválido', cnpj } });
      assert.equal(result.statusCode, 400, `${cnpj} ${result.body}`);
    }
    // Numeric CNPJs keep working beside the alphanumeric one.
    const numeric = await app.inject({ method: 'POST', url: '/api/clients', headers, payload: { name: 'Numérico', cnpj: '11.222.333/0001-81' } });
    assert.equal(numeric.statusCode, 201, numeric.body);
  } finally { await app.close(); }
});
