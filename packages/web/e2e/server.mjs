// Isolated support configuration and login account; business records are created by the spec via API.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../../backend/src/db.js';
import { hashPassword } from '../../backend/src/auth.js';

const dir = mkdtempSync(join(tmpdir(), 'rma-playwright-'));
Object.assign(process.env, {
  HOST: '127.0.0.1', PORT: '3201', DATABASE_PATH: join(dir, 'test.sqlite'),
  PHOTOS_DIR: join(dir, 'photos'), BACKUP_DIR: join(dir, 'backups'),
  JWT_SECRET: 'playwright-test-secret-not-for-production',
  SUPPORT_MASTER_KEY: Buffer.alloc(32, 1).toString('base64')
});
const db = openDatabase(process.env.DATABASE_PATH);
db.prepare('INSERT INTO users (id,email,name,password_hash,created_at) VALUES (?,?,?,?,?)')
  .run(randomUUID(), 'e2e@example.invalid', 'Operador', hashPassword('test-password-only'), new Date().toISOString());
db.exec("CREATE TABLE support_provider (id INTEGER PRIMARY KEY CHECK(id=1), encrypted TEXT NOT NULL, model TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0)");
db.prepare('INSERT INTO support_provider VALUES (1,?,?,1)').run('synthetic-unused', 'test-model');
db.close();
await import('../../backend/src/server.js');
