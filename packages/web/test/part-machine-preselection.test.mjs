import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

// Operator report 16/12/2026: after linking the only machine to a visit, the
// part form still demanded selecting that same machine again and the first
// attempt to add the part did nothing. With exactly one linked machine the
// form must preselect it; with several, the choice stays explicit; and a
// preselection must never survive into a visit or machine set it no longer
// belongs to.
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
    contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries, {PartsPanel} from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries,PartsPanel};",
    resolveDir: process.cwd(),
    sourcefile: 'part-machine-preselection-entry.jsx',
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
const { createRoot, DialogProvider, Entries, PartsPanel } = module.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let index = 0; index < 6; index += 1) await act(async () => { await tick(); }); };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const oven = { id: 'machine-a', name: 'Forno' };
const mixer = { id: 'machine-b', name: 'Batedeira' };
const visit = (id, date, equipmentIds) => ({
  id, date, start: '08:00', end: '17:00', attendance: 'BILLED',
  lunch: false, dinner: false, holiday: false, note: '', equipmentIds, materials: []
});
const shared = {
  clients: [{ id: 'client', name: 'Cliente' }],
  contracts: [{ id: 'contract', clientId: 'client', contractType: 'VARIABLE', billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
  visibleContracts: [{ id: 'contract' }],
  clientId: 'client',
  contractId: 'contract',
  month: '2026-12',
  setClientId() {}, setContractId() {}, setMonth() {}, setSupportEntry() {}
};

/** Stateful in-memory API: entry edits and part writes are visible on reload, like the real one. */
function server({ entries, parts = {} }) {
  const state = {
    entries: entries.map(entry => ({ ...entry, equipmentIds: [...entry.equipmentIds] })),
    parts: Object.fromEntries(Object.entries(parts).map(([entryId, rows]) => [entryId, rows.map(part => ({ ...part }))])),
    calls: []
  };
  const handler = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url.startsWith('/api/entries?')) return json(state.entries);
    if (url.startsWith('/api/equipments')) return json([oven, mixer]);
    if (url.startsWith('/api/closings') || url.startsWith('/api/holidays')) return json([]);
    if (url.startsWith('/api/parts?entryId=')) return json(state.parts[url.split('entryId=')[1]] ?? []);
    if (url === '/api/parts' && method === 'POST') {
      const body = JSON.parse(options.body);
      state.calls.push({ method, url, body });
      const part = { id: `part-${state.calls.length}`, photos: 0, ...body };
      (state.parts[body.entryId] ??= []).push(part);
      return json(part, 201);
    }
    const partWrite = url.match(/^\/api\/parts\/([^/]+)$/);
    if (partWrite && method === 'PUT') {
      const body = JSON.parse(options.body);
      state.calls.push({ method, url, body });
      for (const rows of Object.values(state.parts)) {
        const part = rows.find(row => row.id === partWrite[1]);
        if (part) Object.assign(part, body);
      }
      return json({});
    }
    const entryWrite = url.match(/^\/api\/entries\/([^/]+)$/);
    if (entryWrite && method === 'PUT') {
      const body = JSON.parse(options.body);
      state.calls.push({ method, url, body });
      const entry = state.entries.find(row => row.id === entryWrite[1]);
      if (entry) entry.equipmentIds = [...body.equipmentIds];
      return json(entry ?? {});
    }
    if (/^\/api\/parts\/[^/]+\/photos$/.test(url)) return json([]);
    if (url.endsWith('/calculation')) return json({ amountCents: 0 });
    return json({});
  };
  return { state, handler };
}

async function mount(api) {
  const original = globalThis.fetch;
  globalThis.fetch = api.handler;
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); await tick(); });
  await settle();

  const session = {
    host,
    button: (text, scope = host) => [...scope.querySelectorAll('button')].find(node => node.textContent.trim() === text),
    panel: () => host.querySelector('.parts-panel'),
    machineSelect: () => session.panel()?.querySelector('select.parts-machine-select'),
    async click(node) {
      assert.ok(node, 'the control to click exists');
      await act(async () => { node.click(); await tick(); });
      await settle();
    },
    async openParts(index = 0) {
      const buttons = [...host.querySelectorAll('button')].filter(node => node.textContent.trim() === 'Peças');
      await session.click(buttons[index]);
      assert.ok(session.panel(), 'the parts panel is open');
      return session.panel();
    },
    async type(label, value) {
      const input = [...session.panel().querySelectorAll('label')]
        .find(node => node.textContent.trim().startsWith(label))?.querySelector('input');
      assert.ok(input, `the ${label} field exists`);
      await act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
        await tick();
      });
    },
    async chooseMachine(value) {
      const select = session.machineSelect();
      assert.ok(select, 'the machine selector exists');
      await act(async () => {
        select.value = value;
        select.dispatchEvent(new window.Event('change', { bubbles: true }));
        await tick();
      });
      await settle();
    },
    async submitPart() {
      await act(async () => {
        session.panel().querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await tick();
      });
      await settle();
    },
    /** Edit the open visit's linked machines through the real entry form, then save it. */
    async relinkMachines({ check = [], uncheck = [] }) {
      const edit = session.button('Editar lançamento e associar máquina')
        ?? [...host.querySelectorAll('button')].find(node => node.getAttribute('aria-label')?.startsWith('Editar lançamento'));
      await session.click(edit);
      assert.match(host.textContent, /Editar atendimento/, 'the entry form opens for editing');
      for (const [names, wanted] of [[check, true], [uncheck, false]]) {
        for (const name of names) {
          const checkbox = [...host.querySelectorAll('label')]
            .find(node => node.textContent.trim() === name && node.querySelector('input[type=checkbox]'))
            ?.querySelector('input[type=checkbox]');
          assert.ok(checkbox, `the ${name} checkbox exists`);
          if (checkbox.checked !== wanted) await session.click(checkbox);
        }
      }
      await session.click(session.button('Salvar alterações'));
      assert.ok(session.panel(), 'the parts panel is still open after saving the visit');
    },
    async close() {
      await act(async () => root.unmount());
      host.remove();
      globalThis.fetch = original;
    }
  };
  return session;
}

test('the only linked machine is preselected and the first attempt adds the part', async () => {
  const api = server({ entries: [visit('visit', '2026-12-08', [oven.id])] });
  const session = await mount(api);
  try {
    await session.openParts();
    assert.equal(session.machineSelect().value, oven.id, 'the sole linked machine is already selected');
    await session.type('Nome', 'Correia');
    await session.type('Custo (R$)', '10,00');
    await session.submitPart();
    assert.equal(api.state.calls.length, 1, 'one attempt is enough');
    assert.deepEqual(
      [api.state.calls[0].method, api.state.calls[0].body.equipmentId, api.state.calls[0].body.name],
      ['POST', oven.id, 'Correia'],
      'the part is added to the preselected machine'
    );
    assert.equal(session.machineSelect().value, oven.id, 'the reset form preselects it again for the next part');
  } finally { await session.close(); }
});

test('linking the only machine by editing the visit preselects it in the open part form', async () => {
  const api = server({ entries: [visit('visit', '2026-12-08', [])] });
  const session = await mount(api);
  try {
    await session.openParts();
    assert.match(session.panel().textContent, /Associe uma máquina ao lançamento/);
    await session.relinkMachines({ check: [oven.name] });
    assert.equal(session.machineSelect().value, oven.id, 'the newly linked sole machine is preselected without reopening the panel');
    await session.type('Nome', 'Correia');
    await session.type('Custo (R$)', '10,00');
    await session.submitPart();
    const created = api.state.calls.filter(call => call.url === '/api/parts');
    assert.equal(created.length, 1, 'the first attempt after linking adds the part');
    assert.equal(created[0].body.equipmentId, oven.id);
  } finally { await session.close(); }
});

test('several linked machines still require an explicit choice, and editing keeps the part machine', async () => {
  const api = server({ entries: [visit('visit', '2026-12-08', [oven.id, mixer.id])] });
  const session = await mount(api);
  try {
    await session.openParts();
    assert.equal(session.machineSelect().value, '', 'no machine is preselected among several');
    await session.type('Nome', 'Correia');
    await session.type('Custo (R$)', '10,00');
    await session.submitPart();
    assert.equal(api.state.calls.length, 0, 'nothing is added before choosing');
    assert.match(session.panel().textContent, /selecione uma máquina/i, 'the refusal says what is missing');
    await session.chooseMachine(mixer.id);
    await session.submitPart();
    assert.equal(api.state.calls.length, 1);
    assert.equal(api.state.calls[0].body.equipmentId, mixer.id, 'the explicitly chosen machine is used');

    await session.click(session.button('Editar peça', session.panel()));
    assert.equal(session.machineSelect().value, mixer.id, 'editing shows the part machine, not a preselection');
    await session.click(session.button('Cancelar', session.panel()));
    assert.equal(session.machineSelect().value, '', 'cancelling back to a new part among several preselects nothing');
  } finally { await session.close(); }
});

test('an automatic preselection does not survive a second machine being linked', async () => {
  const api = server({ entries: [visit('visit', '2026-12-08', [oven.id])] });
  const session = await mount(api);
  try {
    await session.openParts();
    assert.equal(session.machineSelect().value, oven.id);
    await session.relinkMachines({ check: [mixer.name] });
    assert.equal(session.machineSelect().value, '', 'once several machines are linked the operator chooses explicitly');
  } finally { await session.close(); }
});

test('a chosen machine that is unlinked is replaced by the sole remaining machine, never kept stale', async () => {
  const api = server({ entries: [visit('visit', '2026-12-08', [oven.id, mixer.id])] });
  const session = await mount(api);
  try {
    await session.openParts();
    await session.chooseMachine(mixer.id);
    await session.relinkMachines({ uncheck: [mixer.name] });
    assert.equal(session.machineSelect().value, oven.id, 'the sole remaining linked machine is preselected');
    await session.type('Nome', 'Correia');
    await session.type('Custo (R$)', '10,00');
    await session.submitPart();
    const created = api.state.calls.filter(call => call.url === '/api/parts');
    assert.equal(created.length, 1);
    assert.equal(created[0].body.equipmentId, oven.id, 'the part never goes to the unlinked machine');
  } finally { await session.close(); }
});

test('editing a part whose machine is unlinked never reassigns it silently to the sole remaining machine', async () => {
  const api = server({
    entries: [visit('visit', '2026-12-08', [oven.id, mixer.id])],
    parts: { visit: [{ id: 'part', name: 'Correia', equipmentId: mixer.id, costCents: 1000, notes: '', photos: 0 }] }
  });
  const session = await mount(api);
  try {
    await session.openParts();
    await session.click(session.button('Editar peça', session.panel()));
    assert.equal(session.machineSelect().value, mixer.id);
    await session.relinkMachines({ uncheck: [mixer.name] });
    assert.equal(session.machineSelect().value, '', 'the edited part is not silently moved to the remaining machine');
    await session.submitPart();
    assert.equal(api.state.calls.filter(call => call.method === 'PUT' && call.url === '/api/parts/part').length, 0, 'nothing is saved before an explicit choice');
    assert.match(session.panel().textContent, /selecione uma máquina/i);
    await session.chooseMachine(oven.id);
    await session.submitPart();
    const saved = api.state.calls.filter(call => call.method === 'PUT' && call.url === '/api/parts/part');
    assert.equal(saved.length, 1);
    assert.equal(saved[0].body.equipmentId, oven.id, 'only the explicit choice reassigns the part');
  } finally { await session.close(); }
});

test('switching visit carries neither the editing state nor the previous preselection', async () => {
  const api = server({
    entries: [visit('visit-a', '2026-12-08', [oven.id]), visit('visit-b', '2026-12-09', [mixer.id])],
    parts: { 'visit-a': [{ id: 'part', name: 'Correia', equipmentId: oven.id, costCents: 1000, notes: '', photos: 0 }] }
  });
  const session = await mount(api);
  try {
    await session.openParts(0);
    await session.click(session.button('Editar peça', session.panel()));
    assert.equal(session.machineSelect().value, oven.id);
    await session.openParts(0);
    assert.match(session.panel().textContent, /09\/12\/2026/, 'the panel now belongs to the second visit');
    assert.match(session.panel().querySelector('h4').textContent, /Adicionar peça/, 'the previous edit does not leak into the new visit');
    assert.equal(session.machineSelect().value, mixer.id, 'the new visit sole machine is preselected, not the previous one');
  } finally { await session.close(); }
});

test('reusing the panel in place for another visit resets the form instead of leaking the edit', async () => {
  const api = server({
    entries: [visit('visit-a', '2026-12-08', [oven.id]), visit('visit-b', '2026-12-09', [oven.id, mixer.id])],
    parts: { 'visit-a': [{ id: 'part', name: 'Correia', equipmentId: oven.id, costCents: 1000, notes: '', photos: 0 }] }
  });
  const original = globalThis.fetch;
  globalThis.fetch = api.handler;
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const panelFor = entry => React.createElement(DialogProvider, null,
    React.createElement(PartsPanel, { entry, equipments: [oven, mixer], contractId: 'contract', month: '2026-12', onChanged: async () => {}, onEditEntry() {} }));
  try {
    await act(async () => { root.render(panelFor(api.state.entries[0])); await tick(); });
    await settle();
    const edit = [...host.querySelectorAll('button')].find(node => node.textContent.trim() === 'Editar peça');
    await act(async () => { edit.click(); await tick(); });
    await settle();
    assert.equal(host.querySelector('select.parts-machine-select').value, oven.id, 'editing the first visit part');
    // Same panel instance, new visit with several machines including the previous one:
    // without a reset the edit and its machine would leak into this visit form.
    await act(async () => { root.render(panelFor(api.state.entries[1])); await tick(); });
    await settle();
    assert.match(host.querySelector('h4').textContent, /Adicionar peça/, 'the edit does not leak into the reused panel');
    assert.equal(host.querySelector('select.parts-machine-select').value, '', 'several machines in the new visit require an explicit choice');
    const name = [...host.querySelectorAll('label')].find(node => node.textContent.trim().startsWith('Nome'))?.querySelector('input');
    assert.equal(name.value, '', 'the previous part name does not leak either');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    globalThis.fetch = original;
  }
});
