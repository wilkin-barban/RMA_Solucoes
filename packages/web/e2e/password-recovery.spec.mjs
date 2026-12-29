import { test, expect } from '@playwright/test';

// Recuperação de senha (web): o link «Esqueci minha senha» não existe no login
// ao carregar — ele só aparece depois que um login desta tela recebe o 429 do
// limitador do servidor. O 429 é simulado na rede, como em panel-final, para o
// teste não depender de travar a conta semente com 5 senhas erradas.
test('login: «Esqueci minha senha» só após o 429 e a tela de recuperação mostra as duas vias', async ({ page }) => {
  await page.route('**/api/auth/login', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    return route.fulfill({
      status: 429,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'too_many_requests', message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' })
    });
  });

  await page.goto('/app/');
  const forgot = page.getByRole('button', { name: 'Esqueci minha senha', exact: true });
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
  await expect(forgot).toHaveCount(0);

  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  // The 429 is also announced in the app's blocking dialog; dismiss it first.
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Entendido', exact: true }).click();

  await expect(forgot).toBeVisible();
  await forgot.click();

  // Via B: the form asks for the account e-mail and one MFA/recovery code.
  await expect(page.getByRole('heading', { name: 'Recuperar senha' })).toBeVisible();
  await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Código do aplicativo ou de recuperação', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Verificar código', exact: true })).toBeVisible();

  // Via A: instructions only — reset from the authorized Android phone.
  await expect(page.getByRole('heading', { name: 'Recuperar pelo aplicativo Android' })).toBeVisible();
  await expect(page.getByText('Minha Conta', { exact: true })).toBeVisible();
  await expect(page.getByText('«Redefinir senha»', { exact: true })).toBeVisible();
  await expect(page.getByText(/impressão digital ou o seu rosto/)).toBeVisible();
  await expect(page.getByText(/use a senha nova/)).toBeVisible();
});
