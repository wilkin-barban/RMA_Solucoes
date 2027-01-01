import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { contractMonthRange, monthForContract, scopeMonths } from '../src/modules/parameters/contractMonths.js';

// ---------------------------------------------------------------------------
// The pure rule: the scope month follows the contract's vigência span.
// ---------------------------------------------------------------------------

const closed = { id: 'ct', rates: [{ effectiveFrom: '2026-08-01', effectiveTo: '2026-10-31' }] };
const open = { id: 'ct', rates: [{ effectiveFrom: '2026-08-01', effectiveTo: null }] };

test('contractMonthRange reads the total span of every vigência of the contract', () => {
  assert.deepEqual(contractMonthRange(closed), { start: '2026-08', end: '2026-10' });
  assert.deepEqual(contractMonthRange(open), { start: '2026-08', end: '' }, 'an open vigência leaves the span open');
  const several = { rates: [
    { effectiveFrom: '2026-09-01', effectiveTo: '2026-11-30' },
    { effectiveFrom: '2026-03-01', effectiveTo: '2026-05-31' }
  ] };
  assert.deepEqual(contractMonthRange(several), { start: '2026-03', end: '2026-11' }, 'the total period runs from the first start to the last end');
  const mixed = { rates: [
    { effectiveFrom: '2026-03-01', effectiveTo: '2026-05-31' },
    { effectiveFrom: '2026-06-01', effectiveTo: null }
  ] };
  assert.deepEqual(contractMonthRange(mixed), { start: '2026-03', end: '' }, 'one open vigência opens the whole span');
  assert.equal(contractMonthRange({ rates: [] }), null, 'no vigência, no span');
  assert.equal(contractMonthRange({}), null, 'rates that failed to load give no span');
  assert.equal(contractMonthRange(null), null);
});

test('monthForContract moves an outside month to the nearest month inside the span', () => {
  // The case Wilkin captured (01/01/2027): Santa Clara, contract 08/2026–10/2026, month 05/2026.
  assert.equal(monthForContract('2026-05', closed), '2026-08', 'a month before the vigência moves to its first month');
  assert.equal(monthForContract('2026-12', closed), '2026-10', 'a month past a closed span moves back to its last month');
  assert.equal(monthForContract('2026-09', closed), '2026-09', 'a month inside the span is untouched');
  assert.equal(monthForContract('2026-08', closed), '2026-08', 'the first month is inside');
  assert.equal(monthForContract('2026-10', closed), '2026-10', 'the last month is inside');
});

test('monthForContract only pulls forward for an open contract', () => {
  assert.equal(monthForContract('2026-05', open), '2026-08', 'before the start it moves to the first month');
  assert.equal(monthForContract('2027-03', open), '2027-03', 'an open contract never pulls a later month back');
});

test('monthForContract judges a multi-vigência contract by its total period', () => {
  const several = { rates: [
    { effectiveFrom: '2026-03-01', effectiveTo: '2026-05-31' },
    { effectiveFrom: '2026-09-01', effectiveTo: '2026-11-30' }
  ] };
  assert.equal(monthForContract('2026-01', several), '2026-03');
  assert.equal(monthForContract('2026-12', several), '2026-11');
  assert.equal(monthForContract('2026-07', several), '2026-07', 'a gap month is inside the total period and stays');
});

test('monthForContract leaves the month alone when there is nothing to judge against', () => {
  assert.equal(monthForContract('2026-05', { rates: [] }), '2026-05', 'a contract without vigências keeps the month');
  assert.equal(monthForContract('2026-05', {}), '2026-05', 'rates that failed to load keep the month');
  assert.equal(monthForContract('2026-05', null), '2026-05');
  assert.equal(monthForContract('', closed), '', 'an empty month is not invented');
  assert.equal(monthForContract('2026-13', closed), '2026-13', 'an invalid month is not judged');
});

test('the month the rule moves to is always one of the scope month options', () => {
  for (const [contract, before] of [[closed, '2026-05'], [closed, '2026-12'], [open, '2026-05']]) {
    const target = monthForContract(before, contract);
    const options = scopeMonths([contract], contract.id, { selectedMonth: before, todayMonth: '2027-01' });
    assert.ok(options.includes(target), `${target} must be paintable by the month select (options: ${options})`);
  }
});

// ---------------------------------------------------------------------------
// The shared behaviour in the real shell: one scope for Visão geral,
// Lançamentos and Fechamento, so the month follows the contract in all three.
// Modelled on payment-navigation.test.mjs: the real App, a stubbed API.
// ---------------------------------------------------------------------------

const window = new Window({ url: 'http://localhost/app/' });
let lockQueue = Promise.resolve();
Object.defineProperty(globalThis.navigator, 'locks', { configurable: true, value: {
  request(_name, callback) {
    const acquired = lockQueue.then(callback);
    lockQueue = acquired.catch(() => {});
    return acquired;
  }
} });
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
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import App from './packages/web/src/App.jsx'; import { setSession } from './packages/web/src/api.js'; export { createRoot, DialogProvider, App, setSession };",
    resolveDir: process.cwd(),
    sourcefile: 'scope-month-follows-contract-entry.jsx',
    loader: 'jsx'
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  define: { 'import.meta.env.BASE_URL': '"/app/"' },
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, DialogProvider, App, setSession } = host.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 10) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const until = async (predicate, attempts = 400) => {
  for (let index = 0; index < attempts; index += 1) {
    if (predicate()) return true;
    await act(async () => { await tick(); });
  }
  return predicate();
};
const choose = (select, value) => {
  assert.ok(select, 'the select must exist before choosing');
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(select, value);
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
};
const click = async element => {
  assert.ok(element, 'the element must exist before clicking');
  await act(async () => { element.click(); await tick(); });
};
const navButton = (container, label) => [...container.querySelectorAll('nav[aria-label="Módulos"] button')].find(button => button.textContent.trim() === label);
const currentModule = container => container.querySelector('.rail-link[aria-current="page"]')?.textContent.trim() ?? '';
const monthSelect = container => container.querySelector('#scope-month');

const session = { accessToken: 'access-token', refreshToken: 'refresh-token', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() };
const user = { id: 'op-1', name: 'Ronaldo QA', email: 'qa@example.com' };
const clientA = { id: 'cliA', name: 'Mercado Bom Dia', cnpj: '11444777000161' };
const clientB = { id: 'cliB', name: 'Mercado Santa Clara', cnpj: '45678901000175' };
const contractWide = { id: 'ctA1', clientId: 'cliA', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2, retainerFeeCents: 80000 };
const contractNarrow = { id: 'ctA2', clientId: 'cliA', contractType: 'FIXED_MONTHLY', modality: 'FIXED_MONTHLY', monthlyFeeCents: 125000 };
const contractSantaClara = { id: 'ctB', clientId: 'cliB', contractType: 'FIXED_MONTHLY', modality: 'FIXED_MONTHLY', monthlyFeeCents: 150000 };
const rates = {
  ctA1: [{ id: 'rA1', contractId: 'ctA1', effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31' }],
  ctA2: [{ id: 'rA2', contractId: 'ctA2', effectiveFrom: '2026-08-01', effectiveTo: '2026-10-31' }],
  ctB: [{ id: 'rB', contractId: 'ctB', effectiveFrom: '2026-08-01', effectiveTo: '2026-10-31' }]
};
const summary = {
  totals: { normalMinutes: 0, extraMinutes: 0, specialMinutes: 0, totalMinutes: 0, amountCents: 0 },
  breakdown: { modality: 'FIXED_MONTHLY', visits: [] },
  entries: [], state: 'DRAFT', clientName: clientB.name
};
// A closing that exists for a month outside the contract vigência: Histórico can
// legitimately offer it, and opening it must land on its own month.
const strayClosingRow = {
  closingId: 'cl-stray', clientId: 'cliB', contractId: 'ctB', month: '2026-05',
  clientName: clientB.name, clientCnpj: clientB.cnpj, paymentStatus: 'pending',
  calculatedTotalCents: 0, invoiceNumber: null, invoiceTotalCents: null,
  dueDate: null, paidAt: null, internalPdfAvailable: false, totalMinutes: 0,
  contractType: 'FIXED_MONTHLY', billingMode: 'HOURLY_FROM_FIRST_VISIT', modality: 'FIXED_MONTHLY'
};

const reply = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
function appServer() {
  const fetchStub = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url === '/api/auth/refresh' && method === 'POST') return reply({ ...session, refreshToken: 'rotated-refresh-token' });
    if (url === '/api/auth/login' && method === 'POST') return reply({ ...session, user });
    if (url === '/api/auth/me' && method === 'GET') return reply(user);
    if (url === '/api/auth/logout' && method === 'POST') return reply({ success: true });
    if (url === '/api/clients' && method === 'GET') return reply([clientA, clientB]);
    if (url === '/api/contracts' && method === 'GET') return reply([contractWide, contractNarrow, contractSantaClara]);
    const rateMatch = url.match(/^\/api\/contracts\/([^/]+)\/rates$/);
    if (rateMatch && method === 'GET') return reply(rates[rateMatch[1]] ?? []);
    if (url.includes('/summary') && method === 'GET') return reply(summary);
    if (url === '/api/history' && method === 'GET') return reply([strayClosingRow]);
    if (url.startsWith('/api/history?') && method === 'GET') return reply([]);
    if (url.startsWith('/api/entries') && method === 'GET') return reply([]);
    if (url.startsWith('/api/equipments') && method === 'GET') return reply([]);
    if (url.startsWith('/api/closings') && method === 'GET') return reply([]);
    if (url === '/api/holidays' && method === 'GET') return reply([]);
    return reply({ error: 'not_found' }, 404);
  };
  return { fetchStub };
}

async function renderApp() {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(App))); });
  await settle();
  assert.equal(await until(() => Boolean(monthSelect(container))), true, 'the scope month control is rendered');
  return { container, root };
}
async function unmount(container, root) {
  await act(async () => { root.unmount(); });
  container.remove();
}
test.afterEach(() => { window.sessionStorage.clear(); window.localStorage.clear(); });

test('switching contract moves the month into the vigência, in both directions', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = appServer().fetchStub;
  setSession(session);
  const { container, root } = await renderApp();
  try {
    choose(monthSelect(container), '2026-05');
    await settle(2);
    assert.equal(monthSelect(container).value, '2026-05');
    choose(container.querySelector('#scope-contract'), 'ctA2');
    await settle(2);
    assert.equal(monthSelect(container).value, '2026-08', 'a month before the vigência moves to its first month');
    choose(container.querySelector('#scope-contract'), 'ctA1');
    await settle(2);
    assert.equal(monthSelect(container).value, '2026-08', 'a month already inside the wider contract is not moved');
    choose(monthSelect(container), '2026-12');
    await settle(2);
    choose(container.querySelector('#scope-contract'), 'ctA2');
    await settle(2);
    assert.equal(monthSelect(container).value, '2026-10', 'a month past the end moves back to the last month');
  } finally { await unmount(container, root); globalThis.fetch = original; }
});

test('switching client moves the month, and Visão geral, Lançamentos and Fechamento share it', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = appServer().fetchStub;
  setSession(session);
  const { container, root } = await renderApp();
  try {
    choose(monthSelect(container), '2026-05');
    await settle(2);
    choose(container.querySelector('#scope-client'), 'cliB');
    await settle(2);
    assert.equal(container.querySelector('#scope-contract').value, 'ctB', 'the client switch selects its contract');
    assert.equal(monthSelect(container).value, '2026-08', 'Visão geral: the month follows the Santa Clara contract');
    await click(navButton(container, 'Lançamentos'));
    assert.equal(await until(() => currentModule(container) === 'Lançamentos' && Boolean(monthSelect(container))), true, 'Lançamentos is open');
    assert.equal(monthSelect(container).value, '2026-08', 'Lançamentos: the same month, inside the vigência');
    await click(navButton(container, 'Fechamento'));
    assert.equal(await until(() => currentModule(container) === 'Fechamento' && Boolean(monthSelect(container))), true, 'Fechamento is open');
    assert.equal(monthSelect(container).value, '2026-08', 'Fechamento: the same month, inside the vigência');
  } finally { await unmount(container, root); globalThis.fetch = original; }
});

test('a stored scope whose month falls outside the contract is corrected on load', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = appServer().fetchStub;
  window.localStorage.setItem('rma.scope.op-1', JSON.stringify({ clientId: 'cliB', contractId: 'ctB', month: '2026-05' }));
  setSession(session);
  const { container, root } = await renderApp();
  try {
    assert.equal(container.querySelector('#scope-client').value, 'cliB', 'the stored client is restored');
    assert.equal(container.querySelector('#scope-contract').value, 'ctB', 'the stored contract is restored');
    assert.equal(monthSelect(container).value, '2026-08', 'the stored month is moved into the vigência without any manual step');
  } finally { await unmount(container, root); globalThis.fetch = original; }
});

test('opening a closing from Histórico keeps its explicit month, even outside the vigência', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = appServer().fetchStub;
  setSession(session);
  const { container, root } = await renderApp();
  try {
    await click(navButton(container, 'Histórico'));
    assert.equal(await until(() => Boolean(container.querySelector('[data-support-target="history-open-month"]'))), true, 'the closing row is listed');
    await click(container.querySelector('[data-support-target="history-open-month"]'));
    assert.equal(await until(() => currentModule(container) === 'Fechamento' && Boolean(monthSelect(container))), true, 'Fechamento opens on the chosen closing');
    assert.equal(monthSelect(container).value, '2026-05', 'the explicit month of the closing wins over the follow-the-contract rule');
  } finally { await unmount(container, root); globalThis.fetch = original; }
});
