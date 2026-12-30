import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

test('a 5xx response logs the error and stack with its correlation id before replying', async () => {
  const app = buildApp({ config: loadConfig({}), db: {} });
  const logged = [];
  app.addHook('onRequest', async request => {
    request.log = { error: (...args) => { logged.push(args); } };
  });
  app.post('/api/test/boom', async () => { throw new Error('synthetic logging failure'); });
  app.get('/api/test/invalid', async () => {
    throw Object.assign(new Error('synthetic invalid input'), { statusCode: 400, code: 'invalid_request' });
  });

  const response = await app.inject({
    method: 'POST', url: '/api/test/boom',
    headers: { 'x-correlation-id': 'falha-500-log-0001' },
  });

  assert.equal(response.statusCode, 500);
  assert.equal(response.json().error, 'internal_error');
  assert.equal(logged.length, 1, 'the 5xx response emits one error log line');
  const [details, message] = logged[0];
  assert.equal(details.correlationId, 'falha-500-log-0001');
  assert.match(String(details.stack ?? details.err?.stack), /synthetic logging failure/);
  assert.equal(typeof message, 'string');
  assert.match(message, /falha-500-log-0001|request failed/i);

  const invalid = await app.inject({
    method: 'GET', url: '/api/test/invalid',
    headers: { 'x-correlation-id': 'invalid-400-0001' },
  });
  assert.equal(invalid.statusCode, 400);
  assert.equal(logged.length, 1, 'a 4xx response is not recorded as a server error');
  await app.close();
});
