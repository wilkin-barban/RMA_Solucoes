import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, localStorage: window.localStorage, sessionStorage: window.sessionStorage, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const bundle = await build({
  stdin: { contents: "export {createRoot} from 'react-dom/client'; export {default as App} from './packages/web/src/App.jsx'; export {clearSession} from './packages/web/src/api.js';", resolveDir: process.cwd(), sourcefile: 'support-shell-test.jsx', loader: 'jsx' },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*'],
  define: { 'import.meta.env.BASE_URL': '"/"' }
});
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, App, clearSession } = host.exports;
const response = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
const tick = () => new Promise(resolve => setTimeout(resolve, 10));
const waitFor = async (find, label, attempts = 150) => {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const found = find(); if (found) return found;
    await act(async () => { await tick(); });
  }
  assert.fail(`${label} never appeared`);
};
const setValue = (input, value) => Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);

const routes = {};
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const target = String(url), key = target.split('?')[0];
  return routes[key] ? routes[key](init, target) : response([]);
};
const resetRoutes = () => { for (const key of Object.keys(routes)) delete routes[key]; };
const session = () => ({ user: { id: 42, name: 'Ronaldo Almeida', email: 'ronaldo@example.test' }, accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 8 * 3600_000).toISOString() });
const baseRoutes = () => {
  routes['/api/auth/login'] = () => response(session());
  routes['/api/notifications'] = () => response([]);
  routes['/api/support/radar'] = () => response([]);
  routes['/api/support/status'] = () => response({ configured: true, enabled: true, canManage: false });
};
const mountApp = async () => {
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(App)));
  const unmount = async () => {
    await act(async () => root.unmount());
    clearSession();
    window.localStorage.clear(); window.sessionStorage.clear();
    container.remove();
  };
  return { container, unmount };
};
const login = async container => {
  const form = await waitFor(() => container.querySelector('form'), 'login form');
  const email = form.querySelector('input[type="email"]'), password = form.querySelector('input[type="password"]');
  await act(async () => {
    setValue(email, 'ronaldo@example.test'); email.dispatchEvent(new window.Event('input', { bubbles: true }));
    setValue(password, 'secreta-123'); password.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
};
const openSupport = async container => {
  const nav = await waitFor(() => container.querySelector('[data-support-target="nav-support"]'), 'support nav entry');
  await act(async () => nav.click());
  return waitFor(() => container.querySelector('main[data-support-screen="support"]'), 'support screen');
};

test('o shell entrega Suporte sem esperar clientes e a mascote usa a identidade e o nome do perfil', async () => {
  resetRoutes(); window.localStorage.clear(); window.sessionStorage.clear();
  baseRoutes();
  // The scope answer never arrives: Support must not depend on it.
  routes['/api/clients'] = () => new Promise(() => {});
  routes['/api/contracts'] = () => new Promise(() => {});
  const mounted = await mountApp();
  try {
    await login(mounted.container);
    const nav = await waitFor(() => mounted.container.querySelector('[data-support-target="nav-support"]'), 'support nav entry');
    assert.match(nav.textContent, /Suporte/);
    const screen = await openSupport(mounted.container);
    assert.match(screen.textContent, /Baixar guia em PDF/);
    assert.doesNotMatch(screen.textContent, /Carregando clientes e contratos/, 'Support renders before the scope answer arrives');
    const mascot = await waitFor(() => mounted.container.querySelector('.rma-mascot'), 'mascot');
    await act(async () => mascot.querySelector('.support-launcher').click());
    await waitFor(() => mounted.container.querySelector('#support-question-input'), 'chat composer');
    assert.match(mounted.container.textContent, /Oi, Ronaldo!/, 'the greeting carries the authenticated profile name');
  } finally { await mounted.unmount(); }
});

test('a preferência da mascote é por identidade autenticada e exige provedor configurado', async () => {
  resetRoutes(); window.localStorage.clear(); window.sessionStorage.clear();
  baseRoutes();
  routes['/api/clients'] = () => response([]); routes['/api/contracts'] = () => response([]);
  // Stored under the authenticated account id: this operator turned the mascot off.
  window.localStorage.setItem('rma.support.mascot.42', 'off');
  const off = await mountApp();
  try {
    await login(off.container);
    await openSupport(off.container);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 150)); });
    assert.equal(off.container.querySelector('.rma-mascot'), null, 'the preference is read for the authenticated identity');
  } finally { await off.unmount(); }

  resetRoutes(); window.localStorage.clear(); window.sessionStorage.clear();
  baseRoutes();
  routes['/api/clients'] = () => response([]); routes['/api/contracts'] = () => response([]);
  routes['/api/support/status'] = () => response({ configured: false, enabled: true, canManage: false });
  const unconfigured = await mountApp();
  try {
    await login(unconfigured.container);
    await openSupport(unconfigured.container);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 150)); });
    assert.equal(unconfigured.container.querySelector('.rma-mascot'), null, 'without a configured provider there is no mascot');
  } finally { await unconfigured.unmount(); }
});

test.after(() => { globalThis.fetch = originalFetch; });
