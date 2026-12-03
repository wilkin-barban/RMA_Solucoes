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
    '/api/holidays': {
      get: {
        operationId: 'listHolidays',
        summary: 'List the holiday calendar ordered by date',
        responses: {
          200: { description: 'Holiday rows with their revision', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Holiday' } } } } },
          401: { description: 'unauthorized' }
        }
      },
      post: {
        operationId: 'registerHoliday',
        summary: 'Create a holiday or update name/scope of an existing date',
        description: 'Creation keeps the historical upsert behavior by date and never changes the enabled state. The write takes the next database-wide revision, so a date recreated after a delete starts above every revision ever issued and a stale client can never overwrite it.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['date', 'name', 'scope'], additionalProperties: false, properties: { date: { type: 'string', format: 'date' }, name: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' }, scope: { type: 'string', enum: ['national', 'state', 'municipal'] } } } } } },
        responses: {
          201: { description: 'Holiday stored with its new revision', content: { 'application/json': { schema: { $ref: '#/components/schemas/Holiday' } } } },
          400: { description: 'invalid_request: malformed date, name or scope' },
          401: { description: 'unauthorized' }
        }
      }
    },
    '/api/holidays/{date}': {
      parameters: [{ name: 'date', in: 'path', required: true, schema: { type: 'string', format: 'date' } }],
      put: {
        operationId: 'updateHoliday',
        summary: 'Change the name and scope of an existing holiday',
        description: 'The date is immutable and the enabled state is untouched. Send the revision you read: a stale revision, including one held for a deleted or reseeded date, is rejected with 409 holiday_version_conflict and nothing is written. Omitting the revision keeps the historical unconditional behavior for legacy callers.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name', 'scope'], additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' }, scope: { type: 'string', enum: ['national', 'state', 'municipal'] }, version: { type: 'integer', minimum: 0 } } } } } },
        responses: {
          200: { description: 'Holiday updated with its new revision', content: { 'application/json': { schema: { $ref: '#/components/schemas/Holiday' } } } },
          400: { description: 'invalid_request: malformed body' },
          401: { description: 'unauthorized' },
          404: { description: 'not_found: the date does not exist' },
          409: { description: 'holiday_version_conflict: the revision is stale and nothing was written' }
        }
      },
      patch: {
        operationId: 'setHolidayEnabled',
        summary: 'Activate or deactivate an existing holiday',
        description: 'Only the enabled flag changes; name, scope and date stay untouched. Send the revision you read: a stale revision is rejected with 409 holiday_version_conflict and nothing is written. A disabled holiday is not treated as a holiday when classifying visits.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['enabled'], properties: { enabled: { type: 'boolean' }, version: { type: 'integer', minimum: 0 } }, additionalProperties: false } } } },
        responses: {
          200: { description: 'Holiday with its new revision', content: { 'application/json': { schema: { $ref: '#/components/schemas/Holiday' } } } },
          400: { description: 'invalid_request: malformed body' },
          401: { description: 'unauthorized' },
          404: { description: 'not_found: the date does not exist' },
          409: { description: 'holiday_version_conflict: the revision is stale and nothing was written' }
        }
      },
      delete: {
        operationId: 'deleteHoliday',
        summary: 'Delete a holiday from the calendar',
        responses: {
          204: { description: 'Holiday deleted' },
          400: { description: 'invalid_request: malformed date' },
          401: { description: 'unauthorized' },
          404: { description: 'not_found: the date does not exist' }
        }
      }
    },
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
