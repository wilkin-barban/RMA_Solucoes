import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

// H22: the photo counters come from the server list. A slow list must never be replaced by an
// optimistic number, but the operator still needs to see that the upload is in progress.
const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url), React = require('react'), { act } = React;
const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries};", resolveDir: process.cwd(), sourcefile: 'photo-counter-test.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, Entries } = module.exports;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let index = 0; index < 4; index += 1) await tick(); };
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const statuses = host => [...host.querySelectorAll('[role=status]')].map(node => node.textContent.trim()).join(' | ');
const shared = { contractId: 'contract', clientId: 'client', month: '2026-02', clients: [{ id: 'client', name: 'Cliente' }], contracts: [{ id: 'contract', clientId: 'client' }], visibleContracts: [], setClientId() {}, setContractId() {}, setMonth() {} };

async function mount(handler) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); await settle(); });
  const open = [...host.querySelectorAll('button')].find(button => button.textContent === 'Peças');
  assert.ok(open, 'the visit exposes its parts panel');
  await act(async () => { open.click(); await settle(); });
  return {
    host,
    fileInput: index => host.querySelectorAll('input[type=file]')[index],
    async pick(file, index = 0) {
      const input = host.querySelectorAll('input[type=file]')[index];
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      await act(async () => { input.dispatchEvent(new window.Event('change', { bubbles: true })); await settle(); });
    },
    async close() { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; }
  };
}

const png = (name = 'antes.png') => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });
const base = photos => (url, options = {}) => {
  const method = options.method ?? 'GET';
  if (url.startsWith('/api/entries?')) return json([{ id: 'entry', date: '2026-02-03', attendance: 'BILLED', equipmentIds: ['machine'] }]);
  if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno' }]);
  if (url.startsWith('/api/closings')) return json([]);
  if (url.startsWith('/api/holidays')) return json([]);
  if (url === '/api/parts?entryId=entry') return json([{ id: 'part', name: 'Correia', equipmentId: 'machine', costCents: 1200, notes: '', photos: photos().length }]);
  if (url.startsWith('/api/parts/part/photos/') && method === 'GET') return new Response(new Blob(['photo']));
  if (url.endsWith('/calculation')) return json({ amountCents: 0 });
  if (url === '/api/parts/part/photos' || url.startsWith('/api/parts/part/photos/')) return null;
  return json({});
};

test('a successful upload advances the counter only after the server list confirms it', async () => {
  const gates = { upload: null, list: null };
  let photos = [];
  const session = await mount(async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url === '/api/parts/part/photos' && method === 'GET') { if (gates.list) await gates.list.promise; return json(photos); }
    if (url === '/api/parts/part/photos' && method === 'POST') {
      const kind = options.body.get('kind');
      if (gates.upload) await gates.upload.promise;
      const photo = { id: `photo-${photos.length + 1}`, kind };
      photos = [...photos, photo];
      return json(photo);
    }
    return base(() => photos)(url, options);
  });
  try {
    assert.match(session.host.textContent, /Antes · 0\/5/);
    assert.match(session.host.textContent, /Depois · 0\/5/);

    gates.upload = deferred();
    await session.pick(png('depois.png'), 1);
    assert.match(session.host.textContent, /Depois · 0\/5/, 'the confirmed count is still shown while the upload runs');
    assert.match(session.host.textContent, /Antes · 0\/5/, 'the other column keeps its own confirmed count');
    assert.match(statuses(session.host), /Enviando foto depois/, 'the panel says the upload is in progress');
    assert.equal(session.fileInput(1).disabled, true, 'a second upload waits for the first');

    gates.list = deferred();
    await act(async () => { gates.upload.resolve(); await settle(); });
    assert.match(session.host.textContent, /Depois · 0\/5/, 'the count does not advance before the list is read');
    assert.match(statuses(session.host), /Enviando foto depois/, 'the upload is still in progress while the list is pending');

    await act(async () => { gates.list.resolve(); await settle(); });
    assert.match(session.host.textContent, /Depois · 1\/5/, 'the counter reaches its new value without a manual refresh');
    assert.match(session.host.textContent, /Antes · 0\/5/, 'only the column that received the photo changes');
    assert.doesNotMatch(statuses(session.host), /Enviando foto|Excluindo foto/, 'the in-progress state ends once the list is confirmed');
    assert.equal(session.fileInput(1).disabled, false, 'the column is usable again after confirmation');
  } finally { await session.close(); }
});

test('a confirmed upload whose list read fails keeps the old count and reports the failure', async () => {
  let photos = [];
  let failList = false;
  const session = await mount(async (url, options = {}) => {
    if (url === '/api/parts/part/photos' && (options.method ?? 'GET') === 'GET') {
      if (failList) return json({ error: 'internal_error' }, 500);
      return json(photos);
    }
    return base(() => photos)(url, options);
  });
  try {
    assert.match(session.host.textContent, /Antes · 0\/5/);
    failList = true;
    await session.pick(png());
    assert.match(session.host.textContent, /Antes · 0\/5/, 'an unreadable list never produces an optimistic count');
    const alert = session.host.querySelector('[role=alert]');
    assert.ok(alert, 'the failed read is visible');
    assert.match(alert.textContent, /Não foi possível concluir a operação/);
    assert.doesNotMatch(statuses(session.host), /Enviando foto antes/, 'the in-progress state ends when the read fails');
    assert.equal(session.fileInput(0).disabled, false, 'the operator can retry');
  } finally { await session.close(); }
});

test('a failed upload keeps the previous count and shows the reason', async () => {
  let photos = [];
  const session = await mount(async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url === '/api/parts/part/photos' && method === 'GET') return json(photos);
    if (url === '/api/parts/part/photos' && method === 'POST') return json({ error: 'photo_limit_reached' }, 422);
    return base(() => photos)(url, options);
  });
  try {
    assert.match(session.host.textContent, /Antes · 0\/5/);
    await session.pick(png());
    const alert = session.host.querySelector('[role=alert]');
    assert.ok(alert, 'the rejection is visible');
    assert.match(alert.textContent, /5 fotos/);
    assert.match(session.host.textContent, /Antes · 0\/5/, 'a rejected upload never advances the count');
    assert.doesNotMatch(statuses(session.host), /Enviando foto antes/, 'the in-progress state ends on failure');
    assert.equal(session.fileInput(0).disabled, false, 'the operator can pick another file');
  } finally { await session.close(); }
});

test('deleting a photo reconciles the counter with the server list', async () => {
  const gates = { list: null };
  let photos = [{ id: 'photo-1', kind: 'BEFORE' }];
  const session = await mount(async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url === '/api/parts/part/photos' && method === 'GET') { if (gates.list) await gates.list.promise; return json(photos); }
    if (url === '/api/parts/part/photos/photo-1' && method === 'DELETE') { photos = []; return new Response(null, { status: 204 }); }
    return base(() => photos)(url, options);
  });
  try {
    assert.match(session.host.textContent, /Antes · 1\/5/);
    const remove = [...session.host.querySelectorAll('button')].find(button => button.textContent === 'Excluir antes');
    assert.ok(remove, 'the photo can be removed');
    gates.list = deferred();
    await act(async () => { remove.click(); await settle(); });
    const dialog = session.host.querySelector('[role=dialog]');
    assert.ok(dialog, 'deleting the photo requires confirmation');
    assert.match(dialog.textContent, /Excluir foto/);
    const confirm = [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Confirmar');
    assert.ok(confirm, 'the operator can confirm the removal');
    await act(async () => { confirm.click(); await settle(); });
    assert.match(session.host.textContent, /Antes · 1\/5/, 'the count stays confirmed while the list is pending');
    assert.match(statuses(session.host), /Excluindo foto antes/, 'the removal is announced while it runs');
    await act(async () => { gates.list.resolve(); await settle(); });
    assert.match(session.host.textContent, /Antes · 0\/5/, 'the counter matches the server after the removal');
    assert.doesNotMatch(statuses(session.host), /Excluindo foto antes/, 'the in-progress state ends after the list is read');
  } finally { await session.close(); }
});
