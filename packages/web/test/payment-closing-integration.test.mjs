import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { localIsoDate } from '../src/api.js';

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
// The closing module is exercised through its public render tree: the host wiring, the real
// PaymentForm and the dialog provider, without importing any internal helper.
const bundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import Closing from './packages/web/src/modules/Closing.jsx'; export { createRoot, DialogProvider, Closing };",
    resolveDir: process.cwd(),
    sourcefile: 'payment-closing-integration-entry.jsx',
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
const { createRoot, DialogProvider, Closing } = module.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 8) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const reply = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const type = (input, value) => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
};
const choose = (select, value) => {
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(select, value);
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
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
const paymentForm = container => container.querySelector('#payment-amount')?.closest('form') ?? null;
const statusLabel = container => container.querySelector('[title^="Situação "]')?.textContent.trim() ?? '';

const summary = {
  totals: { normalMinutes: 60, extraMinutes: 0, specialMinutes: 0, totalMinutes: 60, amountCents: 20000 },
  breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', visits: [] }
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
const paidClosing = { ...baseClosing, state: 'PAID', paidAt: '2026-09-30T12:00:00.000Z', payerCnpj: '11222333000181', pixReference: 'PIX-9', paidAmountCents: 20000 };
const firstPayment = { id: 'pay-9', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-9', paidAt: '2026-09-30T12:00:00.000Z' };
const paidDetail = {
  ...baseDetail, ...paidClosing, payments: [firstPayment], previousPaymentId: 'pay-9',
  events: [...baseDetail.events, { action: 'PAYMENT', fromState: 'BILLED', toState: 'PAID', reason: null, createdAt: '2026-09-30T12:00:00.000Z' }]
};
const clientWithCnpj = { id: 'c1', name: 'Padaria Central', cnpj: '11222333000181' };

function scope(overrides = {}) {
  const events = { setClientId: [], setContractId: [], setMonth: [], selectScope: [], openModule: [] };
  const contracts = overrides.contracts ?? [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT', rates: [{ id: 'rate-1', contractId: 'ct1', effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31' }] }];
  const shared = {
    clients: [clientWithCnpj],
    contracts,
    visibleContracts: contracts,
    clientId: 'c1',
    contractId: 'ct1',
    month: '2026-09',
    setClientId: value => events.setClientId.push(value),
    setContractId: value => events.setContractId.push(value),
    setMonth: value => events.setMonth.push(value),
    selectScope: (client, contract) => events.selectScope.push([client, contract]),
    openModule: id => events.openModule.push(id),
    refreshScope: async () => {},
    ...overrides
  };
  return { shared, events };
}

function closingServer({ closings = [baseClosing], detail = baseDetail, detailReader } = {}) {
  const calls = [];
  let currentClosings = closings;
  let currentDetail = detail;
  let handler = async () => undefined;
  const fetchStub = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url, method, body });
    if (method === 'GET' && url.startsWith('/api/closings?')) return reply(currentClosings);
    if (method === 'GET' && url.endsWith('/summary')) return reply(summary);
    if (method === 'GET' && /^\/api\/closings\/[^/]+$/.test(url)) return detailReader?.() ?? reply(currentDetail);
    const custom = await handler({ url, method, body, calls });
    if (custom !== undefined) return custom;
    return reply({ error: 'not_found' }, 404);
  };
  return {
    calls,
    fetchStub,
    detailReads: () => calls.filter(call => call.method === 'GET' && /^\/api\/closings\/[^/]+$/.test(call.url)),
    writes: () => calls.filter(call => call.method !== 'GET'),
    on: next => { handler = next; },
    setClosings(value) { currentClosings = value; },
    setDetail(value) { currentDetail = value; }
  };
}

async function renderClosing(shared) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Closing, { shared }))); });
  await settle();
  return { container, root };
}

async function unmount(container, root) {
  await act(async () => { root.unmount(); });
  container.remove();
}

const fill = (container, { amount, payer, pix, note }) => {
  type(container.querySelector('#payment-amount'), amount);
  type(container.querySelector('#payment-payer-cnpj'), payer);
  type(container.querySelector('#payment-pix-reference'), pix);
  if (note !== undefined) type(container.querySelector('#payment-note'), note);
};

test('closing loads the payment detail and offers the manual form instead of the legacy paid action', async () => {
  const original = globalThis.fetch;
  const priorPayment = { id: 'pay-old', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-OLD', paidAt: '2026-09-01T10:00:00.000Z' };
  const server = closingServer({ detail: { ...baseDetail, payments: [priorPayment], previousPaymentId: 'pay-old' } });
  globalThis.fetch = server.fetchStub;
  const { shared } = scope();
  const { container, root } = await renderClosing(shared);
  try {
    assert.ok(paymentForm(container), 'a billed closing with a registered invoice and client CNPJ offers the manual payment form');
    assert.ok(server.detailReads().length >= 1, 'the closing detail is read before authorizing a payment');
    assert.equal(buttonByText(container, 'Marcar como pago'), undefined, 'the legacy BILLED → PAID action is retired');
    assert.equal(buttonByText(container, 'Marcar como faturado'), undefined, 'a billed closing has no further advance action');
    assert.match(container.textContent, /PIX-OLD/, 'the prior payment history is shown');
    assert.ok(container.querySelector('#payment-confirm-history'), 'a retained history demands explicit confirmation');
    assert.equal(container.querySelector('#payment-confirm-history').checked, false);
    assert.match(container.textContent, /11\.222\.333\/0001-81/, 'the client of the closing contract is loaded');
    assert.equal(server.writes().length, 0, 'loading and showing the form never writes');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a stale list row never authorizes payment when the durable detail is already paid', async () => {
  const server = closingServer({ closings: [baseClosing], detail: paidDetail });
  globalThis.fetch = server.fetchStub;
  const { shared } = scope();
  const { container, root } = await renderClosing(shared);
  try {
    assert.equal(container.querySelector('#payment-amount'), null, 'a paid closing never offers the payment form');
    assert.match(container.textContent, /Pagamento registrado/, 'the durable detail state is shown');
    assert.equal(container.textContent.includes('Registrar pagamento'), false);
  } finally { await unmount(container, root); globalThis.fetch = undefined; }
});

test('recording a payment posts the proof once and reflects PAID from a fresh detail read', async () => {
  const original = globalThis.fetch;
  const server = closingServer();
  let posts = 0;
  server.on(async ({ url, method }) => {
    if (url !== '/api/closings/closing-1/payment' || method !== 'POST') return undefined;
    posts += 1;
    server.setClosings([paidClosing]);
    server.setDetail(paidDetail);
    return reply({ id: 'closing-1', state: 'PAID', payment: firstPayment });
  });
  globalThis.fetch = server.fetchStub;
  const { shared } = scope();
  const { container, root } = await renderClosing(shared);
  try {
    const readsBefore = server.detailReads().length;
    fill(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-9', note: 'Comprovante' });
    await submit(paymentForm(container));
    await settle();
    assert.equal(posts, 1, 'the payment is posted exactly once');
    assert.deepEqual(server.writes().map(call => call.url), ['/api/closings/closing-1/payment'], 'no legacy transition is used to mark the closing paid');
    assert.deepEqual(server.writes()[0].body, { amountCents: 20000, paidAt: localIsoDate(), payerCnpj: '11222333000181', pixReference: 'PIX-9', note: 'Comprovante' });
    assert.ok(server.detailReads().length > readsBefore, 'the host refreshes the closing detail after the payment');
    assert.equal(statusLabel(container), 'Pago', 'the host reflects the paid state');
    assert.match(container.textContent, /Pagamento registrado/);
    assert.match(container.textContent, /PIX-9/);
    assert.equal(container.querySelector('#payment-amount'), null, 'a paid closing never offers another payment');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('an uncertain outcome is verified with a new closing read that updates the host detail', async () => {
  const original = globalThis.fetch;
  const server = closingServer();
  let posts = 0;
  server.on(async ({ url, method }) => {
    if (url !== '/api/closings/closing-1/payment' || method !== 'POST') return undefined;
    posts += 1;
    if (posts === 1) return reply({ error: 'bad_gateway' }, 502);
    return reply({ id: 'closing-1', state: 'PAID', payment: firstPayment });
  });
  globalThis.fetch = server.fetchStub;
  const { shared } = scope();
  const { container, root } = await renderClosing(shared);
  try {
    fill(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-9' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(posts, 1, 'an uncertain outcome is never retried automatically');
    assert.match(container.textContent, /Não foi possível confirmar se o pagamento foi registrado/);

    const readsBefore = server.detailReads().length;
    // The original request actually committed after losing its response.
    server.setClosings([paidClosing]);
    server.setDetail(paidDetail);
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.equal(server.detailReads().length, readsBefore + 1, 'verification performs a genuinely new closing detail read');
    assert.match(container.textContent, /Pagamento confirmado no servidor/);
    assert.equal(statusLabel(container), 'Pago', 'the fresh read updates the host detail state');
    assert.equal(posts, 1, 'verification never sends another payment');
    assert.equal(container.querySelector('#payment-amount'), null);
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a missing client CNPJ sends the operator to client editing', async () => {
  const original = globalThis.fetch;
  const server = closingServer();
  globalThis.fetch = server.fetchStub;
  const { shared, events } = scope({ clients: [{ id: 'c1', name: 'Padaria Central', cnpj: null }] });
  const { container, root } = await renderClosing(shared);
  try {
    assert.equal(container.querySelector('#payment-amount'), null, 'payment stays blocked without a valid client CNPJ');
    await click(buttonByText(container, 'Adicionar CNPJ do cliente'));
    assert.deepEqual(events.selectScope, [['c1', 'ct1']], 'the closing scope keeps the client and contract selected');
    assert.deepEqual(events.openModule, ['parameters'], 'the operator is taken to client editing');
    assert.equal(server.writes().length, 0, 'navigating to the CNPJ never writes a payment');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a pending payment blocks reopen and scope changes until it resolves', async () => {
  const original = globalThis.fetch;
  const server = closingServer();
  const pending = deferred();
  server.on(async ({ url, method }) => {
    if (url === '/api/closings/closing-1/payment' && method === 'POST') return pending.promise;
    if (url === '/api/closings/closing-1/reopen' && method === 'POST') return reply({ id: 'closing-1', state: 'DRAFT' });
    return undefined;
  });
  globalThis.fetch = server.fetchStub;
  const { shared, events } = scope();
  const { container, root } = await renderClosing(shared);
  try {
    fill(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-LOCK' });
    await submit(paymentForm(container));
    await settle(2);
    assert.equal(server.calls.filter(call => call.url.endsWith('/payment')).length, 1, 'the payment write is pending');

    const lockedScope = ['#scope-client', '#scope-contract', '#scope-month'].map(selector => container.querySelector(selector));
    for (const control of lockedScope) {
      assert.equal(control.disabled, true, `${control.id} is disabled while the payment form owns the closing`);
      assert.equal(control.getAttribute('aria-describedby'), 'closing-payment-locked', `${control.id} points at the payment lock notice`);
    }
    assert.equal(container.querySelector('#closing-payment-locked')?.getAttribute('role'), 'status', 'the lock notice is announced');
    choose(container.querySelector('#scope-month'), '2026-10');
    assert.deepEqual(events.setMonth, [], 'the month cannot change while the payment form owns the closing');
    const reopenButton = buttonByText(container, 'Reabrir');
    assert.equal(reopenButton.disabled, true, 'reopen is disabled while the payment is pending');
    type(reopenButton.closest('form').querySelector('input'), 'Corrigir horas');
    await submit(reopenButton.closest('form'));
    await settle(2);
    assert.equal(server.calls.filter(call => call.url.endsWith('/reopen')).length, 0, 'reopen never starts while the payment is pending');
    assert.equal(container.querySelector('#payment-amount').closest('form').querySelector('button[type="submit"]').disabled, true, 'a second payment cannot be submitted meanwhile');

    server.setClosings([paidClosing]);
    server.setDetail(paidDetail);
    await act(async () => { pending.resolve(reply({ id: 'closing-1', state: 'PAID', payment: firstPayment })); await tick(); });
    await settle();
    assert.equal(buttonByText(container, 'Reabrir').disabled, false, 'the closing is usable again once the payment is resolved');
    for (const control of lockedScope) {
      assert.equal(control.disabled, false, `${control.id} is enabled again after the payment resolves`);
      assert.equal(control.getAttribute('aria-describedby'), null, `${control.id} stops pointing at the removed lock notice`);
    }
    choose(container.querySelector('#scope-month'), '2026-10');
    assert.deepEqual(events.setMonth, ['2026-10'], 'scope changes work again after the payment resolves');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a reopened closing billed again accepts the next payment with the retained history', async () => {
  const original = globalThis.fetch;
  const server = closingServer();
  let row = { ...baseClosing };
  let detail = { ...baseDetail };
  let attempts = 0;
  const secondPayment = { id: 'pay-10', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-10', paidAt: '2026-10-02T10:00:00.000Z' };
  const billedAgain = () => {
    row = { ...row, state: 'BILLED' };
    detail = { ...detail, state: 'BILLED' };
    server.setClosings([row]);
    server.setDetail(detail);
  };
  server.on(async ({ url, method, body }) => {
    if (url === '/api/closings/closing-1/payment' && method === 'POST') {
      attempts += 1;
      if (attempts === 1) throw new TypeError('network down');
      row = { ...row, state: 'PAID', paidAt: secondPayment.paidAt, payerCnpj: secondPayment.payerCnpj, pixReference: secondPayment.pixReference, paidAmountCents: secondPayment.amountCents };
      detail = { ...detail, ...row, payments: [...detail.payments, secondPayment], previousPaymentId: secondPayment.id };
      server.setClosings([row]);
      server.setDetail(detail);
      return reply({ id: 'closing-1', state: 'PAID', payment: secondPayment });
    }
    if (url === '/api/closings/closing-1/reopen' && method === 'POST') {
      row = { ...paidClosing, state: 'DRAFT', paidAt: null, payerCnpj: null, pixReference: null, paidAmountCents: null };
      detail = { ...paidDetail, ...row };
      server.setClosings([row]);
      server.setDetail(detail);
      return reply({ id: 'closing-1', state: 'DRAFT' });
    }
    if (url === '/api/closings/closing-1/transition' && method === 'POST') {
      row = { ...row, state: body.to };
      detail = { ...detail, state: body.to };
      server.setClosings([row]);
      server.setDetail(detail);
      return reply({ id: 'closing-1', state: body.to });
    }
    return undefined;
  });
  globalThis.fetch = server.fetchStub;
  const { shared } = scope();
  const { container, root } = await renderClosing(shared);
  try {
    fill(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-9' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(attempts, 1);

    // The payment was recorded even though the response was lost.
    row = paidClosing;
    detail = paidDetail;
    server.setClosings([row]);
    server.setDetail(detail);
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.match(container.textContent, /Pagamento confirmado no servidor/);
    assert.equal(statusLabel(container), 'Pago');

    const reopenButton = buttonByText(container, 'Reabrir');
    type(reopenButton.closest('form').querySelector('input'), 'Corrigir horas');
    await submit(reopenButton.closest('form'));
    await settle();
    assert.equal(statusLabel(container), 'Rascunho', 'the confirmed payment does not block reopening the closing');

    await click(buttonByText(container, 'Enviar para conferência'));
    await settle();
    assert.equal(statusLabel(container), 'Enviado');

    await click(buttonByText(container, 'Marcar como faturado'));
    await settle();
    assert.equal(statusLabel(container), 'Faturado');
    assert.ok(paymentForm(container), 'the billed closing offers the next payment');
    assert.equal(container.querySelector('#payment-confirm-history').checked, false, 'the retained history needs a new confirmation');
    assert.match(container.textContent, /PIX-9/, 'the retained history is still shown');

    fill(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-10' });
    await click(container.querySelector('#payment-confirm-history'));
    await submit(paymentForm(container));
    await settle();
    assert.equal(attempts, 2);
    const second = server.writes().filter(call => call.url === '/api/closings/closing-1/payment')[1];
    assert.equal(second.body.previousPaymentId, 'pay-9', 'the confirmed history is sent as the previous payment');
    assert.equal(second.body.pixReference, 'PIX-10');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// R3-001: the list row is read before the closing detail, so a delayed detail read that started
// before a newer invoice save must never restore the superseded invoice fields.
test('a delayed initial detail read never restores the invoice fields of a newer save', async () => {
  const original = globalThis.fetch;
  const delayed = deferred();
  let firstRead = true;
  const server = closingServer({ detailReader: () => { if (!firstRead) return null; firstRead = false; return delayed.promise; } });
  server.on(async ({ url, method, body }) => {
    if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
    return reply({ invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-10-30', differenceCents: 5000, matchesTotal: false });
  });
  globalThis.fetch = server.fetchStub;
  const { shared } = scope();
  const { container, root } = await renderClosing(shared);
  try {
    assert.equal(server.detailReads().length, 1, 'the initial detail read is still in flight');
    type(container.querySelector('#invoice-number'), 'NF-2');
    type(container.querySelector('#invoice-total'), '250,00');
    await submit(container.querySelector('#invoice-number').closest('form'));
    await settle();
    assert.match(container.textContent, /NF-2/, 'the newer invoice is saved');
    assert.match(container.textContent, /250,00/);

    await act(async () => { delayed.resolve(reply(baseDetail)); await tick(); });
    await settle();
    assert.match(container.textContent, /NF-2/, 'a delayed read never restores the previous invoice number');
    assert.doesNotMatch(container.textContent, /NF-1/, 'the superseded invoice number never comes back');
    // The invoice authority is the closing value rendered by the form, not the document text: the
    // frozen snapshot total legitimately renders as R$ 200,00 in the difference line of a 250,00
    // invoice, so a document-wide "no 200,00" check would reject a correct screen.
    assert.equal(container.querySelector('#invoice-total').value, '250,00', 'the invoice form keeps the saved total');
    assert.equal(container.querySelector('#invoice-number').value, 'NF-2', 'the invoice form keeps the saved number');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// R3-001/R4-001: a detail read that started before the invoice save can complete while that save
// is still in flight and replace the closing row with the invoice the save is about to supersede.
// That read describes the same closing and scope, so the successful response must still be applied
// and the superseded invoice must never stay on screen as if it were the saved one.
test('a detail read completing during an in-flight invoice save never discards the saved invoice', async () => {
  const original = globalThis.fetch;
  const detailRead = deferred();
  const invoiceSave = deferred();
  const priorPayment = { id: 'pay-old', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-OLD', paidAt: '2026-09-20T10:00:00.000Z' };
  const durableDetail = { ...baseDetail, payments: [priorPayment], previousPaymentId: 'pay-old' };
  let firstRead = true;
  const server = closingServer({ detailReader: () => { if (!firstRead) return null; firstRead = false; return detailRead.promise; } });
  server.on(async ({ url, method }) => {
    if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
    return invoiceSave.promise;
  });
  globalThis.fetch = server.fetchStub;
  const { shared } = scope();
  const { container, root } = await renderClosing(shared);
  try {
    assert.equal(server.detailReads().length, 1, 'the initial detail read is still in flight');
    type(container.querySelector('#invoice-number'), 'NF-2');
    type(container.querySelector('#invoice-total'), '250,00');
    await submit(container.querySelector('#invoice-number').closest('form'));
    await settle(2);
    assert.equal(server.writes().filter(call => call.url.endsWith('/invoice')).length, 1, 'the invoice save is pending');

    // The read belongs to this closing and was started before the save: it is applied while the
    // save is still in flight, replacing the closing object of the module.
    await act(async () => { detailRead.resolve(reply(durableDetail)); await tick(); });
    await settle();
    assert.match(container.textContent, /PIX-OLD/, 'the in-flight read is applied to the same closing');

    await act(async () => { invoiceSave.resolve(reply({ invoiceNumber: 'NF-2', invoiceTotalCents: 25000, invoiceIssuedAt: '2026-09-30', dueDate: '2026-10-30', differenceCents: 5000, matchesTotal: false })); await tick(); });
    await settle();
    assert.match(container.textContent, /Fatura NF-2 · R\$\s250,00/, 'the successful save is applied even though a read replaced the closing row');
    assert.doesNotMatch(container.textContent, /NF-1/, 'the superseded invoice is never shown as the saved one');
    assert.equal(container.querySelector('#invoice-number').value, 'NF-2', 'the saved invoice fills the form');
    assert.equal(container.querySelector('#invoice-total').value, '250,00', 'the saved total fills the form');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// The identity that matters is the closing and its scope, never the object instance: a genuine
// scope change is another closing (or none) and its late invoice response is discarded entirely.
test('an invoice save response is discarded after a real scope change', async () => {
  const original = globalThis.fetch;
  const invoiceSave = deferred();
  const server = closingServer();
  server.on(async ({ url, method }) => {
    if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
    return invoiceSave.promise;
  });
  globalThis.fetch = server.fetchStub;
  const { shared } = scope();
  const { container, root } = await renderClosing(shared);
  try {
    type(container.querySelector('#invoice-number'), 'NF-2');
    type(container.querySelector('#invoice-total'), '250,00');
    await submit(container.querySelector('#invoice-number').closest('form'));
    await settle(2);
    assert.equal(server.writes().length, 1, 'the invoice save is pending');

    // A true scope change: another month without a closing replaces the module content.
    server.setClosings([]);
    server.setDetail(null);
    const otherScope = scope({ month: '2026-10' }).shared;
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Closing, { shared: otherScope }))); });
    await settle();
    assert.match(container.textContent, /Ainda não há fechamento para este mês/, 'the other scope has no closing');
    assert.equal(container.querySelector('#invoice-number'), null, 'the previous scope form is gone');

    await act(async () => { invoiceSave.resolve(reply({ invoiceNumber: 'NF-2', invoiceTotalCents: 25000, invoiceIssuedAt: '2026-09-30', dueDate: '2026-10-30', differenceCents: 5000, matchesTotal: false })); await tick(); });
    await settle();
    assert.equal(container.querySelector('#invoice-number'), null, 'the late response never recreates the previous scope form');
    assert.doesNotMatch(container.textContent, /NF-2/, 'the previous scope invoice never appears in the new scope');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});
