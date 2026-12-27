import { test, expect } from '@playwright/test';

const login = async page => {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
};

test('o administrador testa, rascunha e restaura versões no navegador', async ({ page, request }) => {
  const signIn = await request.post('http://127.0.0.1:3211/api/auth/login', { data: { email: 'e2e@example.invalid', password: 'test-password-only' } });
  expect(signIn.ok()).toBeTruthy();
  const session = await signIn.json();
  const auth = { authorization: `Bearer ${session.accessToken}` };
  await login(page);
  await page.getByRole('button', { name: 'Suporte', exact: true }).click();
  const prompt = page.locator('.support-prompt');
  const textarea = prompt.locator('textarea');
  const password = prompt.locator('input[name="password"]');
  const save = prompt.locator('[data-support-target="support-prompt-save"]');
  const trial = prompt.locator('[data-support-target="support-prompt-trial"]');

  await textarea.fill('HISTÓRICA PRIMEIRA VERSÃO DO PROJETO CENTRAL NOTURNA');
  await password.fill('test-password-only');
  await save.click();
  await expect(prompt).toContainText('Versão 1 salva');

  await prompt.locator('[data-support-target="support-prompt-test"]').click();
  await expect(trial).toContainText('Teste aprovado pela validação');
  await expect(trial).toContainText('Para criar:');
  await expect(trial).toContainText('Prévia redigida pelo sistema');

  await textarea.fill('RECHAZADO SEGUNDA VERSÃO DO PROJETO CENTRAL NOTURNA');
  await password.fill('test-password-only');
  await save.click();
  await expect(prompt).toContainText('Versão 2 salva');

  await prompt.locator('[data-support-target="support-prompt-test"]').click();
  await expect(trial).toContainText('Teste rejeitado pela validação');
  await expect(trial).toContainText('Nenhum texto do provedor é mostrado ao operador');
  await expect(trial).not.toContainText('aprovado');
  // The simulated provider output must never reach the DOM, in any form.
  await expect(trial).not.toContainText('Paris is the capital');
  await expect(page.locator('.support-prompt')).not.toContainText('Paris is the capital');

  await prompt.locator('[data-support-target="support-prompt-draft"][data-support-version="1"]').click();
  await expect(textarea).toHaveValue(/HISTÓRICA PRIMEIRA/);
  await expect(prompt).toContainText('Personalizada · versão 2');

  // The draft is tested before restoring: the composed preview proves the historical
  // text was classified (create), not the rejected active one (no preview at all).
  await prompt.locator('[data-support-target="support-prompt-test"]').click();
  await expect(trial).toContainText('Teste aprovado pela validação');
  await expect(trial).toContainText('Para criar:');
  await expect(trial).toContainText('Prévia redigida pelo sistema');
  await expect(trial).not.toContainText('Paris');
  await expect(prompt).toContainText('Personalizada · versão 2');
  const active = await request.get('http://127.0.0.1:3211/api/support/prompt', { headers: auth });
  expect(active.ok()).toBeTruthy();
  const activeBody = await active.json();
  expect(activeBody.version).toBe(2);
  expect(activeBody.content).toContain('RECHAZADO SEGUNDA');
  const historyBefore = await request.get('http://127.0.0.1:3211/api/support/prompt/history', { headers: auth });
  expect((await historyBefore.json()).versions.map(version => version.version)).toEqual([1]);

  await password.fill('test-password-only');
  await prompt.locator('[data-support-target="support-prompt-restore"][data-support-version="1"]').click();
  await expect(prompt).toContainText('Versão 1 restaurada como versão 3');
  await expect(textarea).toHaveValue(/HISTÓRICA PRIMEIRA/);
  const historyAfter = await request.get('http://127.0.0.1:3211/api/support/prompt/history', { headers: auth });
  expect((await historyAfter.json()).versions.map(version => version.version).sort()).toEqual([1, 2]);

  await textarea.fill('FALLA TERCEIRA VERSÃO DO PROJETO CENTRAL NOTURNA');
  await password.fill('test-password-only');
  await save.click();
  await expect(prompt).toContainText('Versão 4 salva');
  await prompt.locator('[data-support-target="support-prompt-test"]').click();
  await expect(prompt).toContainText('O provedor não respondeu');
  await expect(prompt).not.toContainText('Teste aprovado');
  await expect(prompt).toContainText('Personalizada · versão 4');
});

test('o chat normal fica local e /livre usa o provedor com fallback', async ({ page, request }) => {
  const signIn = await request.post('http://127.0.0.1:3211/api/auth/login', { data: { email: 'e2e@example.invalid', password: 'test-password-only' } });
  expect(signIn.ok()).toBeTruthy();
  const session = await signIn.json();
  const setPrompt = async content => {
    const response = await request.put('http://127.0.0.1:3211/api/support/prompt', { data: { currentPassword: 'test-password-only', content }, headers: { authorization: `Bearer ${session.accessToken}` } });
    expect(response.ok(), await response.text()).toBeTruthy();
  };
  await login(page);
  await page.getByRole('button', { name: 'Suporte', exact: true }).click();
  await page.locator('.support-launcher').click();
  const composer = page.locator('#support-question-input');
  const send = page.locator('[data-support-explain="mascot-chat-send"]');

  await composer.fill('Oi');
  await send.click();
  await expect(page.locator('.support-privacy')).toHaveCount(0);
  await expect(page.locator('.support-greeting')).toContainText('Oi, Operador!');

  await setPrompt('PROMPT APROBADO DO PROJETO CENTRAL NOTURNA');
  await composer.fill('/livre Como revisar o fechamento?');
  await send.click();
  await expect(page.getByText('Classificação pelo DeepSeek · resposta redigida pelo sistema.')).toBeVisible();
  await expect(page.getByText(/Fechamento: Rascunho permite revisão/)).toBeVisible();

  await setPrompt('PROMPT FALLA DO PROJETO CENTRAL NOTURNA');
  await composer.fill('/livre Como revisar o fechamento?');
  await send.click();
  await expect(page.locator('.support-privacy')).toHaveCount(1, { timeout: 10000 });
  await expect(page.getByText(/Orientação do módulo/)).toBeVisible();
});

test('R1: nenhum <small> de Suporte abaixo do piso de 13px a 390px', async ({ page }) => {
  // Verificación 27/12/2026, residual R1 (M4 parcial): los <small> de
  // Suporte (prompt de la mascota, «Modelo: …» de la configuración) se
  // medían a 12.8px por el font-size: smaller del UA. Viven en tarjetas de
  // administrador, por eso se miden en esta config y no en la general;
  // login y resumen se miden en responsive-small-floor.spec.mjs.
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.getByRole('button', { name: 'Suporte', exact: true }).click();
  await expect(page.locator('.support-prompt small').first()).toBeAttached();
  const sizes = await page.evaluate(() => [...document.querySelectorAll('small')].map(element => parseFloat(getComputedStyle(element).fontSize)));
  expect(sizes.length, `suporte: ${sizes.length} <small>`).toBeGreaterThan(0);
  expect(Math.min(...sizes), `suporte: tamanhos ${sizes.join(', ')}`).toBeGreaterThanOrEqual(13);
});
