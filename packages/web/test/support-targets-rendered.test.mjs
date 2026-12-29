import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { controlCatalog } from '../src/modules/support-controls.mjs';
import { inspectGuideTarget } from '../src/modules/support-assistance.mjs';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, {
  window, document: window.document, HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: callback => setTimeout(callback, 0), IS_REACT_ACT_ENVIRONMENT: true
});
// happy-dom has no layout: model mounted elements as rendered, not their geometry or hit testing.
window.HTMLElement.prototype.getClientRects = function () { return [{}]; };
const computedStyle = window.getComputedStyle.bind(window);
window.getComputedStyle = node => {
  const style = computedStyle(node);
  return { visibility: style.visibility || 'visible', opacity: style.opacity, pointerEvents: style.pointerEvents };
};
globalThis.createImageBitmap = async () => ({ close() {} });
window.HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {} });
window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,AA==';

const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const bundle = await build({
  stdin: {
    contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Entries from './packages/web/src/modules/Entries.jsx'; import {EntryAmount} from './packages/web/src/modules/Entries.jsx'; export {createRoot,DialogProvider,Entries,EntryAmount};",
    resolveDir: process.cwd(), sourcefile: 'entry-amount-entry.jsx', loader: 'jsx'
  },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, Entries } = module.exports;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { for (let index = 0; index < 6; index += 1) await act(async () => { await tick(); }); };
const json = body => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const visit = { id: 'visit', date: '2026-12-08', start: '08:00', end: '17:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, equipmentIds: ['machine'] };
const shared = {
  clients: [{ id: 'client', name: 'Cliente' }], contracts: [{ id: 'contract', clientId: 'client', contractType: 'RETAINER_WITH_INCLUDED_VISITS' }],
  visibleContracts: [{ id: 'contract' }], clientId: 'client', contractId: 'contract', month: '2026-12',
  setClientId() {}, setContractId() {}, setMonth() {}
};

// This is the selected first visit, with a single part and one loaded before-photo.
// Missing globals belong to the App chrome, dialogs, login, or mascot, not this isolated module tree.
const expected = {
  'nav-overview': 'missing', 'nav-entries': 'missing', 'nav-equipment': 'missing',
  'nav-parameters': 'missing', 'nav-closing': 'missing', 'nav-history': 'missing',
  'nav-trash': 'missing', 'nav-account': 'missing', 'nav-support': 'missing',
  'global-notifications': 'missing', 'global-logout': 'missing', 'global-account': 'missing',
  'scope-client': 'ready', 'scope-contract': 'ready', 'scope-month': 'ready', 'global-help': 'ready',
  // Retry requires a failed request; the other globals require their named App dialog or notification.
  'global-retry': 'missing', 'global-retry-scope': 'missing', 'global-notification-closing': 'missing',
  'global-notification-contract': 'missing', 'global-dismiss-notification': 'missing',
  'global-extend-session': 'missing', 'global-confirm': 'missing', 'global-wizard-next': 'missing',
  'global-wizard-back': 'missing', 'global-wizard-finish': 'missing', 'global-cancel': 'missing',
  'global-help-close': 'missing', 'global-help-understood': 'missing', 'global-notification-close': 'missing',
  'global-notification-retry': 'missing', 'global-payment-continue': 'missing', 'global-payment-exit': 'missing',
  'global-reauth': 'missing',
  // Login controls require the login screen; mascot controls require its App-mounted panel.
  'login-app-code': 'missing', 'login-back': 'missing', 'login-confirm': 'missing', 'login-enter': 'missing',
  'login-recovery-code': 'missing',
  // Password recovery controls live on the signed-out recovery screen, not here.
  'login-forgot-password': 'missing', 'password-recovery-verify': 'missing',
  'password-recovery-reset': 'missing', 'password-recovery-restart': 'missing',
  'mascot-chat-close': 'missing', 'mascot-chat-open': 'missing',
  'mascot-chat-send': 'missing', 'mascot-notice-close': 'missing', 'mascot-radar-close': 'missing',
  'mascot-radar-link': 'missing', 'mascot-radar-open-closing': 'missing', 'mascot-show-control': 'missing',
  'entries-new': 'ready', 'entries-save': 'ready',
  'entries-cancel': 'missing', // Editing a visit exposes this control.
  'entries-parts': 'ready', // The unselected second visit still offers Peças.
  'entries-attachments': 'missing', // A visit with Android-managed attachments exposes the read-only section.
  'entries-edit': 'ready', // The selected row disambiguates its edit button.
  'entries-remove': 'ambiguous', // Destructive buttons repeat and selection does not disambiguate them.
  'entries-recalculate': 'missing', // A failed calculation exposes retry.
  'entries-link-machine': 'missing', // A selected visit without a machine exposes this action.
  'entries-add-part': 'ready',
  'entries-save-part': 'missing', // Editing a part exposes save.
  'entries-edit-part': 'ready', 'entries-remove-part': 'ready', 'entries-part-machine': 'ready',
  'entries-photo': 'ready',
  'entries-upload-photo': 'missing', // Explain-only catalog entry, even when upload controls are visible.
  'entries-remove-photo': 'missing', // Explain-only catalog entry, even when a photo is present.
  'entries-close-parts': 'ready',
  'entries-cancel-part': 'missing', // Editing a part exposes cancel.
  'entries-retry-photo': 'missing', // A failed photo load exposes retry.
  'entries-photo-close': 'missing', // Explain-only catalog entry; the viewer is closed
  'entries-photo-download': 'missing', // Explain-only catalog entry; the viewer is closed
  'mascot-command': 'missing',
  'mascot-tutorial-open': 'missing', 'mascot-tutorial-dismiss': 'missing',
  'tutorial-prev': 'missing', 'tutorial-next': 'missing', 'tutorial-exit': 'missing',
  'mascot-radar-retry': 'missing', 'mascot-wait-cancel': 'missing',
  'support-name-clear': 'missing', 'mascot-naming-dismiss': 'missing'
};

// Accessible operator-facing wording where the catalog label is a descriptive synonym.
const wording = {
  'scope-client': /cliente/i, 'scope-contract': /contrato/i, 'scope-month': /mês/i,
  'global-help': /ajuda/i, 'entries-new': /novo atendimento/i, 'entries-save': /salvar lançamento/i,
  'entries-parts': /peças/i, 'entries-attachments': /anexos/i, 'entries-edit': /editar/i, 'entries-add-part': /adicionar peça/i,
  'entries-edit-part': /editar peça/i, 'entries-remove-part': /excluir peça/i,
  'entries-part-machine': /máquina/i, 'entries-photo': /ampliar foto/i, 'entries-close-parts': /fechar peças/i
};

test('entries targets resolve against the rendered module and reviewed catalog', async t => {
  const catalog = controlCatalog.filter(entry => entry.module === 'entries' || entry.module === '*');
  assert.deepEqual(catalog.map(entry => entry.id).filter(id => !Object.hasOwn(expected, id)).sort(), [], 'catalog ids missing from the table');
  assert.deepEqual(Object.keys(expected).filter(id => !catalog.some(entry => entry.id === id)).sort(), [], 'stale table ids');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    if (url.startsWith('/api/entries?')) return json([visit, { ...visit, id: 'visit-2', date: '2026-12-09' }]);
    if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno' }]);
    if (url.startsWith('/api/closings')) return json([]);
    if (url === '/api/holidays') return json([]);
    if (url === '/api/parts?entryId=visit') return json([{ id: 'part', name: 'Correia', costCents: 1000, equipmentId: 'machine', photos: 1 }]);
    if (url === '/api/parts/part/photos') return json([{ id: 'photo', kind: 'BEFORE' }]);
    if (url === '/api/parts/part/photos/photo') return new Response(new Blob(['image'], { type: 'image/jpeg' }));
    if (url.endsWith('/calculation')) return json({ amountCents: 80000 });
    if (url.includes('/summary')) return json({});
    return json({});
  };
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null,
      React.createElement('main', { 'data-support-screen': 'entries' }, React.createElement(Entries, { shared })))); await tick(); });
    await settle();
    const buttons = [...host.querySelectorAll('button')].filter(button => button.textContent === 'Peças');
    assert.equal(buttons.length, 2, 'two rendered visits');
    await act(async () => { buttons[0].click(); await tick(); });
    await settle();
    assert.ok(host.querySelector('.part-card'), 'the selected visit has a part');
    assert.ok(host.querySelector('[data-support-target="entries-photo"]'), 'the part has a loaded photo');
    const screen = host.querySelector('main');
    for (const entry of catalog) await t.test(entry.id, () => {
      const result = inspectGuideTarget(screen, 'entries', entry.id);
      assert.equal(result.status, expected[entry.id], entry.id);
      if (result.status !== 'ready') return;
      const node = result.node;
      const names = [node.getAttribute('aria-label'), node.matches('input, select') ? '' : node.textContent.replace(/\s+/g, ' ').trim()];
      assert.ok(node.getAttribute('data-support-target') === entry.id || entry.labels?.some(label => names.includes(label)) || entry.titles?.includes(node.getAttribute('title')) || entry.ids?.includes(node.id) || entry.selectors?.some(selector => node.matches(selector)), `${entry.id} resolves by declared metadata`);
      assert.ok(wording[entry.id], `${entry.id} has reviewed operator wording`);
      const label = node.getAttribute('aria-label') || node.closest('label')?.textContent || node.textContent;
      assert.match(label, wording[entry.id], `${entry.id} identifies the operator-visible control`);
    });
  } finally {
    await act(async () => root.unmount()); host.remove(); globalThis.fetch = originalFetch;
  }
});
