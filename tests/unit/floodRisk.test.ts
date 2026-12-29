import { SOURCE_CATALOG } from '@shared/constants/sources';
import {
  computeFluvialSubIndex,
  computePluvialSubIndex,
  evaluateFloodRisk,
} from '@shared/risk/floodRisk';
import type { DataAttribution } from '@shared/schemas/common';
import { describe, expect, it } from 'vitest';

const SAMPLE_ATTR: DataAttribution = {
  sourceId: 'open-meteo-flood',
  sourceName: SOURCE_CATALOG['open-meteo-flood'].sourceName,
  license: SOURCE_CATALOG['open-meteo-flood'].license,
  licenseUrl: SOURCE_CATALOG['open-meteo-flood'].licenseUrl,
  sourceUrl: SOURCE_CATALOG['open-meteo-flood'].sourceUrl,
  fetchedAt: '2026-12-29T15:00:00Z',
  dataTimestamp: '2026-12-29T00:00:00Z',
  isFallback: false,
  isStale: false,
};

const SAN_PEDRO_LOC = { latitude: -33.68, longitude: -59.67, isInPba: true };

describe('Motor determinístico de riesgo de inundación (shared/risk/floodRisk)', () => {
  it('clasifica como low con lluvia normal y caudal habitual', () => {
    const result = evaluateFloodRisk({
      location: SAN_PEDRO_LOC,
      precipitationSummary: {
        last24hMm: 2,
        last72hMm: 5,
        last7dMm: 12,
        next24hMm: 4,
        next72hMm: 10,
        daysWithoutSignificantRain: 2,
      },
      fluvialMetrics: {
        currentDischargeM3s: 13500,
        peakForecast7dM3s: 14200,
        peakForecastDate: '2026-12-30',
        baselineP50M3s: 14000,
        baselineP75M3s: 18600,
        baselineP90M3s: 29300,
        baselineMaxM3s: 42657,
        ratioToMedian: 1.01,
        trend3dPct: 2,
      },
      attributions: [SAMPLE_ATTR],
    });

    expect(result.level).toBe('low');
    expect(result.score).toBeLessThan(25);
    expect(result.fluvialApplicable).toBe(true);
    expect(result.status).toBe('ok');
  });

  it('clasifica como high con lluvia 24h = 65 mm en celda sin río aplicable (baselineP50 < 1)', () => {
    const result = evaluateFloodRisk({
      location: SAN_PEDRO_LOC,
      precipitationSummary: {
        last24hMm: 65,
        last72hMm: 70,
        last7dMm: 75,
        next24hMm: 10,
        next72hMm: 15,
        daysWithoutSignificantRain: 0,
      },
      fluvialMetrics: {
        currentDischargeM3s: 0.2,
        peakForecast7dM3s: 0.4,
        peakForecastDate: '2026-12-29',
        baselineP50M3s: 0.3,
        baselineP75M3s: 0.5,
        baselineP90M3s: 0.7,
        baselineMaxM3s: 0.9,
        ratioToMedian: 1.33,
        trend3dPct: 0,
      },
      attributions: [SAMPLE_ATTR],
    });

    expect(result.fluvialApplicable).toBe(false);
    expect(result.fluvialSubIndex).toBeNull();
    expect(result.level).toBe('high');
    expect(result.score).toBeGreaterThanOrEqual(50);
    expect(result.score).toBeLessThan(75);
  });

  it('clasifica como very_high con lluvia 72h = 160 mm y suelo saturado (7d = 155 mm)', () => {
    const pluvial = computePluvialSubIndex({
      last24hMm: 45,
      last72hMm: 160,
      last7dMm: 155,
      next24hMm: 20,
      next72hMm: 40,
      daysWithoutSignificantRain: 0,
    });

    expect(pluvial.subIndex).not.toBeNull();
    expect(pluvial.subIndex as number).toBeGreaterThanOrEqual(75);
    expect(pluvial.factors.some((f) => f.id === 'pluvial-saturation-7d')).toBe(true);
  });

  it('aplica tope de 35 puntos por suelo saturado si no llueve en 24h/72h (regla de guarda)', () => {
    const pluvial = computePluvialSubIndex({
      last24hMm: 1,
      last72hMm: 4,
      last7dMm: 165,
      next24hMm: 0,
      next72hMm: 2,
      daysWithoutSignificantRain: 2,
    });

    expect(pluvial.subIndex).not.toBeNull();
    expect(pluvial.subIndex as number).toBeLessThanOrEqual(35);
  });

  it('topea en high (74) el caudal GloFAS alto en descenso sin escala real, y clasifica very_high si persiste en ascenso/meseta', () => {
    const receding = evaluateFloodRisk({
      location: SAN_PEDRO_LOC,
      precipitationSummary: {
        last24hMm: 0,
        last72hMm: 0,
        last7dMm: 5,
        next24hMm: 9.4, // pluvial low (< 25) -> no debe sumar bono compuesto
        next72hMm: 9.4,
        daysWithoutSignificantRain: 3,
      },
      fluvialMetrics: {
        currentDischargeM3s: 42363.28,
        peakForecast7dM3s: 42363.28,
        peakForecastDate: '2026-12-29',
        baselineP50M3s: 14500,
        baselineP75M3s: 19500,
        baselineP90M3s: 28000,
        baselineP97M3s: 37500,
        baselineMaxM3s: 42657,
        ratioToMedian: 2.92,
        trend3dPct: -1.8,
      },
      attributions: [SAMPLE_ATTR],
    });

    expect(receding.fluvialSubIndex).toBe(74);
    expect(receding.level).toBe('high');
    // pluvial < 25 no suma bono compuesto
    expect(receding.score).toBe(74);
    expect(receding.factors.some((f) => f.id === 'fluvial-receding-model-cap')).toBe(true);

    const rising = evaluateFloodRisk({
      location: SAN_PEDRO_LOC,
      precipitationSummary: {
        last24hMm: 0,
        last72hMm: 0,
        last7dMm: 5,
        next24hMm: 2,
        next72hMm: 6,
        daysWithoutSignificantRain: 5,
      },
      fluvialMetrics: {
        currentDischargeM3s: 42363.28,
        peakForecast7dM3s: 44500,
        peakForecastDate: '2027-01-01',
        baselineP50M3s: 14500,
        baselineP75M3s: 19500,
        baselineP90M3s: 28000,
        baselineP97M3s: 37500,
        baselineMaxM3s: 42657,
        ratioToMedian: 3.07,
        trend3dPct: 4.5,
      },
      attributions: [SAMPLE_ATTR],
    });

    expect(rising.fluvialSubIndex).toBeGreaterThanOrEqual(75);
    expect(rising.level).toBe('very_high');
  });

  it('aplica bono compuesto +0.15*min cuando coinciden sub-índices pluvial moderado y fluvial alto', () => {
    const result = evaluateFloodRisk({
      location: SAN_PEDRO_LOC,
      precipitationSummary: {
        last24hMm: 35, // moderate (~38)
        last72hMm: 50,
        last7dMm: 50,
        next24hMm: 10,
        next72hMm: 20,
        daysWithoutSignificantRain: 0,
      },
      fluvialMetrics: {
        currentDischargeM3s: 26000,
        peakForecast7dM3s: 31000, // high (> p90, ratio ~2.21)
        peakForecastDate: '2026-12-31',
        baselineP50M3s: 14000,
        baselineP75M3s: 18600,
        baselineP90M3s: 29000,
        baselineMaxM3s: 42000,
        ratioToMedian: 2.21,
        trend3dPct: 19, // +5 bonus ascenso
      },
      attributions: [SAMPLE_ATTR],
    });

    expect(result.pluvialSubIndex).toBeGreaterThanOrEqual(25);
    expect(result.fluvialSubIndex).toBeGreaterThanOrEqual(50);
    const expected = Math.min(
      100,
      Math.round(
        Math.max(result.pluvialSubIndex!, result.fluvialSubIndex!) +
          0.15 * Math.min(result.pluvialSubIndex!, result.fluvialSubIndex!),
      ),
    );
    expect(result.score).toBe(expected);
  });

  it('aplica bono de dispersión alcista cuando el ensamble p75 supera p90 histórico', () => {
    const fluvial = computeFluvialSubIndex({
      currentDischargeM3s: 20000,
      peakForecast7dM3s: 22000, // moderate (p75 < 22000 <= p90)
      peakForecastDate: '2027-01-01',
      baselineP50M3s: 14000,
      baselineP75M3s: 18600,
      baselineP90M3s: 29000,
      baselineMaxM3s: 42000,
      ratioToMedian: 1.57,
      trend3dPct: 16,
      ensemblePeakP75M3s: 31500,
    });

    expect(fluvial.applicable).toBe(true);
    expect(fluvial.factors.some((f) => f.id === 'fluvial-trend-3d')).toBe(true);
    expect(fluvial.factors.some((f) => f.id === 'fluvial-ensemble-p75')).toBe(true);
  });

  it('degrada explícitamente cuando falta GloFAS (fluvialSubIndex null)', () => {
    const result = evaluateFloodRisk({
      location: SAN_PEDRO_LOC,
      precipitationSummary: {
        last24hMm: 28,
        last72hMm: 35,
        last7dMm: 40,
        next24hMm: 10,
        next72hMm: 15,
        daysWithoutSignificantRain: 0,
      },
      fluvialMetrics: null,
      fluvialUnavailableReason: 'GloFAS temporalmente caído',
      attributions: [SAMPLE_ATTR],
    });

    expect(result.status).toBe('degraded');
    expect(result.fluvialSubIndex).toBeNull();
    expect(result.level).toBe('moderate');
    expect(result.factors.some((f) => f.id === 'fluvial-unavailable')).toBe(true);
  });

  it('maneja falta total de sub-índices con puntaje 0 y estado degraded', () => {
    const result = evaluateFloodRisk({
      location: SAN_PEDRO_LOC,
      precipitationSummary: null,
      fluvialMetrics: null,
      attributions: [SAMPLE_ATTR],
    });

    expect(result.status).toBe('degraded');
    expect(result.score).toBe(0);
    expect(result.level).toBe('low');
  });

  it('cubre todos los tramos de saturación 7d (+5/+10/+15), campos nulos y todos los tramos de percentiles fluviales', () => {
    expect(
      computePluvialSubIndex({
        last24hMm: null,
        last72hMm: null,
        last7dMm: null,
        next24hMm: null,
        next72hMm: null,
        daysWithoutSignificantRain: null,
      }).subIndex,
    ).toBeNull();

    // Tramo +5 (70..99 mm) y +10 (100..149 mm)
    const sat5 = computePluvialSubIndex({
      last24hMm: 25,
      last72hMm: 30,
      last7dMm: 80,
      next24hMm: 0,
      next72hMm: 0,
      daysWithoutSignificantRain: 0,
    });
    expect(sat5.factors.some((f) => f.valueFormatted.includes('+5'))).toBe(true);

    const sat10 = computePluvialSubIndex({
      last24hMm: 25,
      last72hMm: 30,
      last7dMm: 120,
      next24hMm: 0,
      next72hMm: 0,
      daysWithoutSignificantRain: 0,
    });
    expect(sat10.factors.some((f) => f.valueFormatted.includes('+10'))).toBe(true);

    // Fluvial <= p50 (bajo)
    const fluLow = computeFluvialSubIndex({
      currentDischargeM3s: 10000,
      peakForecast7dM3s: 11000,
      peakForecastDate: '2026-12-30',
      baselineP50M3s: 14000,
      baselineP75M3s: 18600,
      baselineP90M3s: 29000,
      baselineMaxM3s: 42000,
      ratioToMedian: 0.78,
      trend3dPct: 0,
    });
    expect(fluLow.subIndex).toBeLessThan(15);

    // Fluvial p50..p75 (bajo-medio)
    const fluMidLow = computeFluvialSubIndex({
      currentDischargeM3s: 15000,
      peakForecast7dM3s: 16500,
      peakForecastDate: '2026-12-30',
      baselineP50M3s: 14000,
      baselineP75M3s: 18600,
      baselineP90M3s: 29000,
      baselineMaxM3s: 42000,
      ratioToMedian: 1.18,
      trend3dPct: null,
    });
    expect(fluMidLow.subIndex).toBeGreaterThanOrEqual(12);
    expect(fluMidLow.subIndex).toBeLessThan(25);

    // Solo fluvial disponible (pluvial null)
    const fluvialOnly = evaluateFloodRisk({
      location: SAN_PEDRO_LOC,
      precipitationSummary: null,
      fluvialMetrics: {
        currentDischargeM3s: 32000,
        peakForecast7dM3s: 34000,
        peakForecastDate: '2026-12-30',
        baselineP50M3s: 14000,
        baselineP75M3s: 18600,
        baselineP90M3s: 29000,
        baselineMaxM3s: 42000,
        ratioToMedian: 2.43,
        trend3dPct: 5,
      },
      attributions: [SAMPLE_ATTR],
    });
    expect(fluvialOnly.pluvialSubIndex).toBeNull();
    expect(fluvialOnly.fluvialSubIndex).toBeGreaterThanOrEqual(50);
    expect(fluvialOnly.score).toBe(fluvialOnly.fluvialSubIndex);
  });
});
