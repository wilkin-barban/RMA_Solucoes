import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { build } from 'esbuild';
import { Window } from 'happy-dom';
import { contractMonths } from '../src/modules/parameters/contractMonths.js';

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
import EntryWizard from './packages/web/src/modules/wizards/EntryWizard.jsx';
import ClosingWizard from './packages/web/src/modules/wizards/ClosingWizard.jsx';
function Harness({ initial = '2026-09', contract, contracts, visibleContracts, contractId = contract.id }) {
  const [month, setMonth] = useState(initial);
  const shared = {
    clients: [{ id: 'c', name: 'Cliente' }], clientId: 'c', setClientId() {},
    contracts, visibleContracts: visibleContracts ?? contracts, contractId, setContractId() {},
    month, setMonth
  };
  return <><Scope shared={shared} /><output data-testid="month">{month}</output></>;
}
export { Harness, EntryWizard, ClosingWizard, createRoot };
`,
    resolveDir: process.cwd(),
    sourcefile: 'scope-month-options.jsx',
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
const { Harness, EntryWizard, ClosingWizard, createRoot } = host.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 4) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const choose = (select, value) => {
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(select, value);
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
};
const assertPlaceholderIsNotAnOption = (select, label) => {
  const placeholder = select.querySelector('option[value=""]');
  assert.ok(placeholder, `${label} keeps its empty placeholder`);
  assert.equal(placeholder.disabled, true, `${label} placeholder is disabled`);
  assert.equal(placeholder.hidden, true, `${label} placeholder is hidden from the list`);
  const selectable = [...select.options].filter(option => !option.disabled);
  assert.equal(selectable.some(option => option.textContent.trim() === 'Selecione'), false, `${label} never offers Selecione as a choice`);
};

test('contractMonths lists only the months covered by the contract vigências', () => {
  const closed = { rates: [{ effectiveFrom: '2026-08-01', effectiveTo: '2026-10-31' }] };
  assert.deepEqual(contractMonths(closed, { todayMonth: '2026-12' }), ['2026-08', '2026-09', '2026-10']);
  const open = { rates: [{ effectiveFrom: '2026-08-01', effectiveTo: null }] };
  assert.deepEqual(contractMonths(open, { todayMonth: '2026-11' }), ['2026-08', '2026-09', '2026-10', '2026-11']);
  assert.deepEqual(contractMonths(open, { todayMonth: '2026-11', selectedMonth: '2027-01' }).at(-1), '2027-01');
  assert.deepEqual(contractMonths(closed, { todayMonth: '2026-12', selectedMonth: '2026-03' }).includes('2026-03'), true, 'a selected month outside the vigência is kept');
  const fallback = contractMonths({ rates: [] }, { todayMonth: '2026-12', selectedMonth: '2026-09' });
  assert.equal(fallback.includes('2026-12'), true, 'the current month stays reachable without vigências');
  assert.equal(fallback.includes('2026-09'), true, 'a stale selected month is preserved without vigências');
  assert.equal(fallback.includes('2026-01'), true, 'other months of the fallback year stay reachable');
  assert.deepEqual(fallback, ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
});

test('the scope month is a select over the months the contract covers', async () => {
  const contract = { id: 't', clientId: 'c', rates: [{ effectiveFrom: '2026-08-01', effectiveTo: '2026-10-31' }] };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(React.createElement(Harness, { contract, contracts: [contract] })); });
    await settle();
    const field = container.querySelector('#scope-month');
    assert.equal(field.tagName, 'SELECT', 'the month scope is a dropdown, not a typed field');
    assert.deepEqual([...field.options].map(option => option.value), ['2026-08', '2026-09', '2026-10'], 'the dropdown lists the contract months');
    assert.deepEqual([...field.options].map(option => option.textContent), ['08/2026', '09/2026', '10/2026']);
    assert.equal(field.value, '2026-09');
    await act(async () => { choose(field, '2026-10'); await tick(); });
    assert.equal(container.querySelector('[data-testid=month]').textContent, '2026-10', 'choosing a month updates the scope');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('the scope month options use the same visible contract list as the contract dropdown', async () => {
  const visible = { id: 'visible', clientId: 'c', name: 'Visível', rates: [{ effectiveFrom: '2026-08-01', effectiveTo: '2026-09-30' }] };
  const hidden = { id: 'hidden', clientId: 'other', name: 'Oculto', rates: [{ effectiveFrom: '2024-01-01', effectiveTo: '2024-03-31' }] };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(React.createElement(Harness, {
        initial: '2026-09', contract: hidden, contracts: [hidden, visible],
        visibleContracts: [visible], contractId: hidden.id
      }));
    });
    await settle();
    const contractOptions = [...container.querySelector('#scope-contract').options].filter(option => option.value).map(option => option.value);
    const monthOptions = [...container.querySelector('#scope-month').options].filter(option => option.value).map(option => option.value);
    assert.deepEqual(contractOptions, ['visible'], 'the contract dropdown only offers visible contracts');
    assert.deepEqual(monthOptions, ['2026-08', '2026-09'], 'the month options ignore a hidden contract identifier');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('the wizard client and contract selects never offer Selecione as a choice', async () => {
  const shared = {
    clients: [{ id: 'c', name: 'Cliente' }],
    contracts: [{ id: 't', clientId: 'c', rates: [{ effectiveFrom: '2026-08-01', effectiveTo: '2026-10-31' }] }],
    clientId: '', contractId: '', month: '2026-09', setMonth() {}, selectScope() {}, refreshData() {}
  };
  for (const [name, Component] of [['Novo lançamento', EntryWizard], ['Fechamento assistido', ClosingWizard]]) {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => { root.render(React.createElement(Component, { shared, onClose() {}, onSuccess() {}, onClientWizard() {} })); });
      await settle();
      const selects = [...container.querySelectorAll('select')];
      assert.ok(selects.length > 0, `${name} renders its selects`);
      for (const select of selects) assertPlaceholderIsNotAnOption(select, name);
    } finally { await act(async () => root.unmount()); container.remove(); }
  }
});
