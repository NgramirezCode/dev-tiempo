import { CACHE_POLICIES } from '../../shared/constants/cache.js';
import { evaluateFloodRisk } from '../../shared/risk/floodRisk.js';
import type { DataAttribution } from '../../shared/schemas/common.js';
import { FloodRiskSnapshotSchema } from '../../shared/schemas/flood.js';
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

    const [floodOutcome, forecastOutcome] = await Promise.allSettled([
      fetchOpenMeteoFlood(coords.latitude, coords.longitude, {
        timeoutMs: env.upstreamTimeoutMs,
        fetchImpl,
      }),
      fetchOpenMeteoForecast(coords.latitude, coords.longitude, {
        timeoutMs: env.upstreamTimeoutMs,
        fetchImpl,
      }),
    ]);

    const floodData = floodOutcome.status === 'fulfilled' ? floodOutcome.value : null;
    const forecastData = forecastOutcome.status === 'fulfilled' ? forecastOutcome.value : null;

    if (!floodData && !forecastData) {
      const primaryErr =
        floodOutcome.status === 'rejected'
          ? floodOutcome.reason
          : forecastOutcome.status === 'rejected'
            ? forecastOutcome.reason
            : new BffError({
                code: 'UPSTREAM_UNAVAILABLE',
                message: 'Both flood and precipitation sources failed',
                userMessage: 'No se pudieron consultar los datos de lluvia ni de caudal fluvial.',
                httpStatus: 503,
                retryable: true,
              });
      throw primaryErr;
    }

    const attributions: DataAttribution[] = [];
    if (floodData) attributions.push(floodData.attribution);
    if (forecastData) attributions.push(forecastData.attribution);

    const snapshot = FloodRiskSnapshotSchema.parse(
      evaluateFloodRisk({
        location: coords,
        precipitationSummary: forecastData?.precipitationSummary ?? null,
        fluvialMetrics: floodData?.fluvialMetrics ?? null,
        fluvialUnavailableReason: floodData
          ? null
          : 'No pudimos consultar el caudal fluvial (GloFAS) en este momento; el nivel refleja solo lluvias acumuladas.',
        dischargeSeries: floodData?.dischargeSeries ?? [],
        attributions,
      }),
    );

    logBffEvent({
      route: '/api/flood',
      status: 200,
      upstream: floodData ? 'open-meteo-flood' : 'open-meteo-forecast',
      latencyMs: Date.now() - startedAt,
      isFallback: !floodData,
    });

    return createJsonResponse(request, snapshot, {
      status: 200,
      cachePolicy: floodData ? CACHE_POLICIES.flood : CACHE_POLICIES.weather,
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
