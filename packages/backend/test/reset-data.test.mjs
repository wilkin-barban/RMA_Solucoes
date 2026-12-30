import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { openDatabase } from '../src/db.js';
import Database from 'better-sqlite3';
import { countOperationalRows, resetOperationalData } from '../scripts/reset-data.mjs';

const tables = ['part_photos', 'parts', 'closing_payment_ids', 'closing_payments', 'closing_events', 'user_notifications', 'monthly_closings', 'entry_attachments', 'entry_materials', 'entry_equipments', 'service_entries', 'rate_schedules', 'equipments', 'contracts', 'clients', 'notifications', 'audit_events'];
const preserved = ['users', 'refresh_tokens', 'mfa_recovery_codes', 'holidays', 'revision_counter', 'rate_limits'];
const snapshot = (db, names) => Object.fromEntries(names.map(name => [name, db.prepare(`SELECT * FROM ${name} ORDER BY rowid`).all()]));

function seed(db, photo, attachment = 'unused') {
  db.exec(`
    INSERT INTO users (id,email,name,password_hash,created_at) VALUES ('u','admin@example.test','Admin','hash','2020');
    INSERT INTO refresh_tokens (id,user_id,token_hash,expires_at,created_at) VALUES ('t','u','hash','2099','2020');
    INSERT INTO mfa_recovery_codes (id,user_id,code_hash,created_at) VALUES ('m','u','hash','2020');
    INSERT INTO rate_limits VALUES ('login','hash',1,1,2);
    INSERT INTO clients (id,name,created_at) VALUES ('c','Client','2020');
    INSERT INTO contracts (id,client_id,billing_mode,created_at) VALUES ('co','c','HOURLY_FROM_FIRST_VISIT','2020');
    INSERT INTO rate_schedules (id,contract_id,effective_from,normal_start,normal_end,extra_end,normal_rate_cents,extra_rate_cents,special_rate_cents,created_at) VALUES ('r','co','2020','08:00','17:00','20:00',1,1,1,'2020');
    INSERT INTO equipments (id,client_id,name,created_at) VALUES ('eq','c','Equipment','2020');
    INSERT INTO service_entries (id,client_uuid,contract_id,date,attendance,created_at,updated_at) VALUES ('e','uuid','co','2020','ABSENCE','2020','2020');
    INSERT INTO entry_equipments VALUES ('e','eq');
    INSERT INTO entry_materials (id,entry_id,description,quantity) VALUES ('em','e','Material',1);
    INSERT INTO monthly_closings (id,contract_id,month,state,created_at,updated_at) VALUES ('cl','co','2020-01','DRAFT','2020','2020');
    INSERT INTO closing_events (id,closing_id,action,to_state,created_at) VALUES ('ce','cl','create','DRAFT','2020');
    INSERT INTO closing_payments (id,closing_id,source,sequence) VALUES ('pay','cl','LEGACY_PAID',1);
    INSERT INTO closing_payment_ids (closing_id,payment_id) VALUES ('cl','pay');
    INSERT INTO notifications (id,key,rule,severity,closing_id,contract_id,client_id,title,message,created_at,updated_at) VALUES ('n','key','rule','warning','cl','co','c','title','message','2020','2020');
    INSERT INTO user_notifications (id,user_id,source_key,kind,level,title,message,closing_id,contract_id,client_id,created_at) VALUES ('un','u','src','closing','info','title','message','cl','co','c','2020');
    INSERT INTO audit_events (id,action) VALUES ('audit','create');
    INSERT INTO parts (id,client_id,entry_id,equipment_id,name,cost_cents,created_at,updated_at) VALUES ('p','c','e','eq','Part',1,'2020','2020');
    INSERT INTO holidays (date,name,scope) VALUES ('2030-01-01','Custom','national');
  `);
  db.prepare("INSERT INTO entry_attachments VALUES ('a','e','file','text/plain',?,'2020')").run(attachment);
  db.prepare("INSERT INTO part_photos (id,part_id,kind,filename,content_type,stored_path,size_bytes,created_at) VALUES ('photo','p','BEFORE','x.jpg','image/jpeg',?,1,'2020')").run(photo);
}

test('dry run preserves everything; confirmed reset preserves protected data and is idempotent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-reset-test-'));
  const db = openDatabase(':memory:');
  try {
    const photo = join(dir, 'parts', 'p', 'x.jpg');
    mkdirSync(join(dir, 'parts', 'p'), { recursive: true });
    writeFileSync(photo, 'x');
    seed(db, photo);
    const before = snapshot(db, [...tables, ...preserved]);
    assert.ok(tables.every(table => before[table].length > 0));
    resetOperationalData(db, { photosDir: dir, confirm: false });
    assert.deepEqual(snapshot(db, [...tables, ...preserved]), before);
    assert.ok(existsSync(photo));
    resetOperationalData(db, { photosDir: dir, confirm: true });
    assert.deepEqual(countOperationalRows(db), Object.fromEntries(tables.map(table => [table, 0])));
    assert.deepEqual(snapshot(db, preserved), Object.fromEntries(preserved.map(table => [table, before[table]])));
    assert.equal(existsSync(photo), false);
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    resetOperationalData(db, { photosDir: dir, confirm: true });
    assert.deepEqual(countOperationalRows(db), Object.fromEntries(tables.map(table => [table, 0])));
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('CLI dry run reports counts without changing the database or photos', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-reset-cli-'));
  const path = join(dir, 'test.sqlite');
  try {
    const db = openDatabase(path);
    const photo = join(dir, 'parts', 'p', 'x.jpg');
    mkdirSync(join(dir, 'parts', 'p'), { recursive: true });
    writeFileSync(photo, 'x');
    seed(db, photo);
    const before = snapshot(db, [...tables, ...preserved]);
    db.close();
    const result = spawnSync(process.execPath, ['packages/backend/scripts/reset-data.mjs', '--db', path, '--photos', dir], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /clients/);
    assert.ok(result.stdout.includes(path));
    const reopened = new Database(path, { readonly: true, fileMustExist: true });
    try { assert.deepEqual(snapshot(reopened, [...tables, ...preserved]), before); } finally { reopened.close(); }
    assert.ok(existsSync(photo));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('confirmed reset removes entry attachment files and keeps the photos root', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-reset-attachment-'));
  const db = openDatabase(':memory:');
  try {
    const photo = join(dir, 'parts', 'p', 'x.jpg');
    const attachment = join(dir, 'e', 'att.png');
    mkdirSync(join(dir, 'parts', 'p'), { recursive: true });
    mkdirSync(join(dir, 'e'), { recursive: true });
    writeFileSync(photo, 'x');
    writeFileSync(attachment, 'x');
    seed(db, photo, attachment);
    resetOperationalData(db, { photosDir: dir, confirm: true });
    assert.equal(existsSync(photo), false);
    assert.equal(existsSync(attachment), false, 'private attachment file is removed');
    assert.equal(existsSync(join(dir, 'e')), false, 'entry attachment directory is removed');
    assert.equal(existsSync(join(dir, 'parts')), false, 'part photo directory is removed');
    assert.equal(existsSync(dir), true, 'the photos volume root stays in place');
    assert.equal(db.prepare('SELECT count(*) AS count FROM entry_attachments').get().count, 0);
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('refuses a symlinked parts directory without touching its target or rows', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-reset-link-'));
  const db = openDatabase(':memory:');
  try {
    const target = join(dir, 'outside');
    const photos = join(dir, 'photos');
    mkdirSync(target); mkdirSync(photos);
    const photo = join(target, 'x.jpg'); writeFileSync(photo, 'x');
    symlinkSync(target, join(photos, 'parts'));
    seed(db, photo);
    assert.throws(() => resetOperationalData(db, { photosDir: photos, confirm: true }), /symlink/i);
    assert.ok(existsSync(photo));
    assert.equal(countOperationalRows(db).clients, 1);
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('refuses a database placed anywhere inside the photos tree', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-reset-db-'));
  const photos = join(dir, 'photos');
  mkdirSync(join(photos, 'parts'), { recursive: true });
  const nested = openDatabase(join(photos, 'data.sqlite'));
  try {
    assert.throws(() => resetOperationalData(nested, { photosDir: photos, confirm: true }), /photos directory/i);
    assert.equal(nested.prepare('SELECT count(*) AS count FROM clients').get().count, 0);
  } finally { nested.close(); rmSync(dir, { recursive: true, force: true }); }
});
