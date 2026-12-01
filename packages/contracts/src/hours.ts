import { z } from 'zod';
import { attendanceTypeSchema, billingModeSchema } from './modes.js';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const date = z.iso.date();
const nonnegative = z.number().int().nonnegative().max(100_000_000);
export const rateScheduleSchema = z.strictObject({
  normalStart: time, normalEnd: time, extraEnd: time,
  normalRateCents: nonnegative, extraRateCents: nonnegative, specialRateCents: nonnegative,
  lunchMinutes: nonnegative.max(1440), dinnerMinutes: nonnegative.max(1440)
}).refine(s => s.normalStart < s.normalEnd && s.normalEnd < s.extraEnd, 'Time bands must be ordered')
  .describe('Resolve the schedule by the visit start date, including overnight visits. Cross-field validation enforced by the application, not by JSON Schema: normalStart < normalEnd < extraEnd.');
export type RateSchedule = z.infer<typeof rateScheduleSchema>;
export const visitCalculationSchema = z.strictObject({
  date, start: time.optional(), end: time.optional(), attendance: attendanceTypeSchema, billingMode: billingModeSchema,
  priorVisits: nonnegative, includedVisits: nonnegative, holidays: z.array(date), lunch: z.boolean(), dinner: z.boolean(),
  lunchMinutes: nonnegative.max(1440).optional(), dinnerMinutes: nonnegative.max(1440).optional()
}).refine(value => !(value.lunch && value.lunchMinutes === 0) && !(value.dinner && value.dinnerMinutes === 0), 'Selected meal duration must be positive')
  .describe('Cross-field validation enforced by the application, not by JSON Schema: an explicit selected meal duration must be positive.');
export type VisitCalculation = z.infer<typeof visitCalculationSchema>;
const resultNumber = z.number().int().nonnegative();
export const visitResultSchema = z.strictObject({ normalMinutes: resultNumber, extraMinutes: resultNumber, specialMinutes: resultNumber, totalMinutes: resultNumber, amountCents: resultNumber })
  .refine(result => result.normalMinutes + result.extraMinutes + result.specialMinutes === result.totalMinutes, 'Bucket totals must match worked minutes')
  .describe('Cross-field validation enforced by the application, not by JSON Schema: normalMinutes + extraMinutes + specialMinutes == totalMinutes.');
export type VisitResult = z.infer<typeof visitResultSchema>;
export const closingTermsSchema = z.discriminatedUnion('billingMode', [
  z.strictObject({ billingMode: z.literal('HOURLY_FROM_FIRST_VISIT'), retainerFeeCents: z.literal(0) }),
  z.strictObject({ billingMode: z.literal('RETAINER_WITH_INCLUDED_VISITS'), retainerFeeCents: resultNumber })
]);
export type ClosingTerms = z.infer<typeof closingTermsSchema>;
const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

/** The caller resolves the schedule using the visit's start date, including overnight visits. */
export function calculateVisit(rawVisit: VisitCalculation, rawSchedule: RateSchedule): VisitResult {
  const visit = visitCalculationSchema.parse(rawVisit);
  const schedule = rateScheduleSchema.parse(rawSchedule);
  const bucket = [0, 0, 0];
  const nonworkingBucket = [0, 0, 0];
  if (visit.attendance !== 'ABSENCE' && (!visit.start || !visit.end)) {
    throw Object.assign(new Error('Billable visits require start and end times'), { code: 'invalid_visit_times' });
  }
  const start = visit.start ? minutes(visit.start) : 0, end = visit.end ? minutes(visit.end) : 0;
  const startDate = new Date(`${visit.date}T00:00:00.000Z`);
  const holidays = new Set(visit.holidays);
  const duration = visit.attendance === 'ABSENCE' ? 0 : end < start ? end + 1440 - start : end - start;
  const normalStart = minutes(schedule.normalStart), normalEnd = minutes(schedule.normalEnd), extraEnd = minutes(schedule.extraEnd);
  let nonworking = false;
  for (let offset = 0; offset < duration; offset++) {
    const absolute = start + offset;
    const day = new Date(startDate.getTime() + Math.floor(absolute / 1440) * 86_400_000);
    const weekday = day.getUTCDay(), clock = absolute % 1440;
    const holiday = holidays.has(day.toISOString().slice(0, 10));
    nonworking ||= holiday || weekday === 0 || weekday === 6;
    const kind = holiday || weekday === 0 ? 2 : weekday === 6 ? 1 : clock >= normalStart && clock < normalEnd ? 0 : clock >= normalEnd && clock < extraEnd ? 1 : 2;
    bucket[kind]++;
    if (holiday || weekday === 0 || weekday === 6) nonworkingBucket[kind]++;
  }
  function deduct(preferred: number, amount: number, acrossBands: boolean) {
    let left = amount;
    const fallback = nonworking && bucket[preferred] === 0;
    const order = fallback || acrossBands ? [preferred, ...[0, 1, 2].filter(index => index !== preferred)] : [preferred];
    for (const index of order) {
      const available = fallback && !acrossBands ? nonworkingBucket[index] : bucket[index];
      const take = Math.min(available, left);
      const nonworkingTaken = fallback && !acrossBands ? take : Math.max(0, take - (bucket[index] - nonworkingBucket[index]));
      bucket[index] -= take;
      nonworkingBucket[index] -= nonworkingTaken;
      left -= take;
    }
  }
  if (visit.lunch) deduct(0, visit.lunchMinutes ?? schedule.lunchMinutes, visit.lunchMinutes !== undefined);
  if (visit.dinner) deduct(1, visit.dinnerMinutes ?? schedule.dinnerMinutes, visit.dinnerMinutes !== undefined);
  const [normalMinutes, extraMinutes, specialMinutes] = bucket;
  const included = visit.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' && visit.priorVisits < visit.includedVisits;
  const weighted = normalMinutes * schedule.normalRateCents + extraMinutes * schedule.extraRateCents + specialMinutes * schedule.specialRateCents;
  const amountCents = visit.attendance !== 'BILLED' || included ? 0 : Math.floor((weighted + 30) / 60);
  return { normalMinutes, extraMinutes, specialMinutes, totalMinutes: normalMinutes + extraMinutes + specialMinutes, amountCents };
}

export function summarizeVisits(visits: VisitResult[], terms: ClosingTerms = { billingMode: 'HOURLY_FROM_FIRST_VISIT', retainerFeeCents: 0 }): VisitResult {
  const parsed = z.array(visitResultSchema).parse(visits);
  const { retainerFeeCents } = closingTermsSchema.parse(terms);
  const result = parsed.reduce((sum, item) => ({ normalMinutes: sum.normalMinutes + item.normalMinutes, extraMinutes: sum.extraMinutes + item.extraMinutes, specialMinutes: sum.specialMinutes + item.specialMinutes, totalMinutes: sum.totalMinutes + item.totalMinutes, amountCents: sum.amountCents + item.amountCents }), { normalMinutes: 0, extraMinutes: 0, specialMinutes: 0, totalMinutes: 0, amountCents: retainerFeeCents });
  return visitResultSchema.parse(result);
}
