import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { longVisitConfirmation, mergedCostInput, neutralDateForMonth, parseBrlCents, settleCostInput } from '../src/format.js';
import { downloadPdf, openPdfInNewTab, PDF_URL_TTL_MS } from '../src/pdfWindow.js';
import { scopeFor, withAnchoredScope, withClient } from '../src/modules/moduleScope.js';
import { blankContract, contractPayload, validateContractDraft } from '../src/modules/parameters/forms.js';

// Auditoria 17/12/2026: the money mask at keystroke level, the PDF tab, clean scope drafts,
// the proposed long-visit guard, honest states and the small explanations the screens owed.

const require = createRequire(import.meta.url);
const bundle = await build({
  stdin: {
    contents: "import Account from './packages/web/src/modules/Account.jsx'; import { BillingBreakdown, VisitCounts } from './packages/web/src/modules/Overview.jsx'; import { TrashContents, trashTimestamp } from './packages/web/src/modules/Trash.jsx'; import PdfBlockedMessage from './packages/web/src/components/PdfBlockedMessage.jsx'; export { Account, BillingBreakdown, VisitCounts, TrashContents, trashTimestamp, PdfBlockedMessage };",
    resolveDir: process.cwd(),
    sourcefile: 'auditoria-1712-entry.jsx',
    loader: 'jsx'
  },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { Account, BillingBreakdown, VisitCounts, TrashContents, trashTimestamp, PdfBlockedMessage } = module.exports;

/** One real keystroke at a time, exactly what the field receives: the raw text the browser built
 * from what was on screen, the insertText input type and the previous reading. */
const typeAmount = (text, initial = '') => {
  let value = initial;
  for (const character of text) value = mergedCostInput(value + character, { inputType: 'insertText', previous: value });
  return value;
};

test('H1: typing a thousands dot key by key keeps the amount the operator wrote', () => {
  const rows = [
    ['1.500,00', '1.500,00', 150000],
    ['1500,00', '1.500,00', 150000],
    ['600,00', '600,00', 60000],
    ['900,00', '900,00', 90000],
    ['12.345,67', '12.345,67', 1234567],
    ['1.234.567,89', '1.234.567,89', 123456789]
  ];
  for (const [typed, shown, cents] of rows) {
    const field = typeAmount(typed);
    assert.equal(field, shown, `${typed} stays on screen as typed`);
    assert.equal(parseBrlCents(field), cents, `${typed} saves its own cents`);
  }
  // The exact regression, mid-typing: the dot is undecided, never already a comma.
  assert.equal(typeAmount('1.5'), '1.5');
  assert.equal(typeAmount('1.50'), '1.50');
  assert.equal(typeAmount('1.'), '1.');
  // A typed dot-decimal keeps its dot while typing and is read when the field is finished.
  assert.equal(typeAmount('150.00'), '150.00');
  assert.equal(settleCostInput(typeAmount('150.00')), '150,00');
  assert.equal(parseBrlCents(typeAmount('150.00')), 15000);
  assert.equal(settleCostInput('1.500'), '1.500,00', 'three digits after the dot are thousands');
  assert.equal(settleCostInput('150.0'), '150,00');
  // Complete insertions arrive finished, so their dot can be read at once.
  assert.equal(mergedCostInput('150.00', { inputType: 'insertFromPaste', previous: '' }), '150,00');
  assert.equal(mergedCostInput('150.00', { inputType: 'insertFromDrop', previous: '' }), '150,00');
  assert.equal(mergedCostInput('1.500,00', { inputType: 'insertFromPaste', previous: '' }), '1.500,00');
  assert.equal(mergedCostInput('12.345,67', { inputType: 'insertFromPaste', previous: '' }), '12.345,67');
  // Deleting keeps the digits the field still shows, in a grouped whole and in a full amount.
  assert.equal(mergedCostInput('1.23', { inputType: 'deleteContentBackward', previous: '1.234' }), '123');
  assert.equal(mergedCostInput('1.500,0', { inputType: 'deleteContentBackward', previous: '1.500,00' }), '1.500,0');
  // Nothing malformed is rewritten into another amount.
  for (const refused of ['1.5,00', '12,345', '1,2,3', '1e3', 'abc', '1.2.3', '-1']) {
    assert.equal(parseBrlCents(typeAmount(refused)), null, `${refused} is refused, not guessed`);
  }
  // And the typed reading reaches the contract payload, wizard and Parâmetros alike.
  const fixed = { ...blankContract(), contractType: 'FIXED_MONTHLY', monthlyFee: typeAmount('1.500,00') };
  assert.equal(validateContractDraft(fixed), null);
  assert.equal(contractPayload(fixed).monthlyFeeCents, 150000);
  const retainer = { ...blankContract(), mode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: '2', retainer: typeAmount('2.500,00') };
  assert.equal(contractPayload(retainer).retainerFeeCents, 250000);
});

const pdfBlob = () => new Blob(['%PDF-1.7 synthetic'], { type: 'application/pdf' });
const okPdf = () => ({ ok: true, status: 200, blob: async () => pdfBlob() });

test('H2: the PDF tab is reserved in the click, detached, filled only with a real PDF', async () => {
  const order = [];
  const scheduled = [];
  const tab = { opener: {}, document: { title: '', body: { textContent: '' } }, location: { href: '' }, closed: false, close() { this.closed = true; } };
  const env = {
    openWindow: () => { order.push('open'); return tab; },
    createObjectURL: () => 'blob:pdf-1',
    revokeObjectURL: url => order.push(`revoke:${url}`),
    schedule: (callback, delay) => scheduled.push({ callback, delay })
  };
  const result = await openPdfInNewTab({
    request: async () => { order.push('request'); assert.equal(tab.document.body.textContent, 'Gerando PDF…', 'the reserved tab says what it is doing'); return okPdf(); },
    filename: 'fechamento-2026-12.pdf', env
  });
  assert.deepEqual(result, { status: 'opened' });
  assert.deepEqual(order, ['open', 'request'], 'the tab exists before the fetch, inside the gesture');
  assert.equal(tab.opener, null);
  assert.equal(tab.location.href, 'blob:pdf-1');
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].delay, PDF_URL_TTL_MS, 'revocation is deferred, never immediate');
  scheduled[0].callback();
  assert.deepEqual(order.at(-1), 'revoke:blob:pdf-1');
});

test('H2: a blocked tab returns the generated PDF, and a failure closes the reserved tab', async () => {
  const env = { openWindow: () => null, createObjectURL: () => 'blob:pdf-2', revokeObjectURL() {}, schedule() {} };
  const blocked = await openPdfInNewTab({ request: async () => okPdf(), filename: 'fechamento-2026-12.pdf', env });
  assert.deepEqual(blocked, { status: 'blocked', url: 'blob:pdf-2', filename: 'fechamento-2026-12.pdf' });
  const html = renderToStaticMarkup(React.createElement(PdfBlockedMessage, { fallback: blocked, onRetry() {} }));
  assert.match(html, /bloqueou a nova guia do PDF/);
  assert.match(html, /Baixar PDF/);
  assert.match(html, /Tentar abrir novamente/);
  assert.equal((html.match(/inline-message /g) ?? []).length, 1, 'one message, never a stack');

  for (const request of [
    async () => ({ ok: false, status: 500, json: async () => ({ detail: 'Falha nomeada' }) }),
    async () => ({ ok: true, status: 200, blob: async () => new Blob(['<html>erro</html>'], { type: 'text/html' }) }),
    async () => ({ ok: true, status: 200, blob: async () => new Blob(['not a pdf'], { type: 'application/pdf' }) })
  ]) {
    const tab = { document: { title: '', body: { textContent: '' } }, location: { href: '' }, closed: false, close() { this.closed = true; } };
    await assert.rejects(openPdfInNewTab({ request, filename: 'x.pdf', env: { ...env, openWindow: () => tab } }));
    assert.equal(tab.closed, true, 'no blank tab is left behind');
  }
});

test('H2: the Histórico download validates the PDF and revokes late', async () => {
  const scheduled = [];
  const clicks = [];
  const link = { click() { clicks.push([this.href, this.download]); }, remove() {} };
  await downloadPdf({
    request: async () => okPdf(), filename: 'fechamento-2026-12.pdf',
    env: { createObjectURL: () => 'blob:pdf-3', revokeObjectURL() {}, schedule: (callback, delay) => scheduled.push(delay), document: { createElement: () => link, body: { append() {} } } }
  });
  assert.deepEqual(clicks, [['blob:pdf-3', 'fechamento-2026-12.pdf']]);
  assert.deepEqual(scheduled, [PDF_URL_TTL_MS]);
});

test('H3: the lightbox actions cannot be stretched by the photo item rule', async () => {
  const styles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(styles, /\.photo-item > \.btn \{ width: 100%/);
  assert.doesNotMatch(styles, /\.photo-item \.btn \{/);
  assert.match(styles, /\.photo-lightbox \.btn \{ width: auto; \}/);
  assert.match(styles, /\.photo-lightbox-actions \{[^}]*justify-content: space-between/);
});

test('H4: a fresh draft starts today in its month and on day one outside it', () => {
  assert.equal(neutralDateForMonth('2026-12', '2026-12-17'), '2026-12-17');
  assert.equal(neutralDateForMonth('2026-11', '2026-12-17'), '2026-11-01');
  assert.equal(neutralDateForMonth('2027-01', '2026-12-17'), '2027-01-01');
  assert.equal(neutralDateForMonth('', '2026-12-17'), '2026-12-17');
  assert.equal(neutralDateForMonth(undefined, '2026-12-17'), '2026-12-17');
});

test('H6: only a gross window over the proposed twelve hours asks, by name', () => {
  const night = { date: '2026-12-01', start: '12:00', end: '08:00', attendance: 'BILLED' };
  const message = longVisitConfirmation(night);
  assert.match(message, /20h00 brutas/);
  assert.match(message, /01\/12\/2026 às 12:00/);
  assert.match(message, /08:00 do dia seguinte \(02\/12\/2026\)/);
  assert.equal(longVisitConfirmation({ ...night, start: '08:00', end: '20:00' }), '', 'exactly twelve hours never asks');
  assert.match(longVisitConfirmation({ ...night, start: '08:00', end: '20:01' }), /12h01 brutas.*do mesmo dia/);
  assert.equal(longVisitConfirmation({ ...night, attendance: 'ABSENCE' }), '', 'an absence has no window');
  assert.equal(longVisitConfirmation({ ...night, end: '12:00' }), '', 'equal times keep their current semantics, undecided here');
  // An edit asks only when the date, the times or the type change.
  assert.equal(longVisitConfirmation(night, { ...night }), '');
  assert.ok(longVisitConfirmation({ ...night, end: '09:00' }, night));
  assert.ok(longVisitConfirmation({ ...night, date: '2026-12-02' }, night));
  assert.ok(longVisitConfirmation({ ...night, attendance: 'UNBILLED_SERVICE' }, night));
});

test('H7: Minha conta does not offer a login-shaped password at rest', () => {
  const html = renderToStaticMarkup(React.createElement(Account, {
    shared: { user: { name: 'Operador', email: 'op@example.com' }, onUserChange() {}, onLogout() {} }
  }));
  assert.doesNotMatch(html, /necessária apenas para alterar o e-mail/, 'the profile password waits for an e-mail change');
  assert.match(html, /Alterar senha/, 'the password change form is untouched');
});

test('H9: a month without a closing is a preview, never a draft', () => {
  const counts = renderToStaticMarkup(React.createElement(VisitCounts, { entries: [], state: 'DRAFT', hasClosing: false }));
  assert.match(counts, /Sem fechamento · Prévia/);
  assert.doesNotMatch(counts, /Rascunho/);
  const draft = renderToStaticMarkup(React.createElement(VisitCounts, { entries: [], state: 'DRAFT', hasClosing: true }));
  assert.match(draft, /Rascunho/);
  const breakdown = renderToStaticMarkup(React.createElement(BillingBreakdown, {
    breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', visits: [], workedMinutes: 0, partsTotalCents: 0 },
    total: 0, state: null, hasClosing: false, onOpenEntries() {}
  }));
  assert.match(breakdown, /Total do mês · Sem fechamento · Prévia/);
});

test('H11/H14: an empty trash says why Esvaziar is disabled and reads local time', () => {
  const html = renderToStaticMarkup(React.createElement(TrashContents, {
    data: { clients: [], contracts: [] }, events: [], onRestore() {}, onPurge() {}, saving: false
  }));
  assert.match(html, /A lixeira está vazia/);
  assert.match(html, /Não há clientes na lixeira/);
  assert.match(html, /Não há contratos na lixeira/);
  assert.match(html, /aria-describedby="trash-purge-all-reason"/);
  const previous = process.env.TZ;
  process.env.TZ = 'America/Sao_Paulo';
  try {
    assert.equal(trashTimestamp('2026-12-17T12:00:00.000Z'), '17/12/2026 09:00', 'UTC noon is nine in São Paulo');
    assert.equal(trashTimestamp(''), 'Data indisponível');
    assert.equal(trashTimestamp('lixo'), 'Data indisponível');
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});

test('H12: the alta anchor moves every scoped module, manual navigation still moves one', () => {
  const contracts = [{ id: 'a', clientId: 'c1' }, { id: 'b', clientId: 'c2' }, { id: 'c', clientId: 'c3' }];
  const shared = { clientId: 'c1', contractId: 'a' };
  const before = withClient({}, 'entries', 'c1', contracts);
  const anchored = withAnchoredScope(before, { clientId: 'c2', contractId: 'b' });
  for (const module of ['overview', 'entries', 'equipment', 'parameters', 'closing']) {
    assert.deepEqual(scopeFor(module, anchored, shared, contracts), { clientId: 'c2', contractId: 'b' }, module);
  }
  const manual = withClient(anchored, 'entries', 'c3', contracts);
  assert.deepEqual(scopeFor('entries', manual, shared, contracts), { clientId: 'c3', contractId: 'c' });
  assert.deepEqual(scopeFor('parameters', manual, shared, contracts), { clientId: 'c2', contractId: 'b' }, 'R3-H02 survives the anchor');
});
