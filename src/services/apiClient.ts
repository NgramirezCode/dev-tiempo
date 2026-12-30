import { roundCoordsForCache } from '@shared/risk/geo';
import type { AirQualitySnapshot } from '@shared/schemas/airQuality';
import type { ApiErrorCode, TypedApiError } from '@shared/schemas/common';
import type { FloodRiskSnapshot } from '@shared/schemas/flood';
import type { GeocodeResponse } from '@shared/schemas/location';
import type { WeatherSnapshot } from '@shared/schemas/weather';
import type { WildfireHotspotsFeed, WildfireSnapshot } from '@shared/schemas/wildfire';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

const VALID_ERROR_CODES = new Set<ApiErrorCode>([
  'INVALID_PARAMS',
  'OUT_OF_RANGE_COORDS',
  'RATE_LIMITED',
  'UPSTREAM_TIMEOUT',
  'UPSTREAM_UNAVAILABLE',
  'UPSTREAM_INVALID_PAYLOAD',
  'MISSING_CONFIG',
  'FIRMS_KEY_MISSING',
  'INTERNAL_ERROR',
]);

const VALID_RISK_LEVELS = new Set(['low', 'moderate', 'high', 'very_high']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isTypedApiError(value: unknown): value is TypedApiError {
  if (!isRecord(value) || !isRecord(value.error)) return false;
  const err = value.error;
  return (
    typeof err.code === 'string' &&
    VALID_ERROR_CODES.has(err.code as ApiErrorCode) &&
    typeof err.message === 'string' &&
    typeof err.userMessage === 'string' &&
    typeof err.retryable === 'boolean' &&
    isFiniteNumber(err.httpStatus)
  );
}

export function isWeatherSnapshot(value: unknown): value is WeatherSnapshot {
  if (!isRecord(value)) return false;
  return (
    isRecord(value.location) &&
    isRecord(value.current) &&
    isFiniteNumber(value.current.temperatureC) &&
    Array.isArray(value.hourly) &&
    Array.isArray(value.daily) &&
    isRecord(value.precipitationSummary) &&
    isRecord(value.attribution) &&
    isNonEmptyString(value.generatedAt)
  );
}

export function isAirQualitySnapshot(value: unknown): value is AirQualitySnapshot {
  if (!isRecord(value)) return false;
  return (
    isRecord(value.location) &&
    isRecord(value.current) &&
    typeof value.current.category === 'string' &&
    VALID_RISK_LEVELS.has(value.current.category) &&
    Array.isArray(value.hourly) &&
    isRecord(value.attribution) &&
    isNonEmptyString(value.generatedAt)
  );
}

export function isFloodRiskSnapshot(value: unknown): value is FloodRiskSnapshot {
  if (!isRecord(value)) return false;
  return (
    isRecord(value.location) &&
    typeof value.level === 'string' &&
    VALID_RISK_LEVELS.has(value.level) &&
    isFiniteNumber(value.score) &&
    isRecord(value.pluvialMetrics) &&
    isRecord(value.fluvialMetrics) &&
    Array.isArray(value.dischargeSeries) &&
    Array.isArray(value.factors) &&
    Array.isArray(value.attributions) &&
    isNonEmptyString(value.generatedAt)
  );
}

export function isWildfireSnapshot(value: unknown): value is WildfireSnapshot {
  if (!isRecord(value)) return false;
  return (
    isRecord(value.location) &&
    typeof value.level === 'string' &&
    VALID_RISK_LEVELS.has(value.level) &&
    isFiniteNumber(value.score) &&
    isRecord(value.rule303030) &&
    isRecord(value.nearbyCounts) &&
    Array.isArray(value.hotspots) &&
    Array.isArray(value.factors) &&
    Array.isArray(value.attributions) &&
    isNonEmptyString(value.generatedAt)
  );
}

function isWildfireHotspotsFeed(value: unknown): value is WildfireHotspotsFeed {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.bbox) &&
    isFiniteNumber(value.days) &&
    Array.isArray(value.hotspots) &&
    isRecord(value.attribution) &&
    isNonEmptyString(value.generatedAt)
  );
}

function isGeocodeResponse(value: unknown): value is GeocodeResponse {
  if (!isRecord(value)) return false;
  return (
    typeof value.query === 'string' &&
    Array.isArray(value.results) &&
    isRecord(value.attribution) &&
    isNonEmptyString(value.generatedAt)
  );
}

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

/**
 * Cliente HTTP liviano para endpoints same-origin del BFF (ya validados con Zod en servidor).
 * Evita re-ejecutar Zod v4 en modo `jitless` sobre arrays extensos en el main thread móvil (TBT).
 */
async function fetchValidated<T>(
  path: string,
  guard: (value: unknown) => value is T,
  signal?: AbortSignal,
): Promise<T> {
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
    if (jsonParsed && isTypedApiError(json)) {
      const apiErr: TypedApiError['error'] = json.error;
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

  if (!guard(json)) {
    throw new ClientApiError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'Response payload failed client structural validation',
      userMessage: 'Los datos recibidos no coinciden con el contrato esperado.',
      httpStatus: 502,
      retryable: true,
      isNetworkError: false,
    });
  }

  return json;
}

export async function fetchWeatherSnapshot(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<WeatherSnapshot> {
  const coords = roundCoordsForCache(latitude, longitude);
  return fetchValidated(
    `/api/weather?lat=${coords.latitude}&lon=${coords.longitude}`,
    isWeatherSnapshot,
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
    isAirQualitySnapshot,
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
    isFloodRiskSnapshot,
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
    isWildfireSnapshot,
    signal,
  );
}

export async function fetchWildfireHotspotsFeed(
  days: 1 | 2 = 2,
  signal?: AbortSignal,
): Promise<WildfireHotspotsFeed> {
  return fetchValidated(`/api/wildfire/hotspots?days=${days}`, isWildfireHotspotsFeed, signal);
}

export async function fetchGeocodeLocations(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodeResponse> {
  return fetchValidated(
    `/api/geocode?q=${encodeURIComponent(query.trim())}`,
    isGeocodeResponse,
    signal,
  );
}
