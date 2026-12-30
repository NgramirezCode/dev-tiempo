import { SAN_PEDRO_COORDS } from '@shared/constants/geography';
import { describeWmoCode } from '@shared/constants/wmo';
import {
  formatCalendarDateAr,
  formatDateTimeAr,
  formatTimeAr,
  formatUtcOffset,
  getTodayIsoDateAr,
  normalizeOpenMeteoLocalTimestamp,
  parseFirmsUtcTimestamp,
  shiftIsoDate,
} from '@shared/risk/datetime';
import {
  deduplicateHotspots,
  FirmsCsvParseError,
  hotspotsToGeoJson,
  MAX_FIRMS_CSV_BYTES,
  MAX_FIRMS_FIELD_LENGTH,
  MAX_FIRMS_ROWS,
  parseFirmsCsv,
} from '@shared/risk/firmsCsv';
import {
  bearingDegrees,
  bearingToCardinalEs,
  buildLocationCacheKey,
  haversineDistanceKm,
  isInsidePbaBbox,
  roundCoordsForCache,
  roundCoordsForMetNorway,
} from '@shared/risk/geo';
import {
  classifyAirQuality,
  computePercentile,
  lerpClamped,
  piecewiseLinearScore,
} from '@shared/risk/scoring';
import {
  celsiusToFahrenheit,
  fahrenheitToCelsius,
  formatDischargeM3s,
  formatDistanceKm,
  formatNumberEsAr,
  formatPm25,
  formatPrecipitationMm,
  formatSignedDeltaM,
  formatTemperature,
  formatWindDirectionCardinal,
  formatWindSpeed,
  kmhToMs,
  msToKmh,
} from '@shared/risk/units';
import {
  NASA_FIRMS_EMPTY_CSV,
  NASA_FIRMS_NOAA20_CSV,
  NASA_FIRMS_SNPP_CSV,
} from '../fixtures/mockPayloads';
import { describe, expect, it } from 'vitest';

describe('Utilidades de unidades, geografía, husos horarios y CSV NASA FIRMS', () => {
  it('convierte unidades de temperatura y viento con precisión', () => {
    expect(celsiusToFahrenheit(0)).toBe(32);
    expect(celsiusToFahrenheit(25)).toBe(77);
    expect(fahrenheitToCelsius(77)).toBeCloseTo(25, 5);

    expect(msToKmh(10)).toBeCloseTo(36, 5);
    expect(kmhToMs(36)).toBeCloseTo(10, 5);

    expect(formatTemperature(23.2, 'C', 1)).toBe('23,2 °C');
    expect(formatTemperature(null, 'C')).toBe('—');
    expect(formatWindSpeed(36, 'ms')).toBe('10,0 m/s');
    expect(formatWindSpeed(36, 'kmh')).toBe('36 km/h');
    expect(formatPrecipitationMm(6.6)).toBe('6,6 mm');
    expect(formatDischargeM3s(42363)).toBe('42.363 m³/s');
    expect(formatDistanceKm(4.32)).toBe('4,3 km');
    expect(formatDistanceKm(24.7)).toBe('25 km');
    expect(formatWindDirectionCardinal(45)).toBe('NE');
    expect(formatWindDirectionCardinal(null)).toBe('—');
  });

  it('calcula distancia Haversine San Pedro <-> Zárate (~75 km) y valida bbox PBA', () => {
    const dist = haversineDistanceKm(
      SAN_PEDRO_COORDS.latitude,
      SAN_PEDRO_COORDS.longitude,
      -34.0981,
      -59.0286,
    );
    expect(dist).toBeGreaterThan(73);
    expect(dist).toBeLessThan(77);

    const bearing = bearingDegrees(
      SAN_PEDRO_COORDS.latitude,
      SAN_PEDRO_COORDS.longitude,
      -34.0981,
      -59.0286,
    );
    expect(bearingToCardinalEs(bearing)).toBe('SE');

    // Coordenadas PBA vs fuera de PBA
    expect(isInsidePbaBbox(-33.6795, -59.6669)).toBe(true); // San Pedro
    expect(isInsidePbaBbox(-38.7183, -62.2663)).toBe(true); // Bahía Blanca
    expect(isInsidePbaBbox(-31.4201, -64.1888)).toBe(false); // Córdoba Capital
  });

  it('redondea coordenadas a 2 decimales para caché Open-Meteo y máx. 4 para MET Norway', () => {
    expect(roundCoordsForCache(-33.6795, -59.6669)).toEqual({
      latitude: -33.68,
      longitude: -59.67,
    });
    expect(roundCoordsForMetNorway(-33.6795432, -59.6669123, 4)).toEqual({
      latitude: -33.6795,
      longitude: -59.6669,
    });
    expect(roundCoordsForMetNorway(-33.6795432, -59.6669123, 8)).toEqual({
      latitude: -33.6795,
      longitude: -59.6669,
    });
  });

  it('convierte fechas UTC de FIRMS (incluyendo acq_time="45") a UTC-3 sin corrimiento erróneo', () => {
    const utcIso = parseFirmsUtcTimestamp('2026-12-29', '45');
    expect(utcIso).toBe('2026-12-29T00:45:00Z');
    // 00:45 UTC del 29/12 corresponde a 21:45 (UTC-3) del 28/12
    expect(formatDateTimeAr(utcIso)).toBe('28/12 21:45 (UTC-3)');

    // Fecha calendario pura sin desplazamiento hacia atrás
    expect(formatCalendarDateAr('2026-12-29', false)).toBe('29/12');
    expect(shiftIsoDate('2026-12-29', -365)).toBe('2025-12-29');
    expect(normalizeOpenMeteoLocalTimestamp('2026-12-29T09:00', -10800)).toBe(
      '2026-12-29T09:00:00-03:00',
    );
  });

  it('parsea CSV oficial de NASA FIRMS, deduplica SNPP + NOAA-20 y construye GeoJSON válido', () => {
    const snpp = parseFirmsCsv(NASA_FIRMS_SNPP_CSV);
    const noaa20 = parseFirmsCsv(NASA_FIRMS_NOAA20_CSV);

    expect(snpp).toHaveLength(3);
    expect(snpp.map((s) => s.confidence).sort()).toEqual(['high', 'low', 'nominal']);
    expect(snpp.find((s) => s.acqTime === '0045')?.satellite).toBe('SNPP');

    const merged = deduplicateHotspots([...snpp, ...noaa20]);
    expect(merged).toHaveLength(4); // 3 + 2 - 1 duplicado exacto

    const geojson = hotspotsToGeoJson(merged);
    expect(geojson.type).toBe('FeatureCollection');
    expect(geojson.features).toHaveLength(4);
    expect(geojson.features[0]?.geometry.type).toBe('Point');

    // CSV vacío (solo cabecera) devuelve [] sin lanzar error
    expect(parseFirmsCsv(NASA_FIRMS_EMPTY_CSV)).toEqual([]);
  });

  it('cubre casos borde de formateadores, scoring, percentiles, caché de coordenadas y CSV MODIS/malformados', () => {
    // Unidades nulas y variantes
    expect(formatNumberEsAr(null)).toBe('—');
    expect(formatTemperature(25, 'F', 1)).toBe('77,0 °F');
    expect(formatWindSpeed(null, 'kmh')).toBe('—');
    expect(formatPrecipitationMm(null)).toBe('—');
    expect(formatDischargeM3s(null)).toBe('—');
    expect(formatPm25(4.6)).toBe('4,6 μg/m³');
    expect(formatPm25(null)).toBe('—');
    expect(formatDistanceKm(null)).toBe('—');
    expect(formatWindDirectionCardinal(-45)).toBe('NO');
    expect(bearingToCardinalEs(null)).toBe('—');
    expect(buildLocationCacheKey(-33.6795, -59.6669)).toBe('-33.68,-59.67');

    // Datetime edge cases
    expect(formatDateTimeAr(null)).toBe('—');
    expect(formatDateTimeAr('not-a-date')).toBe('—');
    expect(formatTimeAr('2026-12-29T15:30:00Z')).toBe('12:30');
    expect(formatTimeAr(null)).toBe('—');
    expect(formatTimeAr('invalid')).toBe('—');
    expect(formatCalendarDateAr(null)).toBe('—');
    expect(formatCalendarDateAr('2026-12-29', true)).toContain('29/12');
    expect(getTodayIsoDateAr(new Date('2026-12-29T01:30:00Z'))).toBe('2026-12-28');
    expect(parseFirmsUtcTimestamp('bad-date', '1200')).toBeNull();
    expect(parseFirmsUtcTimestamp('2026-12-29', '2599')).toBeNull();
    expect(formatUtcOffset(7200)).toBe('+02:00');
    expect(normalizeOpenMeteoLocalTimestamp('2026-12-29T12:00:00Z', 0)).toBe(
      '2026-12-29T12:00:00Z',
    );

    // Scoring y percentiles edge cases
    expect(lerpClamped(5, 10, 10, 0, 100)).toBe(100);
    expect(piecewiseLinearScore(5, [])).toBe(0);
    expect(
      piecewiseLinearScore(-10, [
        { value: 0, score: 0 },
        { value: 10, score: 50 },
      ]),
    ).toBe(0);
    expect(
      piecewiseLinearScore(99, [
        { value: 0, score: 0 },
        { value: 10, score: 50 },
      ]),
    ).toBe(50);
    expect(computePercentile([], 50)).toBeNull();
    expect(computePercentile([42], 50)).toBe(42);
    expect(computePercentile([10, 20, 30, 40], 50)).toBe(25);
    expect(classifyAirQuality(null, null)).toEqual({
      score: null,
      category: 'low',
      categoryLabelEs: 'Sin dato',
    });

    // AUD-23: CSV sin cabecera obligatoria, mensaje de error FIRMS o HTML debe lanzar FirmsCsvParseError
    expect(() => parseFirmsCsv('foo,bar\n1,2')).toThrow(FirmsCsvParseError);
    expect(() => parseFirmsCsv('Invalid MAP_KEY.')).toThrow(FirmsCsvParseError);
    expect(() => parseFirmsCsv('<html><body>Maintenance</body></html>')).toThrow(
      FirmsCsvParseError,
    );
    expect(() => parseFirmsCsv('')).toThrow(FirmsCsvParseError);

    // AUD-23: truncado seguro de campos largos y límite de tamaño/filas
    const longFieldCsv = [
      'latitude,longitude,acq_date,acq_time,satellite,instrument,confidence',
      `-33.60,-59.60,2026-12-29,1200,${'S'.repeat(80)},${'I'.repeat(80)},h`,
    ].join('\n');
    const parsedLong = parseFirmsCsv(longFieldCsv);
    expect(parsedLong).toHaveLength(1);
    expect(parsedLong[0]!.satellite.length).toBeLessThanOrEqual(MAX_FIRMS_FIELD_LENGTH);
    expect(parsedLong[0]!.instrument.length).toBeLessThanOrEqual(MAX_FIRMS_FIELD_LENGTH);

    const oversizedCsv =
      'latitude,longitude,acq_date,acq_time\n' + '0'.repeat(MAX_FIRMS_CSV_BYTES + 16);
    expect(() => parseFirmsCsv(oversizedCsv)).toThrow(FirmsCsvParseError);
    expect(MAX_FIRMS_ROWS).toBe(15_000);

    // CSV con MODIS numérico, satélites N21/Terra/Aqua y filas inválidas
    const mixedCsv = [
      'latitude,longitude,brightness,acq_date,acq_time,satellite,instrument,confidence,frp,daynight',
      '-33.60,-59.60,330,2026-12-29,1200,N21,VIIRS,85,22.5,D',
      '-33.61,-59.61,325,2026-12-29,1205,T,MODIS,50,11.0,N',
      '-33.62,-59.62,315,2026-12-29,1210,A,MODIS,15,5.0,D',
      '999,-59.62,315,2026-12-29,1210,X,VIIRS,unknown,5.0,D', // lat inválida -> ignorada
      '-33.63,-59.63,315,bad-date,1210,N,VIIRS,h,5.0,D', // fecha inválida -> ignorada
    ].join('\n');
    const parsedMixed = parseFirmsCsv(mixedCsv);
    expect(parsedMixed).toHaveLength(3);
    expect(parsedMixed.map((h) => h.satellite).sort()).toEqual(['Aqua', 'NOAA-21', 'Terra']);
    expect(parsedMixed.map((h) => h.confidence).sort()).toEqual(['high', 'low', 'nominal']);

    // CSV mínimo con columnas faltantes opcionales y satélite personalizado
    const minimalCsv = [
      'latitude,longitude,acq_date,acq_time,satellite,confidence',
      '-33.65,-59.65,2026-12-29,930,CUSTOMSAT,invalid_conf',
      '-33.66,-59.66,2026-12-29,935,,high',
    ].join('\n');
    const parsedMinimal = parseFirmsCsv(minimalCsv);
    expect(parsedMinimal).toHaveLength(2);
    expect(parsedMinimal[0]?.satellite).toBe('VIIRS');
    expect(parsedMinimal[1]?.satellite).toBe('CUSTOMSAT');
    expect(parsedMinimal[1]?.confidence).toBe('low');

    // AUD-16 / AUD-30: normalización de -0, fechas calendario inexistentes (2026-02-30) y WMO sin jerga
    expect(formatNumberEsAr(-0.0001, 1)).toBe('0,0');
    expect(formatTemperature(-0.02, 'C', 1)).toBe('0,0 °C');
    expect(formatSignedDeltaM(-0.001)).toBe('0,00 m');
    expect(formatCalendarDateAr('2026-02-30')).toBe('—');
    expect(parseFirmsUtcTimestamp('2026-02-30', '1200')).toBeNull();
    expect(describeWmoCode(999).labelEs).not.toMatch(/WMO/i);
  });
});
