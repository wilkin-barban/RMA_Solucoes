import Database from 'better-sqlite3';
import { cnpjKeySql } from '../src/db.js';

const path = process.argv[2] || process.env.RMA_DB;
if (!path) {
  console.error('Usage: node scripts/cnpj-conflicts.mjs <database path> (or set RMA_DB)');
  process.exitCode = 1;
} else {
  let db;
  try {
    db = new Database(path, { readonly: true, fileMustExist: true });
    const key = cnpjKeySql('cnpj');
    const rows = db.prepare(`SELECT id, name, ${key} AS cnpj FROM clients
      WHERE deleted_at IS NULL AND cnpj IS NOT NULL ORDER BY cnpj, id`).all();
    const groups = new Map();
    for (const { id, name, cnpj } of rows) {
      if (!groups.has(cnpj)) groups.set(cnpj, []);
      groups.get(cnpj).push({ id, name });
    }
    for (const [cnpj, clients] of groups) {
      if (clients.length > 1) {
        console.log(JSON.stringify({ cnpj, clients }));
        process.exitCode = 2;
      }
    }
  } catch (error) {
    console.error(`Cannot read CNPJ conflicts: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (db) db.close();
  }
}
