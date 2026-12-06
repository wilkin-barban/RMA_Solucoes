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
