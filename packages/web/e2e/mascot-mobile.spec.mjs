import { test, expect } from '@playwright/test';

// The 390x844 viewport was only covered at unit level (R8-OBS-07): the mascot must
// stay reachable and its chat usable on a real phone-sized browser surface.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('a mascote e o chat funcionam em 390x844', async ({ page }) => {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();

  const launcher = page.getByRole('button', { name: /Abrir (a )?mascote/ });
  await expect(launcher).toBeVisible();
  const box = await launcher.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y + box.height).toBeLessThanOrEqual(844);

  await launcher.tap();
  await expect(page.getByLabel('Sua pergunta')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Sua pergunta')).toHaveCount(0);
});
