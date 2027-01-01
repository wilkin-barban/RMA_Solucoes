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

const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries};", resolveDir: process.cwd(), sourcefile: 'date-input.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, DialogProvider, Entries } = host.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await tick(); }); };
// The field is a day/month/year text input: an ISO value is translated to the reading the operator
// would type, so each test keeps expressing dates as the stored value it expects.
const brl = value => (value ? value.split('-').reverse().join('/') : '');
const typeInto = async (input, value) => act(async () => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, brl(value));
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
  await tick();
});
const blur = async input => act(async () => {
  input.dispatchEvent(new window.Event('focusout', { bubbles: true }));
  await tick();
});
const submitOf = async node => act(async () => {
  node.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
});
const messages = node => [...node.querySelectorAll('[role="status"]')].map(item => item.textContent.trim()).filter(Boolean).join(' | ');
const dateField = node => {
  const field = node.querySelector('form #entry-date');
  assert.ok(field, 'the entry form exposes its date field');
  return field;
};

async function withScreen(run, entries = [], month = '2026-12') {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ url, method, body: options.body ? JSON.parse(options.body) : undefined });
    const body = url.startsWith('/api/entries?') ? entries
      : url === '/api/entries/preview' ? { normalMinutes: 540, extraMinutes: 0, specialMinutes: 0, totalMinutes: 540, amountCents: 0, schedule: null, included: false, workedMinutes: 540 }
        : url.startsWith('/api/holidays') || url.includes('/equipments') || url.startsWith('/api/closings') ? []
          : url.endsWith('/calculation') ? { amountCents: 0 }
            : url === '/api/entries' ? { id: 'created' }
              : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const contracts = [{ id: 't', clientId: 'c' }];
  const shared = { clients: [{ id: 'c', name: 'Cliente' }], contracts, visibleContracts: contracts, clientId: 'c', contractId: 't', month };
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); });
    await settle();
    await run(container, calls);
  } finally { await act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
}

test('a damaged year segment cannot replace an already valid date', async () => {
  await withScreen(async node => {
    const date = dateField(node);
    await typeInto(date, '2026-12-03');
    await blur(date);
    assert.equal(date.value, '03/12/2026', 'a valid date is the starting point');

    // Chromium: a click ~8 px from the left edge leaves the date segments sharing the keystrokes,
    // so typing 2027 over 2026-12-03 ends with 0007-02-02.
    await typeInto(date, '0007-02-02');
    await blur(date);

    assert.equal(date.value, '03/12/2026', 'the already valid date is kept instead of a damaged year');
    const text = messages(node);
    assert.match(text, /0007/, 'the message names the refused year');
    assert.match(text, /2000 a 2100/, 'the message states the accepted year window');
    assert.match(text, /03\/12\/2026/, 'the message states the date that was kept');
  });
});

test('a damaged date is never saved and the saved value is the one on screen', async () => {
  await withScreen(async (node, calls) => {
    const date = dateField(node);
    await typeInto(date, '2026-12-03');
    await blur(date);

    await typeInto(date, '0007-02-02');
    // Submit without leaving the field: the guard cannot rely on blur alone.
    await submitOf(node);

    const posts = () => calls.filter(call => call.url === '/api/entries' && call.method === 'POST');
    assert.equal(posts().length, 0, 'no request carries the damaged date');
    assert.equal(date.value, '03/12/2026', 'the field shows the date that will be saved');
    assert.match(messages(node), /não foi aceita/);

    await submitOf(node);
    assert.equal(posts().length, 1);
    assert.equal(posts()[0].body.date, '2026-12-03', 'the saved date is the value the operator sees');
  });
});

test('typing a full valid date, including an intended year change, still works', async () => {
  await withScreen(async node => {
    const date = dateField(node);
    await typeInto(date, '2026-12-03');
    await blur(date);

    // The year segment fills digit by digit; the intermediate years must stay editable.
    for (const partial of ['0002-02-02', '0020-02-02', '0202-02-02']) {
      await typeInto(date, partial);
      assert.equal(date.value, brl(partial), 'the field keeps what is being typed');
    }
    await typeInto(date, '2027-12-03');
    await blur(date);

    assert.equal(date.value, '03/12/2027', 'the intended year is accepted');
    assert.doesNotMatch(messages(node), /não foi aceita/);
  });
});

test('a one-day change across the year boundary is not mistaken for damage', async () => {
  await withScreen(async node => {
    const date = dateField(node);
    await typeInto(date, '2026-12-31');
    await blur(date);
    await typeInto(date, '2027-01-01');
    await blur(date);

    assert.equal(date.value, '01/01/2027');
    assert.doesNotMatch(messages(node), /não foi aceita/);
  });
});

test('an empty date stays empty and a full valid date can follow it', async () => {
  await withScreen(async node => {
    const date = dateField(node);
    await typeInto(date, '');
    await blur(date);
    assert.equal(date.value, '');
    assert.doesNotMatch(messages(node), /não foi aceita/, 'clearing a date is not date damage');

    await typeInto(date, '2026-12-03');
    await blur(date);
    assert.equal(date.value, '03/12/2026');
    assert.doesNotMatch(messages(node), /não foi aceita/);
  });
});

test('editing an existing entry keeps its own date when the year segment is damaged', async () => {
  const stored = { id: 'e', clientUuid: 'u', date: '2026-12-03', start: '08:00', end: '17:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, equipmentIds: [], chargeTreatment: null };
  await withScreen(async (node, calls) => {
    await act(async () => { [...node.querySelectorAll('button')].find(item => item.textContent.trim() === 'Editar').click(); await tick(); });
    await settle();
    const date = dateField(node);
    assert.equal(date.value, '03/12/2026', 'the stored date is the starting point');

    await typeInto(date, '0007-02-02');
    await blur(date);
    assert.equal(date.value, '03/12/2026', 'the entry keeps its own date, not the previous form date');
    assert.match(messages(node), /03\/12\/2026/);

    await submitOf(node);
    const writes = calls.filter(call => call.method === 'PUT');
    assert.equal(writes.at(-1)?.body.date, '2026-12-03');
  }, [stored]);
});

const storedEntry = date => ({ id: 'e', clientUuid: 'u', date, start: '08:00', end: '17:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, equipmentIds: [], chargeTreatment: null });
const openEdit = async node => {
  await act(async () => { [...node.querySelectorAll('button')].find(item => item.textContent.trim() === 'Editar').click(); await tick(); });
  await settle();
};

test('an unrelated edit keeps a stored date outside the accepted window', async () => {
  await withScreen(async (node, calls) => {
    await openEdit(node);
    const date = dateField(node);
    assert.equal(date.value, '05/05/1999', 'the record keeps the date it was stored with');

    // The operator changes only the note and passes through the date field on the way.
    const note = node.querySelector('form textarea');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(note, 'Revisado');
      note.dispatchEvent(new window.Event('input', { bubbles: true }));
      await tick();
    });
    await blur(date);

    assert.equal(date.value, '05/05/1999', 'the stored date is left untouched');
    assert.doesNotMatch(messages(node), /não foi aceita/, 'an unchanged stored date is not date damage');

    await submitOf(node);
    const writes = calls.filter(call => call.method === 'PUT');
    assert.equal(writes.length, 1, 'the unrelated edit is saved');
    assert.equal(writes[0].body.date, '1999-05-05', 'the stored date is sent back unchanged');
    assert.equal(writes[0].body.note, 'Revisado');
  }, [storedEntry('1999-05-05')]);
});

test('a changed edit cannot bring in a date outside the accepted window', async () => {
  await withScreen(async (node, calls) => {
    await openEdit(node);
    const date = dateField(node);
    await typeInto(date, '1998-04-04');
    await blur(date);

    assert.equal(date.value, '05/05/1999', 'the changed date is refused and the stored one is restored');
    const text = messages(node);
    assert.match(text, /1998/, 'the message names the refused year');
    assert.match(text, /2000 a 2100/, 'the message states the accepted year window');
    assert.match(text, /05\/05\/1999/, 'the message names the date that was kept');

    await submitOf(node);
    const writes = calls.filter(call => call.method === 'PUT');
    assert.equal(writes.at(-1)?.body.date, '1999-05-05', 'no window date silently replaces the stored one');
  }, [storedEntry('1999-05-05')]);
});

test('a new record cannot be created with a date outside the accepted window', async () => {
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  // The screen opens on the current month: a fresh form starts from today only in
  // the month being viewed (neutralDateForMonth), so the fixture month follows the
  // run date instead of pinning the fallback to a month the calendar has left behind.
  await withScreen(async (node, calls) => {
    const date = dateField(node);
    await typeInto(date, '1999-05-05');
    await submitOf(node);
    const posts = () => calls.filter(call => call.url === '/api/entries' && call.method === 'POST');
    assert.equal(posts().length, 0, 'no request carries a new out-of-window date');
    assert.equal(date.value, brl(today), 'the field falls back to the accepted date it already had');
    assert.match(messages(node), /fora do intervalo/);

    await submitOf(node);
    assert.equal(posts()[0]?.body.date, today, 'the saved date is the in-window date on screen');
  }, [], today.slice(0, 7));
});

test('the accepted year window keeps its edges and rejects a date that does not exist', async () => {
  const { isAcceptedDate, settleDateInput } = await import('../src/format.js');
  assert.equal(isAcceptedDate('2000-01-01'), true);
  assert.equal(isAcceptedDate('2100-12-31'), true);
  assert.equal(isAcceptedDate('1999-12-31'), false);
  assert.equal(isAcceptedDate('2101-01-01'), false);
  assert.equal(isAcceptedDate('2026-02-30'), false, 'an impossible day is not a date');
  assert.equal(isAcceptedDate('2028-02-29'), true);
  assert.equal(settleDateInput('', '2026-12-03').notice, '', 'an empty field is left to the required validation');
  assert.equal(settleDateInput('0007-02-02', '2026-12-03').value, '2026-12-03');
  const impossible = settleDateInput('2026-02-30', '2026-12-03');
  assert.equal(impossible.value, '2026-12-03');
  assert.match(impossible.notice, /não existe no calendário/);
  const nothingKept = settleDateInput('0007-02-02', '');
  assert.equal(nothingKept.value, '');
  assert.match(nothingKept.notice, /Informe a data novamente/);
  const typedLegacy = settleDateInput('1999-05-05', '1999-05-05');
  assert.match(typedLegacy.notice, /fora do intervalo/, 'a date typed into a new record is still outside the window');
  assert.equal(settleDateInput('1999-05-05', '1999-05-05', '1999-05-05').notice, '', 'the stored date itself may stay');
  assert.match(settleDateInput('1998-04-04', '1999-05-05', '1999-05-05').notice, /fora do intervalo/, 'another out-of-window date cannot replace the stored one');
  assert.equal(settleDateInput('2026-02-30', '2026-12-03', '2026-02-30').value, '2026-12-03', 'an impossible stored date is still refused');
});
