import { CACHE_POLICIES } from '../../shared/constants/cache.js';
import { WeatherSnapshotSchema } from '../../shared/schemas/weather.js';
import { fetchMetNorwayCompact } from '../_lib/adapters/metNorway.js';
import { fetchOpenMeteoAirQuality } from '../_lib/adapters/openMeteoAirQuality.js';
import { fetchOpenMeteoForecast } from '../_lib/adapters/openMeteoForecast.js';
import { readServerEnv, type RawEnvSource } from '../_lib/env.js';
import { BffError, createErrorResponse, parseCoordinatesFromRequest } from '../_lib/errors.js';
import { createJsonResponse, createOptionsResponse } from '../_lib/headers.js';
import { logBffEvent } from '../_lib/logger.js';

export async function handleWeatherRequest(
  request: Request,
  envSource?: RawEnvSource,
  fetchImpl?: typeof fetch,
): Promise<Response> {
  const startedAt = Date.now();
  const env = readServerEnv(envSource);

  try {
    const coords = parseCoordinatesFromRequest(request);

    // Calidad del aire corre en paralelo y degrada de forma independiente sin bloquear clima
    const airQualityPromise = fetchOpenMeteoAirQuality(coords.latitude, coords.longitude, {
      timeoutMs: env.upstreamTimeoutMs,
      fetchImpl,
    }).catch(() => null);

    let snapshot;
    let isFallback = false;

    try {
      snapshot = await fetchOpenMeteoForecast(coords.latitude, coords.longitude, {
        timeoutMs: env.upstreamTimeoutMs,
        fetchImpl,
      });
    } catch (primaryErr) {
      try {
        snapshot = await fetchMetNorwayCompact(coords.latitude, coords.longitude, {
          timeoutMs: env.upstreamTimeoutMs,
          userAgent: env.metUserAgent,
          fetchImpl,
        });
        isFallback = true;
      } catch (fallbackErr) {
        // Si alguno devolvió 429 RATE_LIMITED, preservar código 429 y Retry-After
        if (primaryErr instanceof BffError && primaryErr.code === 'RATE_LIMITED') {
          throw primaryErr;
        }
        if (fallbackErr instanceof BffError && fallbackErr.code === 'RATE_LIMITED') {
          throw fallbackErr;
        }
        throw primaryErr;
      }
    }

    const airQuality = await airQualityPromise;
    const enriched = WeatherSnapshotSchema.parse({
      ...snapshot,
      airQuality,
    });

    logBffEvent({
      route: '/api/weather',
      status: 200,
      upstream: isFallback ? 'met-norway-compact' : 'open-meteo-forecast',
      latencyMs: Date.now() - startedAt,
      isFallback,
    });

    return createJsonResponse(request, enriched, {
      status: 200,
      cachePolicy: CACHE_POLICIES.weather,
      env,
    });
  } catch (err) {
    const bffErr = err instanceof BffError ? err : undefined;
    logBffEvent({
      route: '/api/weather',
      status: bffErr?.httpStatus ?? 500,
      upstream: bffErr?.source,
      latencyMs: Date.now() - startedAt,
      errorCode: bffErr?.code ?? 'INTERNAL_ERROR',
    });
    return createErrorResponse(request, err, env);
  }
}

export async function GET(request: Request): Promise<Response> {
  return handleWeatherRequest(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return createOptionsResponse(request, readServerEnv());
}
