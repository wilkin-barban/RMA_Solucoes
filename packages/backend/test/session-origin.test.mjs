import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { buildApp } from '../src/app.js';
import { createAuditLog } from '../src/services/audit-log.js';
import { config as helpersConfig } from './helpers.mjs';

// Fase 0.2: session origin (web | android) and the per-request correlation id. The origin is
// declared at login, validated by the server and stamped into the session; every audit row
// and every 5xx log line can then be attributed to one application and one exact operation.
const config = helpersConfig;
const password = 'integration-password';
const now = new Date().toISOString();
const claims = token => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));

async function setup() {
  const db = openDatabase(':memory:');
  const userId = randomUUID();
  db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(userId, 'op@example.com', 'Operador', hashPassword(password), now);
  const app = buildApp({ db, config });
  const login = (payload = {}) => app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'op@example.com', password, ...payload } });
  return { db, app, userId, login };
}

const liveTokenRow = db => db.prepare('SELECT client_origin, device_name FROM refresh_tokens WHERE revoked_at IS NULL ORDER BY created_at DESC, rowid DESC LIMIT 1').get();

test('a login that declares no client is recorded as a web session', async () => {
  const { db, app, login } = await setup();
  const response = await login();
  assert.equal(response.statusCode, 200);
  const row = liveTokenRow(db);
  assert.equal(row.client_origin, 'web');
  assert.equal(row.device_name, null);
  assert.equal(claims(response.json().accessToken).origin, 'web');
  await app.close();
});

test('an android login stamps origin and device into the session and the access token', async () => {
  const { db, app, login } = await setup();
  const response = await login({ client: 'android', deviceName: 'Pixel 8' });
  assert.equal(response.statusCode, 200);
  const row = liveTokenRow(db);
  assert.equal(row.client_origin, 'android');
  assert.equal(row.device_name, 'Pixel 8');
  assert.equal(claims(response.json().accessToken).origin, 'android');
  await app.close();
});

test('a login declaring an unknown client is refused like any malformed login', async () => {
  const { app, login } = await setup();
  const response = await login({ client: 'ios' });
  assert.equal(response.statusCode, 400);
  assert.equal(response.json().error, 'invalid_request');
  await app.close();
});

test('refresh rotation inherits the origin and device of the session', async () => {
  const { db, app, login } = await setup();
  const opened = await login({ client: 'android', deviceName: 'Pixel 8' });
  const rotated = await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: opened.json().refreshToken } });
  assert.equal(rotated.statusCode, 200);
  const row = liveTokenRow(db);
  assert.equal(row.client_origin, 'android');
  assert.equal(row.device_name, 'Pixel 8');
  assert.equal(claims(rotated.json().accessToken).origin, 'android');
  await app.close();
});

test('the session list tells web and android sessions apart', async () => {
  const { app, login } = await setup();
  await login();
  const android = await login({ client: 'android', deviceName: 'Pixel 8' });
  const headers = { authorization: `Bearer ${android.json().accessToken}` };
  const response = await app.inject({ method: 'GET', url: '/api/auth/sessions', headers });
  assert.equal(response.statusCode, 200);
  const sessions = response.json().sessions;
  assert.equal(sessions.length, 2);
  const current = sessions.find(session => session.current);
  assert.equal(current.clientOrigin, 'android');
  assert.equal(current.deviceName, 'Pixel 8');
  const other = sessions.find(session => !session.current);
  assert.equal(other.clientOrigin, 'web');
  assert.equal(other.deviceName, null);
  await app.close();
});

test('a session row written before origins existed reads as web', async () => {
  const { db, app, login } = await setup();
  const opened = await login({ client: 'android', deviceName: 'Pixel 8' });
  db.prepare('UPDATE refresh_tokens SET client_origin = NULL, device_name = NULL').run();
  const headers = { authorization: `Bearer ${opened.json().accessToken}` };
  const response = await app.inject({ method: 'GET', url: '/api/auth/sessions', headers });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().sessions[0].clientOrigin, 'web');
  await app.close();
});

async function trashClient(app, db, headers, correlationId) {
  const clientId = randomUUID();
  db.prepare('INSERT INTO clients (id, name, created_at) VALUES (?, ?, ?)').run(clientId, 'Cliente Auditoria', now);
  const requestHeaders = { ...headers };
  if (correlationId) requestHeaders['x-correlation-id'] = correlationId;
  const response = await app.inject({ method: 'DELETE', url: `/api/clients/${clientId}`, headers: requestHeaders });
  assert.equal(response.statusCode, 204);
  return db.prepare("SELECT client_origin, correlation_id FROM audit_events WHERE action = 'client.trashed' AND entity_id = ?").get(clientId);
}

test('an audit event records the android origin and the declared correlation id', async () => {
  const { db, app, login } = await setup();
  const opened = await login({ client: 'android', deviceName: 'Pixel 8' });
  const headers = { authorization: `Bearer ${opened.json().accessToken}` };
  const event = await trashClient(app, db, headers, 'auditoria-0001');
  assert.equal(event.client_origin, 'android');
  assert.equal(event.correlation_id, 'auditoria-0001');
  await app.close();
});

test('a web request without a correlation header gets a generated one, echoed and audited', async () => {
  const { db, app, login } = await setup();
  const opened = await login();
  const headers = { authorization: `Bearer ${opened.json().accessToken}` };
  const clientId = randomUUID();
  db.prepare('INSERT INTO clients (id, name, created_at) VALUES (?, ?, ?)').run(clientId, 'Cliente Web', now);
  const response = await app.inject({ method: 'DELETE', url: `/api/clients/${clientId}`, headers });
  assert.equal(response.statusCode, 204);
  const echoed = response.headers['x-correlation-id'];
  assert.match(echoed, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  const event = db.prepare("SELECT client_origin, correlation_id FROM audit_events WHERE action = 'client.trashed' AND entity_id = ?").get(clientId);
  assert.equal(event.client_origin, 'web');
  assert.equal(event.correlation_id, echoed);
  await app.close();
});

test('an unsafe correlation header is replaced, never echoed or stored', async () => {
  const { db, app, login } = await setup();
  const opened = await login();
  const headers = { authorization: `Bearer ${opened.json().accessToken}` };
  const event = await trashClient(app, db, headers, 'bad id\nwith newline');
  assert.notEqual(event.correlation_id, 'bad id\nwith newline');
  assert.match(event.correlation_id, /^[0-9a-f-]{36}$/);
  await app.close();
});

test('closing events record the origin and correlation of the request that wrote them', async () => {
  const { db, app, login } = await setup();
  const clientId = randomUUID(), contractId = randomUUID();
  db.prepare('INSERT INTO clients (id, name, created_at) VALUES (?, ?, ?)').run(clientId, 'Casa Croissant', now);
  db.prepare(`INSERT INTO contracts (id, client_id, billing_mode, included_visits, retainer_fee_cents, created_at) VALUES (?, ?, 'HOURLY_FROM_FIRST_VISIT', 0, 0, ?)`).run(contractId, clientId, now);
  db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end, normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
    VALUES (?, ?, '2026-01-01', NULL, '08:00', '18:00', '22:00', 20000, 28600, 33000, 60, 60, ?)`).run(randomUUID(), contractId, now);
  const opened = await login({ client: 'android', deviceName: 'Pixel 8' });
  const headers = { authorization: `Bearer ${opened.json().accessToken}`, 'x-correlation-id': 'fechamento-0001' };
  const created = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
  assert.equal(created.statusCode, 201);
  const event = db.prepare("SELECT client_origin, correlation_id FROM closing_events WHERE closing_id = ? AND action = 'CREATE'").get(created.json().id);
  assert.equal(event.client_origin, 'android');
  assert.equal(event.correlation_id, 'fechamento-0001');
  const detail = await app.inject({ method: 'GET', url: `/api/closings/${created.json().id}`, headers });
  assert.equal(detail.json().events[0].clientOrigin, 'android');
  await app.close();
});

test('the 5xx audit log line carries the client and the correlation id of the request', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-audit-origin-'));
  const audit = createAuditLog({ dir, maxBytes: 16384 });
  const app = buildApp({ config: loadConfig({}), db: {}, audit });
  app.post('/api/test/boom', async () => { throw new Error('synthetic failure'); });
  const response = await app.inject({
    method: 'POST', url: '/api/test/boom',
    headers: { 'x-client': 'android', 'x-app-version': '1.0.0', 'x-correlation-id': 'falha-500-0001' }
  });
  assert.equal(response.statusCode, 500);
  assert.equal(response.headers['x-correlation-id'], 'falha-500-0001');
  const event = JSON.parse(readFileSync(join(dir, 'api.log'), 'utf8').trim());
  assert.equal(event.client, 'android');
  assert.equal(event.correlationId, 'falha-500-0001');
  await app.close();
});

test('the audit log refuses an unbounded correlation id instead of printing it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-audit-origin-unit-'));
  const audit = createAuditLog({ dir, maxBytes: 16384 });
  audit.record({ status: 500, method: 'GET', correlationId: 'bad\nid', client: 'ios' });
  const event = JSON.parse(readFileSync(join(dir, 'api.log'), 'utf8').trim());
  assert.equal('correlationId' in event, false);
  assert.equal('client' in event, false);
});
