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
// The summary is exercised where the operator meets it: the rendered Fechamento panel and its
// wa.me link, plus the help copy that describes it. No internal helper is imported.
const bundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import Closing from './packages/web/src/modules/Closing.jsx'; import { helpTopics } from './packages/web/src/components/HelpDialog.jsx'; export { createRoot, DialogProvider, Closing, helpTopics };",
    resolveDir: process.cwd(),
    sourcefile: 'whatsapp-summary-closing-entry.jsx',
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
const { createRoot, DialogProvider, Closing, helpTopics } = module.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 8) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const reply = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

const summaryWith = (overrides = {}) => ({
  contractId: 'ct1', month: '2026-09', state: 'PAID',
  totals: { normalMinutes: 1523, extraMinutes: 95, specialMinutes: 0, totalMinutes: 1618, amountCents: 552617 },
  partsTotalCents: 23550,
  breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', visits: [] },
  ...overrides
});
const closingFor = (state, invoice) => ({
  id: 'closing-1', contractId: 'ct1', month: '2026-09', state,
  invoiceNumber: invoice ? 'NF-TESTE-QA1-2026-12-001' : null,
  invoiceTotalCents: invoice ? 552617 : null, invoiceIssuedAt: invoice ? '2026-12-05' : null,
  dueDate: invoice ? '2027-01-09' : null, differenceCents: invoice ? 0 : null, matchesTotal: invoice ? true : null,
  paidAt: state === 'PAID' ? '2026-12-05T12:00:00.000Z' : null,
  payerCnpj: state === 'PAID' ? '12345678000195' : null,
  pixReference: state === 'PAID' ? 'PIX-QA1-202612-001' : null,
  paidAmountCents: state === 'PAID' ? 552617 : null
});
const detailOf = closing => ({
  ...closing, payments: [], previousPaymentId: null, paymentHistoryStatus: 'ok', pendingPaymentId: null, pendingPayment: null,
  events: [{ action: 'CREATE', fromState: null, toState: 'DRAFT', reason: null, createdAt: '2026-09-01T12:00:00.000Z' }]
});
const scope = () => ({
  clients: [{ id: 'c1', name: 'Padaria Central', cnpj: '12345678000195' }],
  contracts: [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
  visibleContracts: [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
  clientId: 'c1', contractId: 'ct1', month: '2026-09',
  setClientId() {}, setContractId() {}, setMonth() {}, refreshScope: async () => {}, selectScope() {}, openModule() {}
});

/** A stub server that answers the three reads the panel performs and records every request, so a
 * test can prove the summary itself never sends anything. */
function serve({ closing, summary }) {
  const calls = [];
  const fetchStub = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ url, method });
    if (url === '/api/closings?contractId=ct1') return reply(closing ? [closing] : []);
    if (url.endsWith('/summary')) return reply(summary);
    if (url === '/api/closings/closing-1' && method === 'GET') return reply(detailOf(closing));
    return reply({ error: 'not_found' }, 404);
  };
  return { calls, fetchStub };
}

async function renderPanel({ closing = closingFor('PAID', true), summary = summaryWith() } = {}) {
  const originalFetch = globalThis.fetch;
  const opened = [];
  window.open = (...args) => { opened.push(args); return null; };
  const server = serve({ closing, summary });
  globalThis.fetch = server.fetchStub;
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Closing, { shared: scope() }))); });
  await settle();
  const link = container.querySelector('a[href^="https://wa.me/"]');
  return {
    container,
    link,
    // The panel prints pt-BR currency with the non-breaking space Intl emits; the assertions read it
    // as a plain space, exactly like the other pt-BR copy tests do.
    message: link ? decodeURIComponent(link.getAttribute('href').split('text=')[1] ?? '').replace(/\u00a0/g, ' ') : '',
    calls: server.calls,
    opened,
    async close() {
      await act(async () => { root.unmount(); });
      container.remove();
      globalThis.fetch = originalFetch;
    }
  };
}

test('the Fechamento WhatsApp summary names the localized state, the recorded invoice and the parts total', async () => {
  const view = await renderPanel();
  try {
    assert.ok(view.link, 'the panel offers the WhatsApp summary');
    assert.equal(view.link.getAttribute('target'), '_blank');
    assert.match(view.link.getAttribute('rel') ?? '', /noreferrer/);
    // The message is generated by the interface; nothing is sent and nothing is opened by the app.
    assert.deepEqual(view.opened, []);
    assert.deepEqual([...new Set(view.calls.map(call => call.method))], ['GET']);

    assert.match(view.message, /Situação Pago/);
    assert.match(view.message, /Fatura NF-TESTE-QA1-2026-12-001/);
    assert.match(view.message, /Peças \(incluídas no total\) R\$ 235,50/);
    // The hours and the money the operator already sent are preserved.
    assert.match(view.message, /Normal 25h23/);
    assert.match(view.message, /Extra 01h35/);
    assert.match(view.message, /Total 26h58/);
    assert.match(view.message, /R\$ 5\.526,17/);
    assert.doesNotMatch(view.message, /%20|\+/, 'the link carries an encoded message, not a raw one');
  } finally { await view.close(); }
});

test('a closing without a recorded invoice never invents one, and a known zero parts total is stated', async () => {
  const view = await renderPanel({
    closing: closingFor('SENT', false),
    summary: summaryWith({ state: 'SENT', partsTotalCents: 0 })
  });
  try {
    assert.ok(view.link);
    assert.match(view.message, /Situação Enviado/);
    assert.doesNotMatch(view.message, /Fatura/);
    assert.match(view.message, /Peças \(incluídas no total\) R\$ 0,00/);
    assert.match(view.message, /Total 26h58/);
    assert.match(view.message, /R\$ 5\.526,17/);
  } finally { await view.close(); }
});

test('a summary that reports no parts total omits parts instead of assuming zero', async () => {
  const summary = summaryWith({ state: 'DRAFT' });
  delete summary.partsTotalCents;
  const view = await renderPanel({ closing: closingFor('DRAFT', false), summary });
  try {
    assert.ok(view.link);
    assert.match(view.message, /Situação Rascunho/);
    assert.doesNotMatch(view.message, /Peças/);
    assert.match(view.message, /Normal 25h23/);
    assert.match(view.message, /Total 26h58/);
  } finally { await view.close(); }
});

test('the closing help explains what the WhatsApp summary carries and that the operator sends it', () => {
  const section = helpTopics.closing.sections.find(item => /Resumo para WhatsApp/i.test(item.label));
  assert.ok(section, 'the closing help documents the WhatsApp summary');
  assert.match(section.explanation, /situação/i);
  assert.match(section.explanation, /fatura externa/i);
  assert.match(section.explanation, /pe[çc]as/i);
  assert.match(section.explanation, /revis/i);
  assert.match(section.explanation, /nada [eé] enviado pelo sistema/i);
});

test('the summary itemizes each part with the day of its visit', async () => {
  const view = await renderPanel({
    summary: summaryWith({
      partsTotalCents: 23650,
      entries: [
        { id: 'e1', date: '2026-09-03', start: '08:00', end: '10:00', attendance: 'BILLED' },
        { id: 'e2', date: '2026-09-10', start: '08:00', end: '09:00', attendance: 'BILLED' }
      ],
      parts: [
        { id: 'p1', entryId: 'e1', name: 'Correia', costCents: 8550 },
        { id: 'p2', entryId: 'e2', name: 'Resistência', costCents: 15000 },
        { id: 'p3', entryId: 'visita-sumida', name: 'Peça antiga', costCents: 100 }
      ]
    })
  });
  try {
    assert.ok(view.link, 'the panel offers the WhatsApp summary');
    // The itemized lines follow the parts total they belong to.
    assert.ok(view.message.indexOf('Peças (incluídas no total)') < view.message.indexOf('Peça Correia'));
    assert.match(view.message, /Peça Correia — R\$ 85,50 \(visita de 03\/09\)/);
    assert.match(view.message, /Peça Resistência — R\$ 150,00 \(visita de 10\/09\)/);
    // A part whose visit is not among the entries keeps its line, without an invented day.
    assert.match(view.message, /Peça Peça antiga — R\$ 1,00/);
    assert.doesNotMatch(view.message, /Peça antiga — R\$ 1,00 \(visita de/);
  } finally { await view.close(); }
});
