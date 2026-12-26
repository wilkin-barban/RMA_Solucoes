import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { api } from '../src/api.js';
import { brl } from '../src/format.js';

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
const bundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import Closing from './packages/web/src/modules/Closing.jsx'; import { helpTopics } from './packages/web/src/components/HelpDialog.jsx'; export { createRoot, DialogProvider, Closing, helpTopics };",
    resolveDir: process.cwd(),
    sourcefile: 'invoice-interactions-entry.jsx',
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
const settle = async (times = 6) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const type = (input, value) => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
};
const reply = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const submit = async form => {
  assert.ok(form, 'form must exist');
  await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
};
const click = async element => {
  assert.ok(element, 'element must exist');
  await act(async () => { element.click(); await tick(); });
};
const buttonByText = (container, text) => [...container.querySelectorAll('button')].find(button => button.textContent.trim() === text);
const invoiceForm = container => container.querySelector('#invoice-number')?.closest('form') ?? null;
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
const withoutInvoice = {
  ...baseClosing, invoiceNumber: null, invoiceTotalCents: null, invoiceIssuedAt: null, dueDate: null,
  differenceCents: null, matchesTotal: null
};
const baseDetail = {
  ...baseClosing, payments: [], previousPaymentId: null, paymentHistoryStatus: 'ok', pendingPaymentId: null, pendingPayment: null,
  events: [{ action: 'CREATE', fromState: null, toState: 'DRAFT', reason: null, createdAt: '2026-09-01T12:00:00.000Z' }]
};
const sharedScope = (overrides = {}) => ({
  clients: [{ id: 'c1', name: 'Padaria Central', cnpj: '11222333000181' }],
  contracts: [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
  visibleContracts: [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
  clientId: 'c1',
  contractId: 'ct1',
  month: '2026-09',
  setClientId() {},
  setContractId() {},
  setMonth() {},
  refreshScope: async () => {},
  selectScope() {},
  openModule() {},
  ...overrides
});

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

async function rerenderClosing(root, shared) {
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Closing, { shared }))); });
  await settle();
}

async function renderClosingStrict(shared) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(DialogProvider, null, React.createElement(Closing, { shared })))); });
  await settle();
  return { container, root };
}

const detailFor = closing => ({
  ...closing, payments: [], previousPaymentId: null, paymentHistoryStatus: 'ok', pendingPaymentId: null, pendingPayment: null,
  events: [{ action: 'CREATE', fromState: null, toState: 'DRAFT', reason: null, createdAt: '2026-09-01T12:00:00.000Z' }]
});

function closingFetch({ closings = [baseClosing], detail = baseDetail, post, put } = {}) {
  const calls = [];
  let currentClosings = closings;
  let currentDetail = detail;
  const fetchStub = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url, method, body });
    if (url === '/api/closings?contractId=ct1' || url === '/api/closings') return reply(currentClosings);
    if (url.endsWith('/summary')) return reply(summary);
    if (url === '/api/closings/closing-1' && method === 'GET') return reply(currentDetail);
    if (post) {
      const result = await post({ url, method, body, calls });
      if (result !== undefined) return result;
    }
    if (put) {
      const result = await put({ url, method, body, calls });
      if (result !== undefined) return result;
    }
    return reply({ error: 'not_found' }, 404);
  };
  return {
    calls,
    fetchStub,
    setClosings(value) { currentClosings = value; },
    setDetail(value) { currentDetail = value; }
  };
}

test('history labels invoice events with actors without state chips', async () => {
  const originalFetch = globalThis.fetch;
  const server = closingFetch({ detail: { ...baseDetail, events: [
    ...baseDetail.events,
    { action: 'INVOICE_REGISTERED', toState: 'BILLED', actorName: 'operador@example.com', createdAt: '2026-09-02T12:00:00.000Z' },
    { action: 'INVOICE_CORRECTED', toState: 'BILLED', actorName: 'operador@example.com', createdAt: '2026-09-03T12:00:00.000Z' }
  ] } });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    const events = [...container.querySelectorAll('.history-event')];
    assert.match(events[0].textContent, /Rascunho criado/);
    assert.ok(events[0].querySelector('.history-transition'));
    assert.match(events[1].textContent, /Fatura registrada/);
    assert.match(events[2].textContent, /Fatura corrigida/);
    for (const event of events.slice(1)) { assert.match(event.textContent, /operador@example.com/); assert.equal(event.querySelector('.history-transition'), null); assert.ok(event.querySelector('time')); }
  } finally { await unmount(container, root); globalThis.fetch = originalFetch; }
});

for (const state of ['PAID', 'DRAFT']) {
  test(`post-invoice history refresh reconciles a concurrent ${state} state`, async () => {
    const originalFetch = globalThis.fetch;
    const server = closingFetch({
      closings: [withoutInvoice], detail: detailFor(withoutInvoice),
      put: ({ url, method, body }) => {
        if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
        const saved = { invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-10-30', differenceCents: 0, matchesTotal: true };
        server.setDetail(detailFor(state === 'PAID' ? { ...withoutInvoice, ...saved, state, paidAt: '2026-10-01T12:00:00.000Z', paidAmountCents: 20000 } : { ...withoutInvoice, state }));
        return reply(saved);
      }
    });
    globalThis.fetch = server.fetchStub;
    const { container, root } = await renderClosing(sharedScope());
    try {
      type(container.querySelector('#invoice-number'), 'NF-RACE');
      type(container.querySelector('#invoice-total'), '200,00');
      await submit(invoiceForm(container));
      await settle();
      assert.equal(server.calls.filter(call => call.url === '/api/closings/closing-1' && call.method === 'GET').length, 2);
      assert.ok(!invoiceForm(container), 'the fresh state must disable invoice editing');
      assert.ok(!paymentForm(container), 'the fresh state must not allow another payment');
      if (state === 'PAID') assert.match(container.textContent, /não pode ser alterada/i);
      else assert.match(container.textContent, /O fechamento está em rascunho/);
    } finally { await unmount(container, root); globalThis.fetch = originalFetch; }
  });
}

test('a delayed post-invoice refresh cannot overwrite a newer invoice save', async () => {
  const originalFetch = globalThis.fetch;
  let releaseOldDetail;
  const oldDetail = new Promise(resolve => { releaseOldDetail = resolve; });
  let reads = 0;
  let latest = withoutInvoice;
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url === '/api/closings?contractId=ct1') return reply([withoutInvoice]);
    if (url.endsWith('/summary')) return reply(summary);
    if (url === '/api/closings/closing-1' && method === 'GET') {
      reads += 1;
      if (reads === 2) return oldDetail;
      return reply(detailFor(latest));
    }
    if (url === '/api/closings/closing-1/invoice' && method === 'PUT') {
      const body = JSON.parse(options.body);
      const saved = { invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-10-30', differenceCents: body.totalCents - 20000, matchesTotal: body.totalCents === 20000 };
      latest = { ...withoutInvoice, ...saved };
      return reply(saved);
    }
    return reply({ error: 'not_found' }, 404);
  };
  const { container, root } = await renderClosing(sharedScope());
  try {
    type(container.querySelector('#invoice-number'), 'NF-OLD');
    type(container.querySelector('#invoice-total'), '200,00');
    await submit(invoiceForm(container));
    await settle();
    assert.equal(reads, 2);
    type(container.querySelector('#invoice-number'), 'NF-NEW');
    await submit(invoiceForm(container));
    await settle();
    assert.equal(reads, 3);
    await act(async () => { releaseOldDetail(reply(detailFor({ ...withoutInvoice, state: 'DRAFT' }))); await tick(); });
    await settle();
    assert.match(container.textContent, /Fatura NF-NEW/);
    assert.equal(container.querySelector('#invoice-number').value, 'NF-NEW');
    assert.doesNotMatch(container.textContent, /O fechamento está em rascunho/);
  } finally { await unmount(container, root); globalThis.fetch = originalFetch; }
});

test('invoice helpers use the PUT contract, strict cents and the local calendar date', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method, body: options.body ? JSON.parse(options.body) : null });
    return reply({});
  };
  try {
    await api.registerInvoice('closing-1', { number: 'NF-1', totalCents: 20000, issuedAt: '2026-09-30' });
    assert.deepEqual(calls, [{
      url: '/api/closings/closing-1/invoice',
      method: 'PUT',
      body: { number: 'NF-1', totalCents: 20000, issuedAt: '2026-09-30' }
    }]);
  } finally { globalThis.fetch = original; }

  const { parseAmountCents, localIsoDate, parameterError } = await import('../src/api.js');
  assert.equal(parseAmountCents('200.00'), 20000);
  assert.equal(parseAmountCents('200,00'), 20000);
  assert.equal(parseAmountCents('200'), 20000);
  assert.equal(parseAmountCents('0.01'), 1);
  for (const invalid of ['', '  ', 'abc', '-1', '-1.00', '1e3', '1.2.3', '200.999', '0.001', '.', ',', 'Infinity', 'NaN', '1 000']) {
    assert.equal(parseAmountCents(invalid), null, `expected ${JSON.stringify(invalid)} to be rejected`);
  }
  assert.equal(localIsoDate(new Date(2026, 8, 30, 23, 30)), '2026-09-30', 'the emission date must never be shifted by UTC');
  assert.equal(localIsoDate(new Date(2026, 0, 1, 0, 15)), '2026-01-01');
  assert.match(parameterError(new Error('closing_not_frozen')), /enviado para conferência/i);
  assert.match(parameterError(new Error('paid_closing_immutable')), /não pode ser alterada/i);
  assert.match(parameterError(new Error('invalid_payment_term')), /prazo de pagamento/i);
  assert.match(parameterError(new Error('invalid_closing_snapshot')), /congelado/i);
  assert.match(parameterError(new Error('closing_busy')), /outra operação/i);
});

test('closing registers the external invoice with number, exact total and local emission date', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({
    closings: [withoutInvoice],
    detail: { ...baseDetail, ...withoutInvoice },
    put: ({ url, method, body }) => {
      if (url === '/api/closings/closing-1/invoice' && method === 'PUT') {
        const saved = { invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-10-30', differenceCents: 0, matchesTotal: true };
        server.setClosings([{ ...withoutInvoice, ...saved }]);
        server.setDetail({ ...baseDetail, ...withoutInvoice, ...saved });
        return reply(saved);
      }
      return undefined;
    }
  });
  globalThis.fetch = server.fetchStub;
  const { localIsoDate } = await import('../src/api.js');
  const { container, root } = await renderClosing(sharedScope());
  try {
    assert.ok(container.querySelector('#invoice-number'), 'the invoice number field must exist');
    assert.ok(container.querySelector('#invoice-total'), 'the invoice total field must exist');
    assert.ok(container.querySelector('#invoice-issued-at'), 'the invoice emission date field must exist');
    assert.equal(container.querySelector('#invoice-issued-at').value, localIsoDate(), 'the emission date must default to the local calendar date');
    assert.equal(container.querySelector('#invoice-number').value, '');
    assert.equal(container.querySelector('#invoice-total').value, '');
    assert.match(container.textContent, /Registre o número, o total e a emissão da fatura externa/i);
    assert.equal(container.querySelector('#payment-amount'), null, 'this slice must not offer the payment form');

    type(container.querySelector('#invoice-number'), ' NF-7 ');
    type(container.querySelector('#invoice-total'), '200,00');
    type(container.querySelector('#invoice-issued-at'), '2026-09-30');
    await submit(invoiceForm(container));
    await settle();

    const invoiceCalls = server.calls.filter(call => call.url === '/api/closings/closing-1/invoice');
    assert.equal(invoiceCalls.length, 1, 'the invoice must be sent once');
    assert.deepEqual(invoiceCalls[0].body, { number: 'NF-7', totalCents: 20000, issuedAt: '2026-09-30' });
    assert.match(container.textContent, /Fatura NF-7/);
    assert.ok(container.textContent.includes(brl(20000)), 'the registered invoice total must be shown');
    assert.match(container.textContent, /emitida em 30\/09\/2026/);
    assert.match(container.textContent, /vencimento 30\/10\/2026/);
    assert.match(container.textContent, /Total da fatura confere com o total apurado do mês\./);
    assert.equal(container.querySelector('#invoice-number').value, 'NF-7', 'the form stays prefilled for corrections');
    assert.equal(container.querySelector('#invoice-total').value, '200,00');
    assert.ok(paymentForm(container), 'a billed closing with a registered invoice and client CNPJ offers the manual payment form');
    assert.equal(container.querySelector('#payment-amount').value, '', 'the received amount is never prefilled');
    assert.equal(container.querySelector('#payment-payer-cnpj').value, '', 'the payer CNPJ is never prefilled');
    assert.equal(container.querySelector('#payment-pix-reference').value, '', 'the PIX reference is never prefilled');
    assert.equal(container.querySelector('#payment-confirm-history'), null, 'there is no history to confirm');
    assert.equal(server.calls.filter(call => call.method === 'POST').length, 0, 'showing the payment form never submits a payment');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('invoice registration rejects incomplete or fractionary entries locally', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({ closings: [withoutInvoice], detail: { ...baseDetail, ...withoutInvoice } });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    await submit(invoiceForm(container));
    assert.match(container.textContent, /Informe o número da fatura externa\./);

    type(container.querySelector('#invoice-number'), 'NF-9');
    await submit(invoiceForm(container));
    assert.match(container.textContent, /Informe o total da fatura em reais, com até duas casas decimais\./);

    type(container.querySelector('#invoice-total'), '200,999');
    await submit(invoiceForm(container));
    assert.match(container.textContent, /até duas casas decimais/i);

    type(container.querySelector('#invoice-total'), 'infinito');
    await submit(invoiceForm(container));
    assert.match(container.textContent, /até duas casas decimais/i);

    type(container.querySelector('#invoice-total'), '200,00');
    type(container.querySelector('#invoice-issued-at'), '');
    await submit(invoiceForm(container));
    assert.match(container.textContent, /Informe a data de emissão da fatura\./);

    assert.equal(server.calls.filter(call => call.url === '/api/closings/closing-1/invoice').length, 0, 'invalid entries must not reach the API');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('closing shows the difference between the external invoice and the frozen total', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({
    closings: [{ ...baseClosing, invoiceTotalCents: 18500, differenceCents: -1500, matchesTotal: false }],
    detail: { ...baseDetail, invoiceTotalCents: 18500, differenceCents: -1500, matchesTotal: false }
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    assert.match(container.textContent, /Faltam R\$\s15,00/i);
    assert.ok(container.textContent.includes(brl(18500)), 'the external invoice total must be shown');
    assert.ok(container.textContent.includes(brl(20000)), 'the frozen total must be shown for comparison');
    assert.doesNotMatch(container.textContent, /confere com o total apurado/i);
    assert.equal(container.querySelector('#invoice-number').value, 'NF-1', 'the registered invoice stays editable before payment');
    assert.equal(container.querySelector('#invoice-total').value, '185,00');
    assert.match(container.textContent, /não pode ser marcado como faturado nem pago/i, 'the block is explained, not only the difference');
    assert.equal(container.querySelector('#payment-amount'), null, 'no payment form while the invoice differs');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a registered invoice can be corrected before payment and the difference is recalculated', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({
    closings: [{ ...baseClosing, invoiceTotalCents: 18500, differenceCents: -1500, matchesTotal: false }],
    detail: { ...baseDetail, invoiceTotalCents: 18500, differenceCents: -1500, matchesTotal: false },
    put: ({ url, method, body }) => {
      if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
      const saved = { invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-10-30', differenceCents: body.totalCents - 20000, matchesTotal: body.totalCents === 20000 };
      server.setClosings([{ ...baseClosing, ...saved }]);
      return reply(saved);
    }
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    type(container.querySelector('#invoice-total'), '200,00');
    await submit(invoiceForm(container));
    await settle();
    const invoiceCalls = server.calls.filter(call => call.url === '/api/closings/closing-1/invoice');
    assert.equal(invoiceCalls.length, 1);
    // Correcting keeps the registered due date instead of silently dropping it (OBS-05).
    assert.deepEqual(invoiceCalls[0].body, { number: 'NF-1', totalCents: 20000, issuedAt: '2026-09-30', dueDate: '2026-10-30' });
    assert.match(container.textContent, /Total da fatura confere com o total apurado do mês\./);
    assert.doesNotMatch(container.textContent, /Diferença de/i, 'the stale difference must not survive the correction');
    assert.ok(container.textContent.includes(brl(20000)));
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a paid closing exposes its invoice as immutable', async () => {
  const original = globalThis.fetch;
  const paid = { ...baseClosing, state: 'PAID', paidAt: '2026-09-30T12:00:00.000Z', paidAmountCents: 20000 };
  const server = closingFetch({
    closings: [paid],
    detail: { ...baseDetail, ...paid, payments: [{ id: 'pay-1', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-1', paidAt: '2026-09-30T12:00:00.000Z' }], previousPaymentId: 'pay-1' }
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    assert.match(container.textContent, /não pode ser alterada/i);
    assert.match(container.textContent, /Reabra o fechamento para corrigir a fatura/);
    assert.match(container.textContent, /Fatura NF-1/);
    assert.ok(container.textContent.includes(brl(20000)));
    assert.equal(container.querySelector('#invoice-number'), null, 'a paid invoice must not be editable');
    assert.equal(container.querySelector('#invoice-total'), null);
    assert.equal(container.querySelector('#invoice-issued-at'), null);
    assert.equal(buttonByText(container, 'Salvar fatura'), undefined);
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a reopened draft warns before resend when the live total differs from its retained invoice', async () => {
  const original = globalThis.fetch;
  const draft = { ...baseClosing, state: 'DRAFT' };
  const server = closingFetch({ closings: [draft], detail: detailFor(draft) });
  globalThis.fetch = async (url, options) => url.endsWith('/summary')
    ? reply({ ...summary, contractId: 'ct1', month: '2026-09', state: 'DRAFT', totals: { ...summary.totals, amountCents: 22000 } })
    : server.fetchStub(url, options);
  const { container, root } = await renderClosing(sharedScope());
  try {
    assert.match(container.textContent, /total atual.*difere.*fatura registrada/i);
    assert.ok(container.textContent.includes(brl(22000)));
    assert.ok(container.textContent.includes(brl(20000)));
    assert.ok(buttonByText(container, 'Enviar para conferência'));
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

for (const [label, row, currentSummary] of [
  ['matching totals', { ...baseClosing, state: 'DRAFT' }, { ...summary, contractId: 'ct1', month: '2026-09', state: 'DRAFT' }],
  ['no retained invoice', { ...withoutInvoice, state: 'DRAFT' }, { ...summary, contractId: 'ct1', month: '2026-09', state: 'DRAFT', totals: { ...summary.totals, amountCents: 22000 } }],
  ['frozen summary', { ...baseClosing, state: 'DRAFT' }, { ...summary, contractId: 'ct1', month: '2026-09', state: 'SENT', totals: { ...summary.totals, amountCents: 22000 } }],
  ['different scope', { ...baseClosing, state: 'DRAFT' }, { ...summary, contractId: 'ct2', month: '2026-09', state: 'DRAFT', totals: { ...summary.totals, amountCents: 22000 } }],
  ['missing total', { ...baseClosing, state: 'DRAFT' }, { ...summary, contractId: 'ct1', month: '2026-09', state: 'DRAFT', totals: { ...summary.totals, amountCents: null } }],
  ['sent closing', { ...baseClosing, state: 'SENT' }, { ...summary, contractId: 'ct1', month: '2026-09', state: 'SENT', totals: { ...summary.totals, amountCents: 22000 } }]
]) {
  test(`no live discrepancy warning for ${label}`, async () => {
    const original = globalThis.fetch;
    const server = closingFetch({ closings: [row], detail: detailFor(row) });
    globalThis.fetch = async (url, options) => url.endsWith('/summary') ? reply(currentSummary) : server.fetchStub(url, options);
    const { container, root } = await renderClosing(sharedScope());
    try { assert.doesNotMatch(container.textContent, /total atual.*difere.*fatura registrada/i); }
    finally { globalThis.fetch = original; await unmount(container, root); }
  });
}

test('returning to Fechamento refetches the adjusted live total', async () => {
  const original = globalThis.fetch;
  const draft = { ...baseClosing, state: 'DRAFT' };
  const server = closingFetch({ closings: [draft], detail: detailFor(draft) });
  let amount = 20000;
  globalThis.fetch = async (url, options) => url.endsWith('/summary')
    ? reply({ ...summary, contractId: 'ct1', month: '2026-09', state: 'DRAFT', totals: { ...summary.totals, amountCents: amount } })
    : server.fetchStub(url, options);
  let view = await renderClosing(sharedScope());
  try {
    assert.doesNotMatch(view.container.textContent, /total atual.*difere.*fatura registrada/i);
    await unmount(view.container, view.root);
    amount = 22000; // A part or visit was adjusted while outside this module.
    view = await renderClosing(sharedScope());
    assert.match(view.container.textContent, /total atual.*difere.*fatura registrada/i);
  } finally { globalThis.fetch = original; await unmount(view.container, view.root); }
});

test('a draft closing explains that the invoice needs the frozen total first', async () => {
  const original = globalThis.fetch;
  const draft = { ...withoutInvoice, state: 'DRAFT' };
  const server = closingFetch({ closings: [draft], detail: { ...baseDetail, ...draft } });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    assert.match(container.textContent, /O fechamento está em rascunho\./);
    assert.match(container.textContent, /Envie para conferência para registrar a fatura externa\./);
    assert.equal(container.querySelector('#invoice-number'), null, 'a draft must not accept an external invoice');
    assert.equal(buttonByText(container, 'Salvar fatura'), undefined);
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('invoice registration keeps the typed values and explains a busy closing', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({
    closings: [withoutInvoice],
    detail: { ...baseDetail, ...withoutInvoice },
    put: ({ url, method }) => url === '/api/closings/closing-1/invoice' && method === 'PUT'
      ? reply({ error: 'closing_busy' }, 503)
      : undefined
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    type(container.querySelector('#invoice-number'), 'NF-9');
    type(container.querySelector('#invoice-total'), '200,00');
    await submit(invoiceForm(container));
    await settle();
    assert.match(container.querySelector('[role="alert"]').textContent, /sendo atualizado por outra operação/i);
    assert.equal(container.querySelector('#invoice-number').value, 'NF-9', 'the typed number must be preserved');
    assert.equal(container.querySelector('#invoice-total').value, '200,00');
    assert.ok(buttonByText(container, 'Salvar fatura'), 'the form must stay available for a retry');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('an invoice refused because the closing returned to draft stays actionable', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({
    closings: [withoutInvoice],
    detail: { ...baseDetail, ...withoutInvoice },
    put: ({ url, method }) => url === '/api/closings/closing-1/invoice' && method === 'PUT'
      ? reply({ error: 'closing_not_frozen' }, 409)
      : undefined
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    type(container.querySelector('#invoice-number'), 'NF-9');
    type(container.querySelector('#invoice-total'), '200,00');
    await submit(invoiceForm(container));
    await settle();
    assert.match(container.querySelector('[role="alert"]').textContent, /enviado para conferência/i);
    assert.equal(container.querySelector('#invoice-number').value, 'NF-9');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('an invalid contract payment term explains why the invoice was refused', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({
    closings: [withoutInvoice],
    detail: { ...baseDetail, ...withoutInvoice },
    put: ({ url, method }) => url === '/api/closings/closing-1/invoice' && method === 'PUT'
      ? reply({ error: 'invalid_payment_term' }, 400)
      : undefined
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    type(container.querySelector('#invoice-number'), 'NF-9');
    type(container.querySelector('#invoice-total'), '200,00');
    await submit(invoiceForm(container));
    await settle();
    assert.match(container.querySelector('[role="alert"]').textContent, /O prazo de pagamento do contrato é inválido\. Corrija o contrato antes de registrar a fatura\./);
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('invoice submit ignores a duplicate activation while the request is in flight', async () => {
  const original = globalThis.fetch;
  let release;
  let invoiceCalls = 0;
  const pending = new Promise(resolve => { release = resolve; });
  const server = closingFetch({
    closings: [withoutInvoice],
    detail: { ...baseDetail, ...withoutInvoice },
    put: ({ url, method, body }) => {
      if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
      invoiceCalls += 1;
      return pending.then(() => reply({ invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-10-30', differenceCents: 0, matchesTotal: true }));
    }
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    type(container.querySelector('#invoice-number'), 'NF-5');
    type(container.querySelector('#invoice-total'), '200,00');
    await submit(invoiceForm(container));
    await submit(invoiceForm(container));
    await settle(3);
    assert.equal(invoiceCalls, 1, 'a second activation must not register the invoice twice');
    assert.equal(buttonByText(container, 'Salvando…').disabled, true);

    await act(async () => { release(); await tick(); });
    await settle();
    assert.equal(invoiceCalls, 1);
    assert.match(container.textContent, /Fatura NF-5/);
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('the invoice panel keeps the existing advance and reopen controls working', async () => {
  const original = globalThis.fetch;
  // Legal path since 25/12/2026: billing requires the registered invoice, so the closing
  // under test carries one (baseClosing) in SENT.
  const sent = { ...baseClosing, state: 'SENT' };
  const server = closingFetch({
    closings: [sent],
    detail: { ...baseDetail, ...sent },
    post: ({ url, method, body }) => {
      if (url === '/api/closings/closing-1/transition' && method === 'POST') return reply({ id: 'closing-1', state: body.to });
      if (url === '/api/closings/closing-1/reopen' && method === 'POST') return reply({ id: 'closing-1', state: 'DRAFT' });
      return undefined;
    }
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    await click(buttonByText(container, 'Marcar como faturado'));
    await settle();
    const transition = server.calls.find(call => call.url === '/api/closings/closing-1/transition');
    assert.deepEqual(transition.body, { to: 'BILLED' });

    const reopenButton = buttonByText(container, 'Reabrir');
    assert.ok(reopenButton, 'the reopen form must remain available');
    const reason = reopenButton.closest('form').querySelector('input');
    type(reason, 'Corrigir horas');
    await submit(reopenButton.closest('form'));
    await settle();
    const reopen = server.calls.find(call => call.url === '/api/closings/closing-1/reopen');
    assert.deepEqual(reopen.body, { reason: 'Corrigir horas' });
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a SENT closing without an external invoice cannot advance to billed and shows why', async () => {
  const original = globalThis.fetch;
  const sent = { ...withoutInvoice, state: 'SENT' };
  const server = closingFetch({ closings: [sent], detail: { ...baseDetail, ...sent } });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    const advance = buttonByText(container, 'Marcar como faturado');
    assert.equal(advance.disabled, true, 'billing stays blocked until the external invoice is registered');
    assert.equal(advance.getAttribute('aria-describedby'), 'closing-invoice-difference');
    assert.equal(container.querySelector('#closing-invoice-difference')?.textContent, 'Registre a fatura externa antes de marcar o fechamento como faturado.');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a delayed invoice response cannot be applied to another closing after switching scope', async () => {
  const original = globalThis.fetch;
  const calls = [];
  let releaseInvoice;
  const invoicePending = new Promise(resolve => { releaseInvoice = resolve; });
  const closingB = { ...withoutInvoice, id: 'closing-2', contractId: 'ct2', month: '2026-10' };
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ url, method, body: options.body ? JSON.parse(options.body) : null });
    if (url === '/api/closings?contractId=ct1') return reply([withoutInvoice]);
    if (url === '/api/closings?contractId=ct2') return reply([closingB]);
    if (url.endsWith('/summary')) return reply(summary);
    if (url === '/api/closings/closing-1' && method === 'GET') return reply(detailFor(withoutInvoice));
    if (url === '/api/closings/closing-2' && method === 'GET') return reply(detailFor(closingB));
    if (url === '/api/closings/closing-1/invoice' && method === 'PUT') return invoicePending;
    return reply({ error: 'not_found' }, 404);
  };
  const { container, root } = await renderClosing(sharedScope());
  try {
    type(container.querySelector('#invoice-number'), 'NF-A');
    type(container.querySelector('#invoice-total'), '200,00');
    await submit(invoiceForm(container));
    assert.equal(calls.filter(call => call.url === '/api/closings/closing-1/invoice').length, 1, 'the invoice request must be in flight');

    const twoContracts = [
      { id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' },
      { id: 'ct2', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }
    ];
    await rerenderClosing(root, sharedScope({ contractId: 'ct2', month: '2026-10', contracts: twoContracts, visibleContracts: twoContracts }));
    assert.match(container.textContent, /2026-10/, 'the new scope must be rendered before the invoice resolves');
    assert.equal(container.querySelector('#invoice-number').value, '', 'the new closing starts without an invoice');

    await act(async () => {
      releaseInvoice(reply({ invoiceNumber: 'NF-A', invoiceTotalCents: 20000, invoiceIssuedAt: '2026-09-30', dueDate: '2026-10-30', differenceCents: 0, matchesTotal: true }));
      await tick();
    });
    await settle();

    assert.doesNotMatch(container.textContent, /Fatura NF-A/, 'the invoice of the previous closing must not appear');
    assert.doesNotMatch(container.textContent, /Fatura externa registrada\./, 'the previous closing must not be announced in the new scope');
    assert.equal(container.querySelector('#invoice-number').value, '', 'the stale response must not fill the new closing');
    assert.doesNotMatch(container.textContent, /confere com o total apurado/i);
    assert.equal(calls.filter(call => call.method === 'PUT' && call.url === '/api/closings/closing-1/invoice').length, 1, 'the invoice must stay addressed to the original closing');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a delayed invoice response cannot revive a reopened closing', async () => {
  const original = globalThis.fetch;
  const calls = [];
  let currentClosing = { ...withoutInvoice, state: 'SENT' };
  let releaseInvoice;
  const invoicePending = new Promise(resolve => { releaseInvoice = resolve; });
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ url, method, body: options.body ? JSON.parse(options.body) : null });
    if (url === '/api/closings?contractId=ct1') return reply([currentClosing]);
    if (url.endsWith('/summary')) return reply(summary);
    if (url === '/api/closings/closing-1' && method === 'GET') return reply(detailFor(currentClosing));
    if (url === '/api/closings/closing-1/invoice' && method === 'PUT') return invoicePending;
    if (url === '/api/closings/closing-1/reopen' && method === 'POST') {
      currentClosing = { ...withoutInvoice, state: 'DRAFT' };
      return reply({ id: 'closing-1', state: 'DRAFT' });
    }
    return reply({ error: 'not_found' }, 404);
  };
  const { container, root } = await renderClosing(sharedScope());
  try {
    type(container.querySelector('#invoice-number'), 'NF-R');
    type(container.querySelector('#invoice-total'), '200,00');
    await submit(invoiceForm(container));
    assert.equal(calls.filter(call => call.url === '/api/closings/closing-1/invoice').length, 1, 'the invoice request must be in flight');

    const reopenButton = buttonByText(container, 'Reabrir');
    type(reopenButton.closest('form').querySelector('input'), 'Corrigir horas');
    await submit(reopenButton.closest('form'));
    await settle();
    assert.match(container.textContent, /Rascunho/, 'the closing must be reopened before the invoice resolves');
    assert.equal(container.querySelector('#invoice-number'), null, 'a draft must not offer the invoice form');

    await act(async () => {
      releaseInvoice(reply({ invoiceNumber: 'NF-R', invoiceTotalCents: 20000, invoiceIssuedAt: '2026-09-30', dueDate: '2026-10-30', differenceCents: 0, matchesTotal: true }));
      await tick();
    });
    await settle();

    assert.doesNotMatch(container.textContent, /Fatura NF-R/, 'the invoice of the previous state must not appear');
    assert.doesNotMatch(container.textContent, /Fatura externa registrada\./, 'an unmounted invoice form must not notify');
    assert.doesNotMatch(container.textContent, /Diferença de/i);
    assert.equal(container.querySelector('#invoice-number'), null, 'the reopened closing must stay without an editable invoice');
    assert.deepEqual(calls.find(call => call.url === '/api/closings/closing-1/reopen').body, { reason: 'Corrigir horas' });
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('the current closing still registers its own invoice after a stale response is dropped', async () => {
  const original = globalThis.fetch;
  const calls = [];
  let releaseInvoice;
  const invoicePending = new Promise(resolve => { releaseInvoice = resolve; });
  const closingB = { ...withoutInvoice, id: 'closing-2', contractId: 'ct2', month: '2026-10' };
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url, method, body });
    if (url === '/api/closings?contractId=ct1') return reply([withoutInvoice]);
    if (url === '/api/closings?contractId=ct2') return reply([closingB]);
    if (url.endsWith('/summary')) return reply(summary);
    if (url === '/api/closings/closing-1' && method === 'GET') return reply(detailFor(withoutInvoice));
    if (url === '/api/closings/closing-2' && method === 'GET') return reply(detailFor(closingB));
    if (url === '/api/closings/closing-1/invoice' && method === 'PUT') return invoicePending;
    if (url === '/api/closings/closing-2/invoice' && method === 'PUT') {
      return reply({ invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-11-29', differenceCents: body.totalCents - 20000, matchesTotal: body.totalCents === 20000 });
    }
    return reply({ error: 'not_found' }, 404);
  };
  const { container, root } = await renderClosing(sharedScope());
  try {
    type(container.querySelector('#invoice-number'), 'NF-A');
    type(container.querySelector('#invoice-total'), '200,00');
    await submit(invoiceForm(container));

    const twoContracts = [
      { id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' },
      { id: 'ct2', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }
    ];
    await rerenderClosing(root, sharedScope({ contractId: 'ct2', month: '2026-10', contracts: twoContracts, visibleContracts: twoContracts }));
    await act(async () => {
      releaseInvoice(reply({ invoiceNumber: 'NF-A', invoiceTotalCents: 20000, invoiceIssuedAt: '2026-09-30', dueDate: '2026-10-30', differenceCents: 0, matchesTotal: true }));
      await tick();
    });
    await settle();
    assert.doesNotMatch(container.textContent, /Fatura NF-A/);

    type(container.querySelector('#invoice-number'), 'NF-B');
    type(container.querySelector('#invoice-total'), '150.00');
    await submit(invoiceForm(container));
    await settle();

    const invoiceB = calls.filter(call => call.method === 'PUT' && call.url === '/api/closings/closing-2/invoice');
    assert.equal(invoiceB.length, 1, 'the current closing must still register its own invoice');
    assert.deepEqual(invoiceB[0].body, { number: 'NF-B', totalCents: 15000, issuedAt: invoiceB[0].body.issuedAt });
    assert.match(container.textContent, /Fatura NF-B/);
    assert.match(container.textContent, /Faltam R\$\s50,00/i);
    assert.doesNotMatch(container.textContent, /Fatura NF-A/);
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('invoice registration survives the StrictMode effect remount used by the app', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({
    closings: [withoutInvoice],
    detail: { ...baseDetail, ...withoutInvoice },
    put: ({ url, method, body }) => {
      if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
      const saved = { invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: '2026-10-30', differenceCents: 0, matchesTotal: true };
      server.setClosings([{ ...withoutInvoice, ...saved }]);
      return reply(saved);
    }
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosingStrict(sharedScope());
  try {
    type(container.querySelector('#invoice-number'), 'NF-S');
    type(container.querySelector('#invoice-total'), '200,00');
    await submit(invoiceForm(container));
    await settle();
    assert.equal(server.calls.filter(call => call.url === '/api/closings/closing-1/invoice').length, 1);
    assert.match(container.textContent, /Fatura NF-S/);
    assert.doesNotMatch(container.textContent, /Salvando…/);
    // The save landed, so the registered values are no longer a change: the button rests
    // disabled until the operator edits something (the no-change guard).
    assert.equal(buttonByText(container, 'Salvar fatura').disabled, true);
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('help explains invoice registration and the immutability of a paid invoice', () => {
  const labels = helpTopics.closing.sections.map(section => section.label).join(' ');
  assert.match(labels, /Fatura Externa/i);
  const invoice = helpTopics.closing.sections.find(section => /Fatura Externa/i.test(section.label));
  assert.match(invoice.explanation, /número/i);
  assert.match(invoice.explanation, /total/i);
  assert.match(invoice.explanation, /emissão/i);
  assert.match(invoice.explanation, /vencimento/i);
  assert.match(invoice.explanation, /abaixo do total apurado/i);
  assert.match(invoice.explanation, /fechamento pago não pode ser alterada/i);
});

// H32: the invoice total is a Brazilian amount. The field used to be a number control holding
// 5526.169921875 internally and turning 5526,17 into 552617. It now reads and writes cents.
test('the invoice total shows a Brazilian amount and stores exact cents', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({
    closings: [{ ...baseClosing, invoiceTotalCents: 552617, differenceCents: 0 }],
    detail: { ...baseDetail, invoiceTotalCents: 552617, differenceCents: 0 },
    put: ({ url, method, body }) => (url === '/api/closings/closing-1/invoice' && method === 'PUT'
      ? reply({ ...baseDetail, invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, differenceCents: 0 })
      : undefined)
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    const field = container.querySelector('#invoice-total');
    assert.equal(field.type, 'text', 'a number control cannot hold the comma the operator types');
    assert.equal(field.value, '5.526,17', 'the registered total is shown as a Brazilian amount');
    type(field, '5526,17');
    assert.equal(field.value, '5.526,17', 'typed digits regroup and keep the comma');
    await submit(invoiceForm(container));
    const saved = server.calls.filter(call => call.method === 'PUT').at(-1);
    assert.equal(saved.body.totalCents, 552617, 'the payload carries integer cents');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('a total carrying more precision than cents rounds to cents before saving', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({
    closings: [{ ...baseClosing, invoiceTotalCents: 552616.9921875, differenceCents: 0 }],
    detail: { ...baseDetail, invoiceTotalCents: 552616.9921875, differenceCents: 0 },
    put: ({ url, method, body }) => (url === '/api/closings/closing-1/invoice' && method === 'PUT'
      ? reply({ ...baseDetail, invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, differenceCents: 0 })
      : undefined)
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    const field = container.querySelector('#invoice-total');
    assert.equal(field.value, '5.526,17', 'the stored artifact is shown rounded, never as 5526.169921875');
    type(field, '5526,169921875');
    await act(async () => { field.dispatchEvent(new window.Event('focusout', { bubbles: true })); await tick(); });
    assert.equal(field.value, '5.526,17', 'extra precision is rounded to cents on the way out');
    await submit(invoiceForm(container));
    const saved = server.calls.filter(call => call.method === 'PUT').at(-1);
    assert.equal(saved.body.totalCents, 552617);
    assert.ok(Number.isInteger(saved.body.totalCents), 'no floating cents reach the API');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// OBS-07: "Abrir PDF A4" opens the document in a viewer (the download lives in Histórico). The
// object URL it hands to the viewer must be released once the viewer had time to read it.
test('the A4 button opens the document in a viewer and releases its object URL', async () => {
  const originalFetch = globalThis.fetch;
  const originalOpen = window.open;
  const created = [], revoked = [], opened = [];
  URL.createObjectURL = () => { const url = `blob:pdf-${created.length + 1}`; created.push(url); return url; };
  URL.revokeObjectURL = url => revoked.push(url);
  const tab = { opener: {}, document: { title: '', body: { textContent: '' } }, location: { href: '' }, close() {} };
  window.open = (url, target) => { opened.push({ url, target }); return tab; };
  const server = closingFetch({ closings: [baseClosing], detail: baseDetail });
  globalThis.fetch = async (url, options = {}) => (url.endsWith('/pdf') ? new Response(new Blob(['%PDF-']), { status: 200, headers: { 'content-type': 'application/pdf' } }) : server.fetchStub(url, options));
  const { container, root } = await renderClosing(sharedScope());
  try {
    await click(buttonByText(container, 'Abrir PDF A4'));
    assert.equal(opened.length, 1, 'one tab is reserved, inside the click');
    assert.equal(opened[0].url, '', 'the tab is reserved before the fetch, not after it (auditoria 17/12)');
    assert.equal(opened[0].target, '_blank');
    assert.equal(tab.opener, null);
    assert.equal(tab.location.href, 'blob:pdf-1', 'the validated PDF is navigated into that tab');
    assert.deepEqual(revoked, [], 'the viewer keeps the URL while it renders');
    await settle(2);
  } finally { globalThis.fetch = originalFetch; window.open = originalOpen; await unmount(container, root); }
});

// OBS-05: the invoice may carry a negotiated due date; leaving it empty keeps the contract term.
test('the invoice form sends a negotiated due date and omits it when left empty', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({
    closings: [withoutInvoice],
    detail: { ...baseDetail, ...withoutInvoice },
    put: ({ url, method, body }) => (url === '/api/closings/closing-1/invoice' && method === 'PUT'
      ? reply({ ...baseDetail, invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: body.dueDate ?? '2026-10-30', differenceCents: 0 })
      : undefined)
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    const due = container.querySelector('#invoice-due-date');
    assert.ok(due, 'the form offers a due date');
    assert.equal(due.type, 'text', 'the date is read day/month/year');
    type(container.querySelector('#invoice-number'), 'NF-DUE');
    type(container.querySelector('#invoice-total'), '200,00');
    await submit(invoiceForm(container));
    let saved = server.calls.filter(call => call.method === 'PUT').at(-1);
    assert.equal('dueDate' in saved.body, false, 'an empty field keeps the contract term deciding');
    const dueAfterSave = container.querySelector('#invoice-due-date');
    type(dueAfterSave, '20112026');
    assert.equal(dueAfterSave.value, '20/11/2026');
    await submit(invoiceForm(container));
    saved = server.calls.filter(call => call.method === 'PUT').at(-1);
    assert.equal(saved.body.dueDate, '2026-11-20', 'the negotiated date reaches the API in ISO form');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

// Reauditoria 17/12: the module used to block «Marcar como faturado» for ANY difference and
// call a larger invoice "abaixo do total apurado", while the backend only refuses a smaller
// one. Smaller stays blocked with the reason on the one invoice panel, equal and larger
// advance, and the larger invoice is named the official document.
for (const { name, invoiceTotalCents, differenceCents } of [
  { name: 'smaller', invoiceTotalCents: 19900, differenceCents: -100 },
  { name: 'equal', invoiceTotalCents: 20000, differenceCents: 0 },
  { name: 'larger', invoiceTotalCents: 21000, differenceCents: 1000 }
]) {
  test(`a SENT closing whose external invoice is ${name} in the module`, async () => {
    const original = globalThis.fetch;
    const sent = { ...baseClosing, state: 'SENT', invoiceTotalCents, differenceCents, matchesTotal: differenceCents === 0 };
    const server = closingFetch({
      closings: [sent],
      detail: detailFor(sent),
      post: ({ url, method, body }) => {
        if (url !== '/api/closings/closing-1/transition' || method !== 'POST') return undefined;
        const billed = { ...sent, state: body.to };
        server.setClosings([billed]);
        server.setDetail(detailFor(billed));
        return reply({ id: 'closing-1', state: body.to });
      }
    });
    globalThis.fetch = server.fetchStub;
    const { container, root } = await renderClosing(sharedScope());
    try {
      const panels = container.querySelectorAll('#closing-invoice-difference');
      assert.equal(panels.length, 1, 'the difference is explained in one panel, never duplicated');
      const panel = panels[0];
      const advance = buttonByText(container, 'Marcar como faturado');
      assert.ok(advance, 'the advance action stays visible');
      const transitions = () => server.calls.filter(call => call.url === '/api/closings/closing-1/transition');
      if (differenceCents < 0) {
        assert.match(panel.textContent, /Faltam R\$\s1,00/);
        assert.match(panel.textContent, /não pode ser marcado como faturado nem pago/);
        assert.equal(advance.disabled, true, 'a smaller invoice never advances the closing');
        assert.equal(advance.getAttribute('aria-describedby'), 'closing-invoice-difference', 'the disabled button keeps its accessible reason');
        await click(advance);
        await settle();
        assert.equal(transitions().length, 0, 'no transition is sent while money is missing');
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
      assert.equal(transitions().length, 1);
      assert.deepEqual(transitions()[0].body, { to: 'BILLED' });
      if (differenceCents > 0) {
        assert.ok(container.querySelector('#payment-amount'), 'once billed, the larger official invoice can be paid');
        assert.doesNotMatch(container.textContent, /abaixo do total apurado/i);
      }
    } finally { globalThis.fetch = original; await unmount(container, root); }
  });
}

test('the invoice save button stays disabled while nothing changed and wakes on the first real change', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({ closings: [baseClosing], detail: baseDetail });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    const button = () => buttonByText(container, 'Salvar fatura');
    assert.equal(button().disabled, true, 'the registered invoice leaves nothing to save');
    type(container.querySelector('#invoice-total'), '201,00');
    await settle();
    assert.equal(button().disabled, false, 'a different total is a real change');
    type(container.querySelector('#invoice-total'), '200,00');
    await settle();
    assert.equal(button().disabled, true, 'typing the registered total back is not a change');
    type(container.querySelector('#invoice-number'), 'NF-2');
    await settle();
    assert.equal(button().disabled, false, 'a different number is a real change');
    type(container.querySelector('#invoice-number'), 'NF-1');
    await settle();
    assert.equal(button().disabled, true);
    type(container.querySelector('#invoice-issued-at'), '2026-10-01');
    await settle();
    assert.equal(button().disabled, false, 'a different emission date is a real change');
    type(container.querySelector('#invoice-issued-at'), '2026-09-30');
    await settle();
    assert.equal(button().disabled, true);
    type(container.querySelector('#invoice-due-date'), '25122026');
    await settle();
    assert.equal(container.querySelector('#invoice-due-date').value, '25/12/2026');
    assert.equal(button().disabled, false, 'a different due date is a real change');
    assert.equal(server.calls.filter(call => call.url === '/api/closings/closing-1/invoice').length, 0, 'no save was sent while only inspecting the button state');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});

test('saving a dates-only correction disables the button again in the same mounted form', async () => {
  const original = globalThis.fetch;
  const server = closingFetch({
    closings: [baseClosing],
    detail: baseDetail,
    put: ({ url, method, body }) => {
      if (url !== '/api/closings/closing-1/invoice' || method !== 'PUT') return undefined;
      const saved = { invoiceNumber: body.number, invoiceTotalCents: body.totalCents, invoiceIssuedAt: body.issuedAt, dueDate: body.dueDate ?? '2026-10-31', differenceCents: 0, matchesTotal: true };
      server.setClosings([{ ...baseClosing, ...saved }]);
      return reply(saved);
    }
  });
  globalThis.fetch = server.fetchStub;
  const { container, root } = await renderClosing(sharedScope());
  try {
    assert.equal(buttonByText(container, 'Salvar fatura').disabled, true);
    type(container.querySelector('#invoice-issued-at'), '2026-10-01');
    type(container.querySelector('#invoice-due-date'), '');
    await settle();
    assert.equal(buttonByText(container, 'Salvar fatura').disabled, false);
    await submit(invoiceForm(container));
    await settle();
    const invoiceCalls = server.calls.filter(call => call.url === '/api/closings/closing-1/invoice');
    assert.equal(invoiceCalls.length, 1, 'the correction is sent once');
    assert.deepEqual(invoiceCalls[0].body, { number: 'NF-1', totalCents: 20000, issuedAt: '2026-10-01' }, 'an emptied due date is omitted so the contract term derives it again');
    // Number and total did not change, so the parents keep this instance mounted (their key
    // carries only those two): the button must disable from the saved values, not a remount.
    assert.equal(buttonByText(container, 'Salvar fatura').disabled, true, 'after saving, the same values are no longer a change');
    assert.equal(container.querySelector('#invoice-due-date').value, '31/10/2026', 'the field shows the effective due date the server stored');
  } finally { globalThis.fetch = original; await unmount(container, root); }
});
