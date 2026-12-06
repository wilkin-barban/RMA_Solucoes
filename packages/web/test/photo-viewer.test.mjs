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
