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

test('remember option persists the refresh token in localStorage and clears the tab store', () => {
  const local = new Map();
  const session = new Map();
  const make = store => ({ getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) });
  globalThis.window = { localStorage: make(local), sessionStorage: make(session) };
  try {
    setSession({ accessToken: 'access', refreshToken: 'remembered', sessionExpiresAt: '2030-01-01T00:00:00.000Z' }, { remember: true });
    assert.equal(local.get('rma.session.refresh'), 'remembered');
    assert.equal(local.get('rma.session.expires'), '2030-01-01T00:00:00.000Z');
    assert.equal(session.has('rma.session.refresh'), false);
    clearSession();
    assert.equal(local.size, 0);
    setSession({ accessToken: 'access', refreshToken: 'tab-only' }, { remember: false });
    assert.equal(session.get('rma.session.refresh'), 'tab-only');
    assert.equal(local.has('rma.session.refresh'), false);
  } finally {
    clearSession();
    delete globalThis.window;
  }
});

test('remembered session falls back to the tab store when localStorage rejects writes', () => {
  const session = new Map();
  const local = {
    getItem: () => null,
    setItem: () => { throw new Error('quota'); },
    removeItem: () => { throw new Error('quota'); }
  };
  const tab = { getItem: key => session.get(key) ?? null, setItem: (key, value) => session.set(key, value), removeItem: key => session.delete(key) };
  globalThis.window = { localStorage: local, sessionStorage: tab };
  try {
    const result = setSession({ accessToken: 'access', refreshToken: 'fallback', sessionExpiresAt: '2030-01-01T00:00:00.000Z' }, { remember: true });
    assert.equal(result.stored, true);
    assert.equal(result.fallback, true);
    assert.equal(result.persistent, false);
    assert.equal(session.get('rma.session.refresh'), 'fallback');
    assert.equal(hasSession(), true);
  } finally {
    clearSession();
    delete globalThis.window;
  }
});


test('remembered login reports fallback when localStorage is unavailable', () => {
  const session = new Map();
  const tab = { getItem: key => session.get(key) ?? null, setItem: (key, value) => session.set(key, value), removeItem: key => session.delete(key) };
  globalThis.window = { localStorage: null, sessionStorage: tab };
  try {
    const result = setSession({ accessToken: 'access', refreshToken: 'tab-fallback', sessionExpiresAt: '2030-01-01T00:00:00.000Z' }, { remember: true });
    assert.equal(result.stored, true);
    assert.equal(result.fallback, true);
    assert.equal(session.get('rma.session.refresh'), 'tab-fallback');
  } finally {
    clearSession();
    delete globalThis.window;
  }
});


test('tab-only login never falls back to persistent storage when sessionStorage fails', () => {
  const local = new Map();
  const localStore = { getItem: key => local.get(key) ?? null, setItem: (key, value) => local.set(key, value), removeItem: key => local.delete(key) };
  const brokenTab = { getItem: () => null, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
  globalThis.window = { localStorage: localStore, sessionStorage: brokenTab };
  try {
    const result = setSession({ accessToken: 'access', refreshToken: 'must-not-persist' }, { remember: false });
    assert.equal(result.stored, false);
    assert.equal(result.fallback, false);
    assert.equal(local.has('rma.session.refresh'), false);
  } finally {
    clearSession();
    delete globalThis.window;
  }
});

test('a login whose stores reject every write still signs in from memory', () => {
  const refuse = () => ({ getItem: () => null, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } });
  globalThis.window = { localStorage: refuse(), sessionStorage: refuse() };
  try {
    const result = setSession({ accessToken: 'access', refreshToken: 'refresh-memory', sessionExpiresAt: '2030-01-01T00:00:00.000Z' }, { remember: false });
    assert.deepEqual([result.stored, result.fallback, hasSession()], [false, false, true], 'the session is usable even though nothing could be stored');
  } finally {
    clearSession();
    delete globalThis.window;
  }
});
