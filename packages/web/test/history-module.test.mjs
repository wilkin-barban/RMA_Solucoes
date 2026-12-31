import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/' });
// happy-dom does not implement Web Locks; model one exclusive origin lock.
let lockQueue = Promise.resolve();
Object.defineProperty(globalThis.navigator, 'locks', { configurable: true, value: {
  request(_name, callback) {
    const acquired = lockQueue.then(callback);
    lockQueue = acquired.catch(() => {});
    return acquired;
  }
} });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Event: window.Event, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const bundle = await build({ stdin: { contents: "export { createRoot } from 'react-dom/client'; export { default as History } from './packages/web/src/modules/History.jsx'; export { default as App } from './packages/web/src/App.jsx'; export { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; export { setSession } from './packages/web/src/api.js';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', define: { 'import.meta.env.BASE_URL': '"/app/"' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const mod = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, mod, mod.exports);
const { createRoot, History, App, DialogProvider, setSession } = mod.exports;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await tick(); }); };
const row = { clientId: 'c1', clientName: 'Cliente Teste', clientCnpj: '11222333000181', contractId: 'ct1', contractType: 'VARIABLE', month: '2026-09', closingId: 'cl1', calculatedTotalCents: 20000, totalMinutes: 60, invoiceNumber: 'NF-1', invoiceTotalCents: 21000, dueDate: '2026-10-30', paymentStatus: 'pending', paidAt: null, internalPdfAvailable: true };
async function render(fetcher) {
  globalThis.fetch = fetcher;
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container); const opened = [];
  const shared = {
    openHistoryClosing: (...args) => opened.push(args),
    clients: [{ id: 'c1', name: 'Cliente Teste' }],
    contracts: [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }]
  };
  await act(async () => { root.render(React.createElement(History, { shared })); }); await settle();
  return { container, opened, close: async () => { await act(async () => root.unmount()); container.remove(); } };
}
const response = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

test('filters, empty state, row actions and payment labels', async () => {
  const calls = []; const original = globalThis.fetch;
  const view = await render(async url => { calls.push(url); return response([row, { ...row, closingId: 'cl2', paymentStatus: 'paid', paidAt: '2026-11-01T12:00:00Z' }]); });
  try {
    for (const label of ['Cliente ou CNPJ', 'Ano', 'Mês', 'Tipo de contrato', 'Pagamento']) assert.ok([...view.container.querySelectorAll('label')].some(el => el.textContent.includes(label)), label);
    assert.match(view.container.textContent, /Cliente Teste/); assert.match(view.container.textContent, /NF-1/); assert.match(view.container.textContent, /200,00/);
    assert.match(view.container.textContent, /Pendente/); assert.match(view.container.textContent, /Pago/);
    assert.ok(view.container.querySelector('[aria-label="Pagamento pendente"] svg')); assert.ok(view.container.querySelector('[aria-label="Pagamento pago"] svg'));
    assert.ok(view.container.querySelector('button') && calls[0].startsWith('/api/history'));
    await act(async () => { [...view.container.querySelectorAll('button')].find(b => b.textContent === 'Abrir mês').click(); });
    assert.deepEqual(view.opened[0], ['c1', 'ct1', '2026-09']);
    const pdfButton = [...view.container.querySelectorAll('button')].find(b => b.textContent.includes('Baixar PDF interno'));
    assert.ok(pdfButton, 'B6: the internal PDF is a real button');
    assert.equal(pdfButton.dataset.supportTarget, 'history-pdf');
    assert.equal(view.container.querySelector('a[href^="/api/closings"]'), null, 'B6: no anchor points at the authenticated PDF route');
    assert.match(decodeURIComponent(view.container.querySelector('a[href^="https://wa.me/"]').href), /Total 01h00 · R\$/);
  } finally { await view.close(); globalThis.fetch = original; }
  const empty = await render(async () => response([]));
  try { assert.match(empty.container.textContent, /nenhum mês fechado/i); } finally { await empty.close(); globalThis.fetch = original; }
});

test('filter interactions combine once per change and client shortcut uses identity', async () => {
  const original = globalThis.fetch; const calls = [];
  const view = await render(async url => { calls.push(url); return response([row]); });
  const control = label => [...view.container.querySelectorAll('label')].find(el => el.textContent.includes(label)).querySelector('input,select');
  const change = async (label, value) => {
    const el = control(label); const before = calls.length;
    await act(async () => {
      const proto = el.tagName === 'INPUT' ? window.HTMLInputElement.prototype : window.HTMLSelectElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
      el.dispatchEvent(new window.Event(el.tagName === 'INPUT' ? 'input' : 'change', { bubbles: true }));
    });
    await settle(); assert.equal(calls.length, before + 1, label);
  };
  try {
    await change('Ano', '2026');
    assert.equal(new URL(calls.at(-1), 'http://localhost').search, '?year=2026');
    await change('Mês', '09'); await change('Tipo de contrato', 'VARIABLE'); await change('Pagamento', 'paid');
    assert.deepEqual(Object.fromEntries(new URL(calls.at(-1), 'http://localhost').searchParams), { year: '2026', month: '09', contractType: 'VARIABLE', paymentStatus: 'paid' });
    await change('Contrato', 'ct1');
    assert.equal(Object.fromEntries(new URL(calls.at(-1), 'http://localhost').searchParams).contractId, 'ct1', 'a specific contract can be searched');
    const before = calls.length;
    await act(async () => { [...view.container.querySelectorAll('button')].find(b => b.textContent === 'Histórico do cliente').click(); }); await settle();
    assert.equal(calls.length, before + 1);
    assert.deepEqual(Object.fromEntries(new URL(calls.at(-1), 'http://localhost').searchParams), { clientId: 'c1' });
    assert.match(view.container.textContent, /Cliente filtrado: Cliente Teste/, 'the hidden client filter is shown');
    await act(async () => { [...view.container.querySelectorAll('button')].find(b => b.textContent === 'Remover filtro').click(); }); await settle();
    assert.equal(Object.fromEntries(new URL(calls.at(-1), 'http://localhost').searchParams).clientId, undefined, 'removing the chip clears the client filter');
  } finally { await view.close(); globalThis.fetch = original; }
});

test('opening a history month selects its client, contract and month in Fechamento', async () => {
  const original = globalThis.fetch; const calls = [];
  setSession({ accessToken: 'test', refreshToken: 'test', sessionExpiresAt: new Date(Date.now() + 3600000).toISOString() });
  globalThis.fetch = async url => {
    calls.push(url);
    if (url === '/api/auth/refresh') return response({ accessToken: 'test-renewed', refreshToken: 'test-rotated', sessionExpiresAt: new Date(Date.now() + 3600000).toISOString() });
    if (url === '/api/auth/me') return response({ name: 'Admin' });
    if (url === '/api/clients') return response([{ id: 'c1', name: 'Cliente Teste' }, { id: 'c2', name: 'Outro' }]);
    if (url === '/api/contracts') return response([{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }, { id: 'ct2', clientId: 'c2', billingMode: 'HOURLY_FROM_FIRST_VISIT' }]);
    if (url.startsWith('/api/history')) return response([row]);
    if (url.endsWith('/summary')) return response({ clientName: 'Cliente Teste', totals: { normalMinutes: 0, extraMinutes: 0, specialMinutes: 0, totalMinutes: 0, amountCents: 0 }, breakdown: { visits: [] }, entries: [] });
    if (url.startsWith('/api/closings?')) return response([]);
    return response([]);
  };
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  // Under the full suite this shell needs more than four ticks; wait for the element instead of
  // asserting on a fixed settle, which made this test flaky by load and not by behaviour.
  const waitFor = async (find, label) => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const found = find();
      if (found) return found;
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    }
    assert.fail(`${label} never appeared`);
  };
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(App))); }); await settle();
    const nav = await waitFor(() => [...container.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Histórico'), 'the Histórico module button');
    await act(async () => { nav.click(); }); await settle();
    const open = [...container.querySelectorAll('button')].find(b => b.textContent === 'Abrir mês'); assert.ok(open);
    await act(async () => { open.click(); }); await settle();
    assert.equal(container.querySelector('.rail-link[aria-current="page"]')?.textContent.trim(), 'Fechamento');
    assert.ok(calls.some(url => url === '/api/contracts/ct1/months/2026-09/summary'));
    const selects = [...container.querySelectorAll('select')];
    assert.ok(selects.some(el => el.value === 'c1')); assert.ok(selects.some(el => el.value === 'ct1'));
    const monthScope = container.querySelector('#scope-month');
    assert.equal(monthScope?.tagName, 'SELECT', 'the month scope is a select over contract months');
    assert.equal(monthScope.value, '2026-09');
    assert.equal(monthScope.selectedOptions[0]?.textContent.trim(), '09/2026', 'the month scope reads month/year');
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; window.sessionStorage.clear(); }
});

test('API errors expose retry', async () => {
  const original = globalThis.fetch; const view = await render(async () => response({}, 500));
  try { assert.match(view.container.textContent, /não foi possível carregar/i); assert.ok([...view.container.querySelectorAll('button')].some(b => /tentar novamente/i.test(b.textContent))); }
  finally { await view.close(); globalThis.fetch = original; }
});

// D4 (Santa Clara review, 29/12/2026): the list is ordered by competence descending — the most
// recent month first, even when it is still pending — replacing V2-H08 (most recent payment
// first, pending months last), which buried the current unpaid month at the bottom.
const headings = container => [...container.querySelectorAll('article h2')].map(node => node.textContent);

test('the list is ordered by competence descending, the pending recent month first', async () => {
  const original = globalThis.fetch;
  const rows = [
    { ...row, closingId: 'old', month: '2026-09', paymentStatus: 'paid', paidAt: '2026-12-04T10:00:00.000Z' },
    { ...row, closingId: 'late', month: '2026-08', paymentStatus: 'paid', paidAt: '2026-12-08T15:00:00.000Z' },
    { ...row, closingId: 'pending', month: '2026-12', paymentStatus: 'pending', paidAt: null },
    { ...row, closingId: 'middle', month: '2026-10', paymentStatus: 'paid', paidAt: '2026-12-05T09:00:00.000Z' }
  ];
  const view = await render(async () => response(rows));
  try {
    assert.deepEqual(headings(view.container), ['Cliente Teste · 12/2026', 'Cliente Teste · 10/2026', 'Cliente Teste · 09/2026', 'Cliente Teste · 08/2026']);
  } finally { globalThis.fetch = original; await view.close(); }
});

test('inside one month, paid closings come before pending ones, newest payment first', async () => {
  const original = globalThis.fetch;
  const rows = [
    { ...row, closingId: 'pending', month: '2026-12', paymentStatus: 'pending', paidAt: null },
    { ...row, closingId: 'early', month: '2026-12', clientName: 'Cliente Cedo', paymentStatus: 'paid', paidAt: '2026-12-08T09:00:00.000Z' },
    { ...row, closingId: 'later', month: '2026-12', clientName: 'Cliente Tarde', paymentStatus: 'paid', paidAt: '2026-12-08T18:00:00.000Z' }
  ];
  const view = await render(async () => response(rows));
  try {
    assert.deepEqual(headings(view.container), ['Cliente Tarde · 12/2026', 'Cliente Cedo · 12/2026', 'Cliente Teste · 12/2026']);
  } finally { globalThis.fetch = original; await view.close(); }
});

test('the month decides before the payment date, however recent a payment is', async () => {
  const original = globalThis.fetch;
  const rows = [
    { ...row, closingId: 'first', month: '2026-10', paymentStatus: 'paid', paidAt: '2026-12-08T09:00:00.000Z' },
    { ...row, closingId: 'second', month: '2026-09', paymentStatus: 'paid', paidAt: '2026-12-08T09:00:00.000Z' },
    { ...row, closingId: 'third', month: '2026-11', paymentStatus: 'paid', paidAt: '2026-12-08T18:00:00.000Z' }
  ];
  const view = await render(async () => response(rows));
  try {
    assert.deepEqual(headings(view.container), ['Cliente Teste · 11/2026', 'Cliente Teste · 10/2026', 'Cliente Teste · 09/2026']);
  } finally { globalThis.fetch = original; await view.close(); }
});
