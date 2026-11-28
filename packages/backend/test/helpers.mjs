import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { buildApp } from '../src/app.js';

const config = loadConfig({ JWT_SECRET: 'integration-secret-with-32-characters!!', PHOTOS_DIR: mkdtempSync(join(tmpdir(), 'rma-photos-')) });
const password = 'integration-password';
const now = new Date().toISOString();

async function setup() {
  const db = openDatabase(':memory:');
  const userId = randomUUID();
  db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(userId, 'op@example.com', 'Operador', hashPassword(password), now);
  const clientId = randomUUID(), contractId = randomUUID(), equipmentId = randomUUID();
  db.prepare('INSERT INTO clients (id, name, created_at) VALUES (?, ?, ?)').run(clientId, 'Casa Croissant', now);
  db.prepare(`INSERT INTO contracts (id, client_id, billing_mode, included_visits, retainer_fee_cents, created_at) VALUES (?, ?, 'HOURLY_FROM_FIRST_VISIT', 0, 0, ?)`).run(contractId, clientId, now);
  db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end, normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
    VALUES (?, ?, '2026-01-01', NULL, '08:00', '18:00', '22:00', 20000, 28600, 33000, 60, 60, ?)`).run(randomUUID(), contractId, now);
  db.prepare('INSERT INTO equipments (id, client_id, name, category, created_at) VALUES (?, ?, ?, ?, ?)').run(equipmentId, clientId, 'Forno Ramalhos', 'flow', now);
  const app = buildApp({ db, config });
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'op@example.com', password } });
  const headers = { authorization: `Bearer ${login.json().accessToken}` };
  return { db, app, headers, clientId, contractId, equipmentId };
}

const entryPayload = extra => ({ clientUuid: randomUUID(), contractId: undefined, date: '2026-09-02', attendance: 'BILLED', start: '13:00', end: '18:35', equipmentIds: [], materials: [], ...extra });

export { setup, entryPayload, config };
