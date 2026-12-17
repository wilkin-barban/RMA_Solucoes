import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// Reauditoria 17/12/2026, in a real browser against the real backend. The closing module
// and the assisted wizard used to block «Marcar como faturado» for ANY invoice difference
// and call a larger external invoice "abaixo do total apurado", while the backend only
// refuses a smaller one: a larger invoice is the official document and the amount to
// collect. Each case is seeded through the API (entry, closing, SENT, registered invoice)
// and then driven only through the screen. The e2e database is shared across specs, so
// every client uses a unique CNPJ and a ZZZ name.

const API = 'http://127.0.0.1:3201/api';
const month = new Date().toISOString().slice(0, 7);

async function apiCall(request, method, path, token, data) {
  const response = await request[method](`${API}${path}`, { data, headers: token ? { authorization: `Bearer ${token}` } : {} });
  expect(response.ok(), `${method} ${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
  return response.json();
}
const loginToken = async request => (await apiCall(request, 'post', '/auth/login', null, { email: 'e2e@example.invalid', password: 'test-password-only' })).accessToken;

/** One SENT closing whose registered external invoice differs from the frozen total by `deltaCents`. */
async function seedSentClosing(request, token, name, cnpj, deltaCents) {
  const client = await apiCall(request, 'post', '/clients', token, { name, cnpj });
  const contract = await apiCall(request, 'post', '/contracts', token, { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' });
  await apiCall(request, 'post', `/contracts/${contract.id}/rates`, token, { effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 });
  await apiCall(request, 'post', '/entries', token, {
    clientUuid: randomUUID(), contractId: contract.id, date: `${month}-02`,
    attendance: 'BILLED', start: '08:00', end: '09:00', equipmentIds: [], materials: []
  });
  const summary = await apiCall(request, 'get', `/contracts/${contract.id}/months/${month}/summary`, token);
  const frozenCents = summary.totals.amountCents;
  expect(frozenCents).toBeGreaterThan(1000);
  const closing = await apiCall(request, 'post', '/closings', token, { contractId: contract.id, month });
  await apiCall(request, 'post', `/closings/${closing.id}/transition`, token, { to: 'SENT' });
  const invoiceTotalCents = frozenCents + deltaCents;
  const invoice = await apiCall(request, 'put', `/closings/${closing.id}/invoice`, token, { number: `NF-${name}`, totalCents: invoiceTotalCents, issuedAt: `${month}-02` });
  expect(invoice.differenceCents).toBe(deltaCents);
  return { client, contract, closing, cnpj, frozenCents, invoiceTotalCents };
}
const closingState = async (request, token, id) => (await apiCall(request, 'get', `/closings/${id}`, token)).state;
const amountText = cents => (cents / 100).toFixed(2).replace('.', ',');

async function login(page) {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
}
async function openModule(page, name, screen) {
  await page.getByRole('button', { name, exact: true }).first().click();
  await expect(page.locator(`main[data-support-screen="${screen}"]`)).toBeVisible();
}

test('módulo Fechamento: fatura menor bloqueia com motivo, igual e maior avançam e a maior é paga', async ({ page, request }) => {
  const token = await loginToken(request);
  const smaller = await seedSentClosing(request, token, 'ZZZ Reauditoria Fatura Menor Modulo', '11222333001234', -100);
  const equal = await seedSentClosing(request, token, 'ZZZ Reauditoria Fatura Igual Modulo', '11222333001315', 0);
  const larger = await seedSentClosing(request, token, 'ZZZ Reauditoria Fatura Maior Modulo', '11222333001404', 1000);
  await login(page);
  await openModule(page, 'Fechamento', 'closing');
  const panel = page.locator('#closing-invoice-difference');
  const advance = page.getByRole('button', { name: 'Marcar como faturado', exact: true });
  const scopeTo = async seeded => {
    await page.selectOption('#scope-client', seeded.client.id);
    await page.selectOption('#scope-contract', seeded.contract.id);
    await expect(panel).toHaveCount(1);
    await expect(panel).toBeVisible();
  };

  // Smaller: one readable panel, the button disabled and described by that panel.
  await scopeTo(smaller);
  await expect(panel).toContainText(/Faltam R\$\s1,00/);
  await expect(panel).toContainText('não pode ser marcado como faturado nem pago');
  await expect(advance).toBeDisabled();
  await expect(advance).toHaveAttribute('aria-describedby', 'closing-invoice-difference');
  expect(await closingState(request, token, smaller.closing.id)).toBe('SENT');

  // Equal: it matches and advances.
  await scopeTo(equal);
  await expect(panel).toContainText('Total da fatura confere com o total apurado do mês.');
  await expect(advance).toBeEnabled();
  await advance.click();
  await expect(page.locator('.status-BILLED').first()).toBeVisible();
  expect(await closingState(request, token, equal.closing.id)).toBe('BILLED');

  // Larger: warned as the official document, never called smaller, and it advances.
  await scopeTo(larger);
  await expect(panel).toContainText(/Diferença de R\$\s10,00 a maior/);
  await expect(panel).toContainText('documento oficial deste fechamento e o valor a cobrar');
  await expect(panel).toContainText('você pode marcar como faturado');
  await expect(page.locator('main')).not.toContainText('abaixo do total apurado');
  await expect(advance).toBeEnabled();
  await advance.click();
  await expect(page.locator('.status-BILLED').first()).toBeVisible();
  expect(await closingState(request, token, larger.closing.id)).toBe('BILLED');

  // And then the official, larger amount is the one that gets paid.
  await page.locator('#payment-amount').pressSequentially(amountText(larger.invoiceTotalCents));
  await page.locator('#payment-payer-cnpj').fill(larger.cnpj);
  await page.locator('#payment-pix-reference').fill(`PIX-REAUDITORIA-${randomUUID()}`);
  await page.getByRole('button', { name: 'Registrar pagamento', exact: true }).click();
  await expect(page.locator('.status-PAID').first()).toBeVisible();
  const paid = await apiCall(request, 'get', `/closings/${larger.closing.id}`, token);
  expect(paid.state).toBe('PAID');
  expect(paid.paidAmountCents).toBe(larger.invoiceTotalCents);
});

test('assistente: fatura menor bloqueia com motivo, igual e maior avançam', async ({ page, request }) => {
  const token = await loginToken(request);
  const smaller = await seedSentClosing(request, token, 'ZZZ Reauditoria Fatura Menor Assistente', '11222333001587', -100);
  const equal = await seedSentClosing(request, token, 'ZZZ Reauditoria Fatura Igual Assistente', '11222333001668', 0);
  const larger = await seedSentClosing(request, token, 'ZZZ Reauditoria Fatura Maior Assistente', '11222333001749', 1000);
  await login(page);
  await openModule(page, 'Visão geral', 'overview');

  // The SENT step of the wizard has no invoice form, so the shared difference panel is
  // the one explanation of smaller / equal / larger there.
  const reachClosingStep = async seeded => {
    await page.getByRole('button', { name: /Fechamento assistido/ }).click();
    const wizard = page.locator('.wizard-panel');
    await wizard.locator('select').first().selectOption(seeded.contract.id);
    await wizard.getByRole('button', { name: 'Próximo', exact: true }).click();
    await expect(wizard).toContainText('Passo 2 de 3');
    await wizard.getByRole('button', { name: 'Próximo', exact: true }).click();
    await expect(wizard).toContainText('Passo 3 de 3');
    await expect(wizard.locator('#invoice-number')).toHaveCount(0);
    const panel = wizard.locator('#wizard-invoice-difference');
    await expect(panel).toHaveCount(1);
    await expect(panel).toBeVisible();
    return { wizard, panel, advance: wizard.getByRole('button', { name: 'Marcar como faturado', exact: true }) };
  };

  const blocked = await reachClosingStep(smaller);
  await expect(blocked.panel).toContainText(/Faltam R\$\s1,00/);
  await expect(blocked.panel).toContainText('no módulo Fechamento');
  await expect(blocked.panel).toContainText('«Marcar como faturado» fica bloqueado');
  await expect(blocked.advance).toBeDisabled();
  await expect(blocked.advance).toHaveAttribute('aria-describedby', 'wizard-invoice-difference');
  await blocked.wizard.getByRole('button', { name: 'Cancelar', exact: true }).click();
  expect(await closingState(request, token, smaller.closing.id)).toBe('SENT');

  for (const [seeded, expected] of [
    [equal, 'Total da fatura confere com o total apurado do mês.'],
    [larger, 'documento oficial deste fechamento e o valor a cobrar']
  ]) {
    const step = await reachClosingStep(seeded);
    await expect(step.panel).toContainText(expected);
    if (seeded === larger) {
      await expect(step.panel).toContainText(/Diferença de R\$\s10,00 a maior/);
      await expect(step.wizard).not.toContainText('abaixo do total apurado');
    }
    await expect(step.advance).toBeEnabled();
    await step.advance.click();
    await expect(page.getByText('Fechamento atualizado com sucesso.')).toBeVisible();
    await page.getByRole('button', { name: 'Entendido', exact: true }).click();
    expect(await closingState(request, token, seeded.closing.id)).toBe('BILLED');
  }
});
