import { z } from 'zod';
import { DEFAULT_COUNTRY_CODE, DEFAULT_TIMEZONE } from '../constants/geography.js';
import { DataAttributionSchema, IsoTimestampSchema, SnapshotStatusSchema } from './common.js';

export const LocationItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  admin1: z.string().min(1),
  admin2: z.string().nullable().optional(),
  countryCode: z.string().length(2).default(DEFAULT_COUNTRY_CODE),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone: z.string().default(DEFAULT_TIMEZONE),
  elevationM: z.number().nullable().optional(),
  population: z.number().int().nonnegative().nullable().optional(),
  isInPba: z.boolean(),
  isDefault: z.boolean().default(false),
  isFavorite: z.boolean().default(false),
});

export type LocationItem = z.infer<typeof LocationItemSchema>;

export const GeocodeResponseSchema = z.object({
  query: z.string().min(1),
  results: z.array(LocationItemSchema),
  status: SnapshotStatusSchema,
  attribution: DataAttributionSchema,
  generatedAt: IsoTimestampSchema,
});

export type GeocodeResponse = z.infer<typeof GeocodeResponseSchema>;
