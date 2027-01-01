import test from 'node:test';
import assert from 'node:assert/strict';
import { closingComposition } from '../src/modules/clientTotals.js';

// The composition of one contract's fechamento inside the «Detalhe» of the
// Evolução do cliente (Visão geral, 01/01/2027): derived from the very summary
// Fechamento prints — `summarizeMonth`'s return, frozen snapshot included — so
// the two modules can never tell two different stories about the same month.
// The identity under test: fee + visits + parts rebuilds the closing total.

const visit = (over = {}) => ({
  id: 'v1', date: '2026-12-05', start: '22:00', end: '06:00', attendance: 'BILLED',
  included: false, amountCents: 0, normalMinutes: 0, extraMinutes: 0, specialMinutes: 0,
  totalMinutes: 0, workedMinutes: 0, schedule: null, ...over
});
const summary = ({ visits = [], parts = [], partsTotalCents = 0, totalCents = 0, breakdown = {} }) => ({
  contractId: 'ct', month: '2026-12', state: 'PAID', hasClosing: true,
  entries: visits, parts, partsTotalCents,
  totals: { normalMinutes: 0, extraMinutes: 0, specialMinutes: 0, totalMinutes: 0, amountCents: totalCents },
  breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', retainerFeeCents: 0, includedVisits: 0, includedUsed: 0, workedMinutes: 0, excessVisits: 0, bands: {}, visits, ...breakdown }
});

test('an hourly month composes charged visits, a courtesy visit and parts up to the total', () => {
  const composition = closingComposition(summary({
    visits: [visit({ amountCents: 90000 }), visit({ id: 'v2', amountCents: 80000 }), visit({ id: 'v3', attendance: 'UNBILLED_SERVICE' })],
    parts: [{ id: 'p1', entryId: 'v1', name: 'Compressor', costCents: 30000 }, { id: 'p2', entryId: 'v1', name: 'Termostato', costCents: 25000 }],
    partsTotalCents: 55000, totalCents: 225000
  }));
  assert.equal(composition.feeKind, null);
  assert.equal(composition.feeCents, 0);
  assert.deepEqual(composition.visits, { charged: 2, included: 0, courtesy: 1, absence: 0 });
  assert.equal(composition.visitsCents, 170000, 'only charged visits carry money; courtesy rides at zero');
  assert.equal(composition.partsCount, 2);
  assert.equal(composition.partsTotalCents, 55000);
  assert.equal(composition.totalCents, 225000);
  assert.equal(composition.reconciles, true, 'fee + visits + parts rebuilds the closing total');
});

test('a retainer month reads its fee line and counts included, excess and courtesy visits', () => {
  const composition = closingComposition(summary({
    visits: [
      visit({ included: true }), visit({ id: 'v2', included: true }),
      visit({ id: 'v3', amountCents: 40000 }), visit({ id: 'v4', attendance: 'UNBILLED_SERVICE' })
    ],
    parts: [{ id: 'p1', entryId: 'v3', name: 'Placa', costCents: 10000 }],
    partsTotalCents: 10000, totalCents: 130000,
    breakdown: { modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 80000, includedVisits: 2, includedUsed: 2, excessVisits: 1 }
  }));
  assert.equal(composition.feeKind, 'retainer');
  assert.equal(composition.feeCents, 80000);
  assert.equal(composition.includedVisits, 2);
  assert.equal(composition.includedUsed, 2);
  assert.deepEqual(composition.visits, { charged: 1, included: 2, courtesy: 1, absence: 0 });
  assert.equal(composition.visitsCents, 40000, 'included visits are paid by the abono, never twice');
  assert.equal(composition.reconciles, true);
});

test('a fixed month reads the mensalidade line and counts an absence without money', () => {
  const composition = closingComposition(summary({
    visits: [visit({ included: true }), visit({ id: 'v2', amountCents: 30000 }), visit({ id: 'v3', attendance: 'ABSENCE', start: null, end: null })],
    totalCents: 180000,
    breakdown: { modality: 'FIXED_MONTHLY', fixedFeeCents: 150000 }
  }));
  assert.equal(composition.feeKind, 'fixed');
  assert.equal(composition.feeCents, 150000);
  assert.deepEqual(composition.visits, { charged: 1, included: 1, courtesy: 0, absence: 1 });
  assert.equal(composition.visitsCents, 30000);
  assert.equal(composition.partsCount, 0);
  assert.equal(composition.reconciles, true);
});

test('a composition that does not rebuild the total says so instead of hiding it', () => {
  const composition = closingComposition(summary({
    visits: [visit({ amountCents: 10000 })], totalCents: 99999
  }));
  assert.equal(composition.reconciles, false);
});

test('a missing or shapeless summary has no composition', () => {
  assert.equal(closingComposition(null), null);
  assert.equal(closingComposition(undefined), null);
  assert.equal(closingComposition({}), null);
  assert.equal(closingComposition([]), null);
  assert.equal(closingComposition({ totals: { amountCents: 100 } }), null, 'no breakdown, no composition');
});
