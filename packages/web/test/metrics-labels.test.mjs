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

test('band and registered hours are distinctly labeled and explained alongside their values', () => {
  const html = renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { total: 0, breakdown: {
    workedMinutes: 120, bands: { normal: { minutes: 90, rateCents: null, amountCents: 0 } }, visits: []
  } }));
  assert.match(html, /Horas de faixas \(líquidas\)/);
  assert.match(html, /Horas registradas \(brutas\)/);
  assert.match(html, /refeições/i);
  assert.match(html, /antes de descontar/i);
  assert.match(html, /90 min/);
  assert.match(html, /2h/);
});

test('visit counts charge only visits worth more than zero', () => {
  const html = renderToStaticMarkup(React.createElement(module.exports.VisitCounts, {
    entries: [{ attendance: 'BILLED', included: true, amountCents: 0 }, { attendance: 'BILLED', amountCents: 100 }, { attendance: 'UNBILLED_SERVICE', amountCents: 0 }, { attendance: 'ABSENCE', amountCents: 0 }], state: 'DRAFT'
  }));
  assert.match(html, /Com cobrança<\/dt><dd[^>]*>1<\/dd>/, 'the included R$ 0,00 visit charges nothing beyond the quota');
  assert.match(html, /Sem cobrança adicional<\/dt><dd[^>]*>3<\/dd>/);
});

test('visit counts on a quota contract read the treatment, not the amount (Santa Clara)', () => {
  const entries = [
    { attendance: 'BILLED', included: true, amountCents: 0 },
    { attendance: 'BILLED', included: true, amountCents: 0 },
    { attendance: 'BILLED', included: false, amountCents: 5000 },
    { attendance: 'ABSENCE', amountCents: 0 }
  ];
  const fixed = renderToStaticMarkup(React.createElement(module.exports.VisitCounts, {
    entries, state: 'DRAFT', modality: 'FIXED_MONTHLY'
  }));
  assert.match(fixed, /Cobertas pela mensalidade<\/dt><dd[^>]*>2<\/dd>/, 'covered visits are counted by inclusion, not by their R$ 0,00');
  assert.match(fixed, /Com cobrança extra<\/dt><dd[^>]*>1<\/dd>/);
  assert.doesNotMatch(fixed, /Com cobrança<\/dt>/, 'the amount-based label disappears on a quota contract');

  const retainer = renderToStaticMarkup(React.createElement(module.exports.VisitCounts, {
    entries, state: 'DRAFT', modality: 'RETAINER_WITH_INCLUDED_VISITS'
  }));
  assert.match(retainer, /Cobertas pelo abono<\/dt><dd[^>]*>2<\/dd>/);
  assert.match(retainer, /Com cobrança extra<\/dt><dd[^>]*>1<\/dd>/);

  const hourly = renderToStaticMarkup(React.createElement(module.exports.VisitCounts, {
    entries, state: 'DRAFT', modality: 'HOURLY_FROM_FIRST_VISIT'
  }));
  assert.match(hourly, /Com cobrança<\/dt><dd[^>]*>1<\/dd>/, 'an hourly month keeps the amount-based reading');
});
