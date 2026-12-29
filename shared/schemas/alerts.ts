import { z } from 'zod';
import { OFFICIAL_URLS } from '../constants/sources.js';
import { DataAttributionSchema, IsoTimestampSchema, RiskLevelSchema } from './common.js';

export const OfficialReferenceSchema = z.object({
  organism: z.enum(['SMN', 'PNA', 'INA']),
  label: z.string().min(1),
  url: z.enum([OFFICIAL_URLS.smnAlerts, OFFICIAL_URLS.pnaAlturas, OFFICIAL_URLS.inaPortal]),
});

export type OfficialReference = z.infer<typeof OfficialReferenceSchema>;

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
  officialReference: OfficialReferenceSchema,
  officialReferences: z.array(OfficialReferenceSchema).min(1).optional(),
  attribution: DataAttributionSchema,
});

export type AlertItem = z.infer<typeof AlertItemSchema>;
