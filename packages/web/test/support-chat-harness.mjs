// Shared setup for the mascot chat suites. Each test file owns one Node worker, so splitting the
// suites keeps the esbuild bundle + happy-dom + React footprint below the process ceiling.
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import assert from 'node:assert/strict';

const window = new Window({ url: 'http://localhost/app/' });
const document = window.document;
Object.assign(globalThis, { window, document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, localStorage: window.localStorage, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const bundle = await build({ stdin: { contents: "export {createRoot} from 'react-dom/client'; export {SupportMascot, default as Support} from './packages/web/src/modules/Support.jsx'; export {tutorialScripts} from './packages/web/src/modules/support-tutorial.mjs';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, SupportMascot, Support, tutorialScripts } = host.exports;

const response = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
const tick = () => new Promise(resolve => setTimeout(resolve, 10));
const waitFor = async (find, label, attempts = 60) => {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const found = find(); if (found) return found;
    await act(async () => { await tick(); });
  }
  assert.fail(`${label} never appeared`);
};
// Real-time wait for state driven by timers: wrapping every tick in act() while two notices are
// present balloons React work, so this path waits outside act and asserts after.
const waitReal = async (find, label, attempts = 250) => {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const found = find(); if (found) return found;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail(`${label} never appeared`);
};
const mount = async props => {
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  const render = async () => act(async () => root.render(React.createElement(SupportMascot, props)));
  await render();
  const unmount = async () => { await act(async () => root.unmount()); container.remove(); window.localStorage.clear(); };
  return { container, render, unmount };
};
const open = async container => {
  await act(async () => container.querySelector('.support-launcher').click());
  return waitFor(() => container.querySelector('#support-question-input'), 'chat composer');
};
const submit = async (container, question) => {
  const input = container.querySelector('#support-question-input');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(input, question);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await act(async () => input.closest('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
};
const ask = async (container, question, attempts = 60) => {
  await submit(container, question);
  return waitFor(() => container.querySelector('.support-transcript'), 'transcript', attempts);
};
const baseProps = (overrides = {}) => ({ userId: 'chat-user', profileName: 'Ronaldo Almeida', module: 'support', blocked: false, onOpenSupport: () => {}, context: 'primeiro', configEpoch: 0, ...overrides });
const mountSupport = async (settings, { clear = true } = {}) => {
  if (clear) window.localStorage.clear();
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(Support, { userId: 'test-user', preference: true, onToggle: () => {}, settings, onConfigChanged: () => {} })));
  const unmount = async ({ clear: purge = true } = {}) => { await act(async () => root.unmount()); container.remove(); if (purge) window.localStorage.clear(); };
  return { container, unmount };
};

export { React, act, window, document, SupportMascot, Support, tutorialScripts, response, tick, waitFor, waitReal, mount, open, submit, ask, baseProps, mountSupport };
