import { test, expect } from '@playwright/test';

// Curated scripts (R8-H04) open with the scope selectors the screen really renders,
// then walk the module controls: advance step by step until the named one is reached.
const advanceTo = async (panel, text) => {
  for (let step = 0; step < 8; step += 1) {
    if ((await panel.textContent()).includes(text)) return;
    await panel.getByRole('button', { name: 'Seguinte' }).click();
  }
  await expect(panel).toContainText(text);
};

test('o tutorial guiado percorre Lançamentos, aponta o primeiro controle e cancela com Escape', async ({ page, request }) => {
  const post = async (path, data, token) => {
    const response = await request.post(`http://127.0.0.1:3201/api${path}`, { data, headers: token ? { authorization: `Bearer ${token}` } : {} });
    expect(response.ok(), `${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
    return response.json();
  };
  const { accessToken } = await post('/auth/login', { email: 'e2e@example.invalid', password: 'test-password-only' });
  const client = await post('/clients', { name: 'Cliente Tutorial', cnpj: '11222333000343' }, accessToken);
  await post('/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, accessToken);

  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
  await page.getByRole('button', { name: 'Lançamentos', exact: true }).click();
  await expect(page.locator('main[data-support-screen="entries"]')).toBeVisible();

  await page.getByRole('button', { name: /Abrir (a )?mascote/ }).click();
  await page.getByLabel('Sua pergunta').fill('/tuto');
  await page.getByRole('button', { name: 'Enviar pergunta' }).click();

  const panel = page.locator('.support-tutorial');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Seletor de cliente');
  await advanceTo(panel, 'Novo atendimento');
  // The beacon marks the real control the step names, not a copy of its label.
  await expect(page.locator('[data-support-marked="true"]')).toHaveText(/Novo atendimento/);

  await panel.getByRole('button', { name: 'Seguinte' }).click();
  await expect(panel).toContainText('Registrar lançamento');

  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('o tutorial de Fechamento abre no módulo ativo e Escape o cancela', async ({ page, request }) => {
  const post = async (path, data, token) => {
    const response = await request.post(`http://127.0.0.1:3201/api${path}`, { data, headers: token ? { authorization: `Bearer ${token}` } : {} });
    expect(response.ok(), `${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
    return response.json();
  };
  const { accessToken } = await post('/auth/login', { email: 'e2e@example.invalid', password: 'test-password-only' });
  const client = await post('/clients', { name: 'Cliente Tutorial Fechamento', cnpj: '11222333000262' }, accessToken);
  const contract = await post('/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, accessToken);

  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
  await page.getByRole('button', { name: 'Fechamento', exact: true }).click();
  await expect(page.locator('main[data-support-screen="closing"]')).toBeVisible();
  // The new client and contract must be the scope the tutorial points at.
  await page.selectOption('#scope-client', client.id);
  await page.selectOption('#scope-contract', contract.id);

  await page.getByRole('button', { name: /Abrir (a )?mascote/ }).click();
  await page.getByLabel('Sua pergunta').fill('/tuto');
  await page.getByRole('button', { name: 'Enviar pergunta' }).click();

  const panel = page.locator('.support-tutorial');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Seletor de cliente');
  await advanceTo(panel, 'Criar rascunho');
  await panel.getByRole('button', { name: 'Seguinte' }).click();
  await expect(panel).toContainText('Enviar para conferência');
  await panel.getByRole('button', { name: 'Seguinte' }).click();
  await expect(panel).toContainText('Abrir PDF A4');

  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});
