import { OFFICIAL_URLS } from '@shared/constants/sources';
import { generateEstimatedAlerts } from '@shared/risk/estimatedAlerts';
import { evaluateFloodRisk } from '@shared/risk/floodRisk';
import { RISK_LEVEL_ORDER } from '@shared/risk/scoring';
import { evaluateWildfireRisk } from '@shared/risk/wildfireRisk';
import { normalizeOpenMeteoAirQuality } from '../../api/_lib/adapters/openMeteoAirQuality';
import { normalizeOpenMeteoForecast } from '../../api/_lib/adapters/openMeteoForecast';
import { buildAirQualityFixture, buildOpenMeteoForecastFixture } from '../fixtures/mockPayloads';
import { describe, expect, it } from 'vitest';

describe('Generador determinístico de avisos estimados (shared/risk/estimatedAlerts)', () => {
  it('no emite avisos en condiciones tranquilas', () => {
    const rawForecast = buildOpenMeteoForecastFixture({
      tempC: 23,
      gustsKmh: 25,
      weatherCode: 1,
      rain24h: 0,
    });
    // Ajustar ráfagas del día siguiente para que no dispare aviso de viento
    rawForecast.daily.wind_gusts_10m_max = rawForecast.daily.wind_gusts_10m_max.map(() => 28);
    rawForecast.daily.weather_code = rawForecast.daily.weather_code.map(() => 1);

    const weather = normalizeOpenMeteoForecast(rawForecast, -33.68, -59.67);
    const aq = normalizeOpenMeteoAirQuality(
      buildAirQualityFixture({ pm25: 4.5, usAqi: 22 }),
      -33.68,
      -59.67,
    );

    const alerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      weather,
      airQuality: aq,
    });

    expect(alerts).toHaveLength(0);
  });

  it('genera avisos ordenados por severidad con etiqueta estimated_advisory y enlace oficial SMN', () => {
    const rawForecast = buildOpenMeteoForecastFixture({
      tempC: 37,
      gustsKmh: 84,
      weatherCode: 99,
      rain24h: 65,
    });
    const weather = normalizeOpenMeteoForecast(rawForecast, -33.68, -59.67);
    const aq = normalizeOpenMeteoAirQuality(
      buildAirQualityFixture({ pm25: 62, usAqi: 158 }),
      -33.68,
      -59.67,
    );
    const flood = evaluateFloodRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      precipitationSummary: weather.precipitationSummary,
      fluvialMetrics: null,
      attributions: [weather.attribution],
    });
    const wildfire = evaluateWildfireRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      weather: {
        temperatureC: 37,
        relativeHumidityPct: 22,
        windSpeedKmh: 38,
        dryDaysCount: 6,
        last7dMm: 2,
      },
      hotspots: [],
      firmsAvailable: true,
      smoke: { pm25: 62, pm10: 84, carbonMonoxide: 320, usAqi: 158 },
      attributions: [weather.attribution, aq.attribution],
    });

    const alerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      weather,
      airQuality: aq,
      flood,
      wildfire,
    });

    expect(alerts.length).toBeGreaterThanOrEqual(4);
    for (const alert of alerts) {
      expect(alert.kind).toBe('estimated_advisory');
      expect(alert.officialReference.organism).toBe('SMN');
      expect(alert.officialReference.url).toBe(OFFICIAL_URLS.smnAlerts);
      expect(alert.recommendations.length).toBeGreaterThan(0);
    }

    // Verificar orden descendente por severidad
    for (let i = 1; i < alerts.length; i += 1) {
      const prev = alerts[i - 1]!;
      const curr = alerts[i]!;
      expect(RISK_LEVEL_ORDER[prev.severity]).toBeGreaterThanOrEqual(
        RISK_LEVEL_ORDER[curr.severity],
      );
    }
  });

  it('dispara avisos de lluvia intensa (sin aviso de inundación), viento moderado, tormenta WMO 95, calor por sensación térmica y aire high', () => {
    const rawForecast = buildOpenMeteoForecastFixture({
      tempC: 34,
      gustsKmh: 65,
      weatherCode: 95,
      rain24h: 95,
    });
    rawForecast.current.apparent_temperature = 39.2;
    const weather = normalizeOpenMeteoForecast(rawForecast, -33.68, -59.67);
    const aq = normalizeOpenMeteoAirQuality(
      buildAirQualityFixture({ pm25: 40, usAqi: 115 }),
      -33.68,
      -59.67,
    );

    const alerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      weather,
      airQuality: aq,
    });

    const ids = alerts.map((a) => a.id);
    expect(ids).toContain('est-weather-storm-ar-san-pedro-pba');
    expect(ids).toContain('est-weather-wind-ar-san-pedro-pba');
    expect(ids).toContain('est-weather-heat-ar-san-pedro-pba');
    expect(ids).toContain('est-weather-rain-ar-san-pedro-pba');
    expect(ids).toContain('est-air-quality-ar-san-pedro-pba');

    const rainAlert = alerts.find((a) => a.id === 'est-weather-rain-ar-san-pedro-pba');
    expect(rainAlert?.severity).toBe('very_high');
  });

  it('cubre ramas alternativas de calor sin sensación térmica, lluvia high (55 mm) y humo vía wildfire sin airQuality', () => {
    const rawForecast = buildOpenMeteoForecastFixture({
      tempC: 41,
      gustsKmh: 25,
      weatherCode: 1,
      rain24h: 55,
    });
    rawForecast.current.apparent_temperature = null as unknown as number;
    rawForecast.daily.wind_gusts_10m_max = rawForecast.daily.wind_gusts_10m_max.map(() => 25);
    rawForecast.daily.weather_code = rawForecast.daily.weather_code.map(() => 1);

    const weather = normalizeOpenMeteoForecast(rawForecast, -33.68, -59.67);
    const floodHighEmptyFactors = {
      ...evaluateFloodRisk({
        location: { latitude: -33.68, longitude: -59.67, isInPba: true },
        precipitationSummary: weather.precipitationSummary,
        fluvialMetrics: null,
        attributions: [weather.attribution],
      }),
      factors: [],
    };
    const wildfireHighEmptyFactors = {
      ...evaluateWildfireRisk({
        location: { latitude: -33.68, longitude: -59.67, isInPba: true },
        weather: {
          temperatureC: 41,
          relativeHumidityPct: 20,
          windSpeedKmh: 35,
          dryDaysCount: 7,
          last7dMm: 0,
        },
        hotspots: [],
        firmsAvailable: true,
        smoke: { pm25: 38, pm10: 50, carbonMonoxide: 200, usAqi: null },
        attributions: [weather.attribution],
      }),
      factors: [],
    };

    const alerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      weather,
      flood: floodHighEmptyFactors,
      wildfire: wildfireHighEmptyFactors,
    });

    expect(alerts.find((a) => a.id === 'est-weather-heat-ar-san-pedro-pba')?.severity).toBe(
      'very_high',
    );
    expect(alerts.find((a) => a.id === 'est-flood-ar-san-pedro-pba')?.triggeredBy.length).toBe(1);
    expect(alerts.find((a) => a.id === 'est-wildfire-ar-san-pedro-pba')?.triggeredBy.length).toBe(
      1,
    );
    expect(alerts.find((a) => a.id === 'est-air-quality-ar-san-pedro-pba')?.severity).toBe('high');

    // Lluvia 55 mm sin flood high -> aviso weather-rain con severidad high
    const rainOnlyAlerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      weather,
    });
    expect(rainOnlyAlerts.find((a) => a.id === 'est-weather-rain-ar-san-pedro-pba')?.severity).toBe(
      'high',
    );
  });
});
