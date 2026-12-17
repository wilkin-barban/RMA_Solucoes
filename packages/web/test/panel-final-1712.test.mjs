import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { Window } from 'happy-dom';
import { createRadarGate } from '../src/modules/support-assistance.mjs';
import { createReminderGate } from '../src/modules/support-reminders.mjs';

// Auditoria final 17/12/2026 — painel. Browser flows live in
// e2e/panel-final.spec.mjs; here are the readings and gates behind them.
const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Event: window.Event, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const bundle = await build({ stdin: { contents: `
  import { createRoot } from 'react-dom/client';
  import { maskTimeBR, validTimeBR } from './packages/web/src/components/BrDateField.jsx';
  import { useSaveAction, SaveFeedback } from './packages/web/src/components/SaveFeedback.jsx';
  import { filterClients } from './packages/web/src/modules/parameters/ClientPanel.jsx';
  import { BillingBreakdown } from './packages/web/src/modules/Overview.jsx';
  import { RadarItems } from './packages/web/src/modules/SupportTools.jsx';
  export { createRoot, maskTimeBR, validTimeBR, useSaveAction, SaveFeedback, filterClients, BillingBreakdown, RadarItems };`,
  resolveDir: process.cwd(), sourcefile: 'panel-final.jsx', loader: 'jsx' },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, maskTimeBR, validTimeBR, useSaveAction, SaveFeedback, filterClients, BillingBreakdown, RadarItems } = host.exports;
const plain = value => String(value).replace(/ /g, ' ');

test('time mask: typing over a full field starts the new time, never «10:0»', () => {
  assert.equal(maskTimeBR('2100'), '21:00');
  assert.equal(maskTimeBR('08:002', '08:00'), '2', 'a digit at the end of a full field starts again');
  assert.equal(maskTimeBR('08:002100', '08:00'), '21:00');
  assert.equal(maskTimeBR('210008:00', '08:00'), '21:00', 'and so does typing at the start');
  assert.equal(maskTimeBR('21:00', '08:00'), '21:00', 'a whole replacement stays itself');
  assert.equal(validTimeBR('21:00'), true);
  assert.equal(validTimeBR('10:0'), false);
  assert.equal(validTimeBR('24:00'), false);
});

test('client search reads name without accents and CNPJ with or without mask', () => {
  const clients = [
    { id: 'a', name: 'Padaria Aurora', cnpj: '11222333000181' },
    { id: 'b', name: 'QA FICTÍCIO RMA 1712F A', cnpj: '17120001000172' }
  ];
  assert.deepEqual(filterClients(clients, 'ficticio').map(c => c.id), ['b']);
  assert.deepEqual(filterClients(clients, '17.120.001').map(c => c.id), ['b']);
  assert.deepEqual(filterClients(clients, '').map(c => c.id), ['a', 'b']);
  assert.deepEqual(filterClients(clients, 'nada'), []);
});

test('radar offers only what is new, once, and notices stay quiet', () => {
  const gate = createRadarGate(1000);
  assert.deepEqual(gate.offerNew(['a', 'a', 'b'], 0), ['a', 'b'], 'duplicates collapse');
  assert.equal(gate.offerNew(['a', 'b', 'c'], 500), null, 'quiet period');
  assert.deepEqual(gate.offerNew(['a', 'b', 'c'], 1500), ['c'], 'only the new item reopens it');
  assert.equal(gate.offerNew(['a', 'b', 'c'], 5000), null);
  const reminders = createReminderGate();
  assert.equal(reminders.offer('x', 'register_invoice', 0), true);
  assert.equal(reminders.offer('y', 'register_invoice', 120000), false, 'not again two minutes later');
});

test('radar rows name their client and never repeat a key', () => {
  const item = { code: 'review_sent', clientId: 'c1', contractId: 't1', month: '2026-12' };
  const html = renderToStaticMarkup(React.createElement(RadarItems, {
    items: [item, item, { ...item, clientId: 'c2', contractId: 't2' }],
    clients: [{ id: 'c1', name: 'Mercado Bom Dia' }, { id: 'c2', name: 'Padaria Aurora' }], onOpen() {}
  }));
  assert.match(html, /Mercado Bom Dia · 12\/2026/);
  assert.match(html, /Padaria Aurora · 12\/2026/);
  assert.equal((html.match(/<li/g) ?? []).length, 2);
});

test('retainer breakdown separates quota from excess and bands value the excess', () => {
  const schedule = { effectiveFrom: '2026-12-01', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000 };
  const visit = (id, date, included, amountCents) => ({ id, date, start: '08:00', end: '10:00', attendance: 'BILLED',
    normalMinutes: 120, extraMinutes: 0, specialMinutes: 0, totalMinutes: 120, workedMinutes: 120, included, amountCents, schedule });
  const html = plain(renderToStaticMarkup(React.createElement(BillingBreakdown, { total: 120000, breakdown: {
    modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 80000, includedVisits: 2, includedUsed: 2,
    excessVisits: 1, workedMinutes: 360, partsTotalCents: 0,
    bands: { normal: { minutes: 360, rateCents: 20000, amountCents: 120000 }, extra: { minutes: 0, rateCents: null, amountCents: 0 }, special: { minutes: 0, rateCents: null, amountCents: 0 } },
    visits: [visit('1', '2026-12-14', true, 0), visit('2', '2026-12-15', true, 0), visit('3', '2026-12-16', false, 40000)]
  } })));
  assert.match(html, /Abono mensal · cota de 2 visita\(s\), 2 utilizada\(s\)<\/span><strong[^>]*>R\$ 800,00/);
  assert.match(html, /Visitas excedentes \(1\)<\/span><strong[^>]*>R\$ 400,00/);
  assert.match(html, /360 min/, 'minutes still cover every visit');
  assert.doesNotMatch(html, /<b class="tabular">R\$ 1\.200,00<\/b>/, 'the band no longer values the quota twice');
  assert.match(html, /<b class="tabular">R\$ 400,00<\/b>/);
});

test('save action: synchronous lock, one success panel, one actionable error', async () => {
  const { act } = React;
  let api;
  function Probe() {
    api = useSaveAction();
    return React.createElement('div', null, api.busy ? 'ocupado' : 'livre',
      React.createElement(SaveFeedback, { feedback: api.feedback }));
  }
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(React.createElement(Probe)); });
    let calls = 0; let release;
    const gate = new Promise(resolve => { release = resolve; });
    let first; let second;
    await act(async () => {
      first = api.run(async () => { calls += 1; await gate; return 'Salvo.'; });
      second = api.run(async () => { calls += 1; return 'Duplicado.'; });
    });
    assert.equal(await second, false, 'the second click never starts');
    assert.match(container.textContent, /ocupado/);
    await act(async () => { release(); await first; });
    assert.equal(calls, 1);
    assert.match(container.textContent, /Salvo\./);
    assert.equal(container.querySelectorAll('.inline-message').length, 1);
    await act(async () => { await api.run(async () => { throw { payload: { error: 'x' } }; }, () => 'Corrija o campo e tente novamente.'); });
    assert.doesNotMatch(container.textContent, /Salvo\./, 'success and error never stack');
    assert.match(container.textContent, /Corrija o campo/);
    assert.equal(container.querySelectorAll('.inline-message').length, 1);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('radar re-offers everything on a navigation arrival, and the keys stay seen', () => {
  const gate = createRadarGate(1000);
  assert.deepEqual(gate.offerNew(['a', 'b'], 0), ['a', 'b'], 'first offer of the session');
  assert.equal(gate.offerNew(['a', 'b'], 5000), null, 'in place, nothing new is re-offered');
  assert.deepEqual(gate.offerAll(['a', 'b', 'c'], 6000), ['a', 'b', 'c'], 'arriving by navigation offers the whole current radar, seen or not');
  assert.equal(gate.offerNew(['a', 'b', 'c'], 7000), null, 'what the arrival offered counts as seen afterwards');
  assert.deepEqual(gate.offerAll(['a', 'a'], 8000), ['a'], 'duplicates collapse on the arrival offer too');
  assert.equal(gate.offerAll([], 9000), null, 'an empty radar offers nothing');
});
