import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { parameterError } from '../src/api.js';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, {
  window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  Event: window.Event,
  Node: window.Node,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: callback => setTimeout(callback, 0),
  IS_REACT_ACT_ENVIRONMENT: true
});

const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;

const bundle = await build({
  stdin: {
    contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Parameters from './packages/web/src/modules/Parameters.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Parameters,Entries};",
    resolveDir: process.cwd(),
    sourcefile: 'parameter-errors-entry.jsx',
    loader: 'jsx'
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, Parameters, Entries } = module.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let index = 0; index < 5; index += 1) await act(async () => { await tick(); }); };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const type = (input, value) => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
};
const click = async element => { assert.ok(element); await act(async () => { element.click(); await tick(); }); };
const submit = async form => { assert.ok(form); await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); }); };

const settings = [{ id: 'contract', clientId: 'client', contractType: 'RETAINER_WITH_INCLUDED_VISITS', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2, normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00' }];
const entriesShared = { clients: [{ id: 'client', name: 'Cliente' }], contracts: settings, visibleContracts: settings, clientId: 'client', contractId: 'contract', month: '2026-12' };

async function mount(element) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(DialogProvider, null, element)); await tick(); });
  return { host, root, close: async () => { await act(async () => root.unmount()); host.remove(); } };
}

test('creating a client refuses an invalid CNPJ with the field and the correction named', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ url, method, body: options.body });
    if (url === '/api/clients' && method === 'POST') {
      // The server keeps its authority: only the CNPJ this sandbox accepts can be stored.
      const body = JSON.parse(options.body);
      if (body.cnpj !== '11.222.333/0001-81') return json({ error: 'invalid_request' }, 400);
      return json({ id: 'new', ...body }, 201);
    }
    return json([]);
  };
  const mounted = await mount(React.createElement(Parameters, { shared: { clients: [], contracts: [], clientId: '', contractId: '', refreshScope: async () => {} } }));
  try {
    await act(async () => { mounted.host.querySelector('[data-support-target="parameters-add-client"]').click(); await tick(); });
    const form = () => mounted.host.querySelector('#client-cnpj').closest('form');
    const alert = () => mounted.host.querySelector('[role=dialog] [role=alert]');

    await act(async () => { type(mounted.host.querySelector('#client-name'), 'Cliente Novo'); type(mounted.host.querySelector('#client-cnpj'), '11.222.333/0001-00'); });
    await submit(form());
    await settle();
    assert.ok(alert(), 'the create form reports the rejection');
    assert.match(alert().textContent, /CNPJ válido/i, alert()?.textContent);
    assert.match(alert().textContent, /dígitos verificadores/i, alert()?.textContent);
    assert.match(alert().textContent, /12 posições com dígitos ou letras/, alert()?.textContent);
    assert.doesNotMatch(alert().textContent, /Dados inválidos/i);
    assert.equal(calls.filter(call => call.url === '/api/clients' && call.method === 'POST').length, 0, 'an invalid CNPJ is never sent');

    await act(async () => { type(mounted.host.querySelector('#client-cnpj'), '   '); });
    await submit(form());
    await settle();
    assert.match(alert().textContent, /Informe o CNPJ do cliente/i, alert()?.textContent);
    assert.equal(calls.filter(call => call.url === '/api/clients' && call.method === 'POST').length, 0, 'a missing CNPJ is never sent');

    await act(async () => { type(mounted.host.querySelector('#client-cnpj'), '11.222.333/0001-81'); });
    await submit(form());
    await settle();
    const writes = calls.filter(call => call.url === '/api/clients' && call.method === 'POST');
    assert.equal(writes.length, 1, 'a valid CNPJ still creates the client');
    assert.deepEqual(JSON.parse(writes[0].body), { name: 'Cliente Novo', cnpj: '11.222.333/0001-81' });
  } finally {
    await mounted.close();
    globalThis.fetch = original;
  }
});

test('the holiday rejection names the field and the two ways out', () => {
  const message = parameterError({ payload: { error: 'invalid_holiday' } });
  assert.match(message, /feriado/i, message);
  assert.match(message, /desmarque/i, message);
  assert.match(message, /Parâmetros/i, message);
  assert.doesNotMatch(message, /Não foi possível concluir a operação|Dados inválidos/i, message);
});

test('a visit marked as holiday on a normal day is rejected with that reason, not a generic one', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url.startsWith('/api/entries?') && method === 'GET') return json([]);
    if (url.startsWith('/api/equipments') || url.startsWith('/api/closings')) return json([]);
    if (url === '/api/holidays') return json([]);
    if (url === '/api/entries/preview' && method === 'POST') return json({ error: 'invalid_holiday' }, 400);
    if (url === '/api/entries' && method === 'POST') return json({ error: 'invalid_holiday' }, 400);
    return json({});
  };
  const mounted = await mount(React.createElement(Entries, { shared: entriesShared }));
  try {
    await settle();
    const holidays = [...mounted.host.querySelectorAll('label')].find(label => label.textContent.trim() === 'Feriado')?.querySelector('input');
    assert.ok(holidays, 'the holiday checkbox is available');
    await act(async () => { holidays.click(); await tick(); });
    // The live preview answers the same rejection, so the reason arrives before saving.
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)); });
    await settle();
    const preview = [...mounted.host.querySelectorAll('p[role=status]')].map(node => node.textContent).find(text => /feriado/i.test(text));
    assert.ok(preview, 'the preview explains the holiday rejection');
    assert.match(preview, /desmarque/i, preview);
    await submit(mounted.host.querySelector('form'));
    await settle();
    const alerts = [...mounted.host.querySelectorAll('[role="alert"]')].filter(node => /feriado/i.test(node.textContent));
    assert.equal(alerts.length, 1, 'the rejected save is one inline actionable error, not a dialog or a stack');
    const dialog = alerts[0];
    assert.match(dialog.textContent, /feriado/i, dialog.textContent);
    assert.match(dialog.textContent, /desmarque/i, dialog.textContent);
    assert.doesNotMatch(dialog.textContent, /Não foi possível concluir a operação/i);
  } finally {
    await mounted.close();
    globalThis.fetch = original;
  }
});

test('every closed-month guard states the same rule and the same way out', () => {
  const opening = 'O mês não está em rascunho. Reabra o fechamento para';
  const parts = parameterError({ payload: { error: 'closing_closed' } });
  const altered = parameterError({ payload: { error: 'closed_month_immutable' } });
  assert.ok(parts.startsWith(opening), parts);
  assert.ok(altered.startsWith(opening), altered);
  assert.match(altered, /fechado/i, altered);
  assert.match(altered, /Nenhuma alteração foi realizada/i, altered);
  assert.match(parts, /peças ou fotos/i, parts);
  assert.notEqual(parts, altered, 'each surface still names the action it blocks');
});

test('entries and the parts panel describe the closed month with the same words', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    if (url.startsWith('/api/entries?')) return json([{ id: 'visit', date: '2026-12-08', attendance: 'BILLED', start: '08:00', end: '17:00', equipmentIds: [] }]);
    if (url.startsWith('/api/equipments')) return json([]);
    if (url.startsWith('/api/closings')) return json([{ month: '2026-12', state: 'SENT' }]);
    if (url.startsWith('/api/parts')) return json([]);
    if (url.endsWith('/calculation') || url.includes('/summary')) return json({});
    return json([]);
  };
  const mounted = await mount(React.createElement(Entries, { shared: entriesShared }));
  try {
    await settle();
    const opening = 'O mês não está em rascunho. Reabra o fechamento para';
    await click([...mounted.host.querySelectorAll('button')].find(button => button.textContent === 'Peças'));
    await settle();
    // The side form now carries the entries sentence too, so the parts notice is selected by its own wording.
    const partsMessage = [...mounted.host.querySelectorAll('[role=status]')].map(node => node.textContent).find(text => text.startsWith(opening) && /peças ou fotos/i.test(text));
    assert.ok(partsMessage, mounted.host.textContent);
    assert.match(partsMessage, /peças ou fotos/i);

    await click(mounted.host.querySelector('[aria-label^="Editar lançamento"]'));
    await settle();
    const dialog = document.querySelector('#app-dialog-message');
    assert.ok(dialog, 'the refusal before opening the form is reported');
    assert.ok(dialog.textContent.startsWith(opening), dialog.textContent);
    assert.match(dialog.textContent, /lançamentos/i);
  } finally {
    await mounted.close();
    globalThis.fetch = original;
  }
});

test('entry with parts explains the blocker and the way out, never the generic message', () => {
  const message = parameterError({ payload: { error: 'entry_has_parts', parts: 1 } });
  assert.match(message, /peças vinculadas/);
  assert.match(message, /Abra Peças neste lançamento, exclua as peças/);
  assert.doesNotMatch(message, /Não foi possível concluir a operação/);
});

test('entries and parts explain cross-client moves and unlinked equipment', () => {
  const moved = parameterError({ payload: { error: 'contract_client_mismatch' } });
  assert.match(moved, /outro cliente/i);
  assert.doesNotMatch(moved, /Não foi possível concluir a operação/);
  const linked = parameterError({ payload: { error: 'equipment_not_linked' } });
  assert.match(linked, /vinculado a este lançamento/i);
  assert.doesNotMatch(linked, /Não foi possível concluir a operação/);
});
