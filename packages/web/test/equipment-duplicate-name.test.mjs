import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { build } from 'esbuild';
import { Window } from 'happy-dom';

// B3 (auditoria 2026-12, T9): an exact equipment name duplicate under one
// client is refused by the API (409 equipment_name_duplicated) and the panel
// reads the refusal inline beside the create/edit form — not in the modal,
// which stays for load and delete problems.
const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const { act } = React;

const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Equipment from './packages/web/src/modules/Equipment.jsx'; export {createRoot,DialogProvider,Equipment};", resolveDir: process.cwd(), sourcefile: 'equipment-duplicate-test.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, DialogProvider, Equipment } = host.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await tick(); }); };
const type = (input, value) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new window.Event('input', { bubbles: true })); input.dispatchEvent(new window.Event('change', { bubbles: true })); };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const MESSAGE = 'Já existe um equipamento com este nome neste cliente. Equipamentos com o mesmo nome confundem a escolha da máquina nos lançamentos; escolha um nome diferente.';
const fleet = [
  { id: 'machine', name: 'Forno Ramalhos', category: 'flow' },
  { id: 'ice', name: 'Máquina de gelo', category: 'fria' }
];

async function mount(run, { usageGate } = {}) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    const body = options.body ? JSON.parse(options.body) : {};
    // The mock answers like the real API after B3.
    if ((url === '/api/equipments' || url.startsWith('/api/equipments?')) && method === 'GET') return json(fleet);
    if (url === '/api/equipments' && method === 'POST') {
      if (fleet.some(item => item.name === body.name)) return json({ error: 'equipment_name_duplicated', message: MESSAGE }, 409);
      return json({ id: 'new', ...body }, 201);
    }
    if (url.startsWith('/api/equipments/') && method === 'PUT') {
      const id = url.split('/').at(-1);
      if (fleet.some(item => item.name === body.name && item.id !== id)) return json({ error: 'equipment_name_duplicated', message: MESSAGE }, 409);
      return json({ id, ...body });
    }
    if (url.endsWith('/usage')) {
      if (usageGate) await usageGate;
      return json({ ...fleet.find(item => url.includes(item.id)), visits: [] });
    }
    if (url.endsWith('/parts')) return json([]);
    return json([]);
  };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  const shared = { clientId: 'client', contracts: [], clients: [{ id: 'client', name: 'Cliente' }], refreshScope() {}, refreshData() {}, openModule() {} };
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Equipment, { shared }))); });
    await settle();
    await run(container);
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
}

test('B3: creating an equipment with a name the client already has reads inline, not in the modal', async () => {
  await mount(async node => {
    const createForm = [...node.querySelectorAll('form')].find(form => form.textContent.includes('Adicionar equipamento'));
    assert.ok(createForm, 'the create form is rendered');
    const input = [...createForm.querySelectorAll('label')].find(label => label.textContent.trim().startsWith('Máquina'))?.querySelector('input');
    await act(async () => { type(input, 'Forno Ramalhos'); await tick(); });
    await act(async () => { createForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
    await settle();
    const alert = createForm.querySelector('[role="alert"]');
    assert.ok(alert, 'the refusal is inline in the create form');
    assert.match(alert.textContent, /Já existe um equipamento com este nome neste cliente/);
    assert.equal(node.querySelector('.dialog-panel'), null, 'no modal opens for the duplicate');
  });
});

test('B3: renaming an equipment onto a sibling name reads inline in the edit form', async () => {
  await mount(async node => {
    const edit = [...node.querySelectorAll('button')].find(button => button.getAttribute('aria-label') === 'Editar Máquina de gelo');
    assert.ok(edit, 'the second equipment offers edit');
    await act(async () => { edit.click(); await tick(); });
    await settle();
    const editForm = node.querySelector('#equipment-edit-form');
    assert.ok(editForm, 'the edit form is rendered');
    const input = [...editForm.querySelectorAll('label')].find(label => label.textContent.trim().startsWith('Nome'))?.querySelector('input');
    await act(async () => { type(input, 'Forno Ramalhos'); await tick(); });
    await act(async () => { editForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
    await settle();
    const alert = editForm.querySelector('[role="alert"]');
    assert.ok(alert, 'the refusal is inline in the edit form');
    assert.match(alert.textContent, /Já existe um equipamento com este nome neste cliente/);
    assert.equal(node.querySelector('.dialog-panel'), null, 'no modal opens for the duplicate');
  });
});

test('WEB-01: editing an equipment while its usage loads keeps the typed fields', async () => {
  let releaseUsage;
  const usageGate = new Promise(resolve => { releaseUsage = resolve; });
  await mount(async node => {
    const edit = [...node.querySelectorAll('button')].find(button => button.getAttribute('aria-label') === 'Editar Máquina de gelo');
    assert.ok(edit, 'the second equipment offers edit');
    await act(async () => { edit.click(); await tick(); });
    const editForm = node.querySelector('#equipment-edit-form');
    assert.ok(editForm, 'selecting a card renders the edit form before the usage response arrives');
    const nameInput = [...editForm.querySelectorAll('label')].find(label => label.textContent.trim().startsWith('Nome'))?.querySelector('input');
    const categorySelect = [...editForm.querySelectorAll('label')].find(label => label.textContent.trim().startsWith('Categoria'))?.querySelector('select');
    await act(async () => {
      type(nameInput, 'Geladeira nova');
      Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(categorySelect, 'other');
      categorySelect.dispatchEvent(new window.Event('change', { bubbles: true }));
      await tick();
    });
    await act(async () => { releaseUsage(); await settle(); });
    assert.equal(nameInput.value, 'Geladeira nova', 'the usage response must not overwrite the typed name');
    assert.equal(categorySelect.value, 'other', 'the usage response must not overwrite the chosen category');
    assert.equal(node.querySelector('.dialog-panel'), null, 'no error modal appears');
  }, { usageGate });
});
