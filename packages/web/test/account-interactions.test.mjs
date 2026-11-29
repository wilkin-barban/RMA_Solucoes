import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, {
  window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  Event: window.Event,
  Node: window.Node,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: callback => setTimeout(callback, 0),
  IS_REACT_ACT_ENVIRONMENT: true
});
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const bundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import Account from './packages/web/src/modules/Account.jsx'; export { createRoot, DialogProvider, Account };",
    resolveDir: process.cwd(),
    sourcefile: 'account-interactions-entry.jsx',
    loader: 'jsx'
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, Account } = module.exports;

const user = { name: 'Ronaldo Mendes', email: 'rmasolucoes@outlook.com.br' };
let calls = [];
const originalFetch = globalThis.fetch;
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, options = {}) => {
  calls.push({ url, method: options.method ?? 'GET', body: options.body ? JSON.parse(options.body) : null });
  if (url.endsWith('/auth/me/password')) return reply({ success: true });
  return reply({ name: 'Ronaldo Mendes', email: 'novo@example.com' });
};

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
}
function field(form, label) {
  return [...form.querySelectorAll('label')].find(item => item.textContent.includes(label))?.querySelector('input');
}
async function render(onUserChange = () => {}, onLogout = () => {}) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Account, { shared: { user, onUserChange, onLogout } }))); });
  return { container, root, forms: container.querySelectorAll('form') };
}
async function submit(form) {
  await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
}
async function closeDialog(container) {
  const button = container.querySelector('.dialog-actions .btn-primary');
  assert.ok(button, 'dialog action must exist');
  await act(async () => { button.click(); await tick(); });
}
const dialogText = container => container.querySelector('.dialog-message')?.textContent ?? '';

test('account form validates email confirmation and sends only the expected changes', async () => {
  calls = [];
  const changes = [];
  const { container, root, forms } = await render(value => changes.push(value));
  try {
    const profile = forms[0];
    type(field(profile, 'Nome completo'), 'Ronaldo QA');
    type(field(profile, 'E-mail de acesso'), 'novo@example.com');
    await submit(profile);
    assert.match(dialogText(container), /senha atual/i);
    assert.equal(calls.length, 0);
    await closeDialog(container);
    type(field(profile, 'Senha atual'), 'qapassword123');
    await submit(profile);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/auth/me');
    assert.deepEqual(calls[0].body, { name: 'Ronaldo QA', email: 'novo@example.com', currentPassword: 'qapassword123' });
    assert.equal(changes[0].email, 'novo@example.com');
    assert.match(dialogText(container), /dados foram atualizados/i);
    await closeDialog(container);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('password form rejects mismatches and signs out after a successful change', async () => {
  calls = [];
  let loggedOut = false;
  const { container, root, forms } = await render(() => {}, () => { loggedOut = true; });
  try {
    const password = forms[1];
    type(field(password, 'Senha atual'), 'qapassword123');
    type(field(password, 'Nova senha'), 'newpassword123');
    type(field(password, 'Confirmar nova senha'), 'different123');
    await submit(password);
    assert.match(dialogText(container), /confirmação não confere/i);
    assert.equal(calls.length, 0);
    await closeDialog(container);
    type(field(password, 'Confirmar nova senha'), 'newpassword123');
    await submit(password);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/auth/me/password');
    assert.deepEqual(calls[0].body, { currentPassword: 'qapassword123', newPassword: 'newpassword123' });
    assert.match(dialogText(container), /senha alterada/i);
    await closeDialog(container);
    assert.equal(loggedOut, true);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('account form surfaces API credential errors in the dialog', async () => {
  calls = [];
  const { container, root, forms } = await render();
  const currentFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, body: options.body ? JSON.parse(options.body) : null });
    return reply({ error: 'email_in_use' }, 409);
  };
  try {
    const profile = forms[0];
    type(field(profile, 'Nome completo'), 'Ronaldo');
    type(field(profile, 'E-mail de acesso'), 'usado@example.com');
    type(field(profile, 'Senha atual'), 'qapassword123');
    await submit(profile);
    assert.match(dialogText(container), /já está em uso/i);
    assert.equal(calls.length, 1);
    await closeDialog(container);
  } finally { globalThis.fetch = currentFetch; await act(async () => root.unmount()); container.remove(); }
});

test.after(() => { globalThis.fetch = originalFetch; });
