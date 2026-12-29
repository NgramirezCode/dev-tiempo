import { roundCoordsForCache } from '@shared/risk/geo';
import { AirQualitySnapshotSchema, type AirQualitySnapshot } from '@shared/schemas/airQuality';
import { TypedApiErrorSchema, type ApiErrorCode, type TypedApiError } from '@shared/schemas/common';
import { FloodRiskSnapshotSchema, type FloodRiskSnapshot } from '@shared/schemas/flood';
import { GeocodeResponseSchema, type GeocodeResponse } from '@shared/schemas/location';
import { WeatherSnapshotSchema, type WeatherSnapshot } from '@shared/schemas/weather';
import {
  WildfireHotspotsFeedSchema,
  WildfireSnapshotSchema,
  type WildfireHotspotsFeed,
  type WildfireSnapshot,
} from '@shared/schemas/wildfire';
import type { z } from 'zod';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export class ClientApiError extends Error {
  readonly code: ApiErrorCode;
  readonly httpStatus: number;
  readonly userMessage: string;
  readonly retryable: boolean;
  readonly retryAfterSeconds: number | null;
  readonly isNetworkError: boolean;

  constructor(options: {
    code: ApiErrorCode;
    message: string;
    userMessage: string;
    httpStatus: number;
    retryable: boolean;
    retryAfterSeconds?: number | null;
    isNetworkError?: boolean;
  }) {
    super(options.message);
    this.name = 'ClientApiError';
    this.code = options.code;
    this.httpStatus = options.httpStatus;
    this.userMessage = options.userMessage;
    this.retryable = options.retryable;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
    this.isNetworkError = options.isNetworkError ?? false;
  }
}

async function fetchValidated<TSchema extends z.ZodTypeAny>(
  path: string,
  schema: TSchema,
  signal?: AbortSignal,
): Promise<z.infer<TSchema>> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ClientApiError({
      code: 'UPSTREAM_UNAVAILABLE',
      message: err instanceof Error ? err.message : 'Network error',
      userMessage: 'Sin conexión o error de red al consultar el servidor.',
      httpStatus: 0,
      retryable: true,
      isNetworkError: true,
    });
  }

  let json: unknown;
  let jsonParsed = false;
  try {
    json = await response.json();
    jsonParsed = true;
  } catch {
    jsonParsed = false;
  }

  if (!response.ok) {
    if (jsonParsed) {
      const parsedErr = TypedApiErrorSchema.safeParse(json);
      if (parsedErr.success) {
        const apiErr: TypedApiError['error'] = parsedErr.data.error;
        throw new ClientApiError({
          code: apiErr.code,
          message: apiErr.message,
          userMessage: apiErr.userMessage,
          httpStatus: apiErr.httpStatus,
          retryable: apiErr.retryable,
          retryAfterSeconds: apiErr.retryAfterSeconds ?? null,
          isNetworkError: false,
        });
      }
    }

    const isRateLimit = response.status === 429;
    const isServerError = response.status >= 500;
    const rawRetryAfter = response.headers.get('retry-after');
    const parsedRetryAfter = rawRetryAfter !== null ? Number(rawRetryAfter) : Number.NaN;
    const retryAfterSeconds =
      isRateLimit && Number.isFinite(parsedRetryAfter) && parsedRetryAfter > 0
        ? Math.ceil(parsedRetryAfter)
        : null;

    throw new ClientApiError({
      code: isRateLimit
        ? 'RATE_LIMITED'
        : isServerError
          ? 'INTERNAL_ERROR'
          : 'UPSTREAM_UNAVAILABLE',
      message: jsonParsed
        ? `HTTP ${response.status}`
        : `Non-JSON error response (HTTP ${response.status})`,
      userMessage: isRateLimit
        ? 'Se alcanzó el límite temporal de consultas. Reintentá en unos minutos.'
        : isServerError
          ? `El servidor no está disponible temporalmente (HTTP ${response.status}). Intentá nuevamente en unos instantes.`
          : 'No pudimos obtener estos datos en este momento.',
      httpStatus: response.status,
      retryable: isServerError || isRateLimit,
      retryAfterSeconds,
      isNetworkError: false,
    });
  }

  if (!jsonParsed) {
    throw new ClientApiError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: `Non-JSON response (HTTP ${response.status})`,
      userMessage: 'El servidor respondió con un formato inesperado.',
      httpStatus: response.status,
      retryable: false,
      isNetworkError: false,
    });
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ClientApiError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'Response payload failed client Zod validation',
      userMessage: 'Los datos recibidos no coinciden con el contrato esperado.',
      httpStatus: 502,
      retryable: true,
      isNetworkError: false,
    });
  }

  return parsed.data;
}

export async function fetchWeatherSnapshot(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<WeatherSnapshot> {
  const coords = roundCoordsForCache(latitude, longitude);
  return fetchValidated(
    `/api/weather?lat=${coords.latitude}&lon=${coords.longitude}`,
    WeatherSnapshotSchema,
    signal,
  );
}

export async function fetchAirQualitySnapshot(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<AirQualitySnapshot> {
  const coords = roundCoordsForCache(latitude, longitude);
  return fetchValidated(
    `/api/weather/air-quality?lat=${coords.latitude}&lon=${coords.longitude}`,
    AirQualitySnapshotSchema,
    signal,
  );
}

export async function fetchFloodSnapshot(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<FloodRiskSnapshot> {
  const coords = roundCoordsForCache(latitude, longitude);
  return fetchValidated(
    `/api/flood?lat=${coords.latitude}&lon=${coords.longitude}`,
    FloodRiskSnapshotSchema,
    signal,
  );
}

export async function fetchWildfireSnapshot(
  latitude: number,
  longitude: number,
  days: 1 | 2 = 2,
  signal?: AbortSignal,
): Promise<WildfireSnapshot> {
  const coords = roundCoordsForCache(latitude, longitude);
  return fetchValidated(
    `/api/wildfire?lat=${coords.latitude}&lon=${coords.longitude}&days=${days}`,
    WildfireSnapshotSchema,
    signal,
  );
}

export async function fetchWildfireHotspotsFeed(
  days: 1 | 2 = 2,
  signal?: AbortSignal,
): Promise<WildfireHotspotsFeed> {
  return fetchValidated(`/api/wildfire/hotspots?days=${days}`, WildfireHotspotsFeedSchema, signal);
}

export async function fetchGeocodeLocations(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodeResponse> {
  return fetchValidated(
    `/api/geocode?q=${encodeURIComponent(query.trim())}`,
    GeocodeResponseSchema,
    signal,
  );
}
