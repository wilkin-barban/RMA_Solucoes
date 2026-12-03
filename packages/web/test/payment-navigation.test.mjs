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
// The application shell is exercised through its public render tree: the real sidebar, header and
// modules, the real API client and the dialog provider. No internal helper is imported.
const bundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import App from './packages/web/src/App.jsx'; import { setSession } from './packages/web/src/api.js'; export { createRoot, DialogProvider, App, setSession };",
    resolveDir: process.cwd(),
    sourcefile: 'payment-navigation-entry.jsx',
    loader: 'jsx'
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  // Vite injects the public base at build time; the shell only uses it for the brand icon.
  define: { 'import.meta.env.BASE_URL': '"/app/"' },
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, App, setSession } = module.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 10) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const reply = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const type = (input, value) => {
  assert.ok(input, 'the input must exist before typing');
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
};
const submit = async form => {
  assert.ok(form, 'form must exist');
  await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
};
const click = async element => {
  assert.ok(element, 'element must exist');
  await act(async () => { element.click(); await tick(); });
};
const buttonByText = (container, text) => [...container.querySelectorAll('button')].find(button => button.textContent.trim() === text);
const navButton = (container, label) => [...container.querySelectorAll('nav[aria-label="Módulos"] button')].find(button => button.textContent.trim() === label);
const currentModule = container => container.querySelector('.rail-link[aria-current="page"]')?.textContent.trim() ?? '';
const notice = container => container.querySelector('.payment-navigation-notice')?.textContent ?? '';
const paymentForm = container => container.querySelector('#payment-amount')?.closest('form') ?? null;
// Comparing a DOM node with assert.equal serialises the whole happy-dom graph; describe it instead.
const assertAbsent = (element, message) => {
  assert.equal(element == null ? null : `<${element.tagName?.toLowerCase() ?? typeof element}>`, null, message);
};

const session = { accessToken: 'access-token', refreshToken: 'refresh-token', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() };
const user = { name: 'Ronaldo QA', email: 'qa@example.com' };
const client = { id: 'c1', name: 'Padaria Central', cnpj: '11222333000181' };
const contract = { id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' };
const summary = {
  totals: { normalMinutes: 60, extraMinutes: 0, specialMinutes: 0, totalMinutes: 60, amountCents: 20000 },
  breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', visits: [] },
  entries: [], state: 'BILLED', clientName: client.name
};
const baseClosing = {
  id: 'closing-1', contractId: 'ct1', month: '2026-09', state: 'BILLED',
  invoiceNumber: 'NF-1', invoiceTotalCents: 20000, invoiceIssuedAt: '2026-09-30', dueDate: '2026-10-30',
  differenceCents: 0, matchesTotal: true, paidAt: null, payerCnpj: null, pixReference: null, paidAmountCents: null
};
const baseDetail = {
  ...baseClosing, payments: [], previousPaymentId: null, paymentHistoryStatus: 'ok', pendingPaymentId: null, pendingPayment: null,
  events: [{ action: 'CREATE', fromState: null, toState: 'DRAFT', reason: null, createdAt: '2026-09-01T12:00:00.000Z' }]
};
const firstPayment = { id: 'pay-9', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-NAV', paidAt: '2026-09-30T12:00:00.000Z' };
const paidClosing = { ...baseClosing, state: 'PAID', paidAt: firstPayment.paidAt, payerCnpj: firstPayment.payerCnpj, pixReference: firstPayment.pixReference, paidAmountCents: 20000 };
const paidDetail = {
  ...baseDetail, ...paidClosing, payments: [firstPayment], previousPaymentId: 'pay-9',
  events: [...baseDetail.events, { action: 'PAYMENT', fromState: 'BILLED', toState: 'PAID', reason: null, createdAt: firstPayment.paidAt }]
};

// The API of the whole shell: session restore, scope lists, the closing module and its payment.
function appServer() {
  const calls = [];
  const state = {
    closings: [baseClosing],
    detail: baseDetail,
    paymentMode: 'pending',
    detailStatus: 0,
    refreshStatus: 0
  };
  const pendingPayment = deferred();
  const fetchStub = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url, method, body });
    if (url === '/api/auth/refresh' && method === 'POST') return state.refreshStatus ? reply({ error: 'unauthorized' }, state.refreshStatus) : reply(session);
    if (url === '/api/auth/me' && method === 'GET') return reply(user);
    if (url === '/api/auth/logout' && method === 'POST') return reply({ success: true });
    if (url === '/api/clients' && method === 'GET') return reply([client]);
    if (url === '/api/contracts' && method === 'GET') return reply([contract]);
    if (url.endsWith('/summary') && method === 'GET') return reply(summary);
    if (url.startsWith('/api/closings?') && method === 'GET') return reply(state.closings);
    if (url === `/api/closings/${baseClosing.id}` && method === 'GET') return state.detailStatus ? reply({ error: 'unauthorized' }, state.detailStatus) : reply(state.detail);
    if (url === `/api/closings/${baseClosing.id}/payment` && method === 'POST') {
      if (state.paymentMode === 'uncertain') return reply({ error: 'bad_gateway' }, 502);
      if (state.paymentMode === 'recorded') return reply({ id: baseClosing.id, state: 'PAID', payment: firstPayment });
      return pendingPayment.promise;
    }
    return reply({ error: 'not_found' }, 404);
  };
  return {
    calls,
    fetchStub,
    state,
    paymentPosts: () => calls.filter(call => call.url.endsWith('/payment') && call.method === 'POST'),
    logoutPosts: () => calls.filter(call => call.url === '/api/auth/logout'),
    detailReads: () => calls.filter(call => call.method === 'GET' && /^\/api\/closings\/[^/?]+$/.test(call.url)),
    // The original request commits after losing its response, exactly like a real retry window.
    recordPayment() {
      state.paymentMode = 'recorded';
      state.closings = [paidClosing];
      state.detail = paidDetail;
      return pendingPayment.resolve(reply({ id: baseClosing.id, state: 'PAID', payment: firstPayment }));
    }
  };
}

async function renderApp() {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(App))); });
  await settle();
  return { container, root };
}

async function unmount(container, root) {
  await act(async () => { root.unmount(); });
  container.remove();
}

// The closing module reads the month of the app scope: the fixture month is selected before the
// closing module is opened, so the test never depends on the real calendar month.
async function openClosing(container) {
  type(container.querySelector('#scope-month'), baseClosing.month);
  await settle(2);
  await click(navButton(container, 'Fechamento'));
  await settle();
  assert.equal(currentModule(container), 'Fechamento', 'the closing module is open');
  assert.ok(container.querySelector('#closing-title'));
}

function fillPayment(container, { amount, payer, pix }) {
  type(container.querySelector('#payment-amount'), amount);
  type(container.querySelector('#payment-payer-cnpj'), payer);
  type(container.querySelector('#payment-pix-reference'), pix);
}

test('a pending payment blocks module, account and logout navigation and shows a notice', async () => {
  const original = globalThis.fetch;
  const server = appServer();
  globalThis.fetch = server.fetchStub;
  setSession(session);
  const { container, root } = await renderApp();
  try {
    await openClosing(container);
    assert.ok(paymentForm(container), 'the billed closing offers the manual payment');
    fillPayment(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-NAV' });
    await submit(paymentForm(container));
    await settle(2);
    assert.equal(server.paymentPosts().length, 1, 'the payment write is pending');
    assert.match(notice(container), /pagamento pendente ou não confirmado/i, 'the app states why navigation is blocked');

    await click(navButton(container, 'Lançamentos'));
    await settle(2);
    assert.equal(currentModule(container), 'Fechamento', 'the sidebar cannot switch modules while the payment is pending');
    assert.ok(container.querySelector('#closing-title'), 'the closing module stays mounted');
    assertAbsent(container.querySelector('#entries-title'), 'the other module is never mounted');

    await click(container.querySelector('.account-trigger'));
    await settle(2);
    assert.equal(currentModule(container), 'Fechamento', 'the account module cannot be opened while the payment is pending');

    await click(buttonByText(container, 'Sair'));
    await settle(2);
    assert.equal(server.logoutPosts().length, 0, 'a user-initiated logout is blocked while the payment is pending');
    assertAbsent(container.querySelector('input[type="email"]'), 'the session stays open');
    assert.match(container.textContent, /Ronaldo QA/, 'the user stays signed in');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('an uncertain payment outcome blocks navigation until the situation is resolved', async () => {
  const original = globalThis.fetch;
  const server = appServer();
  server.state.paymentMode = 'uncertain';
  globalThis.fetch = server.fetchStub;
  setSession(session);
  const { container, root } = await renderApp();
  try {
    await openClosing(container);
    fillPayment(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-UNCERTAIN' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(server.paymentPosts().length, 1, 'an uncertain outcome is never retried automatically');
    assert.match(container.textContent, /Não foi possível confirmar se o pagamento foi registrado/);
    assert.match(notice(container), /pagamento pendente ou não confirmado/i, 'the unresolved outcome is announced');

    await click(navButton(container, 'Visão geral'));
    await settle(2);
    assert.equal(currentModule(container), 'Fechamento', 'the sidebar cannot leave the closing while the outcome is unresolved');
    await click(container.querySelector('.account-trigger'));
    await settle(2);
    assert.equal(currentModule(container), 'Fechamento', 'the account module cannot be opened while the outcome is unresolved');
    await click(buttonByText(container, 'Sair'));
    await settle(2);
    assert.equal(server.logoutPosts().length, 0, 'a user-initiated logout is blocked while the outcome is unresolved');
    assertAbsent(container.querySelector('input[type="email"]'), 'the session stays closed');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('navigation works again once the pending payment is resolved', async () => {
  const original = globalThis.fetch;
  const server = appServer();
  globalThis.fetch = server.fetchStub;
  setSession(session);
  const { container, root } = await renderApp();
  try {
    await openClosing(container);
    fillPayment(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-NAV' });
    await submit(paymentForm(container));
    await settle(2);
    await click(navButton(container, 'Lançamentos'));
    await settle(2);
    assert.equal(currentModule(container), 'Fechamento', 'the module is still locked while the payment is pending');

    server.recordPayment();
    await settle();
    assert.match(container.textContent, /Pagamento registrado/, 'the payment is recorded before navigation is allowed again');
    assert.equal(notice(container), '', 'the notice disappears with the lock');
    await click(navButton(container, 'Lançamentos'));
    await settle(2);
    assert.equal(currentModule(container), 'Lançamentos', 'the sidebar works again once the payment is resolved');
    assert.equal(container.querySelector('#closing-title'), null, 'the closing module is replaced');
    await click(container.querySelector('.account-trigger'));
    await settle(2);
    assert.equal(currentModule(container), 'Minha conta', 'the account module is reachable again');
    assert.equal(server.logoutPosts().length, 0);
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// The lock only guards navigation the human starts: the automatic session-expiry/401 path must
// keep ending the session, otherwise a stale token would trap the operator inside the module.
test('an automatic 401 sign-out is never blocked by the payment lock', async () => {
  const original = globalThis.fetch;
  const server = appServer();
  server.state.paymentMode = 'uncertain';
  globalThis.fetch = server.fetchStub;
  setSession(session);
  const { container, root } = await renderApp();
  try {
    await openClosing(container);
    fillPayment(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-EXPIRED' });
    await submit(paymentForm(container));
    await settle(4);
    assert.match(notice(container), /pagamento pendente ou não confirmado/i, 'the payment lock is active');

    server.state.detailStatus = 401;
    server.state.refreshStatus = 401;
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle(4);
    assert.ok(server.detailReads().length >= 2, 'the verification reads the closing detail before the session expires');
    assert.ok(container.querySelector('input[type="email"]'), 'the expired session ends with the login screen despite the lock');
    assert.equal(server.logoutPosts().length, 0, 'an expired session is never a user-initiated logout request');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});
