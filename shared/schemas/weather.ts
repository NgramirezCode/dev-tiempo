import { z } from 'zod';
import { AirQualitySnapshotSchema } from './airQuality.js';
import {
  DataAttributionSchema,
  IsoDateSchema,
  IsoTimestampSchema,
  SnapshotStatusSchema,
} from './common.js';
import { LocationItemSchema } from './location.js';

export const CurrentWeatherSchema = z.object({
  time: IsoTimestampSchema,
  temperatureC: z.number(),
  apparentTemperatureC: z.number().nullable(),
  relativeHumidityPct: z.number().min(0).max(100).nullable(),
  precipitationMm: z.number().nonnegative().nullable(),
  windSpeedKmh: z.number().nonnegative().nullable(),
  windDirectionDeg: z.number().min(0).max(360).nullable(),
  windGustsKmh: z.number().nonnegative().nullable(),
  pressureHpa: z.number().positive().nullable().optional(),
  weatherCode: z.number().int().nullable(),
  conditionLabelEs: z.string(),
  isDay: z.boolean(),
});

export type CurrentWeather = z.infer<typeof CurrentWeatherSchema>;

export const HourlyWeatherPointSchema = z.object({
  time: IsoTimestampSchema,
  temperatureC: z.number().nullable(),
  relativeHumidityPct: z.number().min(0).max(100).nullable().optional(),
  precipitationProbabilityPct: z.number().min(0).max(100).nullable(),
  precipitationMm: z.number().nonnegative().nullable(),
  windSpeedKmh: z.number().nonnegative().nullable(),
  windGustsKmh: z.number().nonnegative().nullable().optional(),
  windDirectionDeg: z.number().min(0).max(360).nullable().optional(),
  weatherCode: z.number().int().nullable(),
});

export type HourlyWeatherPoint = z.infer<typeof HourlyWeatherPointSchema>;

export const DailyWeatherPointSchema = z.object({
  date: IsoDateSchema,
  weatherCode: z.number().int().nullable(),
  temperatureMaxC: z.number().nullable(),
  temperatureMinC: z.number().nullable(),
  precipitationSumMm: z.number().nonnegative().nullable(),
  precipitationProbabilityMaxPct: z.number().min(0).max(100).nullable(),
  windSpeedMaxKmh: z.number().nonnegative().nullable(),
  windGustsMaxKmh: z.number().nonnegative().nullable(),
});

export type DailyWeatherPoint = z.infer<typeof DailyWeatherPointSchema>;

export const PrecipitationSummarySchema = z.object({
  last24hMm: z.number().nonnegative().nullable(),
  last72hMm: z.number().nonnegative().nullable(),
  last7dMm: z.number().nonnegative().nullable(),
  next24hMm: z.number().nonnegative().nullable(),
  next72hMm: z.number().nonnegative().nullable(),
  daysWithoutSignificantRain: z.number().int().nonnegative().nullable(),
});

export type PrecipitationSummary = z.infer<typeof PrecipitationSummarySchema>;

export const WeatherSnapshotSchema = z.object({
  location: LocationItemSchema.pick({
    latitude: true,
    longitude: true,
    timezone: true,
    isInPba: true,
  }),
  current: CurrentWeatherSchema,
  hourly: z.array(HourlyWeatherPointSchema).max(48),
  daily: z.array(DailyWeatherPointSchema).max(7),
  precipitationSummary: PrecipitationSummarySchema,
  airQuality: AirQualitySnapshotSchema.nullable().optional(),
  status: SnapshotStatusSchema,
  attribution: DataAttributionSchema,
  generatedAt: IsoTimestampSchema,
});

export type WeatherSnapshot = z.infer<typeof WeatherSnapshotSchema>;
