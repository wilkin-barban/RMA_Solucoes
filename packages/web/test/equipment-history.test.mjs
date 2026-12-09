import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

// H20: the part history of an equipment showed ~28 px thumbnails with no label, no cost and no way
// to open the photo, so the evidence could not be reviewed from there. The thumbnails must be
// readable, name their side, show the part cost the history already carries and open the same
// enlarged viewer the parts panel uses.
const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url), React = require('react'), { act } = React;
const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Equipment from './packages/web/src/modules/Equipment.jsx'; export {createRoot,DialogProvider,Equipment};", resolveDir: process.cwd(), sourcefile: 'equipment-history-test.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, Equipment } = module.exports;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let index = 0; index < 4; index += 1) await tick(); };

const equipment = { id: 'machine', name: 'Forno Ramalhos', category: 'flow' };
const historyPart = { id: 'part', name: 'Resistência', costCents: 4500, entryDate: '2026-02-03', contractId: 'contract', photos: [{ id: 'photo-before', kind: 'BEFORE' }, { id: 'photo-after', kind: 'AFTER' }] };

async function mount() {
  const original = { fetch: globalThis.fetch, createImageBitmap: globalThis.createImageBitmap };
  // The tile now builds a small preview before it renders: a decodable image and a canvas are the
  // real prerequisites, so the stubs stand in for the browser's decoder (R3-H04).
  globalThis.createImageBitmap = async () => ({ width: 240, height: 180, close() {} });
  window.HTMLCanvasElement.prototype.getContext = function () { return { drawImage() {} }; };
  window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,cHJldmlldw==';
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url === '/api/equipments' || url.startsWith('/api/equipments?')) return json([equipment]);
    if (url === '/api/equipments/machine/usage') return json({ ...equipment, visits: [] });
    if (url === '/api/equipments/machine/parts') return json([historyPart]);
    if (url.startsWith('/api/parts/part/photos/') && method === 'GET') return new Response(new Blob(['photo']));
    return json([]);
  };
  const shared = { clientId: 'client', contracts: [], clients: [{ id: 'client', name: 'Cliente' }], refreshScope() {}, openModule() {} };
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Equipment, { shared }))); await settle(); });
  const open = [...host.querySelectorAll('button')].find(button => /Ver histórico/.test(button.getAttribute('aria-label') ?? ''));
  assert.ok(open, 'the fleet card offers the history');
  await act(async () => { open.click(); await settle(); });
  return { host, async close() { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original.fetch; globalThis.createImageBitmap = original.createImageBitmap; } };
}

test('the equipment history shows labelled, readable thumbnails with the part cost and opens the viewer', async () => {
  const session = await mount();
  try {
    const history = session.host.querySelector('[aria-label="Histórico de peças"]');
    assert.ok(history, 'the equipment detail has the part history');
    assert.match(history.textContent, /Resistência/);
    assert.match(history.textContent, /R\$\s*45,00/, 'the cost the history already carries is shown');

    const triggers = [...history.querySelectorAll('.equipment-part-photo-trigger')];
    assert.equal(triggers.length, 2, 'each photo is reachable');
    const names = triggers.map(trigger => trigger.getAttribute('aria-label'));
    assert.match(names.join(' | '), /antes/i, 'the label names the BEFORE side');
    assert.match(names.join(' | '), /depois/i, 'the label names the AFTER side');
    assert.ok(triggers.every(trigger => trigger.querySelector('img')), 'the thumbnails are images, not placeholders');
    // The visible label is text beside the image, not only an accessible name.
    assert.match(history.textContent, /Antes/);
    assert.match(history.textContent, /Depois/);

    await act(async () => { triggers[0].click(); await settle(); });
    const viewer = history.querySelector('[role=dialog]') ?? session.host.querySelector('[role=dialog]');
    assert.ok(viewer, 'the existing enlarged viewer opens from the history');
    assert.ok(viewer.querySelector('img'), 'the viewer shows the enlarged photo');
    const close = [...viewer.querySelectorAll('button')].find(button => button.textContent === 'Fechar');
    assert.ok(close, 'the viewer can be closed');
    await act(async () => { close.click(); await settle(); });
    assert.equal(session.host.querySelector('[role=dialog]'), null, 'closing returns to the history');
  } finally { await session.close(); }
});

// H46: the fleet header counted the whole fleet while the grid showed the filtered result, so a
// filter with zero results still claimed "1 máquina". The header must count what the filter shows,
// including zero, and go back to the total once the filters are cleared.
async function mountFleet(fleet) {
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    if (url === '/api/equipments' || url.startsWith('/api/equipments?')) return json(fleet);
    return json([]);
  };
  const shared = { clientId: 'client', contracts: [], clients: [{ id: 'client', name: 'Cliente' }], refreshScope() {}, openModule() {} };
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Equipment, { shared }))); await settle(); });
  const head = () => host.querySelector('.module-head').textContent;
  const filterButton = label => [...host.querySelectorAll('.equipment-filter')].find(button => button.textContent.includes(label));
  return { host, head, filterButton, async close() { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; } };
}

test('the fleet header counts the filtered machines, including zero, and restores the total', async () => {
  const session = await mountFleet([
    { id: 'chamber', name: 'Câmara Fria 1', category: 'fria', usage: { visits: 2, lastVisit: '2026-02-03', contractIds: ['contract'] } },
    { id: 'oven', name: 'Forno Ramalhos', category: 'flow', usage: { visits: 0, lastVisit: null, contractIds: [] } }
  ]);
  try {
    assert.match(session.head(), /2 máquinas/, 'the unfiltered fleet counts every machine');
    assert.match(session.head(), /Cliente/, 'the client name is untouched by the count');

    // The reported case: a category with zero machines must not keep claiming the fleet total.
    await act(async () => { session.filterButton('Refrigeração').click(); await settle(); });
    assert.match(session.head(), /1 máquina(?![s])/, 'a category with one machine says one machine');

    await act(async () => { session.filterButton('Outros').click(); await settle(); });
    assert.match(session.host.querySelector('.equipment-filters').textContent, /Outros/, 'the empty category is a real filter');
    assert.match(session.head(), /0 máquinas/, 'a filter with zero results counts zero instead of the fleet');
    assert.match(session.host.textContent, /Nenhum equipamento corresponde a estes filtros/, 'the empty result is still explained');

    await act(async () => { session.filterButton('Todas').click(); await settle(); });
    assert.match(session.head(), /2 máquinas/, 'clearing the category restores the fleet total');

    // The search box is part of the same filtered result shown by the grid.
    const search = session.host.querySelector('.equipment-search input');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(search, 'forno');
      search.dispatchEvent(new window.Event('input', { bubbles: true }));
      await settle();
    });
    assert.match(session.head(), /1 máquina(?![s])/, 'the search narrows the header count too');

    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(search, 'zzz');
      search.dispatchEvent(new window.Event('input', { bubbles: true }));
      await settle();
    });
    assert.match(session.head(), /0 máquinas/, 'a search with no match counts zero');

    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(search, '');
      search.dispatchEvent(new window.Event('input', { bubbles: true }));
      await settle();
    });
    assert.match(session.head(), /2 máquinas/, 'clearing the search restores the fleet total');
  } finally { await session.close(); }
});

test('an empty fleet still says zero instead of claiming a machine', async () => {
  const session = await mountFleet([]);
  try {
    assert.match(session.head(), /0 máquinas/, 'an empty fleet counts zero, never one machine');
    assert.match(session.host.textContent, /Nenhum equipamento na frota/, 'the empty fleet keeps its own explanation');
  } finally { await session.close(); }
});

test('the history thumbnails are large enough to read and the small action controls reach 44px', async () => {
  const css = (await readFile('packages/web/src/styles.css', 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = selector => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(css);
    return match ? match[1] : '';
  };
  const declarations = (selector, property) => {
    const body = rule(selector);
    const found = new RegExp(`(?<![-\\w])${property}\\s*:\\s*([^;]+);`).exec(body);
    return found ? found[1].trim() : '';
  };
  const pixels = value => Number(/^(-?[\d.]+)px$/.exec(value ?? '')?.[1] ?? NaN);

  // H20: the old thumbnails were 28x28 with no label. They must be clearly bigger than that.
  for (const selector of ['.equipment-part-photo', '.equipment-part-photo-trigger']) {
    const width = pixels(declarations(selector, 'width')), height = pixels(declarations(selector, 'height'));
    if (!Number.isFinite(width) && !Number.isFinite(height)) continue;
    assert.ok(width >= 64, `${selector} is at least 64px wide, found ${declarations(selector, 'width') || 'none'}`);
    assert.ok(height >= 64, `${selector} is at least 64px tall, found ${declarations(selector, 'height') || 'none'}`);
  }
  assert.ok(pixels(declarations('.equipment-part-photo', 'width')) >= 64, '.equipment-part-photo is at least 64px wide');

  // H47: every remaining small action control is a 44px touch target.
  for (const selector of ['.equipment-action', '.icon-btn', '.equipment-remove']) {
    const minWidth = pixels(declarations(selector, 'min-width')) || pixels(declarations(selector, 'width'));
    const minHeight = pixels(declarations(selector, 'min-height')) || pixels(declarations(selector, 'height'));
    assert.ok(minWidth >= 44, `${selector} keeps a 44px width, found ${declarations(selector, 'min-width') || declarations(selector, 'width') || 'none'}`);
    assert.ok(minHeight >= 44, `${selector} keeps a 44px height, found ${declarations(selector, 'min-height') || declarations(selector, 'height') || 'none'}`);
  }
});
