import { z } from 'zod';

export * from './modes.js';
export * from './hours.js';
export * from './business.js';
export const healthResponseSchema = z.strictObject({ status: z.literal('ok') });
export type HealthResponse = z.infer<typeof healthResponseSchema>;
