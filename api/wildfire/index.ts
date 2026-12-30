import { CACHE_POLICIES } from '../../shared/constants/cache.js';
import { SAN_PEDRO_COORDS } from '../../shared/constants/geography.js';
import { isInsidePbaBbox, roundCoordsForCache } from '../../shared/risk/geo.js';
import {
  evaluateWildfireRisk,
  selectWorstCooccurrentWildfireWeather,
} from '../../shared/risk/wildfireRisk.js';
import { WildfireDaysSchema, type DataAttribution } from '../../shared/schemas/common.js';
import {
  WildfireSnapshotSchema,
  type WildfireConfigStatus,
} from '../../shared/schemas/wildfire.js';
import { fetchMetNorwayCompact } from '../_lib/adapters/metNorway.js';
import { fetchNasaFirmsPbaFeed } from '../_lib/adapters/nasaFirms.js';
import { fetchOpenMeteoAirQuality } from '../_lib/adapters/openMeteoAirQuality.js';
import { fetchOpenMeteoForecast } from '../_lib/adapters/openMeteoForecast.js';
import { readServerEnv, type RawEnvSource } from '../_lib/env.js';
import { BffError, createErrorResponse, parseCoordinatesFromRequest } from '../_lib/errors.js';
import { createJsonResponse, createOptionsResponse } from '../_lib/headers.js';
import { logBffEvent } from '../_lib/logger.js';

export async function handleWildfireRequest(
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
    const rawDays = url.searchParams.get('days');

    const parsedDays = WildfireDaysSchema.safeParse(rawDays ?? 2);
    if (!parsedDays.success) {
      throw new BffError({
        code: 'INVALID_PARAMS',
        message: 'Invalid days query parameter',
        userMessage: 'El parámetro days debe ser 1 o 2.',
        httpStatus: 400,
        retryable: false,
      });
    }

    let location: { latitude: number; longitude: number; isInPba: boolean };

    if (rawLat !== null || rawLon !== null) {
      location = parseCoordinatesFromRequest(request);
    } else {
      const rounded = roundCoordsForCache(SAN_PEDRO_COORDS.latitude, SAN_PEDRO_COORDS.longitude);
      location = {
        latitude: rounded.latitude,
        longitude: rounded.longitude,
        isInPba: isInsidePbaBbox(rounded.latitude, rounded.longitude),
      };
    }

    const [firmsOutcome, weatherOutcome, aqOutcome] = await Promise.allSettled([
      fetchNasaFirmsPbaFeed(parsedDays.data, env, { fetchImpl }),
      fetchOpenMeteoForecast(location.latitude, location.longitude, {
        timeoutMs: env.upstreamTimeoutMs,
        fetchImpl,
      }).catch(() =>
        fetchMetNorwayCompact(location.latitude, location.longitude, {
          timeoutMs: env.upstreamTimeoutMs,
          userAgent: env.metUserAgent,
          fetchImpl,
        }),
      ),
      fetchOpenMeteoAirQuality(location.latitude, location.longitude, {
        timeoutMs: env.upstreamTimeoutMs,
        fetchImpl,
      }),
    ]);

    const firmsFeed = firmsOutcome.status === 'fulfilled' ? firmsOutcome.value : null;
    const weatherData = weatherOutcome.status === 'fulfilled' ? weatherOutcome.value : null;
    const aqData = aqOutcome.status === 'fulfilled' ? aqOutcome.value : null;

    const configStatus: WildfireConfigStatus =
      firmsFeed?.configStatus ?? (env.firmsConfigured ? 'OK' : 'MISSING_CONFIG');
    const firmsAvailable = firmsFeed !== null && configStatus === 'OK';

    const attributions: DataAttribution[] = [];
    if (firmsFeed) attributions.push(firmsFeed.attribution);
    if (weatherData) attributions.push(weatherData.attribution);
    if (aqData) attributions.push(aqData.attribution);

    if (attributions.length === 0) {
      throw new BffError({
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'All wildfire data sources failed',
        userMessage: 'No se pudieron consultar los datos de incendios, clima ni calidad del aire.',
        httpStatus: 503,
        retryable: true,
        source: 'nasa-firms-viirs',
      });
    }

    // Evaluar condición meteorológica co-ocurrente más desfavorable en 24 h (evita mezclar Tmax seca con viento de lluvia posterior)
    const weatherInput = weatherData ? selectWorstCooccurrentWildfireWeather(weatherData) : null;

    const smokeInput = aqData
      ? {
          pm25: aqData.current.pm25,
          pm10: aqData.current.pm10,
          carbonMonoxide: aqData.current.carbonMonoxide,
          usAqi: aqData.current.usAqi,
        }
      : null;

    const firmsRejectedReason =
      firmsOutcome.status === 'rejected' && firmsOutcome.reason instanceof BffError
        ? firmsOutcome.reason.userMessage
        : null;

    const snapshot = WildfireSnapshotSchema.parse(
      evaluateWildfireRisk({
        location,
        weather: weatherInput,
        hotspots: firmsAvailable ? firmsFeed.hotspots : [],
        firmsAvailable,
        configStatus,
        firmsUnavailableReason:
          configStatus === 'MISSING_CONFIG'
            ? firmsFeed?.messageEs
            : !firmsAvailable
              ? (firmsRejectedReason ??
                'No pudimos consultar los focos satelitales NASA FIRMS en este momento; se muestra el peligro meteorológico 30-30-30 y humo.')
              : null,
        smoke: smokeInput,
        attributions,
      }),
    );

    logBffEvent(
      {
        route: '/api/wildfire',
        status: 200,
        upstream: firmsAvailable ? 'nasa-firms-viirs' : 'degraded-wildfire',
        latencyMs: Date.now() - startedAt,
        isFallback: !firmsAvailable,
        note: configStatus === 'MISSING_CONFIG' ? 'MISSING_CONFIG' : undefined,
      },
      env.firmsMapKey,
    );

    const isFirmsDegraded = !firmsAvailable;
    const cachePolicy = isFirmsDegraded
      ? null
      : firmsFeed?.status === 'degraded'
        ? { sMaxAgeSeconds: 60, staleWhileRevalidateSeconds: 0 }
        : CACHE_POLICIES.wildfire;

    return createJsonResponse(request, snapshot, {
      status: 200,
      cachePolicy,
      noStore: isFirmsDegraded,
      env,
    });
  } catch (err) {
    const bffErr = err instanceof BffError ? err : undefined;
    logBffEvent(
      {
        route: '/api/wildfire',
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
  return handleWildfireRequest(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return createOptionsResponse(request, readServerEnv());
}
