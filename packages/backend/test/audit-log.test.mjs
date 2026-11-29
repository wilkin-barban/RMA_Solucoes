import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createAuditLog } from '../src/services/audit-log.js';

test('API 500 audit records only bounded safe metadata', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-audit-'));
  const audit = createAuditLog({ dir, maxBytes: 512 });
  const app = buildApp({ config: loadConfig({}), db: {}, audit });
  app.post('/api/test/:id', async () => { throw new Error('synthetic-exception-secret'); });
  const response = await app.inject({ method: 'POST', url: '/api/test/synthetic-person?token=synthetic-query-secret', headers: { authorization: 'Bearer synthetic-header-secret' }, payload: { password: 'synthetic-body-secret' } });
  assert.equal(response.statusCode, 500);
  const log = readFileSync(join(dir, 'api.log'), 'utf8');
  const event = JSON.parse(log.trim());
  assert.equal(event.source, 'api');
  assert.equal(event.status, 500);
  assert.equal(event.method, 'POST');
  assert.doesNotMatch(log, /synthetic|test\/|token|password|stack/i);
  await app.close();
});

test('concurrent responses serialize and successful responses are not audited', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-audit-'));
  const app = buildApp({ config: loadConfig({}), db: {}, audit: createAuditLog({ dir, maxBytes: 16384 }) });
  app.get('/api/ok', async () => ({ ok: true }));
  app.get('/api/fail', async (_, reply) => reply.code(503).send({ error: 'unavailable' }));
  await app.inject({ url: '/api/ok' });
  const responses = await Promise.all(Array.from({ length: 40 }, () => app.inject({ url: '/api/fail' })));
  assert.ok(responses.every(response => response.statusCode === 503));
  const events = readFileSync(join(dir, 'api.log'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(events.length, 40);
  assert.ok(events.every(event => event.status === 503));
  createAuditLog({ dir, maxBytes: 16384 }).record({ status: 500, method: 'GET' });
  assert.equal(readFileSync(join(dir, 'api.log'), 'utf8').trim().split('\n').length, 41);
  await app.close();
});

test('audit rotates within its fixed bound and refuses symlink targets', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-audit-'));
  const audit = createAuditLog({ dir, maxBytes: 256 });
  for (let i = 0; i < 30; i++) audit.record({ status: 500, method: 'GET' });
  const files = readdirSync(dir);
  assert.deepEqual(files.sort(), ['api.1.log', 'api.log']);
  for (const file of files) assert.ok(readFileSync(join(dir, file)).length <= 256);
  const target = join(dir, 'outside');
  writeFileSync(target, 'untouched');
  const other = mkdtempSync(join(tmpdir(), 'rma-audit-link-'));
  symlinkSync(target, join(other, 'api.log'));
  assert.throws(() => createAuditLog({ dir: other }).record({ status: 500, method: 'GET' }));
  assert.equal(readFileSync(target, 'utf8'), 'untouched');
});
