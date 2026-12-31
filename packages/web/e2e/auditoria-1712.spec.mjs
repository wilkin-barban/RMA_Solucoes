import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// Auditoria 17/12/2026, in a real browser. Money is typed key by key with pressSequentially,
// never filled: the high defect only existed between keystrokes, and a payload test missed it.
// The e2e database is shared across specs, so every client uses a unique CNPJ and a ZZZ name
// that never becomes the default scope of later specs.

const API = 'http://127.0.0.1:3201/api';
const month = new Date().toISOString().slice(0, 7);
const [year, monthNumber] = month.split('-');
const todayBR = () => {
  const now = new Date();
  return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
};

async function apiPost(request, path, data, token) {
  const response = await request.post(`${API}${path}`, { data, headers: token ? { authorization: `Bearer ${token}` } : {} });
  expect(response.ok(), `${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
  return response.json();
}
const loginToken = async request => (await apiPost(request, '/auth/login', { email: 'e2e@example.invalid', password: 'test-password-only' })).accessToken;

async function seedContract(request, token, clientId) {
  const contract = await apiPost(request, '/contracts', { clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, token);
  await apiPost(request, `/contracts/${contract.id}/rates`, { effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }, token);
  return contract;
}
async function seedClient(request, token, name, cnpj, { contracts = 1 } = {}) {
  const client = await apiPost(request, '/clients', { name, cnpj }, token);
  const made = [];
  for (let index = 0; index < contracts; index += 1) made.push(await seedContract(request, token, client.id));
  return { client, contracts: made };
}

async function login(page) {
  await page.goto('/app/');
  await page.getByLabel('E-mail', { exact: true }).fill('e2e@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('main[data-support-screen]')).toBeVisible();
}
async function openModule(page, name, screen) {
  await page.getByRole('button', { name, exact: true }).first().click();
  await expect(page.locator(`main[data-support-screen="${screen}"]`)).toBeVisible();
}
/** Clear what the field shows and type the amount one real keystroke at a time. */
async function typeAmount(field, text) {
  await field.click();
  await field.press('Control+A');
  await field.press('Backspace');
  await field.pressSequentially(text);
  await expect(field).toHaveValue(text);
}

test('H1/H12: 1.500,00 tecleado no assistente e em Parâmetros, edição e abono de quatro dígitos', async ({ page }) => {
  const contractWrites = [];
  page.on('request', request => {
    if (/\/api\/contracts(\/|$)/.test(new URL(request.url()).pathname) && ['POST', 'PUT'].includes(request.method()) && !request.url().includes('/rates')) {
      contractWrites.push({ method: request.method(), body: request.postDataJSON() });
    }
  });
  await login(page);

  // Wizard: the exact path the audit failed on.
  await page.getByRole('button', { name: /Novo cliente e contrato/ }).click();
  const wizard = page.locator('.wizard-panel');
  await wizard.getByLabel('Nome do cliente').fill('ZZZ 1712 Mensal Assistente');
  await wizard.getByLabel('CNPJ', { exact: true }).fill('11222333000505');
  await wizard.getByRole('button', { name: 'Próximo', exact: true }).click();
  await wizard.getByLabel(/Tipo de contrato/).selectOption('FIXED_MONTHLY');
  await typeAmount(wizard.locator('input[name="monthlyFee"]'), '1.500,00');
  await wizard.getByRole('button', { name: 'Próximo', exact: true }).click();
  const clientCreated = page.waitForResponse(response => response.url().endsWith('/api/clients') && response.request().method() === 'POST');
  await wizard.getByRole('button', { name: 'Criar cliente e contrato', exact: true }).click();
  const wizardClient = await (await clientCreated).json();
  await expect(page.getByText('Cliente, contrato e vigência cadastrados com sucesso.')).toBeVisible();
  await page.getByRole('button', { name: 'Entendi', exact: true }).click();
  expect(contractWrites.at(-1).body.monthlyFeeCents).toBe(150000);

  // The alta is an explicit anchor: another scoped module opens on the new client.
  await openModule(page, 'Lançamentos', 'entries');
  await expect(page.locator('#scope-client')).toHaveValue(wizardClient.id);

  // Parâmetros: a client created directly is the client in focus.
  await openModule(page, 'Parâmetros', 'parameters');
  await page.getByRole('button', { name: 'Criar cliente', exact: true }).click();
  const createDialog = page.getByRole('dialog');
  await createDialog.locator('#client-name').fill('ZZZ 1712 Parâmetros');
  await createDialog.locator('#client-cnpj').fill('11222333000696');
  await createDialog.getByRole('button', { name: 'Salvar cliente', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Contratos de ZZZ 1712 Parâmetros' })).toBeVisible();

  const newForm = page.locator('form', { has: page.getByRole('button', { name: 'Criar contrato', exact: true }) });
  await newForm.getByLabel(/Tipo de contrato/).selectOption('FIXED_MONTHLY');
  await typeAmount(newForm.locator('input[name="monthlyFee"]'), '1.500,00');
  await newForm.getByRole('button', { name: 'Criar contrato', exact: true }).click();
  await expect(page.getByText(/Mensalidade: R\$\s1\.500,00/)).toBeVisible();
  expect(contractWrites.at(-1).body.monthlyFeeCents).toBe(150000);

  // Editing the same contract, also key by key.
  await page.getByRole('button', { name: 'Editar contrato', exact: true }).first().click();
  const editForm = page.locator('form', { has: page.getByRole('button', { name: 'Salvar contrato', exact: true }) });
  await typeAmount(editForm.locator('input[name="monthlyFee"]'), '12.345,67');
  await editForm.getByRole('button', { name: 'Salvar contrato', exact: true }).click();
  await expect(page.getByText(/Mensalidade: R\$\s12\.345,67/)).toBeVisible();
  expect(contractWrites.at(-1)).toMatchObject({ method: 'PUT', body: { monthlyFeeCents: 1234567 } });

  // A four-figure retainer with its thousands dot.
  await newForm.getByLabel(/Tipo de contrato/).selectOption('VARIABLE');
  await newForm.getByLabel(/Modalidade/).selectOption('RETAINER_WITH_INCLUDED_VISITS');
  await typeAmount(newForm.locator('input[name="retainer"]'), '2.500,00');
  await newForm.getByRole('button', { name: 'Criar contrato', exact: true }).click();
  // The terms line specifically: since the Santa Clara Fase 2 label, the fee also reads inside
  // the contract's own label («… · R$ 2.500,00/mês»), so the bare amount is no longer unique.
  await expect(page.getByText(/Abono mensal: R\$\s2\.500,00/)).toBeVisible();
  expect(contractWrites.at(-1).body.retainerFeeCents).toBe(250000);
});

test('H4/H6: trocar cliente, contrato ou mês reinicia o rascunho; 20h pede confirmação', async ({ page, request }) => {
  const token = await loginToken(request);
  const first = await seedClient(request, token, 'ZZZ 1712 Escopo A', '11222333000777', { contracts: 2 });
  const second = await seedClient(request, token, 'ZZZ 1712 Escopo B', '11222333000858');
  const bare = await seedClient(request, token, 'ZZZ 1712 Sem Contrato', '11222333000939', { contracts: 0 });
  const entryPosts = [];
  page.on('request', sent => {
    if (new URL(sent.url()).pathname === '/api/entries' && sent.method() === 'POST') entryPosts.push(sent.postDataJSON());
  });
  await login(page);
  await openModule(page, 'Lançamentos', 'entries');
  await page.selectOption('#scope-client', first.client.id);
  await page.selectOption('#scope-contract', first.contracts[0].id);

  const note = page.getByLabel('Observação');
  const times = page.locator('input[placeholder="HH:MM"]');
  await page.locator('#entry-date').fill(`25/${monthNumber}/${year}`);
  await note.fill('rascunho do cliente A');
  await times.nth(0).fill('1200');
  await times.nth(1).fill('0800');

  await page.selectOption('#scope-client', second.client.id);
  await expect(page.locator('#entry-date')).toHaveValue(todayBR());
  await expect(note).toHaveValue('');
  await expect(times.nth(0)).toHaveValue('08:00');
  await expect(times.nth(1)).toHaveValue('17:00');

  // The proposed long-visit guard: cancelling sends no entry at all.
  await times.nth(0).fill('1200');
  await times.nth(1).fill('0800');
  await page.getByRole('button', { name: 'Salvar lançamento', exact: true }).click();
  const dialog = page.locator('.dialog-panel');
  await expect(dialog).toContainText('20h00 brutas');
  await expect(dialog).toContainText('do dia seguinte');
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  expect(entryPosts).toEqual([]);

  // Contract and month changes reset the same dependent draft.
  await page.selectOption('#scope-client', first.client.id);
  await page.selectOption('#scope-contract', first.contracts[0].id);
  await note.fill('rascunho do contrato 1');
  await page.selectOption('#scope-contract', first.contracts[1].id);
  await expect(note).toHaveValue('');
  const previous = new Date(Number(year), Number(monthNumber) - 2, 1);
  const previousLabel = `${String(previous.getMonth() + 1).padStart(2, '0')}/${previous.getFullYear()}`;
  const previousKey = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`;
  await note.fill('rascunho do mês');
  await page.locator('#scope-month').selectOption(previousKey);
  await expect(page.locator('#entry-date')).toHaveValue(`01/${previousLabel}`);
  await expect(note).toHaveValue('');
  await page.locator('#scope-month').selectOption(month);

  // The entry wizard resets the whole visit when its client changes, not only the machines.
  await openModule(page, 'Visão geral', 'overview');
  await page.getByRole('button', { name: /Novo lançamento/ }).click();
  const wizard = page.locator('.wizard-panel');
  await wizard.getByLabel(/Cliente/).selectOption(first.client.id);
  await wizard.getByRole('button', { name: 'Próximo', exact: true }).click();
  await wizard.locator('#wizard-entry-date').fill(`25/${monthNumber}/${year}`);
  await wizard.locator('input[placeholder="HH:MM"]').nth(0).fill('1200');
  await wizard.getByRole('button', { name: 'Voltar', exact: true }).click();
  await wizard.getByLabel(/Cliente/).selectOption(second.client.id);
  await wizard.getByRole('button', { name: 'Próximo', exact: true }).click();
  await expect(wizard.locator('#wizard-entry-date')).toHaveValue(todayBR());
  await expect(wizard.locator('input[placeholder="HH:MM"]').nth(0)).toHaveValue('08:00');
  await wizard.getByRole('button', { name: 'Cancelar', exact: true }).click();

  // Parâmetros: a client with no contract never inherits the previous terms.
  await openModule(page, 'Parâmetros', 'parameters');
  await page.locator('[data-support-target="parameters-select-client"]', { hasText: 'ZZZ 1712 Escopo A' }).click();
  const newForm = page.locator('form', { has: page.getByRole('button', { name: 'Criar contrato', exact: true }) });
  await newForm.getByLabel(/Tipo de contrato/).selectOption('FIXED_MONTHLY');
  await typeAmount(newForm.locator('input[name="monthlyFee"]'), '9.999,00');
  await page.locator('[data-support-target="parameters-select-client"]', { hasText: 'ZZZ 1712 Sem Contrato' }).click();
  await expect(page.getByRole('heading', { name: `Contratos de ${bare.client.name}` })).toBeVisible();
  await expect(newForm.getByLabel(/Tipo de contrato/)).toHaveValue('VARIABLE');
  await expect(newForm.getByLabel(/Modalidade/)).toHaveValue('HOURLY_FROM_FIRST_VISIT');
  await expect(newForm.locator('input[name="monthlyFee"]')).toHaveCount(0);
});

test('H1/H3/H13: peça tecleada, máquina vinculada explicada e foto visível em 1854 e 390', async ({ page, request }) => {
  const token = await loginToken(request);
  const { client, contracts } = await seedClient(request, token, 'ZZZ 1712 Peça Foto', '11222333001072');
  const oven = await apiPost(request, '/equipments', { clientId: client.id, name: 'Forno 1712', category: 'flow' }, token);
  await apiPost(request, '/equipments', { clientId: client.id, name: 'Câmara 1712', category: 'fria' }, token);
  const entry = await apiPost(request, '/entries', {
    clientUuid: randomUUID(), contractId: contracts[0].id, date: `${month}-02`,
    attendance: 'BILLED', start: '08:00', end: '09:00', equipmentIds: [oven.id], materials: []
  }, token);
  const part = await apiPost(request, '/parts', { entryId: entry.id, equipmentId: oven.id, name: 'Resistência 1712', costCents: 25000, notes: '' }, token);
  const photo = await request.post(`${API}/parts/${part.id}/photos`, {
    headers: { authorization: `Bearer ${token}` },
    multipart: {
      kind: 'BEFORE',
      file: { name: 'antes.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64') }
    }
  });
  expect(photo.ok(), `photo: ${photo.status()} ${await photo.text()}`).toBeTruthy();
  const partPosts = [];
  const entryDeletes = [];
  page.on('request', sent => {
    const path = new URL(sent.url()).pathname;
    if (path === '/api/parts' && sent.method() === 'POST') partPosts.push(sent.postDataJSON());
    if (path.startsWith('/api/entries/') && sent.method() === 'DELETE') entryDeletes.push(path);
  });

  await page.setViewportSize({ width: 1854, height: 927 });
  await login(page);
  await openModule(page, 'Lançamentos', 'entries');
  await page.selectOption('#scope-client', client.id);
  await page.selectOption('#scope-contract', contracts[0].id);
  const row = page.locator('tr', { hasText: `02/${monthNumber}/${year}` });
  await row.getByRole('button', { name: 'Peças', exact: true }).click();
  const panel = page.locator('.parts-panel');
  await expect(panel).toContainText('apenas as máquinas vinculadas a este lançamento');

  await panel.getByLabel('Nome', { exact: true }).fill('Motor 1712');
  await typeAmount(panel.getByLabel(/Custo/), '1.500,00');
  await panel.getByRole('button', { name: 'Adicionar peça', exact: true }).click();
  await expect(panel.getByText('Motor 1712')).toBeVisible();
  expect(partPosts.at(-1).costCents).toBe(150000);

  // The linked parts are named before any confirmation, and nothing is deleted.
  await row.getByRole('button', { name: `Excluir lançamento de 02/${monthNumber}/${year}` }).click();
  await expect(page.locator('.dialog-panel')).toContainText('peça(s) vinculada(s)');
  await page.locator('.dialog-panel').getByRole('button', { name: 'Entendi', exact: true }).click();
  expect(entryDeletes).toEqual([]);

  const checkLightbox = async () => {
    await panel.getByRole('button', { name: 'Ampliar Foto antes' }).click();
    const download = page.locator('.photo-lightbox-download');
    const close = page.locator('.photo-lightbox-close');
    await expect(download).toBeVisible();
    await expect(close).toBeVisible();
    const [a, b] = [await download.boundingBox(), await close.boundingBox()];
    expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, 'Baixar foto and Fechar never overlap').toBeTruthy();
    return { download, close };
  };
  const wide = await checkLightbox();
  const [downloaded] = await Promise.all([page.waitForEvent('download'), wide.download.click()]);
  expect(downloaded.suggestedFilename()).toContain('foto-antes');
  await wide.close.click();
  await page.setViewportSize({ width: 390, height: 844 });
  const narrow = await checkLightbox();
  const box = await narrow.download.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await narrow.close.click();
});

test('H2/H5/H7/H9/H15: prévia honesta, PDF em guia e bloqueado, Histórico e 390x844', async ({ page, request }) => {
  const token = await loginToken(request);
  const { client, contracts } = await seedClient(request, token, 'ZZZ 1712 Fechamento', '11222333001153');
  await apiPost(request, '/entries', {
    clientUuid: randomUUID(), contractId: contracts[0].id, date: `${month}-02`,
    attendance: 'BILLED', start: '08:00', end: '09:00', equipmentIds: [], materials: []
  }, token);
  await login(page);
  await openModule(page, 'Fechamento', 'closing');
  await page.selectOption('#scope-client', client.id);
  await page.selectOption('#scope-contract', contracts[0].id);
  await expect(page.locator('.status-NONE')).toHaveText('Sem fechamento · Prévia');

  await page.getByRole('button', { name: 'Criar rascunho', exact: true }).click();
  const pdfButton = page.getByRole('button', { name: 'Abrir PDF A4', exact: true });
  await expect(pdfButton).toBeVisible();
  await expect(page.locator('.status-DRAFT').first()).toBeVisible();

  // A real tab, reserved by the click, and a real PDF behind it. Headless Chromium has no PDF
  // viewer and aborts the blob navigation itself, so the document is asserted on the response
  // the tab was navigated with; the viewer rendering stays a real-browser check.
  const pdfResponse = page.waitForResponse(response => response.url().endsWith('/pdf') && response.request().method() === 'GET');
  const [popup] = await Promise.all([page.waitForEvent('popup'), pdfButton.click()]);
  const served = await pdfResponse;
  expect(served.status()).toBe(200);
  expect((await served.body()).subarray(0, 5).toString()).toBe('%PDF-');
  if (!popup.isClosed()) await popup.close();

  await page.evaluate(() => { window.open = () => null; });
  await pdfButton.click();
  await expect(page.getByText(/bloqueou a nova guia do PDF/)).toBeVisible();
  const [downloaded] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Baixar PDF', exact: true }).click()
  ]);
  expect(downloaded.suggestedFilename()).toBe(`fechamento-${month}.pdf`);

  await openModule(page, 'Histórico', 'history');
  await expect(page.getByText(/apenas meses enviados, faturados ou pagos/)).toBeVisible();
  await expect(page.getByText(/rascunho ainda não aparece aqui/)).toBeVisible();

  // The three disabled actions the audit observed now say what is missing.
  await openModule(page, 'Equipamentos', 'equipment');
  await expect(page.getByText('Informe o nome da máquina para adicionar à frota.')).toBeVisible();
  await openModule(page, 'Suporte', 'support');
  await expect(page.locator('#support-name-reason')).toBeVisible();

  // Minha conta: the profile password only exists while the e-mail is changed.
  await openModule(page, 'Minha conta', 'account');
  await expect(page.getByText('necessária apenas para alterar o e-mail')).toHaveCount(0);
  const email = page.getByLabel(/E-mail de acesso/);
  await email.fill('outro-1712@example.invalid');
  await expect(page.getByText('necessária apenas para alterar o e-mail')).toBeVisible();
  await email.fill('e2e@example.invalid');
  await expect(page.getByText('necessária apenas para alterar o e-mail')).toHaveCount(0);

  // Every touched screen at a phone width, without horizontal document overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [name, screen] of [
    ['Visão geral', 'overview'], ['Lançamentos', 'entries'], ['Equipamentos', 'equipment'],
    ['Parâmetros', 'parameters'], ['Fechamento', 'closing'], ['Histórico', 'history'],
    ['Lixeira', 'trash'], ['Minha conta', 'account'], ['Suporte', 'support']
  ]) {
    await openModule(page, name, screen);
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${name} overflows 390px by ${overflow}px`).toBeLessThanOrEqual(1);
  }
});
