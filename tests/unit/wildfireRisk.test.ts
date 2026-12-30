import { SOURCE_CATALOG } from '@shared/constants/sources';
import {
  computeHotspotSubIndex,
  computeMeteorologicalSubIndex,
  computeSmokeSubIndex,
  evaluateWildfireRisk,
  selectWorstCooccurrentWildfireWeather,
} from '@shared/risk/wildfireRisk';
import { normalizeOpenMeteoForecast } from '../../api/_lib/adapters/openMeteoForecast';
import { buildOpenMeteoForecastFixture } from '../fixtures/mockPayloads';
import type { DataAttribution } from '@shared/schemas/common';
import type { FireHotspot } from '@shared/schemas/wildfire';
import { describe, expect, it } from 'vitest';

const SAMPLE_ATTR: DataAttribution = {
  sourceId: 'nasa-firms-viirs',
  sourceName: SOURCE_CATALOG['nasa-firms-viirs'].sourceName,
  license: SOURCE_CATALOG['nasa-firms-viirs'].license,
  licenseUrl: SOURCE_CATALOG['nasa-firms-viirs'].licenseUrl,
  sourceUrl: SOURCE_CATALOG['nasa-firms-viirs'].sourceUrl,
  fetchedAt: '2026-12-29T15:00:00Z',
  dataTimestamp: '2026-12-29T15:00:00Z',
  isFallback: false,
  isStale: false,
};

const SAN_PEDRO_LOC = { latitude: -33.68, longitude: -59.67, isInPba: true };

function makeHotspot(
  id: string,
  lat: number,
  lon: number,
  confidence: FireHotspot['confidence'],
  frpMw = 15,
): FireHotspot {
  return {
    id,
    latitude: lat,
    longitude: lon,
    acquiredAt: '2026-12-29T12:00:00Z',
    acqDate: '2026-12-29',
    acqTime: '1200',
    satellite: 'NOAA-20',
    instrument: 'VIIRS',
    confidence,
    frpMw,
    brightTi4K: 340,
    dayNight: 'D',
  };
}

describe('Motor determinístico de riesgo de incendios y humo (shared/risk/wildfireRisk)', () => {
  it('impone piso mínimo 75 (very_high) al cumplirse la regla 30-30-30 completa', () => {
    const meteo = computeMeteorologicalSubIndex({
      temperatureC: 33,
      relativeHumidityPct: 24,
      windSpeedKmh: 35,
      windGustsKmh: 45,
      dryDaysCount: 1,
      last7dMm: 10,
    });

    expect(meteo.rule303030.conditionsMet).toBe(3);
    expect(meteo.subIndex).toBeGreaterThanOrEqual(75);
  });

  it('pondera déficit hídrico de 7 días secos incluso con temperatura moderada', () => {
    const meteo = computeMeteorologicalSubIndex({
      temperatureC: 27,
      relativeHumidityPct: 45,
      windSpeedKmh: 20,
      dryDaysCount: 7,
      last7dMm: 1.5,
    });

    expect(meteo.subIndex).toBeGreaterThanOrEqual(45);
    expect(meteo.factors.some((f) => f.id === 'wildfire-dry-days')).toBe(true);
  });

  it('atenúa un foco low aislado a 8 km a nivel moderate (28), nunca high ni very_high', () => {
    // ~8 km al NE de San Pedro
    const spot = makeHotspot('low-1', -33.62, -59.62, 'low', 8);
    const res = computeHotspotSubIndex([spot], SAN_PEDRO_LOC, true);

    expect(res.nearbyCounts.within15kmTotal).toBe(1);
    expect(res.nearbyCounts.within15kmReliable).toBe(0);
    expect(res.subIndex).toBe(28);
  });

  it('clasifica como high (62) con 1 foco nominal/high a <= 15 km con FRP normal', () => {
    const spot = makeHotspot('nom-1', -33.61, -59.61, 'nominal', 18);
    const res = computeHotspotSubIndex([spot], SAN_PEDRO_LOC, true);

    expect(res.subIndex).toBe(62);
  });

  it('clasifica como very_high (>= 85) con 3 focos nominal/high a ~10 km en islas del Delta', () => {
    const spots = [
      makeHotspot('h1', -33.6, -59.6, 'high', 25),
      makeHotspot('h2', -33.61, -59.59, 'nominal', 22),
      makeHotspot('h3', -33.62, -59.58, 'high', 30),
    ];
    const res = computeHotspotSubIndex(spots, SAN_PEDRO_LOC, true);

    expect(res.nearbyCounts.within15kmReliable).toBe(3);
    expect(res.subIndex).toBeGreaterThanOrEqual(85);
  });

  it('clasifica como very_high con 1 foco high cercano de alta potencia radiativa (FRP >= 50 MW)', () => {
    const spot = makeHotspot('frp-1', -33.61, -59.61, 'high', 65);
    const res = computeHotspotSubIndex([spot], SAN_PEDRO_LOC, true);

    expect(res.subIndex).toBeGreaterThanOrEqual(85);
  });

  it('evalúa correctamente todos los tramos regionales entre 15 y 50 km', () => {
    // ~32 km al SE de San Pedro
    const light = computeHotspotSubIndex(
      [makeHotspot('r1', -33.92, -59.48, 'low')],
      SAN_PEDRO_LOC,
      true,
    );
    expect(light.subIndex).toBe(15);

    const mod = computeHotspotSubIndex(
      [makeHotspot('r2', -33.92, -59.48, 'high'), makeHotspot('r3', -33.93, -59.47, 'nominal')],
      SAN_PEDRO_LOC,
      true,
    );
    expect(mod.subIndex).toBe(32);

    const heavySpots = Array.from({ length: 4 }, (_, i) =>
      makeHotspot(`rh-${i}`, -33.92 - i * 0.01, -59.48, 'high'),
    );
    expect(computeHotspotSubIndex(heavySpots, SAN_PEDRO_LOC, true).subIndex).toBe(54);

    const veryHeavySpots = Array.from({ length: 11 }, (_, i) =>
      makeHotspot(`rvh-${i}`, -33.92 - i * 0.005, -59.48, 'high'),
    );
    expect(computeHotspotSubIndex(veryHeavySpots, SAN_PEDRO_LOC, true).subIndex).toBe(68);
  });

  it('dispara very_high ante humo intenso (PM2.5 = 60, US AQI = 155) incluso con 0 focos visibles', () => {
    const smoke = computeSmokeSubIndex({
      pm25: 60,
      pm10: 85,
      carbonMonoxide: 450,
      usAqi: 155,
    });
    expect(smoke.subIndex).toBeGreaterThanOrEqual(75);

    const snapshot = evaluateWildfireRisk({
      location: SAN_PEDRO_LOC,
      weather: {
        temperatureC: 22,
        relativeHumidityPct: 65,
        windSpeedKmh: 10,
        dryDaysCount: 0,
        last7dMm: 20,
      },
      hotspots: [],
      firmsAvailable: true,
      smoke: { pm25: 60, pm10: 85, carbonMonoxide: 450, usAqi: 155 },
      attributions: [SAMPLE_ATTR],
    });

    expect(snapshot.level).toBe('very_high');
  });

  it('degrada elegantemente cuando falta FIRMS_MAP_KEY (MISSING_CONFIG) manteniendo 30-30-30 + humo', () => {
    const snapshot = evaluateWildfireRisk({
      location: SAN_PEDRO_LOC,
      weather: {
        temperatureC: 31,
        relativeHumidityPct: 28,
        windSpeedKmh: 22,
        dryDaysCount: 5,
        last7dMm: 8,
      },
      hotspots: [],
      firmsAvailable: false,
      configStatus: 'MISSING_CONFIG',
      smoke: { pm25: 18, pm10: 25, carbonMonoxide: 180, usAqi: 65 },
      attributions: [SAMPLE_ATTR],
    });

    expect(snapshot.configStatus).toBe('MISSING_CONFIG');
    expect(snapshot.status).toBe('degraded');
    expect(snapshot.hotspotSubIndex).toBeNull();
    expect(snapshot.meteorologicalSubIndex).not.toBeNull();
    expect(snapshot.smokeSubIndex).not.toBeNull();
    expect(snapshot.score).toBeGreaterThanOrEqual(50);
  });

  it('omite el sub-índice de focos si la ubicación está fuera de PBA', () => {
    const res = computeHotspotSubIndex(
      [],
      { latitude: -31.42, longitude: -64.18, isInPba: false },
      true,
    );
    expect(res.subIndex).toBeNull();
    expect(res.factors.some((f) => f.id === 'hotspots-outside-pba')).toBe(true);
  });

  it('cubre entradas nulas, tramos intermedios 30-30-30 y degradación por fallo de FIRMS o falta total', () => {
    expect(computeMeteorologicalSubIndex(null).subIndex).toBeNull();
    expect(
      computeMeteorologicalSubIndex({
        temperatureC: null,
        relativeHumidityPct: null,
        windSpeedKmh: null,
        windGustsKmh: null,
      }).subIndex,
    ).toBeNull();

    // Tramo intermedio de 3–4 días secos y 5–6 días secos
    const dry3 = computeMeteorologicalSubIndex({
      temperatureC: 25,
      relativeHumidityPct: 50,
      windSpeedKmh: 15,
      dryDaysCount: 3,
      last7dMm: 8,
    });
    expect(dry3.subIndex).toBeGreaterThan(10);

    const dry5 = computeMeteorologicalSubIndex({
      temperatureC: 20,
      relativeHumidityPct: 70,
      windSpeedKmh: 10,
      dryDaysCount: 5,
      last7dMm: 8,
    });
    expect(dry5.subIndex).toBe(15);

    expect(computeSmokeSubIndex(null).subIndex).toBeNull();
    expect(
      computeSmokeSubIndex({ pm25: null, pm10: null, carbonMonoxide: null, usAqi: null }).subIndex,
    ).toBeNull();

    // Fallo transitorio de FIRMS (firmsAvailable: false, configStatus: OK) con 1 solo sub-índice
    const singleSub = evaluateWildfireRisk({
      location: SAN_PEDRO_LOC,
      weather: null,
      hotspots: [],
      firmsAvailable: false,
      configStatus: 'OK',
      smoke: { pm25: 15, pm10: 20, carbonMonoxide: 100, usAqi: 55 },
      attributions: [SAMPLE_ATTR],
    });
    expect(singleSub.status).toBe('degraded');
    expect(singleSub.factors.some((f) => f.id === 'firms-unavailable')).toBe(true);
    expect(singleSub.score).toBe(singleSub.smokeSubIndex);

    // Ningún sub-índice disponible
    const emptyEval = evaluateWildfireRisk({
      location: SAN_PEDRO_LOC,
      weather: null,
      hotspots: [],
      firmsAvailable: false,
      configStatus: 'OK',
      smoke: null,
      attributions: [SAMPLE_ATTR],
    });
    expect(emptyEval.status).toBe('degraded');
    expect(emptyEval.score).toBe(0);
  });

  it('evita falso positivo 30-30-30 desacoplado (caso real San Pedro 29/12/2026) y no suma bono de aire Buena (< 25)', () => {
    const raw = buildOpenMeteoForecastFixture({
      tempC: 30.6,
      humidityPct: 55,
      windKmh: 11.2,
      gustsKmh: 26.6,
      weatherCode: 0,
      rain24h: 0,
      pastDailyRain: [1.9, 21.4, 5.2, 11, 0, 0, 0],
    });
    // Inyectar frente de lluvia/tormenta + viento 31.5 km/h 20 h después con 19.5 °C y 79 % HR
    const h0 = raw.hourly.time.findIndex((t) => t.startsWith('2026-12-29T09'));
    raw.hourly.temperature_2m[h0 + 7] = 31.0;
    raw.hourly.relative_humidity_2m[h0 + 7] = 54;
    raw.hourly.wind_speed_10m[h0 + 7] = 9.4;
    raw.hourly.wind_gusts_10m[h0 + 7] = 24.8;
    raw.hourly.temperature_2m[h0 + 20] = 19.5;
    raw.hourly.relative_humidity_2m[h0 + 20] = 79;
    raw.hourly.wind_speed_10m[h0 + 20] = 31.5;
    raw.hourly.wind_gusts_10m[h0 + 20] = 64.4;
    raw.hourly.precipitation[h0 + 20] = 1.5;
    raw.hourly.weather_code[h0 + 20] = 95;

    const weather = normalizeOpenMeteoForecast(raw, -33.68, -59.67);
    const worst = selectWorstCooccurrentWildfireWeather(weather);
    const snapshot = evaluateWildfireRisk({
      location: SAN_PEDRO_LOC,
      weather: worst,
      hotspots: [],
      firmsAvailable: false,
      configStatus: 'MISSING_CONFIG',
      smoke: { pm25: 4.8, pm10: 5.6, carbonMonoxide: 92, usAqi: 29 },
      attributions: [SAMPLE_ATTR],
    });

    // Debe permanecer Moderado (< 50), nunca Alto, y sin bono del aire "Buena" (14 < 25)
    expect(snapshot.level).toBe('moderate');
    expect(snapshot.score).toBe(snapshot.meteorologicalSubIndex);
    expect(snapshot.score).toBeLessThan(50);
  });

  it('AUD-21: suprime currentCandidate húmedo, informa evaluatedAt, corrige dryDays=0 con poca lluvia 7 d y acota focos exclusivamente low <= 35', () => {
    const raw = buildOpenMeteoForecastFixture({
      tempC: 24,
      humidityPct: 60,
      windKmh: 12,
      gustsKmh: 18,
      weatherCode: 63,
      rain24h: 0,
    });
    // Hora actual con 33°C/24%/36km/h PERO lloviendo intensamente (4.2 mm) -> debe suprimirse
    raw.current.temperature_2m = 33;
    raw.current.relative_humidity_2m = 24;
    raw.current.wind_speed_10m = 36;
    raw.current.wind_gusts_10m = 50;
    raw.current.precipitation = 4.2;
    const h0 = raw.hourly.time.findIndex((t) => t.startsWith('2026-12-29T09'));
    raw.hourly.precipitation[h0] = 4.2;
    raw.hourly.temperature_2m[h0 + 6] = 31.2;
    raw.hourly.relative_humidity_2m[h0 + 6] = 42;
    raw.hourly.wind_speed_10m[h0 + 6] = 22;
    raw.hourly.precipitation[h0 + 6] = 0;

    const weather = normalizeOpenMeteoForecast(raw, -33.68, -59.67);
    // La lluvia observada de hoy corta daysWithoutSignificantRain a 0
    expect(weather.precipitationSummary.daysWithoutSignificantRain).toBe(0);

    const worst = selectWorstCooccurrentWildfireWeather(weather);
    expect(worst.evaluatedAt).toBe(weather.hourly[6]?.time);
    // Al estar lloviendo en current, elige el pico seco de las 15:00 (31,2 °C) y no el 33 °C húmedo
    expect(worst.temperatureC).toBe(31.2);

    // dryDays=0 con last7dMm < 5 recibe +8 pts con etiqueta coherente sin contradicción
    const dryFix = computeMeteorologicalSubIndex({
      temperatureC: 24,
      relativeHumidityPct: 50,
      windSpeedKmh: 12,
      dryDaysCount: 0,
      last7dMm: 4.5,
    });
    const dryFactor = dryFix.factors.find((f) => f.id === 'wildfire-dry-days');
    expect(dryFactor?.valueFormatted).toContain('0 días secos');
    expect(dryFactor?.valueFormatted).toContain('4,5 mm en 7 d');

    // 5 focos exclusivamente 'low' a <= 15 km quedan acotados a <= 35 (moderate), nunca high/very_high
    const fiveLowSpots = Array.from({ length: 5 }, (_, i) =>
      makeHotspot(`low-only-${i}`, -33.62 - i * 0.005, -59.62, 'low', 12),
    );
    const lowOnlyRes = computeHotspotSubIndex(fiveLowSpots, SAN_PEDRO_LOC, true);
    expect(lowOnlyRes.nearbyCounts.within15kmTotal).toBe(5);
    expect(lowOnlyRes.nearbyCounts.within15kmReliable).toBe(0);
    expect(lowOnlyRes.subIndex).toBeLessThanOrEqual(35);

    // MISSING_CONFIG sin jerga de variables de entorno en los factores visibles
    const missingEval = evaluateWildfireRisk({
      location: SAN_PEDRO_LOC,
      weather: worst,
      hotspots: [],
      firmsAvailable: false,
      configStatus: 'MISSING_CONFIG',
      smoke: null,
      attributions: [SAMPLE_ATTR],
    });
    expect(missingEval.rule303030.evaluatedAt).toBe(worst.evaluatedAt);
    expect(missingEval.factors.map((f) => `${f.label} ${f.valueFormatted}`).join(' ')).not.toMatch(
      /FIRMS_MAP_KEY|MISSING_CONFIG/,
    );
  });
});
