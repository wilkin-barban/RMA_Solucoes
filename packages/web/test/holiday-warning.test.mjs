import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url), React = require('react'), { act } = React;
const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries};", resolveDir: process.cwd(), sourcefile: 'holiday-entry.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, Entries } = module.exports;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const type = (input, value) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new window.Event('input', { bubbles: true })); input.dispatchEvent(new window.Event('change', { bubbles: true })); };

test('visit date announces active calendar holidays, but not inactive or other dates', async () => {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async url => { calls.push(url); return new Response(JSON.stringify(url === '/api/holidays' ? [{ date: '2026-12-08', name: 'Conceição', enabled: true }, { date: '2026-12-09', name: 'Inativo', enabled: false }] : url.includes('/summary') ? {} : []), { status: 200, headers: { 'content-type': 'application/json' } }); };
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  const shared = { contractId: 'contract', clientId: 'client', month: '2026-12', clients: [{ id: 'client', name: 'Cliente' }], contracts: [{ id: 'contract', clientId: 'client' }], visibleContracts: [] };
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); await tick(); });
    const date = host.querySelector('input[type=date]');
    await act(async () => { type(date, '2026-12-08'); await tick(); });
    assert.ok(calls.includes('/api/holidays'));
    assert.match(host.querySelector('[role=status][aria-live=polite]').textContent, /feriado.*Conceição/i);
    assert.equal(host.querySelector('input[type=checkbox]:checked'), null);
    await act(async () => { type(date, '2026-12-09'); await tick(); });
    assert.doesNotMatch(host.textContent, /este dia é feriado/i);
    await act(async () => { type(date, '2026-12-10'); await tick(); });
    assert.doesNotMatch(host.textContent, /este dia é feriado/i);
  } finally { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; }
});
