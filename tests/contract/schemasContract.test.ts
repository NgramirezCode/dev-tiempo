import {
  AirQualitySnapshotSchema,
  AlertItemSchema,
  FloodRiskSnapshotSchema,
  GeocodeResponseSchema,
  HydrologyCorridorFeedSchema,
  TypedApiErrorSchema,
  WeatherSnapshotSchema,
  WildfireSnapshotSchema,
} from '@shared/schemas';
import { generateEstimatedAlerts } from '@shared/risk/estimatedAlerts';
import { parseFirmsCsv } from '@shared/risk/firmsCsv';
import { evaluateFloodRisk } from '@shared/risk/floodRisk';
import { evaluateWildfireRisk } from '@shared/risk/wildfireRisk';
import {
  fetchInaHydrologyCorridor,
  resetInaHydrologyState,
} from '../../api/_lib/adapters/inaHydrology';
import { readServerEnv } from '../../api/_lib/env';
import { normalizeMetNorwayCompact } from '../../api/_lib/adapters/metNorway';
import { normalizeOpenMeteoAirQuality } from '../../api/_lib/adapters/openMeteoAirQuality';
import { normalizeOpenMeteoFlood } from '../../api/_lib/adapters/openMeteoFlood';
import { normalizeOpenMeteoForecast } from '../../api/_lib/adapters/openMeteoForecast';
import { normalizeOpenMeteoGeocode } from '../../api/_lib/adapters/openMeteoGeocode';
import {
  buildAirQualityFixture,
  buildFloodFixture,
  buildInaWfsCorridorFixture,
  buildOpenMeteoForecastFixture,
  MET_NORWAY_COMPACT_SAN_PEDRO,
  NASA_FIRMS_SNPP_CSV,
  OPEN_METEO_GEOCODE_SAN_PEDRO,
} from '../fixtures/mockPayloads';
import { describe, expect, it } from 'vitest';

describe('Pruebas de contrato Zod sobre todos los adaptadores y esquemas compartidos', () => {
  it('valida WeatherSnapshot (Open-Meteo y MET Norway fallback) contra WeatherSnapshotSchema', () => {
    const om = normalizeOpenMeteoForecast(buildOpenMeteoForecastFixture(), -33.68, -59.67);
    expect(WeatherSnapshotSchema.safeParse(om).success).toBe(true);

    const met = normalizeMetNorwayCompact(MET_NORWAY_COMPACT_SAN_PEDRO, -33.68, -59.67);
    expect(WeatherSnapshotSchema.safeParse(met).success).toBe(true);
  });

  it('valida AirQualitySnapshot contra AirQualitySnapshotSchema', () => {
    const aq = normalizeOpenMeteoAirQuality(buildAirQualityFixture(), -33.68, -59.67);
    expect(AirQualitySnapshotSchema.safeParse(aq).success).toBe(true);
  });

  it('valida FloodRiskSnapshot (crecida y celda sin río) contra FloodRiskSnapshotSchema', () => {
    const weather = normalizeOpenMeteoForecast(buildOpenMeteoForecastFixture(), -33.68, -59.67);
    const floodSurge = normalizeOpenMeteoFlood(
      buildFloodFixture('surge', '2026-12-29'),
      '2026-12-29',
    );
    const snapSurge = evaluateFloodRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      precipitationSummary: weather.precipitationSummary,
      fluvialMetrics: floodSurge.fluvialMetrics,
      dischargeSeries: floodSurge.dischargeSeries,
      attributions: [floodSurge.attribution, weather.attribution],
    });
    expect(FloodRiskSnapshotSchema.safeParse(snapSurge).success).toBe(true);

    const floodNoRiver = normalizeOpenMeteoFlood(
      buildFloodFixture('no_river', '2026-12-29'),
      '2026-12-29',
    );
    const snapNoRiver = evaluateFloodRisk({
      location: { latitude: -33.89, longitude: -60.57, isInPba: true },
      precipitationSummary: weather.precipitationSummary,
      fluvialMetrics: floodNoRiver.fluvialMetrics,
      dischargeSeries: floodNoRiver.dischargeSeries,
      attributions: [floodNoRiver.attribution],
    });
    expect(FloodRiskSnapshotSchema.safeParse(snapNoRiver).success).toBe(true);
    expect(snapNoRiver.fluvialApplicable).toBe(false);
  });

  it('valida WildfireSnapshot y AlertItem contra sus contratos Zod', () => {
    const weather = normalizeOpenMeteoForecast(
      buildOpenMeteoForecastFixture({ tempC: 36, gustsKmh: 72, weatherCode: 96 }),
      -33.68,
      -59.67,
    );
    const aq = normalizeOpenMeteoAirQuality(
      buildAirQualityFixture({ pm25: 48, usAqi: 132 }),
      -33.68,
      -59.67,
    );
    const hotspots = parseFirmsCsv(NASA_FIRMS_SNPP_CSV);
    const wildfire = evaluateWildfireRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      weather: {
        temperatureC: weather.current.temperatureC,
        relativeHumidityPct: weather.current.relativeHumidityPct,
        windSpeedKmh: weather.current.windSpeedKmh,
        windGustsKmh: weather.current.windGustsKmh,
        dryDaysCount: 5,
        last7dMm: 1.2,
      },
      hotspots,
      firmsAvailable: true,
      smoke: {
        pm25: aq.current.pm25,
        pm10: aq.current.pm10,
        carbonMonoxide: aq.current.carbonMonoxide,
        usAqi: aq.current.usAqi,
      },
      attributions: [weather.attribution, aq.attribution],
    });

    expect(WildfireSnapshotSchema.safeParse(wildfire).success).toBe(true);

    const floodHigh = evaluateFloodRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      precipitationSummary: {
        ...weather.precipitationSummary,
        next24hMm: 80,
      },
      fluvialMetrics: null,
      attributions: [weather.attribution],
    });

    const alerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      weather,
      airQuality: aq,
      flood: floodHigh,
      wildfire,
    });
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts.some((a) => a.domain === 'flood')).toBe(true);
    for (const alert of alerts) {
      expect(AlertItemSchema.safeParse(alert).success).toBe(true);
    }
  });

  it('valida GeocodeResponse y TypedApiError contra sus contratos Zod', () => {
    const geocode = normalizeOpenMeteoGeocode(OPEN_METEO_GEOCODE_SAN_PEDRO, 'San Pedro');
    expect(GeocodeResponseSchema.safeParse(geocode).success).toBe(true);

    const apiError = {
      error: {
        code: 'MISSING_CONFIG',
        message: 'FIRMS_MAP_KEY is not configured',
        userMessage: 'Falta configurar FIRMS_MAP_KEY.',
        retryable: false,
        httpStatus: 503,
        timestamp: '2026-12-29T15:00:00Z',
      },
    };
    expect(TypedApiErrorSchema.safeParse(apiError).success).toBe(true);
  });

  it('valida HydrologyCorridorFeed y FloodRiskSnapshot con escala real INA contra contratos Zod', async () => {
    resetInaHydrologyState();
    const env = readServerEnv({ HYDROLOGY_INA_ENABLED: 'true' });
    const nowIso = '2026-12-29T15:00:00Z';
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify(buildInaWfsCorridorFixture('2026-12-29T03:00:00Z')), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    const ina = await fetchInaHydrologyCorridor(-33.68, -59.67, env, {
      fetchImpl: mockFetch,
      nowMs: Date.parse(nowIso),
    });
    expect(HydrologyCorridorFeedSchema.safeParse(ina.feed).success).toBe(true);
    expect(ina.primaryStation?.name).toBe('San Pedro');

    const weather = normalizeOpenMeteoForecast(buildOpenMeteoForecastFixture(), -33.68, -59.67);
    const snap = evaluateFloodRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      precipitationSummary: weather.precipitationSummary,
      primaryStation: ina.primaryStation,
      corridorStations: ina.feed.stations,
      hourlyWeather: weather.hourly,
      currentWeather: weather.current,
      attributions: [ina.feed.attribution, weather.attribution],
    });
    expect(FloodRiskSnapshotSchema.safeParse(snap).success).toBe(true);
    expect(snap.hydrologySource).toBe('ina_real_gauge');
  });
});
