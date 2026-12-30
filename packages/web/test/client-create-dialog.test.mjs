import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, {
  window, document: window.document, HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: callback => setTimeout(callback, 0), IS_REACT_ACT_ENVIRONMENT: true
});
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const bundle = await build({
  stdin: {
    contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Parameters from './packages/web/src/modules/Parameters.jsx'; export {createRoot,DialogProvider,Parameters};",
    resolveDir: process.cwd(), sourcefile: 'client-create-dialog-entry.jsx', loader: 'jsx'
  },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, Parameters } = module.exports;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let index = 0; index < 6; index += 1) await act(async () => { await tick(); }); };
const type = (input, value) => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
};
const json = body => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

async function mount(run) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET', body: options.body });
    if (url === '/api/clients' && options.method === 'POST') return new Response(JSON.stringify({ id: 'new', ...JSON.parse(options.body) }), { status: 201, headers: { 'content-type': 'application/json' } });
    return json([]);
  };
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  const shared = { clients: [], contracts: [], clientId: '', contractId: '', refreshScope: async () => {}, selectScope() {}, refreshData() {} };
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Parameters, { shared }))); await tick(); });
    await settle();
    await run({ host, calls, shared });
  } finally {
    await act(async () => root.unmount()); host.remove(); globalThis.fetch = original;
  }
}

test('the Clients card keeps only a Criar cliente button and opens the creation fields in a modal', async () => {
  await mount(async ({ host }) => {
    const open = host.querySelector('[data-support-target="parameters-add-client"]');
    assert.ok(open, 'the Clients card offers the create action');
    assert.equal(open.textContent.trim(), 'Criar cliente');
    assert.equal(open.getAttribute('type'), 'button');
    assert.equal(host.querySelector('#client-name'), null, 'the creation fields are not inline in the Clients card');
    assert.equal(host.querySelector('#client-cnpj'), null);
    assert.equal(host.querySelector('.client-create-form'), null);
    assert.ok(open.closest('.panel.client-panel'), 'the create button lives in the Clients card');

    await act(async () => { open.click(); await tick(); });
    const dialog = host.querySelector('[role="dialog"]');
    assert.ok(dialog, 'clicking Criar cliente opens the modal');
    assert.equal(dialog.getAttribute('aria-modal'), 'true');
    const labelled = dialog.getAttribute('aria-labelledby');
    assert.equal(dialog.querySelector(`#${labelled}`)?.textContent, 'Novo cliente');
    assert.ok(!dialog.closest('.client-panel'), 'the modal is not squeezed into the Clients master column');
    const form = dialog.querySelector('form.client-create-form');
    assert.ok(form, 'the same creation form lives in the modal');
    for (const id of ['client-name', 'client-cnpj', 'client-endereco', 'client-whatsapp']) assert.ok(form.querySelector(`#${id}`), id);
    const submit = form.querySelector('button[type="submit"]');
    assert.equal(submit.getAttribute('data-support-target'), 'parameters-save-new-client');
    assert.equal(submit.textContent.trim(), 'Salvar cliente');

    await act(async () => { type(form.querySelector('#client-name'), 'Cliente Rascunho'); form.querySelector('.dialog-actions .btn').click(); await tick(); });
    assert.equal(host.querySelector('[role="dialog"]'), null, 'Cancelar closes the modal');
    assert.equal(host.querySelector('#client-name'), null);
    await act(async () => { host.querySelector('[data-support-target="parameters-add-client"]').click(); await tick(); });
    assert.equal(host.querySelector('#client-name').value, '', 'reopening starts a fresh form');
    await act(async () => { document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick(); });
    assert.equal(host.querySelector('[role="dialog"]'), null, 'Escape closes the modal');
  });
});

test('the client modal keeps validation errors, submits once and closes after creating', async () => {
  await mount(async ({ host, calls }) => {
    await act(async () => { host.querySelector('[data-support-target="parameters-add-client"]').click(); await tick(); });
    let dialog = host.querySelector('[role="dialog"]');
    let form = dialog.querySelector('form.client-create-form');
    await act(async () => { type(form.querySelector('#client-name'), 'Cliente Novo'); type(form.querySelector('#client-cnpj'), '11.222.333/0001-00'); form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
    assert.ok(host.querySelector('[role="dialog"]'), 'invalid CNPJ keeps the modal open');
    assert.match(form.querySelector('[role="alert"]').textContent, /CNPJ válido/i);
    assert.equal(calls.filter(call => call.method === 'POST').length, 0);

    await act(async () => { type(form.querySelector('#client-cnpj'), '11.222.333/0001-81'); form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
    await settle();
    const posts = calls.filter(call => call.method === 'POST' && call.url === '/api/clients');
    assert.equal(posts.length, 1);
    assert.deepEqual(JSON.parse(posts[0].body), { name: 'Cliente Novo', cnpj: '11.222.333/0001-81' });
    assert.equal(host.querySelector('[role="dialog"]'), null, 'a successful create closes the modal');
  });
});
