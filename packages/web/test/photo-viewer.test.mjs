import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
const require = createRequire(import.meta.url), React = require('react');
const bundle = await build({ stdin: { contents: "export {createRoot} from 'react-dom/client'; export {PhotoThumbnail} from './packages/web/src/modules/Entries.jsx';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
test('photo opens in a dialog and restores focus after Escape and outside click', async () => {
 const window = new Window({ url: 'http://localhost/', width: 390 });
 Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, IS_REACT_ACT_ENVIRONMENT: true });
 const fetch = globalThis.fetch; globalThis.fetch = async () => new Response(new Blob(['photo']));
 const container = document.createElement('div'); document.body.append(container); const root = module.exports.createRoot(container);
 try {
  await React.act(async () => { root.render(React.createElement(module.exports.PhotoThumbnail, { partId: 'p', photo: { id: 'f', kind: 'BEFORE' } })); await new Promise(resolve => setTimeout(resolve, 10)); });
  const button = container.querySelector('button'); assert.ok(button); button.focus();
  await React.act(async () => button.click());
  let dialog = container.querySelector('[role=dialog]'); assert.ok(dialog); assert.ok(dialog.contains(document.activeElement)); assert.ok(dialog.querySelector('img').src.startsWith('blob:'));
  await React.act(async () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(container.querySelector('[role=dialog]'), null); assert.equal(document.activeElement, button);
  await React.act(async () => button.click()); dialog = container.querySelector('[role=dialog]');
  await React.act(async () => dialog.click()); assert.equal(container.querySelector('[role=dialog]'), null); assert.equal(document.activeElement, button);
 } finally { await React.act(async () => root.unmount()); container.remove(); globalThis.fetch = fetch; }
});


test('a payload that is not an image is stated with a retry instead of loading forever', async () => {
  const window = new Window({ url: 'http://localhost/', width: 390 });
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, IS_REACT_ACT_ENVIRONMENT: true });
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return calls === 1
      ? new Response(new Blob(['{"error":"not_found"}'], { type: 'application/json' }))
      : new Response(new Blob(['photo'], { type: 'image/jpeg' }));
  };
  const container = document.createElement('div'); document.body.append(container); const root = module.exports.createRoot(container);
  try {
    await React.act(async () => { root.render(React.createElement(module.exports.PhotoThumbnail, { partId: 'p', photo: { id: 'f', kind: 'BEFORE' } })); await new Promise(resolve => setTimeout(resolve, 10)); });
    const status = container.querySelector('[role=status]');
    assert.ok(status, 'the failure is visible where the thumbnail would be');
    assert.match(status.textContent, /Não foi possível carregar a foto/);
    assert.doesNotMatch(container.textContent, /Carregando foto…/, 'the placeholder does not hang');
    const retry = [...container.querySelectorAll('button')].find(button => button.textContent.trim() === 'Tentar novamente');
    assert.ok(retry, 'a retry is offered');
    await React.act(async () => { retry.click(); await new Promise(resolve => setTimeout(resolve, 10)); });
    assert.ok(container.querySelector('button[aria-label="Ampliar Foto antes"]'), 'the retry renders the thumbnail');
  } finally { await React.act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
});

test('Escape closes the viewer even when a surrounding dialog handles the key first', async () => {
  const window = new Window({ url: 'http://localhost/', width: 390 });
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, IS_REACT_ACT_ENVIRONMENT: true });
  const fetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(new Blob(['photo']));
  const container = document.createElement('div'); document.body.append(container); const root = module.exports.createRoot(container);
  // An outer dialog that swallows the key in the bubble phase, like the parts panel does.
  let outerClosed = 0;
  const swallow = event => { if (event.key === 'Escape') { event.stopPropagation(); outerClosed += 1; } };
  document.addEventListener('keydown', swallow);
  try {
    await React.act(async () => { root.render(React.createElement(module.exports.PhotoThumbnail, { partId: 'p', photo: { id: 'f', kind: 'BEFORE' } })); await new Promise(resolve => setTimeout(resolve, 10)); });
    const button = container.querySelector('button[aria-label^="Ampliar"]');
    await React.act(async () => button.click());
    assert.ok(container.querySelector('[role=dialog]'), 'the viewer opens');
    await React.act(async () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(container.querySelector('[role=dialog]'), null, 'Escape closes the viewer even with an outer handler');
    assert.equal(outerClosed, 0, 'the outer dialog does not also receive the key');
  } finally { document.removeEventListener('keydown', swallow); await React.act(async () => root.unmount()); container.remove(); globalThis.fetch = fetch; }
});
