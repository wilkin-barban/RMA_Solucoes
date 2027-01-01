import test from 'node:test';
import assert from 'node:assert/strict';
import { evolutionBars, monthContractBreakdown, summarizeClientHistory, EVOLUTION_MAX_BAR_PX } from '../src/modules/clientTotals.js';
import { brlShort } from '../src/format.js';

const row = (month, contractId, total, status) => ({
  month, contractId, calculatedTotalCents: total, paymentStatus: status, parts: [],
});

// The Santa Clara shape, through the same summary the «Acumulado do cliente» panel prints:
// the chart must read the same months, the same Pago/Pendente split and the same totals.
const santaClara = [
  row('2026-08', 'A', 150000, 'paid'),
  row('2026-09', 'A', 150000, 'paid'),
  row('2026-10', 'A', 150000, 'paid'),
  row('2026-11', 'B', 546000, 'paid'),
  row('2026-12', 'C', 198000, 'pending'),
];

test('one bar per month, ascending, with the Pago/Pendente split intact', () => {
  const bars = evolutionBars(summarizeClientHistory(santaClara));
  assert.deepEqual(bars.map(bar => bar.month), ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  for (const bar of bars) assert.equal(bar.paidCents + bar.pendingCents, bar.totalCents);
  assert.equal(bars[3].paidCents, 546000);
  assert.equal(bars[3].pendingCents, 0);
  assert.equal(bars[4].paidCents, 0);
  assert.equal(bars[4].pendingCents, 198000);
});

test('bar heights are proportional to the largest month, which takes the full scale', () => {
  const bars = evolutionBars(summarizeClientHistory(santaClara));
  assert.equal(bars[3].heightPx, EVOLUTION_MAX_BAR_PX);
  assert.equal(bars[0].heightPx, Math.round((150000 / 546000) * EVOLUTION_MAX_BAR_PX));
  assert.equal(bars[4].heightPx, Math.round((198000 / 546000) * EVOLUTION_MAX_BAR_PX));
});

test('a mixed month keeps both segments and a zero month draws no bar', () => {
  const bars = evolutionBars(summarizeClientHistory([
    row('2026-11', 'A', 100000, 'paid'),
    row('2026-11', 'B', 50000, 'pending'),
    row('2026-12', 'A', 0, 'paid'),
  ]));
  assert.equal(bars.length, 2);
  assert.equal(bars[0].paidCents, 100000);
  assert.equal(bars[0].pendingCents, 50000);
  assert.equal(bars[1].heightPx, 0);
});

test('empty history yields no bars', () => {
  assert.deepEqual(evolutionBars(summarizeClientHistory([])), []);
  assert.deepEqual(evolutionBars(null), []);
});

test('the bar-top label drops the ,00 tail only when the value is whole', () => {
  // Intl prints the currency sign with a non-breaking space; normalise it so the
  // assertion speaks about the decimals, not about ICU spacing.
  const label = cents => brlShort(cents).replace(/ /g, ' ');
  assert.equal(label(150000), 'R$ 1.500');
  assert.equal(label(546000), 'R$ 5.460');
  assert.equal(label(0), 'R$ 0');
  assert.equal(label(198055), 'R$ 1.980,55');
});

// ---------------------------------------------------------------------------
// Modelo B (01/01/2027): the per-contract detail of one month. The identity the
// panel promises: a month's breakdown sums exactly to the total over its bar,
// and the months sum to the period total.
// ---------------------------------------------------------------------------

const rowS = (month, contractId, total, status, state) => ({
  month, contractId, calculatedTotalCents: total, paymentStatus: status, state, parts: [],
});
const mixed = [
  rowS('2026-08', 'A', 150000, 'paid', 'PAID'),
  rowS('2026-09', 'A', 150000, 'paid', 'PAID'),
  rowS('2026-09', 'B', 80000, 'pending', 'SENT'),
  rowS('2026-10', 'A', 150000, 'pending', 'BILLED'),
  rowS('2026-10', 'B', 80000, 'paid', 'PAID'),
];

test('monthContractBreakdown groups one month by contract, with totals and closing states', () => {
  const detail = monthContractBreakdown(summarizeClientHistory(mixed), '2026-09');
  assert.deepEqual(detail.map(entry => entry.contractId), ['A', 'B']);
  assert.equal(detail[0].totalCents, 150000);
  assert.deepEqual(detail[0].states, ['PAID']);
  assert.equal(detail[1].totalCents, 80000);
  assert.deepEqual(detail[1].states, ['SENT']);
  assert.equal(detail[1].pendingCents, 80000);
});

test('the breakdown of every month adds up to the total printed over its bar', () => {
  const summary = summarizeClientHistory(mixed);
  const bars = evolutionBars(summary);
  for (const bar of bars) {
    const parts = monthContractBreakdown(summary, bar.month);
    assert.equal(parts.reduce((sum, entry) => sum + entry.totalCents, 0), bar.totalCents, bar.month);
  }
  assert.equal(bars.reduce((sum, bar) => sum + bar.totalCents, 0), summary.totalCents,
    'the period total is the sum of the month totals');
});

test('two closings of one contract in one month are summed once, with both states kept', () => {
  const summary = summarizeClientHistory([
    rowS('2026-09', 'A', 100000, 'pending', 'SENT'),
    rowS('2026-09', 'A', 50000, 'pending', 'BILLED'),
    rowS('2026-09', 'B', 70000, 'paid', 'PAID'),
  ]);
  const detail = monthContractBreakdown(summary, '2026-09');
  assert.equal(detail.length, 2);
  const a = detail.find(entry => entry.contractId === 'A');
  assert.equal(a.totalCents, 150000);
  assert.deepEqual(a.states, ['SENT', 'BILLED']);
  assert.equal(detail.reduce((sum, entry) => sum + entry.totalCents, 0), 220000);
});

test('monthContractBreakdown of an unknown month or an empty summary is empty', () => {
  assert.deepEqual(monthContractBreakdown(summarizeClientHistory(mixed), '2027-01'), []);
  assert.deepEqual(monthContractBreakdown(null, '2026-09'), []);
  assert.deepEqual(monthContractBreakdown(summarizeClientHistory([]), '2026-09'), []);
});
