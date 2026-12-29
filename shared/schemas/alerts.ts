import { z } from 'zod';
import { OFFICIAL_URLS } from '../constants/sources.js';
import { DataAttributionSchema, IsoTimestampSchema, RiskLevelSchema } from './common.js';

export const AlertItemSchema = z.object({
  id: z.string(),
  domain: z.enum(['weather', 'flood', 'wildfire', 'air_quality']),
  severity: RiskLevelSchema,
  kind: z.literal('estimated_advisory'),
  title: z.string().min(1),
  summary: z.string().min(1),
  recommendations: z.array(z.string()).min(1),
  triggeredBy: z.array(z.string()).min(1),
  effectiveFrom: IsoTimestampSchema,
  effectiveUntil: IsoTimestampSchema.nullable().optional(),
  locationId: z.string(),
  officialReference: z.object({
    organism: z.literal('SMN'),
    label: z.string(),
    url: z.literal(OFFICIAL_URLS.smnAlerts),
  }),
  attribution: DataAttributionSchema,
});

export type AlertItem = z.infer<typeof AlertItemSchema>;
