import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
// happy-dom does not implement Web Locks; model one exclusive origin lock.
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
// The application shell is exercised through its public render tree: the real sidebar, header and
// modules, the real API client and the dialog provider. No internal helper is imported.
const bundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import App from './packages/web/src/App.jsx'; import { paymentVerificationRequired, setSession, settlePaymentVerification } from './packages/web/src/api.js'; export { createRoot, DialogProvider, App, setSession, paymentVerificationRequired, settlePaymentVerification };",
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
const { createRoot, DialogProvider, App, setSession, paymentVerificationRequired, settlePaymentVerification } = module.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
// The escape requirement is session scoped on purpose, so it outlives a sign-out in the tab. Each
// test completes it through the public settlement path and starts from a clean tab session instead
// of inheriting the requirement of the previous one.
test.afterEach(() => { settlePaymentVerification(baseClosing.id); window.sessionStorage.clear(); window.localStorage.clear(); });
const settle = async (times = 10) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
// The shell and every lazy module are loaded through dynamic imports: a shared machine can take longer
// than a fixed number of ticks to resolve them. Waiting for the semantic element the human would use
// keeps the test deterministic without weakening anything it asserts.
const until = async (predicate, attempts = 400) => {
  for (let index = 0; index < attempts; index += 1) {
    if (predicate()) return true;
    await act(async () => { await tick(); });
  }
  return predicate();
};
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
const choose = (select, value) => {
  assert.ok(select, 'the select must exist before choosing');
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(select, value);
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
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
    if (url === '/api/auth/refresh' && method === 'POST') return state.refreshStatus ? reply({ error: 'unauthorized' }, state.refreshStatus) : reply({ ...session, refreshToken: 'rotated-refresh-token' });
    if (url === '/api/auth/login' && method === 'POST') return reply({ ...session, user });
    if (url === '/api/auth/me' && method === 'GET') return reply(user);
    if (url === '/api/auth/logout' && method === 'POST') return reply({ success: true });
    if (url === '/api/clients' && method === 'GET') return reply([client]);
    if (url === '/api/contracts' && method === 'GET') return reply([contract]);
    if (url === `/api/contracts/${contract.id}/rates` && method === 'GET') return reply([{ id: 'rate-1', contractId: contract.id, effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31' }]);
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
  // The scope control only exists once the authenticated lists are rendered; choosing before that
  // would be choosing into nothing.
  assert.equal(await until(() => Boolean(container.querySelector('#scope-month'))), true, 'the scope month control is rendered');
  choose(container.querySelector('#scope-month'), baseClosing.month);
  await settle(2);
  await click(navButton(container, 'Fechamento'));
  assert.equal(await until(() => Boolean(container.querySelector('#closing-title'))), true, 'the closing module is open');
  assert.equal(currentModule(container), 'Fechamento', 'the closing module is open');
}

// The operator signs back in with the real login screen of the same tab (never a route the test
// bypasses): the app restores its own scope and modules after a genuine session.
async function signIn(container) {
  assert.equal(await until(() => Boolean(container.querySelector('input[type="email"]'))), true, 'the login screen must be shown before signing back in');
  type(container.querySelector('input[type="email"]'), user.email);
  type(container.querySelector('input[type="password"]'), 'senha-de-teste');
  await submit(container.querySelector('form'));
  assert.equal(await until(() => Boolean(container.querySelector('nav[aria-label="Módulos"]'))), true, 'the signed-in shell is rendered');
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
    assertAbsent(buttonByText(container, 'Continuar navegando mesmo assim'), 'no escape is offered while nothing is pending');
    assertAbsent(buttonByText(container, 'Sair mesmo assim'), 'no sign-out escape is offered while nothing is pending');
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
    assertAbsent(buttonByText(container, 'Continuar navegando mesmo assim'), 'a resolved payment no longer offers the escape');
    assertAbsent(buttonByText(container, 'Sair mesmo assim'), 'a resolved payment no longer offers the sign-out escape');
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

// R4-001: the operator must always be able to leave the module. The escape is explicit, states
// that the attempt may still complete, never sends another payment, and leaves the closing out of
// reach until a genuinely new verification read.
test('an explicit navigation escape continues without sending another payment and requires a fresh verification on return', async () => {
  const original = globalThis.fetch;
  const server = appServer();
  globalThis.fetch = server.fetchStub;
  setSession(session);
  const { container, root } = await renderApp();
  try {
    await openClosing(container);
    fillPayment(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-ESCAPE' });
    await submit(paymentForm(container));
    await settle(2);
    assert.equal(server.paymentPosts().length, 1, 'the payment write is pending');

    const escape = buttonByText(container, 'Continuar navegando mesmo assim');
    assert.ok(escape, 'a pending payment offers an explicit navigation escape');
    await click(escape);
    await settle(2);
    const confirmation = container.querySelector('#app-dialog-message')?.textContent ?? '';
    assert.match(confirmation, /pode ainda ser concluído/i, 'the escape warns that the original attempt may still complete');
    assert.match(confirmation, /Nenhum novo pagamento/i, 'the escape states that no payment will be sent');
    await click(buttonByText(container, 'Confirmar'));
    await settle(2);

    await click(navButton(container, 'Minha conta'));
    await settle(2);
    assert.equal(currentModule(container), 'Minha conta', 'the sidebar proceeds after the explicit escape');
    assert.equal(server.paymentPosts().length, 1, 'the escape never sends another payment');

    await click(navButton(container, 'Fechamento'));
    await settle(4);
    assert.ok(container.querySelector('#closing-title'), 'the escaped closing loads from the server');
    assert.match(container.textContent, /Faturado/, 'the reload shows the unchanged server state');
    assert.doesNotMatch(container.textContent, /Pagamento registrado/);
    assertAbsent(paymentForm(container), 'the escaped closing stays non-submittable before a fresh verification');
    assert.match(container.textContent, /pode ainda ser conclu[íi]d[oa]/i, 'the returned form warns that the original attempt may still complete');
    const readsBefore = server.detailReads().length;
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle(4);
    assert.equal(server.detailReads().length, readsBefore + 1, 'a genuinely new server read is required');
    assert.equal(server.paymentPosts().length, 1, 'the verification never sends a payment');
    assert.ok(paymentForm(container), 'a usable fresh read resolves the escape gate');
    assert.match(container.textContent, /pode ainda ser conclu[íi]d[oa]/i, 'the verified unchanged state keeps warning that the attempt may still commit');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('an explicit sign-out escape ends the session without retrying the payment', async () => {
  const original = globalThis.fetch;
  const server = appServer();
  server.state.paymentMode = 'uncertain';
  globalThis.fetch = server.fetchStub;
  setSession(session);
  const { container, root } = await renderApp();
  try {
    await openClosing(container);
    fillPayment(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-SIGN-OUT' });
    await submit(paymentForm(container));
    await settle(4);
    assert.match(notice(container), /pagamento pendente ou não confirmado/i);

    const escape = buttonByText(container, 'Sair mesmo assim');
    assert.ok(escape, 'an uncertain outcome offers an explicit sign-out escape');
    await click(escape);
    await settle(2);
    const confirmation = container.querySelector('#app-dialog-message')?.textContent ?? '';
    assert.match(confirmation, /pode ainda ser concluído/i, 'the sign-out escape warns that the attempt may still complete');
    assert.match(confirmation, /exigência de verificação permanece ao sair/i, 'the warning explains that signing out preserves the requirement');
    await click(buttonByText(container, 'Confirmar'));
    await settle(4);

    assert.equal(server.logoutPosts().length, 1, 'the explicit escape performs the sign-out');
    assert.equal(server.paymentPosts().length, 1, 'the sign-out escape never retries the payment');

    const stored = JSON.stringify(window.sessionStorage);
    assert.match(stored, /closing-1/, 'the stored requirement names the closing');
    assert.match(stored, /pix-sign-out/, 'the PIX reference is stored normalized');
    assert.doesNotMatch(stored, /20000|200,00|200\.00/, 'the proof amount is never stored');
    assert.doesNotMatch(stored, /11222333000181|11\.222\.333/, 'the proof payer CNPJ is never stored');

    await signIn(container);
    await openClosing(container);
    await settle(4);
    assert.ok(container.querySelector('#closing-title'), 'the escaped closing opens again after signing back in');
    assertAbsent(paymentForm(container), 'the reopened closing is not submittable before a fresh verification');
    assert.match(container.textContent, /ainda não foi verificada/i, 'the escape requirement survived the sign-out');
    assert.match(container.textContent, /pode ainda ser conclu[ií]d[oa]/i, 'the gate warns that the original attempt may still complete');
    assert.equal(server.paymentPosts().length, 1, 'signing back in never resends the original payment');

    const readsBefore = server.detailReads().length;
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle(4);
    assert.ok(server.detailReads().length >= readsBefore + 1, 'the explicit verification reads the closing again');
    assert.equal(server.paymentPosts().length, 1, 'the verification never sends a payment');
    const form = paymentForm(container);
    assert.ok(form, 'the unchanged read allows a new form only after the explicit verification');
    assert.equal(container.querySelector('#payment-amount').value, '', 'the new payment starts from a blank amount');
    assert.equal(container.querySelector('#payment-payer-cnpj').value, '', 'the new payment starts from a blank payer');
    assert.equal(container.querySelector('#payment-pix-reference').value, '', 'the new payment starts from a blank reference');
    assert.match(container.textContent, /pode ainda ser conclu[ií]d[oa]/i, 'the original attempt may still complete after the read');
    assert.match(container.textContent, /um único pagamento por fechamento/i, 'the server keeps the single-payment authority');
    assert.equal(paymentVerificationRequired(baseClosing.id), false, 'the completed verification clears the requirement');
  } finally { window.sessionStorage.clear(); globalThis.fetch = original; await unmount(container, root); }
});

// The escape never keeps a private copy of the outcome: a later read that already shows the
// payment recorded ends the requirement without authorizing another payment.
