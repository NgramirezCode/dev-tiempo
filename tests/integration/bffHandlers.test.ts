import { handleFloodRequest } from '../../api/flood/index';
import { handleGeocodeRequest } from '../../api/geocode/index';
import { handleHealthRequest } from '../../api/health/index';
import { handleAirQualityRequest } from '../../api/weather/air-quality';
import { handleWeatherRequest } from '../../api/weather/index';
import { handleWildfireHotspotsRequest } from '../../api/wildfire/hotspots';
import { handleWildfireRequest } from '../../api/wildfire/index';
import {
  buildAirQualityFixture,
  buildFloodFixture,
  buildOpenMeteoForecastFixture,
  MET_NORWAY_COMPACT_SAN_PEDRO,
  NASA_FIRMS_NOAA20_CSV,
  NASA_FIRMS_SNPP_CSV,
  OPEN_METEO_GEOCODE_SAN_PEDRO,
} from '../fixtures/mockPayloads';
import { describe, expect, it, vi } from 'vitest';

function jsonRes(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function textRes(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/csv' },
  });
}

describe('Integración de endpoints BFF (/api/*)', () => {
  it('GET /api/weather happy path devuelve WeatherSnapshot + AirQuality + Cache-Control 15m/30m', async () => {
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('api.open-meteo.com/v1/forecast')) {
        return jsonRes(buildOpenMeteoForecastFixture());
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return jsonRes(buildAirQualityFixture());
      }
      return new Response('Not Found', { status: 404 });
    });

    const req = new Request('http://localhost/api/weather?lat=-33.6795&lon=-59.6669');
    const res = await handleWeatherRequest(req, { UPSTREAM_TIMEOUT_MS: '3000' }, mockFetch);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe(
      'public, s-maxage=900, stale-while-revalidate=1800',
    );
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.attribution.isFallback).toBe(false);
    expect(body.location.latitude).toBe(-33.68);
    expect(body.location.longitude).toBe(-59.67);
    expect(body.airQuality.current.usAqi).toBe(23);
  });

  it('GET /api/weather activa fallback automático a MET Norway ante 503 de Open-Meteo', async () => {
    let capturedMetUserAgent: string | null = null;
    const mockFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes('api.open-meteo.com/v1/forecast')) {
        return new Response('Service Unavailable', { status: 503 });
      }
      if (url.includes('api.met.no/weatherapi/locationforecast/2.0/compact')) {
        const headers = new Headers(init?.headers);
        capturedMetUserAgent = headers.get('user-agent');
        return jsonRes(MET_NORWAY_COMPACT_SAN_PEDRO);
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return jsonRes(buildAirQualityFixture());
      }
      return new Response('Not Found', { status: 404 });
    });

    const req = new Request('http://localhost/api/weather?lat=-33.6795&lon=-59.6669');
    const res = await handleWeatherRequest(
      req,
      {
        MET_USER_AGENT: 'AlertaClimaTest/1.0 (test@ejemplo.local)',
        UPSTREAM_TIMEOUT_MS: '2000',
      },
      mockFetch,
    );

    expect(res.status).toBe(200);
    expect(capturedMetUserAgent).toBe('AlertaClimaTest/1.0 (test@ejemplo.local)');
    const body = await res.json();
    expect(body.status).toBe('degraded');
    expect(body.attribution.isFallback).toBe(true);
    expect(body.attribution.sourceId).toBe('met-norway-compact');
    // 5.0 m/s -> 18.0 km/h
    expect(body.current.windSpeedKmh).toBe(18);
    expect(body.current.apparentTemperatureC).toBeNull();
    expect(body.current.windGustsKmh).toBeNull();
  });

  it('GET /api/weather devuelve HTTP 429 con Retry-After y Cache-Control: no-store si ambos sufren rate limit', async () => {
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('air-quality-api.open-meteo.com')) {
        return jsonRes(buildAirQualityFixture());
      }
      return new Response('Too Many Requests', {
        status: 429,
        headers: { 'Retry-After': '120' },
      });
    });

    const req = new Request('http://localhost/api/weather?lat=-33.68&lon=-59.67');
    const res = await handleWeatherRequest(req, {}, mockFetch);

    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('120');
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body.error.code).toBe('RATE_LIMITED');
  });

  it('GET /api/weather/air-quality devuelve AirQualitySnapshot y s-maxage=1800', async () => {
    const mockFetch = vi.fn<typeof fetch>(async () =>
      jsonRes(buildAirQualityFixture({ pm25: 42, usAqi: 120 })),
    );
    const req = new Request('http://localhost/api/weather/air-quality?lat=-33.68&lon=-59.67');
    const res = await handleAirQualityRequest(req, {}, mockFetch);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe(
      'public, s-maxage=1800, stale-while-revalidate=3600',
    );
    const body = await res.json();
    expect(body.current.category).toBe('high');
  });

  it('GET /api/flood combina GloFAS + lluvia y degrada limpiamente si falla GloFAS', async () => {
    const okFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('flood-api.open-meteo.com')) {
        return jsonRes(buildFloodFixture('surge', '2026-12-29'));
      }
      return jsonRes(buildOpenMeteoForecastFixture());
    });

    const req = new Request('http://localhost/api/flood?lat=-33.68&lon=-59.67');
    const okRes = await handleFloodRequest(req, {}, okFetch);
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('cache-control')).toBe(
      'public, s-maxage=10800, stale-while-revalidate=43200',
    );
    const okBody = await okRes.json();
    expect(okBody.fluvialApplicable).toBe(true);
    expect(okBody.level).toBe('very_high');

    // Fallo solo de GloFAS -> degrada a solo pluvial sin 500
    const degradedFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('flood-api.open-meteo.com')) {
        return new Response('Bad Gateway', { status: 502 });
      }
      return jsonRes(buildOpenMeteoForecastFixture({ rain24h: 60 }));
    });
    const degRes = await handleFloodRequest(req, {}, degradedFetch);
    expect(degRes.status).toBe(200);
    const degBody = await degRes.json();
    expect(degBody.status).toBe('degraded');
    expect(degBody.fluvialSubIndex).toBeNull();
    expect(degBody.level).toBe('high');
  });

  it('GET /api/wildfire y /hotspots devuelven estado tipado MISSING_CONFIG cuando falta FIRMS_MAP_KEY', async () => {
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('api.open-meteo.com/v1/forecast')) {
        return jsonRes(buildOpenMeteoForecastFixture());
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return jsonRes(buildAirQualityFixture());
      }
      throw new Error(`No debe llamar a FIRMS sin clave: ${url}`);
    });

    const req = new Request('http://localhost/api/wildfire?lat=-33.68&lon=-59.67&days=2');
    const res = await handleWildfireRequest(req, { FIRMS_MAP_KEY: '' }, mockFetch);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body.configStatus).toBe('MISSING_CONFIG');
    expect(body.status).toBe('degraded');
    expect(body.hotspotSubIndex).toBeNull();
    expect(body.geojson.type).toBe('FeatureCollection');
    expect(body.geojson.features).toHaveLength(0);

    const feedRes = await handleWildfireHotspotsRequest(
      new Request('http://localhost/api/wildfire/hotspots?days=1'),
      { FIRMS_MAP_KEY: '' },
      mockFetch,
    );
    expect(feedRes.status).toBe(200);
    const feedBody = await feedRes.json();
    expect(feedBody.configStatus).toBe('MISSING_CONFIG');
  });

  it('GET /api/wildfire con FIRMS_MAP_KEY parsea y deduplica SNPP + NOAA-20 sin exponer el secreto', async () => {
    const secretKey = 'SECRET_TEST_KEY_1234567890ABCDEF';
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('VIIRS_SNPP_NRT')) return textRes(NASA_FIRMS_SNPP_CSV);
      if (url.includes('VIIRS_NOAA20_NRT')) return textRes(NASA_FIRMS_NOAA20_CSV);
      if (url.includes('api.open-meteo.com/v1/forecast')) {
        return jsonRes(buildOpenMeteoForecastFixture());
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return jsonRes(buildAirQualityFixture());
      }
      return new Response('Not Found', { status: 404 });
    });

    const req = new Request('http://localhost/api/wildfire?lat=-33.68&lon=-59.67&days=2');
    const res = await handleWildfireRequest(req, { FIRMS_MAP_KEY: secretKey }, mockFetch);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe(
      'public, s-maxage=1200, stale-while-revalidate=7200',
    );
    const rawText = await res.text();
    expect(rawText).not.toContain(secretKey);

    const body = JSON.parse(rawText);
    expect(body.configStatus).toBe('OK');
    expect(body.hotspots).toHaveLength(4);
    expect(body.geojson.features).toHaveLength(4);
    expect(body.nearbyCounts.within15kmReliable).toBeGreaterThanOrEqual(2);
  });

  it('GET /api/geocode prioriza Buenos Aires sobre otras provincias y cachea 24 h', async () => {
    const mockFetch = vi.fn<typeof fetch>(async () => jsonRes(OPEN_METEO_GEOCODE_SAN_PEDRO));
    const req = new Request('http://localhost/api/geocode?q=San%20Pedro');
    const res = await handleGeocodeRequest(req, {}, mockFetch);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, s-maxage=86400');
    const body = await res.json();
    expect(body.results[0].admin1).toBe('Buenos Aires');
    expect(body.results[0].isInPba).toBe(true);
    expect(body.results[1].isInPba).toBe(false);
  });

  it('rechaza parámetros inválidos con HTTP 400 y Cache-Control: no-store', async () => {
    const badCoords = await handleWeatherRequest(
      new Request('http://localhost/api/weather?lat=999&lon=abc'),
    );
    expect(badCoords.status).toBe(400);
    expect(badCoords.headers.get('cache-control')).toBe('no-store');

    const badDays = await handleWildfireRequest(
      new Request('http://localhost/api/wildfire?lat=-33.68&lon=-59.67&days=99'),
    );
    expect(badDays.status).toBe(400);

    const badQuery = await handleGeocodeRequest(
      new Request('http://localhost/api/geocode?q=<script>'),
    );
    expect(badQuery.status).toBe(400);
  });

  it('GET /api/health expone estado booleano sin filtrar claves reales', async () => {
    const res = await handleHealthRequest(new Request('http://localhost/api/health'), {
      FIRMS_MAP_KEY: 'REAL_SECRET_KEY_XYZ',
      MET_USER_AGENT: 'AlertaClima/0.3 (test@local)',
    });
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain('REAL_SECRET_KEY_XYZ');
    const json = JSON.parse(text);
    expect(json.firmsConfigured).toBe(true);
    expect(json.metUserAgentConfigured).toBe(true);
  });
});
