import { CACHE_POLICIES } from '../../shared/constants/cache.js';
import { evaluateFloodRisk, isLocationNearParanaCorridor } from '../../shared/risk/floodRisk.js';
import type { DataAttribution } from '../../shared/schemas/common.js';
import { FloodRiskSnapshotSchema } from '../../shared/schemas/flood.js';
import { fetchInaHydrologyCorridor } from '../_lib/adapters/inaHydrology.js';
import { fetchMetNorwayCompact } from '../_lib/adapters/metNorway.js';
import { fetchOpenMeteoFlood } from '../_lib/adapters/openMeteoFlood.js';
import { fetchOpenMeteoForecast } from '../_lib/adapters/openMeteoForecast.js';
import { readServerEnv, type RawEnvSource } from '../_lib/env.js';
import { BffError, createErrorResponse, parseCoordinatesFromRequest } from '../_lib/errors.js';
import { createJsonResponse, createOptionsResponse } from '../_lib/headers.js';
import { logBffEvent } from '../_lib/logger.js';

export async function handleFloodRequest(
  request: Request,
  envSource?: RawEnvSource,
  fetchImpl?: typeof fetch,
): Promise<Response> {
  const startedAt = Date.now();
  const env = readServerEnv(envSource);

  try {
    const coords = parseCoordinatesFromRequest(request);
    const nearParanaCorridor = isLocationNearParanaCorridor(coords.latitude, coords.longitude);

    const [inaOutcome, floodOutcome, forecastOutcome] = await Promise.allSettled([
      nearParanaCorridor
        ? fetchInaHydrologyCorridor(coords.latitude, coords.longitude, env, {
            fetchImpl,
          })
        : Promise.resolve(null),
      fetchOpenMeteoFlood(coords.latitude, coords.longitude, {
        timeoutMs: env.upstreamTimeoutMs,
        fetchImpl,
      }),
      fetchOpenMeteoForecast(coords.latitude, coords.longitude, {
        timeoutMs: env.upstreamTimeoutMs,
        fetchImpl,
      }).catch(() =>
        fetchMetNorwayCompact(coords.latitude, coords.longitude, {
          timeoutMs: env.upstreamTimeoutMs,
          userAgent: env.metUserAgent,
          fetchImpl,
        }),
      ),
    ]);

    const inaResult = inaOutcome.status === 'fulfilled' ? inaOutcome.value : null;
    const floodData = floodOutcome.status === 'fulfilled' ? floodOutcome.value : null;
    const forecastData = forecastOutcome.status === 'fulfilled' ? forecastOutcome.value : null;

    const hasInaStations = Boolean(inaResult && inaResult.feed.stations.length > 0);
    const hasPrimaryGauge = Boolean(inaResult?.primaryStation && !inaResult.primaryStation.isStale);

    if (!hasPrimaryGauge && !floodData && !forecastData) {
      const primaryErr =
        floodOutcome.status === 'rejected'
          ? floodOutcome.reason
          : forecastOutcome.status === 'rejected'
            ? forecastOutcome.reason
            : new BffError({
                code: 'UPSTREAM_UNAVAILABLE',
                message: 'All hydrology and precipitation sources failed',
                userMessage:
                  'No se pudieron consultar los datos de lluvia, altura del río ni caudal.',
                httpStatus: 503,
                retryable: true,
              });
      throw primaryErr;
    }

    const attributions: DataAttribution[] = [];
    if (hasInaStations && inaResult) attributions.push(inaResult.feed.attribution);
    if (floodData) attributions.push(floodData.attribution);
    if (forecastData) attributions.push(forecastData.attribution);

    const snapshot = FloodRiskSnapshotSchema.parse(
      evaluateFloodRisk({
        location: coords,
        precipitationSummary: forecastData?.precipitationSummary ?? null,
        fluvialMetrics: floodData?.fluvialMetrics ?? null,
        fluvialUnavailableReason: floodData
          ? null
          : 'No pudimos consultar el caudal fluvial (GloFAS) en este momento; el nivel refleja las fuentes disponibles.',
        dischargeSeries: floodData?.dischargeSeries ?? [],
        primaryStation: inaResult?.primaryStation ?? null,
        corridorStations: inaResult?.feed.stations ?? [],
        hourlyWeather: forecastData?.hourly ?? [],
        currentWeather: forecastData?.current ?? null,
        attributions,
      }),
    );

    const upstreamLabel =
      snapshot.hydrologySource === 'ina_real_gauge'
        ? 'ina-siyah'
        : floodData
          ? 'open-meteo-flood'
          : 'open-meteo-forecast';

    logBffEvent({
      route: '/api/flood',
      status: 200,
      upstream: upstreamLabel,
      latencyMs: Date.now() - startedAt,
      isFallback: !floodData || (nearParanaCorridor && !hasInaStations && env.hydrologyInaEnabled),
    });

    const cachePolicy = hasInaStations
      ? CACHE_POLICIES.hydrology
      : floodData
        ? CACHE_POLICIES.flood
        : CACHE_POLICIES.weather;

    return createJsonResponse(request, snapshot, {
      status: 200,
      cachePolicy,
      env,
    });
  } catch (err) {
    const bffErr = err instanceof BffError ? err : undefined;
    logBffEvent({
      route: '/api/flood',
      status: bffErr?.httpStatus ?? 500,
      upstream: bffErr?.source ?? 'open-meteo-flood',
      latencyMs: Date.now() - startedAt,
      errorCode: bffErr?.code ?? 'INTERNAL_ERROR',
    });
    return createErrorResponse(request, err, env);
  }
}

export async function GET(request: Request): Promise<Response> {
  return handleFloodRequest(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return createOptionsResponse(request, readServerEnv());
}
