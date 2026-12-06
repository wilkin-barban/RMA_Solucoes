import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { build } from 'esbuild';
import { Window } from 'happy-dom';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const { act } = React;

const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries};", resolveDir: process.cwd(), sourcefile: 'overnight-visit.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, DialogProvider, Entries } = host.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await tick(); }); };
const wait = ms => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });
const type = (input, value) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new window.Event('input', { bubbles: true })); input.dispatchEvent(new window.Event('change', { bubbles: true })); };
const field = (node, label) => [...node.querySelectorAll('label')].find(item => item.textContent.trim().startsWith(label))?.querySelector('input');

const entry = (overrides = {}) => ({ id: 'night', clientUuid: 'u1', contractId: 't', date: '2026-12-08', start: '23:00', end: '02:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, equipmentIds: [], chargeTreatment: null, ...overrides });
const singleDay = entry({ id: 'day', clientUuid: 'u2', date: '2026-12-10', start: '08:00', end: '17:00' });
const preview = (overrides = {}) => ({ normalMinutes: 0, extraMinutes: 0, specialMinutes: 180, totalMinutes: 180, amountCents: 0, schedule: null, included: false, workedMinutes: 180, ...overrides });

async function withScreen({ entries = [], holidays = [], holidayFailure = false, preview: previewBody = preview() }, run) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    if (holidayFailure && url.startsWith('/api/holidays')) return new Response(JSON.stringify({ error: 'download_failed' }), { status: 500, headers: { 'content-type': 'application/json' } });
    const body = url.startsWith('/api/entries?') ? entries
      : url === '/api/entries/preview' ? previewBody
        : url.startsWith('/api/holidays') ? holidays
          : url.includes('/equipments') || url.startsWith('/api/closings') ? []
            : url.endsWith('/calculation') ? { amountCents: 12340 }
              : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const contracts = [{ id: 't', clientId: 'c' }];
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts, visibleContracts: contracts, clientId: 'c', contractId: 't', month: '2026-12' };
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); });
    await settle();
    await run(container);
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
}

test('an overnight visit keeps its single window and shows the minutes of each calendar day', async () => {
  await withScreen({ entries: [entry()] }, async node => {
    const row = node.querySelector('tbody tr');
    const text = row.textContent.replace(/\u00a0/g, ' ');
    assert.match(text, /23:00–02:00/, 'the visit window stays readable as one line');
    assert.match(text, /Por dia: 08\/12 01h00 · 09\/12 02h00/, 'the night is split between 08/12 and 09/12');
    assert.match(text, /R\$ 123,40/, 'the visit amount is still the one the calculation returns');
  });
});

test('a spanning night marks a holiday only on the second calendar day', async () => {
  const overnight = entry({ date: '2026-12-07', start: '22:00', end: '02:00' });
  await withScreen({ entries: [overnight], holidays: [{ date: '2026-12-08', name: 'Conceição', enabled: true }] }, async node => {
    const text = node.querySelector('tbody tr').textContent;
    assert.match(text, /Por dia: 07\/12 02h00 · 08\/12 02h00 \(feriado: Conceição\)/);
    assert.doesNotMatch(text, /07\/12 02h00 \(feriado/);
  });
});

test('a disabled holiday on the second day is not announced in the split', async () => {
  const overnight = entry({ date: '2026-12-07', start: '22:00', end: '02:00' });
  await withScreen({ entries: [overnight], holidays: [{ date: '2026-12-08', name: 'Conceição', enabled: false }] }, async node => {
    const text = node.querySelector('tbody tr').textContent;
    assert.match(text, /Por dia: 07\/12 02h00 · 08\/12 02h00/);
    assert.doesNotMatch(text, /feriado/);
  });
});

test('a visit inside one calendar day keeps its row unchanged', async () => {
  await withScreen({ entries: [singleDay] }, async node => {
    const text = node.querySelector('tbody tr').textContent;
    assert.match(text, /08:00–17:00/);
    assert.doesNotMatch(text, /Por dia:/);
  });
});

test('the first minute of the next day is already the second day', async () => {
  await withScreen({ entries: [entry({ start: '23:59', end: '00:01' })] }, async node => {
    const text = node.querySelector('tbody tr').textContent;
    assert.match(text, /Por dia: 08\/12 00h01 · 09\/12 00h01/);
    assert.doesNotMatch(text, /10\/12/);
  });
});

test('a night that ends exactly at midnight belongs to one day and shows no split', async () => {
  await withScreen({ entries: [entry({ start: '20:00', end: '00:00' })] }, async node => {
    const text = node.querySelector('tbody tr').textContent;
    assert.match(text, /20:00–00:00/);
    assert.doesNotMatch(text, /Por dia:/);
  });
});

test('a night crossing a month end names both dates', async () => {
  await withScreen({ entries: [entry({ date: '2026-12-31', start: '23:00', end: '01:00' })] }, async node => {
    const text = node.querySelector('tbody tr').textContent;
    assert.match(text, /Por dia: 31\/12 01h00 · 01\/01 01h00/);
  });
});

test('an absence keeps its row without a split', async () => {
  await withScreen({ entries: [entry({ id: 'off', start: null, end: null, attendance: 'ABSENCE' })] }, async node => {
    const text = node.querySelector('tbody tr').textContent;
    assert.match(text, /—/);
    assert.doesNotMatch(text, /Por dia:/);
  });
});

test('an unreadable holiday calendar still shows the split without inventing a holiday', async () => {
  await withScreen({ entries: [entry({ date: '2026-12-07', start: '22:00', end: '02:00' })], holidayFailure: true }, async node => {
    const text = node.querySelector('tbody tr').textContent;
    assert.match(text, /Por dia: 07\/12 02h00 · 08\/12 02h00/);
    assert.doesNotMatch(text, /feriado/);
  });
});

test('the preview splits an overnight visit and keeps the visit total', async () => {
  await withScreen({ entries: [], preview: preview() }, async node => {
    await act(async () => { type(field(node, 'Data'), '2026-12-08'); await tick(); });
    await act(async () => { type(field(node, 'Início'), '23:00'); await tick(); });
    await act(async () => { type(field(node, 'Fim'), '02:00'); await tick(); });
    await wait(500);
    await settle();
    const panel = [...node.querySelectorAll('div')].find(item => item.textContent.includes('prévia da visita'));
    assert.ok(panel, 'the preview panel is rendered');
    assert.match(panel.textContent, /Por dia: 08\/12 01h00 · 09\/12 02h00/, 'the preview shows the same per-day reading as the row');
    assert.match(panel.textContent, /Total 03h00/, 'the visit total is unchanged');
  });
});

test('the preview of a single-day visit shows no day split', async () => {
  await withScreen({ entries: [singleDay], preview: preview({ extraMinutes: 60, specialMinutes: 0, totalMinutes: 60, workedMinutes: 60 }) }, async node => {
    await act(async () => { type(field(node, 'Data'), '2026-12-10'); await tick(); });
    await act(async () => { type(field(node, 'Início'), '08:00'); await tick(); });
    await act(async () => { type(field(node, 'Fim'), '17:00'); await tick(); });
    await wait(500);
    await settle();
    const panel = [...node.querySelectorAll('div')].find(item => item.textContent.includes('prévia da visita'));
    assert.ok(panel, 'the preview panel is rendered');
    assert.match(panel.textContent, /Total 01h00/);
    assert.doesNotMatch(panel.textContent, /Por dia:/);
  });
});
