import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/db.js';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';

test('migrations create the full schema once and are idempotent', () => {
  const db = openDatabase(':memory:');
  try {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row => row.name);
    for (const table of ['users','refresh_tokens','clients','contracts','rate_schedules','holidays','equipments','service_entries','entry_equipments','entry_materials','entry_attachments','monthly_closings','closing_events']) assert.ok(tables.includes(table), table);
    assert.equal(db.pragma('user_version', { simple: true }), 1);
    assert.equal(db.pragma('journal_mode', { simple: true }), 'memory');
  } finally { db.close(); }
});

test('file database uses WAL and survives reopening without duplicating schema', () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-db-'));
  try {
    const path = join(directory, 'nested', 'rma.db');
    const first = openDatabase(path);
    assert.equal(first.pragma('journal_mode', { simple: true }), 'wal');
    first.close();
    const second = openDatabase(path);
    assert.equal(second.prepare("SELECT count(*) c FROM sqlite_master WHERE name='clients'").get().c, 1);
    second.close();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('production configuration fails closed without a strong JWT secret', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /JWT_SECRET/);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'short' }), /JWT_SECRET/);
  assert.doesNotThrow(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(32) }));
  assert.equal(loadConfig({}).port, 3000);
});

test('health endpoint verifies the database', async () => {
  const db = openDatabase(':memory:');
  const app = buildApp({ db, config: loadConfig({}) });
  try {
    const response = await app.inject({ method: 'GET', url: '/api/health' });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { status: 'ok' });
  } finally { await app.close(); }
});
