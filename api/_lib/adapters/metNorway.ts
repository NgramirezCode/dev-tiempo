import { DEFAULT_TIMEZONE } from '../../../shared/constants/geography.js';
import { OFFICIAL_URLS, SOURCE_CATALOG } from '../../../shared/constants/sources.js';
import { describeWmoCode, metNorwaySymbolToWmo } from '../../../shared/constants/wmo.js';
import { getTodayIsoDateAr } from '../../../shared/risk/datetime.js';
import {
  isInsidePbaBbox,
  roundCoordinate,
  roundCoordsForMetNorway,
} from '../../../shared/risk/geo.js';
import { msToKmh } from '../../../shared/risk/units.js';
import {
  WeatherSnapshotSchema,
  type DailyWeatherPoint,
  type HourlyWeatherPoint,
  type WeatherSnapshot,
} from '../../../shared/schemas/weather.js';
import { z } from 'zod';
import { BffError } from '../errors.js';
import { fetchJsonWithResilience } from '../httpClient.js';

const MetPeriodSchema = z
  .object({
    summary: z.object({ symbol_code: z.string().optional() }).optional(),
    details: z.object({ precipitation_amount: z.number().optional() }).optional(),
  })
  .optional();

const MetNorwayCompactSchema = z.object({
  properties: z.object({
    meta: z.object({
      updated_at: z.string(),
    }),
    timeseries: z
      .array(
        z.object({
          time: z.string(),
          data: z.object({
            instant: z.object({
              details: z.object({
                air_pressure_at_sea_level: z.number().optional(),
                air_temperature: z.number(),
                relative_humidity: z.number().optional(),
                wind_from_direction: z.number().optional(),
                wind_speed: z.number().optional(),
              }),
            }),
            next_1_hours: MetPeriodSchema,
            next_6_hours: MetPeriodSchema,
            next_12_hours: MetPeriodSchema,
          }),
        }),
      )
      .min(1),
  }),
});

export function normalizeMetNorwayCompact(
  rawPayload: unknown,
  latitude: number,
  longitude: number,
  fetchedAt: string = new Date().toISOString(),
): WeatherSnapshot {
  const parsed = MetNorwayCompactSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'MET Norway compact payload failed schema validation',
      userMessage: 'Los datos de respaldo de MET Norway tienen un formato inesperado.',
      httpStatus: 502,
      retryable: true,
      source: 'met-norway-compact',
    });
  }

  const { meta, timeseries } = parsed.data.properties;
  const first = timeseries[0];
  if (!first) {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'MET Norway timeseries is empty',
      userMessage: 'MET Norway devolvió una serie meteorológica vacía.',
      httpStatus: 502,
      retryable: true,
      source: 'met-norway-compact',
    });
  }

  const firstDetails = first.data.instant.details;
  const firstSymbol =
    first.data.next_1_hours?.summary?.symbol_code ??
    first.data.next_6_hours?.summary?.symbol_code ??
    first.data.next_12_hours?.summary?.symbol_code;
  const firstWmo = metNorwaySymbolToWmo(firstSymbol);

  const hourly: HourlyWeatherPoint[] = timeseries.slice(0, 48).map((entry) => {
    const symbol =
      entry.data.next_1_hours?.summary?.symbol_code ??
      entry.data.next_6_hours?.summary?.symbol_code;
    const windMs = entry.data.instant.details.wind_speed;
    const precip =
      entry.data.next_1_hours?.details?.precipitation_amount ??
      entry.data.next_6_hours?.details?.precipitation_amount ??
      null;

    return {
      time: entry.time,
      temperatureC: entry.data.instant.details.air_temperature,
      relativeHumidityPct:
        entry.data.instant.details.relative_humidity !== undefined
          ? Math.min(100, Math.max(0, entry.data.instant.details.relative_humidity))
          : null,
      precipitationProbabilityPct: null,
      precipitationMm: precip !== null ? Math.max(0, precip) : null,
      windSpeedKmh: windMs !== undefined ? roundCoordinate(msToKmh(windMs), 1) : null,
      windGustsKmh: null,
      windDirectionDeg:
        entry.data.instant.details.wind_from_direction !== undefined
          ? Math.min(360, Math.max(0, entry.data.instant.details.wind_from_direction))
          : null,
      weatherCode: metNorwaySymbolToWmo(symbol),
    };
  });

  // Agrupar serie por día calendario en horario argentino (UTC-3)
  const dailyBuckets = new Map<
    string,
    {
      temps: number[];
      winds: number[];
      precipSum: number;
      wmoCodes: number[];
    }
  >();

  const firstTsMs = Date.parse(first.time);
  let next24hMm = 0;
  let next72hMm = 0;

  for (const entry of timeseries) {
    const entryDate = getTodayIsoDateAr(new Date(entry.time));
    let bucket = dailyBuckets.get(entryDate);
    if (!bucket) {
      bucket = { temps: [], winds: [], precipSum: 0, wmoCodes: [] };
      dailyBuckets.set(entryDate, bucket);
    }

    bucket.temps.push(entry.data.instant.details.air_temperature);
    if (entry.data.instant.details.wind_speed !== undefined) {
      bucket.winds.push(roundCoordinate(msToKmh(entry.data.instant.details.wind_speed), 1));
    }

    const precipStep = entry.data.next_1_hours?.details?.precipitation_amount ?? 0;
    bucket.precipSum += Math.max(0, precipStep);

    const diffHours = (Date.parse(entry.time) - firstTsMs) / 3_600_000;
    if (diffHours >= 0 && diffHours < 24) {
      next24hMm += Math.max(0, precipStep);
    }
    if (diffHours >= 0 && diffHours < 72) {
      next72hMm += Math.max(0, precipStep);
    }

    const sym =
      entry.data.next_6_hours?.summary?.symbol_code ??
      entry.data.next_1_hours?.summary?.symbol_code;
    const wmo = metNorwaySymbolToWmo(sym);
    if (wmo !== null) bucket.wmoCodes.push(wmo);
  }

  const daily: DailyWeatherPoint[] = Array.from(dailyBuckets.entries())
    .slice(0, 7)
    .map(([date, bucket]) => ({
      date,
      weatherCode: bucket.wmoCodes.length > 0 ? Math.max(...bucket.wmoCodes) : null,
      temperatureMaxC: bucket.temps.length > 0 ? Math.max(...bucket.temps) : null,
      temperatureMinC: bucket.temps.length > 0 ? Math.min(...bucket.temps) : null,
      precipitationSumMm: roundCoordinate(bucket.precipSum, 1),
      precipitationProbabilityMaxPct: null,
      windSpeedMaxKmh: bucket.winds.length > 0 ? Math.max(...bucket.winds) : null,
      windGustsMaxKmh: null,
    }));

  const catalog = SOURCE_CATALOG['met-norway-compact'];
  return WeatherSnapshotSchema.parse({
    location: {
      latitude,
      longitude,
      timezone: DEFAULT_TIMEZONE,
      isInPba: isInsidePbaBbox(latitude, longitude),
    },
    current: {
      time: first.time,
      temperatureC: firstDetails.air_temperature,
      apparentTemperatureC: null,
      relativeHumidityPct:
        firstDetails.relative_humidity !== undefined
          ? Math.min(100, Math.max(0, firstDetails.relative_humidity))
          : null,
      precipitationMm:
        first.data.next_1_hours?.details?.precipitation_amount ??
        first.data.next_6_hours?.details?.precipitation_amount ??
        null,
      windSpeedKmh:
        firstDetails.wind_speed !== undefined
          ? roundCoordinate(msToKmh(firstDetails.wind_speed), 1)
          : null,
      windDirectionDeg:
        firstDetails.wind_from_direction !== undefined
          ? Math.min(360, Math.max(0, firstDetails.wind_from_direction))
          : null,
      windGustsKmh: null,
      pressureHpa: firstDetails.air_pressure_at_sea_level ?? null,
      weatherCode: firstWmo,
      conditionLabelEs: describeWmoCode(firstWmo).labelEs,
      isDay: !firstSymbol?.includes('_night'),
    },
    hourly,
    daily,
    precipitationSummary: {
      last24hMm: null,
      last72hMm: null,
      last7dMm: null,
      next24hMm: roundCoordinate(next24hMm, 1),
      next72hMm: roundCoordinate(next72hMm, 1),
      daysWithoutSignificantRain: null,
    },
    status: 'degraded',
    attribution: {
      sourceId: 'met-norway-compact',
      sourceName: catalog.sourceName,
      license: catalog.license,
      licenseUrl: catalog.licenseUrl,
      sourceUrl: catalog.sourceUrl,
      fetchedAt,
      dataTimestamp: meta.updated_at,
      isFallback: true,
      isStale: false,
      notes: 'Fuente alternativa activa: MET Norway (sin sensación térmica ni ráfagas).',
    },
    generatedAt: fetchedAt,
  });
}

export async function fetchMetNorwayCompact(
  latitude: number,
  longitude: number,
  options: { timeoutMs: number; userAgent: string; fetchImpl?: typeof fetch },
): Promise<WeatherSnapshot> {
  const safeCoords = roundCoordsForMetNorway(latitude, longitude);
  const params = new URLSearchParams({
    lat: String(safeCoords.latitude),
    lon: String(safeCoords.longitude),
  });
  const url = `${OFFICIAL_URLS.metNorwayCompact}?${params.toString()}`;

  const raw = await fetchJsonWithResilience(url, {
    timeoutMs: options.timeoutMs,
    sourceName: 'MET Norway Locationforecast 2.0',
    headers: {
      'User-Agent': options.userAgent,
      Accept: 'application/json',
    },
    fetchImpl: options.fetchImpl,
  });

  return normalizeMetNorwayCompact(raw, safeCoords.latitude, safeCoords.longitude);
}
