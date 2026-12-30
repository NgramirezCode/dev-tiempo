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

  it('genera avisos ordenados por severidad con etiqueta estimated_advisory y enlaces oficiales por dominio (INA/PNA en flood, SMN en weather)', () => {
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
      expect(alert.recommendations.length).toBeGreaterThan(0);
      if (alert.domain === 'flood') {
        expect(alert.officialReference.organism).toBe('PNA');
        expect(alert.officialReference.url).toBe(OFFICIAL_URLS.pnaAlturas);
        const urls = (alert.officialReferences ?? []).map((r) => r.url);
        expect(urls).toEqual([OFFICIAL_URLS.pnaAlturas, OFFICIAL_URLS.inaPortal]);
        expect((alert.officialReferences ?? []).map((r) => r.organism)).toEqual(['PNA', 'INA']);
      } else {
        expect(alert.officialReference.organism).toBe('SMN');
        expect(alert.officialReference.url).toBe(OFFICIAL_URLS.smnAlerts);
        expect((alert.officialReferences ?? []).map((r) => r.url)).toEqual([
          OFFICIAL_URLS.smnAlerts,
        ]);
      }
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

  it('fusiona ráfagas moderadas (60-79 km/h) en aviso de tormenta WMO 95, respeta ventana estricta 24 h y dispara calor/lluvia/aire', () => {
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
    // Ráfagas de 65 km/h durante tormenta WMO 95 se fusionan en la tormenta sin duplicar aviso
    expect(ids).not.toContain('est-weather-wind-ar-san-pedro-pba');
    const stormAlert = alerts.find((a) => a.id === 'est-weather-storm-ar-san-pedro-pba');
    expect(stormAlert?.summary).toContain('65 km/h');

    expect(ids).toContain('est-weather-heat-ar-san-pedro-pba');
    expect(ids).toContain('est-weather-rain-ar-san-pedro-pba');
    expect(ids).toContain('est-air-quality-ar-san-pedro-pba');

    const rainAlert = alerts.find((a) => a.id === 'est-weather-rain-ar-san-pedro-pba');
    expect(rainAlert?.severity).toBe('very_high');
  });

  it('emite viento independiente sin tormenta, ignora ráfagas fuera de 24 h (daily[1]) y deduplica wildfire solo-humo vs air_quality', () => {
    const rawWindOnly = buildOpenMeteoForecastFixture({
      tempC: 24,
      gustsKmh: 66,
      weatherCode: 2,
      rain24h: 0,
    });
    rawWindOnly.daily.weather_code = rawWindOnly.daily.weather_code.map(() => 2);
    const weatherWind = normalizeOpenMeteoForecast(rawWindOnly, -33.68, -59.67);
    const windAlerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      weather: weatherWind,
    });
    expect(windAlerts.map((a) => a.id)).toContain('est-weather-wind-ar-san-pedro-pba');

    // Ráfagas fuertes solo en daily[1] (fuera de las próximas 24 h) NO deben disparar aviso 24 h
    const rawFutureGust = buildOpenMeteoForecastFixture({
      tempC: 24,
      gustsKmh: 28,
      weatherCode: 1,
      rain24h: 0,
    });
    rawFutureGust.daily.weather_code = rawFutureGust.daily.weather_code.map(() => 1);
    rawFutureGust.daily.wind_gusts_10m_max[8] = 74;
    const weatherCalm24h = normalizeOpenMeteoForecast(rawFutureGust, -33.68, -59.67);
    expect(
      generateEstimatedAlerts({
        locationId: 'ar-san-pedro-pba',
        weather: weatherCalm24h,
      }),
    ).toHaveLength(0);

    // Humo puro (sin 30-30-30 ni focos altos) no debe duplicar est-wildfire junto con est-air-quality
    const aqHigh = normalizeOpenMeteoAirQuality(
      buildAirQualityFixture({ pm25: 46, usAqi: 128 }),
      -33.68,
      -59.67,
    );
    const wildfireSmokeOnly = evaluateWildfireRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      weather: {
        temperatureC: 22,
        relativeHumidityPct: 68,
        windSpeedKmh: 10,
        dryDaysCount: 0,
        last7dMm: 20,
      },
      hotspots: [],
      firmsAvailable: true,
      smoke: { pm25: 46, pm10: 62, carbonMonoxide: 280, usAqi: 128 },
      attributions: [aqHigh.attribution],
    });
    const smokeAlerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      airQuality: aqHigh,
      wildfire: wildfireSmokeOnly,
    });
    expect(smokeAlerts.map((a) => a.id)).toEqual(['est-air-quality-ar-san-pedro-pba']);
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

    // Lluvia 55 mm sin flood high -> aviso weather-rain con severidad high y enlace oficial SMN
    const rainOnlyAlerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      weather,
    });
    const rainAlert = rainOnlyAlerts.find((a) => a.id === 'est-weather-rain-ar-san-pedro-pba');
    expect(rainAlert?.severity).toBe('high');
    expect(rainAlert?.officialReference.url).toBe(OFFICIAL_URLS.smnAlerts);

    // Contrato explícito de enlaces en est-flood vs est-weather-*
    const floodAlert = alerts.find((a) => a.id === 'est-flood-ar-san-pedro-pba');
    expect(floodAlert?.officialReferences).toEqual([
      expect.objectContaining({ organism: 'PNA', url: OFFICIAL_URLS.pnaAlturas }),
      expect.objectContaining({ organism: 'INA', url: OFFICIAL_URLS.inaPortal }),
    ]);
    const heatAlert = alerts.find((a) => a.id === 'est-weather-heat-ar-san-pedro-pba');
    expect(heatAlert?.officialReferences).toEqual([
      expect.objectContaining({ organism: 'SMN', url: OFFICIAL_URLS.smnAlerts }),
    ]);
  });

  it('AUD-15/16/20: ignora daily[0] pasado si next24h está calmo, filtra factores impact=low, respeta °F/m/s y evita WMO crudo o focos > 50 km', () => {
    // 1) Tormenta/calor en daily[0] (ya ocurrida más temprano hoy), pero current y next24h calmos -> 0 avisos
    const rawCalmNext24 = buildOpenMeteoForecastFixture({
      tempC: 23,
      gustsKmh: 20,
      weatherCode: 1,
      rain24h: 0,
    });
    rawCalmNext24.daily.weather_code[7] = 95;
    rawCalmNext24.daily.temperature_2m_max[7] = 40;
    const weatherCalm = normalizeOpenMeteoForecast(rawCalmNext24, -33.68, -59.67);
    expect(
      generateEstimatedAlerts({
        locationId: 'ar-san-pedro-pba',
        weather: weatherCalm,
      }),
    ).toHaveLength(0);

    // 2) Tormenta + calor en unidades imperiales/SI (°F y m/s) sin código "WMO 95" crudo
    const rawStormHeat = buildOpenMeteoForecastFixture({
      tempC: 37,
      gustsKmh: 72,
      weatherCode: 95,
      rain24h: 5,
    });
    const weatherStormHeat = normalizeOpenMeteoForecast(rawStormHeat, -33.68, -59.67);
    const unitAlerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      weather: weatherStormHeat,
      tempUnit: 'F',
      windUnit: 'ms',
    });
    const storm = unitAlerts.find((a) => a.id === 'est-weather-storm-ar-san-pedro-pba');
    const heat = unitAlerts.find((a) => a.id === 'est-weather-heat-ar-san-pedro-pba');
    expect(storm?.summary).toContain('m/s');
    expect(storm?.summary).not.toContain('WMO 95');
    expect(storm?.triggeredBy.join(' ')).not.toContain('WMO 95');
    expect(heat?.summary).toContain('°F');

    // 3) Wildfire con 30-30-30 alto, aire bueno (smoke < 50) y foco más cercano a 120 km (> 50 km)
    const wildfireFarSpot = evaluateWildfireRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      weather: {
        temperatureC: 34,
        relativeHumidityPct: 24,
        windSpeedKmh: 36,
        dryDaysCount: 5,
        last7dMm: 1,
      },
      hotspots: [
        {
          id: 'far-1',
          latitude: -34.8,
          longitude: -59.67,
          acquiredAt: '2026-12-29T12:00:00Z',
          acqDate: '2026-12-29',
          acqTime: '1200',
          satellite: 'NOAA-20',
          instrument: 'VIIRS',
          confidence: 'high',
          frpMw: 30,
          brightTi4K: 340,
          dayNight: 'D',
        },
      ],
      firmsAvailable: true,
      smoke: { pm25: 5, pm10: 8, carbonMonoxide: 100, usAqi: 24 },
      attributions: [weatherStormHeat.attribution],
    });
    const wfAlerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      wildfire: wildfireFarSpot,
    });
    expect(wfAlerts).toHaveLength(1);
    expect(wfAlerts[0]?.title).not.toContain('y humo');
    expect(wfAlerts[0]?.summary).not.toContain('Foco más cercano');
    // Solo factores con impact !== 'low' en triggeredBy
    expect(wfAlerts[0]?.triggeredBy.join(' ')).not.toContain('Calidad del aire');
  });
});
