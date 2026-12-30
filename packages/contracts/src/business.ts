import { z } from 'zod';
import { rateScheduleSchema } from './hours.js';

const id = z.uuid();
const name = z.string().min(1).max(200).regex(/\S/, 'Must contain a non-whitespace character');
const count = z.number().int().nonnegative();
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const clientSchema = z.strictObject({ id, name, cnpj: z.string().regex(/^[0-9A-Z]{12}\d{2}$/).nullable().optional(), endereco: z.string().max(300).nullable().optional(), whatsapp: z.string().max(32).nullable().optional() });
export type Client = z.infer<typeof clientSchema>;
export const equipmentSchema = z.strictObject({ id, clientId: id, name });
export type Equipment = z.infer<typeof equipmentSchema>;
export const holidaySchema = z.strictObject({ date: z.iso.date(), name, scope: z.enum(['national', 'state', 'municipal']).optional(), enabled: z.boolean().optional(), version: count.optional() })
  .describe('Holiday calendar row. `version` is a database-wide monotonic revision. Echo the value you read when you PUT or PATCH /api/holidays/{date}: a stale revision is rejected with 409 holiday_version_conflict and nothing is written, and a stale revision never matches a recreated or reseeded date. Omitting `version` keeps the historical unconditional write for legacy callers, which can overwrite a concurrent change by design.');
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
  .describe('Closing transition, reopen and invoice operations can return HTTP 503 with {"error":"closing_busy","message":"Fechamento ocupado. Tente novamente."} while the database reports SQLITE_BUSY. The transaction is rolled back, so no change is committed; retrying after receiving this response is safe. A lost response is not covered. A transition to PAID is rejected with HTTP 409 {"error":"payment_validation_required","paymentEndpoint":"/api/closings/{id}/payment"}; payments must be registered through that validated endpoint. A PAID closing rejects invoice changes with HTTP 409 {"error":"paid_closing_immutable"}; reopening keeps the registered invoice so no replacement is forced.');
export type MonthlyClosing = z.infer<typeof monthlyClosingSchema>;
export const closingPaymentSchema = z.strictObject({
  id, closingId: id, source: z.enum(['MANUAL', 'LEGACY_PAID', 'LEGACY_AMBIGUOUS']),
  amountCents: count.nullable().optional(), payerCnpj: z.string().nullable().optional(), pixReference: z.string().nullable().optional(),
  paidAt: z.iso.datetime().nullable().optional(), paidBy: z.string().nullable().optional(), note: z.string().max(500).nullable().optional(),
  invoiceNumber: z.string().min(1).max(200).nullable().optional(), invoiceTotalCents: count.nullable().optional(),
  frozenTotalCents: count.nullable().optional(), createdAt: z.iso.datetime().nullable().optional()
}).describe('Payment history entry, returned in append order. Entries whose evidence is not durable yet (paymentHistoryStatus="pending_capture") carry the id the persisted allocator will use and are duplicated in pendingPayment; paymentHistoryStatus="reservation_conflict" means the stored reservation is owned by another payment: no preview id is claimed, and payment/reopen on that closing return 409 legacy_history_conflict without writing. PIX references are compared after JavaScript whitespace trimming and case folding; stored values are never rewritten. source=MANUAL is a validated payment with every payment field present. source=LEGACY_PAID imports the paid_* evidence of a closing that was PAID before this feature; LEGACY_PAID with null fields still proves the prior PAID state. source=LEGACY_AMBIGUOUS preserves paid_* data found on a non-paid closing without claiming a confirmed payment. Legacy entries keep the exact stored values (nulls stay null, including createdAt when the imported payment had no timestamp) and use a derived UUID; if that id is already taken, the importer assigns a different derived id inside the same transaction instead of replacing the existing row. Records survive reopening and their PIX reference can never be reused. Entries are returned in stable append order; use the array order, never createdAt, as the source of truth.');
export type ClosingPayment = z.infer<typeof closingPaymentSchema>;
export const closingPaymentInputSchema = z.strictObject({
  amountCents: count.max(100_000_000),
  payerCnpj: z.string().regex(/^(?:[0-9A-Za-z]{12}\d{2}|[0-9A-Za-z]{2}\.[0-9A-Za-z]{3}\.[0-9A-Za-z]{3}\/[0-9A-Za-z]{4}-\d{2})$/),
  pixReference: z.string().min(1).max(200).regex(/\S/), note: z.string().max(500).optional(),
  // The day the money was received may differ from the day it is recorded; without it the moment
  // of registration is kept.
  paidAt: z.iso.date().optional(), previousPaymentId: id.nullable().optional()
}).describe('Manual full payment request. There is no mismatch override: the external invoice total must not be below the frozen assessed total and the amount must equal the external invoice total, the payer CNPJ must match the client CNPJ, and previousPaymentId must match the latest appended history id after reopening a paid closing, including imported LEGACY_PAID or LEGACY_AMBIGUOUS evidence.');
export type ClosingPaymentInput = z.infer<typeof closingPaymentInputSchema>;
export const closingPaymentResultSchema = z.strictObject({ id, state: z.literal('PAID'), payment: closingPaymentSchema });
export type ClosingPaymentResult = z.infer<typeof closingPaymentResultSchema>;
const entryFields = { id, clientUuid: id, contractId: id, date: z.iso.date(), equipmentIds: z.array(id), lunch: z.boolean().optional(), dinner: z.boolean().optional(), chargeTreatment: z.enum(['INCLUDED', 'EXTRA']).optional(), lunchMinutes: count.max(1440).nullable().optional(), dinnerMinutes: count.max(1440).nullable().optional(), holiday: z.boolean().optional(), materials: z.array(materialSchema).optional(), attachments: z.array(attachmentSchema).optional(), note: z.string().optional() };
export const serviceEntrySchema = z.discriminatedUnion('attendance', [
  z.strictObject({ ...entryFields, attendance: z.literal('BILLED'), start: clock, end: clock }),
  z.strictObject({ ...entryFields, attendance: z.literal('UNBILLED_SERVICE'), start: clock, end: clock }),
  z.strictObject({ ...entryFields, attendance: z.literal('ABSENCE'), start: clock.optional(), end: clock.optional() })
]).refine(value => !(value.lunch && value.lunchMinutes === 0) && !(value.dinner && value.dinnerMinutes === 0), 'Selected meal duration must be positive')
  .describe('Cross-field validation enforced by the application, not by JSON Schema: an explicit selected meal duration must be positive.');
export type ServiceEntry = z.infer<typeof serviceEntrySchema>;
