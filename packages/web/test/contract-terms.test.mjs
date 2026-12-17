import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const bundle = await build({ entryPoints: ['packages/web/src/modules/Parameters.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);

test('contract creation exposes fixed and variable types and payment term', () => {
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts: [], clientId: 'c', contractId: '', refreshScope() {} };
  const html = renderToStaticMarkup(React.createElement(module.exports.default, { shared }));
  assert.ok(html.includes('FIXED_MONTHLY'), 'fixed type is available');
  assert.ok(html.includes('VARIABLE'), 'variable type is available');
  assert.ok(/prazo de pagamento/i.test(html), 'payment term is available');
});

const { Window } = await import('happy-dom');
const window = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const { act } = React;
const interactive = await build({ stdin: { contents: "export { default as Screen } from './packages/web/src/modules/Parameters.jsx'; export { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; export { createRoot } from 'react-dom/client';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} };
new Function('require', 'module', 'exports', interactive.outputFiles[0].text)(require, host, host.exports);
const { Screen, DialogProvider, createRoot } = host.exports;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await tick(); }); };
const button = (node, label) => [...node.querySelectorAll('button')].find(item => item.textContent.trim() === label);
const field = (form, label) => [...form.querySelectorAll('label')].find(item => item.textContent.includes(label))?.querySelector('input,select');
const change = async (element, value) => { assert.ok(element); await act(async () => { if (element.tagName === 'INPUT') Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(element, value); else element.value = value; element.dispatchEvent(new window.Event(element.tagName === 'INPUT' ? 'input' : 'change', { bubbles: true })); }); };
const click = async element => { assert.ok(element); await act(async () => { element.click(); await tick(); }); };
const submit = async form => { assert.ok(form); await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); }); await settle(); };
async function withScreen(contracts, run, conflict = false) {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options = {}) => { const method = options.method ?? 'GET'; calls.push({ url, method, body: options.body && JSON.parse(options.body) }); return new Response(JSON.stringify(conflict && method === 'PUT' ? { error: 'contract_type_has_entries' } : method === 'GET' ? [] : {}), { status: conflict && method === 'PUT' ? 409 : 200, headers: { 'content-type': 'application/json' } }); };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts, clientId: 'c', contractId: contracts[0]?.id ?? '', refreshScope: async () => true };
  try { await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Screen, { shared }))); }); await settle(); await run(container, calls); }
  finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
}
const createForm = node => button(node, 'Criar contrato').closest('form');
const legacy = mode => ({ id: 't', clientId: 'c', billingMode: mode, includedVisits: mode === 'RETAINER_WITH_INCLUDED_VISITS' ? 3 : 0, retainerFeeCents: mode === 'RETAINER_WITH_INCLUDED_VISITS' ? 50000 : 0 });

test('creating a fixed monthly contract submits its terms and default payment deadline', async () => {
  await withScreen([], async (node, calls) => { const form = createForm(node); await change(field(form, 'Tipo de contrato'), 'FIXED_MONTHLY'); await change(field(form, 'Mensalidade'), '123.45'); await submit(form); const body = calls.find(call => call.url === '/api/contracts' && call.method === 'POST')?.body; assert.ok(body); assert.equal(body.contractType, 'FIXED_MONTHLY'); assert.equal(body.monthlyFeeCents, 12345); assert.equal(body.paymentTermDays, 30); });
});
test('creating a fixed contract from a retainer reference submits hourly-shaped terms', async () => {
  await withScreen([legacy('RETAINER_WITH_INCLUDED_VISITS')], async (node, calls) => { const form = createForm(node); await change(field(form, 'Tipo de contrato'), 'FIXED_MONTHLY'); await change(field(form, 'Mensalidade'), '1.200,00'); await submit(form); const body = calls.find(call => call.url === '/api/contracts' && call.method === 'POST')?.body; assert.ok(body); assert.equal(body.contractType, 'FIXED_MONTHLY'); assert.equal(body.billingMode, 'HOURLY_FROM_FIRST_VISIT'); assert.equal(body.includedVisits, 0); assert.equal(body.retainerFeeCents, 0); assert.equal(body.monthlyFeeCents, 120000); });
});
test('creating a variable contract does not submit a monthly fee', async () => {
  await withScreen([], async (node, calls) => { await submit(createForm(node)); const body = calls.find(call => call.url === '/api/contracts' && call.method === 'POST')?.body; assert.ok(body); assert.equal(body.contractType, 'VARIABLE'); assert.equal(Object.hasOwn(body, 'monthlyFeeCents'), false); });
});
test('editing legacy hourly and retainer contracts preserves their stored shape', async () => {
  for (const mode of ['HOURLY_FROM_FIRST_VISIT', 'RETAINER_WITH_INCLUDED_VISITS']) await withScreen([legacy(mode)], async (node, calls) => { await click(button(node, 'Editar contrato')); await submit(button(node, 'Salvar contrato').closest('form')); const body = calls.find(call => call.method === 'PUT' && call.url === '/api/contracts/t')?.body; assert.ok(body); assert.equal(Object.hasOwn(body, 'contractType'), false); assert.equal(body.billingMode, mode); assert.equal(body.includedVisits, legacy(mode).includedVisits); assert.equal(body.retainerFeeCents, legacy(mode).retainerFeeCents); });
});
test('rejected conversion retains the previous type and displays the server message', async () => {
  await withScreen([{ ...legacy('HOURLY_FROM_FIRST_VISIT'), contractType: 'VARIABLE' }], async (node, calls) => { await click(button(node, 'Editar contrato')); const form = button(node, 'Salvar contrato').closest('form'); await change(field(form, 'Tipo de contrato'), 'FIXED_MONTHLY'); await submit(form); assert.equal(calls.filter(call => call.method === 'PUT').length, 1); assert.match(node.textContent, /Não é possível alterar o tipo do contrato porque existem lançamentos vinculados/); assert.match(node.textContent, /Tipo atual: Variável/); assert.equal(field(form, 'Tipo de contrato').value, 'FIXED_MONTHLY', 'the unsaved draft remains distinguishable from the stored type'); }, true);
});
