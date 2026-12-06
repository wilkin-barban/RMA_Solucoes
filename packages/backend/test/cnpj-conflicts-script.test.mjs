import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import Database from 'better-sqlite3';

const script = new URL('../scripts/cnpj-conflicts.mjs', import.meta.url).pathname;
function database(rows = [], withClients = true) {
  const path = join(mkdtempSync(join(tmpdir(), 'cnpj-report-')), 'test.db');
  const db = new Database(path);
  if (withClients) {
    db.exec('CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT NOT NULL, cnpj TEXT, deleted_at TEXT)');
    const insert = db.prepare('INSERT INTO clients VALUES (?, ?, ?, ?)');
    for (const row of rows) insert.run(...row);
  } else db.exec('CREATE TABLE other (id TEXT)');
  db.close();
  return path;
}
function run(path, env = {}) {
  const result = spawnSync(process.execPath, [script, ...(path === undefined ? [] : [path])], {
    encoding: 'utf8', env: { ...process.env, RMA_DB: '', ...env }
  });
  assert.equal(result.error, undefined);
  return result;
}
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');

test('clean database exits 0, including deleted clients and null CNPJs', () => {
  const path = database([
    ['1', 'Live', '12.345/0001-00', null], ['2', 'Deleted', '12345000100', '2025-01-01'],
    ['3', 'Null one', null, null], ['4', 'Null two', null, null]
  ]);
  const result = run(path);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), '');
});

test('reports every normalized conflict group with names and ids on separate lines without changing bytes', () => {
  const path = database([
    ['1', 'First client', '12.345/0001-00', null], ['2', 'Second client', '12 345000100', null],
    ['3', 'Third client', '99.999', null], ['4', 'Fourth client', '99999', null],
    ['5', 'Deleted duplicate', '99999', '2025-01-01']
  ]);
  const before = hash(path);
  const result = run(path);
  assert.equal(result.status, 2, result.stderr);
  assert.equal(hash(path), before);
  const lines = result.stdout.trim().split('\n');
  assert.equal(lines.length, 2);
  const first = lines.find(line => line.includes('12345000100'));
  const second = lines.find(line => line.includes('99999'));
  assert.ok(first && first.includes('First client') && first.includes('Second client') && first.includes('1') && first.includes('2'));
  assert.ok(second && second.includes('Third client') && second.includes('Fourth client') && second.includes('3') && second.includes('4'));
  assert.doesNotMatch(result.stdout, /Deleted duplicate/);
});

test('RMA_DB is accepted and argv takes precedence', () => {
  const clean = database();
  const conflict = database([['a', 'A', '1', null], ['b', 'B', '1', null]]);
  assert.equal(run(undefined, { RMA_DB: conflict }).status, 2);
  assert.equal(run(clean, { RMA_DB: conflict }).status, 0);
});

test('missing clients table is a clear read error without modifying the database', () => {
  const path = database([], false);
  const before = hash(path);
  const result = run(path);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /clients/i);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
  assert.equal(hash(path), before);
});

test('missing path or file exits 1 without creating a database or printing a stack', () => {
  const missing = join(mkdtempSync(join(tmpdir(), 'cnpj-missing-')), 'missing.db');
  const usage = run(undefined);
  assert.equal(usage.status, 1);
  assert.match(usage.stderr, /usage/i);
  const result = run(missing);
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
  assert.throws(() => readFileSync(missing), { code: 'ENOENT' });
});
