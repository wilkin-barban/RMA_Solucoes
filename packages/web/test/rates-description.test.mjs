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
const bundle = await build({ entryPoints: ['packages/web/src/modules/parameters/RatesPanel.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const RatesPanel = module.exports.default;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

async function mount(props, run) {
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  await act(async () => { root.render(React.createElement(RatesPanel, props)); await tick(); });
  try { await run(host); } finally { await act(async () => root.unmount()); host.remove(); }
}
const { createRoot } = require('react-dom/client');

test('Tarifas por vigência hides its explanation behind a Descrição toggle', async () => {
  await mount({
    rates: [], activeContract: { billingMode: 'RETAINER_WITH_INCLUDED_VISITS' },
    editing: null, saving: false, newRate: {}, canCreate: false,
    onStartEdit() {}, onChangeEditing() {}, onSave() {}, onCancelEdit() {}, onDelete() {}, onChangeNew() {}, onCreate() {}
  }, async host => {
    const details = host.querySelector('details.card-description');
    assert.ok(details, 'the explanation is a disclosure');
    assert.equal(details.open, false, 'the explanation starts hidden to save space');
    const summary = details.querySelector('summary');
    assert.equal(summary.textContent.trim(), 'Descrição');
    assert.equal(summary.getAttribute('data-support-target'), 'parameters-rates-description');
    assert.match(details.textContent, /Estas tarifas valem só para este contrato\. Outros clientes e contratos têm as suas próprias vigências\. Cada vigência vale da data «Vigente desde» até você cadastrar a seguinte, e nunca altera meses já fechados\./);
    assert.match(details.textContent, /No abono, estas tarifas calculam somente as visitas excedentes; as visitas incluídas fazem parte do valor mensal\./);
    await act(async () => { summary.click(); await tick(); });
    assert.equal(details.open, true, 'clicking Descrição reveals the explanation');
  });
});

test('hourly contracts keep the retainer paragraph out of the rates description', async () => {
  await mount({
    rates: [], activeContract: { billingMode: 'HOURLY_FROM_FIRST_VISIT' },
    editing: null, saving: false, newRate: {}, canCreate: true,
    onStartEdit() {}, onChangeEditing() {}, onSave() {}, onCancelEdit() {}, onDelete() {}, onChangeNew() {}, onCreate() {}
  }, async host => {
    const details = host.querySelector('details.card-description');
    assert.ok(details);
    assert.doesNotMatch(details.textContent, /No abono/);
  });
});
