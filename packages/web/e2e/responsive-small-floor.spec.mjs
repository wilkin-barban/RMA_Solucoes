import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// Verificación 27/12/2026, residual R1 (M4 parcial): el piso tipográfico de
// 13px cubría las declaraciones CSS, pero el navegador reduce <small> por
// su cuenta (font-size: smaller del UA): medidos en vivo 10.4px en login y
// resumen, 12.8px en Suporte. La regla global de styles.css pone el piso y
// esta spec mide el tamaño computado real de cada <small> a 390px en login
// y resumen. Los <small> de Suporte viven en tarjetas de administrador
// (prompt de la mascota, configuración del proveedor) que este entorno no
// monta: se miden en support-prompt.spec.mjs, bajo su propia config.
const API = 'http://127.0.0.1:3201/api';
const month = new Date().toISOString().slice(0, 7);

async function post(request, path, data, token) {
  const response = await request.post(`${API}${path}`, { data, headers: token ? { authorization: `Bearer ${token}` } : {} });
  expect(response.ok(), `${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
  return response.json();
}
const tokenOf = async request => (await post(request, '/auth/login', { email: 'e2e@example.invalid', password: 'test-password-only' })).accessToken;
async function login(page) {
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
}
async function openModule(page, screen) {
  await page.locator(`[data-support-target="nav-${screen}"]`).click();
  await expect(page.locator(`main[data-support-screen="${screen}"]`)).toBeVisible();
}
const smallSizes = page => page.evaluate(() => [...document.querySelectorAll('small')].map(element => parseFloat(getComputedStyle(element).fontSize)));

test('nenhum <small> abaixo do piso de 13px a 390px (login, resumo)', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Resumo só rende as bandas (com <small>) com dados no mês: cliente,
  // contrato, vigência e um lançamento no mês corrente.
  const token = await tokenOf(request);
  const client = await post(request, '/clients', { name: 'ZZZ Piso Small', cnpj: '11222333009138' }, token);
  const contract = await post(request, '/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, token);
  await post(request, `/contracts/${contract.id}/rates`, { effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }, token);
  await post(request, '/entries', { clientUuid: randomUUID(), contractId: contract.id, date: `${month}-05`, attendance: 'BILLED', start: '08:00', end: '09:00', equipmentIds: [], materials: [] }, token);

  await page.goto('/app/');
  const loginSmalls = await smallSizes(page);
  expect(loginSmalls.length, `login: ${loginSmalls.length} <small>`).toBeGreaterThan(0);
  expect(Math.min(...loginSmalls), `login: tamanhos ${loginSmalls.join(', ')}`).toBeGreaterThanOrEqual(13);

  await login(page);
  await openModule(page, 'overview');
  await page.selectOption('#scope-client', client.id);
  await expect(page.locator('.billing-band small').first()).toBeAttached();
  const overviewSmalls = await smallSizes(page);
  expect(overviewSmalls.length, `resumo: ${overviewSmalls.length} <small>`).toBeGreaterThan(0);
  expect(Math.min(...overviewSmalls), `resumo: tamanhos ${overviewSmalls.join(', ')}`).toBeGreaterThanOrEqual(13);

});
