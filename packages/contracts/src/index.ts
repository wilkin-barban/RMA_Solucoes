import { z } from 'zod';

export const attendanceTypeSchema = z.enum(['BILLED', 'UNBILLED_SERVICE', 'ABSENCE']);
export type AttendanceType = z.infer<typeof attendanceTypeSchema>;
export const billingModeSchema = z.enum(['HOURLY_FROM_FIRST_VISIT', 'RETAINER_WITH_INCLUDED_VISITS']);
export type BillingMode = z.infer<typeof billingModeSchema>;
export const healthResponseSchema = z.strictObject({ status: z.literal('ok') });
export type HealthResponse = z.infer<typeof healthResponseSchema>;
