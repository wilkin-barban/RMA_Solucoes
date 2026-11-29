import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { api } from '../src/api.js';

async function loadPanel() {
  const bundle = await build({ entryPoints: ['packages/web/src/modules/parameters/TrashPanel.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  return module.exports;
}

test('trash API lists and restores contracts', async () => {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options) => { calls.push([url, options.method]); return new Response('{}', { status: 200 }); };
  try {
    await api.contractTrash();
    await api.restoreContract('c1');
    assert.deepEqual(calls, [['/api/contracts/trash', 'GET'], ['/api/contracts/c1/restore', 'POST']]);
  } finally { globalThis.fetch = original; }
});

test('trash panel renders audit details, empty state and native disclosure', async () => {
  const { TrashContents, default: TrashPanel } = await loadPanel();
  const item = { id: 'c1', clientName: 'Padaria', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', deletedAt: '2025-01-02T12:00:00Z', deletedBy: 'operador' };
  const html = renderToStaticMarkup(React.createElement(TrashContents, { items: [item], onRestore() {} }));
  for (const value of ['Padaria', 'Abono com visitas incluídas', '02/01/2025 12:00 (UTC)', 'operador', 'Restaurar']) assert.ok(html.includes(value), value);
  assert.match(renderToStaticMarkup(React.createElement(TrashContents, { items: [] })), /lixeira está vazia/i);
  assert.match(renderToStaticMarkup(React.createElement(TrashPanel, { refreshScope() {} })), /<details[^>]*>.*<summary/);
});

test('restore requires confirmation, removes row and refreshes scope only on success', async () => {
  const { restoreTrashContract } = await loadPanel();
  const calls = [];
  const item = { id: 'c1', clientName: 'Padaria' };
  const deps = { confirm: async () => false, restore: async id => calls.push(['restore', id]), remove: id => calls.push(['remove', id]), refreshScope: async () => calls.push(['refresh']) };
  await restoreTrashContract(item, deps);
  assert.deepEqual(calls, []);
  deps.confirm = async (message, title) => { calls.push(['confirm', message, title]); return true; };
  await restoreTrashContract(item, deps);
  assert.match(calls[0][1], /Padaria/);
  assert.deepEqual(calls.slice(1), [['restore', 'c1'], ['remove', 'c1'], ['refresh']]);
  calls.length = 0;
  deps.restore = async () => { throw new Error('failed'); };
  await assert.rejects(restoreTrashContract(item, deps), /failed/);
  assert.equal(calls.length, 1);
});
