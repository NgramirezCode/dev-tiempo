import { z } from 'zod';
import {
  DataAttributionSchema,
  IsoTimestampSchema,
  RiskLevelSchema,
  SnapshotStatusSchema,
} from './common.js';

export const HydrologyTrendSchema = z.enum(['rising', 'steady', 'falling', 'unknown']);
export type HydrologyTrend = z.infer<typeof HydrologyTrendSchema>;

export const HydrologyOfficialStatusSchema = z.enum([
  'low_water',
  'normal',
  'alert',
  'evacuation',
  'unknown',
]);
export type HydrologyOfficialStatus = z.infer<typeof HydrologyOfficialStatusSchema>;

export const HydrologyStationRoleSchema = z.enum(['primary', 'upstream', 'downstream', 'delta']);
export type HydrologyStationRole = z.infer<typeof HydrologyStationRoleSchema>;

export const TopographicZoneSchema = z.enum(['bluff_urban', 'riverfront_lowland', 'delta_islands']);
export type TopographicZone = z.infer<typeof TopographicZoneSchema>;

export const TopographicZoneRiskSchema = z.object({
  zone: TopographicZoneSchema,
  labelEs: z.string().min(1),
  elevationHintEs: z.string().min(1),
  level: RiskLevelSchema,
  score: z.number().min(0).max(100),
  summaryEs: z.string().min(1),
});
export type TopographicZoneRisk = z.infer<typeof TopographicZoneRiskSchema>;

export const SudestadaMetricsSchema = z.object({
  active: z.boolean(),
  severity: z.enum(['none', 'moderate', 'strong']),
  sustainedSeWindKmh: z.number().nonnegative().nullable(),
  maxSeGustKmh: z.number().nonnegative().nullable(),
  durationHoursNext24h: z.number().int().nonnegative(),
  dominantDirectionDeg: z.number().min(0).max(360).nullable(),
  bonusPoints: z.number().int().min(0).max(20),
});
export type SudestadaMetrics = z.infer<typeof SudestadaMetricsSchema>;

export const HydrologyStationSnapshotSchema = z.object({
  stationId: z.string().min(1),
  externalPortId: z.string().nullable(),
  seriesId: z.number().int().positive(),
  name: z.string().min(1),
  river: z.string().min(1),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  distanceKm: z.number().nonnegative(),
  role: HydrologyStationRoleSchema,
  corridorOrder: z.number().int().positive(),
  heightM: z.number(),
  previousHeightM: z.number().nullable(),
  delta24hM: z.number().nullable(),
  trend: HydrologyTrendSchema,
  officialStatus: HydrologyOfficialStatusSchema,
  alertLevelM: z.number().nullable(),
  evacuationLevelM: z.number().nullable(),
  lowWaterLevelM: z.number().nullable(),
  zeroIgnM: z.number().nullable(),
  marginToAlertM: z.number().nullable(),
  marginToEvacuationM: z.number().nullable(),
  observedAt: IsoTimestampSchema,
  isStale: z.boolean(),
  telemetryKind: z.enum(['pna_scale', 'sat2_hourly']),
  source: DataAttributionSchema,
});
export type HydrologyStationSnapshot = z.infer<typeof HydrologyStationSnapshotSchema>;

export const HydrologyCorridorFeedSchema = z.object({
  corridor: z.literal('parana-inferior-delta'),
  enabled: z.boolean(),
  circuitOpen: z.boolean().default(false),
  stations: z.array(HydrologyStationSnapshotSchema),
  status: SnapshotStatusSchema,
  attribution: DataAttributionSchema,
  generatedAt: IsoTimestampSchema,
});
export type HydrologyCorridorFeed = z.infer<typeof HydrologyCorridorFeedSchema>;
