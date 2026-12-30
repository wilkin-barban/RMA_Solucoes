import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { clearSession, setExpiredHandler, setRefreshBlockedHandler, setSession } from '../src/api.js';
import { currentMonth } from '../src/format.js';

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
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import App from './packages/web/src/App.jsx'; import { setSession } from './packages/web/src/api.js'; export { createRoot, DialogProvider, App, setSession };",
    resolveDir: process.cwd(),
    sourcefile: 'overview-disclosure-entry.jsx',
    loader: 'jsx'
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  define: { 'import.meta.env.BASE_URL': '"/app/"' },
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const shellModule = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, shellModule, shellModule.exports);
const { createRoot, DialogProvider, App, setSession: setShellSession } = shellModule.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 8) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const waitFor = async (find, label, attempts = 80) => {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const found = find();
    if (found) return found;
    await settle(1);
  }
  assert.fail(label);
};
// Installed before the first render: the client refuses to present a stored credential without it.
// A deterministic origin-wide lock, one holder at a time, no timers.
const installLocks = () => {
  let tail = Promise.resolve();
  const registry = { request: (name, task) => { const run = tail.then(() => task()); tail = run.then(() => {}, () => {}); return run; } };
  Object.defineProperty(globalThis.navigator, 'locks', { value: registry, configurable: true });
  return registry;
};
installLocks();
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const click = async element => {
  assert.ok(element, 'the element must exist before it is clicked');
  await act(async () => { element.click(); await tick(); });
};
const moduleButton = (container, label) => [...container.querySelectorAll('nav[aria-label="Módulos"] button')].find(button => button.textContent.trim() === label);

const user = { name: 'Ronaldo QA', email: 'qa@example.com' };
const client = { id: 'c1', name: 'Padaria Central', cnpj: '11222333000181' };
const contract = { id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' };
const summary = {
  contractId: 'ct1',
  month: currentMonth(),
  totals: { normalMinutes: 60, extraMinutes: 0, specialMinutes: 0, totalMinutes: 60, amountCents: 20000 },
  breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', visits: [] },
  entries: [], state: 'BILLED', clientName: client.name
};

// The whole public interface of the shell: the restored session, the scope lists, the monthly
// summary and the closing data. Nothing here reaches into app internals.
//
// The fixture stands for the server the app talks to: it rotates for real, because a successor
// identical to the presented token is refused as an unconfirmed answer, and it only accepts the
// access token it currently issued. Both are the server side of the contract, never a relaxation.
function sessionServer() {
  const state = { accessToken: 'access-1', refreshToken: 'refresh-1', rotations: 0 };
  // Every answer is checked against what the server currently accepts, so the rotation has to be
  // adopted by the client for the restored shell to load at all.
  const authorized = options => options.headers?.authorization === `Bearer ${state.accessToken}`;
  const rotate = () => {
    state.rotations += 1;
    state.accessToken = `access-${state.rotations + 1}`;
    state.refreshToken = `refresh-${state.rotations + 1}`;
    return {
      accessToken: state.accessToken,
      refreshToken: state.refreshToken,
      user,
      sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString()
    };
  };
  const fetchStub = async (url, options = {}) => {
    if (url === '/api/auth/refresh') {
      if (JSON.parse(options.body ?? '{}').refreshToken !== state.refreshToken) return reply({ error: 'invalid_refresh_token' }, 401);
      return reply(rotate());
    }
    if (!authorized(options)) return reply({ error: 'unauthorized' }, 401);
    if (url === '/api/auth/me') return reply(user);
    if (url === '/api/clients') return reply([client]);
    if (url === '/api/contracts') return reply([contract]);
    if (url.endsWith('/summary')) return reply(summary);
    if (url.startsWith('/api/closings')) return reply([]);
    if (url.startsWith('/api/history')) return reply([]);
    if (url === '/api/notifications/refresh') return reply({ refreshed: 0 });
    if (url.startsWith('/api/notifications')) return reply([]);
    if (url === '/api/holidays') return reply([]);
    return reply({ error: 'not_found' }, 404);
  };
  return { fetchStub, state };
}

async function renderShell() {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(App))); });
  await settle();
  return { container, root };
}
const unmountShell = async (container, root) => { await act(async () => { root.unmount(); }); container.remove(); };
const breakdown = container => container.querySelector('.billing-details');

test.afterEach(() => {
  setExpiredHandler(() => {});
  setRefreshBlockedHandler(() => {});
  clearSession();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

test('the Overview breakdown starts closed, opens on request and stays open across modules', async () => {
  const original = globalThis.fetch;
  const server = sessionServer();
  globalThis.fetch = server.fetchStub;
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    await waitFor(() => breakdown(container), 'the overview shows its calculation breakdown');
    assert.equal(breakdown(container).open, false, 'it starts closed, as before');

    await click(breakdown(container).querySelector('summary'));
    await settle(2);
    assert.equal(breakdown(container).open, true, 'the operator can open it');

    await click(moduleButton(container, 'Minha conta'));
    await settle(4);
    assert.equal(breakdown(container), null, 'leaving the module unmounts the breakdown');

    await click(moduleButton(container, 'Visão geral'));
    await waitFor(() => breakdown(container), 'the overview mounts again');
    assert.equal(breakdown(container).open, true, 'the open choice survives leaving and returning');

    // The nearest shared consumer: Closing renders the same breakdown component. Its panel belongs
    // to Closing and must not inherit the Overview disclosure.
    await click(moduleButton(container, 'Fechamento'));
    await waitFor(() => breakdown(container), 'the closing shows its own breakdown');
    assert.equal(breakdown(container).open, false, 'the overview choice never opens the closing panel');

    await click(moduleButton(container, 'Visão geral'));
    await waitFor(() => breakdown(container), 'returning from the closing mounts the overview again');
    assert.equal(breakdown(container).open, true, 'returning from the closing keeps the overview choice');
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

test('a collapsed Overview breakdown stays collapsed after leaving the module', async () => {
  const original = globalThis.fetch;
  const server = sessionServer();
  globalThis.fetch = server.fetchStub;
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    await waitFor(() => breakdown(container), 'the overview shows its calculation breakdown');
    assert.equal(breakdown(container).open, false, 'it starts closed');
    await click(moduleButton(container, 'Minha conta'));
    await settle(4);
    await click(moduleButton(container, 'Visão geral'));
    await waitFor(() => breakdown(container), 'the overview mounts again');
    assert.equal(breakdown(container).open, false, 'a closed choice is preserved too');
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

test('the category card leaves Overview and its status guide lives in the Closing history card', async () => {
  const original = globalThis.fetch;
  const server = sessionServer();
  globalThis.fetch = server.fetchStub;
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    for (let attempt = 0; attempt < 40 && !container.querySelector('#overview-title'); attempt += 1) await settle(1);
    assert.ok(container.querySelector('#overview-title'), 'the overview is mounted');
    assert.doesNotMatch(container.textContent, /Participação por categoria/);
    assert.equal(container.querySelector('.category-legend'), null, 'the category legend card is gone');
    assert.equal(container.querySelector('.status-guide'), null, 'the overview no longer hosts the status guide');
    assert.equal(container.querySelector('[data-support-target="overview-status"]'), null);

    await click(moduleButton(container, 'Fechamento'));
    for (let attempt = 0; attempt < 40 && !container.querySelector('.status-guide'); attempt += 1) await settle(1);
    const guide = container.querySelector('.status-guide');
    assert.ok(guide, 'the closing history card hosts the status guide');
    const panel = guide.closest('.panel');
    assert.match(panel.querySelector('h2').textContent, /Histórico do fechamento/);
    const trigger = guide.querySelector('summary');
    assert.equal(trigger.textContent.trim(), 'Entenda as situações');
    assert.equal(trigger.getAttribute('aria-label'), 'Entenda as situações do fechamento');
    assert.equal(trigger.getAttribute('data-support-target'), 'closing-status');
    assert.equal(guide.open, false, 'the guide starts closed');
    await click(trigger);
    assert.equal(guide.open, true, 'the guide opens like before');
    assert.match(guide.textContent, /Situações do fechamento/);
    for (const label of ['Rascunho', 'Enviado', 'Faturado', 'Pago']) assert.ok(guide.textContent.includes(label), label);
    await click(trigger);
    assert.equal(guide.open, false, 'the guide closes again');
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});
