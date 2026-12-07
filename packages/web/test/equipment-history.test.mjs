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
  const original = globalThis.fetch;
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
  return { host, async close() { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; } };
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
