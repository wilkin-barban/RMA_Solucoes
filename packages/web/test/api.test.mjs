import test from 'node:test';
import assert from 'node:assert/strict';
import { api, clearSession, hasSession, setSession } from '../src/api.js';

test('concurrent 401 responses share a single refresh rotation', async () => {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push(url);
    if (url.endsWith('/auth/refresh')) {
      await new Promise(resolve => setTimeout(resolve, 20));
      return new Response(JSON.stringify({ accessToken: 'fresh', refreshToken: 'r2' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (options.headers.authorization === 'Bearer stale') return new Response('{}', { status: 401 });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  setSession({ accessToken: 'stale', refreshToken: 'r1' });
  try {
    const [clients, holidays] = await Promise.all([api.clients(), api.holidays()]);
    assert.deepEqual(clients, { ok: true });
    assert.deepEqual(holidays, { ok: true });
    assert.equal(calls.filter(url => url.includes('/auth/refresh')).length, 1);
  } finally {
    clearSession();
    delete globalThis.fetch;
  }
});

test('PDF download uses the authenticated request path', async () => {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, authorization: options.headers?.authorization });
    return new Response(new Uint8Array([37, 80, 68, 70]), { status: 200, headers: { 'content-type': 'application/pdf' } });
  };
  setSession({ accessToken: 'token', refreshToken: 'r1' });
  try {
    const response = await api.closingPdf('11111111-1111-4111-8111-111111111111');
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.equal(calls[0].authorization, 'Bearer token');
  } finally {
    clearSession();
    delete globalThis.fetch;
  }
});


test('refresh token survives reload through sessionStorage without storing the access token', () => {
  const values = new Map();
  globalThis.window = { sessionStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) } };
  try {
    setSession({ accessToken: 'access', refreshToken: 'refresh-1' });
    assert.equal(values.get('rma.session.refresh'), 'refresh-1');
    assert.deepEqual([...values.keys()], ['rma.session.refresh']);
    assert.equal(hasSession(), true);
    clearSession();
    assert.equal(values.has('rma.session.refresh'), false);
    assert.equal(hasSession(), false);
    values.set('rma.session.refresh', 'refresh-2');
    assert.equal(hasSession(), true);
  } finally {
    clearSession();
    delete globalThis.window;
  }
});
