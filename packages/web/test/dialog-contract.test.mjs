import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { api, parameterError } from '../src/api.js';

async function load(path) {
  const bundle = await build({ entryPoints: [path], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  return module.exports;
}

test('contract deletion uses DELETE and explains protected billing history', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => { calls.push({ url, method: options.method }); return new Response(null, { status: 204 }); };
  try {
    await api.deleteContract('contract-1');
    assert.deepEqual(calls, [{ url: '/api/contracts/contract-1', method: 'DELETE' }]);
    assert.match(parameterError(new Error('contract_has_entries')), /lançamentos/i);
    assert.match(parameterError(new Error('contract_has_closings')), /fechamentos/i);
  } finally { globalThis.fetch = original; }
});

test('contract panel offers deletion for each contract', async () => {
  const { default: ContractPanel } = await load('packages/web/src/modules/parameters/ContractPanel.jsx');
  const html = renderToStaticMarkup(React.createElement(ContractPanel, { clientContracts: [{ id: 'contract-1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }], newContract: {}, contractId: 'contract-1' }));
  assert.match(html, /Mover para a lixeira/);
});

test('contract panel labels the current scope as selected, not active', async () => {
  const { default: ContractPanel } = await load('packages/web/src/modules/parameters/ContractPanel.jsx');
  const clientContracts = ['contract-1', 'contract-2'].map(id => ({ id, billingMode: 'HOURLY_FROM_FIRST_VISIT' }));
  const html = renderToStaticMarkup(React.createElement(ContractPanel, { clientContracts, newContract: {}, contractId: 'contract-2' }));
  assert.match(html, />selecionado</i);
  assert.doesNotMatch(html, />ativo<|tornar ativo/i);
});

test('contract panel makes the select action an unmistakable primary button', async () => {
  const { default: ContractPanel } = await load('packages/web/src/modules/parameters/ContractPanel.jsx');
  const clientContracts = ['contract-1', 'contract-2'].map(id => ({ id, billingMode: 'HOURLY_FROM_FIRST_VISIT' }));
  const html = renderToStaticMarkup(React.createElement(ContractPanel, { clientContracts, newContract: {}, contractId: 'contract-2' }));
  const buttons = [...html.matchAll(/<button\b[^>]*data-support-target="parameters-select-contract"[^>]*>([^<]*)<\/button>/g)];
  assert.equal(buttons.length, 1, 'only the unselected contract offers the select action');
  const button = buttons[0][0];
  assert.match(button, /class="btn btn-primary text-xs"/);
  assert.match(button, /type="button"/);
  assert.match(button, /Selecionar contrato/);
  assert.doesNotMatch(html, /text-xs text-link underline/, 'the select action is no longer a tiny inline link');
});

test('identical failures notify twice after the first notification closes', async () => {
  const { createErrorReporter } = await load('packages/web/src/components/DialogProvider.jsx');
  const shown = [];
  const report = createErrorReporter(message => { shown.push(message); return Promise.resolve(); }, () => {});
  await report('Falha');
  await report('Falha');
  assert.deepEqual(shown, ['Falha', 'Falha']);
});

test('successful deletion clears the selection even after the local view unmounts', async () => {
  const { deleteContractAndClearSelection } = await import('../src/api.js');
  let resolveDelete, selected = 'c1';
  const pending = deleteContractAndClearSelection('c1', () => new Promise(resolve => { resolveDelete = resolve; }), id => { if (selected === id) selected = ''; });
  resolveDelete();
  await pending;
  assert.equal(selected, '');
  selected = 'c1';
  await assert.rejects(deleteContractAndClearSelection('c1', () => Promise.reject(new Error('conflict')), () => { selected = ''; }));
  assert.equal(selected, 'c1');
});

test('application dialogs wait while help is open', async () => {
  const { canShowAppDialog } = await load('packages/web/src/components/DialogProvider.jsx');
  assert.equal(canShowAppDialog({ kind: 'notify' }, true), false);
  assert.equal(canShowAppDialog({ kind: 'notify' }, false), true);
  assert.equal(canShowAppDialog(null, false), false);
});

test('dialog restores focus only to a trigger still in the document', async () => {
  const { restoreDialogFocus } = await load('packages/web/src/components/DialogProvider.jsx');
  let calls = 0;
  const trigger = { isConnected: true, focus: () => calls++ };
  restoreDialogFocus(trigger);
  trigger.isConnected = false;
  restoreDialogFocus(trigger);
  assert.equal(calls, 1);
});

test('dialog keyboard handling wraps focus and Escape cancels', async () => {
  const { handleDialogKey } = await load('packages/web/src/components/DialogProvider.jsx');
  const focused = [];
  const first = { focus: () => focused.push('first') };
  const last = { focus: () => focused.push('last') };
  const node = { querySelectorAll: () => [first, last], contains: item => item === first || item === last };
  let prevented = 0, closed;
  const event = (key, shiftKey = false) => ({ key, shiftKey, preventDefault: () => prevented++ });
  handleDialogKey(event('Tab'), node, last, value => { closed = value; });
  handleDialogKey(event('Tab', true), node, first, value => { closed = value; });
  handleDialogKey(event('Escape'), node, first, value => { closed = value; });
  assert.deepEqual(focused, ['first', 'last']);
  assert.equal(prevented, 3);
  assert.equal(closed, false);
});

test('confirmation dialog is labelled and modal with explicit choices', async () => {
  const { DialogView } = await load('packages/web/src/components/DialogProvider.jsx');
  const html = renderToStaticMarkup(React.createElement(DialogView, { dialog: { title: 'Excluir contrato', message: 'Confirmar exclusão?', kind: 'confirm' }, onClose() {} }));
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /aria-labelledby=/);
  assert.match(html, /Confirmar exclusão\?/);
  assert.match(html, /Cancelar/);
});
