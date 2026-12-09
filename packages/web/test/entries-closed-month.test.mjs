import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url), React = require('react'), { act } = React;
const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries};", resolveDir: process.cwd(), sourcefile: 'entries-test.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, Entries } = module.exports;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const shared = { contractId: 'contract', clientId: 'client', month: '2026-12', clients: [{ id: 'client', name: 'Cliente' }], contracts: [{ id: 'contract', clientId: 'client' }], visibleContracts: [] };

async function scenario(closings, action, check) {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method });
    const data = url.startsWith('/api/entries?') ? [{ id: 'visit', date: '2026-12-08', attendance: 'BILLED', start: '08:00', end: '17:00', equipmentIds: [] }] : url.startsWith('/api/closings') ? closings : url.includes('/summary') || url.includes('/calculation') ? {} : [];
    return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); await tick(); });
    const button = [...host.querySelectorAll('button')].find(button => button.getAttribute('aria-label')?.startsWith(action));
    assert.ok(button, `missing ${action} button`);
    await act(async () => { button.click(); await tick(); });
    check(host, calls);
  } finally { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; }
}

for (const action of ['Editar lançamento', 'Excluir lançamento']) {
  test(`${action} is refused before mutation when the month is closed`, async () => {
    await scenario([{ month: '2026-12', state: 'SENT' }], action, (host, calls) => {
      assert.match(host.textContent, /O mês não está em rascunho\. Reabra o fechamento/);
      assert.doesNotMatch(host.textContent, /Editar atendimento|Excluir o lançamento de/);
      assert.ok(!calls.some(call => ['PUT', 'DELETE'].includes(call.method)));
    });
  });
}

test('editing remains available when there is no closing', async () => {
  await scenario([], 'Editar lançamento', host => assert.match(host.textContent, /Editar atendimento/));
});

// OBS-06: with the month already sent, the side form stayed editable and only the API refused.
// It must be blocked where the operator sees it, with the same sentence the Editar button uses.
test('the side entry form is disabled when the selected month is not a draft', async () => {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method });
    const data = url.startsWith('/api/entries?') ? [] : url.startsWith('/api/closings') ? [{ month: '2026-12', state: 'SENT' }] : url.includes('/summary') || url.includes('/calculation') ? {} : [];
    return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); await tick(); });
    await act(async () => { await tick(); });
    const date = host.querySelector('#entry-date');
    assert.ok(date, 'the side form is still visible');
    assert.equal(date.closest('fieldset').disabled, true, 'the fields cannot be filled for a month that is not a draft');
    assert.match(host.textContent, /O mês não está em rascunho\. Reabra o fechamento/);
    const save = [...host.querySelectorAll('button')].find(button => button.textContent.trim() === 'Salvar lançamento');
    assert.equal(save.disabled, true, 'the save button is disabled instead of failing at the end');
    assert.ok(!calls.some(call => call.method === 'POST'), 'nothing was sent');
  } finally { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; }
});

test('the side entry form stays editable while the month is a draft', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const data = url.startsWith('/api/entries?') ? [] : url.startsWith('/api/closings') ? [{ month: '2026-12', state: 'DRAFT' }] : url.includes('/summary') || url.includes('/calculation') ? {} : [];
    return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); await tick(); });
    await act(async () => { await tick(); });
    assert.equal(host.querySelector('#entry-date').disabled, false);
    assert.doesNotMatch(host.textContent, /O mês não está em rascunho/);
  } finally { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; }
});

test('refreshing the visit preview context is not a request failure and then shows fresh counts', async () => {
  const original = globalThis.fetch;
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  const summary = excessVisits => ({ breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', includedUsed: 0, excessVisits, visits: [] } });
  let pending, hold = false;
  globalThis.fetch = async url => {
    if (url.endsWith('/summary')) return hold ? new Promise(resolve => { pending = resolve; }) : json(summary(3));
    if (url.endsWith('/preview')) return json({ normalMinutes: 60, extraMinutes: 0, specialMinutes: 0, totalMinutes: 60, amountCents: 10000, workedMinutes: 60 });
    return json([]);
  };
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  const render = async dataRevision => act(async () => {
    root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared: { ...shared, dataRevision } })));
    await tick();
  });
  try {
    await render(0);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)); });
    assert.match(host.textContent, /visitas cobradas: 3/);
    hold = true;
    await render(1);
    assert.equal(typeof pending, 'function');
    assert.match(host.textContent, /Atualizando contexto mensal/);
    assert.doesNotMatch(host.textContent, /indisponível|visitas cobradas: 3/);
    assert.match(host.textContent, /R\$\s*100,00/);
    await act(async () => { pending(json(summary(2))); await tick(); });
    assert.match(host.textContent, /visitas cobradas: 2/);
    await render(2);
    await act(async () => { pending(json({ error: 'context_failure' }, 503)); await tick(); });
    assert.match(host.textContent, /Contexto mensal indisponível/);
    assert.doesNotMatch(host.textContent, /visitas cobradas: 2/);
  } finally { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; }
});
