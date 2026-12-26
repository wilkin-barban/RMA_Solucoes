import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { build } from 'esbuild';
import { Window } from 'happy-dom';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const { act } = React;

const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries};", resolveDir: process.cwd(), sourcefile: 'entries-equal-times.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, DialogProvider, Entries } = host.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await tick(); }); };
const wait = ms => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });
const type = (input, value) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new window.Event('input', { bubbles: true })); input.dispatchEvent(new window.Event('change', { bubbles: true })); };
const field = (node, label) => [...node.querySelectorAll('label')].find(item => item.textContent.trim().startsWith(label))?.querySelector('input');

const preview = (overrides = {}) => ({ normalMinutes: 60, extraMinutes: 0, specialMinutes: 0, totalMinutes: 60, amountCents: 20000, schedule: null, included: false, workedMinutes: 60, ...overrides });
// The refusal the API answers for an equal window (Fase 6, B9), word for word.
const equalRefusal = start => ({ error: 'equal_start_end', message: `O início e o fim da visita são o mesmo horário (${start}).`, detail: 'Uma visita com início igual ao fim não tem duração para calcular: corrija o horário de fim. Se o atendimento cruza a meia-noite, o fim é o horário do dia seguinte — por exemplo, início às 22:00 e fim às 02:00.' });

async function withScreen(run) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ method, url, body: options.body ? JSON.parse(options.body) : null });
    if (url === '/api/entries/preview') {
      const payload = JSON.parse(options.body);
      if (payload.attendance !== 'ABSENCE' && payload.start && payload.start === payload.end) {
        return new Response(JSON.stringify(equalRefusal(payload.start)), { status: 409, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify(preview()), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    const body = url.startsWith('/api/entries?') ? []
      : url.startsWith('/api/holidays') ? []
        : url.includes('/equipments') || url.startsWith('/api/closings') ? []
          : url.endsWith('/calculation') ? { amountCents: 12340 }
            : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const contracts = [{ id: 't', clientId: 'c' }];
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts, visibleContracts: contracts, clientId: 'c', contractId: 't', month: '2026-12' };
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); });
    await settle();
    await run(container, calls);
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
}

test('the preview of a visit whose end equals its start shows the refusal inline, with the server words', async () => {
  await withScreen(async node => {
    await act(async () => { type(field(node, 'Data'), '08/12/2026'); await tick(); });
    await act(async () => { type(field(node, 'Início'), '08:00'); await tick(); });
    await act(async () => { type(field(node, 'Fim'), '08:00'); await tick(); });
    await wait(500);
    await settle();
    assert.match(node.textContent, /O início e o fim da visita são o mesmo horário \(08:00\)/, 'the refusal names the equal time');
    assert.match(node.textContent, /cruza a meia-noite/, 'and the way out for a real night shift');
    assert.doesNotMatch(node.textContent, /Como este total foi calculado/, 'no calculation is shown for a refused window');
  });
});

test('saving a visit whose end equals its start is refused in the form and nothing is sent', async () => {
  await withScreen(async (node, calls) => {
    await act(async () => { type(field(node, 'Data'), '08/12/2026'); await tick(); });
    await act(async () => { type(field(node, 'Início'), '09:00'); await tick(); });
    await act(async () => { type(field(node, 'Fim'), '09:00'); await tick(); });
    await wait(500);
    await settle();
    const form = node.querySelector('form');
    await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
    await settle();
    const alert = [...node.querySelectorAll('[role="alert"]')].map(item => item.textContent).join(' ');
    assert.match(alert, /mesmo horário \(09:00\)/, 'the submit feedback names the equal time');
    assert.match(alert, /não foi salvo/, 'and says the visit was not saved');
    assert.equal(calls.filter(call => call.method === 'POST' && call.url === '/api/entries').length, 0, 'no create request left the panel');
  });
});
