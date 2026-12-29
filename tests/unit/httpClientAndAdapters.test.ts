import { describe, expect, it, vi } from 'vitest';
import { normalizeMetNorwayCompact } from '../../api/_lib/adapters/metNorway';
import { fetchNasaFirmsPbaFeed } from '../../api/_lib/adapters/nasaFirms';
import { normalizeOpenMeteoAirQuality } from '../../api/_lib/adapters/openMeteoAirQuality';
import { normalizeOpenMeteoFlood } from '../../api/_lib/adapters/openMeteoFlood';
import { normalizeOpenMeteoForecast } from '../../api/_lib/adapters/openMeteoForecast';
import { normalizeOpenMeteoGeocode } from '../../api/_lib/adapters/openMeteoGeocode';
import { maskSecret, readServerEnv } from '../../api/_lib/env';
import { BffError, createErrorResponse, parseCoordinatesFromRequest } from '../../api/_lib/errors';
import {
  buildCacheControlHeader,
  buildCorsHeaders,
  createJsonResponse,
  createOptionsResponse,
} from '../../api/_lib/headers';
import {
  fetchJsonWithResilience,
  fetchTextWithResilience,
  fetchWithResilience,
} from '../../api/_lib/httpClient';
import { logBffEvent } from '../../api/_lib/logger';
import { NASA_FIRMS_NOAA20_CSV } from '../fixtures/mockPayloads';

describe('Cliente HTTP resiliente (api/_lib/httpClient.ts)', () => {
  it('propaga RATE_LIMITED (429) respetando Retry-After numérico sin reintentar', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response('Too Many Requests', {
        status: 429,
        headers: { 'Retry-After': '95' },
      });
    });

    await expect(
      fetchWithResilience('https://example.test/api', {
        sourceName: 'TestUpstream',
        maxRetries: 2,
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      httpStatus: 429,
      retryable: true,
      retryAfterSeconds: 95,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('parsea Retry-After en formato HTTP-date y aplica fallback de 60 s si falta o es inválido', async () => {
    const futureDate = new Date(Date.now() + 180_000).toUTCString();
    const dateFetch = vi.fn<typeof fetch>(
      async () =>
        new Response('Slow down', {
          status: 429,
          headers: { 'Retry-After': futureDate },
        }),
    );

    try {
      await fetchWithResilience('https://example.test/date', {
        sourceName: 'DateUpstream',
        fetchImpl: dateFetch,
      });
      expect.unreachable('Debía lanzar BffError RATE_LIMITED');
    } catch (err) {
      expect(err).toBeInstanceOf(BffError);
      const bff = err as BffError;
      expect(bff.code).toBe('RATE_LIMITED');
      expect(bff.retryAfterSeconds).toBeGreaterThanOrEqual(170);
      expect(bff.retryAfterSeconds).toBeLessThanOrEqual(185);
    }

    const invalidHeaderFetch = vi.fn<typeof fetch>(
      async () =>
        new Response('Slow down', {
          status: 429,
          headers: { 'Retry-After': 'not-a-valid-value' },
        }),
    );

    await expect(
      fetchWithResilience('https://example.test/invalid-ra', {
        sourceName: 'FallbackRetryAfter',
        fetchImpl: invalidHeaderFetch,
      }),
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSeconds: 60,
    });
  });

  it('no reintenta errores 4xx no transitorios (ej. 404) y devuelve HTTP 502 no reintentable', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response('Not Found', { status: 404 }));

    await expect(
      fetchWithResilience('https://example.test/missing', {
        sourceName: 'TestUpstream',
        maxRetries: 2,
        fetchImpl: fetchMock,
      }),
    ).rejects.toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
      httpStatus: 502,
      retryable: false,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reintenta ante 503 transitorio y recupera si el intento siguiente devuelve 200', async () => {
    let calls = 0;
    const fetchMock = vi.fn<typeof fetch>(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('Temporary Failure', { status: 503 });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const data = await fetchJsonWithResilience<{ ok: boolean }>('https://example.test/flaky', {
      sourceName: 'FlakyUpstream',
      maxRetries: 2,
      fetchImpl: fetchMock,
    });

    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('clasifica AbortController timeout como UPSTREAM_TIMEOUT (504) tras agotar reintentos', async () => {
    const slowFetch = vi.fn<typeof fetch>(async (_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    });

    await expect(
      fetchWithResilience('https://example.test/slow', {
        sourceName: 'SlowUpstream',
        timeoutMs: 40,
        maxRetries: 1,
        fetchImpl: slowFetch,
      }),
    ).rejects.toMatchObject({
      code: 'UPSTREAM_TIMEOUT',
      httpStatus: 504,
      retryable: true,
    });

    expect(slowFetch).toHaveBeenCalledTimes(2);
  });

  it('clasifica errores de red (TypeError) como UPSTREAM_UNAVAILABLE (503)', async () => {
    const netErrFetch = vi.fn<typeof fetch>(async () => {
      throw new TypeError('fetch failed');
    });

    await expect(
      fetchWithResilience('https://example.test/neterr', {
        sourceName: 'OfflineUpstream',
        maxRetries: 0,
        fetchImpl: netErrFetch,
      }),
    ).rejects.toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
      httpStatus: 503,
      retryable: true,
    });
  });

  it('rechaza JSON malformado con UPSTREAM_INVALID_PAYLOAD (502) y soporta texto CSV', async () => {
    const badJsonFetch = vi.fn<typeof fetch>(
      async () => new Response('<html>Bad Gateway</html>', { status: 200 }),
    );

    await expect(
      fetchJsonWithResilience('https://example.test/bad-json', {
        sourceName: 'MalformedUpstream',
        maxRetries: 0,
        fetchImpl: badJsonFetch,
      }),
    ).rejects.toMatchObject({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      httpStatus: 502,
      retryable: true,
    });

    let capturedAccept: string | null = null;
    const csvFetch = vi.fn<typeof fetch>(async (_input, init) => {
      capturedAccept = new Headers(init?.headers).get('accept');
      return new Response('a,b\n1,2', { status: 200 });
    });

    const csv = await fetchTextWithResilience('https://example.test/csv', {
      sourceName: 'CsvUpstream',
      fetchImpl: csvFetch,
    });
    expect(csv).toBe('a,b\n1,2');
    expect(capturedAccept).toContain('text/csv');
  });
});

describe('Normalizadores y adaptadores upstream (casos borde y payloads malformados)', () => {
  it('rechaza payloads malformados con UPSTREAM_INVALID_PAYLOAD en todos los adaptadores', () => {
    expect(() => normalizeOpenMeteoForecast({ broken: true }, -33.68, -59.67)).toThrow(BffError);
    expect(() =>
      normalizeMetNorwayCompact({ properties: { timeseries: [] } }, -33.68, -59.67),
    ).toThrow(BffError);
    expect(() => normalizeOpenMeteoAirQuality({ invalid: 1 }, -33.68, -59.67)).toThrow(BffError);
    expect(() => normalizeOpenMeteoFlood({ daily: {} }, '2026-12-29')).toThrow(BffError);
    expect(() => normalizeOpenMeteoGeocode({ results: 'not-an-array' }, 'San Pedro')).toThrow(
      BffError,
    );
  });

  it('normaliza Open-Meteo Forecast sin series horarias/diarias y corta racha seca ante lluvia >= 2 mm', () => {
    const minimal = normalizeOpenMeteoForecast(
      {
        latitude: -33.68,
        longitude: -59.67,
        utc_offset_seconds: -10800,
        current: {
          time: '2026-12-29T21:00',
          temperature_2m: 20.5,
          relative_humidity_2m: null,
          apparent_temperature: null,
          precipitation: -1,
          weather_code: null,
          wind_speed_10m: null,
          wind_direction_10m: null,
          wind_gusts_10m: null,
          is_day: 0,
        },
        daily: {
          time: ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29'],
          precipitation_sum: [0.5, 12.0, 0.2, 1.0],
        },
      },
      -33.68,
      -59.67,
    );

    expect(minimal.current.isDay).toBe(false);
    expect(minimal.current.precipitationMm).toBe(0);
    expect(minimal.hourly).toEqual([]);
    // 2026-12-28 tuvo 0.2 mm (< 2 mm) y 2026-12-27 tuvo 12.0 mm (>= 2 mm) -> racha seca = 1
    expect(minimal.precipitationSummary.daysWithoutSignificantRain).toBe(1);
    expect(minimal.precipitationSummary.last24hMm).toBe(0.2);
  });

  it('normaliza MET Norway nocturno con campos opcionales ausentes', () => {
    const nightSnapshot = normalizeMetNorwayCompact(
      {
        properties: {
          meta: { updated_at: '2026-12-29T03:00:00Z' },
          timeseries: [
            {
              time: '2026-12-29T03:00:00Z',
              data: {
                instant: {
                  details: { air_temperature: 17.5 },
                },
                next_12_hours: {
                  summary: { symbol_code: 'clearsky_night' },
                },
              },
            },
          ],
        },
      },
      -33.68,
      -59.67,
    );

    expect(nightSnapshot.current.isDay).toBe(false);
    expect(nightSnapshot.current.relativeHumidityPct).toBeNull();
    expect(nightSnapshot.current.windSpeedKmh).toBeNull();
    expect(nightSnapshot.current.precipitationMm).toBeNull();
    expect(nightSnapshot.attribution.isFallback).toBe(true);
  });

  it('normaliza Open-Meteo Flood con ventana corta sin historial pasado y Open-Meteo Geocode vacío', () => {
    const shortFlood = normalizeOpenMeteoFlood(
      {
        latitude: -33.68,
        longitude: -59.67,
        daily: {
          time: ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'],
          river_discharge: [15000, null, 16200, 18000],
          river_discharge_p75: [15500, 16000, 17000, 19000],
          river_discharge_max: [16000, 17000, 18500, 20000],
        },
      },
      '2026-12-29',
    );
    expect(shortFlood.fluvialMetrics.baselineP50M3s).toBe(16200);
    expect(shortFlood.fluvialMetrics.trend3dPct).toBe(20);

    const emptyGeo = normalizeOpenMeteoGeocode({}, 'Inexistente');
    expect(emptyGeo.results).toEqual([]);
  });

  it('NASA FIRMS degrada parcialmente si falla 1 satélite y falla tipado sin filtrar secreto si fallan todos', async () => {
    const secret = 'SUPER_SECRET_FIRMS_KEY_9876543210';
    const env = readServerEnv({
      FIRMS_MAP_KEY: secret,
      FIRMS_SOURCES: 'VIIRS_SNPP_NRT,VIIRS_NOAA20_NRT',
      UPSTREAM_TIMEOUT_MS: '1500',
    });

    const partialFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('VIIRS_SNPP_NRT')) {
        return new Response('Bad Request', { status: 400 });
      }
      return new Response(NASA_FIRMS_NOAA20_CSV, { status: 200 });
    });

    const partialFeed = await fetchNasaFirmsPbaFeed(2, env, { fetchImpl: partialFetch });
    expect(partialFeed.configStatus).toBe('OK');
    expect(partialFeed.status).toBe('degraded');
    expect(partialFeed.hotspots.length).toBeGreaterThan(0);
    expect(JSON.stringify(partialFeed)).not.toContain(secret);

    const allFailFetch = vi.fn<typeof fetch>(
      async () => new Response('Forbidden', { status: 403 }),
    );
    await expect(fetchNasaFirmsPbaFeed(2, env, { fetchImpl: allFailFetch })).rejects.toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
      httpStatus: 502,
    });
  });
});

describe('Seguridad en errores, CORS, headers y redacción de secretos (api/_lib/)', () => {
  it('parseCoordinatesFromRequest rechaza faltantes y coordenadas fuera de rango', () => {
    expect(() =>
      parseCoordinatesFromRequest(new Request('http://localhost/api/weather')),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_PARAMS', httpStatus: 400 }));

    expect(() =>
      parseCoordinatesFromRequest(new Request('http://localhost/api/weather?lat=95&lon=-59.67')),
    ).toThrowError(expect.objectContaining({ code: 'OUT_OF_RANGE_COORDS', httpStatus: 400 }));
  });

  it('createErrorResponse nunca filtra stack traces ni mensajes internos ni secretos', async () => {
    const secret = 'TOP_SECRET_MAP_KEY_AABBCCDD';
    const env = readServerEnv({ FIRMS_MAP_KEY: secret });
    const req = new Request('http://localhost/api/wildfire');
    const leakedErr = new Error(
      `Internal DB /etc/passwd crash with key=${secret} at /app/secret.ts:42`,
    );

    const res = createErrorResponse(req, leakedErr, env);
    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const text = await res.text();
    expect(text).not.toContain(secret);
    expect(text).not.toContain('/etc/passwd');
    expect(text).not.toContain('secret.ts');
    expect(JSON.parse(text).error.message).toBe('Unexpected server error');
  });

  it('buildCorsHeaders y createOptionsResponse aplican lista blanca estricta', () => {
    const env = readServerEnv({ ALLOWED_ORIGINS: 'https://alertaclima.vercel.app' });

    const allowedReq = new Request('https://api.example.test/api/weather', {
      headers: { Origin: 'https://alertaclima.vercel.app' },
    });
    expect(buildCorsHeaders(allowedReq, env.allowedOrigins)['Access-Control-Allow-Origin']).toBe(
      'https://alertaclima.vercel.app',
    );

    const blockedReq = new Request('https://api.example.test/api/weather', {
      headers: { Origin: 'https://evil.example.com' },
    });
    const blockedHeaders = buildCorsHeaders(blockedReq, env.allowedOrigins);
    expect(blockedHeaders['Access-Control-Allow-Origin']).toBeUndefined();
    expect(blockedHeaders.Vary).toBe('Origin');

    const optRes = createOptionsResponse(allowedReq, env);
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get('cache-control')).toBe('no-store');
    expect(optRes.headers.get('x-frame-options')).toBe('DENY');

    const jsonRes = createJsonResponse(
      allowedReq,
      { ok: true },
      {
        status: 200,
        extraHeaders: { 'X-Custom': '1' },
        env,
      },
    );
    expect(jsonRes.headers.get('x-custom')).toBe('1');
    expect(
      buildCacheControlHeader({ sMaxAgeSeconds: 86400, staleWhileRevalidateSeconds: 86400 }),
    ).toBe('public, max-age=0, s-maxage=86400');
    expect(
      buildCacheControlHeader({ sMaxAgeSeconds: 1800, staleWhileRevalidateSeconds: 7200 }),
    ).toBe('public, max-age=0, s-maxage=1800, stale-while-revalidate=7200');
  });

  it('maskSecret redacta secretos y logBffEvent sanitiza eventos de error 500', () => {
    expect(maskSecret('url/SECRET123/end', 'SECRET123')).toBe('url/[REDACTED]/end');
    expect(maskSecret('short', 'ab')).toBe('short');

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logBffEvent(
      {
        route: '/api/wildfire',
        status: 500,
        latencyMs: 12,
        note: 'failed with MYSECRETKEY123',
      },
      'MYSECRETKEY123',
    );
    expect(errorSpy).toHaveBeenCalledOnce();
    expect(String(errorSpy.mock.calls[0]?.[0])).not.toContain('MYSECRETKEY123');
    expect(String(errorSpy.mock.calls[0]?.[0])).toContain('[REDACTED]');
    errorSpy.mockRestore();
  });
});
