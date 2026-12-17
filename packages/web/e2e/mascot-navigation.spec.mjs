import { test, expect } from '@playwright/test';

// A menu entry asked for in the local mascot chat really opens that module,
// through the shell navigation; any other control is only highlighted. The
// questions below are answered by the local catalogue, so no AI is involved
// and no business record has to be seeded for the menu to exist.

async function login(page) {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
}

async function askMascot(page, question) {
  await page.getByRole('button', { name: /Abrir (a )?mascote/ }).click();
  await page.getByLabel('Sua pergunta').fill(question);
  await page.getByRole('button', { name: 'Enviar pergunta' }).click();
}

test('«Mostrar Lançamentos» no chat local abre Lançamentos vindo de outro módulo', async ({ page }) => {
  await login(page);
  await page.locator('[data-support-target="nav-support"]').click();
  await expect(page.locator('main[data-support-screen="support"]')).toBeVisible();

  await askMascot(page, 'Mostrar Lançamentos');

  // The module itself opened: not a highlight on the menu entry, and the
  // chat closed because the navigation really happened.
  await expect(page.locator('main[data-support-screen="entries"]')).toBeVisible();
  await expect(page.locator('[data-support-target="nav-entries"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByLabel('Sua pergunta')).toHaveCount(0);
  await expect(page.locator('[data-support-marked="true"]')).toHaveCount(0);
});

test('o botão «Mostrar Lançamentos» de um controle de outro módulo também navega', async ({ page }) => {
  await login(page);
  await page.locator('[data-support-target="nav-support"]').click();
  await expect(page.locator('main[data-support-screen="support"]')).toBeVisible();

  // Salvar lançamento lives in Lançamentos, so the local answer can only
  // offer the module; that offered action must open it, not point at the menu.
  await askMascot(page, 'Onde fica Salvar lançamento?');
  const show = page.getByRole('button', { name: 'Mostrar Lançamentos', exact: true });
  await expect(show).toBeVisible();
  await show.click();

  await expect(page.locator('main[data-support-screen="entries"]')).toBeVisible();
  await expect(page.locator('[data-support-target="nav-entries"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByLabel('Sua pergunta')).toHaveCount(0);
  await expect(page.locator('[data-support-marked="true"]')).toHaveCount(0);
});

test('um controle que não é do menu só é destacado, nunca executado', async ({ page }) => {
  const writes = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    // Signing in and the shell's own notification refresh are ambient, not
    // the control being shown.
    if (path.startsWith('/api/') && request.method() !== 'GET' && !path.startsWith('/api/auth/') && path !== '/api/notifications/refresh') {
      writes.push(`${request.method()} ${path}`);
    }
  });
  await login(page);
  await expect(page.locator('main[data-support-screen="overview"]')).toBeVisible();

  await askMascot(page, 'Para que serve Novo cliente e contrato?');
  await page.getByRole('button', { name: 'Mostrar Novo cliente e contrato', exact: true }).click();

  // Highlighted in place: the wizard that a real click would open stays
  // closed, the module does not change and nothing was written.
  await expect(page.locator('[data-support-target="overview-client-wizard"][data-support-marked="true"]')).toBeVisible();
  await expect(page.locator('.wizard-panel')).toHaveCount(0);
  await expect(page.locator('main[data-support-screen="overview"]')).toBeVisible();
  expect(writes).toEqual([]);
});
