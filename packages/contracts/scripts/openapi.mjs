import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { attendanceTypeSchema, billingModeSchema, healthResponseSchema, rateScheduleSchema, visitCalculationSchema, visitResultSchema, closingTermsSchema, clientSchema, contractSchema, equipmentSchema, holidaySchema, monthlyClosingSchema, serviceEntrySchema, effectiveRateScheduleSchema, materialSchema, attachmentSchema, closingPaymentSchema, closingPaymentInputSchema, closingPaymentResultSchema } from '../dist/index.js';

const jsonSchema = schema => {
  const { $schema, ...body } = z.toJSONSchema(schema);
  return body;
};
const document = {
  openapi: '3.1.0',
  info: { title: 'RMA API', version: '1.0.0' },
  paths: {
    '/api/health': { get: { operationId: 'getHealth', responses: { 200: { description: 'Database is available', content: { 'application/json': { schema: { $ref: '#/components/schemas/HealthResponse' } } } } } } },
    '/api/closings/{id}/payment': { post: {
      operationId: 'registerClosingPayment',
      summary: 'Register the full manual PIX payment of a billed closing',
      description: 'Only a BILLED closing with a registered external invoice and a valid frozen snapshot can be paid. The amount must equal the external invoice total, the payer CNPJ must be valid and match the client CNPJ, and the PIX reference must be unique across all recorded payments (references are trimmed and compared case-insensitively). When payment history exists previousPaymentId must match the latest appended history id; this includes LEGACY_PAID evidence (even with all payment fields null) and LEGACY_AMBIGUOUS data preserved from legacy closings, so a repaid legacy closing always requires an explicit confirmation. History order is a stable append sequence returned in array order, never derived from supplied dates. Mismatches are rejected; there is no override. The response is HTTP 200 with the PAID closing and its durable payment record. HTTP 409 errors are invalid_transition, invoice_required, invalid_closing_snapshot, client_cnpj_required, client_cnpj_invalid, payer_cnpj_mismatch, payment_amount_mismatch, repayment_confirmation_required or pix_reference_reused.',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ClosingPaymentInput' } } } },
      responses: {
        200: { description: 'Closing marked as PAID and payment recorded', content: { 'application/json': { schema: { $ref: '#/components/schemas/ClosingPaymentResult' } } } },
        400: { description: 'invalid_request: malformed body or invalid payer CNPJ check digits' },
        401: { description: 'unauthorized' },
        404: { description: 'not_found' },
        409: { description: 'Validation rejected the payment and nothing was written' },
        503: { description: 'closing_busy: the transaction was rolled back and can be retried' }
      }
    } }
  },
  components: { schemas: {
    AttendanceType: jsonSchema(attendanceTypeSchema),
    BillingMode: jsonSchema(billingModeSchema),
    HealthResponse: jsonSchema(healthResponseSchema),
    RateSchedule: jsonSchema(rateScheduleSchema),
    VisitCalculation: jsonSchema(visitCalculationSchema),
    VisitResult: jsonSchema(visitResultSchema),
    ClosingTerms: jsonSchema(closingTermsSchema),
    Client: jsonSchema(clientSchema),
    Contract: jsonSchema(contractSchema),
    Equipment: jsonSchema(equipmentSchema),
    Holiday: jsonSchema(holidaySchema),
    MonthlyClosing: jsonSchema(monthlyClosingSchema),
    ClosingPayment: jsonSchema(closingPaymentSchema),
    ClosingPaymentInput: jsonSchema(closingPaymentInputSchema),
    ClosingPaymentResult: jsonSchema(closingPaymentResultSchema),
    ServiceEntry: jsonSchema(serviceEntrySchema),
    EffectiveRateSchedule: jsonSchema(effectiveRateScheduleSchema),
    Material: jsonSchema(materialSchema),
    Attachment: jsonSchema(attachmentSchema)
  } }
};
const target = new URL('../openapi.json', import.meta.url);
const expected = `${JSON.stringify(document, null, 2)}\n`;
if (process.argv.includes('--check')) {
  const actual = await readFile(target, 'utf8').catch(() => '');
  if (actual !== expected) { console.error('OpenAPI is stale; run npm run openapi --workspace @rma/contracts'); process.exitCode = 1; }
} else {
  await writeFile(target, expected);
}
