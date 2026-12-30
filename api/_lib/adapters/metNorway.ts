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
import { fetchWithResilience } from '../httpClient.js';

interface MetNorwayCacheEntry {
  snapshot: WeatherSnapshot;
  expiresAtMs: number;
  lastModified: string | null;
}

const MET_NORWAY_MAX_CACHE_ENTRIES = 24;
const metNorwayCache = new Map<string, MetNorwayCacheEntry>();

/** Reinicia la caché L1 de MET Norway (para pruebas unitarias determinísticas). */
export function resetMetNorwayCache(): void {
  metNorwayCache.clear();
}

function clampOrNull(value: number | undefined, min: number, max: number): number | null {
  if (value === undefined || !Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, value));
}

function normalizeDegreesOrNull(value: number | undefined): number | null {
  if (value === undefined || !Number.isFinite(value)) return null;
  return roundCoordinate(((value % 360) + 360) % 360, 1);
}

function inferIsDay(
  symbolCode: string | undefined,
  isoTimestamp: string,
  longitude: number,
): boolean {
  if (symbolCode?.includes('_night')) return false;
  if (symbolCode?.includes('_day')) return true;
  const tsMs = Date.parse(isoTimestamp);
  if (Number.isNaN(tsMs)) return true;
  const date = new Date(tsMs);
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60;
  const solarLocalHours = (((utcHours + longitude / 15) % 24) + 24) % 24;
  return solarLocalHours >= 6 && solarLocalHours < 19.5;
}

function selectCurrentTimeseriesIndex(
  timeseries: readonly { time: string }[],
  referenceIso: string,
): number {
  if (timeseries.length <= 1) return 0;
  const refMs = Date.parse(referenceIso);
  const firstMs = Date.parse(timeseries[0]!.time);
  const lastMs = Date.parse(timeseries[timeseries.length - 1]!.time);
  if (Number.isNaN(refMs) || Number.isNaN(firstMs) || Number.isNaN(lastMs)) {
    return 0;
  }
  // Si la referencia está fuera de la ventana del payload (ej. fixtures históricos), conservar índice 0
  if (refMs < firstMs || refMs > lastMs) {
    return 0;
  }
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < timeseries.length; i += 1) {
    const entryMs = Date.parse(timeseries[i]!.time);
    if (Number.isNaN(entryMs)) continue;
    const diff = Math.abs(entryMs - refMs);
    if (diff < bestDiff || (diff === bestDiff && entryMs <= refMs)) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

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
  const currentIdx = selectCurrentTimeseriesIndex(timeseries, fetchedAt);
  const first = timeseries[currentIdx] ?? timeseries[0];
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

  const activeSeries = timeseries.slice(currentIdx);
  const firstDetails = first.data.instant.details;
  const firstSymbol =
    first.data.next_1_hours?.summary?.symbol_code ??
    first.data.next_6_hours?.summary?.symbol_code ??
    first.data.next_12_hours?.summary?.symbol_code;
  const firstWmo = metNorwaySymbolToWmo(firstSymbol);

  const hourly: HourlyWeatherPoint[] = activeSeries.slice(0, 48).map((entry) => {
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
      relativeHumidityPct: clampOrNull(entry.data.instant.details.relative_humidity, 0, 100),
      precipitationProbabilityPct: null,
      precipitationMm: precip !== null ? Math.max(0, precip) : null,
      windSpeedKmh: windMs !== undefined ? roundCoordinate(msToKmh(windMs), 1) : null,
      windGustsKmh: null,
      windDirectionDeg: normalizeDegreesOrNull(entry.data.instant.details.wind_from_direction),
      weatherCode: metNorwaySymbolToWmo(symbol),
    };
  });

  // Agrupar serie por día calendario en horario argentino (UTC-3), integrando transición 1h -> 6h sin doble conteo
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
  let precipCoveredUntilMs = -Infinity;

  for (const entry of activeSeries) {
    const entryMs = Date.parse(entry.time);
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

    let precipStep = 0;
    const has1hPrecip = entry.data.next_1_hours?.details?.precipitation_amount !== undefined;
    const has6hPrecip = entry.data.next_6_hours?.details?.precipitation_amount !== undefined;

    if (has1hPrecip) {
      if (Number.isNaN(entryMs) || entryMs >= precipCoveredUntilMs) {
        precipStep = Math.max(0, entry.data.next_1_hours!.details!.precipitation_amount!);
        if (!Number.isNaN(entryMs)) {
          precipCoveredUntilMs = entryMs + 3_600_000;
        }
      }
    } else if (has6hPrecip) {
      if (Number.isNaN(entryMs) || entryMs >= precipCoveredUntilMs) {
        precipStep = Math.max(0, entry.data.next_6_hours!.details!.precipitation_amount!);
        if (!Number.isNaN(entryMs)) {
          precipCoveredUntilMs = entryMs + 6 * 3_600_000;
        }
      }
    }

    bucket.precipSum += precipStep;

    const diffHours = (entryMs - firstTsMs) / 3_600_000;
    if (diffHours >= 0 && diffHours < 24) {
      next24hMm += precipStep;
    }
    if (diffHours >= 0 && diffHours < 72) {
      next72hMm += precipStep;
    }

    const sym =
      entry.data.next_1_hours?.summary?.symbol_code ??
      entry.data.next_6_hours?.summary?.symbol_code;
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
  const validated = WeatherSnapshotSchema.safeParse({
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
      relativeHumidityPct: clampOrNull(firstDetails.relative_humidity, 0, 100),
      precipitationMm:
        first.data.next_1_hours?.details?.precipitation_amount ??
        first.data.next_6_hours?.details?.precipitation_amount ??
        null,
      windSpeedKmh:
        firstDetails.wind_speed !== undefined
          ? roundCoordinate(msToKmh(firstDetails.wind_speed), 1)
          : null,
      windDirectionDeg: normalizeDegreesOrNull(firstDetails.wind_from_direction),
      windGustsKmh: null,
      pressureHpa: firstDetails.air_pressure_at_sea_level ?? null,
      weatherCode: firstWmo,
      conditionLabelEs: describeWmoCode(firstWmo).labelEs,
      isDay: inferIsDay(firstSymbol, first.time, longitude),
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

  if (!validated.success) {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'Normalized MET Norway snapshot failed schema validation',
      userMessage: 'Los datos de respaldo de MET Norway contienen valores fuera de rango.',
      httpStatus: 502,
      retryable: true,
      source: 'met-norway-compact',
    });
  }

  return validated.data;
}

export async function fetchMetNorwayCompact(
  latitude: number,
  longitude: number,
  options: {
    timeoutMs: number;
    userAgent: string;
    fetchImpl?: typeof fetch;
    nowMs?: number;
    bypassCache?: boolean;
  },
): Promise<WeatherSnapshot> {
  const safeCoords = roundCoordsForMetNorway(latitude, longitude);
  const cacheKey = `${safeCoords.latitude},${safeCoords.longitude}`;
  const nowMs = options.nowMs ?? Date.now();
  const cached = !options.bypassCache ? metNorwayCache.get(cacheKey) : undefined;

  if (cached && nowMs < cached.expiresAtMs) {
    return cached.snapshot;
  }

  const params = new URLSearchParams({
    lat: String(safeCoords.latitude),
    lon: String(safeCoords.longitude),
  });
  const url = `${OFFICIAL_URLS.metNorwayCompact}?${params.toString()}`;

  const requestHeaders: Record<string, string> = {
    'User-Agent': options.userAgent,
    Accept: 'application/json',
  };
  if (cached?.lastModified) {
    requestHeaders['If-Modified-Since'] = cached.lastModified;
  }

  const response = await fetchWithResilience(url, {
    timeoutMs: options.timeoutMs,
    sourceName: 'MET Norway Locationforecast 2.0',
    headers: requestHeaders,
    fetchImpl: options.fetchImpl,
    allowNotModified: Boolean(cached),
  });

  const expiresHeader = response.headers.get('expires');
  const parsedExpiresMs = expiresHeader ? Date.parse(expiresHeader) : Number.NaN;
  const expiresAtMs =
    !Number.isNaN(parsedExpiresMs) && parsedExpiresMs > nowMs ? parsedExpiresMs : 0;
  const lastModified = response.headers.get('last-modified') ?? cached?.lastModified ?? null;

  if (response.status === 304 && cached) {
    metNorwayCache.set(cacheKey, {
      snapshot: cached.snapshot,
      expiresAtMs,
      lastModified,
    });
    return cached.snapshot;
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'Invalid JSON payload from MET Norway Locationforecast 2.0',
      userMessage: 'Respuesta inesperada de MET Norway Locationforecast 2.0.',
      httpStatus: 502,
      retryable: true,
      source: 'met-norway-compact',
    });
  }

  const snapshot = normalizeMetNorwayCompact(
    raw,
    safeCoords.latitude,
    safeCoords.longitude,
    new Date(nowMs).toISOString(),
  );

  // Almacenar en caché L1 solo cuando MET Norway aporta metadatos Expires / Last-Modified (TOS)
  if (!options.bypassCache && (expiresAtMs > nowMs || lastModified !== null)) {
    if (metNorwayCache.size >= MET_NORWAY_MAX_CACHE_ENTRIES && !metNorwayCache.has(cacheKey)) {
      const oldestKey = metNorwayCache.keys().next().value;
      if (oldestKey) metNorwayCache.delete(oldestKey);
    }
    metNorwayCache.set(cacheKey, {
      snapshot,
      expiresAtMs,
      lastModified,
    });
  }

  return snapshot;
}
