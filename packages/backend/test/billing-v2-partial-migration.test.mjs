import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { openDatabase } from '../src/db.js';

test('partial legacy rate schema is tolerated and missing meal data is retried once available', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-partial-v2-'));
  try {
    const path = join(dir, 'db.sqlite');
    const legacy = new Database(path);
    legacy.exec(`CREATE TABLE contracts (id TEXT PRIMARY KEY);
      CREATE TABLE service_entries (id TEXT PRIMARY KEY, contract_id TEXT, date TEXT, lunch INTEGER, dinner INTEGER);
      CREATE TABLE rate_schedules (id TEXT PRIMARY KEY, contract_id TEXT);
      INSERT INTO contracts VALUES ('k');
      INSERT INTO service_entries VALUES ('entry','k','2026-01-31',1,0);
      PRAGMA user_version = 1`);
    legacy.close();
    let db = openDatabase(path);
    assert.deepEqual(db.prepare('SELECT lunch_minutes,dinner_minutes FROM service_entries').get(), { lunch_minutes:null, dinner_minutes:null });
    db.exec(`ALTER TABLE rate_schedules ADD COLUMN effective_from TEXT;
      ALTER TABLE rate_schedules ADD COLUMN effective_to TEXT;
      ALTER TABLE rate_schedules ADD COLUMN created_at TEXT;
      ALTER TABLE rate_schedules ADD COLUMN lunch_minutes INTEGER;
      ALTER TABLE rate_schedules ADD COLUMN dinner_minutes INTEGER;
      INSERT INTO rate_schedules VALUES ('r','k','2026-01-01',NULL,'2020',50,30)`);
    db.close();
    db = openDatabase(path);
    try {
      assert.deepEqual(db.prepare('SELECT lunch_minutes,dinner_minutes FROM service_entries').get(), { lunch_minutes:50, dinner_minutes:0 });
      assert.equal(db.pragma('integrity_check', { simple:true }), 'ok');
    } finally { db.close(); }
  } finally { rmSync(dir, { recursive:true, force:true }); }
});
