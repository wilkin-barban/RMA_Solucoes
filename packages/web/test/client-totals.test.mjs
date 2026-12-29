import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeClientHistory } from '../src/modules/clientTotals.js';

const row = (month, contractId, total, status, parts = 0) => ({
  month, contractId, calculatedTotalCents: total, paymentStatus: status,
  parts: Array.from({ length: parts }, (_, i) => ({ id: `${month}-${contractId}-${i}` })),
});

// The Santa Clara shape: three paid fixed months, one paid hourly month with parts, one
// sent (pending) fixed month. Totals must read 11.940 / 9.960 / 1.980 in cents.
const santaClara = [
  row('2026-08', 'A', 150000, 'paid'),
  row('2026-09', 'A', 150000, 'paid'),
  row('2026-10', 'A', 150000, 'paid'),
  row('2026-11', 'B', 546000, 'paid', 3),
  row('2026-12', 'C', 198000, 'pending', 1),
];

test('the accumulated totals match the manual sum of the closings', () => {
  const summary = summarizeClientHistory(santaClara);
  assert.equal(summary.totalCents, 1194000);
  assert.equal(summary.paidCents, 996000);
  assert.equal(summary.pendingCents, 198000);
  assert.equal(summary.closings, 5);
  assert.equal(summary.parts, 4);
});

test('months come out ascending with their pending share', () => {
  const summary = summarizeClientHistory(santaClara);
  assert.deepEqual(summary.months.map(item => item.month), ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.equal(summary.months.at(-1).pendingCents, 198000);
  assert.equal(summary.months[0].pendingCents, 0);
});

test('the per-contract reading separates the three contracts', () => {
  const summary = summarizeClientHistory(santaClara);
  const byId = Object.fromEntries(summary.contracts.map(item => [item.contractId, item]));
  assert.equal(byId.A.totalCents, 450000);
  assert.equal(byId.A.closings, 3);
  assert.equal(byId.B.totalCents, 546000);
  assert.equal(byId.C.pendingCents, 198000);
});

test('two closings in one month add into a single bar', () => {
  const summary = summarizeClientHistory([row('2026-11', 'A', 100000, 'paid'), row('2026-11', 'B', 50000, 'pending')]);
  assert.equal(summary.months.length, 1);
  assert.equal(summary.months[0].totalCents, 150000);
  assert.equal(summary.months[0].pendingCents, 50000);
  assert.equal(summary.months[0].rows.length, 2);
});

test('empty and malformed input reads as zero, never as a crash', () => {
  assert.deepEqual(summarizeClientHistory([]).totalCents, 0);
  assert.deepEqual(summarizeClientHistory(null).months, []);
  assert.equal(summarizeClientHistory([{ month: '2026-01', contractId: 'x', calculatedTotalCents: null }]).totalCents, 0);
});
