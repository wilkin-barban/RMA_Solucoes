import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { mergedCostEdit, mergedCostInput, parseBrlCents } from '../src/format.js';

/* Pieza 3: the money field used to corrupt its own editing. Typing digits without a comma
 * over a grouped value stranded malformed groupings on screen (`1.64`, `1.2347`), and every
 * reformatting dropped the caret at the end of the amount, so the next Backspace ate a digit
 * at the end instead of the one the operator was erasing. These tests pin the settled
 * contract: the reading on screen is always regrouped, Backspace/Delete remove exactly the
 * digit they aim at (a separator is never the digit), the caret stays over the digits being
 * edited, and what saves is what is shown. The deliberate readings stay: a dot the operator
 * is typing is undecided until the field is finished (H1), and decimals stay as typed. */

test('pieza 3: typing and deleting over a grouped whole always regroups it', () => {
  // Erasing one digit of a grouped whole: `1.640,00` loses its last whole digit.
  assert.equal(mergedCostInput('1.64,00', { inputType: 'deleteContentBackward', previous: '1.640,00' }), '164,00');
  // Typing without a comma over a grouped whole: the fraction was erased, digits keep coming.
  assert.equal(mergedCostInput('1.2347', { inputType: 'insertText', previous: '1.234' }), '12.347');
  // A digit typed into the middle of a grouped whole lands in a whole grouped around it.
  assert.equal(mergedCostInput('1.2934,56', { inputType: 'insertText', previous: '1.234,56' }), '12.934,56');
  // A digit erased from the middle of a million-scale whole regroups what remains.
  assert.equal(mergedCostInput('1.234.67,89', { inputType: 'deleteContentBackward', previous: '1.234.567,89' }), '123.467,89');
  // And what is shown is what saves.
  assert.equal(parseBrlCents('164,00'), 16400);
  assert.equal(parseBrlCents('12.347'), 1234700);
  assert.equal(parseBrlCents('12.934,56'), 1293456);
});

test('pieza 3: a dot the operator is typing stays undecided (H1 is not reopened)', () => {
  assert.equal(mergedCostInput('1.', { inputType: 'insertText', previous: '1', inserted: '.' }), '1.');
  assert.equal(mergedCostInput('1.5', { inputType: 'insertText', previous: '1.' }), '1.5');
  assert.equal(mergedCostInput('150.00', { inputType: 'insertText', previous: '150.0' }), '150.00');
  // Without the inserted character named, a typed dot still adds a dot — and does not regroup.
  assert.equal(mergedCostInput('1.234.', { inputType: 'insertText', previous: '1.234' }), '1.234.');
});

test('pieza 3: the caret stays over the digits being edited', () => {
  // Typing `9` after the `2` of `1.234,56`: the whole regroups and the caret stays after the 9.
  assert.deepEqual(
    mergedCostEdit('1.2934,56', { inputType: 'insertText', previous: '1.234,56', caret: 4, inserted: '9' }),
    { text: '12.934,56', caret: 4 });
  // Erasing the `4` of `1.640,00` from the middle: the caret stays where the 4 was.
  assert.deepEqual(
    mergedCostEdit('1.60,00', { inputType: 'deleteContentBackward', previous: '1.640,00', caret: 3 }),
    { text: '160,00', caret: 2 });
  // Typing the comma of `1234`: the caret lands after the comma of the grouped reading.
  assert.deepEqual(
    mergedCostEdit('1234,', { inputType: 'insertText', previous: '1234', caret: 5, inserted: ',' }),
    { text: '1.234,', caret: 6 });
  // An edit the reformatting leaves untouched keeps the browser's own caret.
  assert.deepEqual(
    mergedCostEdit('1.234,5', { inputType: 'insertText', previous: '1.234,', caret: 7, inserted: '5' }),
    { text: '1.234,5', caret: 7 });
});

test('pieza 3: Backspace and Delete over a separator remove the digit beside it, never two', () => {
  // Backspace over the grouping dot of `1.234,56` removes the `1` before it.
  assert.deepEqual(
    mergedCostEdit('1234,56', { inputType: 'deleteContentBackward', previous: '1.234,56', caret: 1 }),
    { text: '234,56', caret: 0 });
  // Delete over the same dot removes the `2` after it.
  assert.deepEqual(
    mergedCostEdit('1234,56', { inputType: 'deleteContentForward', previous: '1.234,56', caret: 1 }),
    { text: '134,56', caret: 1 });
  // Backspace over the decimal comma removes the last whole digit; the comma stays, and the
  // caret stays after it, where the operator was deleting.
  assert.deepEqual(
    mergedCostEdit('1.23456', { inputType: 'deleteContentBackward', previous: '1.234,56', caret: 5 }),
    { text: '123,56', caret: 4 });
  // Delete over the comma removes the first decimal; the comma stays, caret before it.
  assert.deepEqual(
    mergedCostEdit('1.23456', { inputType: 'deleteContentForward', previous: '1.234,56', caret: 5 }),
    { text: '1.234,6', caret: 5 });
  // An ordinary digit deletion is exactly one digit, as before.
  assert.deepEqual(
    mergedCostEdit('1.234,5', { inputType: 'deleteContentBackward', previous: '1.234,56', caret: 7 }),
    { text: '1.234,5', caret: 7 });
});

test('pieza 3: paste and emptying behave as the operator expects', () => {
  // A pasted dot-decimal is read at once, caret at the end of the amount it wrote.
  assert.deepEqual(
    mergedCostEdit('150.00', { inputType: 'insertFromPaste', previous: '1.640,00', caret: 6 }),
    { text: '150,00', caret: 6 });
  assert.equal(parseBrlCents('150,00'), 15000);
  // A pasted pt-BR reading stays itself.
  assert.deepEqual(
    mergedCostEdit('12.345,67', { inputType: 'insertFromPaste', previous: '', caret: 9 }),
    { text: '12.345,67', caret: 9 });
  // Emptying the field leaves it empty, and typing restarts the grouping from the digits.
  assert.deepEqual(
    mergedCostEdit('', { inputType: 'deleteContentBackward', previous: '1.640,00', caret: 0 }),
    { text: '', caret: 0 });
  assert.equal(mergedCostInput('9001', { inputType: 'insertText', previous: '900' }), '9.001');
});

/* The component itself, driven the way a browser drives it: the raw value and caret the
 * keystroke leaves behind, then the input event that reports it. */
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
    contents: "import { createRoot } from 'react-dom/client'; import { useState } from 'react'; import BrMoneyField from './packages/web/src/components/BrMoneyField.jsx'; export { createRoot, useState, BrMoneyField };",
    resolveDir: process.cwd(),
    sourcefile: 'money-field-entry.jsx',
    loader: 'jsx'
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const built = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, built, built.exports);
const { createRoot, useState, BrMoneyField } = built.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let index = 0; index < 6; index += 1) await act(async () => { await tick(); }); };

/** One browser edit: the field's content and caret after the keystroke, then its input event. */
const edit = async (input, raw, caret, inputType, insertedText = null) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, raw);
    input.setSelectionRange(caret, caret);
    const event = new window.Event('input', { bubbles: true });
    Object.defineProperties(event, {
      inputType: { value: inputType },
      data: { value: insertedText }
    });
    input.dispatchEvent(event);
    await tick();
  });
  await settle();
};

test('pieza 3: the shared field survives the exact sequence that corrupted it', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const Harness = () => {
    const [amount, setAmount] = useState('1.640,00');
    return React.createElement(BrMoneyField, { id: 'money', value: amount, onChange: setAmount });
  };
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(Harness)); await tick(); });
  await settle();
  const input = container.querySelector('#money');
  assert.equal(input.value, '1.640,00');

  // Backspace the last whole digit (the `0` before the comma): `164,00`, never `1.64,00`.
  await edit(input, '1.64,00', 4, 'deleteContentBackward');
  assert.equal(input.value, '164,00');
  assert.equal(input.selectionStart, 3);

  // Type a digit in the middle: the whole regroups and the caret stays after the digit.
  await edit(input, '1964,00', 2, 'insertText', '9');
  assert.equal(input.value, '1.964,00');
  assert.equal(input.selectionStart, 3);

  // Backspace over the grouping dot removes the digit before it, and nothing else.
  await edit(input, '1964,00', 1, 'deleteContentBackward');
  assert.equal(input.value, '964,00');
  assert.equal(input.selectionStart, 0);

  // Backspace over the comma removes the last whole digit; the amount is not merged.
  await edit(input, '96400', 3, 'deleteContentBackward');
  assert.equal(input.value, '96,00');
  assert.equal(input.selectionStart, 3);
  assert.equal(parseBrlCents(input.value), 9600);

  // Paste replaces the amount and is read at once; emptying leaves the field empty.
  await edit(input, '150.00', 6, 'insertFromPaste');
  assert.equal(input.value, '150,00');
  await edit(input, '', 0, 'deleteContentBackward');
  assert.equal(input.value, '');

  await act(async () => { root.unmount(); });
});
