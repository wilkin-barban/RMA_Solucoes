import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

// «Detalhe» enriquecido da Evolução do cliente (Visão geral, 01/01/2027): tapping a
// month now opens, per contract, the composition of its fechamento — fee, visits
// by kind, parts — the fatura and payment lines, and the month's visits one tap
// further. The composition comes from the same summary Fechamento prints, served
// here by a URL-aware fetch stub; the fixture is the demanding one: two contracts
// in one month, a courtesy visit, included visits, parts, and a fatura smaller
// than the closing total (the Padaria December shape: total R$ 2.250,00 against
// a fatura — and payment — of R$ 2.200,00).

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
    sourcefile: 'client-evolution-detail-rich-entry.jsx',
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
const settle = async (times = 10) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const reply = value => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
const text = element => element.textContent.replace(/ /g, ' ');
const click = async element => {
  assert.ok(element, 'element must exist before clicking');
  await act(async () => { element.click(); await tick(); });
};

const contracts = [
  { id: 'ctA', clientId: 'c1', contractType: 'VARIABLE', billingMode: 'HOURLY_FROM_FIRST_VISIT', createdAt: '2026-04-01T00:00:00.000Z' },
  { id: 'ctB', clientId: 'c1', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2, retainerFeeCents: 80000, createdAt: '2026-09-01T00:00:00.000Z' }
];
const rows = [
  { month: '2026-12', contractId: 'ctA', calculatedTotalCents: 225000, paymentStatus: 'paid', state: 'PAID', parts: [],
    invoiceNumber: 'NF 2026-12-001', invoiceTotalCents: 220000, invoiceIssuedAt: '2026-12-15', dueDate: '2027-01-15',
    paidAt: '2026-12-20T12:00:00.000Z', paidAmountCents: 220000, pixReference: 'PIX-A' },
  { month: '2026-12', contractId: 'ctB', calculatedTotalCents: 130000, paymentStatus: 'pending', state: 'BILLED', parts: [],
    invoiceNumber: 'NF 2026-12-002', invoiceTotalCents: 130000, invoiceIssuedAt: '2026-12-16', dueDate: '2027-01-16',
    paidAt: null, paidAmountCents: null, pixReference: null }
];

const schedule = { effectiveFrom: '2026-04-01', normalRateCents: 10000, extraRateCents: 15000, specialRateCents: 20000 };
const visit = (over = {}) => ({
  id: 'v1', date: '2026-12-05', start: '22:00', end: '06:00', attendance: 'BILLED', included: false,
  workedMinutes: 480, normalMinutes: 120, extraMinutes: 300, specialMinutes: 0, amountCents: 0, schedule, ...over
});
const summaries = {
  ctA: {
    contractId: 'ctA', month: '2026-12', state: 'PAID', hasClosing: true,
    entries: [], partsTotalCents: 55000,
    parts: [
      { id: 'p1', entryId: 'v1', name: 'Compressor X', costCents: 30000 },
      { id: 'p2', entryId: 'v1', name: 'Termostato Y', costCents: 25000 }
    ],
    totals: { normalMinutes: 240, extraMinutes: 420, specialMinutes: 0, totalMinutes: 660, amountCents: 225000 },
    breakdown: {
      modality: 'HOURLY_FROM_FIRST_VISIT', retainerFeeCents: 0, includedVisits: 0, includedUsed: 0,
      workedMinutes: 1200, excessVisits: 2, bands: {},
      visits: [
        visit({ id: 'v1', amountCents: 90000 }),
        visit({ id: 'v2', date: '2026-12-12', end: '02:00', workedMinutes: 240, normalMinutes: 120, extraMinutes: 120, amountCents: 80000 }),
        visit({ id: 'v3', date: '2026-12-19', attendance: 'UNBILLED_SERVICE', normalMinutes: 0, extraMinutes: 0, schedule: null })
      ]
    }
  },
  ctB: {
    contractId: 'ctB', month: '2026-12', state: 'BILLED', hasClosing: true,
    entries: [], partsTotalCents: 10000,
    parts: [{ id: 'p3', entryId: 'w3', name: 'Placa Z', costCents: 10000 }],
    totals: { normalMinutes: 720, extraMinutes: 240, specialMinutes: 0, totalMinutes: 960, amountCents: 130000 },
    breakdown: {
      modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 80000, includedVisits: 2, includedUsed: 2,
      workedMinutes: 1200, excessVisits: 1, bands: {},
      visits: [
        visit({ id: 'w1', date: '2026-12-03', start: '08:00', end: '12:00', workedMinutes: 240, normalMinutes: 240, extraMinutes: 0, included: true }),
        visit({ id: 'w2', date: '2026-12-10', start: '08:00', end: '12:00', workedMinutes: 240, normalMinutes: 240, extraMinutes: 0, included: true }),
        visit({ id: 'w3', date: '2026-12-17', start: '08:00', end: '16:00', workedMinutes: 480, normalMinutes: 240, extraMinutes: 240, amountCents: 40000 }),
        visit({ id: 'w4', date: '2026-12-22', start: '08:00', end: '12:00', workedMinutes: 240, normalMinutes: 0, extraMinutes: 0, attendance: 'UNBILLED_SERVICE', schedule: null })
      ]
    }
  }
};

const stubFetch = async url => {
  const path = String(url);
  if (path.includes('/history')) return reply(rows);
  const summary = /\/contracts\/([^/]+)\/months\/([^/]+)\/summary/.exec(path);
  if (summary) return reply(summaries[summary[1]]);
  throw new Error(`unexpected fetch: ${path}`);
};

async function render() {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(ClientEvolution, { clientId: 'c1', clientName: 'Padaria Aurora', dataRevision: 0, contracts }));
  });
  await settle();
  return { container, unmount: async () => { await act(async () => root.unmount()); container.remove(); } };
}
const monthButton = (container, label) => [...container.querySelectorAll('[data-support-target="overview-evolution-month"]')]
  .find(button => text(button).includes(label));
const visitsButtons = container => [...container.querySelectorAll('[data-support-target="overview-evolution-visits"]')];

test('the detail of a month shows each contract composition, its fatura and its payment', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = stubFetch;
  const mounted = await render();
  try {
    await click(monthButton(mounted.container, '12/2026'));
    await settle();
    const all = text(mounted.container);
    assert.match(all, /Detalhe de 12\/2026/);
    assert.match(all, /Total do mês\s*R\$ 3\.550,00/, 'the month total is the sum of both contracts');
    // Contract A, hourly: charged + courtesy visits, parts, and the Padaria shape —
    // a fatura (and its payment) smaller than the closing total, both figures on screen.
    assert.match(all, /Visitas \(2 cobradas · 1 cortesia\)\s*R\$ 1\.700,00/, 'charged and courtesy visits, counted and valued');
    assert.match(all, /Peças \(2\)\s*R\$ 550,00/);
    assert.match(all, /Total do fechamento\s*R\$ 2\.250,00/);
    assert.match(all, /Fatura NF 2026-12-001\s*R\$ 2\.200,00/, 'the fatura line prints its own value, not the closing total');
    assert.match(all, /Pagamento em 20\/12\/2026\s*R\$ 2\.200,00/, 'the payment line prints when and how much was paid');
    // Contract B, retainer: the abono line with its quota, included visits at zero, awaiting payment.
    assert.match(all, /Abono mensal · cota de 2 visita\(s\), 2 utilizada\(s\)\s*R\$ 800,00/, 'the fee line mirrors Fechamento');
    assert.match(all, /Visitas \(1 cobrada · 2 incluídas · 1 cortesia\)\s*R\$ 400,00/, 'only the excess visit carries money');
    assert.match(all, /Peças \(1\)\s*R\$ 100,00/);
    assert.match(all, /Total do fechamento\s*R\$ 1\.300,00/);
    assert.match(all, /Fatura NF 2026-12-002 · aguardando pagamento\s*R\$ 1\.300,00/, 'an unpaid fatura says it awaits payment');
    assert.doesNotMatch(all, /Valor da visita/, 'the visits list stays folded until asked');
  } finally { globalThis.fetch = original; await mounted.unmount(); }
});

test('the visits toggle unfolds the month visits of that contract, as Lançamentos presents them', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = stubFetch;
  const mounted = await render();
  try {
    await click(monthButton(mounted.container, '12/2026'));
    await settle();
    const toggles = visitsButtons(mounted.container);
    assert.equal(toggles.length, 2, 'one visits toggle per contract in the detail');
    assert.equal(toggles[0].getAttribute('aria-expanded'), 'false');
    await click(toggles[0]);
    await settle(2);
    let all = text(mounted.container);
    assert.equal(toggles[0].getAttribute('aria-expanded'), 'true');
    assert.match(all, /05\/12\/2026 · 22:00–06:00/, 'the visit reads its date and window');
    assert.match(all, /Valor da visita:\s*R\$ 900,00/, 'and its own value');
    assert.match(all, /Peça: Compressor X\s*R\$ 300,00/, 'its parts ride under the visit, crossed by entry');
    assert.match(all, /Peça: Termostato Y\s*R\$ 250,00/);
    assert.doesNotMatch(all, /03\/12\/2026/, 'the other contract visits stay folded');
    await click(toggles[0]);
    await settle(2);
    all = text(mounted.container);
    assert.equal(toggles[0].getAttribute('aria-expanded'), 'false');
    assert.doesNotMatch(all, /Valor da visita/, 'toggling again folds the list back');
  } finally { globalThis.fetch = original; await mounted.unmount(); }
});
