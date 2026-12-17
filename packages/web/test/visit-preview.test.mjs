import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { build } from 'esbuild';
import { Window } from 'happy-dom';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, HTMLSelectElement: window.HTMLSelectElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const { act } = React;

const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries};", resolveDir: process.cwd(), sourcefile: 'visit-preview.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const bundleHost = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, bundleHost, bundleHost.exports);
const { createRoot, DialogProvider, Entries } = bundleHost.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await tick(); }); };
const wait = ms => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });
const setControl = (control, value) => {
  const prototype = control instanceof window.HTMLSelectElement ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(control, value);
  control.dispatchEvent(new window.Event('input', { bubbles: true }));
  control.dispatchEvent(new window.Event('change', { bubbles: true }));
};
const field = (node, label) => [...node.querySelectorAll('label')].find(item => item.textContent.trim().startsWith(label))?.querySelector('input, select');
const previewPanel = node => [...node.querySelectorAll('div')].filter(item => item.querySelector('p.mb-1')?.textContent.includes('prévia da visita')).at(-1);
const plain = value => String(value).replace(/\u00a0/g, ' ');

const visit = (overrides = {}) => ({ id: 'v1', clientUuid: 'u1', contractId: 't', date: '2026-12-02', start: '08:00', end: '09:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, equipmentIds: [], chargeTreatment: null, ...overrides });
const preview = (overrides = {}) => ({ normalMinutes: 60, extraMinutes: 0, specialMinutes: 0, totalMinutes: 60, amountCents: 12340, schedule: { effectiveFrom: '2026-01-01', normalRateCents: 12340, extraRateCents: 20000, specialRateCents: 30000 }, included: false, workedMinutes: 60, ...overrides });
const retainer = (overrides = {}) => ({ modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 10000, includedVisits: 2, includedUsed: 0, excessVisits: 0, visits: [], ...overrides });

async function withScreen({ contracts = [{ id: 't', clientId: 'c' }], entries = [], summary = null, previewBody = preview(), previewStatus = 200, closings = [] } = {}, run) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET' });
    const body = url.startsWith('/api/entries?') ? entries
      : url === '/api/entries/preview' ? previewBody
        : url.startsWith('/api/holidays') ? []
          : url.startsWith('/api/closings') ? closings
            : url.endsWith('/summary') ? summary ?? {}
              : url.includes('/equipments') ? []
                : url.endsWith('/calculation') ? { amountCents: 12340 }
                  : {};
    const status = url === '/api/entries/preview' ? previewStatus : 200;
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts, visibleContracts: contracts, clientId: 'c', contractId: 't', month: '2026-12' };
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); });
    await settle();
    await run(container, calls);
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
}

test('an absence shows an explicit zero preview before it is saved', async () => {
  await withScreen({ summary: { breakdown: retainer() } }, async (node, calls) => {
    await act(async () => { setControl(field(node, 'Tipo'), 'ABSENCE'); await tick(); });
    await settle();
    const panel = previewPanel(node);
    assert.ok(panel, 'the preview panel appears for an absence');
    const text = plain(panel.textContent);
    assert.match(text, /Ausência/, 'the preview names the absence');
    assert.match(text, /R\$ 0,00/, 'the zero total is visible before saving');
    assert.match(text, /sem horários/, 'the absence explains it has no clock window');
    assert.doesNotMatch(text, /\d{2}:\d{2}/, 'no start/end time is invented for the absence');
    assert.ok(!calls.some(call => call.method === 'POST' && call.url === '/api/entries'), 'previewing saves nothing');
  });
});

test('leaving absence brings the calculated preview back', async () => {
  await withScreen({ summary: { breakdown: retainer() }, previewBody: preview() }, async node => {
    await act(async () => { setControl(field(node, 'Tipo'), 'ABSENCE'); await tick(); });
    await settle();
    assert.match(plain(previewPanel(node).textContent), /R\$ 0,00/, 'the absence preview is zero');
    await act(async () => { setControl(field(node, 'Tipo'), 'BILLED'); await tick(); });
    await wait(500);
    await settle();
    const text = plain(previewPanel(node).textContent);
    assert.match(text, /R\$ 123,40/, 'the calculated amount returns');
    assert.doesNotMatch(text, /Ausência/, 'the absence copy is gone');
  });
});

const monthVisits = [
  { id: 'v1', date: '2026-12-02', start: '08:00', end: '09:00', attendance: 'BILLED', included: false },
  { id: 'v2', date: '2026-12-09', start: '08:00', end: '09:00', attendance: 'BILLED', included: false }
];
const editButton = (node, date) => [...node.querySelectorAll('button')].find(button => button.getAttribute('aria-label') === `Editar lançamento de ${date}`);

async function editVisit(node, date) {
  const button = editButton(node, date);
  assert.ok(button, `the visit of ${date} can be edited`);
  await act(async () => { button.click(); await tick(); });
  await wait(500);
  await settle();
}

test('editing a visit shows the position it already occupies, not a second one', async () => {
  const summary = { breakdown: retainer({ visits: monthVisits }) };
  await withScreen({ entries: monthVisits.map(item => visit(item)), summary, previewBody: preview({ included: false }) }, async node => {
    await act(async () => { setControl(field(node, 'Data'), '03/12/2026'); await tick(); });
    await wait(500);
    await settle();
    assert.match(plain(previewPanel(node).textContent), /2ª visita cobrada do mês/, 'a new visit after 02/12 is the second charged visit');
    await editVisit(node, '02/12/2026');
    const text = plain(previewPanel(node).textContent);
    assert.match(text, /1ª visita cobrada do mês/, 'editing that same visit keeps its first position');
    assert.doesNotMatch(text, /2ª visita cobrada do mês/, 'the visit does not count itself');
  });
});

test('editing the second visit still counts the first one', async () => {
  const summary = { breakdown: retainer({ visits: monthVisits }) };
  await withScreen({ entries: monthVisits.map(item => visit(item)), summary, previewBody: preview({ included: false }) }, async node => {
    await editVisit(node, '09/12/2026');
    const text = plain(previewPanel(node).textContent);
    assert.match(text, /2ª visita cobrada do mês/, 'the earlier visit still precedes the edited one');
    assert.doesNotMatch(text, /3ª visita cobrada do mês/, 'removing the visit itself does not drop the earlier one');
  });
});

const fixedBreakdown = (overrides = {}) => ({ modality: 'FIXED_MONTHLY', fixedFeeCents: 50000, retainerFeeCents: 0, includedVisits: 0, includedUsed: 1, excessVisits: 0, visits: [{ id: 'v1', date: '2026-12-02', attendance: 'BILLED', included: true }], ...overrides });
const fixedContracts = [{ id: 't', clientId: 'c', contractType: 'FIXED_MONTHLY' }];

async function chooseTreatment(node, treatment) {
  await act(async () => { setControl(field(node, 'Tratamento da cobrança'), treatment); await tick(); });
  await wait(500);
  await settle();
}

test('a fixed monthly preview uses its own wording and no retainer quota', async () => {
  await withScreen({ contracts: fixedContracts, summary: { breakdown: fixedBreakdown() }, previewBody: preview({ included: true, amountCents: 0 }) }, async node => {
    await chooseTreatment(node, 'INCLUDED');
    const text = plain(previewPanel(node).textContent);
    assert.match(text, /mensalidade fixa R\$ 500,00/, 'the preview names the fixed monthly fee');
    assert.match(text, /visitas incluídas na mensalidade: 1/, 'the included count has no zero denominator');
    assert.match(text, /incluída na mensalidade/, 'an included visit is named after the monthly fee');
    assert.doesNotMatch(text, /abono/i, 'the retainer vocabulary is gone');
    assert.doesNotMatch(text, /\bde 0\b/, 'no "1 de 0" ratio is printed');
  });
});

test('a fixed monthly extra visit is named extra, not an included retainer visit', async () => {
  await withScreen({ contracts: fixedContracts, summary: { breakdown: fixedBreakdown({ includedUsed: 0, excessVisits: 1 }) }, previewBody: preview({ included: false, amountCents: 20000 }) }, async node => {
    await chooseTreatment(node, 'EXTRA');
    const text = plain(previewPanel(node).textContent);
    assert.match(text, /visita extra/, 'the fixed contract calls it an extra visit');
    assert.match(text, /visitas extras: 1/, 'the extras have their own count');
    assert.doesNotMatch(text, /incluída no abono/i, 'an extra visit is not presented as included');
    assert.doesNotMatch(text, /abono mensal/i, 'the fixed preview does not claim a retainer fee');
  });
});

test('a retainer preview keeps its own abono wording and included ratio', async () => {
  await withScreen({ summary: { breakdown: retainer({ includedUsed: 1, visits: monthVisits }) }, previewBody: preview({ included: true, amountCents: 0 }) }, async node => {
    await wait(500);
    await settle();
    const text = plain(previewPanel(node).textContent);
    assert.match(text, /abono mensal R\$ 100,00/, 'the retainer month still shows the abono fee');
    assert.match(text, /visitas incluídas utilizadas: 1 de 2/, 'the retainer quota keeps its denominator');
    assert.match(text, /incluída no abono/, 'an included retainer visit keeps its wording');
  });
});

const overviewBundle = await build({ entryPoints: ['packages/web/src/modules/Overview.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
const overviewHost = { exports: {} };
new Function('require', 'module', 'exports', overviewBundle.outputFiles[0].text)(require, overviewHost, overviewHost.exports);
const { renderToStaticMarkup } = await import('react-dom/server');
const bandBreakdown = (modality, bands) => ({ modality, retainerFeeCents: modality === 'RETAINER_WITH_INCLUDED_VISITS' ? 80000 : 0, ...(modality === 'FIXED_MONTHLY' ? { fixedFeeCents: 50000 } : {}), includedVisits: modality === 'RETAINER_WITH_INCLUDED_VISITS' ? 2 : 0, includedUsed: 1, excessVisits: 1, bands, visits: [] });
const threeBands = normal => ({ normal, extra: { minutes: 0, rateCents: null, amountCents: 0 }, special: { minutes: 0, rateCents: null, amountCents: 0 } });
const bandHtml = breakdown => plain(renderToStaticMarkup(React.createElement(overviewHost.exports.BillingBreakdown, { breakdown, total: 0 }))).replace(/<[^>]+>/g, ' ');
const band = html => /Normal\s*(\d+) min/.exec(html)?.[1];

test('the Normal band states what its minutes and value cover in each modality', () => {
  const fixedHtml = bandHtml(bandBreakdown('FIXED_MONTHLY', threeBands({ minutes: 180, rateCents: 20000, amountCents: 20000 })));
  const retainerHtml = bandHtml(bandBreakdown('RETAINER_WITH_INCLUDED_VISITS', threeBands({ minutes: 540, rateCents: 20000, amountCents: 180000 })));
  assert.equal(band(fixedHtml), '180', 'the fixed band keeps its own minutes');
  assert.equal(band(retainerHtml), '540', 'the retainer band keeps its own minutes');
  assert.match(fixedHtml, /Minutos de todas as visitas com vigência; o valor considera apenas as visitas extras\./, 'fixed: minutes are everyone, value is extras only');
  assert.match(retainerHtml, /Minutos de todas as visitas com vigência; o valor considera apenas as visitas excedentes/, 'retainer: minutes are everyone, value is the excess only');
  assert.doesNotMatch(fixedHtml, /incluídas no abono/, 'the fixed band does not claim to value the included visits');
  assert.doesNotMatch(retainerHtml, /inclusive as que estão incluídas/, 'the retainer band no longer values the quota twice');
});

test('an hourly band says the month has no abono quota', () => {
  const html = bandHtml(bandBreakdown('HOURLY_FROM_FIRST_VISIT', threeBands({ minutes: 300, rateCents: 20000, amountCents: 100000 })));
  assert.equal(band(html), '300');
  assert.match(html, /Minutos e valor de todas as visitas com vigência; não há cota de abono\./, 'hourly: no quota to include or exceed');
  assert.doesNotMatch(html, /incluídas no abono/);
});

test('a fixed included visit without a vigência still names the monthly fee', async () => {
  await withScreen({ contracts: fixedContracts, summary: { breakdown: fixedBreakdown() }, previewBody: preview({ included: true, amountCents: 0, schedule: null }) }, async node => {
    await chooseTreatment(node, 'INCLUDED');
    const text = plain(previewPanel(node).textContent);
    assert.match(text, /Sem tarifa adicional: esta visita está incluída na mensalidade\./, 'the no-schedule note uses the fixed wording');
    assert.doesNotMatch(text, /incluída no abono/i, 'the retainer wording is gone from the note too');
  });
});

// OBS-04: the context above the preview describes the month without the visit already being saved,
// so an edit of one of five charged visits must read four, not five.
test('the edit preview context does not count the visit being edited', async () => {
  const billed = [
    { id: 'v1', date: '2026-12-01', start: '08:00', end: '09:00', attendance: 'BILLED', included: false },
    { id: 'v2', date: '2026-12-02', start: '08:00', end: '09:00', attendance: 'BILLED', included: false },
    { id: 'v3', date: '2026-12-03', start: '08:00', end: '09:00', attendance: 'BILLED', included: false }
  ];
  const hourly = { modality: 'HOURLY_FROM_FIRST_VISIT', retainerFeeCents: 0, includedVisits: 0, includedUsed: 0, excessVisits: 3, visits: billed };
  await withScreen({ entries: billed.map(item => visit(item)), summary: { breakdown: hourly }, previewBody: preview({ included: false }) }, async node => {
    await wait(500);
    await settle();
    assert.match(plain(previewPanel(node).textContent), /visitas cobradas: 3/, 'a new visit sees the three already charged');
    await editVisit(node, '02/12/2026');
    await wait(500);
    await settle();
    const text = plain(previewPanel(node).textContent);
    assert.match(text, /visitas cobradas: 2/, 'editing one of three leaves the other two');
    assert.doesNotMatch(text, /visitas cobradas: 3/, 'the edited visit is not counted as another one');
  });
});

// OBS-03: a date from another month can also fail for a missing vigência; the notice must name the
// month it belongs to instead of only talking about tariffs.
test('a preview refused for another month says which month the date belongs to', async () => {
  await withScreen({ entries: [], summary: null, previewStatus: 409, previewBody: { error: 'missing_rate_schedule', detail: 'Não há vigência de tarifas para 2026-11-30; cadastre uma vigência que cubra a data da visita e tente novamente.' } }, async node => {
    await act(async () => { setControl(field(node, 'Data'), '30/11/2026'); await tick(); });
    await wait(500);
    await settle();
    const text = plain(node.textContent);
    assert.match(text, /Não há vigência de tarifas/);
    assert.match(text, /30\/11\/2026 pertence a outro mês|pertence a outro mês/, 'the notice names the month the date belongs to');
  });
});
