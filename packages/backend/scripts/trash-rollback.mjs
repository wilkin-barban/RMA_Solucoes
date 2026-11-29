import Database from 'better-sqlite3';
import { backupDatabase } from '../src/services/backup.js';

if (!process.argv.includes('--yes')) {
  process.stderr.write('Refusing rollback without --yes\n');
  process.exitCode = 1;
} else {
  // Open an existing database without running forward migrations.
  const db = new Database(process.env.DATABASE_PATH ?? 'data/rma.db', { fileMustExist: true });
  try {
    const backup = await backupDatabase(db, process.env.BACKUP_DIR ?? '/app/data/backups');
    db.transaction(() => {
      db.exec('DROP TABLE IF EXISTS audit_events');
      for (const table of ['clients', 'contracts']) {
        const columns = db.pragma(`table_info(${table})`).map(column => column.name);
        for (const column of ['deleted_at', 'deleted_by']) {
          if (columns.includes(column)) db.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
        }
      }
    }).immediate();
    process.stdout.write(`${backup}\n`);
  } finally { db.close(); }
}
