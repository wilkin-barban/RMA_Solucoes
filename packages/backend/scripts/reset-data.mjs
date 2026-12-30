#!/usr/bin/env node
import Database from 'better-sqlite3';
import { lstatSync, readdirSync, realpathSync, rmdirSync, unlinkSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const operational = [
  'part_photos', 'parts', 'closing_payment_ids', 'closing_payments', 'closing_events',
  'user_notifications', 'notifications', 'monthly_closings', 'entry_attachments', 'entry_materials',
  'entry_equipments', 'service_entries', 'rate_schedules', 'equipments', 'contracts',
  'clients', 'audit_events'
];
const protectedTables = ['users', 'refresh_tokens', 'mfa_recovery_codes', 'holidays', 'revision_counter', 'rate_limits'];
const counts = (db, tables) => Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT count(*) AS count FROM ${table}`).get().count]));
export const countOperationalRows = db => counts(db, operational);

// Inspect the whole tree first; never follow links, including the photos root.
function photoTree(photosDir, db) {
  const root = resolve(photosDir);
  const rootStat = lstatSync(root);
  if (rootStat.isSymbolicLink()) throw new Error('Photos directory is a symlink');
  if (!rootStat.isDirectory()) throw new Error('Photos directory is not a directory');
  const realRoot = realpathSync(root);
  const files = [], dirs = [];
  function visit(path) {
    let stat;
    try { stat = lstatSync(path); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
    if (stat.isSymbolicLink()) throw new Error(`Symlink in photos tree: ${path}`);
    if (stat.isDirectory()) {
      for (const name of readdirSync(path)) visit(join(path, name));
      dirs.push(path);
    } else if (stat.isFile()) files.push(path);
    else throw new Error(`Unsupported photos tree entry: ${path}`);
  }
  for (const name of readdirSync(realRoot)) visit(join(realRoot, name));
  if (db.name && db.name !== ':memory:') {
    const database = realpathSync(db.name);
    const rel = relative(realRoot, database);
    if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) throw new Error('Database is inside the photos directory');
  }
  return { files, dirs };
}

export function resetOperationalData(db, { photosDir, confirm = false } = {}) {
  const before = countOperationalRows(db);
  if (!confirm) return before;
  if (!photosDir) throw new Error('photosDir is required');
  db.pragma('foreign_keys = ON');
  if (db.pragma('foreign_keys', { simple: true }) !== 1) throw new Error('Could not enable foreign keys');
  const tree = photoTree(photosDir, db);
  db.transaction(() => {
    const protectedBefore = counts(db, protectedTables);
    for (const table of operational) db.prepare(`DELETE FROM ${table}`).run();
    const protectedAfter = counts(db, protectedTables);
    for (const table of protectedTables) {
      if (protectedBefore[table] !== protectedAfter[table]) throw new Error(`Protected table changed: ${table}`);
    }
  }).immediate();
  // Files are removed only after the rows committed: a failed transaction must not leave the
  // database referencing photos that no longer exist. A failure here leaves only orphan files.
  for (const file of tree.files) unlinkSync(file);
  for (const dir of tree.dirs) rmdirSync(dir);
  const integrity = db.pragma('integrity_check');
  if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok') throw new Error(`Integrity check failed: ${JSON.stringify(integrity)}`);
  return before;
}

function main(args) {
  let dbPath, photosDir, confirm = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--db' || arg === '--photos') {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error(`${arg} requires a path`);
      if (arg === '--db') dbPath = value; else photosDir = value;
    } else if (arg === '--confirm') confirm = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!dbPath || !photosDir) throw new Error('Usage: --db <path> --photos <dir> [--confirm]');
  const db = new Database(dbPath, { fileMustExist: true, readonly: !confirm });
  try {
    console.log(`Database: ${resolve(dbPath)}`);
    const rows = countOperationalRows(db);
    for (const [table, count] of Object.entries(rows)) console.log(`${table}: ${count}`);
    if (!confirm) console.log('Dry run; no changes made.');
    else { resetOperationalData(db, { photosDir, confirm }); console.log('Reset complete; integrity_check: ok'); }
  } finally { db.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
