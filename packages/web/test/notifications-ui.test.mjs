import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const bundle = await build({
  stdin: { contents: "export { createRoot } from 'react-dom/client'; export { default as NotificationCenter } from './packages/web/src/components/NotificationCenter.jsx'; export { setSession } from './packages/web/src/api.js';", resolveDir: process.cwd(), loader: 'jsx' },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const mod = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, mod, mod.exports);
const { createRoot, NotificationCenter, setSession } = mod.exports;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 5; i += 1) await act(async () => { await tick(); }); };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const items = [
  { id: 'n1', rule: 'overdue_payment', severity: 'danger', closingId: 'cl1', contractId: 'ct1', clientId: 'c1', month: '2026-09', title: 'Pagamento pendente há mais de 30 dias', message: 'Padaria · 09/2026 venceu em 01/10/2026.' },
  { id: 'n2', rule: 'missing_closing', severity: 'warning', closingId: null, contractId: 'ct2', clientId: 'c2', month: '2026-11', title: 'Contrato sem fechamento', message: 'Outra · 11/2026 sem fechamento.' }
];

test('the bell shows the open count, lists rules and dismisses a notification', async () => {
  const original = globalThis.fetch;
  const calls = [];
  setSession({ accessToken: 'test-token' });
  let list = [...items];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET' });
    if (url.endsWith('/notifications/refresh')) return json({ refreshed: list.length });
    if (url.includes('/notifications/') && (options.method === 'PATCH')) { const id = url.split('/').at(-2); list = list.filter(row => row.id !== id); return json({ ...items.find(row => row.id === id), dismissedAt: '2026-12-03T00:00:00Z' }); }
    if (url.includes('/notifications')) return json(list);
    return json([], 404);
  };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container); const opened = [];
  try {
    await act(async () => { root.render(React.createElement(NotificationCenter, { onOpenClosing: item => opened.push(item) })); }); await settle();
    assert.match(container.textContent, /2/, 'the badge shows the open count');
    await act(async () => { container.querySelector('button[aria-label^="Notificações"]').click(); }); await settle();
    assert.match(container.textContent, /Pagamento atrasado/);
    assert.match(container.textContent, /Sem fechamento/);
    await act(async () => { [...container.querySelectorAll('button')].find(b => b.textContent === 'Abrir fechamento').click(); }); await settle();
    assert.equal(opened[0].closingId, 'cl1');
    await act(async () => { container.querySelector('button[aria-label^="Notificações"]').click(); }); await settle();
    await act(async () => { [...container.querySelectorAll('button')].filter(b => b.textContent === 'Dispensar')[0].click(); }); await settle();
    assert.equal(calls.some(call => call.method === 'PATCH'), true, 'dismiss calls the API');
    assert.equal(container.textContent.includes('Pagamento atrasado'), false, 'the dismissed item leaves the list');
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
});

test('a failed refresh offers retry and an empty list says there is nothing pending', async () => {
  const original = globalThis.fetch; let fail = true;
  setSession({ accessToken: 'test-token' });
  globalThis.fetch = async url => {
    if (url.endsWith('/notifications/refresh')) return fail ? json({ error: 'boom' }, 500) : json({ refreshed: 0 });
    return json([]);
  };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(React.createElement(NotificationCenter, { onOpenClosing: () => {} })); }); await settle();
    await act(async () => { container.querySelector('button[aria-label^="Notificações"]').click(); }); await settle();
    assert.match(container.textContent, /Não foi possível atualizar/);
    fail = false;
    await act(async () => { [...container.querySelectorAll('button')].find(b => b.textContent === 'Tentar novamente').click(); }); await settle();
    assert.match(container.textContent, /Nenhuma pendência/);
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
});

test('a late list response cannot restore a dismissed notification', async () => {
  const original = globalThis.fetch;
  setSession({ accessToken: 'test-token' });
  let list = [...items];
  let release = null;
  let held = false;
  globalThis.fetch = async (url, options = {}) => {
    if (url.endsWith('/notifications/refresh')) return json({ refreshed: list.length });
    if (url.includes('/notifications/') && options.method === 'PATCH') { const id = url.split('/').at(-2); list = list.filter(row => row.id !== id); return json({ ...items.find(row => row.id === id) }); }
    if (url.includes('/notifications')) {
      if (!held) return json(list);
      held = false;
      const snapshot = json(list);
      return new Promise(resolve => { release = () => resolve(snapshot); });
    }
    return json([], 404);
  };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(React.createElement(NotificationCenter, { onOpenClosing: () => {} })); }); await settle();
    // Opening the center starts a load whose list response stays in flight.
    held = true;
    await act(async () => { container.querySelector('button[aria-label^="Notificações"]').click(); }); await settle();
    assert.equal(typeof release, 'function', 'the list response is in flight');
    // Dismissing while that response is in flight must win over it.
    await act(async () => { [...container.querySelectorAll('button')].filter(b => b.textContent === 'Dispensar')[0].click(); }); await settle();
    assert.equal(container.textContent.includes('Pagamento atrasado'), false, 'the dismissed item leaves at once');
    await act(async () => { release(); await tick(); }); await settle();
    assert.equal(container.textContent.includes('Pagamento atrasado'), false, 'the late response does not restore it');
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
});

test('regaining focus reloads the badge without opening the center', async () => {
  const original = globalThis.fetch;
  setSession({ accessToken: 'test-token' });
  let list = [{ ...items[0], id: 'fresh-1' }];
  let loads = 0;
  globalThis.fetch = async (url, options = {}) => {
    if (url.endsWith('/notifications/refresh')) return json({ refreshed: list.length });
    if (url.includes('/notifications/') && options.method === 'PATCH') return json({});
    if (url.includes('/notifications')) { loads += 1; return json(list); }
    return json([], 404);
  };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(React.createElement(NotificationCenter, { onOpenClosing: () => {} })); }); await settle();
    assert.match(container.textContent, /1/);
    // A scheduler run materialized a second notification while the panel stayed closed.
    list = [{ ...items[0], id: 'fresh-1' }, { ...items[1], id: 'fresh-2' }];
    await act(async () => { window.dispatchEvent(new window.Event('focus')); }); await settle();
    assert.equal(loads >= 2, true, 'focus triggers a fresh load');
    assert.match(container.textContent, /2/, 'the badge shows the new count');
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
});

test('a load started during a pending dismissal cannot restore it afterwards', async () => {
  const original = globalThis.fetch;
  setSession({ accessToken: 'test-token' });
  let list = [items[0]];
  let releaseDismiss = null, releaseList = null;
  let holdingList = false, holdingDismiss = false;
  globalThis.fetch = async (url, options = {}) => {
    if (url.endsWith('/notifications/refresh')) return json({ refreshed: list.length });
    if (url.includes('/notifications/') && options.method === 'PATCH') {
      holdingDismiss = true;
      return new Promise(resolve => { releaseDismiss = () => { list = []; resolve(json({ ...items[0] })); }; });
    }
    if (url.includes('/notifications')) {
      if (!holdingList) return json(list);
      holdingList = false;
      const snapshot = json(list);
      return new Promise(resolve => { releaseList = () => resolve(snapshot); });
    }
    return json([], 404);
  };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(React.createElement(NotificationCenter, { onOpenClosing: () => {} })); }); await settle();
    await act(async () => { container.querySelector('button[aria-label^="Notificações"]').click(); }); await settle();
    // Dismissal starts and stays in flight.
    await act(async () => { [...container.querySelectorAll('button')].filter(b => b.textContent === 'Dispensar')[0].click(); }); await settle();
    assert.equal(holdingDismiss, true, 'the dismissal request is in flight');
    // A focus load starts while the dismissal has not committed and captures the old list.
    holdingList = true;
    await act(async () => { window.dispatchEvent(new window.Event('focus')); }); await settle();
    assert.equal(typeof releaseList, 'function', 'the load started during the dismissal is in flight');
    // The dismissal commits first and removes the row locally.
    await act(async () => { releaseDismiss(); await tick(); }); await settle();
    assert.equal(container.textContent.includes('Pagamento atrasado'), false, 'the row leaves after the dismissal commits');
    // The older load now returns its captured list; it must not resurrect the row.
    await act(async () => { releaseList(); await tick(); }); await settle();
    assert.equal(container.textContent.includes('Pagamento atrasado'), false, 'a load started during the dismissal cannot restore it');
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
});

test('every notification action names its record for assistive technology', async () => {
  const original = globalThis.fetch;
  setSession({ accessToken: 'test-token' });
  const list = [...items];
  globalThis.fetch = async (url, options = {}) => {
    if (url.endsWith('/notifications/refresh')) return json({ refreshed: list.length });
    if (url.includes('/notifications/') && options.method === 'PATCH') return json({ ...items[0] });
    if (url.includes('/notifications')) return json(list);
    return json([], 404);
  };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(React.createElement(NotificationCenter, { onOpenClosing: () => {} })); }); await settle();
    await act(async () => { container.querySelector('button[aria-label^="Notificações"]').click(); }); await settle();
    const names = target => [...container.querySelectorAll(`[data-support-target="${target}"]`)].map(button => button.getAttribute('aria-label'));
    assert.deepEqual(names('global-notification-closing'), [`Abrir fechamento: ${items[0].title}`]);
    assert.deepEqual(names('global-notification-contract'), [`Abrir contrato: ${items[1].title}`]);
    assert.deepEqual(names('global-dismiss-notification'), [`Dispensar: ${items[0].title}`, `Dispensar: ${items[1].title}`]);
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
});
