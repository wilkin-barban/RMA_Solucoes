import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { build } from 'esbuild';
import { Window } from 'happy-dom';

// H05: the rate date is read as a Portuguese day/month/year date, whatever the browser locale does
// with its own date control. The native control reads 01/12/2026 as January 12 under an American
// locale; this field must always read it as 1 December.
const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const { act } = React;

const bundle = await build({
  stdin: {
    contents: `
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import RateFields from './packages/web/src/modules/parameters/RateFields.jsx';
import { blankRate } from './packages/web/src/modules/parameters/forms.js';
import { dateInputBR, maskDateBR, parseDateBR } from './packages/web/src/format.js';
function Harness({ initial = '2026-03-05' }) {
  const [value, setValue] = useState({ ...blankRate(), effectiveFrom: initial });
  return <><RateFields value={value} onChange={(key, next) => setValue(previous => ({ ...previous, [key]: next }))} /><output data-testid="from">{value.effectiveFrom}</output><output data-testid="to">{value.effectiveTo}</output></>;
}
export { Harness, createRoot, dateInputBR, maskDateBR, parseDateBR };
`,
    resolveDir: process.cwd(),
    sourcefile: 'rate-date-field.jsx',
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
const { Harness, createRoot, dateInputBR, maskDateBR, parseDateBR } = host.exports;

const type = (input, value) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new window.Event('input', { bubbles: true })); input.dispatchEvent(new window.Event('change', { bubbles: true })); };
const field = (node, label) => [...node.querySelectorAll('label')].find(item => item.textContent.trim().startsWith(label))?.querySelector('input');

async function withForm(initial, run) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(React.createElement(Harness, { initial })); });
    await run(container);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
}

test('the rate start date reads a typed 01/12/2026 as 1 December, never as 12 January', async () => {
  await withForm('2026-03-05', async container => {
    const input = field(container, 'Vigente desde');
    assert.equal(input.type, 'text', 'the field must not hand the reading to the browser locale');
    assert.equal(input.value, '05/03/2026', 'a stored date is shown in the Brazilian order');
    await act(async () => type(input, '01/12/2026'));
    assert.equal(container.querySelector('[data-testid=from]').textContent, '2026-12-01');
  });
});

test('digits typed without separators land in the day/month/year mask', async () => {
  await withForm('2026-03-05', async container => {
    const input = field(container, 'Vigente desde');
    await act(async () => type(input, '01122026'));
    assert.equal(input.value, '01/12/2026');
    assert.equal(container.querySelector('[data-testid=from]').textContent, '2026-12-01');
  });
});

test('an impossible day is refused, named and never stored', async () => {
  await withForm('2026-03-05', async container => {
    const input = field(container, 'Vigente desde');
    await act(async () => {
      type(input, '31/02/2026');
      input.dispatchEvent(new window.Event('focusout', { bubbles: true }));
    });
    assert.equal(container.querySelector('[data-testid=from]').textContent, '');
    assert.match(container.textContent, /31\/02\/2026/);
    assert.match(container.textContent, /DD\/MM\/AAAA/);
  });
});

test('the optional end date follows the same reading', async () => {
  await withForm('2026-03-05', async container => {
    const input = field(container, 'Válida até');
    await act(async () => type(input, '30/06/2026'));
    assert.equal(container.querySelector('[data-testid=to]').textContent, '2026-06-30');
  });
});

test('date helpers read and print the Brazilian order', () => {
  assert.equal(maskDateBR('01122026'), '01/12/2026');
  assert.equal(maskDateBR('01/12/2026'), '01/12/2026');
  assert.equal(maskDateBR('0112'), '01/12');
  assert.equal(parseDateBR('01/12/2026'), '2026-12-01');
  assert.equal(parseDateBR('1/12/2026'), '2026-12-01');
  assert.equal(parseDateBR('12/01/2026'), '2026-01-12', 'the first number is always the day');
  assert.equal(parseDateBR('31/02/2026'), '', 'an impossible day has no date');
  assert.equal(parseDateBR('31/12/2026'), '2026-12-31');
  assert.equal(parseDateBR('01/12/26'), '', 'a two-digit year is not accepted');
  assert.equal(parseDateBR('2026-12-01'), '', 'an ISO value is not a pt-BR reading');
  assert.equal(parseDateBR(''), '');
  assert.equal(dateInputBR('2026-12-01'), '01/12/2026');
  assert.equal(dateInputBR(''), '');
});
