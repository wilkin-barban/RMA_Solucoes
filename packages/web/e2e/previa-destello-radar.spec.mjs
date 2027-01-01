import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// Auditoria post-#52 (17/12/2026): H1 + o destello + H2.
// - Destello: entering Lançamentos with a single-machine client used to
//   flicker the visit preview (show/hide every ~300 ms) and rain preview
//   requests, because the payload was rebuilt on every render. The block
//   must appear once and stay, with a handful of requests.
// - H1: the preview must appear while typing a start/end time in the NEW
//   visit form — with real keystrokes, before and after a save — while
//   the saved form itself stays preview-free until a time is typed (N2).
// - H2: the radar lists the three most urgent pendencies by design and
//   says how many more exist; leaving Visão geral and coming back through
//   the menu reoffers it with the current pendencies, no reload needed.
//   Since Santa Clara H5 the offer is the collapsed badge — the panel
//   itself opens only when the operator taps it.
// Shared e2e database: unique CNPJs and ZZZ names.
const API = 'http://127.0.0.1:3201/api';
// The scenario calendar follows the run date in local time — the same clock the
// app reads (localDateISO). The visit below is dated today itself: a fixed
// early-month day is still in the future on the first days of a month, and the
// future-visit confirmation (a product guard this scenario is not about) would
// intercept the save before the behavior under test is reached.
const todayISO = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const month = todayISO.slice(0, 7);
const [year, monthNumber] = month.split('-');
const day = todayISO.slice(8, 10);

async function post(request, path, data, token) {
  const response = await request.post(`${API}${path}`, { data, headers: token ? { authorization: `Bearer ${token}` } : {} });
  expect(response.ok(), `${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
  return response.json();
}
const tokenOf = async request => (await post(request, '/auth/login', { email: 'e2e@example.invalid', password: 'test-password-only' })).accessToken;
async function login(page) {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
}
async function openModule(page, screen) {
  await page.locator(`[data-support-target="nav-${screen}"]`).click();
  await expect(page.locator(`main[data-support-screen="${screen}"]`)).toBeVisible();
}
async function typeTime(field, digits) {
  await field.click();
  await field.pressSequentially(digits, { delay: 60 });
  await expect(field).toHaveValue(`${digits.slice(0, 2)}:${digits.slice(2)}`);
}

test('destello/H1: prévia aparece uma única vez, fica, e volta ao digitar após salvar', async ({ page, request }) => {
  const token = await tokenOf(request);
  const client = await post(request, '/clients', { name: 'ZZZ H1 Destello', cnpj: '11222333003873' }, token);
  const contract = await post(request, '/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, token);
  await post(request, `/contracts/${contract.id}/rates`, { effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }, token);
  await post(request, '/equipments', { clientId: client.id, name: 'Flow H1 Única', category: 'flow' }, token);
  await post(request, '/entries', { clientUuid: randomUUID(), contractId: contract.id, date: `${month}-02`, attendance: 'BILLED', start: '08:00', end: '10:00', equipmentIds: [], materials: [] }, token);

  let previewRequests = 0;
  page.on('request', sent => { if (new URL(sent.url()).pathname === '/api/entries/preview' && sent.method() === 'POST') previewRequests += 1; });

  await login(page);
  await openModule(page, 'entries');
  // Watch the preview block while the scope settles: it may appear once;
  // it must never hide again (the flicker was show/hide every ~300 ms).
  await page.evaluate(() => {
    window.__transitions = [];
    let prev = false;
    window.__watcher = setInterval(() => {
      const visible = [...document.querySelectorAll('p')].some(p => p.textContent.includes('prévia da visita'));
      if (visible !== prev) { window.__transitions.push(visible ? 'SHOW' : 'HIDE'); prev = visible; }
    }, 25);
  });
  await page.selectOption('#scope-client', client.id);
  await page.waitForTimeout(3000);
  const transitions = await page.evaluate(() => { clearInterval(window.__watcher); return window.__transitions; });
  expect(transitions.filter(t => t === 'HIDE'), `preview flickered: ${transitions.join(',')}`).toHaveLength(0);
  expect(transitions.filter(t => t === 'SHOW').length).toBeLessThanOrEqual(1);
  await expect(page.getByText('prévia da visita')).toHaveCount(1);
  expect(previewRequests, 'preview requests rained while the module settled').toBeLessThanOrEqual(3);

  // Typing real keystrokes in the new form brings the preview (H1).
  const times = page.locator('input[placeholder="HH:MM"]');
  await page.locator('#entry-date').fill(`${day}/${monthNumber}/${year}`);
  await typeTime(times.nth(1), '1300');
  await typeTime(times.nth(0), '0900');
  await expect(page.getByText('prévia da visita')).toHaveCount(1);
  await page.waitForTimeout(1200);
  await expect(page.getByText('prévia da visita')).toHaveCount(1);

  // After saving, the clean form shows no preview (N2) — until a time is
  // typed again with real keystrokes, when it must come back (H1).
  await page.getByRole('button', { name: 'Salvar lançamento', exact: true }).click();
  await expect(page.getByText(new RegExp(`Lançamento de ${day}/${monthNumber}/${year} salvo`))).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(900);
  await expect(page.getByText('prévia da visita')).toHaveCount(0);
  await typeTime(times.nth(1), '1400');
  await typeTime(times.nth(0), '1000');
  await expect(page.getByText('prévia da visita')).toHaveCount(1, { timeout: 5000 });
});

test('H2: radar diz quantas pendências não mostra e reabre ao voltar pelo menu', async ({ page, request }) => {
  const token = await tokenOf(request);
  const cnpjs = ['11222333003954', '11222333004098', '11222333004179', '11222333004250', '11222333004330'];
  for (let i = 0; i < cnpjs.length; i++) {
    const client = await post(request, '/clients', { name: `ZZZ H2 Radar ${i + 1}`, cnpj: cnpjs[i] }, token);
    const contract = await post(request, '/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, token);
    await post(request, `/contracts/${contract.id}/rates`, { effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }, token);
    await post(request, '/entries', { clientUuid: randomUUID(), contractId: contract.id, date: `${month}-02`, attendance: 'BILLED', start: '08:00', end: '10:00', equipmentIds: [], materials: [] }, token);
    const closing = await post(request, '/closings', { contractId: contract.id, month }, token);
    await post(request, `/closings/${closing.id}/transition`, { to: 'SENT' }, token);
  }

  await login(page);
  // Santa Clara H5: the radar arrives collapsed to its badge — the panel no longer opens
  // itself over the overview cards. The badge names the count; tapping it opens the panel.
  const badge = page.getByRole('button', { name: /Radar de pendências: \d+ pendências/ });
  const radar = page.locator('section[aria-label="Radar de pendências"]');
  await expect(badge).toBeVisible({ timeout: 20000 });
  await expect(radar).toHaveCount(0);
  await badge.click();
  await expect(radar).toBeVisible();
  await expect(radar.locator('.support-radar-items li')).toHaveCount(3);
  const more = radar.locator('.support-radar-more');
  await expect(more).toBeVisible();
  const hidden = Number((await more.textContent()).match(/\d+/)?.[0] ?? 0);
  expect(hidden, 'the radar must own up to the pendencies it is not listing').toBeGreaterThanOrEqual(2);

  // Close it, leave through the menu and come back: the badge is offered again
  // with the current pendencies, without any page reload.
  await radar.getByRole('button', { name: 'Fechar radar', exact: true }).click();
  await expect(radar).toHaveCount(0);
  await openModule(page, 'entries');
  await openModule(page, 'overview');
  await expect(badge).toBeVisible({ timeout: 20000 });
  await badge.click();
  await expect(radar.locator('.support-radar-items li')).toHaveCount(3);
});
