import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const bundle = await build({ stdin: { contents: "export {createRoot} from 'react-dom/client'; export {BillingBreakdown} from './packages/web/src/modules/Overview.jsx';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);

test('billing breakdown retains its open and closed state on rerender', async () => {
  const window = new Window({ url: 'http://localhost/' });
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div'); document.body.append(container);
  const root = module.exports.createRoot(container);
  const render = total => React.createElement(module.exports.BillingBreakdown, { total, breakdown: { visits: [] } });
  try {
    await React.act(async () => root.render(render(0)));
    const details = container.querySelector('details');
    assert.equal(details.open, false);
    await React.act(async () => { details.open = true; details.dispatchEvent(new window.Event('toggle')); });
    await React.act(async () => root.render(render(1)));
    assert.equal(details.open, true);
    await React.act(async () => { details.open = false; details.dispatchEvent(new window.Event('toggle')); });
    await React.act(async () => root.render(render(2)));
    assert.equal(details.open, false);
  } finally { await React.act(async () => root.unmount()); container.remove(); }
});
