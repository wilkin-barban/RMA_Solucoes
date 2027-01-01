import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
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
    contents: "import { createRoot } from 'react-dom/client'; import ClientEvolution from './packages/web/src/modules/ClientEvolution.jsx'; import ClientAccumulated from './packages/web/src/modules/parameters/ClientAccumulated.jsx'; export { createRoot, ClientEvolution, ClientAccumulated };",
    resolveDir: process.cwd(),
    sourcefile: 'client-history-error-entry.jsx',
    loader: 'jsx'
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, ClientEvolution, ClientAccumulated } = host.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 8) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const reply = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const buttonByText = (container, text) => [...container.querySelectorAll('button')].find(button => button.textContent.trim() === text);
const click = async element => {
  assert.ok(element, 'element must exist');
  await act(async () => { element.click(); await tick(); });
};
const row = { month: '2026-10', contractId: 'ct1', calculatedTotalCents: 20000, paymentStatus: 'paid', parts: [] };

async function render(element) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(element); });
  await settle();
  return { container, root, unmount: async () => { await act(async () => root.unmount()); container.remove(); } };
}

function historyServer() {
  let calls = 0;
  return {
    get calls() { return calls; },
    fetchStub: async () => {
      calls += 1;
      return calls === 1 ? reply({ error: 'internal_error' }, 500) : reply([row]);
    }
  };
}

test('a failed ClientEvolution read keeps its panel header, explains the failure and retries', async () => {
  const original = globalThis.fetch;
  const server = historyServer();
  globalThis.fetch = server.fetchStub;
  const mounted = await render(React.createElement(ClientEvolution, { clientId: 'c1', clientName: 'Padaria Central', dataRevision: 0 }));
  try {
    assert.match(mounted.container.textContent, /Evolução do cliente/, 'the panel header stays on failure');
    assert.match(mounted.container.textContent, /Padaria Central/, 'the client identity stays visible');
    const alert = mounted.container.querySelector('[role="alert"]');
    assert.ok(alert, 'the failure is announced as an alert');
    assert.match(alert.textContent, /Não foi possível carregar a evolução do cliente/);
    await click(buttonByText(alert, 'Tentar novamente'));
    await settle();
    assert.equal(server.calls, 2, 'retry reads the history again');
    assert.equal(mounted.container.querySelector('[role="alert"]'), null, 'the alert clears after the retry succeeds');
    assert.ok(mounted.container.querySelector('[data-support-target="overview-evolution-month"]'), 'the evolution chart renders after the retry');
  } finally { globalThis.fetch = original; await mounted.unmount(); }
});

test('a failed ClientAccumulated read keeps its panel header, explains the failure and retries', async () => {
  const original = globalThis.fetch;
  const server = historyServer();
  globalThis.fetch = server.fetchStub;
  const mounted = await render(React.createElement(ClientAccumulated, {
    clientId: 'c1',
    contracts: [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
    onOpenMonth() {}
  }));
  try {
    assert.match(mounted.container.textContent, /Acumulado do cliente/, 'the panel header stays on failure');
    const alert = mounted.container.querySelector('[role="alert"]');
    assert.ok(alert, 'the failure is announced as an alert');
    assert.match(alert.textContent, /Não foi possível carregar o acumulado do cliente/);
    await click(buttonByText(alert, 'Tentar novamente'));
    await settle();
    assert.equal(server.calls, 2, 'retry reads the history again');
    assert.equal(mounted.container.querySelector('[role="alert"]'), null, 'the alert clears after the retry succeeds');
    assert.match(mounted.container.textContent, /Total fechado/, 'the accumulated totals render after the retry');
  } finally { globalThis.fetch = original; await mounted.unmount(); }
});


test('mobile layout keeps totals readable and touch targets at 44px', async () => {
  const css = readFileSync('packages/web/src/styles.css', 'utf8');
  const rule = selector => {
    const index = css.indexOf(`${selector} {`);
    assert.notEqual(index, -1, `${selector} rule exists`);
    return css.slice(index, css.indexOf('}', index));
  };
  for (const selector of ['.account-trigger', '.notification-trigger', '.rail-link']) {
    assert.match(rule(selector), /min-height:\s*(?:var\(--control-h\)|44px)/, `${selector} meets the 44px target`);
  }
  for (const selector of ['.account-trigger', '.notification-trigger']) {
    assert.match(rule(selector), /min-width:\s*(?:var\(--control-h\)|44px)/, `${selector} keeps the icon target wide enough`);
  }
  const monthRule = css.match(/\[data-support-target="parameters-accumulated-month"\]\s*\{([^}]*)\}/);
  assert.ok(monthRule, 'the accumulated month rows have their own target rule');
  assert.match(monthRule[1], /min-height:\s*(?:var\(--control-h\)|44px)/);
  assert.match(rule('.kpi'), /min-width:\s*0/);
  assert.match(rule('.kpi'), /overflow-wrap:\s*anywhere/);

  const original = globalThis.fetch;
  globalThis.fetch = async () => reply([row]);
  const mounted = await render(React.createElement(ClientAccumulated, {
    clientId: 'c1',
    contracts: [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
    onOpenMonth() {}
  }));
  try {
    const totals = mounted.container.querySelector('.kpi');
    assert.ok(totals, 'totals render');
    assert.match(totals.parentElement.className, /(^|\s)grid-cols-1(\s|$)/, 'mobile totals stack in one column');
    assert.match(totals.parentElement.className, /(^|\s)sm:grid-cols-3(\s|$)/, 'wider screens still show three totals');
    assert.equal(mounted.container.querySelector('button[data-support-target="parameters-accumulated-month"]') !== null, true);
  } finally { globalThis.fetch = original; await mounted.unmount(); }
});
