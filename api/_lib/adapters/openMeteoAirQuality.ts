import { DEFAULT_TIMEZONE } from '../../../shared/constants/geography.js';
import { OFFICIAL_URLS, SOURCE_CATALOG } from '../../../shared/constants/sources.js';
import { normalizeOpenMeteoLocalTimestamp } from '../../../shared/risk/datetime.js';
import { isInsidePbaBbox } from '../../../shared/risk/geo.js';
import { classifyAirQuality } from '../../../shared/risk/scoring.js';
import {
  AirQualitySnapshotSchema,
  type AirQualityHourlyPoint,
  type AirQualitySnapshot,
} from '../../../shared/schemas/airQuality.js';
import { z } from 'zod';
import { BffError } from '../errors.js';
import { fetchJsonWithResilience } from '../httpClient.js';

const NullableNumArray = z.array(z.number().nullable()).optional();

const OpenMeteoAirQualityRawSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  utc_offset_seconds: z.number().default(-10800),
  current: z.object({
    time: z.string(),
    pm2_5: z.number().nullable().optional(),
    pm10: z.number().nullable().optional(),
    carbon_monoxide: z.number().nullable().optional(),
    us_aqi: z.number().nullable().optional(),
    european_aqi: z.number().nullable().optional(),
  }),
  hourly: z
    .object({
      time: z.array(z.string()),
      pm2_5: NullableNumArray,
      us_aqi: NullableNumArray,
    })
    .optional(),
});

function nonNegOrNull(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.max(0, value);
}

export function normalizeOpenMeteoAirQuality(
  rawPayload: unknown,
  latitude: number,
  longitude: number,
  fetchedAt: string = new Date().toISOString(),
): AirQualitySnapshot {
  const parsed = OpenMeteoAirQualityRawSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'Open-Meteo Air Quality payload failed schema validation',
      userMessage: 'Los datos de calidad del aire (CAMS) tienen un formato inesperado.',
      httpStatus: 502,
      retryable: true,
      source: 'open-meteo-air-quality',
    });
  }

  const data = parsed.data;
  const utcOffset = data.utc_offset_seconds;
  const currentIso = normalizeOpenMeteoLocalTimestamp(data.current.time, utcOffset);
  const pm25 = nonNegOrNull(data.current.pm2_5);
  const usAqi = nonNegOrNull(data.current.us_aqi);
  const classification = classifyAirQuality(usAqi, pm25);

  const hourlyTimes = data.hourly?.time ?? [];
  const hourly: AirQualityHourlyPoint[] = [];
  for (let i = 0; i < Math.min(48, hourlyTimes.length); i += 1) {
    const rawTime = hourlyTimes[i];
    if (!rawTime) continue;
    hourly.push({
      time: normalizeOpenMeteoLocalTimestamp(rawTime, utcOffset),
      pm25: nonNegOrNull(data.hourly?.pm2_5?.[i]),
      usAqi: nonNegOrNull(data.hourly?.us_aqi?.[i]),
    });
  }

  const meta = SOURCE_CATALOG['open-meteo-air-quality'];
  return AirQualitySnapshotSchema.parse({
    location: {
      latitude,
      longitude,
      isInPba: isInsidePbaBbox(latitude, longitude),
    },
    current: {
      time: currentIso,
      pm25,
      pm10: nonNegOrNull(data.current.pm10),
      carbonMonoxide: nonNegOrNull(data.current.carbon_monoxide),
      usAqi,
      europeanAqi: nonNegOrNull(data.current.european_aqi),
      category: classification.category,
      categoryLabelEs: classification.categoryLabelEs,
    },
    hourly,
    status: 'ok',
    attribution: {
      sourceId: 'open-meteo-air-quality',
      sourceName: meta.sourceName,
      license: meta.license,
      licenseUrl: meta.licenseUrl,
      sourceUrl: meta.sourceUrl,
      fetchedAt,
      dataTimestamp: currentIso,
      isFallback: false,
      isStale: false,
    },
    generatedAt: fetchedAt,
  });
}

export async function fetchOpenMeteoAirQuality(
  latitude: number,
  longitude: number,
  options: { timeoutMs: number; fetchImpl?: typeof fetch },
): Promise<AirQualitySnapshot> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: 'pm2_5,pm10,carbon_monoxide,us_aqi,european_aqi',
    hourly: 'pm2_5,us_aqi',
    forecast_days: '2',
    timezone: DEFAULT_TIMEZONE,
  });
  const url = `${OFFICIAL_URLS.openMeteoAirQuality}?${params.toString()}`;

  const raw = await fetchJsonWithResilience(url, {
    timeoutMs: options.timeoutMs,
    sourceName: 'Open-Meteo Air Quality (CAMS)',
    fetchImpl: options.fetchImpl,
  });

  return normalizeOpenMeteoAirQuality(raw, latitude, longitude);
}
