import { PARANA_CORRIDOR_STATIONS } from '@shared/constants/hydrology';
import { SOURCE_CATALOG } from '@shared/constants/sources';
import { generateEstimatedAlerts } from '@shared/risk/estimatedAlerts';
import {
  computeGaugeSubIndex,
  evaluateFloodRisk,
  evaluateSudestadaRisk,
  isLocationNearParanaCorridor,
} from '@shared/risk/floodRisk';
import { formatHeightM, formatSignedDeltaM } from '@shared/risk/units';
import type { DataAttribution } from '@shared/schemas/common';
import type { HydrologyStationSnapshot } from '@shared/schemas/hydrology';
import type { HourlyWeatherPoint } from '@shared/schemas/weather';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchInaHydrologyCorridor,
  getInaWfsCircuitState,
  normalizeInaA5SeriesObservations,
  normalizeInaWfsCorridor,
  resetInaHydrologyState,
} from '../../api/_lib/adapters/inaHydrology';
import { CircuitBreaker } from '../../api/_lib/circuitBreaker';
import { readServerEnv } from '../../api/_lib/env';
import {
  buildInaWfsCorridorFixture,
  INA_A5_SAN_PEDRO_SERIES_FIXTURE,
} from '../fixtures/mockPayloads';

const INA_ATTR: DataAttribution = {
  sourceId: 'ina-siyah',
  sourceName: SOURCE_CATALOG['ina-siyah'].sourceName,
  license: SOURCE_CATALOG['ina-siyah'].license,
  licenseUrl: SOURCE_CATALOG['ina-siyah'].licenseUrl,
  sourceUrl: SOURCE_CATALOG['ina-siyah'].sourceUrl,
  fetchedAt: '2026-12-29T15:00:00Z',
  dataTimestamp: '2026-12-29T03:00:00Z',
  isFallback: false,
  isStale: false,
};

function makeStation(overrides: Partial<HydrologyStationSnapshot>): HydrologyStationSnapshot {
  const heightM = overrides.heightM ?? 3.17;
  const alertLevelM = overrides.alertLevelM !== undefined ? overrides.alertLevelM : 3.4;
  const evacuationLevelM =
    overrides.evacuationLevelM !== undefined ? overrides.evacuationLevelM : 3.6;
  return {
    stationId: 'ina-38',
    externalPortId: '320',
    seriesId: 38,
    name: 'San Pedro',
    river: 'Riacho San Pedro / Paraná',
    latitude: -33.6745,
    longitude: -59.6497,
    distanceKm: 1.9,
    role: 'primary',
    corridorOrder: 7,
    heightM,
    previousHeightM: 3.12,
    delta24hM: 0.05,
    trend: 'rising',
    officialStatus: 'normal',
    alertLevelM,
    evacuationLevelM,
    lowWaterLevelM: 0.84,
    zeroIgnM: 0.714,
    marginToAlertM: alertLevelM !== null ? Number((alertLevelM - heightM).toFixed(2)) : null,
    marginToEvacuationM:
      evacuationLevelM !== null ? Number((evacuationLevelM - heightM).toFixed(2)) : null,
    observedAt: '2026-12-29T03:00:00Z',
    isStale: false,
    telemetryKind: 'pna_scale',
    source: INA_ATTR,
    ...overrides,
  };
}

function makeHourlyWind(
  hours: number,
  windSpeedKmh: number,
  windGustsKmh: number,
  windDirectionDeg: number,
): HourlyWeatherPoint[] {
  return Array.from({ length: hours }, (_, i) => ({
    time: `2026-12-30T${String(10 + i).padStart(2, '0')}:00:00-03:00`,
    temperatureC: 21,
    relativeHumidityPct: 68,
    precipitationProbabilityPct: 10,
    precipitationMm: 0,
    windSpeedKmh,
    windGustsKmh,
    windDirectionDeg,
    weatherCode: 2,
  }));
}

describe('CircuitBreaker SRE (api/_lib/circuitBreaker.ts)', () => {
  it('abre tras 3 fallos consecutivos, bloquea durante cooldown y recupera tras sonda half_open exitosa', () => {
    const cb = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 60_000 });
    const t0 = 1_000_000;

    expect(cb.getState(t0)).toBe('closed');
    expect(cb.canRequest(t0)).toBe(true);
    cb.recordFailure(t0);
    cb.recordFailure(t0 + 100);
    expect(cb.getState(t0 + 100)).toBe('closed');

    cb.recordFailure(t0 + 200);
    expect(cb.getState(t0 + 200)).toBe('open');
    expect(cb.canRequest(t0 + 30_000)).toBe(false);

    // Al vencer el cooldown pasa a half_open y permite solo 1 sonda
    expect(cb.getState(t0 + 60_300)).toBe('half_open');
    expect(cb.canRequest(t0 + 60_300)).toBe(true);
    expect(cb.canRequest(t0 + 60_301)).toBe(false);

    // Si la sonda falla -> reabre otro cooldown completo
    cb.recordFailure(t0 + 60_400);
    expect(cb.getState(t0 + 60_500)).toBe('open');

    // Al volver a vencer el cooldown, éxito cierra el circuito
    expect(cb.canRequest(t0 + 125_000)).toBe(true);
    cb.recordSuccess();
    expect(cb.getState(t0 + 125_001)).toBe('closed');
  });
});

describe('Adaptador INA SIyAH (api/_lib/adapters/inaHydrology.ts)', () => {
  beforeEach(() => {
    resetInaHydrologyState();
  });

  it('normaliza WFS GeoJSON redondeando cotas float32 y priorizando telemetría sat2 más fresca', () => {
    const fixture = buildInaWfsCorridorFixture('2026-12-29T03:00:00Z');
    const cores = normalizeInaWfsCorridor(fixture, '2026-12-29T15:00:00Z');

    const sp = cores.find((c) => c.catalog.unid === 38);
    expect(sp).toBeDefined();
    expect(sp?.heightM).toBe(3.17);
    expect(sp?.delta24hM).toBe(0.05);
    expect(sp?.alertLevelM).toBe(3.4);
    expect(sp?.evacuationLevelM).toBe(3.6);
    expect(sp?.telemetryKind).toBe('pna_scale');

    const rosario = cores.find((c) => c.catalog.unid === 34);
    expect(rosario?.telemetryKind).toBe('sat2_hourly');
    expect(rosario?.heightM).toBe(5.03);

    // Verificación puntual Victoria (v0.4.1): usa sat2 horario 29438 (5,41 m) y cota oficial PNA 4,90 m -> Evacuación
    const victoria = cores.find((c) => c.catalog.unid === 32);
    expect(victoria).toBeDefined();
    expect(victoria?.telemetryKind).toBe('sat2_hourly');
    expect(victoria?.seriesId).toBe(29438);
    expect(victoria?.heightM).toBe(5.41);
    expect(victoria?.alertLevelM).toBe(4.6);
    expect(victoria?.evacuationLevelM).toBe(4.9);
    expect(victoria?.officialStatus).toBe('evacuation');
  });

  it('normaliza respaldo puntual /a5/obs/puntual/series/{id}/observaciones para San Pedro', () => {
    const spCatalog = PARANA_CORRIDOR_STATIONS.find((s) => s.unid === 38)!;
    const core = normalizeInaA5SeriesObservations(
      INA_A5_SAN_PEDRO_SERIES_FIXTURE,
      spCatalog,
      '2026-12-29T15:00:00Z',
    );
    expect(core).not.toBeNull();
    expect(core?.heightM).toBe(3.17);
    expect(core?.delta24hM).toBe(0.05);
    expect(core?.trend).toBe('rising');
  });

  it('respeta feature flag HYDROLOGY_INA_ENABLED=false sin hacer peticiones de red', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const env = readServerEnv({ HYDROLOGY_INA_ENABLED: 'false' });
    const res = await fetchInaHydrologyCorridor(-33.68, -59.67, env, { fetchImpl: fetchMock });

    expect(res.feed.enabled).toBe(false);
    expect(res.feed.stations).toHaveLength(0);
    expect(res.primaryStation).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('abre el circuit breaker tras 3 fallos consecutivos de INA y evita llamadas repetidas', async () => {
    const env = readServerEnv({ HYDROLOGY_INA_ENABLED: 'true', INA_TIMEOUT_MS: '1000' });
    const failFetch = vi.fn<typeof fetch>(async () => new Response('Down', { status: 503 }));
    const now = Date.parse('2026-12-29T15:00:00Z');

    for (let i = 0; i < 3; i += 1) {
      const r = await fetchInaHydrologyCorridor(-33.68, -59.67, env, {
        fetchImpl: failFetch,
        nowMs: now + i * 1000,
      });
      expect(r.feed.stations).toHaveLength(0);
    }

    const callsBeforeOpen = failFetch.mock.calls.length;
    const fourth = await fetchInaHydrologyCorridor(-33.68, -59.67, env, {
      fetchImpl: failFetch,
      nowMs: now + 10_000,
    });
    expect(fourth.feed.circuitOpen).toBe(true);
    expect(failFetch.mock.calls.length).toBe(callsBeforeOpen);
  });

  it('AUD-07: trata cadenas vacías y espacios en campos numéricos INA como null (nunca como 0 m ni falsa Evacuación)', () => {
    const rawWithEmptyStrings = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            unid: 38,
            series_id: 38,
            nombre: 'San Pedro',
            valor: '2.00',
            valor_precedente: '   ',
            fecha: '2026-12-30T12:00:00Z',
            tendencia: 'estacionario',
            estado: 'normal',
            nivel_de_alerta: '',
            nivel_de_evacuacion: '   ',
            nivel_de_aguas_bajas: '',
            cero_ign: '',
          },
        },
        {
          type: 'Feature',
          properties: {
            unid: 39,
            series_id: 39,
            nombre: 'Baradero',
            valor: '',
            fecha: '2026-12-30T12:00:00Z',
          },
        },
      ],
    };

    const cores = normalizeInaWfsCorridor(rawWithEmptyStrings, '2026-12-30T15:00:00Z');
    // Baradero con valor "" se descarta en vez de convertirse en 0 m
    expect(cores.find((c) => c.catalog.unid === 39)).toBeUndefined();

    // San Pedro con nivel_de_alerta="" y nivel_de_evacuacion="   " cae al catálogo (3,40 / 3,60 m), nunca a 0 -> Normal
    const sp = cores.find((c) => c.catalog.unid === 38);
    expect(sp).toBeDefined();
    expect(sp?.heightM).toBe(2.0);
    expect(sp?.previousHeightM).toBeNull();
    expect(sp?.alertLevelM).toBe(3.4);
    expect(sp?.evacuationLevelM).toBe(3.6);
    expect(sp?.officialStatus).toBe('normal');

    // /a5 también descarta observaciones con valor vacío
    const spCatalog = PARANA_CORRIDOR_STATIONS.find((s) => s.unid === 38)!;
    const a5Core = normalizeInaA5SeriesObservations(
      [
        { series_id: 38, timestart: '2026-12-29T12:00:00Z', valor: '' },
        { series_id: 38, timestart: '2026-12-30T12:00:00Z', valor: '2.15' },
      ],
      spCatalog,
    );
    expect(a5Core?.heightM).toBe(2.15);
    expect(a5Core?.previousHeightM).toBeNull();
  });

  it('AUD-27: ante fallo WFS en Rosario/Zárate usa respaldo /a5 de esa estación y no resetea el circuit breaker WFS', async () => {
    const env = readServerEnv({ HYDROLOGY_INA_ENABLED: 'true', INA_TIMEOUT_MS: '1000' });
    let wfsCalls = 0;
    const a5SeriesCalled: string[] = [];

    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/geoserver/ows')) {
        wfsCalls += 1;
        return new Response('WFS Down', { status: 503 });
      }
      if (url.includes('/a5/obs/puntual/series/')) {
        a5SeriesCalled.push(url);
        return new Response(
          JSON.stringify([
            { timestart: '2026-12-29T12:00:00Z', valor: 4.1 },
            { timestart: '2026-12-30T12:00:00Z', valor: 4.25 },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    const now = Date.parse('2026-12-30T15:00:00Z');
    // Rosario está a ~0 km de estación unid 34 (series_id 34) y lejos de San Pedro (unid 38)
    for (let i = 0; i < 3; i += 1) {
      const res = await fetchInaHydrologyCorridor(-32.95, -60.63, env, {
        fetchImpl: mockFetch,
        nowMs: now + i * 1000,
      });
      expect(res.feed.status).toBe('degraded');
      expect(res.primaryStation?.name).toBe('Rosario');
      expect(res.primaryStation?.heightM).toBe(4.25);
    }

    // Todos los llamados /a5 apuntaron a serie 34 (Rosario), no a 38 (San Pedro)
    expect(a5SeriesCalled.length).toBe(3);
    expect(a5SeriesCalled.every((u) => u.includes('/series/34/observaciones'))).toBe(true);

    // El breaker WFS debe estar OPEN tras 3 fallos WFS (el éxito de /a5 NO lo reseteó)
    expect(getInaWfsCircuitState(now + 5000)).toBe('open');
    const wfsCallsAfterOpen = wfsCalls;

    const fourth = await fetchInaHydrologyCorridor(-32.95, -60.63, env, {
      fetchImpl: mockFetch,
      nowMs: now + 6000,
    });
    expect(wfsCalls).toBe(wfsCallsAfterOpen); // No volvió a golpear WFS
    expect(fourth.primaryStation?.name).toBe('Rosario');
    expect(fourth.feed.circuitOpen).toBe(true);
  });
});

describe('Modelo Hidrológico v2: Sudestada, Escala Real INA/PNA y Topología (ADR-007)', () => {
  it('detecta sudestada fuerte (viento S/SSE 150°-174° por 4 h con ráfagas > 60 km/h) en San Pedro y la ignora en interior', () => {
    const spLoc = { latitude: -33.68, longitude: -59.67 };
    const spStation = makeStation({ heightM: 3.17, alertLevelM: 3.4, evacuationLevelM: 3.6 });
    const seWind = makeHourlyWind(5, 31.5, 64.4, 164);

    const strongHighStage = evaluateSudestadaRisk(spLoc, seWind, null, spStation);
    expect(strongHighStage.active).toBe(true);
    expect(strongHighStage.severity).toBe('strong');
    expect(strongHighStage.bonusPoints).toBe(15);

    // Con río bajo (margen > 0,80 m al alerta), el bono se atenúa
    const lowStageStation = makeStation({ heightM: 1.8, alertLevelM: 3.4, evacuationLevelM: 3.6 });
    const strongLowStage = evaluateSudestadaRisk(spLoc, seWind, null, lowStageStation);
    expect(strongLowStage.bonusPoints).toBe(8);

    // Viento del Norte (350°) NO es sudestada
    const northWind = makeHourlyWind(6, 36, 65, 350);
    expect(evaluateSudestadaRisk(spLoc, northWind, null, spStation).active).toBe(false);

    // Ciudad del interior bonaerense (Pergamino) NO tiene exposición directa a sudestada del Paraná
    const pergamino = { latitude: -33.89, longitude: -60.57 };
    expect(evaluateSudestadaRisk(pergamino, seWind, null, null).active).toBe(false);
  });

  it('evalúa el caso real San Pedro 29/12/2026: 3,17 m sin sudestada = Moderado; con sudestada 30/12 = Alto en Costanera/Islas y Bajo en Barranca', () => {
    const spStation = makeStation({ heightM: 3.17, delta24hM: 0.05, officialStatus: 'normal' });
    const upstreamStations = [
      makeStation({
        stationId: 'ina-31',
        name: 'Diamante',
        role: 'upstream',
        corridorOrder: 1,
        heightM: 5.82,
        alertLevelM: 5.3,
        evacuationLevelM: 5.5,
        officialStatus: 'evacuation',
      }),
      makeStation({
        stationId: 'ina-34',
        name: 'Rosario',
        role: 'upstream',
        corridorOrder: 3,
        heightM: 5.09,
        alertLevelM: 5.0,
        evacuationLevelM: 5.25,
        officialStatus: 'alert',
        trend: 'rising',
      }),
    ];

    const calmEval = evaluateFloodRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      precipitationSummary: {
        last24hMm: 0,
        last72hMm: 0,
        last7dMm: 39,
        next24hMm: 2,
        next72hMm: 4,
        daysWithoutSignificantRain: 3,
      },
      fluvialMetrics: {
        currentDischargeM3s: 42363,
        peakForecast7dM3s: 42363,
        peakForecastDate: '2026-12-29',
        baselineP50M3s: 14500,
        baselineP75M3s: 19500,
        baselineP90M3s: 28000,
        baselineP97M3s: 37500,
        baselineMaxM3s: 42657,
        ratioToMedian: 2.92,
        trend3dPct: -1.8,
      },
      primaryStation: spStation,
      corridorStations: [...upstreamStations, spStation],
      hourlyWeather: makeHourlyWind(6, 10, 20, 355),
      attributions: [INA_ATTR],
    });

    // Altura real (3,17 m < 3,40 m) domina sobre GloFAS -> Moderado (~46/100)
    expect(calmEval.hydrologySource).toBe('ina_real_gauge');
    expect(calmEval.level).toBe('moderate');
    expect(calmEval.score).toBeGreaterThanOrEqual(40);
    expect(calmEval.score).toBeLessThan(50);

    // Con sudestada fuerte del 30/12 -> Alto (~61/100) en Costanera/Islas y Bajo en Casco urbano (barranca)
    const sudestadaEval = evaluateFloodRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      precipitationSummary: {
        last24hMm: 0,
        last72hMm: 0,
        last7dMm: 39,
        next24hMm: 9.4,
        next72hMm: 9.4,
        daysWithoutSignificantRain: 3,
      },
      primaryStation: spStation,
      corridorStations: [...upstreamStations, spStation],
      hourlyWeather: makeHourlyWind(5, 31.5, 64.4, 164),
      attributions: [INA_ATTR],
    });

    expect(sudestadaEval.level).toBe('high');
    expect(sudestadaEval.sudestadaMetrics?.active).toBe(true);
    const bluff = sudestadaEval.topographicZones?.find((z) => z.zone === 'bluff_urban');
    const coast = sudestadaEval.topographicZones?.find((z) => z.zone === 'riverfront_lowland');
    const islands = sudestadaEval.topographicZones?.find((z) => z.zone === 'delta_islands');
    expect(bluff?.level).toBe('low');
    expect(coast?.level).toBe('high');
    expect(islands?.score).toBeGreaterThan(coast!.score);

    // El aviso estimado diferencia zona ribereña/islas vs. barranca urbana
    const alerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      flood: sudestadaEval,
    });
    expect(alerts[0]?.title).toContain('ribereña e islas');
    expect(alerts[0]?.summary).toContain('3,17 m');
  });

  it('clasifica tramos de escala real (bajo, alerta, evacuación, ascenso >= 0,10 m) y formatea alturas', () => {
    const low = computeGaugeSubIndex(makeStation({ heightM: 1.5, delta24hM: 0 }));
    expect(low.applicable).toBe(true);
    expect(low.subIndex).toBeLessThan(25);

    const alert = computeGaugeSubIndex(
      makeStation({ heightM: 3.48, delta24hM: 0.14, officialStatus: 'alert' }),
    );
    expect(alert.subIndex).toBeGreaterThanOrEqual(50);
    expect(alert.factors.some((f) => f.id === 'hydrology-local-rising')).toBe(true);

    const evac = computeGaugeSubIndex(
      makeStation({ heightM: 3.72, delta24hM: 0.08, officialStatus: 'evacuation' }),
    );
    expect(evac.subIndex).toBeGreaterThanOrEqual(75);

    // Estación obsoleta (> 24 h) no aplica como escala primaria
    expect(computeGaugeSubIndex(makeStation({ isStale: true })).applicable).toBe(false);

    expect(formatHeightM(3.17)).toBe('3,17 m');
    expect(formatHeightM(null)).toBe('—');
    expect(formatSignedDeltaM(0.05)).toBe('+0,05 m');
    expect(formatSignedDeltaM(-0.01)).toBe('-0,01 m');
    expect(formatSignedDeltaM(null)).toBe('—');
  });

  it('verifica invariantes del catálogo hidrológico (unicidad de stationId, seriesId, externalPortId y corridorOrder correlativo)', () => {
    expect(PARANA_CORRIDOR_STATIONS.length).toBeGreaterThanOrEqual(11);

    const stationIds = new Set<string>();
    const seriesIds = new Set<number>();
    const sat2Unids = new Set<number>();
    const externalPortIds = new Set<string>();

    PARANA_CORRIDOR_STATIONS.forEach((entry, idx) => {
      const stationId = `ina-${entry.unid}`;
      expect(stationIds.has(stationId)).toBe(false);
      stationIds.add(stationId);

      expect(seriesIds.has(entry.seriesId)).toBe(false);
      seriesIds.add(entry.seriesId);

      if (entry.sat2Unid !== undefined) {
        expect(sat2Unids.has(entry.sat2Unid)).toBe(false);
        sat2Unids.add(entry.sat2Unid);
      }
      if (entry.sat2SeriesId !== undefined) {
        expect(seriesIds.has(entry.sat2SeriesId)).toBe(false);
        seriesIds.add(entry.sat2SeriesId);
      }

      if (entry.externalPortId !== null) {
        expect(entry.externalPortId.trim().length).toBeGreaterThan(0);
        expect(externalPortIds.has(entry.externalPortId)).toBe(false);
        externalPortIds.add(entry.externalPortId);
      }

      expect(entry.corridorOrder).toBe(idx + 1);
    });

    // IDs PNA oficiales verificados en navegador (v0.4.2): sin duplicar "260"
    expect(PARANA_CORRIDOR_STATIONS.find((s) => s.unid === 31)?.externalPortId).toBe('250');
    expect(PARANA_CORRIDOR_STATIONS.find((s) => s.unid === 32)?.externalPortId).toBe('260');
    expect(PARANA_CORRIDOR_STATIONS.find((s) => s.unid === 45)?.externalPortId).toBe('400');
  });

  it('resume la onda aguas arriba priorizando evacuación antes que alerta cuando hay > 3 puertos (+N más)', () => {
    const sp = makeStation({ heightM: 3.17, officialStatus: 'normal' });
    const fiveUpstream: HydrologyStationSnapshot[] = [
      makeStation({
        stationId: 'ina-31',
        name: 'Diamante',
        role: 'upstream',
        corridorOrder: 1,
        distanceKm: 202,
        heightM: 5.82,
        alertLevelM: 5.3,
        evacuationLevelM: 5.5,
        officialStatus: 'evacuation',
      }),
      makeStation({
        stationId: 'ina-32',
        name: 'Victoria',
        role: 'upstream',
        corridorOrder: 2,
        distanceKm: 125,
        heightM: 5.41,
        alertLevelM: 4.6,
        evacuationLevelM: 4.9,
        officialStatus: 'evacuation',
      }),
      makeStation({
        stationId: 'ina-34',
        name: 'Rosario',
        role: 'upstream',
        corridorOrder: 3,
        distanceKm: 120,
        heightM: 5.09,
        alertLevelM: 5.0,
        evacuationLevelM: 5.25,
        officialStatus: 'alert',
        trend: 'rising',
      }),
      makeStation({
        stationId: 'ina-35',
        name: 'Villa Constitución',
        role: 'upstream',
        corridorOrder: 4,
        distanceKm: 78,
        heightM: 4.12,
        alertLevelM: 4.0,
        evacuationLevelM: 4.5,
        officialStatus: 'alert',
        trend: 'rising',
      }),
      makeStation({
        stationId: 'ina-37',
        name: 'Ramallo',
        role: 'upstream',
        corridorOrder: 6,
        distanceKm: 38,
        heightM: 3.69,
        alertLevelM: 3.5,
        evacuationLevelM: 4.0,
        officialStatus: 'alert',
        trend: 'rising',
      }),
    ];

    // Incluso con el arreglo desordenado, evacuación (Victoria, Diamante) precede siempre a alerta (Ramallo) antes de +2 más
    const shuffled = [
      fiveUpstream[4]!,
      fiveUpstream[2]!,
      fiveUpstream[0]!,
      fiveUpstream[3]!,
      fiveUpstream[1]!,
    ];
    const gauge = computeGaugeSubIndex(sp, [...shuffled, sp]);
    const waveFactor = gauge.factors.find((f) => f.id === 'hydrology-upstream-wave');
    expect(waveFactor?.label).toContain('(5 puertos)');
    expect(waveFactor?.valueFormatted).toBe('Victoria, Diamante, Ramallo +2 más (+6 pts)');

    // Con 4 puertos solo en alerta (sin evacuación), prioriza los 3 más próximos del corredor aguas arriba
    const fourAlertOnly = fiveUpstream.slice(1).map((s) => ({
      ...s,
      officialStatus: 'alert' as const,
      trend: 'rising' as const,
    }));
    const alertOnlyGauge = computeGaugeSubIndex(sp, [...fourAlertOnly, sp]);
    const alertOnlyWave = alertOnlyGauge.factors.find((f) => f.id === 'hydrology-upstream-wave');
    expect(alertOnlyWave?.valueFormatted).toBe(
      'Ramallo, Villa Constitución, Rosario +1 más (+6 pts)',
    );
  });

  it('AUD-17: aísla ciudades del interior de PBA (Pergamino, Tandil, Bahía Blanca, La Plata) del corredor Paraná, San Pedro y Ruta 9', () => {
    expect(isLocationNearParanaCorridor(-33.68, -59.67)).toBe(true); // San Pedro
    expect(isLocationNearParanaCorridor(-32.95, -60.63)).toBe(true); // Rosario

    const interiorCities = [
      { id: 'pergamino', name: 'Pergamino', latitude: -33.89, longitude: -60.57 },
      { id: 'tandil', name: 'Tandil', latitude: -37.33, longitude: -59.13 },
      { id: 'bahia-blanca', name: 'Bahía Blanca', latitude: -38.72, longitude: -62.27 },
      { id: 'la-plata', name: 'La Plata', latitude: -34.92, longitude: -57.95 },
    ];

    const spStation = makeStation({ heightM: 3.17, officialStatus: 'normal' });

    for (const city of interiorCities) {
      expect(isLocationNearParanaCorridor(city.latitude, city.longitude)).toBe(false);

      const snapshot = evaluateFloodRisk({
        location: { latitude: city.latitude, longitude: city.longitude, isInPba: true },
        precipitationSummary: {
          last24hMm: 85,
          last72hMm: 100,
          last7dMm: 120,
          next24hMm: 25,
          next72hMm: 30,
          daysWithoutSignificantRain: 0,
        },
        fluvialMetrics: null,
        primaryStation: spStation,
        corridorStations: [spStation],
        attributions: [INA_ATTR],
      });

      expect(snapshot.primaryStation).toBeNull();
      expect(snapshot.corridorStations).toEqual([]);
      expect(snapshot.topographicZones).toEqual([]);
      expect(snapshot.limitations.join(' ')).not.toMatch(
        /San Pedro|Ruta 9|corredor del Río Paraná/i,
      );

      const alerts = generateEstimatedAlerts({
        locationId: city.id,
        flood: snapshot,
      });
      expect(alerts).toHaveLength(1);
      expect(alerts[0]?.officialReference.organism).toBe('SMN');
      expect(alerts[0]?.title).toMatch(/pluvial|anegamiento/i);
      expect(alerts[0]?.summary).not.toMatch(/San Pedro|Ruta 9|costanera/i);
      expect(alerts[0]?.recommendations.join(' ')).not.toMatch(/Ruta 9|San Pedro/i);
    }
  });

  it('AUD-18: cuando la estación INA está obsoleta (isStale: true), degrada explícitamente sin mezclar altura obsoleta con GloFAS', () => {
    const staleSp = makeStation({
      heightM: 3.55,
      officialStatus: 'alert',
      isStale: true,
      observedAt: '2026-12-27T03:00:00Z',
    });

    const snapshot = evaluateFloodRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      precipitationSummary: {
        last24hMm: 5,
        last72hMm: 10,
        last7dMm: 20,
        next24hMm: 0,
        next72hMm: 0,
        daysWithoutSignificantRain: 1,
      },
      fluvialMetrics: {
        currentDischargeM3s: 36000,
        peakForecast7dM3s: 39000,
        peakForecastDate: '2027-01-03',
        baselineP50M3s: 14500,
        baselineP75M3s: 19500,
        baselineP90M3s: 28000,
        baselineP97M3s: 37500,
        baselineMaxM3s: 42657,
        ratioToMedian: 2.69,
        trend3dPct: 4.5,
      },
      primaryStation: staleSp,
      corridorStations: [staleSp],
      attributions: [INA_ATTR],
    });

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.hydrologySource).toBe('glofas_fallback');
    expect(snapshot.factors.some((f) => f.id === 'hydrology-station-stale')).toBe(true);

    const alerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      flood: snapshot,
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.summary).not.toContain('3,55 m');
  });

  it('AUD-19: cuando domina lluvia extrema (110 mm) con río bajo (1,50 m), el título, factores y zonas reflejan riesgo pluvial/urbano', () => {
    const lowRiver = makeStation({
      heightM: 1.5,
      delta24hM: -0.02,
      trend: 'falling',
      officialStatus: 'normal',
    });

    const snapshot = evaluateFloodRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      precipitationSummary: {
        last24hMm: 110,
        last72hMm: 120,
        last7dMm: 135,
        next24hMm: 15,
        next72hMm: 20,
        daysWithoutSignificantRain: 0,
      },
      primaryStation: lowRiver,
      corridorStations: [lowRiver],
      attributions: [INA_ATTR],
    });

    expect(snapshot.level).toBe('very_high');
    expect(snapshot.pluvialSubIndex).toBeGreaterThanOrEqual(85);
    expect(snapshot.factors[0]?.domain).toBe('pluvial');
    expect(snapshot.factors[0]?.id).toMatch(/^pluvial-/);

    const bluff = snapshot.topographicZones?.find((z) => z.zone === 'bluff_urban');
    const coast = snapshot.topographicZones?.find((z) => z.zone === 'riverfront_lowland');
    expect(bluff?.level).toBe('very_high');
    expect(bluff?.summaryEs).toMatch(/pluvial|anegamiento/i);
    expect(coast?.summaryEs).toMatch(/lluvia local.*sin crecida crítica/i);

    const alerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      flood: snapshot,
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.title).toMatch(/pluvial|urbano/i);
    expect(alerts[0]?.title).not.toMatch(/ribereña e islas/i);
    expect(alerts[0]?.summary).toMatch(/lluvia intensa.*casco urbano/i);
  });
});
