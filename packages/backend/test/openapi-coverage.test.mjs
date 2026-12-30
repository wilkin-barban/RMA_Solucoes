import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openDatabase } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { config } from './helpers.mjs';

// The OpenAPI document is the contract the Android client is generated from, so a route
// that ships without being documented (or a documented route that no longer exists)
// fails here instead of drifting silently again. The support chat surface stays out of
// the contract on purpose: only its radar and notices projections are business API.
const EXCLUDED_PREFIX = '/api/support/';
const INCLUDED_SUPPORT = new Set(['/api/support/radar', '/api/support/notices']);
const METHODS = new Set(['get', 'post', 'put', 'patch', 'delete']);

test('openapi documents every mounted business route and nothing else', async () => {
  const db = openDatabase(':memory:');
  const app = buildApp({ db, config });
  const mounted = new Set();
  app.addHook('onRoute', (route) => {
    if (route.method === 'HEAD' || route.method === 'OPTIONS') return;
    const url = route.url.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
    if (url.startsWith(EXCLUDED_PREFIX) && !INCLUDED_SUPPORT.has(url)) return;
    mounted.add(`${route.method} ${url}`);
  });
  await app.ready();

  // /api/health is registered synchronously by buildApp itself, before any onRoute
  // hook added by callers can observe it, so it never reaches the hook above.
  // It is part of the mounted set by construction; prove it answers and add it.
  const health = await app.inject({ method: 'GET', url: '/api/health' });
  assert.equal(health.statusCode, 200);
  mounted.add('GET /api/health');

  const document = JSON.parse(
    await readFile(new URL('../../contracts/openapi.json', import.meta.url), 'utf8')
  );
  const documented = new Set();
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of Object.keys(item)) {
      if (METHODS.has(method)) documented.add(`${method.toUpperCase()} ${path}`);
    }
  }

  assert.deepEqual(
    [...mounted].filter((route) => !documented.has(route)).sort(),
    [],
    'mounted but not documented'
  );
  assert.deepEqual(
    [...documented].filter((route) => !mounted.has(route)).sort(),
    [],
    'documented but not mounted'
  );

  await app.close();
  db.close();
});

test('entry preview documents the edited id exclusion and equal_start_end conflict', async () => {
  const document = JSON.parse(await readFile(new URL('../../contracts/openapi.json', import.meta.url), 'utf8'));
  const operation = document.paths['/api/entries/preview'].post;
  assert.match(operation.description, /excludes that entry itself/);
  assert.match(operation.responses['409'].description, /equal_start_end/);
});


test('resource request schemas document client contact fields, category limit and contract partial updates', async () => {
  const document = JSON.parse(await readFile(new URL('../../contracts/openapi.json', import.meta.url), 'utf8'));
  const requestSchema = operation => operation.requestBody.content['application/json'].schema;
  for (const [method, operation] of [['post', document.paths['/api/clients'].post], ['put', document.paths['/api/clients/{id}'].put]]) {
    const schema = requestSchema(operation);
    assert.equal(schema.properties.endereco.type, 'string', `${method} client endereco`);
    assert.equal(schema.properties.endereco.maxLength, 300, `${method} client endereco limit`);
    assert.equal(schema.properties.whatsapp.type, 'string', `${method} client whatsapp`);
    assert.equal(schema.properties.whatsapp.maxLength, 32, `${method} client whatsapp limit`);
  }
  for (const operation of [document.paths['/api/equipments'].post, document.paths['/api/equipments/{id}'].put]) {
    assert.equal(requestSchema(operation).properties.category.maxLength, 80);
  }
  const contractPost = requestSchema(document.paths['/api/contracts'].post);
  assert.deepEqual(contractPost.required, ['clientId']);
  assert.equal(contractPost.properties.contractType.default, 'VARIABLE');
  const contractPut = requestSchema(document.paths['/api/contracts/{id}'].put);
  assert.equal(contractPut.required, undefined);
  assert.equal(contractPut.properties.paymentTermDays.type, 'integer');
});


test('invoice and attachment contracts match the documented validation timing and errors', async () => {
  const document = JSON.parse(await readFile(new URL('../../contracts/openapi.json', import.meta.url), 'utf8'));
  const invoice = document.paths['/api/closings/{id}/invoice'].put;
  assert.equal(invoice.requestBody.content['application/json'].schema.properties.number.maxLength, 200);
  assert.match(invoice.description, /below the frozen assessed total is recorded as evidence/);
  assert.match(invoice.description, /invoice_below_calculated_total/);
  const upload = document.paths['/api/entries/{id}/attachments'].post;
  assert.match(upload.responses['409'].description, /closing_closed/);
  assert.match(upload.responses['413'].description, /file_too_large/);
  assert.match(upload.responses['415'].description, /unsupported_media_type/);
  const remove = document.paths['/api/entries/{id}/attachments/{attachmentId}'].delete;
  assert.match(remove.responses['409'].description, /closing_closed/);
});
