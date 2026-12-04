import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase, migrate } from '../src/db.js';

test('parts require an entry, client and machine and photos require a valid part and kind', () => {
  const db = openDatabase(':memory:');
  try {
    db.exec(`INSERT INTO clients (id,name,created_at) VALUES ('c','Client','2020');
      INSERT INTO contracts (id,client_id,billing_mode,created_at) VALUES ('k','c','HOURLY_FROM_FIRST_VISIT','2020');
      INSERT INTO equipments (id,client_id,name,created_at) VALUES ('m','c','Machine','2020');
      INSERT INTO service_entries (id,client_uuid,contract_id,date,attendance,start_time,end_time,created_at,updated_at) VALUES ('e','u','k','2026-01-01','BILLED','08:00','09:00','2020','2020')`);
    assert.equal(db.prepare("SELECT charge_treatment FROM service_entries WHERE id='e'").get().charge_treatment, null);
    db.prepare("UPDATE service_entries SET charge_treatment='INCLUDED' WHERE id='e'").run();
    assert.equal(db.prepare("SELECT charge_treatment FROM service_entries WHERE id='e'").get().charge_treatment, 'INCLUDED');
    db.prepare("UPDATE service_entries SET charge_treatment='EXTRA' WHERE id='e'").run();
    assert.throws(() => db.prepare("UPDATE service_entries SET charge_treatment='UNKNOWN' WHERE id='e'").run());
    assert.equal(db.prepare("SELECT charge_treatment FROM service_entries WHERE id='e'").get().charge_treatment, 'EXTRA');
    const part = db.prepare('INSERT INTO parts (id,client_id,entry_id,equipment_id,name,cost_cents,created_at,updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    part.run('p','c','e','m','Part',1500,'2020','2020');
    assert.throws(() => part.run('no-entry','c',null,'m','Part',1,'2020','2020'));
    assert.throws(() => part.run('missing-machine','c','e','missing','Part',1,'2020','2020'));
    assert.throws(() => part.run('negative','c','e','m','Part',-1,'2020','2020'));
    db.exec("INSERT INTO clients (id,name,created_at) VALUES ('other','Other','2020'); INSERT INTO contracts (id,client_id,billing_mode,created_at) VALUES ('other-k','other','HOURLY_FROM_FIRST_VISIT','2020'); INSERT INTO equipments (id,client_id,name,created_at) VALUES ('other-m','other','Other','2020')");
    assert.throws(() => part.run('wrong-machine','c','e','other-m','Part',1,'2020','2020'));
    assert.throws(() => part.run('wrong-client','other','e','other-m','Part',1,'2020','2020'));
    assert.throws(() => db.prepare("UPDATE parts SET equipment_id='other-m' WHERE id='p'").run());
    assert.equal(db.prepare("SELECT equipment_id FROM parts WHERE id='p'").get().equipment_id, 'm');
    assert.throws(() => db.prepare("UPDATE service_entries SET contract_id='other-k' WHERE id='e'").run());
    assert.throws(() => db.prepare("UPDATE equipments SET client_id='other' WHERE id='m'").run());
    assert.throws(() => db.prepare("UPDATE contracts SET client_id='other' WHERE id='k'").run());
    const photo = db.prepare('INSERT INTO part_photos (id,part_id,kind,filename,content_type,stored_path,size_bytes,created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    photo.run('p1','p','BEFORE','before.jpg','image/jpeg','private/p1',100,'2020');
    assert.throws(() => photo.run('bad','p','OTHER','x','image/jpeg','private/x',100,'2020'));
    assert.throws(() => photo.run('huge','p','AFTER','x','image/jpeg','private/x',10485761,'2020'));
    assert.throws(() => photo.run('missing','no-part','AFTER','x','image/jpeg','private/x',100,'2020'));
    migrate(db);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM parts').get().n, 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM part_photos').get().n, 1);
    assert.deepEqual(db.pragma('foreign_key_check'), []);
  } finally { db.close(); }
});

test('an existing parts table gains the version column without touching its rows', () => {
  // Production already had the parts table before this column existed, so the additive migration
  // must run on that shape, not only on a fresh database.
  const file = join(tmpdir(), `rma-parts-version-${randomUUID()}.db`);
  const legacy = new DatabaseSync(file);
  legacy.exec("CREATE TABLE parts (id TEXT PRIMARY KEY, client_id TEXT NOT NULL, entry_id TEXT NOT NULL, equipment_id TEXT NOT NULL, name TEXT NOT NULL, cost_cents INTEGER NOT NULL, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL); INSERT INTO parts VALUES ('p1','c1','e1','m1','Peça antiga',1500,NULL,'2026-01-01','2026-01-01');");
  legacy.close();
  try {
    const db = openDatabase(file);
    try {
      assert.equal(db.prepare('PRAGMA table_info(parts)').all().some(column => column.name === 'version'), true, 'the column is added');
      assert.deepEqual(db.prepare('SELECT name, cost_cents, version FROM parts WHERE id = ?').get('p1'), { name: 'Peça antiga', cost_cents: 1500, version: 0 });
    } finally { db.close(); }
  } finally { rmSync(file, { force: true }); }
});
