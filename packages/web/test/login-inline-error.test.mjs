import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';

// B2 (auditoria 2026-12): the login's credential error was a blocking dialog and
// the fields had no id/name nor initial focus on the full-page screen. A refused
// credential now reads inline beside the fields; the dialog stays for the
// failures that are not the operator's typing.
const require = createRequire(import.meta.url);
const bundle = await build({ entryPoints: ['packages/web/src/modules/Login.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', define: { 'import.meta.env.BASE_URL': '"/app/"' }, external: ['react', 'react/*'] });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const Login = module.exports.default;

test('login fields carry id/name and the e-mail takes the initial focus', () => {
  const html = renderToStaticMarkup(React.createElement(Login, { onSuccess() {} }));
  const emailTag = html.match(/<input[^>]*type="email"[^>]*>/)?.[0] ?? '';
  assert.ok(emailTag.includes('id="login-email"'), 'e-mail input has an id');
  assert.ok(emailTag.includes('name="email"'), 'e-mail input has a name');
  assert.ok(emailTag.includes('autofocus'), 'e-mail input is focused on the full-page screen too');
  const passwordTag = html.match(/<input[^>]*type="password"[^>]*>/)?.[0] ?? '';
  assert.ok(passwordTag.includes('id="login-password"'), 'password input has an id');
  assert.ok(passwordTag.includes('name="password"'), 'password input has a name');
});

const { Window } = await import('happy-dom');
const window = new Window({ url: 'http://localhost/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const { act } = React;
const interactive = await build({ stdin: { contents: "export { default as Screen } from './packages/web/src/modules/Login.jsx'; export { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; export { createRoot } from 'react-dom/client';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', define: { 'import.meta.env.BASE_URL': '"/app/"' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} };
new Function('require', 'module', 'exports', interactive.outputFiles[0].text)(require, host, host.exports);
const { Screen, DialogProvider, createRoot } = host.exports;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await tick(); }); };
const setValue = async (element, value) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => { setter.call(element, value); element.dispatchEvent(new window.Event('input', { bubbles: true })); });
};

async function withLogin(loginResponse, run) {
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    if (String(url).includes('/api/auth/login')) return loginResponse();
    return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Screen, { onSuccess() {} }))); });
    await settle();
    const form = container.querySelector('form');
    await setValue(form.querySelector('#login-email'), 'operador@example.com');
    await setValue(form.querySelector('#login-password'), 'senha-errada');
    await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
    await settle();
    await run(container);
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
}

test('a refused credential reads inline beside the fields, with no blocking dialog', async () => {
  await withLogin(
    () => new Response(JSON.stringify({ error: 'invalid_credentials' }), { status: 401, headers: { 'content-type': 'application/json' } }),
    async container => {
      const inline = container.querySelector('form [role="alert"]');
      assert.ok(inline, 'an inline alert is rendered inside the form');
      assert.match(inline.textContent, /Credenciais inválidas/);
      assert.equal(container.querySelector('.dialog-panel'), null, 'no modal dialog is opened for a credential error');
    });
});

test('a server failure still goes to the dialog, not to the inline alert', async () => {
  await withLogin(
    () => new Response(JSON.stringify({ error: 'internal' }), { status: 500, headers: { 'content-type': 'application/json' } }),
    async container => {
      assert.equal(container.querySelector('form [role="alert"]'), null, 'no inline alert for a server failure');
      assert.ok(container.querySelector('.dialog-panel'), 'the blocking dialog carries the failure');
    });
});
