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
// The assisted wizard is exercised through its public render tree: the real dialog shell, the
// approved invoice/payment components and the API client. No internal helper is imported.
// `Closing` is bundled beside it because it is the other consumer of the invoice form: whatever
// the form says about a paid month must hold in both places.
const bundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import ClosingWizard from './packages/web/src/modules/wizards/ClosingWizard.jsx'; import Closing from './packages/web/src/modules/Closing.jsx'; export { createRoot, DialogProvider, ClosingWizard, Closing };",
    resolveDir: process.cwd(),
    sourcefile: 'payment-wizard-integration-entry.jsx',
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
const { createRoot, DialogProvider, ClosingWizard, Closing } = module.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 8) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const reply = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
// React flushes input events through the act queue: typing outside act leaves the update queued
// and the next awaited act cannot drain it, so every keystroke is dispatched inside act.
const type = (input, value) => {
  assert.ok(input, 'the input must exist before typing');
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
};
// Comparing a DOM node with assert.equal serialises the whole happy-dom graph (megabytes of output
// and minutes of CPU here) instead of failing fast. Describe the node and compare the description.
const assertAbsent = (element, message) => {
  assert.equal(element == null ? null : `<${element.tagName?.toLowerCase() ?? typeof element}>`, null, message);
};
const submit = async form => {
  assert.ok(form, 'form must exist');
  await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
};
const click = async element => {
  assert.ok(element, 'element must exist');
  await act(async () => { element.click(); await tick(); });
};
const escape = async () => { await act(async () => { document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick(); }); };
const clickBackdrop = async container => {
  const backdrop = container.querySelector('.dialog-backdrop');
  await act(async () => { backdrop.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true })); await tick(); });
};
const buttonByText = (container, text) => [...container.querySelectorAll('button')].find(button => button.textContent.trim() === text);
const paymentForm = container => container.querySelector('#payment-amount')?.closest('form') ?? null;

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
const client = { id: 'c1', name: 'Padaria Central', cnpj: '11222333000181' };
// A PAID closing that never had an external invoice registered. Repository evidence shows this row
// is reachable: the legacy migration seeds PAID closings with every paid_* column null and imports
// them as LEGACY_PAID evidence, and `mapClosing` exposes `state: 'PAID'` with `invoiceNumber: null`.
// Such a month is still a finished month, so it must never be told to register an invoice.
const paidWithoutInvoice = {
  ...baseClosing, state: 'PAID', invoiceNumber: null, invoiceTotalCents: null, invoiceIssuedAt: null, dueDate: null,
  differenceCents: null, matchesTotal: null, paidAt: '2026-09-30T12:00:00.000Z', paidAmountCents: null, payerCnpj: null, pixReference: null
};
const paidWithoutInvoiceDetail = {
  ...baseDetail, ...paidWithoutInvoice,
  payments: [{ id: 'pay-legacy', source: 'LEGACY_PAID', amountCents: 12345, payerCnpj: null, pixReference: 'LEGACY-PIX-1', paidAt: '2026-09-30T12:00:00.000Z', paidBy: 'legacy-user', note: 'Pagamento legado', invoiceNumber: null, invoiceTotalCents: null }],
  previousPaymentId: 'pay-legacy'
};

function scope(overrides = {}) {
  return {
    clients: [client],
    contracts: [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
    visibleContracts: [],
    clientId: 'c1',
    contractId: 'ct1',
    month: '2026-09',
    setClientId: () => {},
    setContractId: () => {},
    setMonth: () => {},
    selectScope: () => {},
    openModule: () => {},
    refreshScope: async () => {},
    refreshData: () => {},
    ...overrides
  };
}

function wizardServer({ closings = [baseClosing], detail = baseDetail, detailReader } = {}) {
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

async function renderWizard(shared) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const closes = [];
  const successes = [];
  await act(async () => {
    root.render(React.createElement(ClosingWizard, {
      shared,
      onClose: () => closes.push('close'),
      onSuccess: message => successes.push(message)
    }));
  });
  await settle();
  return { container, root, closes, successes };
}

const nextButton = container => container.querySelector('.wizard-actions .btn-primary');
// Step 1 is pre-filled from the shared scope; two activations reach the closing action step.
const reachClosingStep = async container => {
  await click(nextButton(container));
  await settle();
  assert.match(container.textContent, /Passo 2 de 3/);
  await click(nextButton(container));
  await settle();
  assert.match(container.textContent, /Passo 3 de 3/);
};
const fillInvoice = (container, { number, total }) => {
  type(container.querySelector('#invoice-number'), number);
  type(container.querySelector('#invoice-total'), total);
};
const fillPayment = (container, { amount, payer, pix }) => {
  type(container.querySelector('#payment-amount'), amount);
  type(container.querySelector('#payment-payer-cnpj'), payer);
  type(container.querySelector('#payment-pix-reference'), pix);
};

async function unmount(container, root) {
  await act(async () => { root.unmount(); });
  container.remove();
}

test('the billed step registers the external invoice and the manual payment instead of the legacy transition', async () => {
  const original = globalThis.fetch;
  const unbilled = { ...baseClosing, invoiceNumber: null, invoiceTotalCents: null, invoiceIssuedAt: null, dueDate: null, differenceCents: null, matchesTotal: null };
  const unbilledDetail = { ...baseDetail, invoiceNumber: null, invoiceTotalCents: null, invoiceIssuedAt: null, dueDate: null, differenceCents: null, matchesTotal: null };
  const server = wizardServer({ closings: [unbilled], detail: unbilledDetail });
  let saved = unbilled;
  server.on(async ({ url, method, body }) => {
    if (url === '/api/closings/closing-1/invoice' && method === 'PUT') {
      saved = { ...unbilled, invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-10-30', differenceCents: 0, matchesTotal: true };
      server.setClosings([saved]);
      server.setDetail({ ...unbilledDetail, ...saved });
      return reply({ invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-10-30', differenceCents: 0, matchesTotal: true });
    }
    if (url === '/api/closings/closing-1/payment' && method === 'POST') {
      const payment = { id: 'pay-1', source: 'MANUAL', amountCents: body.amountCents, payerCnpj: body.payerCnpj.replace(/\D/g, ''), pixReference: body.pixReference, paidAt: '2026-10-01T10:00:00.000Z' };
      const paid = { ...saved, state: 'PAID', paidAt: payment.paidAt, payerCnpj: payment.payerCnpj, pixReference: payment.pixReference, paidAmountCents: payment.amountCents };
      server.setClosings([paid]);
      server.setDetail({ ...unbilledDetail, ...paid, payments: [payment], previousPaymentId: payment.id });
      return reply({ id: 'closing-1', state: 'PAID', payment });
    }
    return undefined;
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    assertAbsent(buttonByText(container, 'Marcar como pago'), 'the legacy BILLED → PAID transition is retired');
    assertAbsent(container.querySelector('#payment-amount'), 'payment stays unavailable before the external invoice is registered');
    assert.ok(container.querySelector('#invoice-number'), 'the billed step offers the external invoice form');

    // The emission date is read before the save: a registered invoice replaces the input with the
    // saved summary, so the field no longer exists once the write completes.
    const issuedAt = container.querySelector('#invoice-issued-at').value;
    fillInvoice(container, { number: 'NF-77', total: '200.00' });
    await submit(container.querySelector('#invoice-number').closest('form'));
    await settle();
    assert.deepEqual(server.writes().map(call => call.url), ['/api/closings/closing-1/invoice'], 'the invoice is registered through the invoice endpoint');
    assert.deepEqual(server.writes()[0].body, { number: 'NF-77', totalCents: 20000, issuedAt });
    assert.ok(paymentForm(container), 'a registered invoice of the billed closing unlocks the manual payment');

    fillPayment(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-77' });
    await submit(paymentForm(container));
    await settle();
    assert.deepEqual(server.writes().map(call => call.url), ['/api/closings/closing-1/invoice', '/api/closings/closing-1/payment'], 'the payment is registered through the payment endpoint, never a transition');
    assert.deepEqual(server.writes()[1].body, { amountCents: 20000, paidAt: localIsoDate(), payerCnpj: '11222333000181', pixReference: 'PIX-77' });
    assert.match(container.textContent, /Pago/, 'the wizard reflects the paid state');
    assert.match(container.textContent, /Pagamento registrado/);
    assert.match(container.textContent, /PIX-77/);
    assertAbsent(buttonByText(container, 'Marcar como pago'), 'the legacy BILLED → PAID transition is retired');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a pending payment blocks every exit path of the wizard until it resolves', async () => {
  const original = globalThis.fetch;
  const pending = deferred();
  const server = wizardServer();
  server.on(async ({ url, method }) => {
    if (url === '/api/closings/closing-1/payment' && method === 'POST') return pending.promise;
    return undefined;
  });
  globalThis.fetch = server.fetchStub;
  const { container, root, closes } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    fillPayment(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-LOCK' });
    await submit(paymentForm(container));
    await settle(2);
    assert.equal(server.writes().length, 1, 'the payment write is pending');

    assert.equal(buttonByText(container, 'Cancelar').disabled, true, 'the wizard cannot be cancelled while the payment is pending');
    assert.equal(buttonByText(container, 'Voltar').disabled, true, 'the wizard cannot step back while the payment is pending');
    assertAbsent(nextButton(container), 'the wizard offers no next action while the payment owns the closing');
    assert.match(container.textContent, /pagamento pendente ou não confirmado/, 'the wizard explains why it cannot be left');

    await escape();
    assert.deepEqual(closes, [], 'Escape cannot close the wizard while the payment is pending');
    await clickBackdrop(container);
    assert.deepEqual(closes, [], 'the backdrop cannot close the wizard while the payment is pending');

    const payment = { id: 'pay-lock', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-LOCK', paidAt: '2026-10-01T10:00:00.000Z' };
    const paid = { ...baseClosing, state: 'PAID', paidAt: payment.paidAt, payerCnpj: payment.payerCnpj, pixReference: payment.pixReference, paidAmountCents: payment.amountCents };
    server.setClosings([paid]);
    server.setDetail({ ...baseDetail, ...paid, payments: [payment], previousPaymentId: payment.id });
    await act(async () => { pending.resolve(reply({ id: 'closing-1', state: 'PAID', payment })); await tick(); });
    await settle();

    assert.equal(buttonByText(container, 'Cancelar').disabled, false, 'the wizard is usable again once the payment is recorded');
    await escape();
    assert.deepEqual(closes, ['close'], 'Escape closes the wizard after the payment resolves');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('an ambiguous payment refused on resend leaves the wizard through a verified recovery action', async () => {
  const original = globalThis.fetch;
  const server = wizardServer();
  let posts = 0;
  server.on(async ({ url, method }) => {
    if (url !== '/api/closings/closing-1/payment' || method !== 'POST') return undefined;
    posts += 1;
    // The first attempt loses its response; the identical resend is refused deterministically.
    if (posts === 1) return reply({ error: 'bad_gateway' }, 502);
    return reply({ error: 'closing_busy', message: 'Fechamento ocupado. Tente novamente.' }, 409);
  });
  globalThis.fetch = server.fetchStub;
  const { container, root, closes } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    fillPayment(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-AMB' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(posts, 1, 'an uncertain outcome is never retried automatically');
    assert.match(container.textContent, /Não foi possível confirmar se o pagamento foi registrado/);
    assert.equal(buttonByText(container, 'Cancelar').disabled, true, 'the unresolved outcome keeps the wizard locked');

    const readsBefore = server.detailReads().length;
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.equal(server.detailReads().length, readsBefore + 1, 'verification performs a genuinely new detail read');
    assert.ok(buttonByText(container, 'Reenviar o mesmo pagamento'), 'only an identical resend remains after an inconclusive read');

    await click(buttonByText(container, 'Reenviar o mesmo pagamento'));
    await settle();
    assert.equal(posts, 2);
    assert.deepEqual(server.writes().filter(call => call.url.endsWith('/payment'))[1].body, server.writes().filter(call => call.url.endsWith('/payment'))[0].body, 'the resend repeats the identical payload');
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'a deterministic refusal is never resent blindly');
    assert.ok(buttonByText(container, 'Verificar situação agora'), 'the refusal can be verified on the server');
    assert.equal(buttonByText(container, 'Cancelar').disabled, true, 'the wizard stays locked until the refusal is verified');

    const readsAfterRefusal = server.detailReads().length;
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.equal(server.detailReads().length, readsAfterRefusal + 1);
    assert.ok(buttonByText(container, 'Liberar novo registro'), 'a verified refusal offers an explicit supported recovery action');
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'no blind resend is ever offered again');

    await click(buttonByText(container, 'Liberar novo registro'));
    await settle();
    assert.equal(container.querySelector('#payment-amount').value, '', 'the refused proof is not carried into the next attempt');
    assert.equal(container.querySelector('#payment-pix-reference').value, '');
    assert.equal(buttonByText(container, 'Cancelar').disabled, false, 'the verified recovery releases the wizard lock');
    assert.equal(posts, 2, 'the recovery never sends another payment by itself');
    await escape();
    assert.deepEqual(closes, ['close'], 'the operator can leave the wizard after the explicit recovery');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a delayed initial detail read never restores the invoice fields of a newer save', async () => {
  const original = globalThis.fetch;
  const delayed = deferred();
  let firstRead = true;
  const server = wizardServer({ detailReader: () => { if (!firstRead) return null; firstRead = false; return delayed.promise; } });
  server.on(async ({ url, method, body }) => {
    if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
    return reply({ invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-10-30', differenceCents: 5000, matchesTotal: false });
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    assert.equal(server.detailReads().length, 1, 'the step read of the detail is still in flight');

    fillInvoice(container, { number: 'NF-2', total: '250,00' });
    await submit(container.querySelector('#invoice-number').closest('form'));
    await settle();
    assert.match(container.textContent, /NF-2/, 'the newer invoice is saved');
    assert.match(container.textContent, /250,00/);

    // The delayed read started before the save and still carries the previous invoice.
    await act(async () => { delayed.resolve(reply(baseDetail)); await tick(); });
    await settle();
    assert.match(container.textContent, /NF-2/, 'a delayed read never restores the previous invoice number');
    assert.doesNotMatch(container.textContent, /NF-1/, 'the superseded invoice number never comes back');
    // The invoice authority is the closing value rendered by the form, not the document text: the
    // frozen snapshot total legitimately renders as R$ 200,00 in the difference line of a 250,00
    // invoice, so a document-wide "no 200,00" check would reject a correct screen.
    assert.equal(container.querySelector('#invoice-number').value, 'NF-2', 'the invoice form keeps the saved number');
    assert.equal(container.querySelector('#invoice-total').value, '250,00', 'the invoice form keeps the saved total');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('the draft and sent steps keep their transition actions without the payment panels', async () => {
  const original = globalThis.fetch;
  const sent = { ...baseClosing, state: 'SENT', invoiceNumber: null, invoiceTotalCents: null, invoiceIssuedAt: null, dueDate: null, differenceCents: null, matchesTotal: null };
  const server = wizardServer({ closings: [sent], detail: { ...baseDetail, state: 'SENT' } });
  server.on(async ({ url, method, body }) => {
    if (url === '/api/closings/closing-1/transition' && method === 'POST') return reply({ id: 'closing-1', state: body.to });
    return undefined;
  });
  globalThis.fetch = server.fetchStub;
  const { container, root, successes } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    assertAbsent(container.querySelector('#invoice-number'), 'a sent closing keeps the previous step content');
    assertAbsent(container.querySelector('#payment-amount'), 'a sent closing never offers the manual payment');
    await click(nextButton(container));
    await settle();
    assert.deepEqual(server.writes().map(call => call.url), ['/api/closings/closing-1/transition'], 'the sent step still uses the plain transition');
    assert.deepEqual(server.writes()[0].body, { to: 'BILLED' });
    assert.deepEqual(successes, ['Fechamento atualizado com sucesso.']);
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('the sent step without an external invoice blocks billing and shows why', async () => {
  const original = globalThis.fetch;
  const sent = { ...baseClosing, state: 'SENT', invoiceNumber: null, invoiceTotalCents: null, invoiceIssuedAt: null, dueDate: null, differenceCents: null, matchesTotal: null };
  const server = wizardServer({ closings: [sent], detail: { ...baseDetail, ...sent } });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    const next = nextButton(container);
    assert.equal(next.disabled, true, 'billing stays blocked until the external invoice is registered');
    assert.equal(next.getAttribute('aria-describedby'), 'wizard-invoice-difference');
    assert.equal(container.querySelector('#wizard-invoice-difference')?.textContent, 'Registre a fatura externa antes de marcar o fechamento como faturado.');
    assert.deepEqual(server.writes(), [], 'no transition is attempted while billing is blocked');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a client without a complete CNPJ sends the operator to Parameters before paying', async () => {
  const original = globalThis.fetch;
  const server = wizardServer();
  globalThis.fetch = server.fetchStub;
  const opened = [];
  const { container, root } = await renderWizard(scope({
    clients: [{ ...client, cnpj: null }],
    selectScope: (clientId, contractId) => opened.push([clientId, contractId]),
    openModule: id => opened.push(id)
  }));
  try {
    await reachClosingStep(container);
    assertAbsent(paymentForm(container), 'the payment stays blocked until the client CNPJ is complete');
    assert.match(container.textContent, /Complete o CNPJ do cliente/);
    await click(buttonByText(container, 'Adicionar CNPJ do cliente'));
    assert.deepEqual(opened, [['c1', 'ct1'], 'parameters'], 'the wizard scopes the client and opens the client registry');
    assert.deepEqual(server.writes(), [], 'completing the CNPJ never writes from the wizard');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// R3-001, observable side: the payment history of a superseded read is just as stale as its
// invoice, so the wizard drops the whole read and offers an explicit reload instead of seeding the
// payment panel from it.
test('a detail read superseded by a newer invoice save never seeds the payment panel', async () => {
  const original = globalThis.fetch;
  const delayed = deferred();
  let firstRead = true;
  const staleDetail = {
    ...baseDetail,
    payments: [{ id: 'pay-old', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-OLD', paidAt: '2026-09-20T10:00:00.000Z' }],
    previousPaymentId: 'pay-old'
  };
  const server = wizardServer({ detailReader: () => { if (!firstRead) return null; firstRead = false; return delayed.promise; } });
  server.on(async ({ url, method, body }) => {
    if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
    return reply({ invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-10-30', differenceCents: 0, matchesTotal: true });
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    fillInvoice(container, { number: 'NF-9', total: '200.00' });
    await submit(container.querySelector('#invoice-number').closest('form'));
    await settle();
    await act(async () => { delayed.resolve(reply(staleDetail)); await tick(); });
    await settle();
    assert.doesNotMatch(container.textContent, /PIX-OLD/, 'a read superseded by the invoice save never seeds the payment history');
    assertAbsent(paymentForm(container), 'the superseded read never authorizes the manual payment');
    assert.ok(buttonByText(container, 'Tentar carregar o pagamento novamente'), 'the operator gets an explicit reload instead of stale history');

    await click(buttonByText(container, 'Tentar carregar o pagamento novamente'));
    await settle();
    assert.ok(paymentForm(container), 'the explicit reload loads the current history of this closing');
    assert.doesNotMatch(container.textContent, /PIX-OLD/, 'the reload uses the server history, never the superseded read');
    assert.deepEqual(server.writes().map(call => call.url), ['/api/closings/closing-1/invoice'], 'reloading the history never writes');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// Durable state: the wizard reads the closing list before the closing detail, so a list row that
// still says BILLED must never offer the payment form for a closing the server already paid. This
// mirrors the closing module's stale-list-row test: the detail read is the authority for the
// closing fields, never the list row.
test('a stale list row never authorizes payment when the durable detail is already paid', async () => {
  const original = globalThis.fetch;
  const server = wizardServer({ closings: [baseClosing], detail: paidDetail });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    assert.ok(server.detailReads().length >= 1, 'the wizard reads the durable detail before authorizing a payment');
    assertAbsent(container.querySelector('#payment-amount'), 'a paid closing never offers the payment form');
    assert.match(container.textContent, /Pagamento registrado/, 'the durable detail state is shown');
    assert.doesNotMatch(container.textContent, /Registrar pagamento/, 'the stale billed row never authorizes a payment');
    assert.equal(server.writes().length, 0, 'rendering the paid closing never writes');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// R4-001: the client cannot prove that a refused attempt is terminal. The stale original may still
// commit after the refusal; the later read is the only authority, so the wizard must show PAID and
// never authorize another payment.
test('a stale original that commits after the refusal shows PAID and never authorizes another payment', async () => {
  const original = globalThis.fetch;
  const pix = 'PIX-STALE';
  const committed = {
    ...paidDetail,
    paidAt: '2026-10-01T10:00:00.000Z',
    payerCnpj: '11222333000181',
    pixReference: pix,
    paidAmountCents: 20000,
    payments: [{ id: 'pay-stale', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: pix, paidAt: '2026-10-01T10:00:00.000Z' }],
    previousPaymentId: 'pay-stale'
  };
  let reads = 0;
  // The first two reads still describe the billed closing without the payment: the original
  // request had not committed yet. The third read finds it, exactly like a refresh after the fact.
  const server = wizardServer({ detailReader: () => { reads += 1; return reply(reads < 3 ? baseDetail : committed); } });
  let posts = 0;
  server.on(async ({ url, method }) => {
    if (url !== '/api/closings/closing-1/payment' || method !== 'POST') return undefined;
    posts += 1;
    // The first attempt loses its response; the identical resend is refused deterministically.
    return posts === 1 ? reply({ error: 'bad_gateway' }, 502) : reply({ error: 'closing_busy', message: 'Fechamento ocupado. Tente novamente.' }, 409);
  });
  globalThis.fetch = server.fetchStub;
  const { container, root, closes } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    fillPayment(container, { amount: '200.00', payer: '11222333000181', pix });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(posts, 1, 'an uncertain outcome is never retried automatically');

    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.ok(buttonByText(container, 'Reenviar o mesmo pagamento'), 'the inconclusive read only allows the identical resend');
    await click(buttonByText(container, 'Reenviar o mesmo pagamento'));
    await settle();
    assert.equal(posts, 2);
    assertAbsent(buttonByText(container, 'Liberar novo registro'), 'the refusal is never released before a new verification');
    assert.match(container.textContent, /Situação atual: Faturado/, 'the wizard still shows the stale billed state');

    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.match(container.textContent, /Pagamento confirmado no servidor/, 'the later read finds the committed original');
    assert.match(container.textContent, /Situação atual: Pago/, 'the wizard shows the durable PAID state, never the stale row');
    assert.match(container.textContent, /Pagamento registrado/, 'the recorded payment of the closing is shown');
    assertAbsent(container.querySelector('#payment-amount'), 'a closing with a committed payment never offers another one');
    assertAbsent(buttonByText(container, 'Liberar novo registro'), 'a committed payment is never released for a new one');
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'the committed attempt is never resent');
    assert.equal(posts, 2, 'verifying the committed payment never sends another payment');
    assert.equal(buttonByText(container, 'Cancelar').disabled, false, 'the committed outcome releases the wizard lock');
    await escape();
    assert.deepEqual(closes, ['close'], 'the operator can leave the wizard once the payment is durable');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// The shell owns navigation, so the wizard must report its payment lock to the host exactly like
// the closing module does: a pending or uncertain payment blocks module, account and logout
// navigation outside the dialog, and the lock is released when the payment resolves.
test('the wizard reports its payment lock to the host navigation', async () => {
  const original = globalThis.fetch;
  const pending = deferred();
  const server = wizardServer();
  server.on(async ({ url, method }) => (url === '/api/closings/closing-1/payment' && method === 'POST' ? pending.promise : undefined));
  globalThis.fetch = server.fetchStub;
  const locks = [];
  const { container, root } = await renderWizard(scope({ onPaymentLock: locked => locks.push(locked) }));
  try {
    await reachClosingStep(container);
    assert.equal(locks.includes(true), false, 'loading the closing never takes the host navigation lock');
    fillPayment(container, { amount: '200.00', payer: '11222333000181', pix: 'PIX-HOST' });
    await submit(paymentForm(container));
    await settle(2);
    assert.equal(locks.at(-1), true, 'the pending payment takes the host navigation lock');

    const payment = { id: 'pay-host', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-HOST', paidAt: '2026-10-01T10:00:00.000Z' };
    const paid = { ...baseClosing, state: 'PAID', paidAt: payment.paidAt, payerCnpj: payment.payerCnpj, pixReference: payment.pixReference, paidAmountCents: payment.amountCents };
    server.setClosings([paid]);
    server.setDetail({ ...baseDetail, ...paid, payments: [payment], previousPaymentId: payment.id });
    await act(async () => { pending.resolve(reply({ id: 'closing-1', state: 'PAID', payment })); await tick(); });
    await settle();
    assert.equal(locks.at(-1), false, 'the resolved payment releases the host navigation lock');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// R3-001/R4-001: the step-3 detail read can complete while the invoice save is in flight and
// replace the wizard closing row. It is the same closing and scope, so the successful save must
// still be applied instead of leaving the superseded invoice on screen.
test('a detail read completing during an in-flight invoice save never discards the saved invoice', async () => {
  const original = globalThis.fetch;
  const detailRead = deferred();
  const invoiceSave = deferred();
  const priorPayment = { id: 'pay-old', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-OLD', paidAt: '2026-09-20T10:00:00.000Z' };
  const durableDetail = { ...baseDetail, payments: [priorPayment], previousPaymentId: 'pay-old' };
  let firstRead = true;
  const server = wizardServer({ detailReader: () => { if (!firstRead) return null; firstRead = false; return detailRead.promise; } });
  server.on(async ({ url, method }) => {
    if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
    return invoiceSave.promise;
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    assert.equal(server.detailReads().length, 1, 'the step read of the detail is still in flight');
    fillInvoice(container, { number: 'NF-2', total: '250,00' });
    await submit(container.querySelector('#invoice-number').closest('form'));
    await settle(2);
    assert.equal(server.writes().length, 1, 'the invoice save is pending');

    await act(async () => { detailRead.resolve(reply(durableDetail)); await tick(); });
    await settle();
    assert.match(container.textContent, /PIX-OLD/, 'the in-flight read is applied to the closing of the step');

    await act(async () => { invoiceSave.resolve(reply({ invoiceNumber: 'NF-2', invoiceTotalCents: 25000, invoiceIssuedAt: '2026-09-30', dueDate: '2026-10-30', differenceCents: 5000, matchesTotal: false })); await tick(); });
    await settle();
    assert.match(container.textContent, /Fatura NF-2 · R\$\s250,00/, 'the successful save is applied even though a read replaced the closing row');
    assert.doesNotMatch(container.textContent, /NF-1/, 'the superseded invoice is never shown as the saved one');
    assert.equal(container.querySelector('#invoice-number').value, 'NF-2', 'the saved invoice fills the form');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// H43: a month that is already paid is a finished month, not a pending "register the external
// invoice and then the manual payment" chore. The billed-step instruction must give way to an
// honest statement of the state, while the recorded invoice and payment stay readable and the
// wizard still offers no next action.
test('a paid month states that there is no next action instead of the generic registration steps', async () => {
  const original = globalThis.fetch;
  const server = wizardServer({ closings: [paidClosing], detail: paidDetail });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    assert.match(container.textContent, /Este mês já está pago\. Não há próxima ação\./, 'the paid month says the work is done');
    assert.doesNotMatch(container.textContent, /Registre a fatura externa e depois o pagamento manual recebido/, 'a paid month never asks for the registration steps again');
    // The durable records of the paid month stay visible and readonly.
    assert.match(container.textContent, /Fatura NF-1 · R\$\s200,00/, 'the recorded invoice is still readable');
    assert.match(container.textContent, /Pagamento registrado/, 'the recorded payment is still readable');
    assert.match(container.textContent, /PIX-9/);
    assertAbsent(container.querySelector('#invoice-number'), 'a paid invoice is never editable');
    assertAbsent(container.querySelector('#payment-amount'), 'a paid closing never offers another payment');
    assertAbsent(container.querySelector('.wizard-actions .btn-primary'), 'a paid month offers no next action');
    assertAbsent(buttonByText(container, 'Marcar como pago'), 'the retired transition never comes back for a paid month');
    assert.equal(server.writes().length, 0, 'reading a paid month never writes');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// A paid month that never had an external invoice registered still owes the operator no action. The
// legacy migration produces exactly this row, so the wizard must not fall back to the invoice
// registration instruction and its invoice panel must stay closed and read-only.
test('a paid month without a registered invoice still offers no action and no invoice form', async () => {
  const original = globalThis.fetch;
  const server = wizardServer({ closings: [paidWithoutInvoice], detail: paidWithoutInvoiceDetail });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    assert.match(container.textContent, /Este mês já está pago\. Não há próxima ação\./, 'a paid month without an invoice still says the work is done');
    assert.doesNotMatch(container.textContent, /Registre a fatura externa e depois o pagamento manual recebido/, 'the paid month never falls back to the registration steps');
    assert.doesNotMatch(container.textContent, /Registre o número, o total e a emissão da fatura externa/, 'the invoicing panel never asks for a registration that a paid closing refuses');
    assertAbsent(container.querySelector('#invoice-number'), 'a paid closing never offers editable invoice fields');
    assertAbsent(container.querySelector('#invoice-total'), 'a paid closing never offers an invoice total field');
    assertAbsent(buttonByText(container, 'Salvar fatura'), 'a paid closing never offers to save an invoice');
    assertAbsent(container.querySelector('.wizard-actions .btn-primary'), 'a paid month offers no next action');
    // The absent invoice is stated as missing evidence, not hidden: the readonly notice and the
    // recorded legacy payment stay readable.
    assert.match(container.textContent, /não pode ser alterada/, 'the immutable-invoice notice is kept');
    assert.match(container.textContent, /LEGACY-PIX-1/, 'the recorded legacy payment stays readable');
    assert.equal(server.writes().length, 0, 'reading a paid month never writes');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// The invoice form has a second consumer: the closing module. Whatever the paid month says about
// the missing invoice must hold there too, or the two screens would disagree on the same closing.
test('the closing module keeps a paid month without an invoice closed and without registration instructions', async () => {
  const original = globalThis.fetch;
  const server = wizardServer({ closings: [paidWithoutInvoice], detail: paidWithoutInvoiceDetail });
  globalThis.fetch = server.fetchStub;
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Closing, { shared: scope() }))); });
  await settle();
  try {
    assert.match(container.textContent, /Pago/, 'the closing module shows the durable paid state');
    assert.doesNotMatch(container.textContent, /Registre o número, o total e a emissão da fatura externa/, 'the closing module never asks a paid month for an invoice');
    assertAbsent(container.querySelector('#invoice-number'), 'the closing module never offers editable invoice fields for a paid closing');
    assertAbsent(buttonByText(container, 'Salvar fatura'), 'the closing module never offers to save an invoice for a paid closing');
    assert.match(container.textContent, /não pode ser alterada/, 'the immutable-invoice notice is kept');
    assert.doesNotMatch(container.textContent, /Registrar pagamento/, 'a paid closing never offers another payment');
    assert.equal(server.writes().length, 0, 'rendering a paid month never writes');
  } finally { await unmount(container, root); globalThis.fetch = original; }
});

// The paid statement belongs to the durable state, not to the list row the step happened to load:
// a stale BILLED row whose detail read says PAID must still state that there is no next action,
// and a genuinely billed month must keep the generic instruction it needs.
test('the paid month statement follows the durable detail and never replaces the billed instruction', async () => {
  const original = globalThis.fetch;
  try {
    // Same closing, stale list row: only the durable detail knows it is paid.
    const staleServer = wizardServer({ closings: [baseClosing], detail: paidDetail });
    globalThis.fetch = staleServer.fetchStub;
    const stale = await renderWizard(scope());
    try {
      await reachClosingStep(stale.container);
      assert.match(stale.container.textContent, /Este mês já está pago\. Não há próxima ação\./, 'the durable PAID state replaces the stale row instruction');
      assert.doesNotMatch(stale.container.textContent, /Registre a fatura externa e depois o pagamento manual recebido/, 'the stale row never keeps the pending instruction alive');
      assertAbsent(stale.container.querySelector('.wizard-actions .btn-primary'), 'a paid closing offers no next action');
    } finally { await unmount(stale.container, stale.root); }

    // A billed month still owes the work: the generic instruction must stay exactly as it was.
    const billedServer = wizardServer({ closings: [baseClosing], detail: baseDetail });
    globalThis.fetch = billedServer.fetchStub;
    const billed = await renderWizard(scope());
    try {
      await reachClosingStep(billed.container);
      assert.match(billed.container.textContent, /Registre a fatura externa e depois o pagamento manual recebido/, 'a billed month keeps its registration instruction');
      assert.doesNotMatch(billed.container.textContent, /já está pago/, 'a billed month never claims the month is paid');
      assert.ok(billed.container.querySelector('#invoice-number'), 'the billed month still offers the invoice form');
    } finally { await unmount(billed.container, billed.root); }
  } finally { globalThis.fetch = original; }
});

// The wizard identity is the closing of the selected contract and month, never the object
// instance: leaving the scope discards a late invoice response instead of writing it into the
// closing of another month.
test('an invoice save response is discarded after a real scope change', async () => {
  const original = globalThis.fetch;
  const invoiceSave = deferred();
  const server = wizardServer();
  server.on(async ({ url, method }) => {
    if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
    return invoiceSave.promise;
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderWizard(scope());
  try {
    await reachClosingStep(container);
    fillInvoice(container, { number: 'NF-2', total: '250,00' });
    await submit(container.querySelector('#invoice-number').closest('form'));
    await settle(2);
    assert.equal(server.writes().length, 1, 'the invoice save is pending');

    // The operator leaves the billed closing, changes the month and advances again: the previous
    // closing is gone from the step, so its late invoice response has no closing to update.
    await click(buttonByText(container, 'Voltar'));
    await settle();
    await click(buttonByText(container, 'Voltar'));
    await settle();
    assert.match(container.textContent, /Passo 1 de 3/);
    server.setClosings([]);
    server.setDetail(null);
    type(container.querySelector('#wizard-month'), '10/2026');
    await click(nextButton(container));
    await settle();
    await click(nextButton(container));
    await settle();
    assert.match(container.textContent, /Passo 3 de 3/);
    assert.match(container.textContent, /Ainda não existe fechamento para este mês/);
    assertAbsent(container.querySelector('#invoice-number'), 'the previous scope invoice form is gone');

    await act(async () => { invoiceSave.resolve(reply({ invoiceNumber: 'NF-2', invoiceTotalCents: 25000, invoiceIssuedAt: '2026-09-30', dueDate: '2026-10-30', differenceCents: 5000, matchesTotal: false })); await tick(); });
    await settle();
    assert.doesNotMatch(container.textContent, /NF-2/, 'the previous scope invoice never appears in the new scope');
    assertAbsent(container.querySelector('#invoice-number'), 'the late response never recreates the previous scope form');
    assert.equal(server.writes().length, 1, 'no other write is started by the discarded response');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// Reauditoria 17/12: same rule in the assisted wizard, whose SENT step has no invoice form.
// The shared difference panel is the one explanation there: smaller blocks «Marcar como
// faturado» with an accessible reason, equal and larger advance, and a larger invoice is
// the official document, never "abaixo do total apurado".
for (const { name, invoiceTotalCents, differenceCents } of [
  { name: 'smaller', invoiceTotalCents: 19900, differenceCents: -100 },
  { name: 'equal', invoiceTotalCents: 20000, differenceCents: 0 },
  { name: 'larger', invoiceTotalCents: 21000, differenceCents: 1000 }
]) {
  test(`a SENT closing whose external invoice is ${name} in the wizard`, async () => {
    const original = globalThis.fetch;
    const sent = { ...baseClosing, state: 'SENT', invoiceTotalCents, differenceCents, matchesTotal: differenceCents === 0 };
    const server = wizardServer({ closings: [sent], detail: { ...baseDetail, ...sent } });
    server.on(async ({ url, method, body }) => {
      if (url === '/api/closings/closing-1/transition' && method === 'POST') return reply({ id: 'closing-1', state: body.to });
      return undefined;
    });
    globalThis.fetch = server.fetchStub;
    const { container, root, successes } = await renderWizard(scope());
    try {
      await reachClosingStep(container);
      assertAbsent(container.querySelector('#invoice-number'), 'the SENT step still has no invoice form');
      const panels = container.querySelectorAll('#wizard-invoice-difference');
      assert.equal(panels.length, 1, 'the difference is explained in one panel, never duplicated');
      const panel = panels[0];
      const advance = nextButton(container);
      assert.equal(advance.textContent.trim(), 'Marcar como faturado');
      if (differenceCents < 0) {
        assert.match(panel.textContent, /Faltam R\$\s1,00/);
        assert.match(panel.textContent, /no módulo Fechamento/);
        assert.match(panel.textContent, /«Marcar como faturado» fica bloqueado/);
        assert.equal(advance.disabled, true, 'a smaller invoice never advances the closing');
        assert.equal(advance.getAttribute('aria-describedby'), 'wizard-invoice-difference', 'the disabled button keeps its accessible reason');
        await click(advance);
        await settle();
        assert.deepEqual(server.writes(), [], 'no transition is sent while money is missing');
        return;
      }
      if (differenceCents === 0) assert.match(panel.textContent, /Total da fatura confere com o total apurado do mês\./);
      else {
        assert.match(panel.textContent, /Diferença de R\$\s10,00 a maior/);
        assert.match(panel.textContent, /documento oficial deste fechamento e o valor a cobrar/);
        assert.match(panel.textContent, /você pode marcar como faturado/);
        assert.doesNotMatch(container.textContent, /abaixo do total apurado/i, 'a larger invoice is never called smaller');
      }
      assert.equal(advance.disabled, false, `a ${name} invoice lets the closing advance`);
      await click(advance);
      await settle();
      assert.deepEqual(server.writes().map(call => call.url), ['/api/closings/closing-1/transition']);
      assert.deepEqual(server.writes()[0].body, { to: 'BILLED' });
      assert.deepEqual(successes, ['Fechamento atualizado com sucesso.']);
    } finally { globalThis.fetch = original; await unmount(container, root); }
  });
}
