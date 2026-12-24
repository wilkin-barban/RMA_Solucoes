import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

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
    contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries, {monthComposition, entryPartsCents} from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries,monthComposition,entryPartsCents};",
    resolveDir: process.cwd(),
    sourcefile: 'entries-parts-breakdown-entry.jsx',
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
const { createRoot, DialogProvider, Entries, monthComposition, entryPartsCents } = module.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let index = 0; index < 8; index += 1) await act(async () => { await tick(); }); };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
// Intl formats BRL with a non-breaking space; normalize it so the assertions read the amount.
const readable = text => text.replace(/ /g, ' ');

const visits = [
  { id: 'v1', date: '2026-12-02', start: '08:00', end: '12:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, equipmentIds: ['machine'] },
  { id: 'v2', date: '2026-12-03', start: '19:00', end: '21:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, equipmentIds: ['machine'] },
  { id: 'v3', date: '2026-12-06', start: '09:00', end: '11:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, equipmentIds: ['machine'] }
];
const amounts = { v1: 88000, v2: 61000, v3: 70000 };

const shared = {
  clients: [{ id: 'client', name: 'Cliente Tutorial 2 - Por Hora' }],
  contracts: [{ id: 'contract', clientId: 'client', contractType: 'HOURLY_FROM_FIRST_VISIT', billingMode: 'VARIABLE' }],
  visibleContracts: [{ id: 'contract' }],
  clientId: 'client',
  contractId: 'contract',
  month: '2026-12'
};

async function mount(summary) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    if (url.startsWith('/api/entries?')) return json(visits);
    if (url.startsWith('/api/entries/') && url.endsWith('/calculation')) {
      const id = url.split('/')[3];
      return json({ amountCents: amounts[id] ?? 0, normalMinutes: 0, extraMinutes: 0, specialMinutes: 0, totalMinutes: 0 });
    }
    if (url === '/api/entries/preview') return json({ amountCents: 0, normalMinutes: 0, extraMinutes: 0, specialMinutes: 0, totalMinutes: 0, schedule: null, included: false, workedMinutes: 0 });
    if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno Turbo Tutorial' }]);
    if (url.startsWith('/api/contracts/contract/months/2026-12/summary')) return json(summary);
    if (url.startsWith('/api/closings')) return json([]);
    if (url === '/api/holidays') return json([]);
    return json({}, 404);
  };
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); await tick(); });
  await settle();
  return { host, close: async () => { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; } };
}

const rowFor = (host, dateBr) => [...host.querySelectorAll('tr')].find(row => row.textContent.includes(dateBr));

test('the strip under the table explains the total and the row names its part (the V2 case)', async () => {
  const summary = {
    contractId: 'contract', month: '2026-12', state: null, hasClosing: false,
    totals: { amountCents: 228990 },
    partsTotalCents: 9990,
    parts: [{ id: 'p1', entryId: 'v3', name: 'Sensor de temperatura', costCents: 9990 }],
    breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', fixedFeeCents: null, retainerFeeCents: null }
  };
  const mounted = await mount(summary);
  try {
    const strip = mounted.host.querySelector('.entries-total-strip');
    assert.ok(strip, 'the composition strip is painted under the table');
    const stripText = readable(strip.textContent);
    assert.ok(stripText.includes('Visitas R$ 2.190,00'), stripText);
    assert.ok(stripText.includes('Peças R$ 99,90'), stripText);
    assert.ok(stripText.includes('Total do mês R$ 2.289,90'), stripText);
    // The acceptance rule, to the cent: fee + visits + parts = total.
    const composition = monthComposition(summary);
    assert.equal(composition.segments.reduce((sum, segment) => sum + segment.cents, 0), composition.totalCents);

    const withPart = rowFor(mounted.host, '06/12/2026');
    assert.ok(readable(withPart.querySelector('td.num').textContent).includes('+ peças R$ 99,90'), 'the 06/12 row names its part');
    const withoutPart = rowFor(mounted.host, '02/12/2026');
    assert.ok(!withoutPart.querySelector('td.num').textContent.includes('+ peças'), 'a row without parts has no annotation');
  } finally {
    await mounted.close();
  }
});

test('a month without parts and without a fee paints neither the strip nor any annotation', async () => {
  const summary = {
    contractId: 'contract', month: '2026-12', state: null, hasClosing: false,
    totals: { amountCents: 219000 },
    partsTotalCents: 0,
    parts: [],
    breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', fixedFeeCents: null, retainerFeeCents: null }
  };
  const mounted = await mount(summary);
  try {
    assert.equal(mounted.host.querySelector('.entries-total-strip'), null);
    assert.equal(mounted.host.querySelector('.entry-parts-line'), null);
  } finally {
    await mounted.close();
  }
});

test('monthComposition follows the approved rule in every contract shape', () => {
  assert.equal(monthComposition(null), null);
  assert.equal(monthComposition({ totals: { amountCents: 219000 }, partsTotalCents: 0, breakdown: {} }), null);
  // Abono: the included visit charges 0, its part still counts; Visitas drops out.
  assert.deepEqual(
    monthComposition({ totals: { amountCents: 159990 }, partsTotalCents: 9990, breakdown: { retainerFeeCents: 150000 } }),
    { segments: [{ label: 'Abono', cents: 150000 }, { label: 'Peças', cents: 9990 }], totalCents: 159990 }
  );
  // Mensal fixo: fee, visits and parts, in that order.
  assert.deepEqual(
    monthComposition({ totals: { amountCents: 155000 }, partsTotalCents: 5000, breakdown: { fixedFeeCents: 100000 } }),
    { segments: [{ label: 'Mensalidade', cents: 100000 }, { label: 'Visitas', cents: 50000 }, { label: 'Peças', cents: 5000 }], totalCents: 155000 }
  );
  // The fee alone also leaves a gap the rows cannot explain.
  assert.deepEqual(
    monthComposition({ totals: { amountCents: 130000 }, partsTotalCents: 0, breakdown: { fixedFeeCents: 100000 } }),
    { segments: [{ label: 'Mensalidade', cents: 100000 }, { label: 'Visitas', cents: 30000 }], totalCents: 130000 }
  );
});

test('entryPartsCents sums only the parts of that visit', () => {
  const summary = { parts: [
    { id: 'p1', entryId: 'v3', costCents: 6000 },
    { id: 'p2', entryId: 'v3', costCents: 3990 },
    { id: 'p3', entryId: 'v1', costCents: 100 },
    { id: 'p4', entryId: null, costCents: 500 }
  ] };
  assert.equal(entryPartsCents(summary, 'v3'), 9990);
  assert.equal(entryPartsCents(summary, 'v2'), 0);
  assert.equal(entryPartsCents(null, 'v3'), 0);
});
