import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

// Auditoria final 17/12/2026 — painel, in a real browser: one client context
// across modules and reload, no machine of the previous client while loading,
// slow saves with a spinner and one result, parts under their own row, a real
// downloaded PDF, Parameters search, and the phone layout. Shared e2e
// database: unique CNPJs and ZZZ names.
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
async function seed(request, token, name, cnpj) {
  const client = await post(request, '/clients', { name, cnpj }, token);
  const contract = await post(request, '/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, token);
  await post(request, `/contracts/${contract.id}/rates`, { effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }, token);
  return { client, contract };
}
async function login(page) {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
}
async function openModule(page, name, screen) {
  await page.locator(`[data-support-target="nav-${screen}"]`).click();
  await expect(page.locator(`main[data-support-screen="${screen}"]`)).toBeVisible();
}
const slow = (page, pattern, ms, method = 'POST') => page.route(pattern, async route => {
  if (route.request().method() === method) await new Promise(resolve => setTimeout(resolve, ms));
  await route.continue();
});

test('contexto único entre módulos e recarga; máquinas do anterior nunca acionáveis', async ({ page, request }) => {
  const token = await tokenOf(request);
  const a = await seed(request, token, 'ZZZ Final Contexto A', '11222333001820');
  const b = await seed(request, token, 'ZZZ Final Contexto B', '11222333001900');
  await post(request, '/equipments', { clientId: a.client.id, name: 'Máquina Alfa Final', category: 'flow' }, token);
  await post(request, '/equipments', { clientId: b.client.id, name: 'Máquina Beta Final', category: 'flow' }, token);
  await login(page);
  await openModule(page, 'Lançamentos', 'entries');
  await page.selectOption('#scope-client', a.client.id);
  await expect(page.getByText('Máquina Alfa Final')).toBeVisible();

  // The new client's machines take their time: the old ones are gone at once.
  await slow(page, `**/api/equipments?clientId=${b.client.id}`, 1600, 'GET');
  await page.selectOption('#scope-client', b.client.id);
  await expect(page.getByText('Carregando equipamentos deste cliente…')).toBeVisible();
  await expect(page.getByText('Máquina Alfa Final')).toHaveCount(0);
  await expect(page.getByText('Máquina Beta Final')).toBeVisible({ timeout: 6000 });

  for (const [name, screen] of [['Fechamento', 'closing'], ['Visão geral', 'overview'], ['Equipamentos', 'equipment'], ['Lançamentos', 'entries']]) {
    await openModule(page, name, screen);
    await expect(page.locator('#scope-client'), name).toHaveValue(b.client.id);
  }
  await openModule(page, 'Parâmetros', 'parameters');
  await expect(page.locator('[aria-label="Cadeia de parametrização"]')).toContainText('ZZZ Final Contexto B');

  await page.reload();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
  await expect(page.locator('#scope-client')).toHaveValue(b.client.id, { timeout: 8000 });
});

test('guardado lento com spinner e um só resultado; hora, espaços, prévia e peças na linha', async ({ page, request }) => {
  const token = await tokenOf(request);
  const { client, contract } = await seed(request, token, 'ZZZ Final Guardado', '11222333002044');
  const machine = await post(request, '/equipments', { clientId: client.id, name: 'Flow Pack Final', category: 'flow' }, token);
  for (const day of ['02', '03', '04', '06', '07', '08']) {
    await post(request, '/entries', { clientUuid: randomUUID(), contractId: contract.id, date: `${month}-${day}`, attendance: 'BILLED', start: '08:00', end: '09:00', equipmentIds: [machine.id], materials: [] }, token);
  }
  const entryPosts = [];
  page.on('request', sent => { if (new URL(sent.url()).pathname === '/api/entries' && sent.method() === 'POST') entryPosts.push(sent.postDataJSON()); });
  await login(page);
  await openModule(page, 'Lançamentos', 'entries');
  await page.selectOption('#scope-client', client.id);
  await expect(page.getByText('Flow Pack Final').first()).toBeVisible();

  // An incomplete time is named, never a generic refusal.
  const times = page.locator('input[placeholder="HH:MM"]');
  await page.locator('#entry-date').fill(`${day}/${monthNumber}/${year}`);
  await times.nth(0).fill('10:0');
  await times.nth(0).press('Tab');
  await expect(page.getByText(/O horário 10:0 não é válido/)).toBeVisible();
  await page.getByRole('button', { name: 'Salvar lançamento', exact: true }).click();
  await expect(page.getByText(/Informe o início do atendimento em HH:MM/)).toBeVisible();
  expect(entryPosts).toEqual([]);

  // Typing over the full field reads the new time; spaces survive typing.
  await times.nth(0).fill('08:00');
  await times.nth(0).click();
  await times.nth(0).pressSequentially('2100');
  await expect(times.nth(0)).toHaveValue('21:00');
  await times.nth(1).fill('22:00');
  await page.getByLabel('Observação').pressSequentially('QA observação com espaços');
  await slow(page, '**/api/entries', 1400);
  const saveButton = page.getByRole('button', { name: /Salvar lançamento|Salvando/ });
  await saveButton.click();
  await expect(page.getByRole('button', { name: /Salvando…/ })).toBeDisabled();
  await expect(page.locator('.save-spinner')).toBeVisible();
  await page.evaluate(() => document.querySelector('form')?.requestSubmit());
  await expect(page.getByText(new RegExp(`Lançamento de ${day}/${monthNumber}/${year} salvo`))).toBeVisible({ timeout: 8000 });
  expect(entryPosts.length).toBe(1);
  expect(entryPosts[0].note).toBe('QA observação com espaços');
  expect(entryPosts[0].start).toBe('21:00');
  // No hypothetical 08:00-17:00 preview after the save.
  await page.waitForTimeout(600);
  await expect(page.getByText('prévia da visita')).toHaveCount(0);

  // Parts open under their own row, in view, and a slow part saves once.
  const row = page.locator('tr', { hasText: `02/${monthNumber}/${year}` }).first();
  await row.getByRole('button', { name: 'Peças', exact: true }).click();
  const panel = page.locator('.parts-panel');
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  const view = page.viewportSize();
  expect(box.y).toBeLessThan(view.height);
  await panel.getByLabel('Nome', { exact: true }).pressSequentially('Sensor de Teste Final');
  await panel.getByLabel(/Custo/).fill('99,90');
  await slow(page, '**/api/parts', 1200);
  await panel.getByRole('button', { name: 'Adicionar peça', exact: true }).click();
  await expect(panel.getByRole('button', { name: /Salvando peça…/ })).toBeDisabled();
  await expect(panel.getByText('Peça adicionada.')).toBeVisible({ timeout: 8000 });
  await expect(panel.getByText('Sensor de Teste Final')).toBeVisible();

  // Internal spaces typed key by key survive the whole path (the audit loss
  // was the automated session, not a trim in the panel or the API).
  await openModule(page, 'Equipamentos', 'equipment');
  await page.getByPlaceholder('Ex.: Forno Turbo 1').pressSequentially('Forno de Teste Final');
  await page.getByRole('button', { name: 'Adicionar à frota' }).click();
  await expect(page.getByText('Forno de Teste Final').first()).toBeVisible({ timeout: 8000 });
});

test('fechamento: rascunho, PDF baixado real, envio e fatura com feedback', async ({ page, request }) => {
  const token = await tokenOf(request);
  const { client, contract } = await seed(request, token, 'ZZZ Final Fechamento', '11222333002125');
  await post(request, '/entries', { clientUuid: randomUUID(), contractId: contract.id, date: `${month}-02`, attendance: 'BILLED', start: '08:00', end: '10:00', equipmentIds: [], materials: [] }, token);
  await login(page);
  await openModule(page, 'Fechamento', 'closing');
  await page.selectOption('#scope-client', client.id);
  await slow(page, '**/api/closings', 1000);
  await page.getByRole('button', { name: 'Criar rascunho', exact: true }).click();
  await expect(page.locator('.save-spinner').first()).toBeVisible();
  await expect(page.getByText('Rascunho do fechamento criado.')).toBeVisible({ timeout: 8000 });

  const [downloaded] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Baixar PDF A4', exact: true }).click()
  ]);
  expect(downloaded.suggestedFilename()).toBe(`fechamento-${month}.pdf`);
  const bytes = await readFile(await downloaded.path());
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(1000);
  await expect(page.getByText(`PDF baixado: fechamento-${month}.pdf.`)).toBeVisible();

  await page.getByRole('button', { name: 'Enviar para conferência', exact: true }).click();
  await expect(page.getByText('Fechamento enviado para conferência.')).toBeVisible({ timeout: 8000 });
  await page.locator('#invoice-number').fill('QA-FINAL-1');
  await page.locator('#invoice-total').fill('400,00');
  await page.getByRole('button', { name: 'Salvar fatura', exact: true }).click();
  await expect(page.getByText('Fatura externa registrada.')).toBeVisible({ timeout: 8000 });
  await expect(page.locator('.dialog-panel')).toHaveCount(0);
});

test('móvel: busca em Parâmetros, tabela legível, notificações, mascote e comando seguro', async ({ page, request }) => {
  const token = await tokenOf(request);
  const { client, contract } = await seed(request, token, 'ZZZ Final Móvel Nome Comprido', '11222333002206');
  const other = await seed(request, token, 'ZZZ Final Outro', '11222333002397');
  const machine = await post(request, '/equipments', { clientId: client.id, name: 'Câmara Fria Móvel', category: 'fria' }, token);
  await post(request, '/entries', { clientUuid: randomUUID(), contractId: contract.id, date: `${month}-02`, attendance: 'BILLED', start: '08:00', end: '10:00', equipmentIds: [machine.id], materials: [] }, token);
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);

  await openModule(page, 'Parâmetros', 'parameters');
  await page.locator('#client-search').fill('móvel nome');
  await expect(page.getByText(/1 cliente\(s\)/)).toBeVisible();
  await page.getByRole('button', { name: 'Selecionar ZZZ Final Móvel Nome Comprido' }).click();
  await expect(page.locator('[aria-label="Cadeia de parametrização"]')).toContainText('ZZZ Final Móvel Nome Comprido');
  await expect(page.getByRole('heading', { name: /Contratos de ZZZ Final Móvel/ })).toBeVisible();
  expect(other.client.id).not.toBe(client.id);

  await openModule(page, 'Lançamentos', 'entries');
  await expect(page.locator('#scope-client')).toHaveValue(client.id);
  const overflow = await page.evaluate(() => {
    const table = document.querySelector('.entries-table');
    return { doc: document.documentElement.scrollWidth - window.innerWidth, table: table ? table.scrollWidth - table.clientWidth : 0 };
  });
  expect(overflow.doc).toBeLessThanOrEqual(1);
  expect(overflow.table).toBeLessThanOrEqual(1);
  await expect(page.getByRole('button', { name: 'Peças', exact: true }).first()).toBeVisible();

  // The last action can always scroll clear of the fixed mascot.
  const saveButton = page.getByRole('button', { name: 'Salvar lançamento', exact: true });
  await saveButton.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const hit = await saveButton.evaluate(node => {
    const box = node.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return top === node || node.contains(top);
  });
  expect(hit, 'a mascote não tapa Salvar').toBeTruthy();

  await page.locator('[data-support-target="global-notifications"]').click();
  const panel = page.locator('.notification-panel');
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');

  // Safe command in the menu, no AI: it really opens Lançamentos.
  await openModule(page, 'Suporte', 'support');
  await page.getByRole('button', { name: /Abrir (a )?mascote/ }).click();
  await page.getByRole('button', { name: 'Comandos da mascote' }).click();
  await page.getByRole('menuitem', { name: 'Mostrar Lançamentos' }).click();
  await expect(page.locator('main[data-support-screen="entries"]')).toBeVisible();
});
