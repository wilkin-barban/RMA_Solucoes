import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('mascote aponta ao botão PDF visível e desobstruído', async ({ page, request }) => {
  const post = async (path, data, token) => {
    const response = await request.post(`http://127.0.0.1:3201/api${path}`, { data, headers: token ? { authorization: `Bearer ${token}` } : {} });
    expect(response.ok(), `${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
    return response.json();
  };
  const { accessToken } = await post('/auth/login', { email: 'e2e@example.invalid', password: 'test-password-only' });
  const client = await post('/clients', { name: 'Cliente sintético', cnpj: '11222333000181' }, accessToken);
  const contract = await post('/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, accessToken);
  await post(`/contracts/${contract.id}/rates`, { effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }, accessToken);
  const month = new Date().toISOString().slice(0, 7);
  await post('/entries', { clientUuid: randomUUID(), contractId: contract.id, date: `${month}-02`, attendance: 'BILLED', start: '08:00', end: '09:00', equipmentIds: [], materials: [] }, accessToken);
  await post('/closings', { contractId: contract.id, month }, accessToken);

  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
  await page.getByRole('button', { name: 'Fechamento', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Abrir PDF A4' })).toBeVisible();
  await page.getByRole('button', { name: /Abrir (a )?mascote/ }).click();
  await page.getByLabel('Sua pergunta').fill('Para que serve Abrir PDF A4?');
  await page.getByRole('button', { name: 'Enviar pergunta' }).click();
  await page.getByRole('button', { name: 'Mostrar Abrir PDF A4' }).click();
  const target = page.locator('[data-support-marked="true"]');
  await expect(target).toHaveText('Abrir PDF A4');
  const hand = page.locator('.rma-mascot .support-mascot-precision');
  await expect(hand).toBeVisible();
  // Measure the final real layout, not a frame while the mascot is travelling. Waiting on
  // `animation.playState` was fragile (an infinite idle animation never finishes, and the wait could
  // outlive the highlight's own lifetime): the tip is read until it stops moving instead.
  await page.waitForFunction(() => {
    const hand = document.querySelector('.rma-mascot .support-mascot-precision');
    if (!hand) return false;
    const rect = hand.getBoundingClientRect();
    const now = [rect.left, rect.top, rect.right, rect.bottom].join(',');
    window.__lastTip = window.__lastTip ?? { value: now, stable: 0 };
    if (window.__lastTip.value === now) window.__lastTip.stable += 1;
    else window.__lastTip = { value: now, stable: 0 };
    return window.__lastTip.stable >= 3;
  }, null, { timeout: 5000, polling: 'raf' });
  // The highlight lives a few seconds; the measurement below must still see it.
  await expect(target).toHaveText('Abrir PDF A4');
  const measured = await target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hand = document.querySelector('.rma-mascot .support-mascot-precision');
    const pt = hand.createSVGPoint();
    pt.x = Number(hand.dataset.tipX); pt.y = Number(hand.dataset.tipY);
    const tip = pt.matrixTransform(hand.getScreenCTM());
    const hit = document.elementFromPoint((r.left+r.right)/2, (r.top+r.bottom)/2);
    const h = hand.getBoundingClientRect();
    return { target: { left:r.left, top:r.top, right:r.right, bottom:r.bottom }, hand: { left:h.left, top:h.top, right:h.right, bottom:h.bottom }, tip: { x:tip.x, y:tip.y }, viewport: { width:innerWidth, height:innerHeight }, unobstructed: hit === el || el.contains(hit) };
  });
  console.log('MEASURED', JSON.stringify(measured));
  expect(measured.target.left).toBeGreaterThanOrEqual(0);
  expect(measured.target.top).toBeGreaterThanOrEqual(0);
  expect(measured.target.right).toBeLessThanOrEqual(measured.viewport.width);
  expect(measured.target.bottom).toBeLessThanOrEqual(measured.viewport.height);
  expect(measured.unobstructed).toBe(true);
  expect(measured.tip.x).toBeGreaterThanOrEqual(measured.target.left);
  expect(measured.tip.x).toBeLessThanOrEqual(measured.target.right);
  expect(measured.tip.y).toBeGreaterThanOrEqual(measured.target.top);
  expect(measured.tip.y).toBeLessThanOrEqual(measured.target.bottom);
  await page.keyboard.press('Escape');
  await expect(target).toHaveCount(0);
});
