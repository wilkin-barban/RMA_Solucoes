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

test('every documented operation carries an operationId, responses and typed bodies', async () => {
  const document = JSON.parse(await readFile(new URL('../../contracts/openapi.json', import.meta.url), 'utf8'));
  for (const [path, item] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (!METHODS.has(method)) continue;
      const where = `${method.toUpperCase()} ${path}`;
      assert.ok(operation.operationId, `${where} must name its operation`);
      assert.ok(operation.responses && Object.keys(operation.responses).length > 0, `${where} must document responses`);
      assert.ok(Object.keys(operation.responses).some(status => /^2\d\d$/.test(status)), `${where} must document a success`);
      for (const [status, response] of Object.entries(operation.responses)) {
        assert.ok(response.description, `${where} ${status} must describe its answer`);
        for (const [mediaType, body] of Object.entries(response.content || {})) {
          assert.ok(body.schema, `${where} ${status} ${mediaType} must carry a schema`);
        }
      }
      for (const [mediaType, body] of Object.entries(operation.requestBody?.content || {})) {
        assert.ok(body.schema, `${where} request ${mediaType} must carry a schema`);
      }
    }
  }
});

test('documented error codes follow the entry, part, equipment, holiday and attachment guards', async () => {
  const document = JSON.parse(await readFile(new URL('../../contracts/openapi.json', import.meta.url), 'utf8'));
  const response = (method, path, status) => {
    const operation = document.paths[path][method];
    const answer = operation?.responses?.[status];
    assert.ok(answer, `${method.toUpperCase()} ${path} must document ${status}`);
    return answer.description;
  };
  const expectCode = (description, code, where) => {
    assert.ok(description.includes(code), `${where} must document ${code}`);
  };

  const createEntry = response('post', '/api/entries', '400');
  expectCode(createEntry, 'equipment_client_mismatch', 'POST /api/entries 400');
  const createEntryConflict = response('post', '/api/entries', '409');
  for (const code of ['equal_start_end', 'duplicate_visit', 'closed_month_immutable', 'missing_rate_schedule']) {
    expectCode(createEntryConflict, code, 'POST /api/entries 409');
  }
  const updateEntry = response('put', '/api/entries/{id}', '400');
  for (const code of ['contract_client_mismatch', 'equipment_client_mismatch']) {
    expectCode(updateEntry, code, 'PUT /api/entries/{id} 400');
  }
  expectCode(response('put', '/api/entries/{id}', '409'), 'equal_start_end', 'PUT /api/entries/{id} 409');
  expectCode(response('post', '/api/entries/preview', '409'), 'equal_start_end', 'POST /api/entries/preview 409');
  expectCode(response('post', '/api/entries/preview', '422'), 'invalid_visit_times', 'POST /api/entries/preview 422');

  for (const [method, path] of [['post', '/api/parts'], ['put', '/api/parts/{id}']]) {
    const badRequest = response(method, path, '400');
    for (const code of ['equipment_client_mismatch', 'equipment_not_linked']) {
      expectCode(badRequest, code, `${method.toUpperCase()} ${path} 400`);
    }
  }
  expectCode(response('put', '/api/parts/{id}', '409'), 'part_version_conflict', 'PUT /api/parts/{id} 409');
  expectCode(response('delete', '/api/parts/{id}', '409'), 'closing_closed', 'DELETE /api/parts/{id} 409');
  expectCode(response('delete', '/api/parts/{id}/photos/{photoId}', '409'), 'closing_closed', 'DELETE /api/parts/{id}/photos/{photoId} 409');

  for (const [method, path] of [['put', '/api/equipments/{id}'], ['delete', '/api/equipments/{id}']]) {
    expectCode(response(method, path, '409'), 'equipment_has_entries', `${method.toUpperCase()} ${path} 409`);
  }
  expectCode(response('put', '/api/equipments/{id}', '409'), 'equipment_name_duplicated', 'PUT /api/equipments/{id} 409');

  for (const [method, path] of [['post', '/api/holidays'], ['put', '/api/holidays/{date}'], ['patch', '/api/holidays/{date}'], ['delete', '/api/holidays/{date}']]) {
    expectCode(response(method, path, '409'), 'closed_month_immutable', `${method.toUpperCase()} ${path} 409`);
  }

  for (const [method, path] of [['post', '/api/entries/{id}/attachments'], ['delete', '/api/entries/{id}/attachments/{attachmentId}']]) {
    expectCode(response(method, path, '409'), 'closing_closed', `${method.toUpperCase()} ${path} 409`);
  }
  expectCode(response('post', '/api/entries/{id}/attachments', '413'), 'file_too_large', 'POST attachment 413');
  expectCode(response('post', '/api/entries/{id}/attachments', '415'), 'unsupported_media_type', 'POST attachment 415');
});

test('documented request and success schemas pin entry, part and holiday bodies', async () => {
  const document = JSON.parse(await readFile(new URL('../../contracts/openapi.json', import.meta.url), 'utf8'));
  const entryInput = document.components.schemas.EntrySaveInput;
  for (const field of ['clientUuid', 'contractId', 'date', 'attendance']) {
    assert.ok(entryInput.required.includes(field), `EntrySaveInput must require ${field}`);
  }
  assert.equal(entryInput.properties.equipmentIds.type, 'array');
  assert.equal(entryInput.properties.equipmentIds.items.format, 'uuid');
  assert.equal(entryInput.properties.materials.type, 'array');
  const entryResult = document.components.schemas.EntrySaveResult;
  const resultFields = entryResult.allOf.flatMap(part => Object.keys(part.properties || {}));
  assert.ok(resultFields.includes('amountCents'), 'EntrySaveResult must expose the save calculation');
  const partCreate = document.paths['/api/parts'].post.requestBody.content['application/json'].schema;
  assert.deepEqual(partCreate.required, ['entryId', 'equipmentId', 'name', 'costCents']);
  const holiday = document.paths['/api/holidays'].post.requestBody.content['application/json'].schema;
  assert.deepEqual(holiday.required, ['date', 'name', 'scope']);
  assert.deepEqual(holiday.properties.scope.enum, ['national', 'state', 'municipal']);
});
