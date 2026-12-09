import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';

// R3-H05: the breakdown subtitle named the retainer modality in every contract.
const require = createRequire(import.meta.url);
const bundle = await build({ entryPoints: ['packages/web/src/modules/Overview.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { BillingBreakdown } = host.exports;

const subtitle = modality => {
  const html = renderToStaticMarkup(React.createElement(BillingBreakdown, { breakdown: { modality, visits: [], bands: {} }, total: 0 }));
  return /billing-hint">([^<]*)</.exec(html)?.[1] ?? '';
};

test('the breakdown subtitle follows the contract modality', () => {
  assert.match(subtitle('HOURLY_FROM_FIRST_VISIT'), /^Por hora, faixas e cada visita/);
  assert.match(subtitle('FIXED_MONTHLY'), /^Mensal fixo, faixas e cada visita/);
  assert.match(subtitle('RETAINER_WITH_INCLUDED_VISITS'), /^Abono, faixas e cada visita/);
  for (const modality of ['HOURLY_FROM_FIRST_VISIT', 'FIXED_MONTHLY', 'RETAINER_WITH_INCLUDED_VISITS']) {
    assert.doesNotMatch(subtitle(modality).replace(/^[^,]*,/, ''), /Abono/, 'only the retainer subtitle mentions the abono');
  }
});
