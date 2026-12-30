import {
  DEFAULT_UPSTREAM_TIMEOUT_MS,
  INITIAL_RETRY_BACKOFF_MS,
  MAX_UPSTREAM_RETRIES,
} from '../../shared/constants/cache.js';
import { maskSecret } from './env.js';
import { BffError } from './errors.js';

export const DEFAULT_MAX_TEXT_BYTES = 5 * 1024 * 1024; // 5 MB

export interface FetchResilienceOptions {
  timeoutMs?: number;
  maxRetries?: number;
  headers?: Record<string, string>;
  sourceName: string;
  fetchImpl?: typeof fetch;
  secretToRedact?: string | null;
  allowNotModified?: boolean;
  maxBytes?: number;
}

function parseRetryAfterHeader(value: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  const asSeconds = Number(trimmed);
  if (Number.isFinite(asSeconds) && asSeconds > 0) {
    return Math.ceil(asSeconds);
  }
  const asDate = Date.parse(trimmed);
  if (!Number.isNaN(asDate)) {
    const diffSec = Math.ceil((asDate - Date.now()) / 1000);
    return diffSec > 0 ? diffSec : null;
  }
  return null;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffMs(attempt: number): number {
  const base = INITIAL_RETRY_BACKOFF_MS * 2 ** attempt;
  const jitter = Math.floor(Math.random() * 150);
  return base + jitter;
}

/**
 * Cliente HTTP común con AbortController timeout (6 s por defecto) y hasta 2 reintentos
 * con exponential backoff + jitter únicamente ante errores transitorios (5xx / red / timeout).
 * No reintenta 4xx; en 429 propaga `RATE_LIMITED` respetando `Retry-After`.
 */
export async function fetchWithResilience(
  url: string,
  options: FetchResilienceOptions,
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_UPSTREAM_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? MAX_UPSTREAM_RETRIES;
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  let lastError: BffError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchFn(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...options.headers,
        },
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (response.ok || (options.allowNotModified && response.status === 304)) {
        return response;
      }

      if (response.status === 429) {
        const retryAfterSeconds = parseRetryAfterHeader(response.headers.get('retry-after')) ?? 60;
        throw new BffError({
          code: 'RATE_LIMITED',
          message: maskSecret(
            `Upstream ${options.sourceName} returned 429 Too Many Requests`,
            options.secretToRedact,
          ),
          userMessage: `Se alcanzó el límite temporal de consultas en ${options.sourceName}. Reintentá en unos minutos.`,
          httpStatus: 429,
          retryable: true,
          retryAfterSeconds,
          source: options.sourceName,
        });
      }

      if (response.status >= 400 && response.status < 500) {
        let bodySnippet = '';
        try {
          bodySnippet = (await response.text()).slice(0, 200);
        } catch {
          bodySnippet = '';
        }
        const isInvalidFirmsKey =
          options.sourceName.includes('NASA FIRMS') && /invalid\s+map_key/i.test(bodySnippet);

        throw new BffError({
          code: isInvalidFirmsKey ? 'MISSING_CONFIG' : 'UPSTREAM_UNAVAILABLE',
          message: maskSecret(
            isInvalidFirmsKey
              ? `Upstream ${options.sourceName} rejected MAP_KEY (HTTP ${response.status})`
              : `Upstream ${options.sourceName} returned HTTP ${response.status}`,
            options.secretToRedact,
          ),
          userMessage: isInvalidFirmsKey
            ? 'La clave configurada en el servidor para focos satelitales fue rechazada por NASA FIRMS.'
            : `No se pudo obtener información desde ${options.sourceName} (HTTP ${response.status}).`,
          httpStatus: 502,
          retryable: false,
          source: options.sourceName,
        });
      }

      // 5xx -> transitorio, elegible para reintento
      lastError = new BffError({
        code: 'UPSTREAM_UNAVAILABLE',
        message: `Upstream ${options.sourceName} returned HTTP ${response.status}`,
        userMessage: `${options.sourceName} no está disponible temporalmente. Intentá nuevamente en unos instantes.`,
        httpStatus: 503,
        retryable: true,
        source: options.sourceName,
      });
    } catch (err) {
      clearTimeout(timer);

      if (err instanceof BffError) {
        if (!err.retryable || err.code === 'RATE_LIMITED') {
          throw err;
        }
        lastError = err;
      } else {
        const isAbort =
          (err instanceof DOMException && err.name === 'AbortError') ||
          (err instanceof Error && err.name === 'AbortError');

        lastError = new BffError({
          code: isAbort ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNAVAILABLE',
          message: isAbort
            ? `Upstream ${options.sourceName} timed out after ${timeoutMs} ms`
            : `Network error calling ${options.sourceName}`,
          userMessage: isAbort
            ? `La consulta a ${options.sourceName} tardó demasiado en responder.`
            : `Error de red al conectar con ${options.sourceName}.`,
          httpStatus: isAbort ? 504 : 503,
          retryable: true,
          source: options.sourceName,
        });
      }
    }

    if (attempt < maxRetries) {
      await sleepMs(computeBackoffMs(attempt));
    }
  }

  throw (
    lastError ??
    new BffError({
      code: 'UPSTREAM_UNAVAILABLE',
      message: `Upstream ${options.sourceName} failed after retries`,
      userMessage: `No se pudo conectar con ${options.sourceName}.`,
      httpStatus: 503,
      retryable: true,
      source: options.sourceName,
    })
  );
}

export async function fetchJsonWithResilience<T = unknown>(
  url: string,
  options: FetchResilienceOptions,
): Promise<T> {
  const response = await fetchWithResilience(url, options);
  try {
    return (await response.json()) as T;
  } catch {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: `Invalid JSON payload from ${options.sourceName}`,
      userMessage: `Respuesta inesperada de ${options.sourceName}.`,
      httpStatus: 502,
      retryable: true,
      source: options.sourceName,
    });
  }
}

export async function fetchTextWithResilience(
  url: string,
  options: FetchResilienceOptions,
): Promise<string> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_TEXT_BYTES;
  const response = await fetchWithResilience(url, {
    ...options,
    headers: {
      Accept: 'text/csv, text/plain;q=0.9, */*;q=0.8',
      ...options.headers,
    },
  });

  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new BffError({
        code: 'UPSTREAM_INVALID_PAYLOAD',
        message: `Upstream ${options.sourceName} response exceeds ${maxBytes} bytes`,
        userMessage: `La respuesta recibida de ${options.sourceName} supera el tamaño máximo seguro.`,
        httpStatus: 502,
        retryable: false,
        source: options.sourceName,
      });
    }
  }

  if (response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let receivedBytes = 0;
    let text = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        receivedBytes += value.byteLength;
        if (receivedBytes > maxBytes) {
          await reader.cancel();
          throw new BffError({
            code: 'UPSTREAM_INVALID_PAYLOAD',
            message: `Upstream ${options.sourceName} stream exceeded ${maxBytes} bytes`,
            userMessage: `La respuesta recibida de ${options.sourceName} supera el tamaño máximo seguro.`,
            httpStatus: 502,
            retryable: false,
            source: options.sourceName,
          });
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
      return text;
    } finally {
      reader.releaseLock();
    }
  }

  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: `Upstream ${options.sourceName} payload exceeded ${maxBytes} bytes`,
      userMessage: `La respuesta recibida de ${options.sourceName} supera el tamaño máximo seguro.`,
      httpStatus: 502,
      retryable: false,
      source: options.sourceName,
    });
  }
  return text;
}
