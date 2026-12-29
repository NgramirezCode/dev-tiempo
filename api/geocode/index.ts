import { CACHE_POLICIES } from '../../shared/constants/cache.js';
import { GeocodeQuerySchema } from '../../shared/schemas/common.js';
import { fetchOpenMeteoGeocode } from '../_lib/adapters/openMeteoGeocode.js';
import { readServerEnv, type RawEnvSource } from '../_lib/env.js';
import { BffError, createErrorResponse } from '../_lib/errors.js';
import { createJsonResponse, createOptionsResponse } from '../_lib/headers.js';
import { logBffEvent } from '../_lib/logger.js';

export async function handleGeocodeRequest(
  request: Request,
  envSource?: RawEnvSource,
  fetchImpl?: typeof fetch,
): Promise<Response> {
  const startedAt = Date.now();
  const env = readServerEnv(envSource);

  try {
    const url = new URL(request.url);
    const rawQuery = (url.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim();
    const parsed = GeocodeQuerySchema.safeParse({ q: rawQuery });

    if (!parsed.success) {
      throw new BffError({
        code: 'INVALID_PARAMS',
        message: 'Invalid geocode query q',
        userMessage:
          parsed.error.issues[0]?.message ??
          'Ingresá al menos 2 caracteres válidos para buscar una localidad.',
        httpStatus: 400,
        retryable: false,
      });
    }

    const result = await fetchOpenMeteoGeocode(parsed.data.q, {
      timeoutMs: env.upstreamTimeoutMs,
      fetchImpl,
    });

    logBffEvent({
      route: '/api/geocode',
      status: 200,
      upstream: 'open-meteo-geocoding',
      latencyMs: Date.now() - startedAt,
    });

    return createJsonResponse(request, result, {
      status: 200,
      cachePolicy: CACHE_POLICIES.geocode,
      env,
    });
  } catch (err) {
    const bffErr = err instanceof BffError ? err : undefined;
    logBffEvent({
      route: '/api/geocode',
      status: bffErr?.httpStatus ?? 500,
      upstream: bffErr?.source ?? 'open-meteo-geocoding',
      latencyMs: Date.now() - startedAt,
      errorCode: bffErr?.code ?? 'INTERNAL_ERROR',
    });
    return createErrorResponse(request, err, env);
  }
}

export async function GET(request: Request): Promise<Response> {
  return handleGeocodeRequest(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return createOptionsResponse(request, readServerEnv());
}
