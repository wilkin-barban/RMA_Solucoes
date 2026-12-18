import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { mergedCostInput, parseBrlCents, settleCostInput } from '../src/format.js';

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
    contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; import {EntryAmount} from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries,EntryAmount};",
    resolveDir: process.cwd(),
    sourcefile: 'entry-amount-entry.jsx',
    loader: 'jsx'
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, Entries } = module.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let index = 0; index < 6; index += 1) await act(async () => { await tick(); }); };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const click = async element => { assert.ok(element); await act(async () => { element.click(); await tick(); }); };
const change = async (element, value) => {
  assert.ok(element);
  await act(async () => { element.value = value; element.dispatchEvent(new window.Event('change', { bubbles: true })); await tick(); });
};

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

const visit = { id: 'visit', date: '2026-12-08', start: '08:00', end: '17:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, equipmentIds: ['machine'] };
const shared = {
  clients: [{ id: 'client', name: 'Cliente' }],
  contracts: [{ id: 'contract', clientId: 'client', contractType: 'RETAINER_WITH_INCLUDED_VISITS', billingMode: 'RETAINER_WITH_INCLUDED_VISITS' }],
  visibleContracts: [{ id: 'contract' }],
  clientId: 'client',
  contractId: 'contract',
  month: '2026-12'
};

async function mount(handler) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); await tick(); });
  return { host, close: async () => { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; } };
}

const amountCell = host => host.querySelector('td.num');
// Intl formats BRL with a non-breaking space; normalize it so the assertions read the amount.
const amountText = host => amountCell(host).textContent.replace(/\u00a0/g, ' ');

async function openParts(host) {
  await settle();
  await click([...host.querySelectorAll('button')].find(button => button.textContent === 'Peças'));
  await settle();
  const panel = host.querySelector('.parts-panel');
  assert.ok(panel, 'the parts panel is open');
  return panel;
}

async function addPart(host, name) {
  const panel = host.querySelector('.parts-panel');
  const field = (label, tag = 'input') => [...panel.querySelectorAll('label')].find(node => node.textContent.trim().startsWith(label))?.querySelector(tag);
  const nameInput = field('Nome');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(nameInput, name);
    nameInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const cost = field('Custo (R$)');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(cost, '10,00');
    cost.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await change(field('Máquina', 'select'), 'machine');
  await act(async () => { panel.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
}

// The cost field is one small reading rule, so it is pinned here as a table: what one keystroke
// leaves on screen, what the submit settles, and the cents that are actually saved. A malformed
// amount must never be rewritten into a different amount: `1,2,3` used to lose its last digit and
// save R$ 1,20, and `1e3` used to lose its `e` and save R$ 13,00. Any such value has to stay as typed
// and be refused instead.
test('the cost field keeps ordinary pt-BR typing and refuses malformed amounts instead of rewriting them', () => {
  const rows = [
    // typing one keystroke at a time: regrouped, never invented, and a partial amount settles
    ['1', '1', 100],
    ['12', '12', 1200],
    ['1234', '1.234', 123400],
    ['12345', '12.345', 1234500],
    ['1,', '1,', 100],
    ['1,2', '1,2', 120],
    ['1.234,5', '1.234,5', 123450],
    [',', '0,', 0],
    ['0,5', '0,5', 50],
    // valid pasted amounts keep their pt-BR reading
    ['150,00', '150,00', 15000],
    ['1.234,56', '1.234,56', 123456],
    ['9.876,54', '9.876,54', 987654],
    // Without a complete insertion the dot is not decided in the field; settling reads it.
    ['150.00', '150.00', 15000],
    // presentation that cannot change the amount is read; nothing else is deleted
    ['R$ 150,00', '150,00', 15000],
    ['R$150,00', '150,00', 15000],
    ['1 234,5', '1.234,5', 123450],
    // malformed: kept exactly as typed and refused, never turned into another amount
    ['1e3', '1e3', null],
    ['1E3', '1E3', null],
    ['1e', '1e', null],
    ['12a', '12a', null],
    ['1_000', '1_000', null],
    ['1,2,3', '1,2,3', null],
    ['1,2,', '1,2,', null],
    ['1,20,30', '1,20,30', null],
    ['1.2.3', '1.2.3', null],
    ['12,345', '12,345', null],
    ['1,,20', '1,,20', null],
    ['.50', '.50', null],
    ['1.2.3', '1.2.3', null],
    ['-1', '-1', null]
  ];
  for (const [typed, shown, cents] of rows) {
    const field = mergedCostInput(typed);
    assert.equal(field, shown, `${JSON.stringify(typed)} stays readable in the field`);
    assert.equal(parseBrlCents(field), cents, `${JSON.stringify(typed)} reads as ${JSON.stringify(cents)}`);
  }
  // The exact regression: the digits after a second comma are not dropped and no other amount is saved.
  assert.equal(settleCostInput(mergedCostInput('1,2,3')), '1,2,3', 'a contradictory amount is not regrouped into 1,20');
  assert.notEqual(parseBrlCents(mergedCostInput('1,2,3')), 120, 'the trailing digit is not read as cents');
  // The second reported regression: the exponent is not deleted, so 1e3 is not read as 13.
  assert.equal(settleCostInput(mergedCostInput('1e3')), '1e3', 'the save path does not strip the e and resanitize');
  assert.notEqual(parseBrlCents(mergedCostInput('1e3')), 1300, '1e3 is not read as thirteen reais');
  // R3-001: a deletion from a grouped whole keeps every digit it still shows; a paste keeps its reading.
  assert.equal(mergedCostInput('1.23', { inputType: 'deleteContentBackward', previous: '1.234' }), '123', 'the field grouping is not a decimal break');
  assert.equal(mergedCostInput('1.23', { inputType: 'insertFromPaste', previous: '150,00' }), '1,23', 'a pasted dot-decimal keeps its reading');
});

test('a recalculation keeps the amount already on screen and reconciles it without a marker', async () => {
  let calculation = () => json({ amountCents: 80000 });
  let parts = [];
  const mounted = await mount(async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url.startsWith('/api/entries?')) return json([visit]);
    if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno' }]);
    if (url.startsWith('/api/closings')) return json([]);
    if (url === '/api/holidays') return json([]);
    if (url === '/api/parts?entryId=visit') return json(parts);
    if (/^\/api\/parts\/[^/]+\/photos$/.test(url) && method === 'GET') return json([]);
    if (url === '/api/parts' && method === 'POST') { parts = [...parts, { id: `part-${parts.length}` }]; return json(parts.at(-1), 201); }
    if (url.includes('/summary')) return json({});
    if (url.endsWith('/calculation')) return calculation();
    return json({});
  });
  try {
    await settle();
    assert.match(amountText(mounted.host), /R\$ 800,00/);

    const recalculation = deferred();
    calculation = () => recalculation.promise.then(body => json(body));
    await openParts(mounted.host);
    await addPart(mounted.host, 'Correia');
    await settle();

    assert.match(amountText(mounted.host), /R\$ 800,00/, 'the amount the operator was reading is still there');
    assert.doesNotMatch(amountText(mounted.host), /atualizando/i, 'no updating marker while the value is already known (1712J-H1)');
    assert.doesNotMatch(amountText(mounted.host), /…/, 'and no dots either');

    await act(async () => { recalculation.resolve({ amountCents: 95000 }); await tick(); });
    await settle();
    assert.match(amountText(mounted.host), /R\$ 950,00/, 'the number itself changes when the answer arrives');
    assert.doesNotMatch(amountText(mounted.host), /atualizando/i);
  } finally {
    await mounted.close();
  }
});

test('a failed recalculation keeps the last amount and shows the reason it could not be recalculated', async () => {
  let calculation = () => json({ amountCents: 80000 });
  let parts = [];
  const mounted = await mount(async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url.startsWith('/api/entries?')) return json([visit]);
    if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno' }]);
    if (url.startsWith('/api/closings')) return json([]);
    if (url === '/api/holidays') return json([]);
    if (url === '/api/parts?entryId=visit') return json(parts);
    if (/^\/api\/parts\/[^/]+\/photos$/.test(url) && method === 'GET') return json([]);
    if (url === '/api/parts' && method === 'POST') { parts = [...parts, { id: `part-${parts.length}` }]; return json(parts.at(-1), 201); }
    if (url.includes('/summary')) return json({});
    if (url.endsWith('/calculation')) return calculation();
    return json({});
  });
  try {
    await settle();
    assert.match(amountText(mounted.host), /R\$ 800,00/);

    calculation = () => json({ error: 'missing_rate_schedule', detail: 'Não há vigência de tarifas para 2026-12-08; cadastre uma vigência para essa data.' }, 409);
    await openParts(mounted.host);
    await addPart(mounted.host, 'Correia');
    await settle();

    const cell = amountCell(mounted.host);
    assert.match(cell.textContent.replace(/\u00a0/g, ' '), /R\$ 800,00/, 'the last known amount is not lost when the recalculation fails');
    assert.match(cell.textContent, /Não há vigência de tarifas para 2026-12-08/, cell.textContent);
    assert.ok([...cell.querySelectorAll('button')].some(button => /Recalcular/i.test(button.textContent + button.getAttribute('aria-label'))), 'the operator can retry');
  } finally {
    await mounted.close();
  }
});

test('a first calculation that fails shows the reason instead of an ellipsis', async () => {
  const mounted = await mount(async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url.startsWith('/api/entries?')) return json([visit]);
    if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno' }]);
    if (url.startsWith('/api/closings')) return json([]);
    if (url === '/api/holidays') return json([]);
    if (url.includes('/summary')) return json({});
    if (url.endsWith('/calculation')) return json({ error: 'missing_rate_schedule', detail: 'Não há vigência de tarifas para 2026-12-08; cadastre uma vigência para essa data.' }, 409);
    return json({});
  });
  try {
    await settle();
    const cell = amountCell(mounted.host);
    assert.doesNotMatch(cell.textContent, /…/, 'the ellipsis is replaced by the reason');
    assert.match(cell.textContent.replace(/\u00a0/g, ' '), /Não há vigência de tarifas para 2026-12-08/, cell.textContent);
    assert.ok([...cell.querySelectorAll('button')].some(button => /Recalcular/i.test(button.textContent + button.getAttribute('aria-label'))));
  } finally {
    await mounted.close();
  }
});

// R4-H02: reactivating a holiday re-prices the month, and the refreshed row came back as a new
// component showing "…" while its amount was recalculated. The last amount stays on screen until
// the server answers. 1712J-H1: it is no longer stamped «atualizando» meanwhile — the value
// reconciles silently, because after a save every row recalculates at once and on a busy server
// the stamp lasted seconds.
test('a recalculated amount keeps the last value on screen instead of dots', async () => {
  const { createRoot, EntryAmount } = module.exports;
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    calls.push(String(url));
    return new Response(JSON.stringify({ amountCents: 132000 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const first = document.createElement('div'); document.body.append(first);
  const rootFirst = createRoot(first);
  try {
    await React.act(async () => { rootFirst.render(React.createElement(EntryAmount, { id: 'entry-r4', refreshKey: 1 })); await new Promise(resolve => setTimeout(resolve, 20)); });
    assert.match(first.textContent, /R\$\s1\.320,00/, 'the first reading arrives');

    // The recalculated row mounts again while its request is still in flight.
    let release;
    globalThis.fetch = async () => new Promise(resolve => { release = () => resolve(new Response(JSON.stringify({ amountCents: 132000 }), { status: 200, headers: { 'content-type': 'application/json' } })); });
    const second = document.createElement('div'); document.body.append(second);
    const rootSecond = createRoot(second);
    try {
      await React.act(async () => { rootSecond.render(React.createElement(EntryAmount, { id: 'entry-r4', refreshKey: 2 })); await new Promise(resolve => setTimeout(resolve, 5)); });
      assert.doesNotMatch(second.textContent, /^…$/, 'never dots while the value is known');
      assert.match(second.textContent, /R\$\s1\.320,00/, 'the last amount is still readable');
      assert.doesNotMatch(second.textContent, /atualizando/, 'and no updating marker while it reconciles (1712J-H1)');
      await React.act(async () => { release(); await new Promise(resolve => setTimeout(resolve, 20)); });
      assert.match(second.textContent, /R\$\s1\.320,00/);
      assert.doesNotMatch(second.textContent, /atualizando/, 'the notice leaves once the answer arrives');
    } finally { await React.act(async () => rootSecond.unmount()); second.remove(); }
  } finally { await React.act(async () => rootFirst.unmount()); first.remove(); globalThis.fetch = original; }
});

// 1712J-H1: after a save, the just-saved row used to show "…" (it had no known amount yet) and
// every other row wore «atualizando» until its own recalculation landed — seconds on the busy
// production server, although the save itself had already calculated the final amount inside the
// write transaction and thrown it away. The save response now carries that amount, the form seeds
// it, and the saved row shows its final value at once even if its recalculation never lands. The
// preview deliberately answers a different amount below, so the value on the row can only have
// come from the save response.
test('a just-saved visit shows the amount from the save response at once, without dots or a marker', async () => {
  const savedVisit = { ...visit, id: 'saved-visit', date: '2026-12-09' };
  let entries = [visit];
  const hanging = deferred();
  const mounted = await mount(async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url.startsWith('/api/entries?')) return json(entries);
    if (url === '/api/entries/preview' && method === 'POST') return json({ normalMinutes: 540, extraMinutes: 0, specialMinutes: 0, totalMinutes: 540, amountCents: 43000, schedule: null, included: false, workedMinutes: 540 });
    if (url === '/api/entries' && method === 'POST') { entries = [visit, savedVisit]; return json({ ...savedVisit, amountCents: 44000 }, 201); }
    if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno' }]);
    if (url.startsWith('/api/closings')) return json([]);
    if (url === '/api/holidays') return json([]);
    if (url.includes('/summary')) return json({});
    if (url.endsWith('/calculation')) {
      if (url.includes('saved-visit')) return hanging.promise.then(() => json({ amountCents: 44000 }));
      return json({ amountCents: 80000 });
    }
    return json({});
  });
  try {
    await settle();
    assert.match(amountText(mounted.host), /R\$ 800,00/);
    const form = mounted.host.querySelector('form');
    assert.ok(form, 'the entry form is on screen');
    await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
    await settle();
    const cells = [...mounted.host.querySelectorAll('td.num')].map(cell => cell.textContent.replace(/\u00a0/g, ' '));
    assert.equal(cells.length, 2, `both visits are listed after the save, got: ${cells.join(' | ')}`);
    assert.ok(cells.some(text => /R\$ 440,00/.test(text)), `the saved row shows the amount from the save response, got: ${cells.join(' | ')}`);
    assert.ok(cells.some(text => /R\$ 800,00/.test(text)), 'the pre-existing row keeps its amount');
    assert.ok(!cells.some(text => /…/.test(text)), 'no row waits on dots');
    assert.ok(!cells.some(text => /atualizando/i.test(text)), 'no row wears the updating marker');
  } finally {
    await mounted.close();
  }
});
