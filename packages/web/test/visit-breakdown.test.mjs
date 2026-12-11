import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

// R8-I5: the mascot answers why one visit costs what it costs, with the components the panel already
// reads. The block is rendered from the API's local projection — never from the model's text.
const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const React = require('react');
const bundle = await build({
  stdin: { contents: "import {createRoot} from 'react-dom/client'; import {VisitBreakdown} from './packages/web/src/modules/Support.jsx'; export {createRoot, VisitBreakdown};", resolveDir: process.cwd(), sourcefile: 'visit-breakdown.jsx', loader: 'jsx' },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, VisitBreakdown } = host.exports;

const breakdown = {
  minutes: { normal: 240, extra: 0, special: 0, total: 240 }, workedMinutes: 240, amountCents: 80000,
  included: false, holiday: false, effectiveFrom: '2026-12-01',
  rates: { normal: 20000, extra: 28600, special: 33000 },
  bands: { normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00' },
  parts: [{ name: 'Correia', costCents: 8550 }], partsCents: 8550
};

const render = async value => {
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  await React.act(async () => { root.render(React.createElement(VisitBreakdown, { breakdown: value })); await new Promise(resolve => setTimeout(resolve, 10)); });
  return { container, root };
};

test('the breakdown states the bands, the value and the parts of one visit', async () => {
  const { container, root } = await render(breakdown);
  try {
    assert.match(container.textContent, /Normal: 240 min — R\$\s200,00\/h/);
    assert.match(container.textContent, /Valor da visita: R\$\s800,00/);
    assert.match(container.textContent, /Vigência aplicada desde 01\/12\/2026/);
    assert.match(container.textContent, /incluída no abono: não/);
    assert.match(container.textContent, /Correia R\$\s85,50/);
    assert.doesNotMatch(container.innerHTML, /<script|onerror=|javascript:/i, 'no markup escapes the renderer');
  } finally { await React.act(async () => root.unmount()); container.remove(); }
});

test('a visit included in the abono and on a holiday says so, and no rate is invented', async () => {
  const { container, root } = await render({ ...breakdown, included: true, holiday: true, amountCents: 0, rates: { normal: null, extra: null, special: null }, parts: [], partsCents: 0 });
  try {
    assert.match(container.textContent, /sem tarifa na vigência/);
    assert.match(container.textContent, /incluída no abono: sim/);
    assert.match(container.textContent, /feriado: sim/);
    assert.match(container.textContent, /Valor da visita: R\$\s0,00/);
    assert.doesNotMatch(container.textContent, /Peças:/, 'a visit without parts says nothing about parts');
  } finally { await React.act(async () => root.unmount()); container.remove(); }
});
