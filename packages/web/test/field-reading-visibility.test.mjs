import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { Window } from 'happy-dom';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, {
  window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  Event: window.Event,
  Node: window.Node,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: fn => setTimeout(fn, 0),
  IS_REACT_ACT_ENVIRONMENT: true
});
const require = createRequire(import.meta.url);
const { act } = React;
const bundle = await build({
  stdin: {
    contents: `
      export { default as Parameters } from './packages/web/src/modules/Parameters.jsx';
      export { default as Entries } from './packages/web/src/modules/Entries.jsx';
      export { default as EntryWizard } from './packages/web/src/modules/wizards/EntryWizard.jsx';
      export { createRoot } from 'react-dom/client';
    `,
    resolveDir: process.cwd(),
    sourcefile: 'field-reading-public.jsx',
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
const { Parameters, Entries, EntryWizard, createRoot } = host.exports;

const LABEL = 'Leitura pt-BR';
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await tick(); }); };
const typeInto = async (input, value) => act(async () => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
  await tick();
});

test('rate vigência readings are labelled and visually separated from the editable control', () => {
  const clients = [{ id: 'c1', name: 'Padaria Central' }];
  const contracts = [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }];
  const html = renderToStaticMarkup(React.createElement(Parameters, { shared: { clients, contracts, clientId: 'c1', contractId: 'ct1', refreshScope() {} } }));
  const date = /<input class="field mt-1 tabular" type="text" inputMode="numeric" autoComplete="off" placeholder="DD\/MM\/AAAA" required="" value="(?<br>\d{2}\/\d{2}\/\d{4})"\/>/.exec(html);
  assert.ok(date, 'the vigência date field carries the pt-BR reading of its stored date (H05)');
  for (const time of ['08:00', '18:00', '22:00']) {
    assert.match(html, new RegExp(`<span class="field-reading field-reading-secondary"><span class="field-reading-label">Leitura pt-BR</span><span class="field-reading-value tabular">${time}</span></span>`), `${time} keeps its labelled reading`);
  }
  assert.equal((html.match(/class="field-reading"/g) ?? []).length, 0, 'no unlabelled reading remains in the vigência form');
});

test('visit readings are labelled and visually separated from the editable control', () => {
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts: [{ id: 't', clientId: 'c' }], clientId: 'c', contractId: 't', month: '2026-12', visibleContracts: [] };
  const html = renderToStaticMarkup(React.createElement(Entries, { shared }));
  // The visit date reads itself in day/month/year, like every other typed date (H05).
  const date = /<input id="entry-date" class="field mt-1 tabular" type="text" inputMode="numeric" autoComplete="off" placeholder="DD\/MM\/AAAA" required="" value="(?<br>\d{2}\/\d{2}\/\d{4})"\/>/.exec(html);
  assert.ok(date, 'the visit date field carries its own pt-BR reading');
  for (const time of ['08:00', '17:00']) {
    assert.match(html, new RegExp(`<span class="field-reading field-reading-secondary"><span class="field-reading-label">Leitura pt-BR</span><span class="field-reading-value tabular">${time}</span></span>`), `${time} keeps its labelled reading`);
  }
  assert.equal((html.match(/class="field-reading"/g) ?? []).length, 0, 'no unlabelled reading remains in the visit form');
});

test('the entry wizard labels its readings and drops a reading when the control is emptied or refused', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => new Response(JSON.stringify(url.startsWith('/api/equipments') ? [] : {}), { status: 200, headers: { 'content-type': 'application/json' } });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts: [{ id: 't', clientId: 'c' }], clientId: 'c', contractId: 't', selectScope() {}, setMonth() {}, refreshData() {} };
  try {
    await act(async () => { root.render(React.createElement(EntryWizard, { shared, onClose() {}, onSuccess() {}, onClientWizard() {} })); });
    await settle();
    const next = [...container.querySelectorAll('button')].find(button => button.textContent.trim() === 'Próximo');
    assert.ok(next, 'the wizard offers its first step');
    await act(async () => { next.click(); await tick(); });

    const readings = [...container.querySelectorAll('.field-reading')];
    assert.equal(readings.length, 2, 'the wizard shows the start and end readings; the date reads itself');
    for (const reading of readings) {
      assert.ok(reading.classList.contains('field-reading-secondary'), 'the wizard reading uses the secondary treatment');
      assert.equal(reading.querySelector('.field-reading-label')?.textContent, LABEL, 'every wizard reading carries the label');
      assert.match(reading.querySelector('.field-reading-value')?.textContent ?? '', /^\d{2}(:\d{2}|\/\d{2}\/\d{4})$/, 'the value stays the pt-BR reading');
    }

    const date = container.querySelector('#wizard-entry-date');
    await typeInto(date, '');
    assert.equal(date.closest('label').querySelector('.field-reading'), null, 'an emptied date shows no reading');
    await typeInto(date, '29/02/2026');
    await act(async () => { date.dispatchEvent(new window.Event('focusout', { bubbles: true })); await tick(); });
    assert.equal(date.value, '29/02/2026', 'the typed text stays visible while it is refused');
    assert.match(date.closest('label').textContent, /não existe no calendário/, 'a refused date is named where it was typed');

    const start = container.querySelector('input[type=time]');
    await typeInto(start, '24:00');
    assert.equal(start.closest('label').querySelector('.field-reading'), null, 'a refused time shows no reading');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
  }
});
