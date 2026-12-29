import { z } from 'zod';
import {
  DataAttributionSchema,
  IsoDateSchema,
  IsoTimestampSchema,
  RiskFactorSchema,
  RiskLevelSchema,
  SnapshotStatusSchema,
} from './common.js';
import {
  HydrologyStationSnapshotSchema,
  SudestadaMetricsSchema,
  TopographicZoneRiskSchema,
} from './hydrology.js';
import { LocationItemSchema } from './location.js';

export const RiverDischargePointSchema = z.object({
  date: IsoDateSchema,
  dischargeM3s: z.number().nonnegative().nullable(),
  ensembleMeanM3s: z.number().nonnegative().nullable().optional(),
  ensembleMedianM3s: z.number().nonnegative().nullable().optional(),
  ensembleP75M3s: z.number().nonnegative().nullable(),
  ensembleMaxM3s: z.number().nonnegative().nullable(),
  isForecast: z.boolean(),
});

export type RiverDischargePoint = z.infer<typeof RiverDischargePointSchema>;

export const FloodPluvialMetricsSchema = z.object({
  rain24hMm: z.number().nonnegative().nullable(),
  rain72hMm: z.number().nonnegative().nullable(),
  rain7dAntecedentMm: z.number().nonnegative().nullable(),
});

export type FloodPluvialMetrics = z.infer<typeof FloodPluvialMetricsSchema>;

export const FloodFluvialMetricsSchema = z.object({
  currentDischargeM3s: z.number().nonnegative().nullable(),
  peakForecast7dM3s: z.number().nonnegative().nullable(),
  peakForecastDate: IsoDateSchema.nullable(),
  baselineP50M3s: z.number().nonnegative().nullable(),
  baselineP75M3s: z.number().nonnegative().nullable(),
  baselineP90M3s: z.number().nonnegative().nullable(),
  baselineP97M3s: z.number().nonnegative().nullable().optional(),
  baselineMaxM3s: z.number().nonnegative().nullable(),
  ratioToMedian: z.number().nonnegative().nullable(),
  trend3dPct: z.number().nullable(),
});

export type FloodFluvialMetrics = z.infer<typeof FloodFluvialMetricsSchema>;

export const FloodHydrologySourceSchema = z.enum([
  'ina_real_gauge',
  'glofas_fallback',
  'pluvial_only',
]);
export type FloodHydrologySource = z.infer<typeof FloodHydrologySourceSchema>;

export const FloodRiskSnapshotSchema = z.object({
  location: LocationItemSchema.pick({ latitude: true, longitude: true, isInPba: true }),
  level: RiskLevelSchema,
  score: z.number().min(0).max(100),
  pluvialSubIndex: z.number().min(0).max(100).nullable(),
  fluvialSubIndex: z.number().min(0).max(100).nullable(),
  gaugeSubIndex: z.number().min(0).max(100).nullable().optional(),
  hydrologySource: FloodHydrologySourceSchema.optional(),
  fluvialApplicable: z.boolean(),
  pluvialMetrics: FloodPluvialMetricsSchema,
  fluvialMetrics: FloodFluvialMetricsSchema,
  primaryStation: HydrologyStationSnapshotSchema.nullable().optional(),
  corridorStations: z.array(HydrologyStationSnapshotSchema).optional(),
  sudestadaMetrics: SudestadaMetricsSchema.nullable().optional(),
  topographicZones: z.array(TopographicZoneRiskSchema).optional(),
  officialLinks: z
    .object({
      ina: z.string().url(),
      pna: z.string().url(),
    })
    .optional(),
  dischargeSeries: z.array(RiverDischargePointSchema).max(21),
  factors: z.array(RiskFactorSchema),
  limitations: z.array(z.string()),
  disclaimer: z.string(),
  status: SnapshotStatusSchema,
  attributions: z.array(DataAttributionSchema).min(1),
  generatedAt: IsoTimestampSchema,
});

export type FloodRiskSnapshot = z.infer<typeof FloodRiskSnapshotSchema>;
