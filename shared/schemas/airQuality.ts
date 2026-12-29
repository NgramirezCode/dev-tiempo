import { z } from 'zod';
import {
  DataAttributionSchema,
  IsoTimestampSchema,
  RiskLevelSchema,
  SnapshotStatusSchema,
} from './common.js';
import { LocationItemSchema } from './location.js';

export const AirQualityHourlyPointSchema = z.object({
  time: IsoTimestampSchema,
  pm25: z.number().nonnegative().nullable(),
  usAqi: z.number().nonnegative().nullable(),
});

export type AirQualityHourlyPoint = z.infer<typeof AirQualityHourlyPointSchema>;

export const AirQualitySnapshotSchema = z.object({
  location: LocationItemSchema.pick({ latitude: true, longitude: true, isInPba: true }),
  current: z.object({
    time: IsoTimestampSchema,
    pm25: z.number().nonnegative().nullable(),
    pm10: z.number().nonnegative().nullable(),
    carbonMonoxide: z.number().nonnegative().nullable(),
    usAqi: z.number().nonnegative().nullable(),
    europeanAqi: z.number().nonnegative().nullable(),
    category: RiskLevelSchema,
    categoryLabelEs: z.string(),
  }),
  hourly: z.array(AirQualityHourlyPointSchema).max(48),
  status: SnapshotStatusSchema,
  attribution: DataAttributionSchema,
  generatedAt: IsoTimestampSchema,
});

export type AirQualitySnapshot = z.infer<typeof AirQualitySnapshotSchema>;
