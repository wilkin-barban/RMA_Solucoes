import { test, expect } from '@playwright/test';

// Wilkin: Dados de acesso, Alterar senha and Sessões abertas fit in one
// desktop row; two-factor remains below as a full-width panel.
async function openAccount(page, viewport) {
  await page.setViewportSize(viewport);
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main.app-main[data-support-screen]')).toBeVisible();
  await page.locator('nav[aria-label="Módulos"] button', { hasText: 'Minha conta' }).click();
  await expect(page.getByRole('heading', { name: 'Sessões abertas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Verificação em duas etapas' })).toBeVisible();
}

async function metrics(page) {
  return page.evaluate(() => {
    const box = selector => {
      const rect = document.querySelector(selector).getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, right: rect.right, bottom: rect.bottom };
    };
    const main = document.querySelector('main.app-main');
    return {
      profile: box('[data-account-card="profile"]'),
      password: box('[data-account-card="password"]'),
      sessions: box('[data-account-card="sessions"]'),
      mfa: box('[data-account-card="mfa"]'),
      save: box('[data-support-target="account-profile"]'),
      change: box('[data-support-target="account-password"]'),
      mainClientWidth: main.clientWidth,
      mainScrollWidth: main.scrollWidth,
      overflowY: getComputedStyle(main).overflowY,
    };
  });
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1920, height: 959 }]) {
  test(`Minha conta: três cartões na mesma linha em ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await openAccount(page, viewport);
    const m = await metrics(page);
    expect(Math.abs(m.profile.y - m.password.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.profile.y - m.sessions.y)).toBeLessThanOrEqual(1);
    expect(m.password.x).toBeGreaterThan(m.profile.right);
    expect(m.sessions.x).toBeGreaterThan(m.password.right);
    expect(Math.abs(m.profile.height - m.password.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.profile.height - m.sessions.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.save.y - m.change.y)).toBeLessThanOrEqual(2);
    expect(m.mfa.y).toBeGreaterThanOrEqual(m.profile.bottom);
    expect(m.mfa.width).toBeGreaterThan(m.profile.width * 2.5);
    expect(m.mainScrollWidth).toBeLessThanOrEqual(m.mainClientWidth + 1);
    expect(m.overflowY).toBe('scroll');
    await page.screenshot({ path: `test-results/account-layout-${viewport.width}.png` });
  });
}

test('Minha conta: cartões empilhados sem overflow em 390x844', async ({ page }) => {
  await openAccount(page, { width: 390, height: 844 });
  const m = await metrics(page);
  expect(m.password.y).toBeGreaterThanOrEqual(m.profile.bottom);
  expect(m.sessions.y).toBeGreaterThanOrEqual(m.password.bottom);
  expect(m.mfa.y).toBeGreaterThanOrEqual(m.sessions.bottom);
  expect(Math.abs(m.profile.x - m.password.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(m.profile.x - m.sessions.x)).toBeLessThanOrEqual(1);
  expect(m.mainScrollWidth).toBeLessThanOrEqual(m.mainClientWidth + 1);
  expect(m.overflowY).toBe('scroll');
  await page.screenshot({ path: 'test-results/account-layout-390.png' });
});
