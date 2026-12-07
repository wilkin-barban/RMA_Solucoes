import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

// H18/H19/H21: the photo panel must say exactly why a repeated image was refused, deleting a
// photo must ask before removing evidence (the part deletion already does), and the cost field of
// the part edit screen must read in the same pt-BR format the card shows.
const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url), React = require('react'), { act } = React;
const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries};", resolveDir: process.cwd(), sourcefile: 'part-photos-duplicate-test.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, Entries } = module.exports;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let index = 0; index < 4; index += 1) await tick(); };
const shared = { contractId: 'contract', clientId: 'client', month: '2026-02', clients: [{ id: 'client', name: 'Cliente' }], contracts: [{ id: 'contract', clientId: 'client' }], visibleContracts: [], setClientId() {}, setContractId() {}, setMonth() {} };
const png = (name = 'antes.png') => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });
const part = costCents => ({ id: 'part', name: 'Correia', equipmentId: 'machine', costCents, notes: '', photos: 1 });

/** One visit, one part with one BEFORE photo; the handler decides how the server answers. */
function base({ costCents = 15000, photos = [{ id: 'photo-1', kind: 'BEFORE' }], answer }) {
  return async (url, options = {}) => {
    const method = options.method ?? 'GET';
    const reply = answer ? await answer(url, options, method) : undefined;
    if (reply) return reply;
    if (url.startsWith('/api/entries?')) return json([{ id: 'entry', date: '2026-02-03', attendance: 'BILLED', equipmentIds: ['machine'] }]);
    if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno' }]);
    if (url.startsWith('/api/closings')) return json([]);
    if (url.startsWith('/api/holidays')) return json([]);
    if (url === '/api/parts?entryId=entry') return json([part(costCents)]);
    if (url === '/api/parts/part/photos' && method === 'GET') return json(photos);
    if (url.startsWith('/api/parts/part/photos/') && method === 'GET') return new Response(new Blob(['photo']));
    if (url.startsWith('/api/parts/part/photos/') && method === 'DELETE') return new Response(null, { status: 204 });
    if (url.endsWith('/calculation')) return json({ amountCents: 0 });
    return json({});
  };
}

async function mount(handler) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); await settle(); });
  const open = [...host.querySelectorAll('button')].find(button => button.textContent === 'Peças');
  assert.ok(open, 'the visit exposes its parts panel');
  await act(async () => { open.click(); await settle(); });
  const button = text => [...host.querySelectorAll('button')].find(node => node.textContent.trim() === text);
  return {
    host, button,
    async click(node) { await act(async () => { node.click(); await settle(); }); },
    dialog: () => host.querySelector('[role=dialog]'),
    async close() { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; }
  };
}

test('a repeated image is refused with the specific reason the server gave', async () => {
  const message = 'Esta foto já está na coluna Antes. Exclua a foto repetida ou escolha outra imagem.';
  let uploads = 0;
  const session = await mount(base({ answer: (url, options, method) => {
    if (url === '/api/parts/part/photos' && method === 'POST') { uploads += 1; return json({ error: 'photo_duplicate', kind: 'BEFORE', message }, 409); }
    return undefined;
  } }));
  try {
    const input = session.host.querySelectorAll('input[type=file]')[0];
    Object.defineProperty(input, 'files', { value: [png()], configurable: true });
    await act(async () => { input.dispatchEvent(new window.Event('change', { bubbles: true })); await settle(); });
    assert.equal(uploads, 1, 'the upload was attempted');
    const alert = session.host.querySelector('[role=alert]');
    assert.ok(alert, 'the refusal is visible');
    assert.equal(alert.textContent.trim(), message, 'the panel repeats the actionable message, not a generic one');
    assert.match(session.host.textContent, /Antes · 1\/5/, 'a refused duplicate never advances the count');
  } finally { await session.close(); }
});

test('deleting a photo asks for confirmation before removing the evidence', async () => {
  const deletes = [];
  const session = await mount(base({ answer: (url, options, method) => {
    if (url.startsWith('/api/parts/part/photos/') && method === 'DELETE') { deletes.push(url); return new Response(null, { status: 204 }); }
    return undefined;
  } }));
  try {
    const remove = session.button('Excluir antes');
    assert.ok(remove, 'the photo can be removed');
    await session.click(remove);
    assert.equal(deletes.length, 0, 'the photo is not removed before the operator confirms');
    const dialog = session.dialog();
    assert.ok(dialog, 'a confirmation is shown');
    assert.match(dialog.textContent, /foto antes/i, 'the confirmation names the side');
    assert.match(dialog.textContent, /Correia/, 'the confirmation names the part');
    assert.match(dialog.textContent, /Excluir foto/, 'the confirmation has its own title');
    await session.click([...dialog.querySelectorAll('button')].find(node => node.textContent === 'Cancelar'));
    assert.equal(session.dialog(), null, 'cancelling closes the confirmation');
    assert.equal(deletes.length, 0, 'cancelling removes nothing');
    assert.match(session.host.textContent, /Antes · 1\/5/, 'the photo is still there after cancelling');

    await session.click(session.button('Excluir antes'));
    const confirming = session.dialog();
    assert.ok(confirming);
    await session.click([...confirming.querySelectorAll('button')].find(node => node.textContent === 'Confirmar'));
    assert.equal(deletes.length, 1, 'confirming removes exactly one photo');
    assert.equal(session.dialog(), null, 'the confirmation closes after confirming');
  } finally { await session.close(); }
});

test('the part edit field shows the cost in pt-BR and submits the same numeric value', async () => {
  const bodies = [];
  const session = await mount(base({ costCents: 15000, answer: (url, options, method) => {
    if (url === '/api/parts/part' && method === 'PUT') { bodies.push(JSON.parse(options.body)); return json(part(15000)); }
    return undefined;
  } }));
  try {
    assert.match(session.host.textContent, /R\$\s*150,00/, 'the card shows the cost in pt-BR');
    await session.click(session.button('Editar peça'));
    const cost = [...session.host.querySelectorAll('label')].find(label => /Custo \(R\$\)/.test(label.textContent))?.querySelector('input');
    assert.ok(cost, 'the edit form has the cost field');
    assert.equal(cost.value, '150,00', 'the edit field reads in the same pt-BR format as the card');
    assert.doesNotMatch(cost.value, /\./, 'no decimal point leaks into the pt-BR field');

    const form = cost.closest('form');
    await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await settle(); });
    assert.equal(bodies.length, 1, 'saving sends the update');
    assert.equal(bodies[0].costCents, 15000, 'the same numeric amount is submitted');
  } finally { await session.close(); }
});

test('the cost field accepts a pt-BR amount typed back by the operator', async () => {
  const bodies = [];
  const session = await mount(base({ costCents: 123456, answer: (url, options, method) => {
    if (url === '/api/parts/part' && method === 'PUT') { bodies.push(JSON.parse(options.body)); return json(part(987654)); }
    return undefined;
  } }));
  try {
    await session.click(session.button('Editar peça'));
    const cost = [...session.host.querySelectorAll('label')].find(label => /Custo \(R\$\)/.test(label.textContent))?.querySelector('input');
    assert.equal(cost.value, '1.234,56', 'thousands and decimals follow pt-BR');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(cost, '9.876,54');
      cost.dispatchEvent(new window.Event('input', { bubbles: true }));
      await settle();
    });
    const form = cost.closest('form');
    await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await settle(); });
    assert.equal(bodies.length, 1, 'the edited amount is submitted');
    assert.equal(bodies[0].costCents, 987654, 'the pt-BR amount becomes the same cents value');
  } finally { await session.close(); }
});

test('an amount the operator cannot mean is refused locally and nothing is sent', async () => {
  const puts = [];
  const session = await mount(base({ costCents: 15000, answer: (url, options, method) => {
    if (url === '/api/parts/part' && method === 'PUT') { puts.push(JSON.parse(options.body)); return json(part(15000)); }
    return undefined;
  } }));
  const costField = () => session.host.querySelector('form[aria-label="Editar peça"] input[inputmode=decimal]');
  const type = async value => {
    const cost = costField();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(cost, value);
      cost.dispatchEvent(new window.Event('input', { bubbles: true }));
      await settle();
    });
    return cost;
  };
  const submit = async () => { await act(async () => { costField().closest('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await settle(); }); };
  try {
    await session.click(session.button('Editar peça'));
    assert.ok(costField(), 'the edit form is the one under test');

    // An empty or non-numeric amount never leaves the panel.
    await type('');
    await submit();
    assert.equal(puts.length, 0, 'an empty field is refused before any request');
    assert.match(session.host.textContent, /Informe um custo válido/, 'the limit message still explains what is accepted');

    // A third decimal is kept, not silently dropped (R2-002): the field shows exactly what the
    // operator typed and the submit refuses it with the cost message instead of saving another
    // amount. Truncating it here used to turn 12,345 into 12,34 and send 1234 with no warning.
    await type('12,345');
    assert.equal(costField().value, '12,345', 'the field keeps the amount the operator typed');
    const before = puts.length;
    await submit();
    assert.equal(puts.length, before, 'an amount with a third decimal is refused before any request');
    assert.match(session.host.textContent, /Informe um custo válido/, 'the refusal names the accepted amount');
    assert.equal(costField().value, '12,345', 'the rejected value stays visible for correction');

    // The amount that is valid still saves exactly the cents the field shows.
    await type('12,34');
    assert.equal(costField().value, '12,34', 'two decimals stay as typed');
    await submit();
    assert.equal(puts.length, before + 1, 'the amount on screen is the amount saved');
    assert.equal(puts[puts.length - 1].costCents, 1234, 'the pt-BR reading becomes the same cents value');

    // Thousands grouping is still read as reais, never as a decimal break.
    await session.click(session.button('Editar peça'));
    await type('12345');
    assert.equal(costField().value, '12.345', 'digits are regrouped as thousands');
    await submit();
    assert.equal(puts.length, before + 2, 'the grouped amount is submitted');
    assert.equal(puts[puts.length - 1].costCents, 1234500, '12.345 reads as twelve thousand reais');

    await session.click(session.button('Editar peça'));
    await type('-1');
    await submit();
    assert.equal(puts.length, before + 2, 'a negative amount never reaches the API');
    assert.match(session.host.textContent, /Informe um custo válido/);
    assert.equal(costField().value, '-1', 'the operator can see and correct the rejected value');
    assert.doesNotMatch(JSON.stringify(puts), /null|NaN/, 'no meaningless amount reaches the API');
  } finally { await session.close(); }
});

// A malformed amount must not be silently rewritten. `1,2,3` used to be cut down to `1,2`, settled
// to `1,20` and saved as R$ 1,20: the trailing digit vanished and the rest changed meaning. The
// field now keeps every character typed and the submit refuses the amount, while ordinary pt-BR
// typing and a valid pasted amount still reach the API as the same cents.
test('a malformed amount is refused instead of being reinterpreted and saved', async () => {
  const puts = [];
  const session = await mount(base({ costCents: 15000, answer: (url, options, method) => {
    if (url === '/api/parts/part' && method === 'PUT') { puts.push(JSON.parse(options.body)); return json(part(15000)); }
    return undefined;
  } }));
  const costField = () => session.host.querySelector('form[aria-label="Editar peça"] input[inputmode=decimal]');
  const type = async value => {
    const cost = costField();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(cost, value);
      cost.dispatchEvent(new window.Event('input', { bubbles: true }));
      await settle();
    });
  };
  const submit = async () => { await act(async () => { costField().closest('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await settle(); }); };
  const alertText = () => session.host.querySelector('[role=alert]')?.textContent ?? '';
  try {
    await session.click(session.button('Editar peça'));
    assert.ok(costField(), 'the edit form is the one under test');
    // One keystroke at a time: 1 → 1, → 1,2 → 1,2, → 1,2,3.
    for (const step of ['1', '1,', '1,2', '1,2,', '1,2,3']) await type(step);
    const typed = costField().value;
    await submit();
    assert.equal(puts.length, 0, `a malformed amount is never submitted (it saved ${JSON.stringify(puts)})`);
    assert.equal(typed, '1,2,3', 'the extra separator is kept instead of losing the digits after it');
    assert.doesNotMatch(JSON.stringify(puts), /120/, 'the trailing digit is not read as cents');
    assert.match(alertText(), /1,2,3/, 'the refusal names the amount that was refused');
    assert.match(alertText(), /Informe um custo válido/, 'the refusal still says what is accepted');

    // The same contradiction pasted as one value is refused the same way.
    await type('1,20,30');
    const pasted = costField().value;
    await submit();
    assert.equal(puts.length, 0, `the pasted malformed amount is refused too (it saved ${JSON.stringify(puts)})`);
    assert.equal(pasted, '1,20,30', 'a pasted contradiction is kept as pasted');
    assert.match(alertText(), /1,20,30/, 'the pasted amount is quoted back too');

    // A third decimal is still refused, not rounded (the earlier rule stays intact).
    await type('12,345');
    await submit();
    assert.equal(puts.length, 0, 'a third decimal is never rounded into another amount');
    assert.equal(costField().value, '12,345', 'the third decimal stays visible');

    // An amount that reads fine but passes the limit is refused for the limit, not for its format.
    await type('1234567,89');
    await submit();
    assert.equal(puts.length, 0, 'an amount above the limit is never submitted');
    assert.match(alertText(), /passa do limite/, 'the refusal names the real reason');

    // Normal pt-BR typing is untouched: digits regroup, one decimal is kept, and the amount that is
    // on screen is the amount saved.
    await session.click(session.button('Editar peça'));
    await type('1234');
    assert.equal(costField().value, '1.234', 'whole digits are still regrouped as thousands');
    await type('1.234,5');
    assert.equal(costField().value, '1.234,5', 'one decimal is kept while typing');
    await submit();
    assert.equal(puts.length, 1, 'the valid amount is submitted');
    assert.equal(puts[0].costCents, 123450, '1.234,5 still reads as 1234,50');

    // A valid amount pasted with dots and a comma keeps its pt-BR reading.
    await session.click(session.button('Editar peça'));
    await type('9.876,54');
    assert.equal(costField().value, '9.876,54', 'a pasted pt-BR amount is kept');
    await submit();
    assert.equal(puts.length, 2, 'the pasted amount is submitted');
    assert.equal(puts[1].costCents, 987654, '9.876,54 still reads as 9876,54');
  } finally { await session.close(); }
});

// The field must not delete the characters it cannot read: `1e3` lost its `e` and became `13`, so
// one thousand reais was saved as thirteen. Text that is not a pt-BR amount now stays exactly as
// typed and the submit refuses it, quoting the value back and writing nothing.
test('an amount written in another notation is refused instead of being stripped into another amount', async () => {
  const puts = [];
  const session = await mount(base({ costCents: 15000, answer: (url, options, method) => {
    if (url === '/api/parts/part' && method === 'PUT') { puts.push(JSON.parse(options.body)); return json(part(15000)); }
    return undefined;
  } }));
  const costField = () => session.host.querySelector('form[aria-label="Editar peça"] input[inputmode=decimal]');
  const type = async value => {
    const cost = costField();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(cost, value);
      cost.dispatchEvent(new window.Event('input', { bubbles: true }));
      await settle();
    });
  };
  const submit = async () => { await act(async () => { costField().closest('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await settle(); }); };
  const alertText = () => session.host.querySelector('[role=alert]')?.textContent ?? '';
  try {
    await session.click(session.button('Editar peça'));
    assert.ok(costField(), 'the edit form is the one under test');

    // The reported case: `1e3` is one thousand, not thirteen.
    await type('1e3');
    const shown = costField().value;
    await submit();
    assert.equal(puts.length, 0, `text in another notation is never submitted (it saved ${JSON.stringify(puts)})`);
    assert.equal(shown, '1e3', 'the exponent is kept as typed instead of losing the e and becoming 13');
    assert.match(alertText(), /1e3/, 'the refusal quotes the value that was not read');
    assert.match(alertText(), /Informe um custo válido/, 'the refusal still says what is accepted');
    assert.doesNotMatch(JSON.stringify(puts), /1300|13000/, 'neither 13,00 nor 130,00 is saved');

    // A letter after digits must not be dropped either: it used to leave a plain number behind.
    await type('12a');
    const lettered = costField().value;
    await submit();
    assert.equal(puts.length, 0, 'a value with a stray letter is refused too');
    assert.equal(lettered, '12a', 'the stray letter stays visible');

    // Presentation that cannot change the amount still reads as the amount: the currency marker the
    // card prints and pt-BR space grouping.
    await type('R$ 150,00');
    assert.equal(costField().value, '150,00', 'a pasted currency marker is presentation, not an amount');
    await submit();
    assert.equal(puts.length, 1, 'the amount behind the marker is submitted');
    assert.equal(puts[0].costCents, 15000, 'R$ 150,00 reads as 15000 cents');

    await session.click(session.button('Editar peça'));
    await type('1 234,5');
    assert.equal(costField().value, '1.234,5', 'a space between digit groups is a thousands separator');
    await submit();
    assert.equal(puts.length, 2, 'the space-grouped amount is submitted');
    assert.equal(puts[1].costCents, 123450, '1 234,5 reads as 1234,50');

    // The save path itself must reject, not resanitize: the refused value is still on screen and
    // blocking, and the next clean amount is the only one that writes.
    await session.click(session.button('Editar peça'));
    await type('1e3');
    await submit();
    assert.equal(puts.length, 2, 'the same refused notation still writes nothing on a second submit');
    assert.equal(costField().value, '1e3', 'the refused text is left on screen for correction');
    await type('1.000,00');
    await submit();
    assert.equal(puts.length, 3, 'only the readable amount is saved');
    assert.equal(puts[2].costCents, 100000, '1.000,00 reads as 100000 cents');
  } finally { await session.close(); }
});

// R3-001: the field groups the whole digits as it is typed, so a Backspace inside that grouping must
// not turn the grouping dot into a decimal break: deleting the last digit of `1.234` used to leave
// `1.23`, which the dot-decimal reading saved as R$ 1,23 instead of the intended R$ 123,00. The
// reading follows the native event — a deletion from a whole the field already showed grouped keeps
// every digit it still shows, while a paste keeps the dot-decimal reading it always had.
test('deleting a digit of an automatically grouped cost keeps the amount the operator meant', async () => {
  const puts = [];
  const session = await mount(base({ costCents: 15000, answer: (url, options, method) => {
    if (url === '/api/parts/part' && method === 'PUT') { puts.push(JSON.parse(options.body)); return json(part(15000)); }
    return undefined;
  } }));
  const costField = () => session.host.querySelector('form[aria-label="Editar peça"] input[inputmode=decimal]');
  // The browser sets the raw value first and the event names the keystroke behind it: that keystroke
  // is the only evidence this reading uses, so a paste and a deletion stay distinguishable.
  const key = async (inputType, value) => {
    const cost = costField();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(cost, value);
      cost.dispatchEvent(new window.InputEvent('input', { bubbles: true, inputType, data: inputType.startsWith('insert') ? value : null }));
      await settle();
    });
    return costField().value;
  };
  const type = digits => key('insertText', `${costField().value}${digits}`);
  const paste = value => key('insertFromPaste', value);
  const backspace = () => key('deleteContentBackward', costField().value.slice(0, -1));
  const clear = () => key('deleteContentBackward', '');
  const submit = async () => { await act(async () => { costField().closest('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await settle(); }); };
  try {
    await session.click(session.button('Editar peça'));
    await clear();
    assert.equal(await type('1234'), '1.234', 'the typed digits are grouped as the operator types');
    assert.equal(await backspace(), '123', 'deleting the last digit leaves the digits, not a decimal break');
    await submit();
    assert.equal(puts[0].costCents, 12300, 'Backspace on 1.234 saves R$ 123,00, never R$ 1,23');

    // A longer amount and a digit removed from the middle keep the same reading, so the fix is not
    // just "the last character".
    await session.click(session.button('Editar peça'));
    await clear();
    assert.equal(await type('12345'), '12.345');
    assert.equal(await backspace(), '1.234', 'the remaining digits keep their thousands grouping');
    await submit();
    assert.equal(puts[1].costCents, 123400, '12.345 minus its last digit is R$ 1.234,00');
    await session.click(session.button('Editar peça'));
    await clear();
    await type('1234567');
    assert.equal(costField().value, '1.234.567');
    await key('deleteContentBackward', '1.234.67');
    assert.equal(costField().value, '123.467', 'deleting the fourth digit groups the remaining digits');
    await submit();
    assert.equal(puts[2].costCents, 12346700, 'a deleted digit never becomes a decimal break');

    // A paste is not a deletion: the dot-decimal amounts that already worked keep their reading.
    await session.click(session.button('Editar peça'));
    assert.equal(costField().value, '150,00', 'the field starts from the stored amount');
    assert.equal(await paste('150.00'), '150,00', 'a pasted dot-decimal amount still reads as 150,00');
    await submit();
    assert.equal(puts[3].costCents, 15000, 'the pasted amount is unchanged, in cents and on screen');
    await session.click(session.button('Editar peça'));
    assert.equal(await paste('9.876,54'), '9.876,54', 'a pasted pt-BR amount is kept as pasted');
    await submit();
    assert.equal(puts.length, 5, 'only the five amounts on screen were submitted');
    assert.equal(puts[4].costCents, 987654, '9.876,54 still reads as 987654 cents');
  } finally { await session.close(); }
});
