import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { parameterError } from '../src/api.js';

const require = createRequire(import.meta.url);
const bundle = await build({ entryPoints: ['packages/web/src/modules/Overview.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);

test('monthly explanation identifies included visits and charged visits with their own rates', () => {
  const breakdown = { modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 10000, includedVisits: 1, includedUsed: 1, excessVisits: 1, visits: [
    { id: 'a', date: '2026-01-02', start: '08:00', end: '09:00', attendance: 'BILLED', included: true },
    { id: 'b', date: '2026-01-03', start: '08:00', end: '09:00', attendance: 'BILLED', included: false, normalMinutes: 60, extraMinutes: 0, specialMinutes: 0, amountCents: 20000, schedule: { effectiveFrom: '2026-01-01', normalRateCents: 20000, extraRateCents: 30000, specialRateCents: 40000 } }
  ] };
  const html = renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { breakdown, total: 30000 }));
  for (const value of ['Como este total foi calculado', '02/01/2026', '08:00', '09:00', '03/01/2026', '01/01/2026', '60 min', '200,00', '300,00']) assert.ok(html.includes(value), value);
});

test('included-only month does not invent a rate or charge', () => {
  const breakdown = { modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 10000, includedVisits: 2, includedUsed: 1, excessVisits: 0, visits: [{ id: 'a', date: '2026-01-02', start: '08:00', end: '09:00', included: true, schedule: null }] };
  const html = renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { breakdown, total: 10000 }));
  assert.match(html, /Sem tarifa adicional/);
  assert.doesNotMatch(html, /Vigência desde/);
  assert.match(html, /Visitas excedentes<\/span><strong[^>]*>0</);
  assert.match(html, /<details class="billing-details">/);
  assert.doesNotMatch(html, /<details[^>]*open/);
});

test('monthly band totals identify mixed tariffs and included minutes are not charged', () => {
  const breakdown = { modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 10000, includedVisits: 1, includedUsed: 1, excessVisits: 0, bands: { normal: { minutes: 90, rateCents: null, mixedRates: true, amountCents: 15000 }, extra: { minutes: 0, rateCents: null, amountCents: 0 }, special: { minutes: 0, rateCents: null, amountCents: 0 } }, visits: [{ id: 'a', date: '2026-01-02', start: '08:00', end: '09:00', included: true, amountCents: 0, normalMinutes: 60, schedule: { effectiveFrom: '2026-01-01', normalRateCents: 20000, extraRateCents: 30000, specialRateCents: 40000 } }] };
  const html = renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { breakdown, total: 10000 }));
  assert.match(html, /tarifas misturadas/i);
  assert.match(html, /90 min/);
  assert.match(html, /visita incluída[^<]*/i);
  assert.match(html, /sem cobrança adicional/i);
});

test('preview monthly context reports position by date and existing monthly totals', async () => {
  const bundle = await build({ entryPoints: ['packages/web/src/modules/Entries.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
  const entriesModule = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, entriesModule, entriesModule.exports);
  const breakdown = { modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 10000, includedVisits: 2, includedUsed: 2, excessVisits: 1, visits: [{ date: '2026-01-01', attendance: 'BILLED' }, { date: '2026-01-20', attendance: 'BILLED' }, { date: '2026-01-21', attendance: 'BILLED' }] };
  const html = renderToStaticMarkup(React.createElement(entriesModule.exports.PreviewContext, { breakdown, preview: { included: true }, date: '2026-01-10', attendance: 'BILLED', month: '2026-01' }));
  for (const text of ['2ª', 'incluída', '100,00', '2 de 2', 'excedentes: 1']) assert.ok(html.includes(text), text);
  assert.match(html, /antes desta prévia/i);
  const excess = renderToStaticMarkup(React.createElement(entriesModule.exports.PreviewContext, { breakdown, preview: { included: false }, date: '2026-01-22', attendance: 'BILLED', month: '2026-01' }));
  assert.match(excess, /2ª visita excedente/);
  const otherMonth = renderToStaticMarkup(React.createElement(entriesModule.exports.PreviewContext, { breakdown, preview: { included: true }, date: '2026-02-01', attendance: 'BILLED', month: '2026-01' }));
  assert.match(otherMonth, /outro mês/);
  assert.doesNotMatch(otherMonth, /visita cobrada do mês/);
});

test('missing schedule errors retain the actionable detail returned by the API', () => {
  assert.match(parameterError({ payload: { error: 'missing_rate_schedule', detail: 'Não há vigência em 2026-01-10; cadastre uma vigência para essa data.' } }), /2026-01-10/);
  const quotaShift = parameterError({ payload: { error: 'quota_shift_requires_rate', message: 'A visita de 18/09/2026 passaria a ser excedente e não há vigência que cubra essa data.', detail: 'Cadastre uma vigência.' } });
  assert.match(quotaShift, /18\/09\/2026/);
  assert.match(quotaShift, /Cadastre uma vigência/);
});

test('duplicate visit errors name the existing visit returned by the API', () => {
  const duplicate = parameterError({ payload: { error: 'duplicate_visit', message: 'Já existe uma visita com a mesma data, o mesmo horário e o mesmo tipo: 14/09/2026, das 09:00 às 10:00.', detail: 'Edite a visita existente em vez de criar outra.' } });
  assert.match(duplicate, /14\/09\/2026/);
  assert.match(duplicate, /09:00/);
  assert.match(duplicate, /edite a visita existente/i);
  const fallback = parameterError({ payload: { error: 'duplicate_visit' } });
  assert.match(fallback, /mesma data, o mesmo horário e o mesmo tipo/);
  assert.doesNotMatch(fallback, /Não foi possível concluir a operação/);
});

test('billing errors explain the cause and action', () => {
  for (const code of ['missing_rate_schedule', 'closed_month_immutable', 'coverage_gap', 'duplicate_effective_from', 'last_rate_schedule', 'client_trashed']) {
    const message = parameterError({ payload: { error: code } });
    assert.ok(message.length > 75, `${code}: ${message}`);
    assert.doesNotMatch(message, /Não foi possível concluir a operação/);
  }
});

test('category legend names every bar color and its meaning', () => {
  const html = renderToStaticMarkup(React.createElement(module.exports.CategoryLegend, { totals: { normalMinutes: 90, extraMinutes: 20, specialMinutes: 10, totalMinutes: 120 } }));
  for (const text of ['Normal', 'Extra', 'Especial', 'faixa diurna padrão', 'faixa estendida', 'noturno avançado, domingos e feriados', 'var(--color-band-normal)', 'var(--color-accent)', 'var(--color-success)', '75%', '16.7%', '8.3%']) assert.ok(html.includes(text), text);
});

test('status guide explains every closing state and marks the current one', () => {
  const html = renderToStaticMarkup(React.createElement(module.exports.StatusHelp, { state: 'SENT' }));
  for (const text of ['DRAFT', 'Rascunho', 'SENT', 'Enviado', 'BILLED', 'Faturado', 'PAID', 'Pago', 'atual', 'congelado', 'liquidada']) assert.ok(html.includes(text), text);
  assert.match(html, /status-guide-panel/);
  assert.match(html, /is-current/);
});

test('breakdown shows the current human-readable state beside its total in both views', () => {
  for (const [state, label] of [['DRAFT', 'Rascunho'], ['SENT', 'Enviado'], ['BILLED', 'Faturado'], ['PAID', 'Pago']]) {
    const html = renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { breakdown: { visits: [] }, total: 0, state }));
    assert.match(html, new RegExp(`billing-summary-total[\\s\\S]*?${label}[\\s\\S]*?</span>`));
  }
  for (const file of ['Overview', 'Closing']) {
    const source = readFileSync(`packages/web/src/modules/${file}.jsx`, 'utf8');
    assert.match(source, /<BillingBreakdown\b[^>]*\bstate=\{/);
  }
});

test('parts navigation is a button wired to the selected-scope entries view', () => {
  let opened = 0;
  const tree = module.exports.BillingBreakdown({ breakdown: { visits: [] }, total: 0, onOpenEntries: () => { opened++; } });
  function findButton(node) {
    if (!node || typeof node !== 'object') return null;
    if (node.type === 'button' && node.props.children === 'Lançamentos › Peças') return node;
    for (const child of React.Children.toArray(node.props?.children)) {
      const found = findButton(child);
      if (found) return found;
    }
    return null;
  }
  const button = findButton(tree);
  assert.ok(button, 'a native parts navigation button exists');
  assert.equal(button.props.type, 'button');
  button.props.onClick();
  assert.equal(opened, 1);
  for (const file of ['Overview', 'Closing']) {
    const source = readFileSync(`packages/web/src/modules/${file}.jsx`, 'utf8');
    assert.match(source, /<BillingBreakdown\b[^\n]*\bonOpenEntries=\{\(\) => shared\.openModule\('entries'\)\}/);
  }
});

test('the breakdown lines add up to the total when the month has parts', () => {
  const breakdown = {
    modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 80000, includedVisits: 2, includedUsed: 2, excessVisits: 1, partsTotalCents: 12000,
    visits: [
      { id: 'a', date: '2026-12-02', start: '08:00', end: '10:00', attendance: 'BILLED', included: true, amountCents: 0 },
      { id: 'b', date: '2026-12-09', start: '08:00', end: '12:00', attendance: 'BILLED', included: false, normalMinutes: 240, extraMinutes: 0, specialMinutes: 0, amountCents: 72000, schedule: { effectiveFrom: '2026-01-01', normalRateCents: 18000, extraRateCents: 24000, specialRateCents: 30000 } }
    ]
  };
  // 800 (abono) + 720 (visita excedente) + 120 (peça) = 1640
  const html = renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { breakdown, total: 164000 }));
  assert.match(html, /Peças/, 'the parts line exists');
  assert.match(html, /120,00/, 'the parts amount is shown');
  assert.match(html, /total das linhas/i, 'a line totals row exists');
  assert.match(html, /1\.640,00/, 'the reconciled total is shown');
});

test('hourly from the first visit reconciles visits and parts to the monthly total', () => {
  const breakdown = { modality: 'HOURLY_FROM_FIRST_VISIT', partsTotalCents: 3500, visits: [
    { id: 'hourly', date: '2026-12-02', amountCents: 12500 }
  ] };
  const html = renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { breakdown, total: 16000 }));
  assert.match(html, /Visitas do mês \(1\)<\/span><strong[^>]*>R\$[^<]*125,00/);
  assert.match(html, /Peças do mês<\/span><strong[^>]*>R\$[^<]*35,00/);
  assert.match(html, /Total das linhas<\/span><strong[^>]*>R\$[^<]*160,00/);
  assert.doesNotMatch(html, /billing-note--warn/);
});

test('reconciliation warning appears only when the lines differ from the total', () => {
  const breakdown = { modality: 'HOURLY_FROM_FIRST_VISIT', partsTotalCents: 3500, visits: [{ id: 'a', date: '2026-12-02', amountCents: 12500 }] };
  const render = total => renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { breakdown, total }));
  assert.match(render(17000), /class="billing-note billing-note--warn" role="status"[^>]*>O total das linhas[^<]*160,00[^<]*170,00/);
  assert.doesNotMatch(render(16000), /billing-note--warn/);
});

test('a fixed monthly contract shows its monthly fee as a line, not only inside the total', () => {
  const breakdown = {
    modality: 'FIXED_MONTHLY', fixedFeeCents: 50000, includedVisits: 0, includedUsed: 0, excessVisits: 2, partsTotalCents: 9500,
    visits: [
      { id: 'a', date: '2026-12-07', start: '14:00', end: '15:00', attendance: 'BILLED', included: false, normalMinutes: 60, extraMinutes: 0, specialMinutes: 0, amountCents: 20000, schedule: { effectiveFrom: '2026-01-01', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000 } },
      { id: 'b', date: '2026-12-08', start: '10:00', end: '11:00', attendance: 'BILLED', included: false, normalMinutes: 0, extraMinutes: 0, specialMinutes: 60, amountCents: 33000, schedule: { effectiveFrom: '2026-01-01', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000 } }
    ]
  };
  // 500 mensalidade + 200 + 330 + 95 = 1125
  const html = renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { breakdown, total: 112500 }));
  assert.match(html, /Mensalidade/, 'the fixed fee has its own line');
  assert.match(html, /500,00/, 'the fee amount is shown');
  assert.match(html, /Peças/);
  assert.match(html, /95,00/);
  assert.match(html, /1\.125,00/);
});

test('each visit shows the parts changed in it, crossed by entry id', () => {
  const breakdown = {
    modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 80000, includedVisits: 2, includedUsed: 2, excessVisits: 1, partsTotalCents: 12000,
    parts: [
      { id: 'p1', entryId: 'a', name: 'Resistência do forno', costCents: 12000 },
      { id: 'p2', entryId: 'visita-sumida', name: 'Peça sem visita', costCents: 500 }
    ],
    visits: [
      { id: 'a', date: '2026-12-02', start: '08:00', end: '10:00', attendance: 'BILLED', included: true, amountCents: 0 },
      { id: 'b', date: '2026-12-09', start: '08:00', end: '12:00', attendance: 'BILLED', included: false, normalMinutes: 240, extraMinutes: 0, specialMinutes: 0, amountCents: 72000, schedule: { effectiveFrom: '2026-01-01', normalRateCents: 18000, extraRateCents: 24000, specialRateCents: 30000 } }
    ]
  };
  // 800 (abono) + 720 (visita excedente) + 120 (peças) = 1640
  const html = renderToStaticMarkup(React.createElement(module.exports.BillingBreakdown, { breakdown, total: 164000 }));
  assert.match(html, /Peça: Resistência do forno/, 'the part is named under a visit');
  // The part reads as part of its own visit: after the 02/12 visit and before the 09/12 one.
  const visitA = html.indexOf('02/12/2026');
  const partAt = html.indexOf('Resistência do forno');
  const visitB = html.indexOf('09/12/2026');
  assert.ok(visitA !== -1 && partAt > visitA && (visitB === -1 || partAt < visitB), 'the part is printed between its visit and the next one');
  // A part whose visit is not in the month is not attached to any visit.
  assert.doesNotMatch(html, /Peça sem visita/);
  // The aggregated parts line still closes the account, unduplicated.
  assert.match(html, /Peças do mês<\/span><strong[^>]*>R\$[^<]*120,00/);
});
