import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { build } from 'esbuild';
import { Window } from 'happy-dom';
import { futureVisitConfirmation } from '../src/format.js';

// B4 + B5 (auditoria 2026-12, T9). B4: on a fixed-monthly contract the preview
// waited for nobody — it asked the API before the charge treatment existed and
// painted the charge_treatment_required refusal beside an unfinished form. The
// preview now waits for the treatment; the save keeps its own inline demand.
// B5: a visit dated after today now asks for an informed confirmation before
// saving (the API keeps accepting any valid date; cancelling sends nothing).
const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const { act } = React;

const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries};", resolveDir: process.cwd(), sourcefile: 'entries-future-gate.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, DialogProvider, Entries } = host.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await tick(); }); };
const wait = ms => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });
const type = (input, value) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new window.Event('input', { bubbles: true })); input.dispatchEvent(new window.Event('change', { bubbles: true })); };
const field = (node, label) => [...node.querySelectorAll('label')].find(item => item.textContent.trim().startsWith(label))?.querySelector('input');
const treatmentSelect = node => [...node.querySelectorAll('label')].find(label => label.textContent.includes('Tratamento da cobrança'))?.querySelector('select');
const change = async (element, value) => { await act(async () => { element.value = value; element.dispatchEvent(new window.Event('change', { bubbles: true })); await tick(); }); };
const clickButton = async (node, label) => { const button = [...node.querySelectorAll('button')].find(item => item.textContent.trim() === label); assert.ok(button, `button ${label} exists`); await act(async () => { button.click(); await tick(); }); await settle(); };
const previewBody = { normalMinutes: 60, extraMinutes: 0, specialMinutes: 0, totalMinutes: 60, amountCents: 1000, schedule: null, included: false, workedMinutes: 60 };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function withScreen({ contractType, month }, run) {
  const original = globalThis.fetch;
  const previewCalls = [], creates = [];
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    const body = options.body ? JSON.parse(options.body) : {};
    // The mock answers like the real API: a fixed-monthly preview without a
    // charge treatment is the 400 the audit caught (entries.js).
    if (url === '/api/entries/preview' && method === 'POST') {
      previewCalls.push(body);
      if (contractType === 'FIXED_MONTHLY' && !body.chargeTreatment) return json({ error: 'charge_treatment_required' }, 400);
      return json(previewBody);
    }
    if (url === '/api/entries' && method === 'POST') { creates.push(body); return json({ id: 'new-entry', amountCents: 1000 }); }
    if (url.startsWith('/api/entries?')) return json([]);
    if (url.includes('/equipments') || url.startsWith('/api/closings')) return json([]);
    if (url.endsWith('/calculation')) return json({ amountCents: 0 });
    return json({});
  };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  const contracts = [{ id: 't', clientId: 'c', contractType }];
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts, visibleContracts: contracts, clientId: 'c', contractId: 't', month };
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); });
    await settle();
    await run(container, { previewCalls, creates });
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
}

test('B4: the fixed-monthly preview waits for the charge treatment instead of painting the refusal', async () => {
  await withScreen({ contractType: 'FIXED_MONTHLY', month: '2026-01' }, async (node, { previewCalls }) => {
    await act(async () => { type(field(node, 'Início'), '09:00'); await tick(); });
    await wait(600); await settle();
    assert.equal(previewCalls.length, 0, 'no preview is requested before the treatment is chosen');
    const refusal = [...node.querySelectorAll('p')].find(item => /charge_treatment|Tratamento da cobrança é obrigat/i.test(item.textContent));
    assert.equal(refusal, undefined, 'no refusal is painted beside the unfinished form');
    await change(treatmentSelect(node), 'INCLUDED');
    await wait(600); await settle();
    assert.ok(previewCalls.length >= 1, 'the preview is requested once the treatment exists');
    assert.equal(previewCalls.at(-1).chargeTreatment, 'INCLUDED');
    assert.match(node.textContent, /R\$\s*10,00/, 'the settled preview shows its amount');
  });
});

const brDate = date => `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
const isoDate = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

test('B5: a future-dated visit asks for an informed confirmation and cancelling sends nothing', async () => {
  const target = new Date(Date.now() + 10 * 86_400_000);
  await withScreen({ contractType: 'VARIABLE', month: isoDate(target).slice(0, 7) }, async (node, { creates }) => {
    await act(async () => { type(field(node, 'Data'), brDate(target)); await tick(); });
    await act(async () => { type(field(node, 'Início'), '08:00'); await tick(); });
    await act(async () => { type(field(node, 'Fim'), '17:00'); await tick(); });
    await settle();
    const form = field(node, 'Data').closest('form');
    await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
    await settle();
    const dialog = node.querySelector('.dialog-panel');
    assert.ok(dialog, 'a confirmation dialog opens before saving');
    assert.match(dialog.textContent, /está no futuro/);
    assert.equal(creates.length, 0, 'nothing is sent while the operator decides');
    await clickButton(node, 'Cancelar');
    assert.equal(creates.length, 0, 'cancelling sends nothing');
    await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
    await settle();
    await clickButton(node, 'Confirmar');
    assert.equal(creates.length, 1, 'confirming saves the visit');
    assert.equal(creates[0].date, isoDate(target), 'the saved date is the future date the operator confirmed');
  });
});

test('B5 helper: only a genuinely future, newly-dated visit asks', () => {
  const today = '2026-12-26';
  assert.match(futureVisitConfirmation({ date: '2026-12-27' }, null, today), /27\/12\/2026/);
  assert.match(futureVisitConfirmation({ date: '2026-12-27' }, null, today), /26\/12\/2026/);
  assert.equal(futureVisitConfirmation({ date: '2026-12-26' }, null, today), '', 'today does not ask');
  assert.equal(futureVisitConfirmation({ date: '2026-12-20' }, null, today), '', 'a past date does not ask');
  assert.equal(futureVisitConfirmation({ date: '2027-01-05' }, { date: '2027-01-05' }, today), '', 'an edit keeping the stored future date does not ask again');
  assert.match(futureVisitConfirmation({ date: '2027-01-06' }, { date: '2027-01-05' }, today), /está no futuro/, 'an edit moving the date further out asks');
  assert.equal(futureVisitConfirmation({ date: '' }, null, today), '');
  assert.equal(futureVisitConfirmation({ date: 'lixo' }, null, today), '');
  assert.equal(futureVisitConfirmation(null, null, today), '');
});
