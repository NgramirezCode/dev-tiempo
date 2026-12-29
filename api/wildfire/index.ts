import { CACHE_POLICIES } from '@shared/constants/cache';
import { SAN_PEDRO_COORDS } from '@shared/constants/geography';
import { isInsidePbaBbox, roundCoordsForCache } from '@shared/risk/geo';
import { evaluateWildfireRisk } from '@shared/risk/wildfireRisk';
import {
  CoordinatesQuerySchema,
  WildfireDaysSchema,
  type DataAttribution,
} from '@shared/schemas/common';
import { WildfireSnapshotSchema, type WildfireConfigStatus } from '@shared/schemas/wildfire';
import { fetchMetNorwayCompact } from '../_lib/adapters/metNorway';
import { fetchNasaFirmsPbaFeed } from '../_lib/adapters/nasaFirms';
import { fetchOpenMeteoAirQuality } from '../_lib/adapters/openMeteoAirQuality';
import { fetchOpenMeteoForecast } from '../_lib/adapters/openMeteoForecast';
import { readServerEnv, type RawEnvSource } from '../_lib/env';
import { BffError, createErrorResponse } from '../_lib/errors';
import { createJsonResponse, createOptionsResponse } from '../_lib/headers';
import { logBffEvent } from '../_lib/logger';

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

    let latitude: number = SAN_PEDRO_COORDS.latitude;
    let longitude: number = SAN_PEDRO_COORDS.longitude;

    if (rawLat !== null || rawLon !== null) {
      const parsedCoords = CoordinatesQuerySchema.safeParse({ lat: rawLat, lon: rawLon });
      if (!parsedCoords.success) {
        throw new BffError({
          code: 'INVALID_PARAMS',
          message: 'Invalid lat/lon query parameters',
          userMessage: 'Las coordenadas indicadas no son válidas (lat: -90..90, lon: -180..180).',
          httpStatus: 400,
          retryable: false,
        });
      }
      latitude = parsedCoords.data.lat;
      longitude = parsedCoords.data.lon;
    }

    const rounded = roundCoordsForCache(latitude, longitude);
    const location = {
      latitude: rounded.latitude,
      longitude: rounded.longitude,
      isInPba: isInsidePbaBbox(rounded.latitude, rounded.longitude),
    };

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

    // Evaluar condición más desfavorable entre actual y pico diurno 24 h
    const weatherInput = weatherData
      ? (() => {
          const next24 = weatherData.hourly.slice(0, 24);
          const maxHourlyTemp = next24.reduce<number>(
            (acc, h) => (h.temperatureC !== null ? Math.max(acc, h.temperatureC) : acc),
            weatherData.current.temperatureC,
          );
          const maxHourlyWind = next24.reduce<number>(
            (acc, h) => (h.windSpeedKmh !== null ? Math.max(acc, h.windSpeedKmh) : acc),
            weatherData.current.windSpeedKmh ?? 0,
          );
          return {
            temperatureC: Math.max(weatherData.current.temperatureC, maxHourlyTemp),
            relativeHumidityPct: weatherData.current.relativeHumidityPct,
            windSpeedKmh: Math.max(weatherData.current.windSpeedKmh ?? 0, maxHourlyWind),
            windGustsKmh: weatherData.current.windGustsKmh,
            dryDaysCount: weatherData.precipitationSummary.daysWithoutSignificantRain,
            last7dMm: weatherData.precipitationSummary.last7dMm,
          };
        })()
      : null;

    const smokeInput = aqData
      ? {
          pm25: aqData.current.pm25,
          pm10: aqData.current.pm10,
          carbonMonoxide: aqData.current.carbonMonoxide,
          usAqi: aqData.current.usAqi,
        }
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
              ? 'No pudimos consultar los focos satelitales NASA FIRMS en este momento; se muestra el peligro meteorológico 30-30-30 y humo.'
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

    return createJsonResponse(request, snapshot, {
      status: 200,
      cachePolicy: configStatus === 'OK' ? CACHE_POLICIES.wildfire : null,
      noStore: configStatus === 'MISSING_CONFIG',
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
