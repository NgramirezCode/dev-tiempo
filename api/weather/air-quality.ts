import { CACHE_POLICIES } from '@shared/constants/cache';
import { fetchOpenMeteoAirQuality } from '../_lib/adapters/openMeteoAirQuality';
import { readServerEnv, type RawEnvSource } from '../_lib/env';
import { BffError, createErrorResponse, parseCoordinatesFromRequest } from '../_lib/errors';
import { createJsonResponse, createOptionsResponse } from '../_lib/headers';
import { logBffEvent } from '../_lib/logger';

export async function handleAirQualityRequest(
  request: Request,
  envSource?: RawEnvSource,
  fetchImpl?: typeof fetch,
): Promise<Response> {
  const startedAt = Date.now();
  const env = readServerEnv(envSource);

  try {
    const coords = parseCoordinatesFromRequest(request);
    const snapshot = await fetchOpenMeteoAirQuality(coords.latitude, coords.longitude, {
      timeoutMs: env.upstreamTimeoutMs,
      fetchImpl,
    });

    logBffEvent({
      route: '/api/weather/air-quality',
      status: 200,
      upstream: 'open-meteo-air-quality',
      latencyMs: Date.now() - startedAt,
    });

    return createJsonResponse(request, snapshot, {
      status: 200,
      cachePolicy: CACHE_POLICIES.airQuality,
      env,
    });
  } catch (err) {
    const bffErr = err instanceof BffError ? err : undefined;
    logBffEvent({
      route: '/api/weather/air-quality',
      status: bffErr?.httpStatus ?? 500,
      upstream: bffErr?.source ?? 'open-meteo-air-quality',
      latencyMs: Date.now() - startedAt,
      errorCode: bffErr?.code ?? 'INTERNAL_ERROR',
    });
    return createErrorResponse(request, err, env);
  }
}

export async function GET(request: Request): Promise<Response> {
  return handleAirQualityRequest(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return createOptionsResponse(request, readServerEnv());
}
