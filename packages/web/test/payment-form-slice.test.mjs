import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { api, localIsoDate, parseAmountCents, paymentError } from '../src/api.js';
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
// Slice 3 renders PaymentForm on its own. The entry only imports the component and the React
// root, so this test proves the component is usable without Closing, the wizard or App.
const bundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client'; import PaymentForm from './packages/web/src/components/PaymentForm.jsx'; import { helpTopics } from './packages/web/src/components/HelpDialog.jsx'; import { escapeLockedPayments, paymentVerificationRequired } from './packages/web/src/api.js'; export { createRoot, PaymentForm, helpTopics, escapeLockedPayments, paymentVerificationRequired };",
    resolveDir: process.cwd(),
    sourcefile: 'payment-form-slice-entry.jsx',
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
const { createRoot, PaymentForm, helpTopics, escapeLockedPayments, paymentVerificationRequired } = module.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 6) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const reply = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const type = (input, value) => {
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
};
const assertAbsent = (element, message) => {
  assert.equal(element == null ? null : `<${element.tagName?.toLowerCase() ?? typeof element}>`, null, message);
};
const submit = async form => {
  assert.ok(form, 'the payment form must exist');
  await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
};
const click = async element => {
  assert.ok(element, 'the control must exist');
  await act(async () => { element.click(); await tick(); });
};
const paymentForm = container => container.querySelector('#payment-amount')?.closest('form') ?? null;
const submitButton = container => paymentForm(container)?.querySelector('button[type="submit"]') ?? null;
const buttonByText = (container, text) => [...container.querySelectorAll('button')].find(button => button.textContent.trim() === text);
const fillPayment = (container, { amount = '200.00', payer = '11.222.333/0001-81', pix = 'PIX-1', note } = {}) => {
  if (amount !== null) type(container.querySelector('#payment-amount'), amount);
  if (payer !== null) type(container.querySelector('#payment-payer-cnpj'), payer);
  if (pix !== null) type(container.querySelector('#payment-pix-reference'), pix);
  if (note !== undefined) type(container.querySelector('#payment-note'), note);
};

const clientWithCnpj = { id: 'c1', name: 'Padaria Central', cnpj: '11222333000181' };
const baseClosing = {
  id: 'closing-1', contractId: 'ct1', month: '2026-09', state: 'BILLED',
  invoiceNumber: 'NF-1', invoiceTotalCents: 20000, invoiceIssuedAt: '2026-09-30', dueDate: '2026-10-30',
  differenceCents: 0, matchesTotal: true, paidAt: null, payerCnpj: null, pixReference: null, paidAmountCents: null
};
const baseDetail = {
  ...baseClosing, payments: [], previousPaymentId: null, paymentHistoryStatus: 'ok', pendingPaymentId: null, pendingPayment: null
};
const paidResult = { id: 'closing-1', state: 'PAID', payment: { id: 'pay-new', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-1' } };

async function mountPayment({ strictMode = false, ...options } = {}) {
  const original = globalThis.fetch;
  const calls = [];
  const lock = [];
  const paid = [];
  const opened = [];
  let handler = async () => reply({ error: 'not_found' }, 404);
  globalThis.fetch = async (url, fetchOptions = {}) => {
    const method = fetchOptions.method ?? 'GET';
    const body = fetchOptions.body ? JSON.parse(fetchOptions.body) : null;
    calls.push({ url, method, body });
    return handler({ url, method, body });
  };
  const state = {
    closing: baseClosing,
    detail: baseDetail,
    client: clientWithCnpj,
    operationLocked: false,
    onRefresh: async () => null,
    onAddCnpj: () => opened.push('parameters'),
    onPaid: value => paid.push(value),
    ...options
  };
  // One stable callback per mount: the host integration contract is a single lock emitter.
  const onLockChange = value => lock.push(value);
  const element = () => {
    const form = React.createElement(PaymentForm, { ...state, onLockChange });
    return strictMode ? React.createElement(React.StrictMode, null, form) : form;
  };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(element()); });
  await settle();
  const posts = () => calls.filter(call => call.url === '/api/closings/closing-1/payment' && call.method === 'POST');
  return {
    container, calls, lock, paid, opened, posts,
    setHandler: next => { handler = next; },
    rerender: async next => { Object.assign(state, next); await act(async () => { root.render(element()); }); await settle(); },
    unmount: async () => { await act(async () => { root.unmount(); }); container.remove(); globalThis.fetch = original; }
  };
}

test('blank proof values are rejected locally and never reach the payment API', async () => {
  const server = await mountPayment();
  try {
    const { container } = server;
    assert.ok(paymentForm(container), 'a billed closing with invoice and client CNPJ must offer the payment form');
    assert.equal(container.querySelector('#payment-amount').value, '', 'the received amount starts blank');
    assert.equal(container.querySelector('#payment-payer-cnpj').value, '', 'the payer CNPJ starts blank');
    assert.equal(container.querySelector('#payment-pix-reference').value, '', 'the PIX reference starts blank');
    assertAbsent(container.querySelector('#payment-confirm-history'), 'there is no history to confirm');

    await submit(paymentForm(container));
    assert.equal(server.posts().length, 0, 'a blank proof never reaches the API');
    assert.match(container.textContent, /Informe o valor recebido em reais, com até duas casas decimais/);

    type(container.querySelector('#payment-amount'), '200.00');
    await submit(paymentForm(container));
    assert.equal(server.posts().length, 0, 'a blank payer CNPJ never reaches the API');
    assert.match(container.textContent, /Informe o CNPJ do pagador/);

    type(container.querySelector('#payment-payer-cnpj'), '11.222.333/0001-8');
    await submit(paymentForm(container));
    assert.equal(server.posts().length, 0, 'an incomplete payer CNPJ never reaches the API');
    assert.match(container.textContent, /CNPJ de pagador válido: 12 posições com dígitos ou letras/);

    type(container.querySelector('#payment-payer-cnpj'), '11.222.333/0001-81');
    await submit(paymentForm(container));
    assert.equal(server.posts().length, 0, 'a blank PIX reference never reaches the API');
    assert.match(container.textContent, /Informe a referência PIX única/);
  } finally { await server.unmount(); }
});

test('exact cents and the typed payer CNPJ are sent without rounding or reformatting', async () => {
  const server = await mountPayment();
  server.setHandler(async ({ url }) => (url === '/api/closings/closing-1/payment' ? reply(paidResult) : reply({ error: 'not_found' }, 404)));
  try {
    const { container } = server;
    fillPayment(container, { amount: '200,999', pix: 'PIX-EXACT' });
    await submit(paymentForm(container));
    assert.equal(server.posts().length, 0, 'fractional cents must never be rounded into a payment');
    assert.match(container.textContent, /até duas casas decimais/);

    type(container.querySelector('#payment-amount'), '1.2.3,45');
    await submit(paymentForm(container));
    assert.equal(server.posts().length, 0, 'a broken grouping is refused instead of being regrouped');
    assert.match(container.textContent, /até duas casas decimais/);

    type(container.querySelector('#payment-amount'), '200,00');
    type(container.querySelector('#payment-payer-cnpj'), ' 11222333000181 ');
    type(container.querySelector('#payment-pix-reference'), ' PIX-EXACT ');
    await submit(paymentForm(container));
    await settle();
    const [post] = server.posts();
    assert.ok(post, 'a valid proof must reach the payment API');
    assert.deepEqual(post.body, { amountCents: 20000, paidAt: localIsoDate(), payerCnpj: '11222333000181', pixReference: 'PIX-EXACT' }, 'exact cents and the typed CNPJ are sent as typed, never reformatted or padded');
    assert.deepEqual(server.paid, [paidResult], 'the recorded payment is reported to the host');
    assert.equal(submitButton(container).disabled, false);
  } finally { await server.unmount(); }
});

test('server amount and payer CNPJ mismatches are explained with the exact expected values', async () => {
  const server = await mountPayment();
  let calls = 0;
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    calls += 1;
    if (calls === 1) return reply({ error: 'payment_amount_mismatch', expectedCents: 20000, providedCents: 19999 }, 409);
    if (calls === 2) return reply({ error: 'payer_cnpj_mismatch', expectedCnpj: '11222333000181', providedCnpj: '11444777000161' }, 409);
    return reply(paidResult);
  });
  try {
    const { container } = server;
    fillPayment(container, { amount: '199.99', pix: 'PIX-MISMATCH' });
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 1);
    assert.match(container.textContent, /valor recebido difere/i);
    assert.match(container.textContent, new RegExp(brl(20000).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'the expected invoice total is shown');
    assert.match(container.textContent, new RegExp(brl(19999).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'the provided amount is shown');
    assert.ok(paymentForm(container), 'the form stays available after a deterministic rejection');

    type(container.querySelector('#payment-amount'), '200.00');
    type(container.querySelector('#payment-payer-cnpj'), '11.447.777/0001-61');
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 2);
    assert.match(container.textContent, /CNPJ do pagador não confere/i);
    assert.match(container.textContent, /11222333000181/, 'the expected client CNPJ is shown');
    assert.equal(container.querySelector('#payment-pix-reference').value, 'PIX-MISMATCH', 'a rejected attempt never discards the typed proof');

    type(container.querySelector('#payment-payer-cnpj'), '11.222.333/0001-81');
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 3);
    assert.deepEqual(server.paid, [paidResult]);
  } finally { await server.unmount(); }
});

test('the PIX reference is required, unique and never silently reused', async () => {
  const server = await mountPayment();
  let calls = 0;
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    calls += 1;
    if (calls === 1) return reply({ error: 'pix_reference_reused', pixReference: 'PIX-USED' }, 409);
    return reply(paidResult);
  });
  try {
    const { container } = server;
    fillPayment(container, { pix: 'PIX-USED' });
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 1);
    assert.match(container.textContent, /referência PIX já foi usada/i);
    assert.equal(server.lock.at(-1), false, 'a deterministic rejection releases the host lock');
    assert.ok(paymentForm(container));
    assert.equal(container.querySelector('#payment-amount').value, '200,00');

    type(container.querySelector('#payment-pix-reference'), 'PIX-NEW');
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 2);
    assert.equal(server.posts()[1].body.pixReference, 'PIX-NEW');
    assert.deepEqual(server.paid, [paidResult]);
  } finally { await server.unmount(); }
});

test('prior payment history is shown in order and needs an explicit, non pre-checked confirmation', async () => {
  const payments = [
    { id: 'pay-a', source: 'LEGACY_AMBIGUOUS', amountCents: 15000, payerCnpj: null, pixReference: 'LEG-A', paidAt: '2026-08-01T10:00:00.000Z', note: 'origem incerta' },
    { id: 'pay-b', source: 'LEGACY_PAID', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'LEG-B', paidAt: '2026-09-01T10:00:00.000Z' }
  ];
  const detail = { ...baseDetail, payments, previousPaymentId: 'pay-b' };
  const server = await mountPayment({ detail });
  server.setHandler(async ({ url }) => (url === '/api/closings/closing-1/payment' ? reply(paidResult) : reply({ error: 'not_found' }, 404)));
  try {
    const { container } = server;
    const history = container.querySelector('ol[aria-label="Histórico de pagamentos"]');
    assert.ok(history, 'the payment history must be displayed');
    assert.equal(history.children.length, 2);
    assert.match(history.children[0].textContent, /LEGACY_AMBIGUOUS/);
    assert.match(history.children[0].textContent, /LEG-A/);
    assert.match(history.children[1].textContent, /LEGACY_PAID/);
    assert.match(history.children[1].textContent, /LEG-B/);
    assert.match(history.children[1].textContent, new RegExp(brl(20000).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.equal(container.querySelector('#payment-amount').value, '', 'the received amount is never prefilled from history');
    assert.equal(container.querySelector('#payment-payer-cnpj').value, '', 'the payer CNPJ is never prefilled from history');

    const confirmation = container.querySelector('#payment-confirm-history');
    assert.ok(confirmation, 'history requires an explicit confirmation control');
    assert.equal(confirmation.checked, false, 'the confirmation is never pre-checked');

    fillPayment(container, { pix: 'PIX-HISTORY' });
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 0, 'payment must wait for the explicit confirmation');
    assert.match(container.textContent, /Confirme o histórico de pagamentos anteriores/);

    await click(confirmation);
    await server.rerender({ detail });
    assert.equal(container.querySelector('#payment-confirm-history').checked, true, 'an unrelated re-render keeps the given confirmation');

    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 1);
    assert.deepEqual(server.posts()[0].body, { amountCents: 20000, paidAt: localIsoDate(), payerCnpj: '11.222.333/0001-81', pixReference: 'PIX-HISTORY', previousPaymentId: 'pay-b' });
  } finally { await server.unmount(); }
});

test('a changed history invalidates the confirmation the human already gave', async () => {
  const payments = [{ id: 'pay-b', source: 'LEGACY_PAID', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'LEG-B', paidAt: '2026-09-01T10:00:00.000Z' }];
  const updated = [...payments, { id: 'pay-c', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-C', paidAt: '2026-09-02T10:00:00.000Z' }];
  const server = await mountPayment({ detail: { ...baseDetail, payments, previousPaymentId: 'pay-b' } });
  server.setHandler(async ({ url }) => (url === '/api/closings/closing-1/payment' ? reply(paidResult) : reply({ error: 'not_found' }, 404)));
  try {
    const { container } = server;
    await click(container.querySelector('#payment-confirm-history'));
    assert.equal(container.querySelector('#payment-confirm-history').checked, true);

    await server.rerender({ detail: { ...baseDetail, payments: updated, previousPaymentId: 'pay-c' } });
    assert.equal(container.querySelector('#payment-confirm-history').checked, false, 'a new history entry invalidates the previous confirmation');

    fillPayment(container, { pix: 'PIX-CHANGED' });
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 0, 'the new history must be confirmed again');

    await click(container.querySelector('#payment-confirm-history'));
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 1);
    assert.equal(server.posts()[0].body.previousPaymentId, 'pay-c', 'the refreshed history id authorizes the new payment');
  } finally { await server.unmount(); }
});

test('pending legacy capture needs its own confirmation and unsafe history stays fail-closed', async () => {
  const preview = {
    id: 'legacy-issued', closingId: 'closing-1', source: 'LEGACY_PAID', amountCents: 10000, payerCnpj: '11222333000181',
    pixReference: 'LEG-PENDING', paidAt: '2026-08-31T12:00:00.000Z', paidBy: 'legacy-user', note: 'Legado',
    invoiceNumber: null, invoiceTotalCents: null, frozenTotalCents: null, createdAt: '2026-08-31T12:00:00.000Z'
  };
  const pendingDetail = { ...baseDetail, payments: [preview], previousPaymentId: 'legacy-issued', paymentHistoryStatus: 'pending_capture', pendingPaymentId: 'legacy-issued', pendingPayment: preview };
  const server = await mountPayment({ detail: pendingDetail });
  server.setHandler(async ({ url }) => (url === '/api/closings/closing-1/payment' ? reply(paidResult) : reply({ error: 'not_found' }, 404)));
  try {
    const { container } = server;
    assert.equal(container.textContent.split('LEG-PENDING').length - 1, 1, 'the pending preview is shown exactly once');
    assert.match(container.textContent, /pagamento legado pendente de registro/i);
    assertAbsent(container.querySelector('#payment-confirm-history'), 'the preview is not prior history');
    const pendingConfirmation = container.querySelector('#payment-confirm-pending');
    assert.ok(pendingConfirmation, 'the pending capture needs its own confirmation');
    assert.equal(pendingConfirmation.checked, false, 'the pending confirmation is never pre-checked');

    fillPayment(container, { pix: 'PIX-CAPTURE', note: 'Comprovante 123' });
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 0, 'the pending capture requires its own confirmation');
    assert.match(container.textContent, /Confirme o pagamento legado pendente/);

    await click(container.querySelector('#payment-confirm-pending'));
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 1);
    assert.deepEqual(server.posts()[0].body, { amountCents: 20000, paidAt: localIsoDate(), payerCnpj: '11.222.333/0001-81', pixReference: 'PIX-CAPTURE', note: 'Comprovante 123', previousPaymentId: 'legacy-issued' });

    await server.rerender({ detail: { ...baseDetail, payments: [preview], previousPaymentId: null, paymentHistoryStatus: 'pending_capture', pendingPaymentId: null, pendingPayment: preview } });
    assert.match(container.textContent, /sem identificador seguro/);
    assert.match(container.textContent, /suporte/);
    assertAbsent(paymentForm(container), 'an unidentifiable pending capture cannot be paid');

    await server.rerender({ detail: { ...baseDetail, paymentHistoryStatus: 'reservation_conflict', pendingPaymentId: null, pendingPayment: null } });
    assert.match(container.textContent, /histórico de pagamentos deste fechamento está inconsistente/i);
    assertAbsent(paymentForm(container), 'a reservation conflict cannot be paid');

    await server.rerender({ detail: { ...baseDetail, paymentHistoryStatus: undefined } });
    assert.match(container.textContent, /Não foi possível verificar o histórico de pagamentos/);
    assertAbsent(paymentForm(container), 'an unverifiable history cannot be paid');
  } finally { await server.unmount(); }
});

test('payment stays unreachable without a usable client CNPJ or a registered invoice', async () => {
  const server = await mountPayment({ client: { id: 'c1', name: 'Legado', cnpj: null } });
  try {
    const { container } = server;
    assert.match(container.textContent, /Complete o CNPJ do cliente antes de registrar o pagamento/);
    assertAbsent(paymentForm(container));
    await click(buttonByText(container, 'Adicionar CNPJ do cliente'));
    assert.deepEqual(server.opened, ['parameters'], 'the pending CNPJ is reachable through the host callback');

    await server.rerender({ client: { id: 'c1', name: 'Legado', cnpj: '11111111111111' } });
    assert.match(container.textContent, /O CNPJ do cliente é inválido/);
    assert.ok(buttonByText(container, 'Corrigir CNPJ do cliente'));
    assertAbsent(paymentForm(container));

    await server.rerender({ client: clientWithCnpj, closing: { ...baseClosing, invoiceNumber: null, invoiceTotalCents: null, differenceCents: null, matchesTotal: null } });
    assert.match(container.textContent, /Registre a fatura externa antes de registrar o pagamento/);
    assertAbsent(paymentForm(container), 'an external invoice must be registered before a manual payment');

    await server.rerender({ closing: { ...baseClosing, state: 'SENT' } });
    assert.match(container.textContent, /só pode ser registrado quando o fechamento estiver faturado/);
    assertAbsent(paymentForm(container));
  } finally { await server.unmount(); }
});

test('a paid closing reports the recorded payment instead of the form', async () => {
  const paidClosing = { ...baseClosing, state: 'PAID', paidAt: '2026-09-30T12:00:00.000Z', payerCnpj: '11222333000181', pixReference: 'PIX-PAID', paidAmountCents: 20000 };
  const server = await mountPayment({ closing: paidClosing });
  try {
    const { container } = server;
    assert.match(container.textContent, /Pagamento registrado/);
    assert.match(container.textContent, /PIX-PAID/);
    assert.match(container.textContent, /11\.222\.333\/0001-81/);
    assertAbsent(paymentForm(container), 'a paid closing never offers another payment');
  } finally { await server.unmount(); }
});

test('an uncertain outcome never retries and a read without the payment only allows the identical resend', async () => {
  const pending = deferred();
  let refreshCalls = 0;
  let posts = 0;
  const server = await mountPayment({
    onRefresh: () => { refreshCalls += 1; return pending.promise; }
  });
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    posts += 1;
    if (posts === 1) return reply({ error: 'internal_error' }, 502);
    return reply(paidResult);
  });
  try {
    const { container } = server;
    fillPayment(container, { pix: 'PIX-UNCERTAIN', note: 'Comprovante 9' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(server.posts().length, 1, 'an uncertain outcome must not retry by itself');
    assert.match(container.textContent, /Não foi possível confirmar se o pagamento foi registrado/);
    assertAbsent(paymentForm(container), 'an unresolved outcome never offers a free new payment');
    assertAbsent(container.querySelector('#payment-amount'), 'the amount cannot be changed while the outcome is unknown');
    assertAbsent(container.querySelector('#payment-pix-reference'), 'the reference cannot be changed while the outcome is unknown');
    assert.equal(server.lock.at(-1), true, 'an unresolved outcome locks the host navigation');
    assert.equal(refreshCalls, 0, 'uncertainty is only verified when the human asks');

    await settle(3);
    assert.equal(server.posts().length, 1, 'no duplicate payment while the outcome is unknown');

    await click(buttonByText(container, 'Verificar situação agora'));
    assert.equal(refreshCalls, 1);
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'no resend while the verification is in flight');

    await act(async () => { pending.resolve({ ...baseDetail }); await tick(); });
    await settle();
    assert.match(container.textContent, /pode ainda estar em processamento/);
    assert.doesNotMatch(container.textContent, /não consta no servidor/, 'a read without the payment is not proof of absence');
    assertAbsent(paymentForm(container), 'a different new payment stays impossible');
    assert.match(container.textContent, /Pagamento enviado/);
    assert.match(container.textContent, /PIX-UNCERTAIN/);
    assert.equal(server.lock.at(-1), true, 'an unresolved attempt keeps the host locked');

    await click(buttonByText(container, 'Reenviar o mesmo pagamento'));
    await settle();
    assert.equal(server.posts().length, 2);
    assert.deepEqual(server.posts()[1].body, server.posts()[0].body, 'only the identical payment payload is resent');
    assert.deepEqual(server.posts()[1].body, { amountCents: 20000, paidAt: localIsoDate(), payerCnpj: '11.222.333/0001-81', pixReference: 'PIX-UNCERTAIN', note: 'Comprovante 9' });
    assert.deepEqual(server.paid, [paidResult]);
    assert.equal(server.lock.at(-1), false);
  } finally { await server.unmount(); }
});

test('an uncertain outcome that was recorded is confirmed from a fresh read and never resent', async () => {
  const lost = { ...baseDetail, state: 'PAID', payments: [{ id: 'pay-lost', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-LOST', paidAt: '2026-09-30T12:00:00.000Z' }], previousPaymentId: 'pay-lost' };
  let refreshCalls = 0;
  const server = await mountPayment({ onRefresh: async () => { refreshCalls += 1; return lost; } });
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    throw new TypeError('network down');
  });
  try {
    const { container } = server;
    fillPayment(container, { pix: 'PIX-LOST' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(server.posts().length, 1);
    assert.match(container.textContent, /Não foi possível confirmar se o pagamento foi registrado/);

    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.equal(refreshCalls, 1);
    assert.match(container.textContent, /Pagamento confirmado no servidor/);
    assertAbsent(paymentForm(container), 'a recorded payment never accepts another submission');
    assertAbsent(buttonByText(container, 'Verificar situação agora'), 'a recorded outcome needs no further verification');
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'a recorded payment is never resent');
    assert.doesNotMatch(container.textContent, /não consta no servidor/);
    await settle(3);
    assert.equal(server.posts().length, 1, 'a recorded payment is never sent twice');
    assert.deepEqual(server.paid, [], 'a verification never pretends a new payment was recorded by this form');
  } finally { await server.unmount(); }
});

test('verification confirms only a record matching reference, amount and payer CNPJ digits', async () => {
  const differentAmount = {
    ...baseDetail,
    state: 'PAID',
    payments: [{ id: 'pay-amt', source: 'MANUAL', amountCents: 19900, payerCnpj: '11222333000181', pixReference: '  pix-conflict-amt  ', paidAt: '2026-09-30T12:00:00.000Z' }],
    previousPaymentId: 'pay-amt'
  };
  const serverAmount = await mountPayment({ onRefresh: async () => differentAmount });
  serverAmount.setHandler(async ({ url }) => (url === '/api/closings/closing-1/payment' ? reply({ error: 'bad_gateway' }, 502) : reply({ error: 'not_found' }, 404)));
  try {
    const { container } = serverAmount;
    fillPayment(container, { amount: '200.00', payer: '11.222.333/0001-81', pix: 'PIX-CONFLICT-AMT' });
    await submit(paymentForm(container));
    await settle(4);
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assertAbsent(paymentForm(container), 'a reference with a different amount keeps the gate blocked');
    assert.equal(serverAmount.lock.at(-1), true);
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'an already-used reference cannot be resent');
    assert.ok(buttonByText(container, 'Verificar situação novamente'), 'a fresh verification remains available');
    assert.match(container.textContent, /referência PIX já foi usada/i);
    assert.match(container.textContent, /suporte/i);
    assert.match(container.textContent, /199,00/, 'the conflicting record from the fresh read is shown in history');
    assert.doesNotMatch(container.textContent, /Pagamento confirmado no servidor/);
    assert.doesNotMatch(container.textContent, /Pagamento localizado no histórico/);
    assert.doesNotMatch(container.textContent, /O pagamento já consta no servidor/);
  } finally { await serverAmount.unmount(); }

  const differentPayer = {
    ...baseDetail,
    state: 'BILLED',
    payments: [{ id: 'pay-payer', source: 'MANUAL', amountCents: 20000, payerCnpj: '11444777000161', pixReference: 'pix-conflict-payer', paidAt: '2026-09-30T12:00:00.000Z' }],
    previousPaymentId: 'pay-payer'
  };
  const serverPayer = await mountPayment({ onRefresh: async () => differentPayer });
  serverPayer.setHandler(async ({ url }) => (url === '/api/closings/closing-1/payment' ? reply({ error: 'bad_gateway' }, 502) : reply({ error: 'not_found' }, 404)));
  try {
    const { container } = serverPayer;
    fillPayment(container, { amount: '200.00', payer: '11.222.333/0001-81', pix: 'PIX-CONFLICT-PAYER' });
    await submit(paymentForm(container));
    await settle(4);
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assertAbsent(paymentForm(container), 'a reference with a different payer keeps the gate blocked');
    assert.equal(serverPayer.lock.at(-1), true);
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'an already-used reference cannot be resent');
    assert.ok(buttonByText(container, 'Verificar situação novamente'), 'a fresh verification remains available');
    assert.match(container.textContent, /referência PIX já foi usada/i);
    assert.match(container.textContent, /suporte/i);
    assert.doesNotMatch(container.textContent, /Pagamento confirmado no servidor/);
    assert.doesNotMatch(container.textContent, /Pagamento localizado no histórico/);
    assert.doesNotMatch(container.textContent, /O pagamento já consta no servidor/);
  } finally { await serverPayer.unmount(); }

  const exactMatch = {
    ...baseDetail,
    state: 'PAID',
    payments: [{ id: 'pay-match', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: '  pix-match  ', paidAt: '2026-09-30T12:00:00.000Z' }],
    previousPaymentId: 'pay-match'
  };
  const serverMatch = await mountPayment({ onRefresh: async () => exactMatch });
  serverMatch.setHandler(async ({ url }) => (url === '/api/closings/closing-1/payment' ? reply({ error: 'bad_gateway' }, 502) : reply({ error: 'not_found' }, 404)));
  try {
    const { container } = serverMatch;
    fillPayment(container, { amount: '200.00', payer: '11.222.333/0001-81', pix: 'PIX-MATCH' });
    await submit(paymentForm(container));
    await settle(4);
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.match(container.textContent, /Pagamento confirmado no servidor/);
    assert.match(container.textContent, /pix-match/, 'the confirmed record from the fresh read is shown in history without host rerender');
    assertAbsent(paymentForm(container));
    assert.equal(serverMatch.lock.at(-1), false);
    assert.equal(serverMatch.posts().length, 1);
  } finally { await serverMatch.unmount(); }
});

test('a verification read that is stale or cannot authorize a payment does not unlock the payment', async () => {
  const reads = [deferred(), deferred(), deferred(), deferred(), deferred()];
  let refreshCalls = 0;
  const server = await mountPayment({ onRefresh: () => { const read = reads[refreshCalls]; refreshCalls += 1; return read.promise; } });
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    return server.posts().length === 1 ? reply({ error: 'bad_gateway' }, 502) : reply(paidResult);
  });
  try {
    const { container } = server;
    fillPayment(container, { pix: 'PIX-STALE' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(server.posts().length, 1);
    assertAbsent(paymentForm(container));

    await click(buttonByText(container, 'Verificar situação agora'));
    await act(async () => { reads[0].resolve(baseDetail); await tick(); });
    await settle();
    assert.equal(refreshCalls, 1);
    assert.match(container.textContent, /leitura desatualizada ou incompleta/);
    assertAbsent(paymentForm(container), 'the detail object already handed in is not a new read and cannot unlock the payment');
    assert.equal(server.lock.at(-1), true);

    await click(buttonByText(container, 'Tentar verificar novamente'));
    await act(async () => { reads[1].resolve({ id: 'closing-1', paymentHistoryStatus: 'ok' }); await tick(); });
    await settle();
    assertAbsent(paymentForm(container), 'a shallow object without the payments array cannot unlock the payment');
    assert.equal(server.lock.at(-1), true);

    await click(buttonByText(container, 'Tentar verificar novamente'));
    await act(async () => { reads[2].resolve({ ...baseDetail, id: 'closing-2' }); await tick(); });
    await settle();
    assertAbsent(paymentForm(container), 'a read for another closing cannot unlock the payment');
    assert.equal(server.lock.at(-1), true);

    await click(buttonByText(container, 'Tentar verificar novamente'));
    await act(async () => { reads[3].resolve({ ...baseDetail, paymentHistoryStatus: 'reservation_conflict' }); await tick(); });
    await settle();
    assertAbsent(paymentForm(container), 'a history that cannot authorize a payment cannot unlock it');
    assert.equal(server.lock.at(-1), true);
    assert.equal(server.posts().length, 1);

    await click(buttonByText(container, 'Tentar verificar novamente'));
    await act(async () => { reads[4].resolve({ ...baseDetail }); await tick(); });
    await settle();
    assert.equal(refreshCalls, 5);
    assertAbsent(paymentForm(container), 'a usable read without the payment still never frees a new payment');
    assert.equal(server.lock.at(-1), true, 'the attempt stays unresolved until the payment is resent or confirmed');
    assert.ok(buttonByText(container, 'Reenviar o mesmo pagamento'));

    await click(buttonByText(container, 'Reenviar o mesmo pagamento'));
    await settle();
    assert.equal(server.posts().length, 2);
    assert.deepEqual(server.posts()[1].body, server.posts()[0].body, 'the resend repeats the identical payload');
    assert.deepEqual(server.paid, [paidResult]);
  } finally { await server.unmount(); }
});

test('a read without the payment never authorizes a different payment while the original may still commit', async () => {
  const reads = [deferred(), deferred()];
  let refreshCalls = 0;
  const server = await mountPayment({ onRefresh: () => { const read = reads[refreshCalls]; refreshCalls += 1; return read.promise; } });
  const recorded = { ...baseDetail, state: 'PAID', payments: [{ id: 'pay-late', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-AMBIGUOUS', paidAt: '2026-10-01T12:00:00.000Z' }], previousPaymentId: 'pay-late' };
  let posts = 0;
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    posts += 1;
    // The first attempt loses its response. The original commit only lands later, so every
    // later attempt with the same reference is rejected by the backend as already used.
    if (posts === 1) return reply({ error: 'internal_error' }, 502);
    return reply({ error: 'pix_reference_reused', pixReference: 'PIX-AMBIGUOUS' }, 409);
  });
  try {
    const { container } = server;
    fillPayment(container, { amount: '200.00', payer: '11.222.333/0001-81', pix: 'PIX-AMBIGUOUS' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(server.posts().length, 1);

    await click(buttonByText(container, 'Verificar situação agora'));
    await act(async () => { reads[0].resolve({ ...baseDetail, payments: [] }); await tick(); });
    await settle();
    assert.match(container.textContent, /pode ainda estar em processamento/);
    assert.doesNotMatch(container.textContent, /não consta no servidor/);
    assertAbsent(container.querySelector('#payment-amount'), 'the amount cannot be changed into a different payment');
    assertAbsent(container.querySelector('#payment-pix-reference'), 'the reference cannot be changed into a different payment');
    assertAbsent(paymentForm(container));

    await click(buttonByText(container, 'Reenviar o mesmo pagamento'));
    await settle();
    assert.equal(server.posts().length, 2);
    assert.equal(server.posts()[1].body.pixReference, 'PIX-AMBIGUOUS');
    assert.deepEqual(server.posts()[1].body, server.posts()[0].body);
    assert.match(container.textContent, /referência PIX já foi usada/i);
    assert.match(container.textContent, /pode ainda estar em processamento/);
    assert.doesNotMatch(container.textContent, /não consta no servidor/, 'a duplicate rejection never claims the payment is absent');
    assertAbsent(paymentForm(container), 'a duplicate rejection never frees a new payment');
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'the same reference is not resent blindly after a duplicate rejection');
    assert.ok(buttonByText(container, 'Verificar situação agora'), 'the duplicate rejection requires a fresh verification');
    assert.equal(server.lock.at(-1), true);
    assert.equal(server.posts().filter(post => post.body.pixReference !== 'PIX-AMBIGUOUS').length, 0, 'no payment with a different reference was ever sent');

    await click(buttonByText(container, 'Verificar situação agora'));
    await act(async () => { reads[1].resolve(recorded); await tick(); });
    await settle();
    assert.match(container.textContent, /Pagamento confirmado no servidor/);
    assertAbsent(paymentForm(container));
    assert.equal(server.lock.at(-1), false);
    assert.equal(server.posts().length, 2, 'the original payment is confirmed, never duplicated');
  } finally { await server.unmount(); }
});

test('an unresolved payment on a closing that is no longer billed stays blocked for reconciliation', async () => {
  const server = await mountPayment({ onRefresh: async () => ({ ...baseDetail, state: 'PAID', payments: [], previousPaymentId: null }) });
  server.setHandler(async ({ url }) => (url === '/api/closings/closing-1/payment' ? reply({ error: 'bad_gateway' }, 502) : reply({ error: 'not_found' }, 404)));
  try {
    const { container } = server;
    fillPayment(container, { pix: 'PIX-RECONCILE' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(server.posts().length, 1);

    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.match(container.textContent, /não foi localizado/);
    assert.match(container.textContent, /não está mais faturado/);
    assert.match(container.textContent, /suporte/);
    assertAbsent(paymentForm(container));
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'a closing that is no longer billed can never accept the resend');
    assert.ok(buttonByText(container, 'Verificar situação novamente'));
    assert.equal(server.lock.at(-1), true);
    assert.equal(server.posts().length, 1);
  } finally { await server.unmount(); }
});

test('a verification resolving after unmount changes no state and releases the host lock', async () => {
  const pending = deferred();
  let refreshCalls = 0;
  const server = await mountPayment({ onRefresh: () => { refreshCalls += 1; return pending.promise; } });
  server.setHandler(async ({ url }) => (url === '/api/closings/closing-1/payment' ? reply({ error: 'bad_gateway' }, 502) : reply({ error: 'not_found' }, 404)));
  try {
    const { container } = server;
    fillPayment(container, { pix: 'PIX-UNMOUNT' });
    await submit(paymentForm(container));
    await settle(4);
    await click(buttonByText(container, 'Verificar situação agora'));
    assert.equal(refreshCalls, 1);

    await server.unmount();
    assert.equal(server.lock.at(-1), false, 'unmounting releases the host lock');
    const emitted = server.lock.length;
    await act(async () => { pending.resolve({ ...baseDetail, payments: [] }); await tick(); });
    await settle(2);
    assert.equal(server.lock.length, emitted, 'a stale verification cannot emit a new lock after unmount');
    assert.equal(server.posts().length, 1, 'a stale verification never triggers a payment');
  } finally { await server.unmount(); }
});

test('the emitted lock callback guards duplicate submissions and pending writes', async () => {
  const pending = deferred();
  const server = await mountPayment();
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    return pending.promise;
  });
  try {
    const { container } = server;
    fillPayment(container, { pix: 'PIX-DUP' });
    const form = paymentForm(container);
    await act(async () => {
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await tick();
    });
    assert.equal(server.posts().length, 1, 'a duplicate activation while in flight is ignored');
    assert.equal(submitButton(container).disabled, true);
    assert.equal(server.lock.at(-1), true, 'a pending write locks the host navigation');

    await act(async () => { pending.resolve(reply(paidResult)); await tick(); });
    await settle();
    assert.equal(server.lock.at(-1), false);
    assert.equal(server.paid.length, 1);
    assert.equal(container.querySelector('#payment-amount').value, '', 'a recorded payment clears the proof fields');

    await server.rerender({ operationLocked: true });
    assert.equal(submitButton(container).disabled, true, 'a busy host operation disables the payment');
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 1, 'a busy host operation never sends another payment');
  } finally { await server.unmount(); }
});

test('repayment confirmation rejection locks the form until a fresh history read and requires renewed confirmation', async () => {
  const initialPayments = [{ id: 'pay-b', source: 'LEGACY_PAID', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'LEG-B', paidAt: '2026-09-01T10:00:00.000Z' }];
  const updatedPayments = [...initialPayments, { id: 'pay-c', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-C', paidAt: '2026-09-02T10:00:00.000Z' }];
  const initialDetail = { ...baseDetail, payments: initialPayments, previousPaymentId: 'pay-b' };
  const refreshedDetail = { ...baseDetail, payments: updatedPayments, previousPaymentId: 'pay-c' };
  const reads = [deferred(), deferred()];
  let refreshCalls = 0;
  let posts = 0;
  const server = await mountPayment({
    detail: initialDetail,
    onRefresh: () => { const read = reads[refreshCalls]; refreshCalls += 1; return read.promise; }
  });
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    posts += 1;
    if (posts === 1) return reply({ error: 'repayment_confirmation_required' }, 409);
    return reply(paidResult);
  });
  try {
    const { container } = server;
    await click(container.querySelector('#payment-confirm-history'));
    fillPayment(container, { pix: 'PIX-RECONFIRM', note: 'Comprovante 2' });
    await submit(paymentForm(container));
    await settle(2);
    assert.equal(server.posts().length, 1);
    assert.equal(refreshCalls, 1);
    assertAbsent(paymentForm(container), 'the form stays hidden while history is refreshing');
    assert.match(container.textContent, /Atualizando o histórico de pagamentos/);
    assert.match(container.textContent, /Confirme o histórico de pagamentos anteriores antes de registrar um novo pagamento\./, 'the repayment confirmation explanation stays visible while refreshing');
    assert.equal(server.lock.at(-1), true);

    await act(async () => { reads[0].resolve(initialDetail); await tick(); });
    await settle();
    assertAbsent(paymentForm(container), 'a stale refresh read cannot reopen the form');
    assert.match(container.textContent, /leitura desatualizada ou incompleta/);
    assert.match(container.textContent, /Confirme o histórico de pagamentos anteriores antes de registrar um novo pagamento\./, 'the repayment confirmation explanation stays visible when refresh fails');
    assert.equal(server.lock.at(-1), true);

    await click(buttonByText(container, 'Tentar verificar novamente'));
    assert.match(container.textContent, /Confirme o histórico de pagamentos anteriores antes de registrar um novo pagamento\./, 'the repayment confirmation explanation stays visible while retrying refresh');
    await act(async () => { reads[1].resolve(refreshedDetail); await tick(); });
    await settle();
    assert.equal(refreshCalls, 2);
    assert.ok(paymentForm(container), 'a fresh history read reopens the form');
    assert.match(container.textContent, /Histórico de pagamentos atualizado/);
    assert.doesNotMatch(container.textContent, /Confirme o histórico de pagamentos anteriores antes de registrar um novo pagamento\./, 'the error clears once the refresh gate closes');
    assert.match(container.textContent, /PIX-C/, 'the component reflects the refreshed history without waiting for a host prop update');
    assert.match(container.textContent, /histórico de pagamentos anteriores \(2\)/);
    assert.equal(container.querySelector('#payment-confirm-history').checked, false, 'the refreshed history requires a new explicit confirmation');
    assert.equal(container.querySelector('#payment-pix-reference').value, 'PIX-RECONFIRM', 'the typed proof is preserved across the refresh gate');
    assert.equal(server.lock.at(-1), false);

    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 1, 'renewed explicit confirmation is required before submitting again');

    await click(container.querySelector('#payment-confirm-history'));
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts().length, 2);
    assert.equal(server.posts()[1].body.previousPaymentId, 'pay-c');
    assert.deepEqual(server.paid, [paidResult]);
  } finally { await server.unmount(); }
});

test('live detail state reflects fresh verification reads without host rerender and syncs when detail prop changes', async () => {
  const initialPayments = [{ id: 'pay-1', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-1', paidAt: '2026-09-01T10:00:00.000Z' }];
  const refreshedPayments = [...initialPayments, { id: 'pay-2', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-2', paidAt: '2026-09-02T10:00:00.000Z' }];
  const propUpdatedPayments = [...refreshedPayments, { id: 'pay-3', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-3', paidAt: '2026-09-03T10:00:00.000Z' }];
  const initialDetail = { ...baseDetail, payments: initialPayments, previousPaymentId: 'pay-1' };
  const refreshedDetail = { ...baseDetail, payments: refreshedPayments, previousPaymentId: 'pay-2' };
  const propUpdatedDetail = { ...baseDetail, payments: propUpdatedPayments, previousPaymentId: 'pay-3' };
  const server = await mountPayment({
    detail: initialDetail,
    onRefresh: async () => refreshedDetail
  });
  server.setHandler(async ({ url }) => (url === '/api/closings/closing-1/payment' ? reply({ error: 'repayment_confirmation_required' }, 409) : reply({ error: 'not_found' }, 404)));
  try {
    const { container } = server;
    await click(container.querySelector('#payment-confirm-history'));
    fillPayment(container, { pix: 'PIX-NEW' });
    await submit(paymentForm(container));
    await settle(2);

    assert.match(container.textContent, /PIX-2/, 'fresh read updates displayed history immediately');
    assert.equal(container.querySelector('#payment-confirm-history').checked, false);

    await server.rerender({ operationLocked: false });
    assert.match(container.textContent, /PIX-2/, 'unrelated host rerender with stale detail prop does not revert live detail');

    await server.rerender({ detail: propUpdatedDetail });
    assert.match(container.textContent, /PIX-3/, 'changing the detail prop updates live detail');
  } finally { await server.unmount(); }

  const emptyInitial = { ...baseDetail, payments: [], previousPaymentId: null };
  const firstHistory = { ...baseDetail, payments: initialPayments, previousPaymentId: 'pay-1' };
  let emptyPosts = 0;
  const serverEmpty = await mountPayment({
    detail: emptyInitial,
    onRefresh: async () => firstHistory
  });
  serverEmpty.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    emptyPosts += 1;
    return emptyPosts === 1 ? reply({ error: 'repayment_confirmation_required' }, 409) : reply(paidResult);
  });
  try {
    const { container } = serverEmpty;
    fillPayment(container, { pix: 'PIX-FIRST-HIST' });
    await submit(paymentForm(container));
    await settle(2);
    assert.match(container.textContent, /PIX-1/, 'newly discovered history appears without host rerender');
    assert.equal(container.querySelector('#payment-confirm-history').checked, false);
    await submit(paymentForm(container));
    await settle();
    assert.equal(serverEmpty.posts().length, 1, 'cannot submit until the newly discovered history is confirmed');
    await click(container.querySelector('#payment-confirm-history'));
    await submit(paymentForm(container));
    await settle();
    assert.equal(serverEmpty.posts().length, 2);
    assert.equal(serverEmpty.posts()[1].body.previousPaymentId, 'pay-1');
  } finally { await serverEmpty.unmount(); }
});

test('switching to another closing never shows the previous closing history', async () => {
  const oldPayments = [{ id: 'pay-old', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-OLD', paidAt: '2026-09-01T10:00:00.000Z' }];
  const oldDetail = { ...baseDetail, payments: oldPayments, previousPaymentId: 'pay-old' };
  const server = await mountPayment({ detail: oldDetail });
  try {
    const { container } = server;
    assert.match(container.textContent, /PIX-OLD/);
    // The host switches closing before delivering the new detail: the stale detail still points
    // at the previous closing and must not leak its history or its payment confirmation.
    await server.rerender({ closing: { ...baseClosing, id: 'closing-2' } });
    assert.doesNotMatch(container.textContent, /PIX-OLD/, 'the previous closing history is not shown for another closing');
    assert.equal(container.querySelector('#payment-confirm-history'), null, 'a foreign history never demands a prior-payment confirmation');
    await server.rerender({ closing: { ...baseClosing, id: 'closing-2' }, detail: { ...baseDetail, id: 'closing-2', payments: [], previousPaymentId: null } });
    assert.doesNotMatch(container.textContent, /PIX-OLD/);
  } finally { await server.unmount(); }
});

test('an id-less stale detail never authorizes history on another closing', async () => {
  const oldPayments = [{ id: 'pay-old', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-OLD', paidAt: '2026-09-01T10:00:00.000Z' }];
  const server = await mountPayment({ detail: { ...baseDetail, id: undefined, payments: oldPayments, previousPaymentId: 'pay-old' } });
  try {
    const { container } = server;
    await server.rerender({ closing: { ...baseClosing, id: 'closing-2' }, detail: { ...baseDetail, id: undefined, payments: oldPayments, previousPaymentId: 'pay-old' } });
    assert.doesNotMatch(container.textContent, /PIX-OLD/, 'a detail without identity cannot seed history for a closing');
    assert.equal(container.querySelector('#payment-confirm-history'), null);
  } finally { await server.unmount(); }
});

test('identical resend survives StrictMode remount and clears stale errors across repeated uncertainty', async () => {
  const reads = [deferred(), deferred()];
  let refreshCalls = 0;
  let posts = 0;
  const recorded = { ...baseDetail, state: 'PAID', payments: [{ id: 'pay-strict', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-STRICT', paidAt: '2026-10-01T12:00:00.000Z' }], previousPaymentId: 'pay-strict' };
  const server = await mountPayment({
    strictMode: true,
    onRefresh: () => { const read = reads[refreshCalls]; refreshCalls += 1; return read.promise; }
  });
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    posts += 1;
    if (posts <= 2) return reply({ error: 'bad_gateway' }, 502);
    return reply(paidResult);
  });
  try {
    const { container } = server;
    fillPayment(container, { pix: 'PIX-STRICT' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(server.posts().length, 1);
    assertAbsent(paymentForm(container));

    await click(buttonByText(container, 'Verificar situação agora'));
    await act(async () => { reads[0].resolve({ ...baseDetail, payments: [] }); await tick(); });
    await settle();
    assert.ok(buttonByText(container, 'Reenviar o mesmo pagamento'));

    await click(buttonByText(container, 'Reenviar o mesmo pagamento'));
    await settle(4);
    assert.equal(server.posts().length, 2);
    assert.deepEqual(server.posts()[1].body, server.posts()[0].body);
    assertAbsent(paymentForm(container));
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'a second uncertain outcome requires another verification before resending');
    assert.doesNotMatch(container.textContent, /Verifique os dados e tente novamente/, 'an uncertain resend does not show a form-editing error');
    assert.ok(buttonByText(container, 'Verificar situação agora'));
    assert.equal(server.lock.at(-1), true);

    await click(buttonByText(container, 'Verificar situação agora'));
    await act(async () => { reads[1].resolve(recorded); await tick(); });
    await settle();
    assert.match(container.textContent, /Pagamento confirmado no servidor/);
    assertAbsent(paymentForm(container));
    assert.equal(server.lock.at(-1), false);
    assert.equal(server.posts().length, 2);
  } finally { await server.unmount(); }
});

test('the payment helper posts to the closing payment endpoint and maps billing errors', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET', body: options.body ? JSON.parse(options.body) : null });
    return reply({ id: 'closing-1', state: 'PAID', payment: { id: 'pay-1' } });
  };
  try {
    const result = await api.payClosing('closing-1', { amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-1' });
    assert.deepEqual(result, { id: 'closing-1', state: 'PAID', payment: { id: 'pay-1' } });
    assert.deepEqual(calls, [{ url: '/api/closings/closing-1/payment', method: 'POST', body: { amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-1' } }]);
  } finally { globalThis.fetch = original; }

  assert.equal(parseAmountCents('1234,56'), 123456);
  assert.equal(parseAmountCents('1.234,56'), null, 'thousands separators are rejected, never misread');
  assert.equal(parseAmountCents('200.999'), null, 'fractional cents are rejected, never rounded');

  assert.match(paymentError({ payload: { error: 'payment_amount_mismatch', expectedCents: 20000, providedCents: 19999 } }), /200,00/);
  assert.match(paymentError({ payload: { error: 'payment_amount_mismatch', expectedCents: 20000, providedCents: 19999 } }), /199,99/);
  assert.match(paymentError({ payload: { error: 'payer_cnpj_mismatch', expectedCnpj: '11222333000181' } }), /11222333000181/);
  assert.match(paymentError({ payload: { error: 'invalid_request', issues: [{ path: ['payerCnpj'], message: 'Invalid CNPJ' }] } }), /CNPJ de pagador válido/);
  assert.match(paymentError({ payload: { error: 'pix_reference_reused' } }), /referência PIX já foi usada/);
  assert.match(paymentError({ payload: { error: 'client_cnpj_required' } }), /Complete o CNPJ do cliente/);
  assert.match(paymentError({ payload: { error: 'payment_validation_required' } }), /formulário de pagamento/);
  assert.match(paymentError({ payload: { error: 'invoice_required' } }), /fatura externa/i);
  assert.match(paymentError({ payload: { error: 'repayment_confirmation_required' } }), /Confirme o histórico/);
  assert.match(paymentError({ payload: { error: 'invalid_transition', to: 'PAID' } }), /não aceita pagamento agora/);
  assert.match(paymentError({ payload: { error: 'legacy_history_conflict' } }), /inconsistente/);
  assert.match(paymentError({ payload: { error: 'invalid_closing_snapshot' } }), /antes de registrar o pagamento/);
});

// R3-003: the typed proof belongs to the closing it was typed for. A host that switches
// closing before unmounting the form must never carry the previous values over.
test('switching to another closing clears the typed proof instead of reusing it', async () => {
  const server = await mountPayment();
  try {
    const { container } = server;
    fillPayment(container, { amount: '150.00', payer: '11.222.333/0001-81', pix: 'PIX-OLD', note: 'Comprovante antigo' });
    assert.equal(container.querySelector('#payment-pix-reference').value, 'PIX-OLD');

    await server.rerender({ closing: { ...baseClosing, id: 'closing-2' }, detail: { ...baseDetail, id: 'closing-2' } });
    assert.equal(container.querySelector('#payment-amount').value, '', 'the previous amount cannot follow another closing');
    assert.equal(container.querySelector('#payment-payer-cnpj').value, '', 'the previous payer cannot follow another closing');
    assert.equal(container.querySelector('#payment-pix-reference').value, '', 'the previous PIX reference cannot follow another closing');
    assert.equal(container.querySelector('#payment-note').value, '', 'the previous note cannot follow another closing');
  } finally { await server.unmount(); }
});

// R3-001: an identical resend can be rejected deterministically (for example the client CNPJ
// was removed meanwhile). Repeating the same payload can never succeed, so the gate must offer
// a verification/escape action instead of leaving only the blind resend.
test('a deterministic rejection of the identical resend offers verification instead of a dead end', async () => {
  const reads = [deferred(), deferred()];
  let refreshCalls = 0;
  let posts = 0;
  const recorded = { ...baseDetail, state: 'PAID', payments: [{ id: 'pay-rejected', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-REJECTED', paidAt: '2026-10-01T12:00:00.000Z' }], previousPaymentId: 'pay-rejected' };
  const server = await mountPayment({
    onRefresh: () => { const read = reads[refreshCalls]; refreshCalls += 1; return read.promise; }
  });
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    posts += 1;
    if (posts === 1) return reply({ error: 'bad_gateway' }, 502);
    return reply({ error: 'client_cnpj_required', clientId: 'c1', message: 'Complete o CNPJ do cliente.' }, 409);
  });
  try {
    const { container } = server;
    fillPayment(container, { pix: 'PIX-REJECTED' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(server.posts().length, 1);

    await click(buttonByText(container, 'Verificar situação agora'));
    await act(async () => { reads[0].resolve({ ...baseDetail, payments: [] }); await tick(); });
    await settle();
    assert.ok(buttonByText(container, 'Reenviar o mesmo pagamento'));

    await click(buttonByText(container, 'Reenviar o mesmo pagamento'));
    await settle(4);
    assert.equal(server.posts().length, 2);
    assert.match(container.textContent, /Complete o CNPJ do cliente/);
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'a rejected resend cannot be repeated blindly');
    assert.ok(buttonByText(container, 'Verificar situação agora'), 'the rejection offers a verification/escape action');
    assertAbsent(paymentForm(container), 'no free payment is opened after a rejected resend');
    assert.equal(server.lock.at(-1), true, 'a rejected resend keeps the closing locked until verified');

    await click(buttonByText(container, 'Verificar situação agora'));
    await act(async () => { reads[1].resolve(recorded); await tick(); });
    await settle();
    assert.equal(refreshCalls, 2, 'the escape action performs a new verification read');
    assert.match(container.textContent, /Pagamento confirmado no servidor/);
    assert.equal(server.lock.at(-1), false);
    assert.equal(server.posts().length, 2);
  } finally { await server.unmount(); }
});

// R3-002: a recorded outcome must not trap the closing forever. Once a later detail shows the
// closing billed again (reopened and re-frozen), a new payment is authorizable and the gate
// must clear.
test('a recorded gate clears when a later closing state allows a new payment', async () => {
  const recordedDetail = { ...baseDetail, state: 'PAID', payments: [{ id: 'pay-lost', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-LOST', paidAt: '2026-10-01T12:00:00.000Z' }], previousPaymentId: 'pay-lost' };
  const server = await mountPayment({ onRefresh: async () => recordedDetail });
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    throw new TypeError('network down');
  });
  try {
    const { container } = server;
    fillPayment(container, { pix: 'PIX-LOST' });
    await submit(paymentForm(container));
    await settle(4);
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.match(container.textContent, /Pagamento confirmado no servidor/);
    assertAbsent(paymentForm(container), 'a recorded outcome hides the form');

    const reopenedClosing = { ...baseClosing, state: 'BILLED' };
    await server.rerender({ closing: reopenedClosing, detail: { ...recordedDetail, state: 'BILLED' } });
    assert.ok(paymentForm(container), 'a closing billed again allows a new payment');
    assert.equal(container.querySelector('#payment-confirm-history')?.checked, false, 'the retained history needs a new explicit confirmation');
    assert.match(container.textContent, /PIX-LOST/, 'the retained history stays visible');
    assert.doesNotMatch(container.textContent, /Pagamento confirmado no servidor/, 'the obsolete recorded notice is gone');
    assert.doesNotMatch(container.textContent, /Pagamento localizado no histórico/, 'the obsolete recorded gate is gone');
  } finally { await server.unmount(); }
});

// The escape is only safe if the documentation states the limit of a reconciliation read: a read
// that precedes the late commit of an ambiguous request does not prove the attempt was rejected.
// The server's single-payment rule remains the authority.
test('the closing help documents the reconciliation and single-payment authority of an escape', () => {
  const sections = helpTopics.closing.sections;
  const payment = sections.find(item => /Pagamento Manual/i.test(item.label));
  assert.ok(payment, 'the closing help has a manual payment section');
  assert.match(payment.explanation, /pode ainda ser concluído|ainda ser conclu/i, 'the help states that an attempt may still complete');
  assert.match(payment.explanation, /antes de (o|a)? ?(pagamento|tentativa)|antes de ser registrado|precede/i, 'the help states that a reconciliation read can precede the late commit');
  assert.match(payment.explanation, /um único pagamento|uma única|servidor.*autoridade|autoridade.*servidor/i, 'the help states that the server single-payment rule is the authority');
  assert.match(payment.explanation, /navegar|sair/i, 'the help documents that the operator can leave the module');
  assert.match(payment.explanation, /verifica/i, 'the help documents the fresh verification required on return');
});

// R4-001 at the component boundary: the escape requirement survives the unmount caused by the
// navigation. A form reopened for that closing starts gated and only a genuinely new read may
// release it; the gate itself never posts a payment.
test('an escaped closing reopens gated until a genuinely new verification read', async () => {
  const pending = new Promise(() => {});
  const first = await mountPayment();
  first.setHandler(async ({ url }) => (url === '/api/closings/closing-1/payment' ? pending : reply({ error: 'not_found' }, 404)));
  fillPayment(first.container, { pix: 'PIX-ESCAPED-COMPONENT' });
  await submit(paymentForm(first.container));
  await settle(2);
  assert.equal(first.posts().length, 1, 'the original payment stays pending');
  assert.deepEqual(escapeLockedPayments(), ['closing-1'], 'the app escape records the locked closing');
  await first.unmount();

  let reads = 0;
  const second = await mountPayment({ onRefresh: async () => { reads += 1; return { ...baseDetail }; } });
  try {
    assertAbsent(paymentForm(second.container), 'the reopened closing is not submittable before a fresh read');
    assert.equal(paymentVerificationRequired('closing-1'), true, 'the escape requirement survived the unmount');
    assert.match(second.container.textContent, /ainda não foi verificada/i);
    assert.match(second.container.textContent, /pode ainda ser conclu[ií]d[oa]/i, 'the gate warns that the original attempt may still commit');

    await click(buttonByText(second.container, 'Verificar situação agora'));
    await settle();
    assert.equal(reads, 1, 'the gate requires a genuinely new read');
    assert.equal(second.posts().length, 0, 'the verification never sends a payment');
    assert.equal(paymentVerificationRequired('closing-1'), false, 'the usable fresh read settles the requirement');
    assert.ok(paymentForm(second.container), 'the fresh read releases the escape gate');
  } finally { await second.unmount(); }
});

// R4-001: a deterministic refusal of the identical resend must not leave the closing locked with
// no way out. The refused payload is never resent blindly again; only a fresh verification plus an
// explicit recovery action may release the host, and the next attempt is typed from scratch.
test('a deterministic refusal of the identical resend offers a verified recovery instead of a permanent lock', async () => {
  let refreshCalls = 0;
  const server = await mountPayment({ onRefresh: async () => { refreshCalls += 1; return { ...baseDetail }; } });
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    if (server.posts().length === 1) return reply({ error: 'bad_gateway' }, 502);
    return reply({ error: 'closing_busy', message: 'Fechamento ocupado. Tente novamente.' }, 409);
  });
  try {
    const { container } = server;
    fillPayment(container, { pix: 'PIX-REFUSED', note: 'Comprovante 1' });
    await submit(paymentForm(container));
    await settle(4);
    assert.equal(server.posts().length, 1);
    assert.equal(server.lock.at(-1), true, 'the unresolved outcome locks the host');

    await click(buttonByText(container, 'Verificar situação agora'));
    assert.equal(refreshCalls, 1);
    assert.ok(buttonByText(container, 'Reenviar o mesmo pagamento'));

    await click(buttonByText(container, 'Reenviar o mesmo pagamento'));
    await settle();
    assert.equal(server.posts().length, 2);
    assert.equal(server.posts()[1].body.pixReference, 'PIX-REFUSED');
    assert.match(container.textContent, /recusado pelo servidor/);
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'a deterministic refusal is never resent blindly');
    assert.ok(buttonByText(container, 'Verificar situação agora'), 'the refusal can still be verified on the server');
    assert.equal(server.lock.at(-1), true, 'the refused attempt keeps the host locked until it is verified');

    assert.equal(refreshCalls, 1);
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.equal(refreshCalls, 2, 'the escape path needs a genuinely new verification read');
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'no blind resend after a verified refusal');
    assertAbsent(paymentForm(container), 'the refusal is not silently unlocked without the explicit action');
    assert.ok(buttonByText(container, 'Liberar novo registro'), 'the verified refusal offers an explicit supported recovery');
    assert.equal(server.lock.at(-1), true, 'the locked host waits for the explicit recovery action');

    await click(buttonByText(container, 'Liberar novo registro'));
    await settle();
    assert.ok(paymentForm(container), 'the operator can start a new, retyped payment');
    assert.equal(container.querySelector('#payment-amount').value, '', 'the refused amount is not carried over');
    assert.equal(container.querySelector('#payment-payer-cnpj').value, '', 'the refused payer is not carried over');
    assert.equal(container.querySelector('#payment-pix-reference').value, '', 'the refused reference is not carried over');
    assert.match(container.textContent, /Informe novamente os dados do comprovante/);
    assert.equal(server.lock.at(-1), false, 'the explicit recovery releases the host lock');
    assert.equal(server.posts().length, 2, 'the recovery never sends another payment by itself');
  } finally { await server.unmount(); }
});

// R4-001: the release is the only escape of a refused attempt, so it must be the last gate rule.
// Every precedence test below reaches the same refused gate: an ambiguous first attempt, an
// inconclusive read that only allows the identical resend, and that resend refused with a 4xx.
// The read that follows the refusal is injected so a single rule is observed at a time.
async function refusedGate({ finalRead, pix = 'PIX-REFUSED', amount = '200.00', payer = '11.222.333/0001-81' }) {
  const reads = [{ ...baseDetail, payments: [] }, finalRead];
  let refreshCalls = 0;
  const server = await mountPayment({
    onRefresh: async () => { const read = reads[Math.min(refreshCalls, reads.length - 1)]; refreshCalls += 1; return read; }
  });
  server.setHandler(async ({ url }) => {
    if (url !== '/api/closings/closing-1/payment') return reply({ error: 'not_found' }, 404);
    if (server.posts().length === 1) return reply({ error: 'bad_gateway' }, 502);
    return reply({ error: 'closing_busy', message: 'Fechamento ocupado. Tente novamente.' }, 409);
  });
  const { container } = server;
  fillPayment(container, { amount, payer, pix });
  await submit(paymentForm(container));
  await settle(4);
  assert.equal(server.posts().length, 1, 'the uncertain attempt is never retried automatically');
  await click(buttonByText(container, 'Verificar situação agora'));
  await settle();
  assert.ok(buttonByText(container, 'Reenviar o mesmo pagamento'), 'an inconclusive read only allows the identical resend');
  await click(buttonByText(container, 'Reenviar o mesmo pagamento'));
  await settle();
  assert.equal(server.posts().length, 2, 'the identical resend reached the server');
  assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'the refused proof is never resent blindly');
  assertAbsent(buttonByText(container, 'Liberar novo registro'), 'the refusal is never released before a new verification');
  return server;
}

// R4-001 precedence, rule 1: a record matching reference, amount and payer wins over the release.
test('a refusal verified against a recorded payment never offers the release', async () => {
  const committed = {
    ...baseDetail,
    state: 'PAID',
    payments: [{ id: 'pay-committed', source: 'MANUAL', amountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-REFUSED', paidAt: '2026-10-01T12:00:00.000Z' }],
    previousPaymentId: 'pay-committed'
  };
  const server = await refusedGate({ finalRead: committed });
  try {
    const { container } = server;
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.match(container.textContent, /Pagamento confirmado no servidor/, 'the committed original is reported as recorded');
    assertAbsent(buttonByText(container, 'Liberar novo registro'), 'a recorded payment wins over the release');
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'a recorded payment is never resent');
    assertAbsent(paymentForm(container), 'a recorded payment never authorizes another one');
    assert.equal(server.lock.at(-1), false, 'a recorded outcome no longer traps the host');
    assert.equal(server.posts().length, 2, 'confirming the recorded payment never sends another one');
  } finally { await server.unmount(); }
});

// R4-001 precedence, rule 2: a PIX reference used by another record wins over the release.
test('a refusal verified against a reused PIX reference never offers the release', async () => {
  const conflicting = {
    ...baseDetail,
    payments: [{ id: 'pay-other', source: 'MANUAL', amountCents: 15000, payerCnpj: '11222333000181', pixReference: 'PIX-REFUSED', paidAt: '2026-10-01T12:00:00.000Z' }],
    previousPaymentId: 'pay-other'
  };
  const server = await refusedGate({ finalRead: conflicting });
  try {
    const { container } = server;
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.match(container.textContent, /referência PIX já foi usada/i, 'the conflicting record keeps the attempt blocked');
    assertAbsent(buttonByText(container, 'Liberar novo registro'), 'a conflicting record wins over the release');
    assert.ok(buttonByText(container, 'Verificar situação novamente'), 'the conflict keeps the verified read available');
    assertAbsent(paymentForm(container), 'a conflicting attempt never authorizes another payment');
    assert.equal(server.lock.at(-1), true, 'a conflicting attempt keeps the host locked');
    assert.equal(server.posts().length, 2, 'the conflict never resends the refused payload');
  } finally { await server.unmount(); }
});

// R4-001 precedence, rule 3: a closing that is no longer billed wins over the release.
test('a refusal verified against a closing that is no longer billed never offers the release', async () => {
  const server = await refusedGate({ finalRead: { ...baseDetail, state: 'PAID', payments: [] } });
  try {
    const { container } = server;
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.match(container.textContent, /não está mais faturado/, 'the unpaid read of a closing that left BILLED is reported');
    assertAbsent(buttonByText(container, 'Liberar novo registro'), 'a closing that is no longer billed wins over the release');
    assertAbsent(paymentForm(container), 'the refused proof is never released for a closing that left BILLED');
    assert.equal(server.lock.at(-1), true, 'a closing that left BILLED keeps the host locked');
  } finally { await server.unmount(); }
});

// R4-001 triangulation: the release is gated behind a verification read the component can trust,
// so a stale or unusable read keeps the refusal locked instead of unlocking it.
test('a refusal verified with an unusable read never offers the release', async () => {
  const server = await refusedGate({ finalRead: { ...baseDetail, payments: [], paymentHistoryStatus: 'failed' } });
  try {
    const { container } = server;
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    assert.match(container.textContent, /leitura desatualizada ou incompleta/, 'an untrustworthy read is reported');
    assertAbsent(buttonByText(container, 'Liberar novo registro'), 'an unusable read never releases the refusal');
    assert.ok(buttonByText(container, 'Tentar verificar novamente'), 'the refused attempt can be verified again');
    assertAbsent(paymentForm(container), 'an unusable read unlocks nothing');
    assert.equal(server.lock.at(-1), true, 'an unusable read keeps the host locked');
  } finally { await server.unmount(); }
});

// R4-001 precedence, rule 4 (last): only a billed closing with no record of the attempt and no
// reference conflict may be released, and the release states what the client cannot prove.
test('the release is only offered last and states that the original attempt may still commit', async () => {
  const server = await refusedGate({ finalRead: { ...baseDetail, payments: [] } });
  try {
    const { container } = server;
    await click(buttonByText(container, 'Verificar situação agora'));
    await settle();
    const release = buttonByText(container, 'Liberar novo registro');
    assert.ok(release, 'a verified refusal of an absent payment offers the release');
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'the release is never a blind resend');
    assertAbsent(paymentForm(container), 'the release only opens the form when the human asks for it');
    assert.match(container.textContent, /pode ainda estar em processamento/, 'the escape states that the original attempt may still be processing');
    assert.match(container.textContent, /um único pagamento por fechamento/, 'the escape states that the server enforces a single payment');
    assert.equal(server.lock.at(-1), true, 'the host stays locked until the release is explicit');

    await click(release);
    await settle();
    const form = paymentForm(container);
    assert.ok(form, 'the release opens a new, human-entered payment');
    assert.equal(container.querySelector('#payment-amount').value, '', 'the new payment starts from a blank amount');
    assert.equal(container.querySelector('#payment-payer-cnpj').value, '', 'the new payment starts from a blank payer');
    assert.equal(container.querySelector('#payment-pix-reference').value, '', 'the new payment starts from a blank reference');
    assert.match(container.textContent, /pode ainda estar em processamento/, 'the released screen keeps stating that the original may still commit');
    assert.match(container.textContent, /um único pagamento por fechamento/, 'the released screen keeps stating the single-payment rule');
    assertAbsent(buttonByText(container, 'Reenviar o mesmo pagamento'), 'the released screen never offers the refused payload');
    assert.equal(server.lock.at(-1), false, 'the release unlocks the host for a new payment');
    assert.equal(server.posts().length, 2, 'the release never sends a payment by itself');

    // A new payload is typed from scratch: the release never reuses the refused proof.
    await submit(form);
    assert.equal(server.posts().length, 2, 'a blank released form never posts the refused proof');
    assert.match(container.textContent, /Informe o valor recebido/, 'the released form validates whatever the human types');
  } finally { await server.unmount(); }
});

// R3-H06: the payment amount is money typed by the operator, so it reads the pt-BR comma like the
// invoice total and never keeps a fraction of a cent.
test('the payment amount reads the Brazilian comma and stores exact cents', async () => {
  const server = await mountPayment();
  try {
    const { container } = server;
    const field = container.querySelector('#payment-amount');
    assert.equal(field.type, 'text', 'a number control drops the comma the operator types');
    type(field, '5525,17');
    assert.equal(field.value, '5.525,17', 'typed digits regroup and keep the comma');
    fillPayment(container, { amount: null, pix: 'PIX-COMMA' });
    await submit(paymentForm(container));
    await settle();
    const post = server.posts()[0];
    assert.equal(post.body.amountCents, 552517, 'the comma is not read as hundreds of thousands');
    assert.equal(Number.isInteger(post.body.amountCents), true);
  } finally { await server.unmount(); }
});

test('a payment amount with more precision than cents rounds to cents', async () => {
  const server = await mountPayment();
  try {
    const { container } = server;
    const field = container.querySelector('#payment-amount');
    type(field, '5525,169921875');
    await act(async () => { field.dispatchEvent(new window.Event('focusout', { bubbles: true })); await tick(); });
    assert.equal(field.value, '5.525,17', 'the artefact of the number control is rounded away');
    fillPayment(container, { amount: null, pix: 'PIX-ARTEFACT' });
    await submit(paymentForm(container));
    await settle();
    assert.equal(server.posts()[0].body.amountCents, 552517);
  } finally { await server.unmount(); }
});

// R3-H06, second half: the QA round re-observed the comma defect in the payment amount because it
// tested the build from before the fix. This pins the exact case on a BILLED closing of R$ 5.526,17:
// typing the invoice value with the pt-BR comma must show that value and pay it in integer cents,
// never 552517 nor the float artefact 5525.169921875.
test('the received amount reads the pt-BR comma of a BILLED closing', async () => {
  const server = await mountPayment({
    closing: { ...baseClosing, invoiceTotalCents: 552617 },
    detail: { ...baseDetail, invoiceTotalCents: 552617 }
  });
  const container = server.container;
  try {
    assert.match(container.textContent, /5\.526,17/, 'the closing shows its invoice value in pt-BR');
    const field = container.querySelector('#payment-amount');
    assert.equal(field.type, 'text', 'the amount is never a native number input, which drops the comma');
    type(field, '5525,17');
    assert.equal(field.value, '5.525,17', 'the comma survives and the amount groups like the rest of the panel');
    assert.doesNotMatch(field.value, /552517|5525\.169921875/, 'never hundreds of thousands and never a float artefact');

    fillPayment(container, { amount: '5525,17', pix: 'PIX-QA-R5-001' });
    await submit(paymentForm(container));
    const refused = server.posts();
    assert.equal(refused.length, 1);
    // The exact-value rule belongs to the API; what this test owns is the amount that leaves the panel.
    assert.equal(refused[0].body.amountCents, 552517, 'the divergent value travels as integer cents, not 552517 reais');
    type(container.querySelector('#payment-amount'), '5526,17');
    assert.equal(container.querySelector('#payment-amount').value, '5.526,17');
    await submit(paymentForm(container));
    const paid = server.posts();
    assert.equal(paid.length, 2, 'the corrected value is submitted once more');
    assert.equal(paid[1].body.amountCents, 552617, 'the payload carries integer cents');
    assert.doesNotMatch(JSON.stringify(paid[1].body), /169921875/);
  } finally { await server.unmount(); }
});

// R4-H03: a payment typed as 07/12/2026 stored "2026-12-07T01:32:18Z" and the history read it in −03:
// "06/12/2026, 22:32:18". The panel now shows the day that was typed, in every zone.
test('the payment history shows the received date that was typed, not shifted by the time', async () => {
  const paidAt = '2026-12-07T01:32:18.000Z';
  const server = await mountPayment({
    closing: { ...baseClosing, state: 'PAID', paidAt, paidAmountCents: 20000, payerCnpj: '11222333000181', pixReference: 'PIX-QA-R5-002' },
    detail: {
      ...baseDetail, state: 'PAID', paidAt, paidAmountCents: 20000,
      payments: [{ id: 'pay-1', source: 'MANUAL', amountCents: 20000, paidAt, payerCnpj: '11222333000181', pixReference: 'PIX-QA-R5-002' }]
    }
  });
  try {
    assert.match(server.container.textContent, /07\/12\/2026/, 'the typed day is shown');
    assert.doesNotMatch(server.container.textContent, /06\/12\/2026|22:32/, 'not the previous day nor a shifted clock');
  } finally { await server.unmount(); }
});
