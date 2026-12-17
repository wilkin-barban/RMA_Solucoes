// Capturas y video de demostración para el README (docs/assets/).
//
// Levanta una instancia local y desechable: backend Fastify con una base
// SQLite temporal y el panel Vite en puertos propios, siembra datos
// 100 % ficticios por la API pública (clientes "(demo)") y fotografía los
// módulos reales con Playwright. Nunca toca producción ni datos reales:
// la base vive en un directorio temporal que se borra al terminar.
//
// Uso (desde la raíz del repo, con dependencias instaladas):
//   npm ci && npm run build --workspace @rma/contracts
//   node scripts/capture-readme-assets.mjs
//
// Requiere Chromium de Playwright (`npx playwright install chromium`) y,
// para convertir el video a MP4/GIF, `ffmpeg` en el PATH (si falta, se
// conserva el WebM grabado y se avisa).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomUUID } from 'node:crypto';
import { chromium } from '@playwright/test';
import { openDatabase } from '../packages/backend/src/db.js';
import { hashPassword } from '../packages/backend/src/auth.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = join(root, 'docs', 'assets');
mkdirSync(assetsDir, { recursive: true });

const API_PORT = 3219;
const WEB_PORT = 5297;
const apiBase = `http://127.0.0.1:${API_PORT}/api`;
const webBase = `http://127.0.0.1:${WEB_PORT}`;
const DEMO_EMAIL = 'demo@example.invalid';
const DEMO_PASSWORD = 'demo-password-only';

// El temporal va bajo node_modules/ (ignorado por git): en algunas máquinas
// /tmp es un tmpfs donde SQLite/WAL puede fallar con SQLITE_IOERR_WRITE.
const tmpBase = join(root, 'node_modules');
const tmp = mkdtempSync(join(tmpBase, '.rma-readme-'));
const children = [];
const killChildren = () => { for (const child of children) child.kill('SIGKILL'); };
process.on('exit', killChildren);
const start = (command, args, options) => {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
  child.stdout.on('data', chunk => process.stdout.write(`[${args[0]}] ${chunk}`));
  child.stderr.on('data', chunk => process.stderr.write(`[${args[0]}] ${chunk}`));
  children.push(child);
  return child;
};
const waitFor = async (url, label) => {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch { /* todavía no escucha */ }
    await new Promise(done => setTimeout(done, 500));
  }
  throw new Error(`No respondió ${label}: ${url}`);
};

// --- Backend desechable con usuario demo -----------------------------------
const databasePath = join(tmp, 'demo.sqlite');
{
  const db = openDatabase(databasePath);
  db.prepare('INSERT INTO users (id,email,name,password_hash,created_at) VALUES (?,?,?,?,?)')
    .run(randomUUID(), DEMO_EMAIL, 'Operador Demo', hashPassword(DEMO_PASSWORD), new Date().toISOString());
  // Igual que el servidor e2e: proveedor de soporte sintético para que la
  // mascota esté disponible en la captura; ninguna llamada sale de local.
  db.exec('CREATE TABLE support_provider (id INTEGER PRIMARY KEY CHECK(id=1), encrypted TEXT NOT NULL, model TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0)');
  db.prepare('INSERT INTO support_provider VALUES (1,?,?,1)').run('synthetic-unused', 'demo-model');
  db.close();
}
for (const [url, label] of [[`${apiBase}/health`, 'API'], [`${webBase}/app/`, 'panel']]) {
  const busy = await fetch(url).then(response => response.ok).catch(() => false);
  if (busy) throw new Error(`El puerto de ${label} ya está en uso (${url}); cierra la instancia anterior`);
}
start(process.execPath, ['packages/backend/src/server.js'], {
  cwd: root,
  env: {
    ...process.env,
    HOST: '127.0.0.1', PORT: String(API_PORT),
    DATABASE_PATH: databasePath,
    PHOTOS_DIR: join(tmp, 'photos'), BACKUP_DIR: join(tmp, 'backups'), AUDIT_DIR: join(tmp, 'audit'),
    JWT_SECRET: randomBytes(48).toString('hex'),
    SUPPORT_MASTER_KEY: randomBytes(32).toString('base64'),
  },
});
const viteBin = [join(root, 'packages', 'web', 'node_modules', 'vite', 'bin', 'vite.js'),
  join(root, 'node_modules', 'vite', 'bin', 'vite.js')].find(path => existsSync(path));
if (!viteBin) throw new Error('No se encontró Vite: ejecuta npm ci primero');
start(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(WEB_PORT), '--strictPort'], {
  cwd: join(root, 'packages', 'web'),
  env: { ...process.env, API_ORIGIN: `http://127.0.0.1:${API_PORT}` },
});
await waitFor(`${apiBase}/health`, 'API');
await waitFor(`${webBase}/app/`, 'panel');

// --- Datos ficticios por la API --------------------------------------------
const post = async (path, data, token) => {
  const response = await fetch(`${apiBase}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(data),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${path} -> ${response.status}: ${JSON.stringify(body)}`);
  return body;
};
const { accessToken } = await post('/auth/login', { email: DEMO_EMAIL, password: DEMO_PASSWORD });

const now = new Date();
const monthOf = offset => {
  const date = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};
const currentMonth = monthOf(0);
const previousMonth = monthOf(-1);

const clients = [];
for (const [name, cnpj] of [
  ['Padaria Horizonte (demo)', '10203040000194'],
  ['Mercado Serra Azul (demo)', '20304050000170'],
]) {
  const client = await post('/clients', { name, cnpj }, accessToken);
  const contract = await post('/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }, accessToken);
  await post(`/contracts/${contract.id}/rates`, {
    effectiveFrom: '2020-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00',
    normalRateCents: 18000, extraRateCents: 25200, specialRateCents: 30600, lunchMinutes: 60, dinnerMinutes: 60,
  }, accessToken);
  clients.push({ ...client, contract });
}
const [padaria, mercado] = clients;

const equipment = {};
for (const [key, client, name, category] of [
  ['forno', padaria, 'Forno de lastro 1', 'flow'],
  ['camara', padaria, 'Câmara fria de fermentação', 'fria'],
  ['flowpack', padaria, 'Flowpack de embalagem', 'flow'],
  ['batedeira', padaria, 'Batedeira planetária', 'other'],
  ['balcao', mercado, 'Balcão refrigerado', 'fria'],
  ['serra', mercado, 'Serra de fita', 'other'],
]) {
  equipment[key] = await post('/equipments', { clientId: client.id, name, category }, accessToken);
}

const entry = (contract, month, day, start, end, equipmentIds, materials = []) => post('/entries', {
  clientUuid: randomUUID(), contractId: contract.id, date: `${month}-${day}`,
  attendance: 'BILLED', start, end, equipmentIds, materials,
}, accessToken);

// Mes anterior completo (para fechamento enviado e histórico).
await entry(padaria.contract, previousMonth, '03', '08:00', '12:00', [equipment.forno.id]);
await entry(padaria.contract, previousMonth, '10', '13:00', '18:30', [equipment.camara.id],
  [{ description: 'Gás refrigerante (demo)', quantity: 2, unitPriceCents: 14500 }]);
await entry(padaria.contract, previousMonth, '17', '08:00', '11:30', [equipment.flowpack.id]);
const previousClosing = await post('/closings', { contractId: padaria.contract.id, month: previousMonth }, accessToken);
await post(`/closings/${previousClosing.id}/transition`, { to: 'SENT' }, accessToken);

// Mes en curso, con horas normales, extras y piezas.
const firstVisit = await entry(padaria.contract, currentMonth, '02', '08:00', '12:00', [equipment.forno.id],
  [{ description: 'Vedações de porta (demo)', quantity: 4, unitPriceCents: 3200 }]);
await entry(padaria.contract, currentMonth, '05', '13:00', '19:30', [equipment.flowpack.id, equipment.batedeira.id]);
await entry(padaria.contract, currentMonth, '09', '08:00', '10:30', [equipment.camara.id]);
await entry(padaria.contract, currentMonth, '12', '18:00', '21:00', [equipment.forno.id]);
await entry(mercado.contract, currentMonth, '06', '09:00', '12:30', [equipment.balcao.id]);
await entry(mercado.contract, currentMonth, '11', '14:00', '17:00', [equipment.serra.id]);
await post('/parts', {
  entryId: firstVisit.id, equipmentId: equipment.forno.id,
  name: 'Resistência tubular (demo)', costCents: 48900, notes: 'Peça fictícia para a demonstração.',
}, accessToken);
await post('/closings', { contractId: padaria.contract.id, month: currentMonth }, accessToken);

// --- Capturas ---------------------------------------------------------------
const browser = await chromium.launch();
// Cierra el aviso/radar flotante de la mascota para no tapar el módulo;
// la mascota sigue visible en su esquina (y en la captura de Soporte).
const dismissNotice = async page => {
  for (const label of ['Fechar radar', 'Fechar aviso']) {
    const button = page.getByRole('button', { name: label, exact: true });
    if (await button.isVisible().catch(() => false)) await button.click().catch(() => {});
  }
};
const shot = async (page, name) => {
  await dismissNotice(page);
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(assetsDir, name) });
  console.log(`captura: docs/assets/${name}`);
};
const login = async page => {
  await page.goto(`${webBase}/app/`);
  await page.getByLabel('E-mail', { exact: true }).fill(DEMO_EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.locator('main[data-support-screen]').waitFor({ state: 'visible' });
  await page.waitForTimeout(900);
};
const openModule = async (page, label, screen) => {
  await page.locator('nav[aria-label="Módulos"] button', { hasText: label }).first().click();
  await page.locator(`main[data-support-screen="${screen}"]`).waitFor({ state: 'visible' });
  await page.waitForTimeout(900);
};
const selectScope = async page => {
  const clientSelect = page.locator('#scope-client');
  if (await clientSelect.count()) {
    await clientSelect.selectOption(padaria.id);
    await page.waitForTimeout(500);
    const contractSelect = page.locator('#scope-contract');
    if (await contractSelect.count()) await contractSelect.selectOption(padaria.contract.id);
    await page.waitForTimeout(700);
  }
};

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
  const page = await context.newPage();
  await page.goto(`${webBase}/app/`);
  await page.getByRole('button', { name: 'Entrar', exact: true }).waitFor();
  await shot(page, '01-login.png');
  await login(page);
  await selectScope(page);
  await shot(page, '02-vision-general.png');
  await openModule(page, 'Lançamentos', 'entries');
  await selectScope(page);
  await shot(page, '03-lanzamientos.png');
  await openModule(page, 'Equipamentos', 'equipment');
  await selectScope(page);
  await shot(page, '04-equipamientos.png');
  await openModule(page, 'Fechamento', 'closing');
  await selectScope(page);
  await shot(page, '05-fechamento.png');
  await openModule(page, 'Histórico', 'history');
  await shot(page, '06-historico.png');
  await openModule(page, 'Suporte', 'support');
  await shot(page, '07-soporte.png');
  await context.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 }, locale: 'pt-BR', isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  const mobilePage = await mobile.newPage();
  await login(mobilePage);
  await shot(mobilePage, '08-movil.png');
  await mobile.close();

  // --- Video corto: recorrido por los módulos principales ------------------
  const videoDir = join(tmp, 'video');
  mkdirSync(videoDir, { recursive: true });
  const videoContext = await browser.newContext({
    viewport: { width: 1280, height: 720 }, locale: 'pt-BR',
    recordVideo: { dir: videoDir, size: { width: 1280, height: 720 } },
  });
  const videoPage = await videoContext.newPage();
  await login(videoPage);
  await selectScope(videoPage);
  await videoPage.waitForTimeout(1600);
  for (const [label, screen] of [
    ['Lançamentos', 'entries'], ['Equipamentos', 'equipment'],
    ['Fechamento', 'closing'], ['Histórico', 'history'], ['Visão geral', 'overview'],
  ]) {
    await openModule(videoPage, label, screen);
    await selectScope(videoPage);
    await dismissNotice(videoPage);
    await videoPage.mouse.move(760, 420, { steps: 12 });
    await videoPage.waitForTimeout(1700);
  }
  await videoContext.close();
  const [webm] = readdirSync(videoDir).filter(name => name.endsWith('.webm'));
  if (!webm) throw new Error('Playwright no grabó el video');
  const webmPath = join(videoDir, webm);
  const ffmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (ffmpeg.status === 0) {
    const run = args => {
      const result = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
      if (result.status !== 0) throw new Error(`ffmpeg falló: ${args.join(' ')}`);
    };
    run(['-i', webmPath, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '28', '-preset', 'slow',
      '-movflags', '+faststart', '-an', join(assetsDir, 'demo-central-noturna.mp4')]);
    // El GIF se deriva del MP4 (ya suavizado por H.264): desde el WebM crudo
    // pesaba ~6 veces más por el ruido de la grabación.
    run(['-i', join(assetsDir, 'demo-central-noturna.mp4'), '-vf',
      'fps=7,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4',
      join(assetsDir, 'demo-central-noturna.gif')]);
    console.log('video: docs/assets/demo-central-noturna.mp4 + .gif');
  } else {
    renameSync(webmPath, join(assetsDir, 'demo-central-noturna.webm'));
    console.log('ffmpeg no disponible: se conservó demo-central-noturna.webm');
  }
} finally {
  await browser.close().catch(() => {});
  killChildren();
  rmSync(tmp, { recursive: true, force: true });
}
console.log('Listo: assets en docs/assets/ con datos ficticios.');
