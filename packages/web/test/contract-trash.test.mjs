import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { api } from '../src/api.js';

async function loadTrash() {
  const bundle = await build({ entryPoints: ['packages/web/src/modules/Trash.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  return module.exports;
}

test('unified trash API uses the specified endpoints and purge body', async () => {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options) => { calls.push([url, options.method, options.body]); return new Response('{}'); };
  try {
    await api.trash(); await api.restoreClient('a'); await api.restoreContract('b'); await api.purgeTrash('all'); await api.audit();
    assert.deepEqual(calls, [['/api/trash', 'GET', undefined], ['/api/clients/a/restore', 'POST', undefined], ['/api/contracts/b/restore', 'POST', undefined], ['/api/trash/purge', 'POST', '{"kind":"all"}'], ['/api/audit?limit=100&offset=0', 'GET', undefined]]);
  } finally { globalThis.fetch = original; }
});

test('trash displays distinct kinds, audit history and accessible actions', async () => {
  const { TrashContents } = await loadTrash();
  const html = renderToStaticMarkup(React.createElement(TrashContents, { data: { clients: [{ id: 'a', name: 'Padaria' }], contracts: [{ id: 'b', clientName: 'Padaria', clientTrashed: true }] }, events: [{ id: 'e', entity: 'client', entityId: 'a', action: 'Cliente movido para a lixeira', actor: 'Ana', createdAt: '2025-01-02T12:00:00Z' }], onRestore() {}, onPurge() {} }));
  for (const text of ['Clientes', 'Contratos', 'Cliente', 'Contrato', 'Histórico', 'Ana', 'Cliente movido para a lixeira', 'Restaurar', 'Esvaziar']) assert.ok(html.includes(text), text);
  assert.match(html, /restaurar o cliente primeiro/i);
  assert.match(html, /<button[^>]*type="button"/);
});

test('navigation exposes Lixeira independently of Parâmetros', async () => {
  const app = await readFile('packages/web/src/App.jsx', 'utf8');
  const parameters = await readFile('packages/web/src/modules/Parameters.jsx', 'utf8');
  assert.match(app, /id: 'trash', label: 'Lixeira'/);
  assert.match(app, /active === 'trash' && <Trash/);
  assert.doesNotMatch(parameters, /TrashPanel/);
  assert.match(parameters, /shared\.clearDeletedClient\(client\.id\)/);
});

test('restore and purge require confirmation and refresh only after success', async () => {
  const { performTrashAction } = await loadTrash();
  const calls = [];
  const deps = { confirm: async () => false, mutate: async () => calls.push('mutate'), refresh: async () => calls.push('refresh') };
  await performTrashAction('all', 'purge', deps); assert.deepEqual(calls, []);
  deps.confirm = async message => { calls.push(message); return true; };
  await performTrashAction('all', 'purge', deps);
  assert.match(calls[0], /backup automátic/i); assert.deepEqual(calls.slice(1), ['mutate', 'refresh']);
  calls.length = 0;
  await performTrashAction('clients', 'purge', deps);
  assert.match(calls[0], /contratos desses clientes que já estão na lixeira/);
  assert.deepEqual(calls.slice(1), ['mutate', 'refresh']);
  calls.length = 0;
  await performTrashAction('a', 'client', deps);
  assert.match(calls[0], /Restaurar este cliente/); assert.deepEqual(calls.slice(1), ['mutate', 'refresh']);
  calls.length = 0; deps.mutate = async () => { throw new Error('failed'); };
  await assert.rejects(performTrashAction('a', 'client', deps), /failed/); assert.equal(calls.length, 1);
});
