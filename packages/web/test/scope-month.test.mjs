import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { build } from 'esbuild';
import { Window } from 'happy-dom';

// The month scope is typed by the operator, so it reads month/year in pt-BR whatever locale the
// browser runs under — the same class of defect the date fields had.
const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const { act } = React;

const bundle = await build({
  stdin: {
    contents: `
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import Scope from './packages/web/src/components/Scope.jsx';
import { maskMonthBR, parseMonthBR, monthInputBR } from './packages/web/src/format.js';
function Harness({ initial = '2026-03' }) {
  const [month, setMonth] = useState(initial);
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], clientId: 'c', setClientId() {}, contracts: [], visibleContracts: [{ id: 't', label: 'Contrato' }], contractId: 't', setContractId() {}, month, setMonth };
  return <><Scope shared={shared} withContract={false} /><output data-testid="month">{month}</output></>;
}
export { Harness, createRoot, maskMonthBR, parseMonthBR, monthInputBR };
`,
    resolveDir: process.cwd(),
    sourcefile: 'scope-month.jsx',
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
const { Harness, createRoot, maskMonthBR, parseMonthBR, monthInputBR } = host.exports;

const type = (input, value) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new window.Event('input', { bubbles: true })); input.dispatchEvent(new window.Event('change', { bubbles: true })); };

test('the month scope reads and types month/year in pt-BR', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(React.createElement(Harness)); });
    const field = container.querySelector('#scope-month');
    assert.ok(field, 'the scope exposes its month field');
    assert.equal(field.type, 'text', 'the field must not hand its reading to the browser locale');
    assert.equal(field.value, '03/2026', 'a stored month is shown as month/year');
    await act(async () => type(field, '122026'));
    assert.equal(field.value, '12/2026', 'typing digits lands in the month/year mask');
    assert.equal(container.querySelector('[data-testid=month]').textContent, '2026-12');
    await act(async () => { type(field, '13/2026'); field.dispatchEvent(new window.Event('focusout', { bubbles: true })); });
    assert.match(container.textContent, /13\/2026.*não é um mês/i, 'an impossible month is named');
    assert.equal(container.querySelector('[data-testid=month]').textContent, '', 'an impossible month is never stored');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('month helpers read and print the Brazilian order', () => {
  assert.equal(maskMonthBR('122026'), '12/2026');
  assert.equal(maskMonthBR('12/2026'), '12/2026');
  assert.equal(maskMonthBR('1'), '1');
  assert.equal(parseMonthBR('12/2026'), '2026-12');
  assert.equal(parseMonthBR('1/2026'), '2026-01');
  assert.equal(parseMonthBR('13/2026'), '', 'there is no thirteenth month');
  assert.equal(parseMonthBR('00/2026'), '');
  assert.equal(parseMonthBR('2026-12'), '', 'an ISO value is not a pt-BR reading');
  assert.equal(parseMonthBR(''), '');
  assert.equal(monthInputBR('2026-12'), '12/2026');
  assert.equal(monthInputBR(''), '');
});

// R3-H08: the guided closing wizard opens its month with the same pt-BR field as the rest of the panel.
test('the closing wizard month reads month/year, not the browser language', async () => {
  const wizard = await build({
    stdin: { contents: "import {createRoot} from 'react-dom/client'; import ClosingWizard from './packages/web/src/modules/wizards/ClosingWizard.jsx'; export {createRoot, ClosingWizard};", resolveDir: process.cwd(), sourcefile: 'closing-wizard.jsx', loader: 'jsx' },
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*']
  });
  const wizardHost = { exports: {} };
  new Function('require', 'module', 'exports', wizard.outputFiles[0].text)(require, wizardHost, wizardHost.exports);
  const container = document.createElement('div');
  document.body.append(container);
  const root = wizardHost.exports.createRoot(container);
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts: [{ id: 't', clientId: 'c' }], clientId: 'c', contractId: 't', month: '2026-12', setMonth() {}, selectScope() {}, refreshData() {} };
  try {
    await act(async () => { root.render(React.createElement(wizardHost.exports.ClosingWizard, { shared, onClose() {}, onSuccess() {} })); });
    for (let index = 0; index < 6; index += 1) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    const field = container.querySelector('#wizard-month');
    assert.ok(field, 'the wizard opens with the month field');
    assert.equal(field.type, 'text', 'the month is not a native control that prints in the browser language');
    assert.equal(field.value, '12/2026');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('pasting a complete pt-BR month applies the entire selection in one update', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(React.createElement(Harness)));
    const field = container.querySelector('#scope-month');
    const paste = async raw => {
      const data = new window.DataTransfer();
      data.setData('text/plain', raw);
      const event = new window.ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data });
      await act(async () => field.dispatchEvent(event));
      return event.defaultPrevented;
    };
    assert.equal(await paste('102026'), true);
    assert.equal(field.value, '10/2026');
    assert.equal(container.querySelector('[data-testid=month]').textContent, '2026-10');
    assert.equal(await paste('12/2026'), true);
    assert.equal(field.value, '12/2026');
    assert.equal(container.querySelector('[data-testid=month]').textContent, '2026-12');
    assert.equal(await paste('1'), false, 'partial pastes keep native insertion and selection');
  } finally { await act(async () => root.unmount()); container.remove(); }
});
