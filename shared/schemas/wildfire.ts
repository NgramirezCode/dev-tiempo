import { z } from 'zod';
import {
  DataAttributionSchema,
  IsoTimestampSchema,
  RiskFactorSchema,
  RiskLevelSchema,
  SnapshotStatusSchema,
} from './common.js';
import { LocationItemSchema } from './location.js';

export const FireConfidenceSchema = z.enum(['low', 'nominal', 'high']);
export type FireConfidence = z.infer<typeof FireConfidenceSchema>;

export const WildfireConfigStatusSchema = z.enum(['OK', 'MISSING_CONFIG']);
export type WildfireConfigStatus = z.infer<typeof WildfireConfigStatusSchema>;

export const FireHotspotSchema = z.object({
  id: z.string(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  acquiredAt: IsoTimestampSchema,
  acqDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  acqTime: z.string().regex(/^\d{4}$/),
  satellite: z.string(),
  instrument: z.string(),
  confidence: FireConfidenceSchema,
  frpMw: z.number().nonnegative().nullable(),
  brightTi4K: z.number().positive().nullable(),
  dayNight: z.enum(['D', 'N']),
  distanceKm: z.number().nonnegative().nullable().optional(),
  bearingDeg: z.number().min(0).max(360).nullable().optional(),
});

export type FireHotspot = z.infer<typeof FireHotspotSchema>;

export const FireHotspotFeatureSchema = z.object({
  type: z.literal('Feature'),
  id: z.string(),
  geometry: z.object({
    type: z.literal('Point'),
    coordinates: z.tuple([z.number(), z.number()]),
  }),
  properties: z.object({
    id: z.string(),
    acquiredAt: IsoTimestampSchema,
    acqDate: z.string(),
    acqTime: z.string(),
    satellite: z.string(),
    instrument: z.string(),
    confidence: FireConfidenceSchema,
    frpMw: z.number().nonnegative().nullable(),
    brightTi4K: z.number().positive().nullable(),
    dayNight: z.enum(['D', 'N']),
    distanceKm: z.number().nonnegative().nullable().optional(),
    bearingDeg: z.number().min(0).max(360).nullable().optional(),
  }),
});

export type FireHotspotFeature = z.infer<typeof FireHotspotFeatureSchema>;

export const FireHotspotFeatureCollectionSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(FireHotspotFeatureSchema),
});

export type FireHotspotFeatureCollection = z.infer<typeof FireHotspotFeatureCollectionSchema>;

export const WildfireHotspotsFeedSchema = z.object({
  bbox: z.string(),
  days: z.number().int().min(1).max(2),
  configStatus: WildfireConfigStatusSchema,
  status: SnapshotStatusSchema,
  hotspots: z.array(FireHotspotSchema),
  geojson: FireHotspotFeatureCollectionSchema,
  messageEs: z.string().optional(),
  attribution: DataAttributionSchema,
  generatedAt: IsoTimestampSchema,
});

export type WildfireHotspotsFeed = z.infer<typeof WildfireHotspotsFeedSchema>;

export const WildfireSnapshotSchema = z.object({
  location: LocationItemSchema.pick({ latitude: true, longitude: true, isInPba: true }),
  level: RiskLevelSchema,
  score: z.number().min(0).max(100),
  configStatus: WildfireConfigStatusSchema.default('OK'),
  meteorologicalSubIndex: z.number().min(0).max(100).nullable(),
  hotspotSubIndex: z.number().min(0).max(100).nullable(),
  smokeSubIndex: z.number().min(0).max(100).nullable(),
  rule303030: z.object({
    temperatureC: z.number().nullable(),
    humidityPct: z.number().nullable(),
    windSpeedKmh: z.number().nullable(),
    tempOver30: z.boolean(),
    humidityUnder30: z.boolean(),
    windOver30: z.boolean(),
    conditionsMet: z.number().int().min(0).max(3),
    evaluatedAt: IsoTimestampSchema.nullable().optional(),
  }),
  dryDaysCount: z.number().int().nonnegative().nullable(),
  nearbyCounts: z.object({
    within15kmTotal: z.number().int().nonnegative(),
    within15kmReliable: z.number().int().nonnegative(),
    within50kmTotal: z.number().int().nonnegative(),
    within50kmReliable: z.number().int().nonnegative(),
    nearestHotspotKm: z.number().nonnegative().nullable(),
  }),
  hotspots: z.array(FireHotspotSchema),
  geojson: FireHotspotFeatureCollectionSchema.optional(),
  smokeMetrics: z
    .object({
      pm25: z.number().nonnegative().nullable(),
      pm10: z.number().nonnegative().nullable(),
      carbonMonoxide: z.number().nonnegative().nullable(),
      usAqi: z.number().nonnegative().nullable(),
    })
    .nullable(),
  factors: z.array(RiskFactorSchema),
  limitations: z.array(z.string()),
  disclaimer: z.string(),
  status: SnapshotStatusSchema,
  attributions: z.array(DataAttributionSchema).min(1),
  generatedAt: IsoTimestampSchema,
});

export type WildfireSnapshot = z.infer<typeof WildfireSnapshotSchema>;
