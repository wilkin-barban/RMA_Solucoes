import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { attendanceTypeSchema, billingModeSchema, healthResponseSchema, rateScheduleSchema, visitCalculationSchema, visitResultSchema, closingTermsSchema, clientSchema, contractSchema, equipmentSchema, holidaySchema, monthlyClosingSchema, serviceEntrySchema, effectiveRateScheduleSchema, materialSchema, attachmentSchema } from '../dist/index.js';

const jsonSchema = schema => {
  const { $schema, ...body } = z.toJSONSchema(schema);
  return body;
};
const document = {
  openapi: '3.1.0',
  info: { title: 'RMA API', version: '1.0.0' },
  paths: {
    '/api/health': { get: { operationId: 'getHealth', responses: { 200: { description: 'Database is available', content: { 'application/json': { schema: { $ref: '#/components/schemas/HealthResponse' } } } } } } }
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
