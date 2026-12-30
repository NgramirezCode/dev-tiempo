import { CACHE_POLICIES } from '../../shared/constants/cache.js';
import { WildfireDaysSchema } from '../../shared/schemas/common.js';
import { fetchNasaFirmsPbaFeed } from '../_lib/adapters/nasaFirms.js';
import { readServerEnv, type RawEnvSource } from '../_lib/env.js';
import { BffError, createErrorResponse } from '../_lib/errors.js';
import { createJsonResponse, createOptionsResponse } from '../_lib/headers.js';
import { logBffEvent } from '../_lib/logger.js';

export async function handleWildfireHotspotsRequest(
  request: Request,
  envSource?: RawEnvSource,
  fetchImpl?: typeof fetch,
): Promise<Response> {
  const startedAt = Date.now();
  const env = readServerEnv(envSource);

  try {
    const url = new URL(request.url);
    const rawDays = url.searchParams.get('days');
    const parsedDays = WildfireDaysSchema.safeParse(rawDays ?? 2);
    if (!parsedDays.success) {
      throw new BffError({
        code: 'INVALID_PARAMS',
        message: 'Invalid days parameter (must be 1 or 2)',
        userMessage: 'La ventana temporal de focos debe ser de 1 o 2 días (24 h o 48 h).',
        httpStatus: 400,
        retryable: false,
      });
    }

    const feed = await fetchNasaFirmsPbaFeed(parsedDays.data, env, { fetchImpl });

    logBffEvent(
      {
        route: '/api/wildfire/hotspots',
        status: 200,
        upstream: 'nasa-firms-viirs',
        latencyMs: Date.now() - startedAt,
        note: feed.configStatus === 'MISSING_CONFIG' ? 'MISSING_CONFIG' : undefined,
      },
      env.firmsMapKey,
    );

    const isMissingConfig = feed.configStatus === 'MISSING_CONFIG';
    const cachePolicy = isMissingConfig
      ? null
      : feed.status === 'degraded'
        ? { sMaxAgeSeconds: 60, staleWhileRevalidateSeconds: 0 }
        : CACHE_POLICIES.wildfire;

    return createJsonResponse(request, feed, {
      status: 200,
      cachePolicy,
      noStore: isMissingConfig,
      env,
    });
  } catch (err) {
    const bffErr = err instanceof BffError ? err : undefined;
    logBffEvent(
      {
        route: '/api/wildfire/hotspots',
        status: bffErr?.httpStatus ?? 500,
        upstream: bffErr?.source ?? 'nasa-firms-viirs',
        latencyMs: Date.now() - startedAt,
        errorCode: bffErr?.code ?? 'INTERNAL_ERROR',
      },
      env.firmsMapKey,
    );
    return createErrorResponse(request, err, env);
  }
}

export async function GET(request: Request): Promise<Response> {
  return handleWildfireHotspotsRequest(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return createOptionsResponse(request, readServerEnv());
}
