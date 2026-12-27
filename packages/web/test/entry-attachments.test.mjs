import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { api, setSession, clearSession } from '../src/api.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('entry attachment retrieval uses an authenticated binary GET', async () => {
  const original = globalThis.fetch, calls = [];
  setSession({ accessToken: 'attachment-token' });
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(new Blob(['image'], { type: 'image/png' }), { status: 200, headers: { 'content-type': 'image/png' } });
  };
  try {
    const response = await api.entryAttachment('entry-id', 'attachment-id');
    assert.equal(await response.text(), 'image');
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.deepEqual(calls.map(call => [call.url, call.options.method]), [['/api/entries/entry-id/attachments/attachment-id', 'GET']]);
    assert.equal(calls[0].options.headers.authorization, 'Bearer attachment-token');
  } finally { globalThis.fetch = original; clearSession(); }
});

async function entryPanel({ attachments, handler }) {
  const window = new Window({ url: 'http://localhost/' });
  Object.assign(globalThis, {
    window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement,
    Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: callback => setTimeout(callback, 0), IS_REACT_ACT_ENVIRONMENT: true
  });
  window.HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {} });
  window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,cHJldmlldw==';
  globalThis.createImageBitmap = async () => ({ width: 240, height: 180, close() {} });
  const require = createRequire(import.meta.url), React = require('react');
  const bundle = await build({ stdin: { contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; export {createRoot, DialogProvider, Entries};", resolveDir: process.cwd(), sourcefile: 'entry-attachments.jsx', loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
  const { createRoot, DialogProvider, Entries } = module.exports;
  const original = globalThis.fetch, calls = [];
  const entry = { id: 'entry', date: '2026-02-03', attendance: 'BILLED', start: '08:00', end: '17:00', equipmentIds: ['machine'], ...(attachments === undefined ? {} : { attachments }) };
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET' });
    const custom = handler ? await handler(url, options) : null;
    if (custom) return custom;
    if (url.startsWith('/api/entries?')) return json([entry]);
    if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno' }]);
    if (url.startsWith('/api/closings')) return json([{ month: '2026-02', state: 'DRAFT' }]);
    if (url === '/api/holidays') return json([]);
    if (url === '/api/parts?entryId=entry') return json([]);
    if (url.includes('/summary')) return json({});
    if (url.endsWith('/calculation')) return json({ amountCents: 0 });
    return json({});
  };
  const shared = { clients: [{ id: 'client', name: 'Cliente' }], clientId: 'client', contracts: [{ id: 'contract', clientId: 'client' }], visibleContracts: [{ id: 'contract' }], contractId: 'contract', month: '2026-02', setClientId() {}, setContractId() {}, setMonth() {}, refreshData() {} };
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  const settle = async () => { await React.act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); }); };
  const cleanup = async () => { await React.act(async () => root.unmount()); container.remove(); globalThis.fetch = original; };
  await React.act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Entries, { shared }))); });
  await settle();
  return { window, React, container, calls, settle, cleanup };
}

test('web entries display Android-managed attachments as read-only images with viewer and download', async () => {
  const attachment = { id: 'attach-1', filename: 'evidencia.png', contentType: 'image/png' };
  const panel = await entryPanel({
    attachments: [attachment],
    handler: async url => {
      if (url === '/api/entries/entry/attachments/attach-1') {
        return new Response(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }), { status: 200, headers: { 'content-type': 'image/png' } });
      }
      return null;
    }
  });
  try {
    const open = [...panel.container.querySelectorAll('button')].find(button => button.textContent === 'Anexos (1)');
    assert.ok(open, 'a visit with an attachment exposes the read-only Anexos button');
    assert.equal(open.getAttribute('data-support-target'), 'entries-attachments');
    await panel.React.act(async () => { open.click(); });
    await panel.settle();
    const region = panel.container.querySelector('[aria-label="Anexos do lançamento de 03/02/2026"]');
    assert.ok(region, 'the attachment panel opens under the visit row');
    assert.match(region.textContent, /Anexos · 03\/02\/2026/);
    assert.match(region.textContent, /1 anexo\(s\)/);
    assert.match(region.textContent, /Somente leitura/);
    assert.match(region.textContent, /aplicativo Android/);
    assert.equal(region.querySelectorAll('input[type=file]').length, 0, 'web never uploads attachments');
    assert.equal([...region.querySelectorAll('button')].filter(button => /Adicionar|Excluir|Excluir anexo/i.test(button.textContent)).length, 0, 'web never edits or deletes attachments');
    const thumbnail = region.querySelector('button[aria-label="Ampliar Anexo 1"]');
    assert.ok(thumbnail, 'the attachment loads as an enlargeable thumbnail');
    assert.ok(thumbnail.querySelector('img')?.src.startsWith('data:image/jpeg'));
    await panel.React.act(async () => { thumbnail.click(); });
    const dialog = region.querySelector('[role=dialog]');
    assert.ok(dialog, 'clicking the thumbnail opens the shared photo viewer');
    const download = dialog.querySelector('.photo-lightbox-download');
    assert.equal(download.getAttribute('download'), 'evidencia.png');
    assert.ok(download.getAttribute('href').startsWith('blob:'));
    const attachmentCalls = panel.calls.filter(call => call.url.includes('/attachments'));
    assert.deepEqual(attachmentCalls, [{ url: '/api/entries/entry/attachments/attach-1', method: 'GET' }]);
  } finally { await panel.cleanup(); }
});

test('deleting a visit from web is refused while it has Android-managed attachments', async () => {
  const panel = await entryPanel({ attachments: [{ id: 'attach-1', filename: 'attach-1.jpg', contentType: 'image/jpeg' }] });
  try {
    const remove = panel.container.querySelector('button[aria-label="Excluir lançamento de 03/02/2026"]');
    assert.ok(remove);
    await panel.React.act(async () => { remove.click(); });
    await panel.settle();
    const dialog = panel.container.querySelector('[role=dialog]');
    assert.ok(dialog);
    assert.match(dialog.textContent, /Lançamento com anexos/);
    assert.match(dialog.textContent, /Não é possível excluir este lançamento pela web: há 1 anexo\(s\) vinculado\(s\)\. Exclua os anexos no aplicativo Android e tente novamente\./);
    assert.equal(panel.calls.filter(call => call.method === 'DELETE').length, 0, 'the visit and its attachments are not deleted from the web');
  } finally { await panel.cleanup(); }
});

test('deleting a visit without attachments keeps the existing web confirmation flow', async () => {
  const panel = await entryPanel({ attachments: [] });
  try {
    assert.equal([...panel.container.querySelectorAll('button')].some(button => /^Anexos/.test(button.textContent)), false, 'visits without attachments keep the same row actions');
    const remove = panel.container.querySelector('button[aria-label="Excluir lançamento de 03/02/2026"]');
    await panel.React.act(async () => { remove.click(); });
    await panel.settle();
    const dialog = panel.container.querySelector('[role=dialog]');
    assert.match(dialog.textContent, /Excluir o lançamento de 03\/02\/2026\?/);
    const confirm = [...dialog.querySelectorAll('button')].find(button => button.textContent === 'Confirmar');
    await panel.React.act(async () => { confirm.click(); });
    await panel.settle();
    assert.equal(panel.calls.filter(call => call.method === 'DELETE' && call.url === '/api/entries/entry').length, 1);
  } finally { await panel.cleanup(); }
});
