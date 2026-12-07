import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const bundle = await build({ entryPoints: ['packages/web/src/modules/Overview.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);

const breakdown = { modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 80000, includedVisits: 2, includedUsed: 2, excessVisits: 0, partsTotalCents: 0, visits: [] };

test('the breakdown stays uncontrolled for shared consumers and follows an owner that passes open', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile('packages/web/src/modules/Overview.jsx', 'utf8');
  // The open state is optional: Closing never passes it, so React never rewrites the attribute on
  // the data refreshes Closing sends, and the browser keeps the reader's choice. Overview passes
  // it, so the disclosure survives the module unmounting on navigation.
  assert.match(source, /open === undefined/, 'the owning module opts in instead of every consumer being controlled');

  const closed = renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { breakdown, total: 80000 }));
  assert.match(closed, /<details class="billing-details"/);
  assert.doesNotMatch(closed, /<details[^>]*open/, 'it renders collapsed on first paint without an owner');

  const opened = renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { breakdown, total: 80000, open: true }));
  assert.match(opened, /<details[^>]*open/, 'an owning module can restore an open panel');
});

test('the CNPJ field offers room for the full masked placeholder', async () => {
  const { readFile } = await import('node:fs/promises');
  const [panel, styles] = await Promise.all([
    readFile('packages/web/src/modules/parameters/ClientPanel.jsx', 'utf8'),
    readFile('packages/web/src/styles.css', 'utf8')
  ]);
  assert.match(panel, /className="field mt-1 [^"]*cnpj-field|className="field cnpj-field/, 'the CNPJ inputs opt into the wider field');
  assert.match(styles, /\.cnpj-field\s*\{[^}]*min-width:\s*1[0-9]rem/, 'the wider field sets a usable minimum width');
});

test('small icon controls expose a touch target of at least 44px', async () => {
  const { readFile } = await import('node:fs/promises');
  const styles = await readFile('packages/web/src/styles.css', 'utf8');
  const hit = /\.icon-btn[^{]*\{[^}]*min-height:\s*(4[4-9]|[5-9][0-9])px/;
  assert.match(styles, hit, 'icon buttons reach 44px');
  assert.match(styles, /min-width:\s*(4[4-9]|[5-9][0-9])px/, 'icon buttons are at least 44px wide');
});

test('a new contract copies the modality of the contract already selected for the client', async () => {
  const { readFile } = await import('node:fs/promises');
  const [parameters, forms] = await Promise.all([
    readFile('packages/web/src/modules/Parameters.jsx', 'utf8'),
    readFile('packages/web/src/modules/parameters/forms.js', 'utf8')
  ]);
  assert.match(forms, /export const blankContract = \(defaults = \{\}\)/, 'the blank contract accepts defaults');
  assert.match(parameters, /blankContract\(\{/, 'the new-contract form seeds its defaults from the current selection');
  assert.match(parameters, /contractType|mode/, 'the seeding names the fields it copies');
});
