import { unlinkSync } from 'node:fs';
import Database from 'better-sqlite3';
import { backupDatabase } from '../src/services/backup.js';

if (!process.argv.includes('--yes')) {
  process.stderr.write('Refusing rollback without --yes\n');
  process.exitCode = 1;
} else {
  // Open an existing database without running forward migrations.
  const db = new Database(process.env.DATABASE_PATH ?? 'data/rma.db', { fileMustExist: true });
  try {
    // The snapshot must describe exactly the state the rollback mutates: detect
    // writes from other connections between snapshot and schema change.
    for (let attempt = 0; attempt < 3; attempt++) {
      const externalRevision = db.pragma('data_version', { simple: true });
      const backup = await backupDatabase(db, process.env.BACKUP_DIR ?? '/app/data/backups');
      const done = db.transaction(() => {
        if (externalRevision !== db.pragma('data_version', { simple: true })) return false;
        // Both index generations depend on clients.deleted_at and must be removed before that column.
        // This is inside the same transaction and after the backup, so a failed rollback keeps them.
        db.exec('DROP TRIGGER IF EXISTS clients_cnpj_guard_insert; DROP TRIGGER IF EXISTS clients_cnpj_guard_update; DROP INDEX IF EXISTS clients_live_cnpj_normalized_unique; DROP INDEX IF EXISTS clients_live_cnpj_unique');
        db.exec('DROP TABLE IF EXISTS audit_events');
        for (const table of ['clients', 'contracts']) {
          const columns = db.pragma(`table_info(${table})`).map(column => column.name);
          for (const column of ['deleted_at', 'deleted_by']) {
            if (columns.includes(column)) db.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
          }
        }
        return true;
      }).immediate();
      if (done) { process.stdout.write(`${backup}\n`); break; }
      try { unlinkSync(backup); } catch { /* snapshot already gone */ }
      if (attempt === 2) throw new Error('Concurrent writes detected; stop the application and retry.');
    }
  } finally { db.close(); }
}
