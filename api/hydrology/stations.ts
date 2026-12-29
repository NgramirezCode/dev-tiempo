import { CACHE_POLICIES } from '../../shared/constants/cache.js';
import { SAN_PEDRO_COORDS } from '../../shared/constants/geography.js';
import { roundCoordsForCache } from '../../shared/risk/geo.js';
import { fetchInaHydrologyCorridor } from '../_lib/adapters/inaHydrology.js';
import { readServerEnv, type RawEnvSource } from '../_lib/env.js';
import { BffError, createErrorResponse, parseCoordinatesFromRequest } from '../_lib/errors.js';
import { createJsonResponse, createOptionsResponse } from '../_lib/headers.js';
import { logBffEvent } from '../_lib/logger.js';

export async function handleHydrologyStationsRequest(
  request: Request,
  envSource?: RawEnvSource,
  fetchImpl?: typeof fetch,
): Promise<Response> {
  const startedAt = Date.now();
  const env = readServerEnv(envSource);

  try {
    const url = new URL(request.url);
    const rawLat = url.searchParams.get('lat');
    const rawLon = url.searchParams.get('lon');

    let coords: { latitude: number; longitude: number };
    if (rawLat !== null || rawLon !== null) {
      const parsed = parseCoordinatesFromRequest(request);
      coords = { latitude: parsed.latitude, longitude: parsed.longitude };
    } else {
      coords = roundCoordsForCache(SAN_PEDRO_COORDS.latitude, SAN_PEDRO_COORDS.longitude);
    }

    const { feed } = await fetchInaHydrologyCorridor(coords.latitude, coords.longitude, env, {
      fetchImpl,
    });

    const shouldCache = feed.enabled && !feed.circuitOpen && feed.stations.length > 0;

    logBffEvent({
      route: '/api/hydrology/stations',
      status: 200,
      upstream: 'ina-siyah',
      latencyMs: Date.now() - startedAt,
      isFallback: feed.status === 'degraded',
      note: !feed.enabled ? 'DISABLED' : feed.circuitOpen ? 'CIRCUIT_OPEN' : undefined,
    });

    return createJsonResponse(request, feed, {
      status: 200,
      cachePolicy: shouldCache ? CACHE_POLICIES.hydrology : null,
      noStore: !shouldCache,
      env,
    });
  } catch (err) {
    const bffErr = err instanceof BffError ? err : undefined;
    logBffEvent({
      route: '/api/hydrology/stations',
      status: bffErr?.httpStatus ?? 500,
      upstream: bffErr?.source ?? 'ina-siyah',
      latencyMs: Date.now() - startedAt,
      errorCode: bffErr?.code ?? 'INTERNAL_ERROR',
    });
    return createErrorResponse(request, err, env);
  }
}

export async function GET(request: Request): Promise<Response> {
  return handleHydrologyStationsRequest(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return createOptionsResponse(request, readServerEnv());
}
