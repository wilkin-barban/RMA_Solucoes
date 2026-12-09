import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

// R3-H01: the delete button must send the id of the row it belongs to. The dialog names the clicked
// period and the request has to carry that same period.
const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url), React = require('react'), { act } = React;
const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Parameters from './packages/web/src/modules/Parameters.jsx'; export {createRoot,DialogProvider,Parameters};", resolveDir: process.cwd(), sourcefile: 'rate-delete.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, DialogProvider, Parameters } = host.exports;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 6) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const reply = value => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });

const older = { id: 'rate-old', contractId: 'ct1', effectiveFrom: '2026-01-01', effectiveTo: '2026-05-31', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', lunchMinutes: 60, dinnerMinutes: 60 };
const newer = { ...older, id: 'rate-new', effectiveFrom: '2026-06-01', effectiveTo: null };
const clients = [{ id: 'c1', name: 'Padaria Central' }];
const contracts = [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }];

async function withParameters(run) {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ url, method });
    if (url === '/api/contracts/ct1/rates') return reply([newer, older]);
    if (url.startsWith('/api/clients')) return reply(clients);
    if (url.startsWith('/api/contracts')) return reply(contracts);
    if (url.startsWith('/api/holidays') || url.startsWith('/api/closings')) return reply([]);
    return reply({});
  };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    const shared = { clients, contracts, clientId: 'c1', contractId: 'ct1', refreshScope: async () => {}, setClientId() {}, setContractId() {} };
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Parameters, { shared }))); });
    await settle(8);
    await run(container, calls);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = original;
  }
}

test('the delete button removes the vigência of the row it belongs to', async () => {
  await withParameters(async (container, calls) => {
    const button = container.querySelector('[aria-label="Excluir vigência de 01/01/2026"]');
    assert.ok(button, 'the older row exposes its own delete button');
    await act(async () => { button.click(); await tick(); });
    await settle(2);
    assert.match(container.querySelector('#app-dialog-message')?.textContent ?? '', /01\/01\/2026/, 'the dialog names the clicked period');
    const confirm = container.querySelector('.dialog-actions .btn-primary');
    assert.ok(confirm, 'the dialog can be confirmed');
    await act(async () => { confirm.click(); await tick(); });
    await settle(3);
    const deletes = calls.filter(call => call.method === 'DELETE');
    assert.equal(deletes.length, 1);
    assert.match(deletes[0].url, /rate-old$/, 'the request carries the clicked row id, never the newest one');
  });
});

test('the delete button of the newest row sends the newest id', async () => {
  await withParameters(async (container, calls) => {
    const button = container.querySelector('[aria-label="Excluir vigência de 01/06/2026"]');
    assert.ok(button, 'the newest row exposes its own delete button');
    await act(async () => { button.click(); await tick(); });
    await settle(2);
    const confirm = container.querySelector('.dialog-actions .btn-primary');
    await act(async () => { confirm.click(); await tick(); });
    await settle(3);
    const deletes = calls.filter(call => call.method === 'DELETE');
    assert.equal(deletes.length, 1);
    assert.match(deletes[0].url, /rate-new$/);
  });
});
