import { test, expect } from '@playwright/test';

const signInAndOpenSupport = async page => {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
  // Support has no radar or operational reminder, so the mascot stays in its idle animation.
  await page.getByRole('button', { name: 'Suporte', exact: true }).click();
  await expect(page.locator('main[data-support-screen="support"]')).toBeVisible();
  await expect(page.locator('.rma-mascot')).toBeVisible();
};

const animationRows = page => page.locator('.rma-mascot').evaluate(root =>
  [...root.querySelectorAll('*')].map(node => {
    const style = getComputedStyle(node);
    return { name: style.animationName, duration: style.animationDuration, count: style.animationIterationCount };
  }));

test.describe('movimento reduzido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('a mascote fica parada quando o sistema pede movimento reduzido', async ({ page }) => {
    await signInAndOpenSupport(page);
    const running = (await animationRows(page)).filter(row => row.name !== 'none' && row.duration !== '0s');
    expect(running).toEqual([]);
    await expect(page.locator("[data-idle-act]")).toHaveCount(0);
  });
});

test.describe('movimento normal', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('a mascote respira quando não há preferência de movimento reduzido', async ({ page }) => {
    await signInAndOpenSupport(page);
    const rows = await animationRows(page);
    const breathe = rows.filter(row => row.name === 'support-mascot-breathe');
    expect(breathe.length).toBeGreaterThan(0);
    expect(breathe.every(row => row.duration !== '0s')).toBe(true);
    // Idle acts only start after 20-40 s of real idle time, never on load.
    await expect(page.locator("[data-idle-act]")).toHaveCount(0);
  });
});
