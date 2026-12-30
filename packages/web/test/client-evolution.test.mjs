import test from 'node:test';
import assert from 'node:assert/strict';
import { evolutionBars, summarizeClientHistory, EVOLUTION_MAX_BAR_PX } from '../src/modules/clientTotals.js';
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
