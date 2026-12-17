import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// Operator report 16/12/2026: after linking the only machine to a visit, the
// part form still demanded selecting that same machine again and the first
// attempt to add the part did nothing. The sole linked machine must arrive
// preselected so the first click adds the part; several linked machines
// still require an explicit choice. The e2e database is shared across
// specs, so the client uses a unique CNPJ and a ZZZ name that never becomes
// the default scope of later specs.
test('peça: máquina única pré-selecionada adiciona no primeiro clique; várias exigem escolha', async ({ page, request }) => {
  const post = async (path, data, token) => {
    const response = await request.post(`http://127.0.0.1:3201/api${path}`, { data, headers: token ? { authorization: `Bearer ${token}` } : {} });
    expect(response.ok(), `${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
    return response.json();
  };
  const { accessToken } = await post('/auth/login', { email: 'e2e@example.invalid', password: 'test-password-only' });
  const client = await post('/clients', { name: 'ZZZ Peça QA', cnpj: '11222333000424' }, accessToken);
  const contract = await post('/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, accessToken);
  await post(`/contracts/${contract.id}/rates`, { effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }, accessToken);
  const oven = await post('/equipments', { clientId: client.id, name: 'Forno QA', category: 'flow' }, accessToken);
  const mixer = await post('/equipments', { clientId: client.id, name: 'Batedeira QA', category: 'other' }, accessToken);
  const month = new Date().toISOString().slice(0, 7);
  const entry = (day, equipmentIds) => post('/entries', {
    clientUuid: randomUUID(), contractId: contract.id, date: `${month}-${day}`,
    attendance: 'BILLED', start: '08:00', end: '09:00', equipmentIds, materials: []
  }, accessToken);
  await entry('02', [oven.id]);
  await entry('03', [oven.id, mixer.id]);

  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
  await page.getByRole('button', { name: 'Lançamentos', exact: true }).click();
  await expect(page.locator('main[data-support-screen="entries"]')).toBeVisible();
  await page.selectOption('#scope-client', client.id);
  await page.selectOption('#scope-contract', contract.id);

  const panel = page.locator('.parts-panel');
  const machine = panel.locator('select.parts-machine-select');
  const [year, monthNumber] = month.split('-');
  const rowFor = day => page.locator('tr', { hasText: `${day}/${monthNumber}/${year}` });

  // One linked machine: preselected, and the first click already adds the part.
  await rowFor('02').getByRole('button', { name: 'Peças', exact: true }).click();
  await expect(panel).toBeVisible();
  await expect(machine).toHaveValue(oven.id);
  await panel.getByLabel('Nome', { exact: true }).fill('Correia QA');
  await panel.getByLabel(/Custo/).fill('10,00');
  await panel.getByRole('button', { name: 'Adicionar peça', exact: true }).click();
  await expect(panel.getByText('Correia QA')).toBeVisible();
  await expect(machine).toHaveValue(oven.id, { timeout: 5000 });

  // Several linked machines: nothing preselected, nothing added before choosing.
  await rowFor('03').getByRole('button', { name: 'Peças', exact: true }).click();
  await expect(panel).toContainText(`03/${monthNumber}/${year}`);
  await expect(machine).toHaveValue('');
  await panel.getByLabel('Nome', { exact: true }).fill('Motor QA');
  await panel.getByLabel(/Custo/).fill('20,00');
  await panel.getByRole('button', { name: 'Adicionar peça', exact: true }).click();
  await expect(panel.getByText('Motor QA')).toHaveCount(0);
  await machine.selectOption(mixer.id);
  await panel.getByRole('button', { name: 'Adicionar peça', exact: true }).click();
  await expect(panel.getByText('Motor QA')).toBeVisible();
  await expect(panel).toContainText('Batedeira QA');
});
