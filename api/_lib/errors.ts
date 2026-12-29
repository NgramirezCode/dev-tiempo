import { isInsidePbaBbox, roundCoordsForCache } from '@shared/risk/geo';
import {
  CoordinatesQuerySchema,
  type ApiErrorCode,
  type TypedApiError,
} from '@shared/schemas/common';
import type { ServerEnv } from './env';
import { maskSecret } from './env';
import { createJsonResponse } from './headers';

export class BffError extends Error {
  readonly code: ApiErrorCode;
  readonly httpStatus: number;
  readonly userMessage: string;
  readonly retryable: boolean;
  readonly retryAfterSeconds: number | null;
  readonly source?: string;

  constructor(options: {
    code: ApiErrorCode;
    message: string;
    userMessage: string;
    httpStatus: number;
    retryable: boolean;
    retryAfterSeconds?: number | null;
    source?: string;
  }) {
    super(options.message);
    this.name = 'BffError';
    this.code = options.code;
    this.httpStatus = options.httpStatus;
    this.userMessage = options.userMessage;
    this.retryable = options.retryable;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
    this.source = options.source;
  }
}

export function createErrorResponse(
  request: Request,
  error: BffError | unknown,
  env?: ServerEnv,
): Response {
  const now = new Date().toISOString();
  const bffErr =
    error instanceof BffError
      ? error
      : new BffError({
          code: 'INTERNAL_ERROR',
          message: error instanceof Error ? error.message : 'Unexpected server error',
          userMessage: 'Ocurrió un error interno al procesar la consulta. Intentá nuevamente.',
          httpStatus: 500,
          retryable: true,
        });

  const safeMessage = maskSecret(bffErr.message, env?.firmsMapKey);
  const payload: TypedApiError = {
    error: {
      code: bffErr.code,
      message: safeMessage,
      userMessage: bffErr.userMessage,
      retryable: bffErr.retryable,
      retryAfterSeconds: bffErr.retryAfterSeconds,
      httpStatus: bffErr.httpStatus,
      source: bffErr.source,
      timestamp: now,
    },
  };

  const extraHeaders: Record<string, string> = {};
  if (bffErr.retryAfterSeconds !== null && bffErr.retryAfterSeconds > 0) {
    extraHeaders['Retry-After'] = String(bffErr.retryAfterSeconds);
  }

  return createJsonResponse(request, payload, {
    status: bffErr.httpStatus,
    noStore: true,
    extraHeaders,
    env,
  });
}

export interface ParsedCoordinates {
  latitude: number;
  longitude: number;
  isInPba: boolean;
}

/**
 * Extrae y valida `lat` y `lon` de la URL con Zod, devolviendo coordenadas redondeadas a 2 decimales.
 */
export function parseCoordinatesFromRequest(request: Request): ParsedCoordinates {
  const url = new URL(request.url);
  const rawLat = url.searchParams.get('lat');
  const rawLon = url.searchParams.get('lon');

  if (rawLat === null || rawLon === null || rawLat.trim() === '' || rawLon.trim() === '') {
    throw new BffError({
      code: 'INVALID_PARAMS',
      message: 'Missing required query parameters lat and lon',
      userMessage: 'Faltan las coordenadas (lat y lon) para realizar la consulta.',
      httpStatus: 400,
      retryable: false,
    });
  }

  const parsed = CoordinatesQuerySchema.safeParse({ lat: rawLat, lon: rawLon });
  if (!parsed.success) {
    const isRangeError =
      Number.isFinite(Number(rawLat)) &&
      Number.isFinite(Number(rawLon)) &&
      (Math.abs(Number(rawLat)) > 90 || Math.abs(Number(rawLon)) > 180);

    throw new BffError({
      code: isRangeError ? 'OUT_OF_RANGE_COORDS' : 'INVALID_PARAMS',
      message: 'Invalid coordinates query parameters',
      userMessage: 'Las coordenadas indicadas no son válidas (lat: -90..90, lon: -180..180).',
      httpStatus: 400,
      retryable: false,
    });
  }

  const rounded = roundCoordsForCache(parsed.data.lat, parsed.data.lon);
  return {
    latitude: rounded.latitude,
    longitude: rounded.longitude,
    isInPba: isInsidePbaBbox(rounded.latitude, rounded.longitude),
  };
}
