import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { api, setSession, clearSession, parameterError } from '../src/api.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('parts public API sends authenticated CRUD and machine-history requests', async () => {
  const original = globalThis.fetch, calls = [];
  setSession({ accessToken: 'session-token' });
  globalThis.fetch = async (url, options) => { calls.push({ url, ...options }); return json([]); };
  try {
    const part = { entryId: 'entry', equipmentId: 'machine', name: 'Correia', costCents: 1234, notes: 'nova' };
    await api.parts('entry'); await api.createPart(part);
    await api.updatePart('part', { equipmentId: 'machine', name: 'Correia', costCents: 1234, notes: 'nova' });
    await api.deletePart('part'); await api.equipmentParts('machine');
    assert.deepEqual(calls.map(call => [call.url, call.method]), [['/api/parts?entryId=entry', 'GET'], ['/api/parts', 'POST'], ['/api/parts/part', 'PUT'], ['/api/parts/part', 'DELETE'], ['/api/equipments/machine/parts', 'GET']]);
    assert.deepEqual(JSON.parse(calls[1].body), part);
    assert.ok(calls.every(call => call.headers.authorization === 'Bearer session-token'));
  } finally { globalThis.fetch = original; clearSession(); }
});

test('photos use authenticated binary retrieval and multipart upload for both columns', async () => {
  const original = globalThis.fetch, calls = [];
  setSession({ accessToken: 'photo-token' });
  globalThis.fetch = async (url, options) => { calls.push({ url, ...options }); return url.endsWith('/photo') && (options?.method ?? 'GET') === 'GET' ? new Response(new Blob(['image'])) : json([]); };
  try {
    await api.partPhotos('part');
    await api.uploadPartPhoto('part', 'BEFORE', new Blob(['a'], { type: 'image/png' }));
    await api.uploadPartPhoto('part', 'AFTER', new Blob(['b'], { type: 'image/jpeg' }));
    const photo = await api.partPhoto('part', 'photo');
    assert.equal(await photo.text(), 'image');
    await api.deletePartPhoto('part', 'photo');
    assert.equal(calls[1].body.get('kind'), 'BEFORE'); assert.equal(calls[2].body.get('kind'), 'AFTER');
    assert.equal(calls[1].headers['content-type'], undefined);
    assert.ok(calls.every(call => call.headers.authorization === 'Bearer photo-token'));
    assert.equal(calls[4].method, 'DELETE');
  } finally { globalThis.fetch = original; clearSession(); }
});

test('parts errors explain corrective actions in Portuguese', () => {
  for (const [code, expected] of Object.entries({ photo_limit_reached: /5 fotos/, closing_closed: /reabra/i, equipment_client_mismatch: /cliente/i, equipment_not_linked: /vinculado a este lançamento/i, unsupported_media_type: /JPEG ou PNG/, file_too_large: /10 MB/, part_version_conflict: /alterada por outro operador/i })) assert.match(parameterError({ payload: { error: code } }), expected);
});

test('entry parts panel shows machine, photos and locks mutations in closed months', async () => {
  const window = new Window({ url: 'http://localhost/' });
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: callback => setTimeout(callback, 0), IS_REACT_ACT_ENVIRONMENT: true });
  const require = createRequire(import.meta.url), React = require('react');
  const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot, DialogProvider, Entries};", resolveDir: process.cwd(), sourcefile: 'parts-entry.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
  const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
  const { createRoot, DialogProvider, Entries } = module.exports;
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    if (url.startsWith('/api/entries?')) return json([{ id: 'entry', date: '2026-02-03', attendance: 'BILLED', equipmentIds: ['machine'] }]);
    if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno' }]);
    if (url.startsWith('/api/closings')) return json([{ month: '2026-02', state: 'SENT' }]);
    if (url === '/api/parts?entryId=entry') return json([{ id: 'part', name: 'Correia', equipmentId: 'machine', costCents: 1200, notes: 'nova', photos: 0 }]);
    if (url === '/api/parts/part/photos') return json([]);
    if (url.endsWith('/calculation')) return json({ amountCents: 0 });
    return json({});
  };
  const shared = { clients: [{ id: 'client', name: 'Cliente' }], clientId: 'client', contracts: [{ id: 'contract', clientId: 'client' }], visibleContracts: [{ id: 'contract' }], contractId: 'contract', month: '2026-02', setClientId() {}, setContractId() {}, setMonth() {} };
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  try {
    await React.act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); await new Promise(resolve => setTimeout(resolve, 0)); });
    const open = [...container.querySelectorAll('button')].find(button => button.textContent === 'Peças');
    assert.ok(open);
    await React.act(async () => { open.click(); await new Promise(resolve => setTimeout(resolve, 0)); });
    assert.match(container.textContent, /Correia/); assert.match(container.textContent, /Forno/);
    assert.match(container.textContent, /Antes · 0\/5/); assert.match(container.textContent, /Depois · 0\/5/);
    assert.match(container.textContent, /Reabra o fechamento/);
    assert.ok([...container.querySelectorAll('input[type=file]')].every(input => input.disabled && input.accept === 'image/jpeg,image/png'));
    assert.ok([...container.querySelectorAll('button')].find(button => button.textContent === 'Excluir peça').disabled);
  } finally { await React.act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
});

test('an entry without a machine offers a direct way to associate one', async () => {
  const window = new Window({ url: 'http://localhost/' });
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: callback => setTimeout(callback, 0), IS_REACT_ACT_ENVIRONMENT: true });
  const require = createRequire(import.meta.url), React = require('react');
  const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot, DialogProvider, Entries};", resolveDir: process.cwd(), sourcefile: 'parts-entry.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
  const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
  const { createRoot, DialogProvider, Entries } = module.exports;
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    // The visit was saved without any machine.
    if (url.startsWith('/api/entries?')) return json([{ id: 'entry', date: '2026-02-03', attendance: 'BILLED', equipmentIds: [] }]);
    if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno' }]);
    if (url.startsWith('/api/closings')) return json([]);
    if (url === '/api/parts?entryId=entry') return json([]);
    if (url.endsWith('/calculation')) return json({ amountCents: 0 });
    return json({});
  };
  const shared = { clients: [{ id: 'client', name: 'Cliente' }], clientId: 'client', contracts: [{ id: 'contract', clientId: 'client' }], visibleContracts: [{ id: 'contract' }], contractId: 'contract', month: '2026-02', setClientId() {}, setContractId() {}, setMonth() {} };
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  try {
    await React.act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); await new Promise(resolve => setTimeout(resolve, 0)); });
    const open = [...container.querySelectorAll('button')].find(button => button.textContent === 'Peças');
    assert.ok(open);
    await React.act(async () => { open.click(); await new Promise(resolve => setTimeout(resolve, 0)); });
    assert.match(container.textContent, /Associe uma máquina ao lançamento/);
    const fix = [...container.querySelectorAll('button')].find(button => /Editar lançamento e associar/.test(button.textContent));
    assert.ok(fix, 'the empty state offers the fix instead of a dead end');
    await React.act(async () => { fix.click(); await new Promise(resolve => setTimeout(resolve, 0)); });
    assert.match(container.textContent, /Editar atendimento/, 'the entry form opens for editing');
  } finally { await React.act(async () => root.unmount()); container.remove(); globalThis.fetch = original; }
});

test('the photo limits are stated once and agree everywhere the operator reads them', async () => {
  const { readFile } = await import('node:fs/promises');
  const [help, entries, api, backend, app, nginx] = await Promise.all([
    readFile('packages/web/src/components/HelpDialog.jsx', 'utf8'),
    readFile('packages/web/src/modules/Entries.jsx', 'utf8'),
    readFile('packages/web/src/api.js', 'utf8'),
    readFile('packages/backend/src/routes/parts.js', 'utf8'),
    readFile('packages/backend/src/app.js', 'utf8'),
    readFile('docker/nginx.conf', 'utf8')
  ]);
  // Every place that states the limit in MB must state the same number.
  const stated = new Set();
  for (const source of [help, entries, api]) {
    for (const match of source.matchAll(/(\d+)\s*MB/g)) stated.add(match[1]);
  }
  assert.deepEqual([...stated], ['10'], `the operator-facing texts agree on the limit, found: ${[...stated]}`);

  // The code that enforces it must match that number, whether written as MB or as bytes.
  const byteLimits = [...backend.matchAll(/(\d+)\s*\*\s*1024\s*\*\s*1024/g)].map(match => Number(match[1]));
  assert.ok(byteLimits.length > 0, 'the backend states its limit in bytes');
  for (const limit of byteLimits) assert.equal(limit, 10, `backend byte limit is 10 MB, found ${limit}`);
  const multipartLimit = app.match(/fileSize:\s*(\d+)\s*\*\s*1024\s*\*\s*1024/);
  const bodyLimit = app.match(/bodyLimit:\s*(\d+)\s*\*\s*1024\s*\*\s*1024/);
  const nginxLimit = nginx.match(/client_max_body_size\s+(\d+)M\s*;/i);
  assert.ok(multipartLimit && bodyLimit && nginxLimit, 'global multipart, API body and nginx limits are explicit');
  assert.equal(Number(multipartLimit[1]), 10, 'global multipart limit is 10 MB');
  assert.ok(Number(bodyLimit[1]) > 10, 'API body limit accommodates the multipart envelope');
  assert.ok(Number(nginxLimit[1]) >= Number(bodyLimit[1]), 'nginx allows the full API body limit');

  for (const source of [help, entries]) assert.match(source, /até 5|5 fotos|5\/5/, 'the five-per-side rule is stated');
});
