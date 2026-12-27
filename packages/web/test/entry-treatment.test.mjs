import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const bundle = await build({ entryPoints: ['packages/web/src/modules/Entries.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);

test('fixed contract entry form asks for explicit charge treatment', () => {
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts: [{ id: 't', clientId: 'c', contractType: 'FIXED_MONTHLY' }], clientId: 'c', contractId: 't', visibleContracts: [], month: '2026-01' };
  const html = renderToStaticMarkup(React.createElement(module.exports.default, { shared }));
  assert.ok(html.includes('INCLUDED'), 'included treatment is available');
  assert.ok(html.includes('EXTRA'), 'extra treatment is available');
});

const { Window } = await import('happy-dom');
const window = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const { act } = React;
const interactive = await build({ stdin: { contents: "export { default as Screen } from './packages/web/src/modules/Entries.jsx'; export { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; export { createRoot } from 'react-dom/client';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} };
new Function('require', 'module', 'exports', interactive.outputFiles[0].text)(require, host, host.exports);
const { Screen, DialogProvider, createRoot } = host.exports;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await tick(); }); };
const button = (node, label) => [...node.querySelectorAll('button')].find(item => item.textContent.trim() === label);
const treatment = node => [...node.querySelectorAll('label')].find(label => label.textContent.includes('Tratamento da cobrança'))?.querySelector('select');
const change = async (element, value) => { assert.ok(element); await act(async () => { element.value = value; element.dispatchEvent(new window.Event('change', { bubbles: true })); }); };
const click = async element => { assert.ok(element); await act(async () => { element.click(); await tick(); }); };
const submit = async node => { const form = treatment(node).closest('form'); await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); }); await settle(); };
const entry = { id: 'e', clientUuid: 'u', date: '2026-01-10', start: '08:00', end: '17:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, equipmentIds: [], chargeTreatment: 'INCLUDED' };
async function withScreen(entries, run) {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options = {}) => { const method = options.method ?? 'GET'; calls.push({ url, method, body: options.body && JSON.parse(options.body) }); const result = url.startsWith('/api/entries?') ? entries : url.includes('/equipments') || url.startsWith('/api/closings') ? [] : url.endsWith('/calculation') ? { amountCents: 0 } : {}; return new Response(JSON.stringify(result), { status: 200, headers: { 'content-type': 'application/json' } }); };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  const contracts = [{ id: 't', clientId: 'c', contractType: 'FIXED_MONTHLY' }];
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts, visibleContracts: contracts, clientId: 'c', contractId: 't', month: '2026-01' };
  try { await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Screen, { shared }))); }); await settle(); await run(container, calls); }
  finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
}
test('fixed entry requires an explicit treatment and sends each selected treatment', async () => {
  await withScreen([], async (node, calls) => { assert.equal(treatment(node).value, ''); await submit(node); assert.match(node.textContent, /Selecione.*incluído.*extra/i); assert.equal(calls.filter(call => call.url === '/api/entries' && call.method === 'POST').length, 0); assert.equal([...node.querySelectorAll('[role="alert"]')].filter(item => /Selecione se o atendimento/.test(item.textContent)).length, 1, 'one inline actionable error, no dialog to dismiss'); for (const value of ['INCLUDED', 'EXTRA']) { await change(treatment(node), value); await submit(node); const writes = calls.filter(call => call.url === '/api/entries' && call.method === 'POST'); assert.equal(writes.at(-1)?.body.chargeTreatment, value); } });
});
test('editing a fixed entry preserves treatment unless explicitly changed', async () => {
  await withScreen([entry], async (node, calls) => { await click(button(node, 'Editar')); assert.equal(treatment(node).value, 'INCLUDED'); await submit(node); assert.equal(calls.filter(call => call.method === 'PUT').at(-1)?.body.chargeTreatment, 'INCLUDED'); await click(button(node, 'Editar')); await change(treatment(node), 'EXTRA'); await submit(node); const writes = calls.filter(call => call.method === 'PUT'); assert.equal(writes.length, 2); assert.equal(writes[1].body.chargeTreatment, 'EXTRA'); });
});

test('the entry form carries no native required: the submit guards are the only validation', async () => {
  // R2 (verificación 27/12/2026): a native `required` makes the browser
  // intercept the submit before the guards run, hiding their inline
  // messages behind the native bubble. The treatment select had it, and
  // the date/time fields rendered it by component default. The real-button
  // path is covered in a browser by e2e/entries-inline-guards.spec.mjs.
  await withScreen([], async node => {
    assert.equal(treatment(node).required, false, 'treatment select has no native required');
    assert.equal(node.querySelector('#entry-date').required, false, 'date field has no native required');
    for (const time of node.querySelectorAll('input[placeholder="HH:MM"]')) assert.equal(time.required, false, 'time fields have no native required');
  });
});
