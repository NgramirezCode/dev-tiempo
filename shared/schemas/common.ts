import { z } from 'zod';

// Desactivar JIT de Zod v4 para cumplir CSP estricta `script-src 'self'` sin sondeos `new Function`/`eval`
z.config({ jitless: true });

export const RiskLevelSchema = z.enum(['low', 'moderate', 'high', 'very_high']);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const SnapshotStatusSchema = z.enum(['ok', 'degraded', 'offline_cache']);
export type SnapshotStatus = z.infer<typeof SnapshotStatusSchema>;

export const IsoTimestampSchema = z.string().datetime({ offset: true });
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const DataAttributionSchema = z.object({
  sourceId: z.enum([
    'open-meteo-forecast',
    'met-norway-compact',
    'open-meteo-air-quality',
    'open-meteo-geocoding',
    'open-meteo-flood',
    'ina-siyah',
    'nasa-firms-viirs',
    'estimated-rules',
  ]),
  sourceName: z.string().min(1),
  license: z.string().min(1),
  licenseUrl: z.string().url(),
  sourceUrl: z.string().url(),
  fetchedAt: IsoTimestampSchema,
  dataTimestamp: IsoTimestampSchema,
  isFallback: z.boolean().default(false),
  isStale: z.boolean().default(false),
  notes: z.string().optional(),
});

export type DataAttribution = z.infer<typeof DataAttributionSchema>;

export const ApiErrorCodeSchema = z.enum([
  'INVALID_PARAMS',
  'OUT_OF_RANGE_COORDS',
  'RATE_LIMITED',
  'UPSTREAM_TIMEOUT',
  'UPSTREAM_UNAVAILABLE',
  'UPSTREAM_INVALID_PAYLOAD',
  'MISSING_CONFIG',
  'FIRMS_KEY_MISSING',
  'INTERNAL_ERROR',
]);

export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const TypedApiErrorSchema = z.object({
  error: z.object({
    code: ApiErrorCodeSchema,
    message: z.string(),
    userMessage: z.string(),
    retryable: z.boolean(),
    retryAfterSeconds: z.number().int().positive().nullable().optional(),
    httpStatus: z.number().int().min(400).max(599),
    source: z.string().optional(),
    requestId: z.string().optional(),
    timestamp: IsoTimestampSchema,
  }),
});

export type TypedApiError = z.infer<typeof TypedApiErrorSchema>;

export const RiskFactorSchema = z.object({
  id: z.string(),
  domain: z.enum([
    'pluvial',
    'fluvial',
    'hydrology',
    'sudestada',
    'meteorological',
    'hotspots',
    'smoke',
    'system',
  ]),
  label: z.string(),
  valueFormatted: z.string(),
  impact: RiskLevelSchema,
});

export type RiskFactor = z.infer<typeof RiskFactorSchema>;

export const RiskAssessmentSchema = z.object({
  level: RiskLevelSchema,
  score: z.number().min(0).max(100),
  factors: z.array(RiskFactorSchema),
  limitations: z.array(z.string()),
  disclaimer: z.string(),
  status: SnapshotStatusSchema,
  generatedAt: IsoTimestampSchema,
});

export type RiskAssessment = z.infer<typeof RiskAssessmentSchema>;

export const CoordinatesQuerySchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lon: z.coerce.number().finite().min(-180).max(180),
});

export type CoordinatesQuery = z.infer<typeof CoordinatesQuerySchema>;

export const GeocodeQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2, 'Ingresá al menos 2 caracteres.')
    .max(80, 'La búsqueda es demasiado larga.')
    .regex(/^[\p{L}\p{N}\s.,'-]{2,80}$/u, 'Caracteres no permitidos en la búsqueda.'),
});

export type GeocodeQuery = z.infer<typeof GeocodeQuerySchema>;

export const WildfireDaysSchema = z.coerce.number().int().min(1).max(2).default(2);

export const WildfireQuerySchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90).optional(),
  lon: z.coerce.number().finite().min(-180).max(180).optional(),
  days: WildfireDaysSchema,
});

export type WildfireQuery = z.infer<typeof WildfireQuerySchema>;
