import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// Reauditoria 17/12/2026, N1–N5, in a real browser: the wizard asks for the
// amount that defines the modality and refuses R$ 0,00; a sole machine is
// preselected in a new visit and the saved form comes back clean; a
// below-total invoice turns the mascot's reminder and radar into the block
// they are; and Parâmetros keeps "Novo contrato" apart from the edited one.
// Shared e2e database: unique CNPJs and ZZZ names.
const API = 'http://127.0.0.1:3201/api';
// The scenario calendar follows the run date in local time — the same clock the
// app reads (localDateISO). The saved visit is dated today itself: a fixed
// early-month day is still in the future on the first days of a month, and the
// future-visit confirmation would intercept the save. The second typed date is
// the 1st — another day of the month that is never in the future (on the 1st it
// coincides with today, the only such day).
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const month = today.slice(0, 7);
const [year, monthNumber] = month.split('-');
const day = today.slice(8, 10);

async function post(request, path, data, token) {
  const response = await request.post(`${API}${path}`, { data, headers: token ? { authorization: `Bearer ${token}` } : {} });
  expect(response.ok(), `${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
  return response.json();
}
const tokenOf = async request => (await post(request, '/auth/login', { email: 'e2e@example.invalid', password: 'test-password-only' })).accessToken;
async function login(page) {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
}
async function openModule(page, screen) {
  await page.locator(`[data-support-target="nav-${screen}"]`).click();
  await expect(page.locator(`main[data-support-screen="${screen}"]`)).toBeVisible();
}
async function typeAmount(field, text) {
  await field.click();
  await field.press('Control+A');
  await field.press('Backspace');
  await field.pressSequentially(text);
  await expect(field).toHaveValue(text);
}

test('N3: o assistente pede a mensalidade e o abono, e recusa R$ 0,00', async ({ page }) => {
  const contractWrites = [];
  page.on('request', sent => {
    const path = new URL(sent.url()).pathname;
    if (/\/api\/contracts(\/|$)/.test(path) && sent.method() === 'POST' && !sent.url().includes('/rates')) contractWrites.push(sent.postDataJSON());
  });
  await login(page);

  // Fixed monthly: advancing with the untouched R$ 0,00 is refused by name.
  await page.getByRole('button', { name: /Novo cliente e contrato/ }).click();
  const wizard = page.locator('.wizard-panel');
  await wizard.getByLabel('Nome do cliente').fill('ZZZ N3 Mensal');
  await wizard.getByLabel('CNPJ', { exact: true }).fill('11222333003105');
  await wizard.getByRole('button', { name: 'Próximo', exact: true }).click();
  await wizard.getByLabel(/Tipo de contrato/).selectOption('FIXED_MONTHLY');
  await wizard.getByRole('button', { name: 'Próximo', exact: true }).click();
  await expect(wizard.getByText(/mensalidade maior que zero/)).toBeVisible();
  await expect(wizard.locator('input[name="monthlyFee"]')).toBeVisible();
  await typeAmount(wizard.locator('input[name="monthlyFee"]'), '1.500,00');
  await wizard.getByRole('button', { name: 'Próximo', exact: true }).click();
  await wizard.getByRole('button', { name: 'Criar cliente e contrato', exact: true }).click();
  await expect(page.getByText('Cliente, contrato e vigência cadastrados com sucesso.')).toBeVisible();
  await page.getByRole('button', { name: 'Entendi', exact: true }).click();
  expect(contractWrites.at(-1)).toMatchObject({ contractType: 'FIXED_MONTHLY', monthlyFeeCents: 150000 });

  // Retainer: the wizard asks for the fee and the included visits.
  await page.getByRole('button', { name: /Novo cliente e contrato/ }).click();
  await wizard.getByLabel('Nome do cliente').fill('ZZZ N3 Abono');
  await wizard.getByLabel('CNPJ', { exact: true }).fill('11222333003288');
  await wizard.getByRole('button', { name: 'Próximo', exact: true }).click();
  await wizard.getByLabel(/Modalidade/).selectOption('RETAINER_WITH_INCLUDED_VISITS');
  await wizard.getByLabel(/Visitas incluídas/).fill('2');
  await typeAmount(wizard.locator('input[name="retainer"]'), '800,00');
  await wizard.getByRole('button', { name: 'Próximo', exact: true }).click();
  await wizard.getByRole('button', { name: 'Criar cliente e contrato', exact: true }).click();
  await expect(page.getByText('Cliente, contrato e vigência cadastrados com sucesso.')).toBeVisible();
  await page.getByRole('button', { name: 'Entendi', exact: true }).click();
  expect(contractWrites.at(-1)).toMatchObject({ billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2, retainerFeeCents: 80000 });
});

test('N4/N2: máquina única pré-selecionada; após salvar, formulário limpo e sem prévia', async ({ page, request }) => {
  const token = await tokenOf(request);
  const client = await post(request, '/clients', { name: 'ZZZ N4 Máquina Única', cnpj: '11222333003369' }, token);
  const contract = await post(request, '/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, token);
  await post(request, `/contracts/${contract.id}/rates`, { effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }, token);
  const machine = await post(request, '/equipments', { clientId: client.id, name: 'Flow N4 Única', category: 'flow' }, token);
  const entryPosts = [];
  page.on('request', sent => { if (new URL(sent.url()).pathname === '/api/entries' && sent.method() === 'POST') entryPosts.push(sent.postDataJSON()); });

  await login(page);
  await openModule(page, 'entries');
  await page.selectOption('#scope-client', client.id);
  const machineBox = page.locator('label', { hasText: 'Flow N4 Única' }).locator('input[type="checkbox"]');
  await expect(machineBox).toBeChecked();

  const times = page.locator('input[placeholder="HH:MM"]');
  await page.locator('#entry-date').fill(`${day}/${monthNumber}/${year}`);
  await times.nth(0).fill('10:00');
  await times.nth(1).fill('11:00');
  await page.getByRole('button', { name: 'Salvar lançamento', exact: true }).click();
  await expect(page.getByText(new RegExp(`Lançamento de ${day}/${monthNumber}/${year} salvo`))).toBeVisible({ timeout: 8000 });
  expect(entryPosts).toHaveLength(1);
  expect(entryPosts[0].equipmentIds).toEqual([machine.id]);

  // The saved form is a clean new visit: back to the default window, but no
  // hypothetical preview — and typing only a new date does not revive it.
  await expect(times.nth(0)).toHaveValue('08:00');
  await expect(times.nth(1)).toHaveValue('17:00');
  await page.waitForTimeout(700);
  await expect(page.getByText('prévia da visita')).toHaveCount(0);
  await page.locator('#entry-date').fill(`01/${monthNumber}/${year}`);
  await page.waitForTimeout(700);
  await expect(page.getByText('prévia da visita')).toHaveCount(0);
});

test('N1: fatura abaixo do total vira bloqueio no radar/lembrete da mascote', async ({ page, request }) => {
  const token = await tokenOf(request);
  const client = await post(request, '/clients', { name: 'ZZZ N1 Fatura Menor', cnpj: '11222333003440' }, token);
  const contract = await post(request, '/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, token);
  await post(request, `/contracts/${contract.id}/rates`, { effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }, token);
  await post(request, '/entries', { clientUuid: randomUUID(), contractId: contract.id, date: `${month}-02`, attendance: 'BILLED', start: '08:00', end: '10:00', equipmentIds: [], materials: [] }, token);
  const closing = await post(request, '/closings', { contractId: contract.id, month }, token);
  await post(request, `/closings/${closing.id}/transition`, { to: 'SENT' }, token);
  const invoice = await request.put(`${API}/closings/${closing.id}/invoice`, { data: { number: 'N1-MENOR', totalCents: 10000, issuedAt: today }, headers: { authorization: `Bearer ${token}` } });
  expect(invoice.ok(), `invoice: ${invoice.status()} ${await invoice.text()}`).toBeTruthy();

  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.selectOption('#scope-client', client.id);
  const notice = page.locator('.support-nudge').filter({ hasText: /fatura externa/i }).first();
  await expect(notice).toBeVisible({ timeout: 20000 });
  await expect(notice).toContainText(/abaixo do total apurado/);
  // Whichever surface won (radar or reminder), the whole panel and its
  // close control start inside the phone viewport.
  const box = await notice.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  const close = notice.getByRole('button', { name: /Fechar/ }).first();
  const closeBox = await close.boundingBox();
  expect(closeBox.y).toBeGreaterThanOrEqual(0);
  expect(closeBox.y + closeBox.height).toBeLessThanOrEqual(844);
});

test('N5: Parâmetros separa o «Novo contrato» do contrato editado', async ({ page, request }) => {
  const token = await tokenOf(request);
  const client = await post(request, '/clients', { name: 'ZZZ N5 Parâmetros', cnpj: '11222333003520' }, token);
  await post(request, '/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'FIXED_MONTHLY', monthlyFeeCents: 150000, paymentTermDays: 30 }, token);

  await login(page);
  await openModule(page, 'parameters');
  await page.getByRole('button', { name: 'Selecionar ZZZ N5 Parâmetros' }).click();
  await expect(page.getByRole('heading', { name: 'Contratos de ZZZ N5 Parâmetros' })).toBeVisible();
  const createForm = page.locator('form[aria-label="Novo contrato"]');
  await expect(page.getByRole('heading', { name: 'Novo contrato', exact: true })).toBeVisible();
  await expect(page.getByText(/não altera o contrato selecionado acima/)).toBeVisible();

  await page.getByRole('button', { name: 'Editar contrato', exact: true }).first().click();
  const editForm = page.locator('form', { has: page.getByRole('button', { name: 'Salvar contrato', exact: true }) });
  await editForm.getByLabel(/Prazo de pagamento/).fill('45');
  await editForm.getByRole('button', { name: 'Salvar contrato', exact: true }).click();
  await expect(page.getByText(/Prazo: 45 dias/)).toBeVisible({ timeout: 8000 });

  // After the edit, the create form still reads as a fresh, blank new
  // contract — not as the values just saved.
  await expect(page.getByRole('heading', { name: 'Novo contrato', exact: true })).toBeVisible();
  await expect(createForm.locator('input[name="monthlyFee"]')).toHaveValue('0,00');
});
