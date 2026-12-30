import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';

const require = createRequire(import.meta.url);
const sqliteEntry = require.resolve('better-sqlite3');
const script = resolve(import.meta.dirname, '../../../scripts/backup-snapshot.cjs');
const jpeg = (label) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(label), Buffer.from([0xff, 0xd9])]);

test('snapshot manifest describes the backed-up database despite a concurrent write', () => {
  const root = mkdtempSync(join(tmpdir(), 'rma-backup-race-'));
  try {
    const src = join(root, 'src');
    const dst = join(root, 'dst');
    const photos = join(src, 'photos', 'parts', 'p1');
    mkdirSync(photos, { recursive: true });
    writeFileSync(join(photos, 'first.jpg'), jpeg('first'));
    const dbPath = join(src, 'rma.db');
    const seed = new Database(dbPath);
    seed.exec('PRAGMA journal_mode=WAL');
    seed.exec('PRAGMA user_version=7');
    seed.exec('CREATE TABLE part_photos (id TEXT PRIMARY KEY, stored_path TEXT NOT NULL)');
    seed.prepare('INSERT INTO part_photos (id, stored_path) VALUES (?, ?)').run('first', '/app/data/photos/parts/p1/first.jpg');
    seed.close();

    // The write lands while the backup has already started: before the fix the
    // script read counts and references from the live source before db.backup(),
    // so its manifest described the old state while the snapshot held the new row.
    const preload = join(root, 'race.cjs');
    writeFileSync(preload, `
      const fs = require('fs');
      const Module = require('module');
      const Database = require(${JSON.stringify(sqliteEntry)});
      const originalLoad = Module._load;
      Module._load = function (request, parent, isMain) {
        if (request === '/app/node_modules/better-sqlite3') return Database;
        return originalLoad.apply(this, arguments);
      };
      const originalBackup = Database.prototype.backup;
      Database.prototype.backup = async function (dest, options) {
        if (!this.__raced) {
          this.__raced = true;
          const writer = new Database(${JSON.stringify(dbPath)});
          writer.prepare('INSERT INTO part_photos (id, stored_path) VALUES (?, ?)').run('second', '/app/data/photos/parts/p1/second.jpg');
          writer.close();
          fs.writeFileSync(${JSON.stringify(join(photos, 'second.jpg'))}, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('second'), Buffer.from([0xff, 0xd9])]));
        }
        return originalBackup.call(this, dest, options);
      };
    `);
    const child = spawnSync(process.execPath, [script], {
      env: {
        ...process.env,
        BACKUP_SRC: src,
        BACKUP_DST: dst,
        NODE_OPTIONS: `--require ${preload}`
      },
      encoding: 'utf8'
    });
    assert.equal(child.status, 0, `backup failed: ${child.stdout}\n${child.stderr}`);

    const manifest = JSON.parse(readFileSync(join(dst, 'manifiesto.json'), 'utf8'));
    const snapshot = new Database(join(dst, 'data', 'rma.db'), { readonly: true });
    const rows = snapshot.prepare('SELECT count(*) AS n FROM part_photos').get().n;
    const userVersion = snapshot.pragma('user_version', { simple: true });
    snapshot.close();
    assert.equal(rows, 2, 'the snapshot includes the concurrent write');
    assert.equal(userVersion, 7);
    assert.deepEqual(manifest.database.conteos, { part_photos: 2 }, 'manifest counts come from the snapshot');
    assert.equal(manifest.database.user_version, 7);
    assert.equal(manifest.referencias.total, 2, 'manifest references come from the snapshot');
    assert.equal(manifest.referencias.faltantes, 0);
    assert.deepEqual(manifest.photos.map(photo => photo.path).sort(), [
      'data/photos/parts/p1/first.jpg',
      'data/photos/parts/p1/second.jpg'
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
