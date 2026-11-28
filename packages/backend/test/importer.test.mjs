import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../src/db.js';
import { seed } from '../src/seed.js';

test('seed is idempotent and requires explicit credentials', () => {
  const db = openDatabase(':memory:');
  try {
    assert.throws(() => seed(db, {}), /SEED_EMAIL/);
    const first = seed(db, { email: 'op@example.com', password: 'seed-password' });
    const second = seed(db, { email: 'op@example.com', password: 'seed-password' });
    assert.equal(first.clientId, second.clientId);
    assert.equal(first.contractId, second.contractId);
    assert.equal(db.prepare('SELECT count(*) c FROM clients').get().c, 1);
    assert.equal(db.prepare('SELECT count(*) c FROM equipments').get().c, 4);
    assert.equal(db.prepare('SELECT count(*) c FROM rate_schedules').get().c, 1);
  } finally { db.close(); }
});

test('local importer previews and applies rows, refusing closed months', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-import-'));
  const databasePath = join(directory, 'rma.db');
  const workbookPath = join(directory, 'hours.xlsx');
  try {
    const db = openDatabase(databasePath);
    const ids = seed(db, { email: 'op@example.com', password: 'seed-password' });
    db.close();
    const ExcelJS = (await import('exceljs')).default;
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('LANÇAMENTOS');
    sheet.getCell('B6').value = 'header';
    sheet.getCell('B7').value = new Date('2026-09-02T00:00:00.000Z');
    sheet.getCell('C7').value = '13:00';
    sheet.getCell('D7').value = '18:35';
    sheet.getCell('G7').value = 'SIM';
    await workbook.xlsx.writeFile(workbookPath);
    const run = extra => spawnSync(process.execPath, ['scripts/import-xlsx.mjs', workbookPath, ids.contractId, ...extra], {
      cwd: new URL('../', import.meta.url), env: { ...process.env, DATABASE_PATH: databasePath, NODE_ENV: 'test' }, encoding: 'utf8'
    });
    const preview = run(['--dry-run']);
    assert.equal(preview.status, 0, preview.stderr);
    assert.equal(JSON.parse(preview.stdout).rows, 1);
    assert.equal(JSON.parse(preview.stdout).applied, false);
    const applied = run(['--apply']);
    assert.equal(applied.status, 0, applied.stderr);
    const check = openDatabase(databasePath);
    try {
      assert.equal(check.prepare('SELECT count(*) c FROM service_entries').get().c, 1);
      check.prepare(`INSERT INTO monthly_closings (id, contract_id, month, state, created_at, updated_at) VALUES (?, ?, '2026-09', 'SENT', datetime('now'), datetime('now'))`).run(randomUUID(), ids.contractId);
    } finally { check.close(); }
    const refused = run(['--apply']);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /closed/);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
