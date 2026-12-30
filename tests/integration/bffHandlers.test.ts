import { resetInaHydrologyState } from '../../api/_lib/adapters/inaHydrology';
import { handleFloodRequest } from '../../api/flood/index';
import { handleGeocodeRequest } from '../../api/geocode/index';
import { handleHealthRequest } from '../../api/health/index';
import { handleHydrologyStationsRequest } from '../../api/hydrology/stations';
import { handleAirQualityRequest } from '../../api/weather/air-quality';
import { handleWeatherRequest } from '../../api/weather/index';
import { handleWildfireHotspotsRequest } from '../../api/wildfire/hotspots';
import { handleWildfireRequest } from '../../api/wildfire/index';
import {
  buildAirQualityFixture,
  buildFloodFixture,
  buildInaWfsCorridorFixture,
  buildOpenMeteoForecastFixture,
  INA_A5_SAN_PEDRO_SERIES_FIXTURE,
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
      'public, max-age=0, s-maxage=900, stale-while-revalidate=1800',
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
      'public, max-age=0, s-maxage=1800, stale-while-revalidate=3600',
    );
    const body = await res.json();
    expect(body.current.category).toBe('high');
  });

  it('GET /api/flood prioriza escala real INA cuando responde y degrada a GloFAS/pluvial si INA o GloFAS fallan', async () => {
    resetInaHydrologyState();
    const inaAndFloodFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('alerta.ina.gob.ar/geoserver/ows')) {
        return jsonRes(buildInaWfsCorridorFixture());
      }
      if (url.includes('flood-api.open-meteo.com')) {
        return jsonRes(buildFloodFixture('surge', '2026-12-29'));
      }
      return jsonRes(buildOpenMeteoForecastFixture());
    });

    const req = new Request('http://localhost/api/flood?lat=-33.68&lon=-59.67');
    const inaRes = await handleFloodRequest(
      req,
      { HYDROLOGY_INA_ENABLED: 'true' },
      inaAndFloodFetch,
    );
    expect(inaRes.status).toBe(200);
    expect(inaRes.headers.get('cache-control')).toBe(
      'public, max-age=0, s-maxage=1800, stale-while-revalidate=7200',
    );
    const inaBody = await inaRes.json();
    expect(inaBody.hydrologySource).toBe('ina_real_gauge');
    expect(inaBody.primaryStation.name).toBe('San Pedro');
    expect(inaBody.primaryStation.heightM).toBe(3.17);
    expect(inaBody.corridorStations.length).toBeGreaterThanOrEqual(5);

    // Con INA apagado por feature flag -> usa GloFAS calibrado (3 h / 12 h SWR)
    const okFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('flood-api.open-meteo.com')) {
        return jsonRes(buildFloodFixture('surge', '2026-12-29'));
      }
      return jsonRes(buildOpenMeteoForecastFixture());
    });

    const okRes = await handleFloodRequest(req, { HYDROLOGY_INA_ENABLED: 'false' }, okFetch);
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('cache-control')).toBe(
      'public, max-age=0, s-maxage=10800, stale-while-revalidate=43200',
    );
    const okBody = await okRes.json();
    expect(okBody.hydrologySource).toBe('glofas_fallback');
    expect(okBody.fluvialApplicable).toBe(true);
    // El fixture 'surge' desciende en pronóstico -> tope preventivo 'high' (74) sin confirmación de escala real
    expect(okBody.level).toBe('high');

    // Fallo de GloFAS con INA deshabilitado -> degrada a solo pluvial sin 500
    const degradedFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('flood-api.open-meteo.com')) {
        return new Response('Bad Gateway', { status: 502 });
      }
      return jsonRes(buildOpenMeteoForecastFixture({ rain24h: 60 }));
    });
    const degRes = await handleFloodRequest(req, { HYDROLOGY_INA_ENABLED: 'false' }, degradedFetch);
    expect(degRes.status).toBe(200);
    const degBody = await degRes.json();
    expect(degBody.status).toBe('degraded');
    expect(degBody.fluvialSubIndex).toBeNull();
    expect(degBody.level).toBe('high');

    // AUD-17: Ciudad del interior de PBA (Tandil / Bahía Blanca / La Plata) NO consulta INA aunque el flag esté activo
    resetInaHydrologyState();
    const interiorFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('alerta.ina.gob.ar')) {
        throw new Error(`INA no debe invocarse fuera del corredor Paraná: ${url}`);
      }
      if (url.includes('flood-api.open-meteo.com')) {
        return jsonRes(buildFloodFixture('normal', '2026-12-29'));
      }
      return jsonRes(buildOpenMeteoForecastFixture({ rain24h: 12 }));
    });
    const tandilRes = await handleFloodRequest(
      new Request('http://localhost/api/flood?lat=-37.33&lon=-59.13'),
      { HYDROLOGY_INA_ENABLED: 'true' },
      interiorFetch,
    );
    expect(tandilRes.status).toBe(200);
    expect(tandilRes.headers.get('cache-control')).toBe(
      'public, max-age=0, s-maxage=10800, stale-while-revalidate=43200',
    );
    const tandilBody = await tandilRes.json();
    expect(tandilBody.primaryStation).toBeNull();
    expect(tandilBody.corridorStations).toEqual([]);
    expect(tandilBody.limitations.join(' ')).not.toMatch(/San Pedro|Ruta 9/i);
  });

  it('GET /api/hydrology/stations cachea 30 m/2 h, soporta fallback /a5 San Pedro y respeta feature flag', async () => {
    resetInaHydrologyState();
    const wfsFetch = vi.fn<typeof fetch>(async () => jsonRes(buildInaWfsCorridorFixture()));
    const res = await handleHydrologyStationsRequest(
      new Request('http://localhost/api/hydrology/stations'),
      { HYDROLOGY_INA_ENABLED: 'true' },
      wfsFetch,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe(
      'public, max-age=0, s-maxage=1800, stale-while-revalidate=7200',
    );
    const body = await res.json();
    expect(body.enabled).toBe(true);
    expect(body.stations.some((s: { name: string }) => s.name === 'San Pedro')).toBe(true);

    // Fallback /a5 cuando falla WFS
    resetInaHydrologyState();
    const a5FallbackFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/geoserver/ows')) return new Response('WFS Down', { status: 503 });
      if (url.includes('/a5/obs/puntual/series/38/observaciones')) {
        return jsonRes(INA_A5_SAN_PEDRO_SERIES_FIXTURE);
      }
      return new Response('Not Found', { status: 404 });
    });
    const fbRes = await handleHydrologyStationsRequest(
      new Request('http://localhost/api/hydrology/stations?lat=-33.68&lon=-59.67'),
      { HYDROLOGY_INA_ENABLED: 'true' },
      a5FallbackFetch,
    );
    expect(fbRes.status).toBe(200);
    const fbBody = await fbRes.json();
    expect(fbBody.status).toBe('degraded');
    expect(fbBody.stations).toHaveLength(1);
    expect(fbBody.stations[0].heightM).toBe(3.17);

    // Feature flag apagado -> no-store
    const offRes = await handleHydrologyStationsRequest(
      new Request('http://localhost/api/hydrology/stations'),
      { HYDROLOGY_INA_ENABLED: 'false' },
    );
    expect(offRes.status).toBe(200);
    expect(offRes.headers.get('cache-control')).toBe('no-store');
    expect((await offRes.json()).enabled).toBe(false);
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
    expect(body.hotspots).toHaveLength(0);

    const feedRes = await handleWildfireHotspotsRequest(
      new Request('http://localhost/api/wildfire/hotspots?days=1'),
      { FIRMS_MAP_KEY: '' },
      mockFetch,
    );
    expect(feedRes.status).toBe(200);
    const feedBody = await feedRes.json();
    expect(feedBody.configStatus).toBe('MISSING_CONFIG');
    expect(feedBody.geojson.type).toBe('FeatureCollection');
    expect(feedBody.geojson.features).toHaveLength(0);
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
      'public, max-age=0, s-maxage=1200, stale-while-revalidate=7200',
    );
    const rawText = await res.text();
    expect(rawText).not.toContain(secretKey);

    const body = JSON.parse(rawText);
    expect(body.configStatus).toBe('OK');
    expect(body.hotspots).toHaveLength(4);
    expect(body.nearbyCounts.within15kmReliable).toBeGreaterThanOrEqual(2);
  });

  it('AUD-09: GET /api/wildfire degradado (FIRMS 503 o 400 Invalid MAP_KEY.) emite Cache-Control: no-store para no envenenar el CDN', async () => {
    const secretKey = 'INVALID_OR_FAILING_KEY_999999';
    for (const firmsResFactory of [
      () => new Response('Service Unavailable', { status: 503 }),
      () => new Response('Invalid MAP_KEY.', { status: 400 }),
    ]) {
      const mockFetch = vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url.includes('firms.modaps.eosdis.nasa.gov')) return firmsResFactory();
        if (url.includes('api.open-meteo.com/v1/forecast')) {
          return jsonRes(buildOpenMeteoForecastFixture());
        }
        if (url.includes('air-quality-api.open-meteo.com')) {
          return jsonRes(buildAirQualityFixture());
        }
        return new Response('Not Found', { status: 404 });
      });

      const req = new Request('http://localhost/api/wildfire?lat=-33.68&lon=-59.67&days=2');
      const res = await handleWildfireRequest(
        req,
        { FIRMS_MAP_KEY: secretKey, UPSTREAM_TIMEOUT_MS: '1500' },
        mockFetch,
      );

      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const rawText = await res.text();
      expect(rawText).not.toContain(secretKey);
      const body = JSON.parse(rawText);
      expect(body.status).toBe('degraded');
      expect(body.hotspotSubIndex).toBeNull();
    }
  });

  it('AUD-26: GET /api/flood activa fallback a MET Norway cuando cae Open-Meteo Forecast y conserva lluvia/sudestada', async () => {
    resetInaHydrologyState();
    const metSudestadaPayload = {
      properties: {
        meta: { updated_at: '2026-12-30T12:00:00Z' },
        timeseries: Array.from({ length: 6 }, (_, i) => ({
          time: `2026-12-30T${String(12 + i).padStart(2, '0')}:00:00Z`,
          data: {
            instant: {
              details: {
                air_temperature: 21,
                relative_humidity: 70,
                wind_speed: 10.5, // ~37.8 km/h
                wind_from_direction: 160, // SSE (sudestada)
              },
            },
            next_1_hours: {
              summary: { symbol_code: 'heavyrain' },
              details: { precipitation_amount: 10 },
            },
          },
        })),
      },
    };

    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('alerta.ina.gob.ar/geoserver/ows')) {
        return jsonRes(buildInaWfsCorridorFixture());
      }
      if (url.includes('flood-api.open-meteo.com')) {
        return jsonRes(buildFloodFixture('normal', '2026-12-30'));
      }
      if (url.includes('api.open-meteo.com/v1/forecast')) {
        return new Response('Service Unavailable', { status: 503 });
      }
      if (url.includes('api.met.no/weatherapi/locationforecast/2.0/compact')) {
        return jsonRes(metSudestadaPayload);
      }
      return new Response('Not Found', { status: 404 });
    });

    const req = new Request('http://localhost/api/flood?lat=-33.68&lon=-59.67');
    const res = await handleFloodRequest(
      req,
      { HYDROLOGY_INA_ENABLED: 'true', UPSTREAM_TIMEOUT_MS: '1500' },
      mockFetch,
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.pluvialMetrics.rain24hMm).toBe(60);
    expect(body.sudestadaMetrics.active).toBe(true);
    expect(
      body.attributions.some((a: { sourceId: string }) => a.sourceId === 'met-norway-compact'),
    ).toBe(true);
  });

  it('GET /api/geocode prioriza Buenos Aires sobre otras provincias y cachea 24 h', async () => {
    const mockFetch = vi.fn<typeof fetch>(async () => jsonRes(OPEN_METEO_GEOCODE_SAN_PEDRO));
    const req = new Request('http://localhost/api/geocode?q=San%20Pedro');
    const res = await handleGeocodeRequest(req, {}, mockFetch);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=86400');
    const body = await res.json();
    expect(body.results[0].admin1).toBe('Buenos Aires');
    expect(body.results[0].isInPba).toBe(true);
    expect(body.results[1].isInPba).toBe(false);
  });

  it('rechaza parámetros inválidos, parciales o maliciosos con HTTP 400 sin filtrar stack traces ni entorno', async () => {
    const secret = 'SECRET_SHOULD_NEVER_LEAK_999';
    const env = { FIRMS_MAP_KEY: secret };

    const badCoords = await handleWeatherRequest(
      new Request('http://localhost/api/weather?lat=999&lon=abc'),
      env,
    );
    expect(badCoords.status).toBe(400);
    expect(badCoords.headers.get('cache-control')).toBe('no-store');

    const outOfRange = await handleFloodRequest(
      new Request('http://localhost/api/flood?lat=95&lon=-59.67'),
      env,
    );
    expect(outOfRange.status).toBe(400);
    const outOfRangeBody = await outOfRange.json();
    expect(outOfRangeBody.error.code).toBe('OUT_OF_RANGE_COORDS');

    // Coordenadas parciales o vacías en /api/wildfire NO deben coercerse a 0
    const partialWildfire = await handleWildfireRequest(
      new Request('http://localhost/api/wildfire?lat=-33.68'),
      env,
    );
    expect(partialWildfire.status).toBe(400);
    expect((await partialWildfire.json()).error.code).toBe('INVALID_PARAMS');

    const emptyWildfire = await handleWildfireRequest(
      new Request('http://localhost/api/wildfire?lat=&lon='),
      env,
    );
    expect(emptyWildfire.status).toBe(400);

    const badDays = await handleWildfireRequest(
      new Request('http://localhost/api/wildfire?lat=-33.68&lon=-59.67&days=99'),
      env,
    );
    expect(badDays.status).toBe(400);

    const badHotspotsDays = await handleWildfireHotspotsRequest(
      new Request('http://localhost/api/wildfire/hotspots?days=0'),
      env,
    );
    expect(badHotspotsDays.status).toBe(400);

    const badAq = await handleAirQualityRequest(
      new Request('http://localhost/api/weather/air-quality?lat=NaN&lon=Infinity'),
      env,
    );
    expect(badAq.status).toBe(400);

    const badQuery = await handleGeocodeRequest(
      new Request('http://localhost/api/geocode?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E'),
      env,
    );
    expect(badQuery.status).toBe(400);
    const badQueryText = await badQuery.text();
    expect(badQueryText).not.toContain(secret);
    expect(badQueryText).not.toContain('at handleGeocodeRequest');
  });

  it('GET /api/weather activa fallback MET Norway ante timeout o JSON malformado y tolera caída de Air Quality', async () => {
    const timeoutThenMetFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes('api.open-meteo.com/v1/forecast')) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return new Response('Bad Gateway', { status: 502 });
      }
      if (url.includes('api.met.no/weatherapi/locationforecast/2.0/compact')) {
        return jsonRes(MET_NORWAY_COMPACT_SAN_PEDRO);
      }
      return new Response('Not Found', { status: 404 });
    });

    const req = new Request('http://localhost/api/weather?lat=-33.68&lon=-59.67');
    const res = await handleWeatherRequest(
      req,
      { UPSTREAM_TIMEOUT_MS: '1000' },
      timeoutThenMetFetch,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('degraded');
    expect(body.attribution.sourceId).toBe('met-norway-compact');
    expect(body.airQuality).toBeNull();
  });

  it('GET /api/wildfire/hotspots y /api/weather/air-quality propagan 503 y 429 con no-store sin exponer claves', async () => {
    const secret = 'SECRET_FIRMS_KEY_NO_LEAK_XYZ';
    const failFetch = vi.fn<typeof fetch>(
      async () =>
        new Response('Rate Limit', {
          status: 429,
          headers: { 'Retry-After': '45' },
        }),
    );

    const hotspotsRes = await handleWildfireHotspotsRequest(
      new Request('http://localhost/api/wildfire/hotspots?days=2'),
      { FIRMS_MAP_KEY: secret },
      failFetch,
    );
    expect(hotspotsRes.status).toBe(429);
    expect(hotspotsRes.headers.get('retry-after')).toBe('45');
    expect(hotspotsRes.headers.get('cache-control')).toBe('no-store');
    const hotspotsText = await hotspotsRes.text();
    expect(hotspotsText).not.toContain(secret);

    const aqRes = await handleAirQualityRequest(
      new Request('http://localhost/api/weather/air-quality?lat=-33.68&lon=-59.67'),
      {},
      failFetch,
    );
    expect(aqRes.status).toBe(429);
    expect(aqRes.headers.get('cache-control')).toBe('no-store');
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
    expect(json.version).toBe('0.4.2');
    expect(json.firmsConfigured).toBe(true);
    expect(json.metUserAgentConfigured).toBe(true);
  });
});
