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
