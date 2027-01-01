import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

// «Evolução do cliente» (Visão geral, Modelo B, 01/01/2027): the month total printed in
// full over each bar, the period total strip, the counting rule in small print, and the
// per-contract detail a tap on a month opens under the chart. Rendered standalone, the
// same shell as client-history-error.test.mjs, with a multi-contract client fixture.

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
    contents: "import { createRoot } from 'react-dom/client'; import ClientEvolution from './packages/web/src/modules/ClientEvolution.jsx'; export { createRoot, ClientEvolution };",
    resolveDir: process.cwd(),
    sourcefile: 'client-evolution-detail-entry.jsx',
    loader: 'jsx'
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, ClientEvolution } = host.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 8) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const reply = value => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
const text = element => element.textContent.replace(/\u00A0/g, ' ');
const click = async element => {
  assert.ok(element, 'element must exist before clicking');
  await act(async () => { element.click(); await tick(); });
};

// One client, two contracts, three months: September and October mix both contracts,
// so the detail of a month has more than one line and its parts must rebuild its total.
const contracts = [
  { id: 'ct1', clientId: 'c1', contractType: 'FIXED_MONTHLY', modality: 'FIXED_MONTHLY', monthlyFeeCents: 150000, createdAt: '2026-08-10T00:00:00.000Z' },
  { id: 'ct2', clientId: 'c1', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2, retainerFeeCents: 80000, createdAt: '2026-09-05T00:00:00.000Z' }
];
const row = (month, contractId, total, state, paymentStatus) => ({
  month, contractId, calculatedTotalCents: total, paymentStatus, state, parts: []
});
const rows = [
  row('2026-08', 'ct1', 150000, 'PAID', 'paid'),
  row('2026-09', 'ct1', 150000, 'PAID', 'paid'),
  row('2026-09', 'ct2', 80000, 'SENT', 'pending'),
  row('2026-10', 'ct1', 150000, 'BILLED', 'pending'),
  row('2026-10', 'ct2', 80000, 'PAID', 'paid')
];

async function render() {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(ClientEvolution, { clientId: 'c1', clientName: 'Mercado Santa Clara', dataRevision: 0, contracts }));
  });
  await settle();
  return { container, unmount: async () => { await act(async () => root.unmount()); container.remove(); } };
}
const monthButton = (container, label) => [...container.querySelectorAll('[data-support-target="overview-evolution-month"]')]
  .find(button => text(button).includes(label));

test('each month prints its full total, the period strip sums every month and the rule is written on screen', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => reply(rows);
  const mounted = await render();
  try {
    const buttons = mounted.container.querySelectorAll('[data-support-target="overview-evolution-month"]');
    assert.equal(buttons.length, 3, 'one tappable month per bar');
    assert.match(text(monthButton(mounted.container, '08/2026')), /R\$ 1\.500,00/, 'the full month total, cents included, over the bar');
    assert.match(text(monthButton(mounted.container, '09/2026')), /R\$ 2\.300,00/, 'September sums both contracts');
    assert.match(text(monthButton(mounted.container, '10/2026')), /R\$ 2\.300,00/);
    assert.match(text(mounted.container), /Total do período\s*R\$ 6\.100,00/, 'the period strip sums the three months');
    assert.match(text(mounted.container), /Soma dos fechamentos enviados, faturados e pagos de todos os contratos do cliente\. Rascunhos não entram na conta\./, 'the counting rule is printed beside the chart');
    assert.doesNotMatch(text(mounted.container), /Detalhe de/, 'no month detail before any tap');
  } finally { globalThis.fetch = original; await mounted.unmount(); }
});

test('tapping a month opens its per-contract detail, another month swaps it and the same month closes it', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => reply(rows);
  const mounted = await render();
  try {
    await click(monthButton(mounted.container, '09/2026'));
    await settle(2);
    let all = text(mounted.container);
    assert.match(all, /Detalhe de 09\/2026/, 'the detail names its month');
    assert.match(all, /Total do mês\s*R\$ 2\.300,00/, 'the detail header repeats the total printed over the bar');
    assert.match(all, /Mensal fixo/, 'the fixed contract is named');
    assert.match(all, /R\$ 1\.500,00 · Pago/, 'its total and its state');
    assert.match(all, /Abono 2 visitas/, 'the retainer contract is named');
    assert.match(all, /R\$ 800,00 · Enviado/, 'its total and its state');
    await click(monthButton(mounted.container, '10/2026'));
    await settle(2);
    all = text(mounted.container);
    assert.match(all, /Detalhe de 10\/2026/, 'the detail follows the tapped month');
    assert.match(all, /R\$ 1\.500,00 · Faturado/, 'October reads the billed closing as Faturado');
    assert.match(all, /R\$ 800,00 · Pago/);
    await click(monthButton(mounted.container, '10/2026'));
    await settle(2);
    assert.doesNotMatch(text(mounted.container), /Detalhe de/, 'tapping the open month closes the detail');
  } finally { globalThis.fetch = original; await mounted.unmount(); }
});
