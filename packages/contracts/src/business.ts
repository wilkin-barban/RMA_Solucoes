import { z } from 'zod';
import { rateScheduleSchema } from './hours.js';

const id = z.uuid();
const name = z.string().min(1).max(200).regex(/\S/, 'Must contain a non-whitespace character');
const count = z.number().int().nonnegative();
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const clientSchema = z.strictObject({ id, name, cnpj: z.string().regex(/^\d{14}$/).nullable().optional() });
export type Client = z.infer<typeof clientSchema>;
export const equipmentSchema = z.strictObject({ id, clientId: id, name });
export type Equipment = z.infer<typeof equipmentSchema>;
export const holidaySchema = z.strictObject({ date: z.iso.date(), name, scope: z.enum(['national', 'state', 'municipal']).optional(), enabled: z.boolean().optional() });
export type Holiday = z.infer<typeof holidaySchema>;
export const effectiveRateScheduleSchema = z.strictObject({ id, contractId: id, effectiveFrom: z.iso.date(), effectiveTo: z.iso.date().nullable().optional(), parameters: rateScheduleSchema })
  .refine(value => value.effectiveTo == null || value.effectiveTo >= value.effectiveFrom, 'Effective end must not precede start')
  .describe('Cross-field validation enforced by the application, not by JSON Schema: effectiveTo must not precede effectiveFrom.');
export type EffectiveRateSchedule = z.infer<typeof effectiveRateScheduleSchema>;
export const materialSchema = z.strictObject({ description: name, quantity: z.number().positive(), unitPriceCents: count.optional() });
export type Material = z.infer<typeof materialSchema>;
export const attachmentSchema = z.strictObject({ id, filename: z.string().min(1).max(255).regex(/^(?!\.{1,2}$)[^/\\\\\u0000-\u001f]+$/), contentType: z.string().min(1).max(100) });
export type Attachment = z.infer<typeof attachmentSchema>;
const contractV2Fields = { contractType: z.enum(['VARIABLE', 'FIXED_MONTHLY']).optional(), monthlyFeeCents: count.optional(), paymentTermDays: count.optional() };
export const contractSchema = z.discriminatedUnion('billingMode', [
  z.strictObject({ ...contractV2Fields, id, clientId: id, billingMode: z.literal('HOURLY_FROM_FIRST_VISIT'), includedVisits: z.literal(0), retainerFeeCents: z.literal(0) }),
  z.strictObject({ ...contractV2Fields, id, clientId: id, billingMode: z.literal('RETAINER_WITH_INCLUDED_VISITS'), includedVisits: count, retainerFeeCents: count })
]).refine(value => value.contractType !== 'FIXED_MONTHLY' || value.billingMode === 'HOURLY_FROM_FIRST_VISIT', 'Fixed contracts cannot have a variable retainer')
  .describe('Cross-field validation enforced by the application, not by JSON Schema: fixed contracts cannot have a variable retainer.');
export type Contract = z.infer<typeof contractSchema>;
export const closingStateSchema = z.enum(['DRAFT', 'SENT', 'BILLED', 'PAID']);
export const monthlyClosingSchema = z.strictObject({ id, contractId: id, month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), state: closingStateSchema })
  .describe('Closing transition, reopen and invoice operations can return HTTP 503 with {"error":"closing_busy","message":"Fechamento ocupado. Tente novamente."} while the database reports SQLITE_BUSY. The transaction is rolled back, so no change is committed; retrying after receiving this response is safe. A lost response is not covered.');
export type MonthlyClosing = z.infer<typeof monthlyClosingSchema>;
const entryFields = { id, clientUuid: id, contractId: id, date: z.iso.date(), equipmentIds: z.array(id), lunch: z.boolean().optional(), dinner: z.boolean().optional(), chargeTreatment: z.enum(['INCLUDED', 'EXTRA']).optional(), lunchMinutes: count.max(1440).nullable().optional(), dinnerMinutes: count.max(1440).nullable().optional(), holiday: z.boolean().optional(), materials: z.array(materialSchema).optional(), attachments: z.array(attachmentSchema).optional(), note: z.string().optional() };
export const serviceEntrySchema = z.discriminatedUnion('attendance', [
  z.strictObject({ ...entryFields, attendance: z.literal('BILLED'), start: clock, end: clock }),
  z.strictObject({ ...entryFields, attendance: z.literal('UNBILLED_SERVICE'), start: clock, end: clock }),
  z.strictObject({ ...entryFields, attendance: z.literal('ABSENCE'), start: clock.optional(), end: clock.optional() })
]).refine(value => !(value.lunch && value.lunchMinutes === 0) && !(value.dinner && value.dinnerMinutes === 0), 'Selected meal duration must be positive')
  .describe('Cross-field validation enforced by the application, not by JSON Schema: an explicit selected meal duration must be positive.');
export type ServiceEntry = z.infer<typeof serviceEntrySchema>;
