import { test, expect } from '@playwright/test';

// Operator report 16/12/2026: inline messages (CNPJ duplicate / invalid)
// were bare coloured text on the card and hard to read. They must render
// as padded semantic panels at 14px with AA contrast, at phone and
// desktop widths. The e2e database is shared across specs, so the
// client uses unique CNPJs and a ZZZ name that never becomes the
// default scope of later specs.
async function login(page) {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
}

function luminance([r, g, b]) {
  const channel = value => {
    const srgb = value / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

async function expectReadablePanel(locator) {
  await expect(locator).toBeVisible();
  const metrics = await locator.evaluate(element => {
    const style = getComputedStyle(element);
    const rgb = value => value.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
    return {
      fontSize: parseFloat(style.fontSize),
      lineHeight: parseFloat(style.lineHeight),
      padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(parseFloat),
      borderWidth: parseFloat(style.borderTopWidth),
      color: rgb(style.color),
      background: rgb(style.backgroundColor),
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    };
  });
  expect(metrics.fontSize).toBeGreaterThanOrEqual(14);
  expect(metrics.lineHeight).toBeGreaterThanOrEqual(metrics.fontSize * 1.4);
  expect(Math.min(...metrics.padding)).toBeGreaterThanOrEqual(8);
  expect(metrics.borderWidth).toBeGreaterThanOrEqual(1);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  const [lighter, darker] = [luminance(metrics.color), luminance(metrics.background)].sort((a, b) => b - a);
  expect((lighter + 0.05) / (darker + 0.05)).toBeGreaterThanOrEqual(4.5);
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`mensagens inline de CNPJ legíveis em ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await login(page);
    await page.getByRole('button', { name: 'Parâmetros' }).click();
    const openCreate = page.getByRole('button', { name: 'Criar cliente', exact: true });
    const name = page.locator('#client-name');
    const cnpj = page.locator('#client-cnpj');
    const add = page.getByRole('button', { name: 'Salvar cliente', exact: true });

    // Invalid CNPJ: field error as a danger panel under the field.
    await openCreate.click();
    await name.fill('ZZZ Mensagem QA');
    await cnpj.fill('94382967000121');
    await add.click();
    const invalid = page.locator('#client-cnpj-error');
    await expect(invalid).toContainText('Informe um CNPJ válido');
    await expectReadablePanel(invalid);
    await page.screenshot({ path: `test-results/inline-message-cnpj-invalid-${viewport.width}.png` });

    // Valid client, then the same CNPJ again: duplicate explanation panel.
    const validCnpj = viewport.width === 390 ? '12345678000195' : '98765432000198';
    await cnpj.fill(validCnpj);
    await add.click();
    await expect(page.getByText('ZZZ Mensagem QA').first()).toBeVisible();
    await openCreate.click();
    await name.fill('ZZZ Outro QA');
    await cnpj.fill(validCnpj);
    await add.click();
    const duplicate = page.locator('#client-create-error');
    await expect(duplicate).toContainText('já está cadastrado');
    await expectReadablePanel(duplicate);
    const dismiss = page.getByRole('button', { name: 'Agora não' });
    if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
    await duplicate.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/inline-message-cnpj-duplicate-${viewport.width}.png` });
  });
}
