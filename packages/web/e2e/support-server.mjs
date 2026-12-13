// Support-only rehearsal backend: synthetic database, one operator and a simulated
// provider. The provider fails when the active prompt contains FALLA and rejects the
// answer when the prompt contains RECHAZADO, so a browser test can see every verdict.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../../backend/src/app.js';
import { loadConfig } from '../../backend/src/config.js';
import { openDatabase } from '../../backend/src/db.js';
import { hashPassword } from '../../backend/src/auth.js';
import { encryptKey, masterKey } from '../../backend/src/services/support.js';

const dir = mkdtempSync(join(tmpdir(), 'rma-support-e2e-'));
const adminId = randomUUID();
Object.assign(process.env, {
  HOST: '127.0.0.1', PORT: '3211', DATABASE_PATH: join(dir, 'test.sqlite'),
  PHOTOS_DIR: join(dir, 'photos'), BACKUP_DIR: join(dir, 'backups'),
  JWT_SECRET: 'playwright-support-secret-not-for-production',
  SUPPORT_MASTER_KEY: Buffer.alloc(32, 1).toString('base64'),
  SUPPORT_ADMIN_IDS: adminId
});
const config = loadConfig();
const db = openDatabase(process.env.DATABASE_PATH);
db.prepare('INSERT INTO users (id,email,name,password_hash,created_at) VALUES (?,?,?,?,?)')
  .run(adminId, 'e2e@example.invalid', 'Operador', hashPassword('test-password-only'), new Date().toISOString());
db.exec('CREATE TABLE support_provider (id INTEGER PRIMARY KEY CHECK(id=1), encrypted TEXT NOT NULL, model TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0)');
const secret = masterKey(config.supportMasterKey);
db.prepare('INSERT INTO support_provider VALUES (1,?,?,1)').run(encryptKey('sk-synthetic-e2e-not-real', secret, 'sim-model'), 'sim-model');

const supportFetch = async (url, req) => {
  let body = {};
  try { body = JSON.parse(req.body); } catch { body = {}; }
  const system = (body.messages ?? []).map(message => typeof message.content === 'string' ? message.content : '').join('\n');
  if (system.includes('FALLA')) return new Response(null, { status: 500 });
  // The approved answer copies the module guidance the server actually sent, so the
  // guard sees the same vocabulary; the rejected answer is deliberately off topic.
  const guide = system.match(/Módulo [^:]+: ([^\n]+)/);
  // The closed contract: the provider only classifies. Anything else must be rejected.
  const content = system.includes('RECHAZADO') ? 'Paris is the capital of France.'
    : '{"kind":"guidance","topic":"closing","action":"review"}';
  return Response.json({ choices: [{ message: { content } }] });
};

const app = buildApp({ db, config, supportFetch });
await app.listen({ host: config.host, port: config.port });
