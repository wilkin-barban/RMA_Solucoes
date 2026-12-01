import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateVisit, summarizeVisits } from '../dist/index.js';

const schedule = { normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 };
const visit = (date, start, end, extra = {}) => ({ date, start, end, attendance: 'BILLED', billingMode: 'HOURLY_FROM_FIRST_VISIT', priorVisits: 0, includedVisits: 0, holidays: [], lunch: false, dinner: false, ...extra });
const cases = [
  ['Row 28', '2026-01-22', '07:30', '12:00', 240, 0, 30, 96500],
  ['Row 93', '2026-03-28', '08:00', '14:00', 0, 360, 0, 171600],
  ['Row 96', '2026-03-31', '16:00', '20:10', 120, 130, 0, 101967],
  ['Row 235', '2026-08-17', '03:28', '23:59', 600, 240, 391, 529450],
  ['Row 236', '2026-08-18', '01:00', '12:00', 240, 0, 420, 311000],
  ['Row 251', '2026-09-02', '13:00', '18:35', 300, 35, 0, 116683]
];
for (const [name, date, start, end, normal, extra, special, amount] of cases) {
  test(`Excel parity: ${name}`, () => assert.deepEqual(calculateVisit(visit(date, start, end), schedule), { normalMinutes: normal, extraMinutes: extra, specialMinutes: special, totalMinutes: normal + extra + special, amountCents: amount }));
}

test('overnight shifts use each calendar day and holidays override weekend classification', () => {
  assert.deepEqual(calculateVisit(visit('2026-03-27', '23:30', '01:00', { holidays: ['2026-03-28'] }), schedule), { normalMinutes: 0, extraMinutes: 0, specialMinutes: 90, totalMinutes: 90, amountCents: 49500 });
  assert.deepEqual(calculateVisit(visit('2026-03-28', '23:00', '01:00'), schedule), { normalMinutes: 0, extraMinutes: 60, specialMinutes: 60, totalMinutes: 120, amountCents: 61600 });
});

test('meal deductions use configured lengths, stay within available buckets and preserve totals', () => {
  assert.deepEqual(calculateVisit(visit('2026-03-28', '08:00', '10:30', { lunch: true, dinner: true }), schedule), { normalMinutes: 0, extraMinutes: 30, specialMinutes: 0, totalMinutes: 30, amountCents: 14300 });
  assert.deepEqual(calculateVisit(visit('2026-03-27', '23:00', '01:00', { lunch: true }), schedule), { normalMinutes: 0, extraMinutes: 0, specialMinutes: 60, totalMinutes: 60, amountCents: 33000 });
  assert.deepEqual(calculateVisit(visit('2026-03-27', '17:30', '00:30', { lunch: true }), schedule), { normalMinutes: 0, extraMinutes: 270, specialMinutes: 120, totalMinutes: 390, amountCents: 194700 });
  assert.deepEqual(calculateVisit(visit('2026-03-27', '22:00', '00:01', { lunch: true }), schedule), { normalMinutes: 0, extraMinutes: 0, specialMinutes: 120, totalMinutes: 120, amountCents: 66000 });
});

test('explicit zero minutes are rejected for a selected meal', () => {
  assert.throws(() => calculateVisit(visit('2026-09-02', '08:00', '10:00', { lunch: true, lunchMinutes: 0 }), schedule));
  assert.throws(() => calculateVisit(visit('2026-09-02', '18:00', '20:00', { dinner: true, dinnerMinutes: 0 }), schedule));
});

test('weekday time bands and rates come from the active schedule', () => {
  const altered = { ...schedule, normalStart: '09:00', normalEnd: '17:00', extraEnd: '20:00', normalRateCents: 10000 };
  assert.deepEqual(calculateVisit(visit('2026-09-02', '08:00', '10:00'), altered), { normalMinutes: 60, extraMinutes: 0, specialMinutes: 60, totalMinutes: 120, amountCents: 43000 });
});

test('absence and non-billed or included visits cannot create charges', () => {
  assert.equal(calculateVisit(visit('2026-09-02', '13:00', '18:35', { attendance: 'ABSENCE' }), schedule).totalMinutes, 0);
  assert.equal(calculateVisit(visit('2026-09-02', '13:00', '18:35', { attendance: 'UNBILLED_SERVICE' }), schedule).amountCents, 0);
  assert.equal(calculateVisit(visit('2026-09-02', '13:00', '18:35', { billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2, priorVisits: 1 }), schedule).amountCents, 0);
  assert.equal(calculateVisit(visit('2026-09-02', '13:00', '18:35', { billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2, priorVisits: 2 }), schedule).amountCents, 116683);
});

test('monthly retainer is added once while included visits remain unbilled', () => {
  const included = calculateVisit(visit('2026-09-02', '13:00', '18:35', { billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 1, priorVisits: 0 }), schedule);
  const excess = calculateVisit(visit('2026-09-03', '08:00', '09:00', { billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 1, priorVisits: 1 }), schedule);
  const total = summarizeVisits([included, excess], { billingMode: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 50000 });
  assert.equal(total.amountCents, 70000);
  assert.equal(total.totalMinutes, 395);
  assert.throws(() => summarizeVisits([excess], { billingMode: 'HOURLY_FROM_FIRST_VISIT', retainerFeeCents: 50000 }));
});

test('invalid visit and summary inputs are rejected without mutating them', () => {
  const bad = visit('2026-02-30', '08:00', '09:00');
  const original = structuredClone(bad);
  assert.throws(() => calculateVisit(bad, schedule));
  assert.deepEqual(bad, original);
  const inconsistent = { normalMinutes: 10, extraMinutes: 0, specialMinutes: 0, totalMinutes: 11, amountCents: 0 };
  assert.throws(() => summarizeVisits([inconsistent]));
  assert.equal(inconsistent.totalMinutes, 11);
});

test('monthly summary sums rounded visit amounts and all minutes', () => {
  // The four real visits are documented in odd/tasks/design-prototypes.md, L7.
  const entries = [visit('2026-09-02', '13:00', '18:35'), visit('2026-09-10', '09:00', '14:00'), visit('2026-09-15', '08:00', '17:00'), visit('2026-09-17', '11:37', '19:00')].map(entry => calculateVisit(entry, schedule));
  assert.deepEqual(entries.map(({ normalMinutes, extraMinutes, specialMinutes, totalMinutes, amountCents }) => [normalMinutes, extraMinutes, specialMinutes, totalMinutes, amountCents]), [
    [300, 35, 0, 335, 116683], [300, 0, 0, 300, 100000], [540, 0, 0, 540, 180000], [383, 60, 0, 443, 156267]
  ]);
  assert.deepEqual(summarizeVisits(entries), { normalMinutes: 1523, extraMinutes: 95, specialMinutes: 0, totalMinutes: 1618, amountCents: 552950 });
  const oneMinute = calculateVisit(visit('2026-09-02', '08:00', '08:01'), schedule);
  assert.equal(summarizeVisits([oneMinute, oneMinute]).amountCents, 666);
});

test('absence without times is a zero visit and billable visits still require times', () => {
  const absence = { date: '2026-11-28', attendance: 'ABSENCE', billingMode: 'HOURLY_FROM_FIRST_VISIT', priorVisits: 0, includedVisits: 0, holidays: [], lunch: false, dinner: false };
  assert.deepEqual(calculateVisit(absence, schedule), { normalMinutes: 0, extraMinutes: 0, specialMinutes: 0, totalMinutes: 0, amountCents: 0 });
  assert.throws(() => calculateVisit({ ...absence, attendance: 'BILLED' }, schedule), /start and end times/);
});
