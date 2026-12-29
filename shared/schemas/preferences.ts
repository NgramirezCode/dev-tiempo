import { z } from 'zod';
import { DEFAULT_LOCATION_DATA } from '../constants/geography';
import { AirQualitySnapshotSchema } from './airQuality';
import { IsoTimestampSchema } from './common';
import { FloodRiskSnapshotSchema } from './flood';
import { WeatherSnapshotSchema } from './weather';
import { WildfireSnapshotSchema } from './wildfire';

export const ThemePreferenceSchema = z.enum(['system', 'light', 'dark']);
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;

export const TempUnitSchema = z.enum(['C', 'F']);
export type TempUnit = z.infer<typeof TempUnitSchema>;

export const WindUnitSchema = z.enum(['kmh', 'ms']);
export type WindUnit = z.infer<typeof WindUnitSchema>;

export const UserPreferencesSchema = z.object({
  theme: ThemePreferenceSchema.default('system'),
  tempUnit: TempUnitSchema.default('C'),
  windUnit: WindUnitSchema.default('kmh'),
  activeLocationId: z.string().default(DEFAULT_LOCATION_DATA.id),
});

export type UserPreferences = z.infer<typeof UserPreferencesSchema>;

export const LocationCacheEntrySchema = z.object({
  cacheKey: z.string().min(1),
  savedAt: IsoTimestampSchema,
  weather: WeatherSnapshotSchema.nullable().optional(),
  airQuality: AirQualitySnapshotSchema.nullable().optional(),
  flood: FloodRiskSnapshotSchema.nullable().optional(),
  wildfire: WildfireSnapshotSchema.nullable().optional(),
});

export type LocationCacheEntry = z.infer<typeof LocationCacheEntrySchema>;
