import { test, expect } from '@playwright/test';

// Auditoria 1712I, E4, in a real browser: a contract with NO vigência at all.
// - A Cobrado visit on an uncovered date used to save anyway and only fail
//   later, per row, as «Erro · recalcular». Now the preview names the block
//   and the save itself is refused: the panel says the launch was not saved,
//   the form keeps what was typed, and nothing reaches the list or the API.
// - The same date as Sem cobrança saves fine at R$ 0,00 — zero-value visits
//   never needed a schedule, and the warning must not read as their block.
const API = 'http://127.0.0.1:3201/api';
// The scenario calendar follows the run date in local time — the same clock the
// app reads (localDateISO). The visit below is dated today itself: a fixed
// early-month day is still in the future on the first days of a month, and the
// future-visit confirmation (a product guard this scenario is not about) would
// intercept the save before the behavior under test is reached.
const todayISO = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const month = todayISO.slice(0, 7);
const [year, monthNumber] = month.split('-');
const day = todayISO.slice(8, 10);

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
async function typeTime(field, digits) {
  await field.click();
  await field.pressSequentially(digits, { delay: 60 });
  await expect(field).toHaveValue(`${digits.slice(0, 2)}:${digits.slice(2)}`);
}

test('E4: cobrado sem vigência não salva; sem cobrança salva a zero na mesma data', async ({ page, request }) => {
  const token = await tokenOf(request);
  const client = await post(request, '/clients', { name: 'ZZZ E4 Sem Vigência', cnpj: '11222333004411' }, token);
  const contract = await post(request, '/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, token);
  // No /rates call on purpose: this contract has no vigência covering any date.

  await login(page);
  await openModule(page, 'entries');
  await page.selectOption('#scope-client', client.id);
  await expect(page.getByText('Nenhum lançamento neste mês.')).toBeVisible();

  const form = page.locator('form', { has: page.getByRole('button', { name: 'Salvar lançamento', exact: true }) });
  const times = page.locator('input[placeholder="HH:MM"]');
  await page.locator('#entry-date').fill(`${day}/${monthNumber}/${year}`);
  await typeTime(times.nth(0), '0900');
  await typeTime(times.nth(1), '1200');

  // The preview names the block for a charged visit, in blocking words.
  await expect(page.getByText(/O lançamento não será salvo enquanto a data não tiver vigência/)).toBeVisible({ timeout: 8000 });

  await page.getByRole('button', { name: 'Salvar lançamento', exact: true }).click();
  await expect(page.getByText(/O lançamento não foi salvo\. O cálculo não foi concluído/)).toBeVisible({ timeout: 8000 });
  // What was typed stays in the form, and nothing was persisted anywhere.
  await expect(times.nth(0)).toHaveValue('09:00');
  await expect(times.nth(1)).toHaveValue('12:00');
  await expect(page.getByText('Nenhum lançamento neste mês.')).toBeVisible();
  const listed = await request.get(`${API}/entries?contractId=${contract.id}&month=${month}`, { headers: { authorization: `Bearer ${token}` } });
  expect(listed.ok()).toBeTruthy();
  expect(await listed.json()).toHaveLength(0);

  // Same date, zero-value type: saves at R$ 0,00, with no blocking message.
  await form.locator('select').selectOption('UNBILLED_SERVICE');
  await page.getByRole('button', { name: 'Salvar lançamento', exact: true }).click();
  await expect(page.getByText(new RegExp(`Lançamento de ${day}/${monthNumber}/${year} salvo`))).toBeVisible({ timeout: 8000 });
  await expect(page.getByText(/O lançamento não foi salvo/)).toHaveCount(0);
  const row = page.locator('table.entries-table tbody tr').first();
  await expect(row).toContainText('Sem cobrança');
  await expect(row).toContainText('R$ 0,00');
  const after = await request.get(`${API}/entries?contractId=${contract.id}&month=${month}`, { headers: { authorization: `Bearer ${token}` } });
  expect(await after.json()).toHaveLength(1);
});
