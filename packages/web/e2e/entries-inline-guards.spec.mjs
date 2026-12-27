import { test, expect } from '@playwright/test';

// Verificación 27/12/2026, residual R2 (B4): el <select required> del
// tratamiento disparaba la validación nativa del navegador al pulsar
// «Salvar lançamento» y el submit nunca llegaba al guard propio: el
// mensaje inline en portugués no se veía (el guardado sí quedaba
// bloqueado). Mismo patrón en los campos de fecha e inicio/fin del mismo
// formulario, que BrDateField/BrTimeField renderizan con required por
// defecto y cuyos guardas propios también viven en el submit. Esta spec
// pulsa el botón real — el camino que la validación nativa intercepta —
// y exige el mensaje inline de cada guarda y cero escrituras.
const API = 'http://127.0.0.1:3201/api';
const month = new Date().toISOString().slice(0, 7);
const [year, monthNumber] = month.split('-');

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

test('guardas do lançamento falam inline ao salvar pelo botão, sem validação nativa', async ({ page, request }) => {
  const token = await tokenOf(request);
  const client = await post(request, '/clients', { name: 'ZZZ Guardas Inline', cnpj: '11222333002206' }, token);
  const contract = await post(request, '/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'FIXED_MONTHLY', monthlyFeeCents: 150000 }, token);
  await post(request, `/contracts/${contract.id}/rates`, { effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }, token);

  const entryWrites = [];
  page.on('request', sent => { if (new URL(sent.url()).pathname === '/api/entries' && ['POST', 'PUT'].includes(sent.method())) entryWrites.push(sent.method()); });

  await login(page);
  await page.locator('[data-support-target="nav-entries"]').click();
  await expect(page.locator('main[data-support-screen="entries"]')).toBeVisible();
  await page.selectOption('#scope-client', client.id);
  const treatment = page.getByLabel(/Tratamento da cobrança/);
  await expect(treatment).toBeVisible();
  const times = page.locator('input[placeholder="HH:MM"]');
  const save = page.getByRole('button', { name: 'Salvar lançamento', exact: true });

  // Tratamento vazio, todo o resto preenchido: a guarda do tratamento fala.
  await page.locator('#entry-date').fill(`05/${monthNumber}/${year}`);
  await times.nth(0).fill('08:00');
  await times.nth(1).fill('12:00');
  await save.click();
  await expect(page.getByText('Selecione se o atendimento está incluído na mensalidade ou é extra.')).toBeVisible();
  expect(entryWrites).toEqual([]);

  // Tratamento escolhido e início vazio: a guarda de horário fala, não o navegador.
  await treatment.selectOption('INCLUDED');
  await times.nth(0).fill('');
  await save.click();
  await expect(page.getByText(/Informe o início do atendimento em HH:MM/)).toBeVisible();
  expect(entryWrites).toEqual([]);
});
