import { FLOOD_RISK_THRESHOLDS } from '../../../shared/constants/risk.js';
import { OFFICIAL_URLS, SOURCE_CATALOG } from '../../../shared/constants/sources.js';
import { getTodayIsoDateAr, shiftIsoDate } from '../../../shared/risk/datetime.js';
import type { FluvialInput } from '../../../shared/risk/floodRisk.js';
import { roundCoordinate } from '../../../shared/risk/geo.js';
import { computePercentile } from '../../../shared/risk/scoring.js';
import type { DataAttribution } from '../../../shared/schemas/common.js';
import type { RiverDischargePoint } from '../../../shared/schemas/flood.js';
import { z } from 'zod';
import { BffError } from '../errors.js';
import { fetchJsonWithResilience } from '../httpClient.js';

const NullableNumArray = z.array(z.number().nullable()).optional();

const OpenMeteoFloodRawSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  daily: z.object({
    time: z.array(z.string()),
    river_discharge: z.array(z.number().nullable()),
    river_discharge_mean: NullableNumArray,
    river_discharge_median: NullableNumArray,
    river_discharge_p75: NullableNumArray,
    river_discharge_max: NullableNumArray,
  }),
});

export interface NormalizedFloodUpstream {
  fluvialMetrics: FluvialInput;
  dischargeSeries: RiverDischargePoint[];
  attribution: DataAttribution;
}

function safeNonNegative(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.max(0, roundCoordinate(value, 2));
}

export function normalizeOpenMeteoFlood(
  rawPayload: unknown,
  todayIsoDate: string = getTodayIsoDateAr(),
  fetchedAt: string = new Date().toISOString(),
): NormalizedFloodUpstream {
  const parsed = OpenMeteoFloodRawSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'Open-Meteo Flood payload failed schema validation',
      userMessage: 'Los datos hidrológicos (GloFAS) tienen un formato inesperado.',
      httpStatus: 502,
      retryable: true,
      source: 'open-meteo-flood',
    });
  }

  const { daily } = parsed.data;
  const historicalValues: number[] = [];
  const futurePoints: {
    date: string;
    discharge: number | null;
    p75: number | null;
    max: number | null;
  }[] = [];

  const allSeriesPoints: RiverDischargePoint[] = [];

  for (let i = 0; i < daily.time.length; i += 1) {
    const date = daily.time[i];
    if (!date) continue;
    const discharge = safeNonNegative(daily.river_discharge[i]);
    const mean = safeNonNegative(daily.river_discharge_mean?.[i]);
    const median = safeNonNegative(daily.river_discharge_median?.[i]);
    const p75 = safeNonNegative(daily.river_discharge_p75?.[i]);
    const max = safeNonNegative(daily.river_discharge_max?.[i]);
    const isForecast = date >= todayIsoDate;

    if (!isForecast && discharge !== null) {
      historicalValues.push(discharge);
    }
    if (isForecast) {
      futurePoints.push({ date, discharge, p75, max });
    }

    allSeriesPoints.push({
      date,
      dischargeM3s: discharge,
      ensembleMeanM3s: mean,
      ensembleMedianM3s: median,
      ensembleP75M3s: p75,
      ensembleMaxM3s: max,
      isForecast,
    });
  }

  // Fallback si el fixture solo trae ventana corta sin 365 días previos
  const baselinePool =
    historicalValues.length > 0
      ? historicalValues
      : allSeriesPoints.map((p) => p.dischargeM3s).filter((v): v is number => v !== null);

  const baselineP50 = computePercentile(baselinePool, 50);
  const baselineP75 = computePercentile(baselinePool, 75);
  const baselineP90 = computePercentile(baselinePool, 90);
  const baselineP97 = computePercentile(baselinePool, 97);
  const baselineMax = baselinePool.length > 0 ? Math.max(...baselinePool) : null;

  const todayPoint = futurePoints.find((p) => p.date === todayIsoDate) ?? futurePoints[0] ?? null;
  const currentDischargeM3s = todayPoint?.discharge ?? null;

  const forecast7d = futurePoints.slice(0, FLOOD_RISK_THRESHOLDS.peakWindowDays);
  let peakForecast7dM3s: number | null = null;
  let peakForecastDate: string | null = null;
  let ensemblePeakP75M3s: number | null = null;

  for (const pt of forecast7d) {
    if (pt.discharge !== null && (peakForecast7dM3s === null || pt.discharge > peakForecast7dM3s)) {
      peakForecast7dM3s = pt.discharge;
      peakForecastDate = pt.date;
    }
    if (pt.p75 !== null && (ensemblePeakP75M3s === null || pt.p75 > ensemblePeakP75M3s)) {
      ensemblePeakP75M3s = pt.p75;
    }
  }

  const dayPlus3 = futurePoints[3]?.discharge ?? null;
  const trend3dPct =
    currentDischargeM3s !== null && currentDischargeM3s > 0 && dayPlus3 !== null
      ? roundCoordinate(((dayPlus3 - currentDischargeM3s) / currentDischargeM3s) * 100, 1)
      : null;

  const ratioToMedian =
    baselineP50 !== null && baselineP50 > 0 && peakForecast7dM3s !== null
      ? roundCoordinate(peakForecast7dM3s / baselineP50, 2)
      : null;

  // Últimos 7 días pasados + próximos 14 días para visualización
  const pastWindow = allSeriesPoints.filter((p) => !p.isForecast).slice(-7);
  const futureWindow = allSeriesPoints.filter((p) => p.isForecast).slice(0, 14);
  const dischargeSeries = [...pastWindow, ...futureWindow];

  const meta = SOURCE_CATALOG['open-meteo-flood'];
  const attribution: DataAttribution = {
    sourceId: 'open-meteo-flood',
    sourceName: meta.sourceName,
    license: meta.license,
    licenseUrl: meta.licenseUrl,
    sourceUrl: meta.sourceUrl,
    fetchedAt,
    dataTimestamp: `${todayIsoDate}T00:00:00Z`,
    isFallback: false,
    isStale: false,
  };

  return {
    fluvialMetrics: {
      currentDischargeM3s,
      peakForecast7dM3s,
      peakForecastDate,
      baselineP50M3s: baselineP50 !== null ? roundCoordinate(baselineP50, 2) : null,
      baselineP75M3s: baselineP75 !== null ? roundCoordinate(baselineP75, 2) : null,
      baselineP90M3s: baselineP90 !== null ? roundCoordinate(baselineP90, 2) : null,
      baselineP97M3s: baselineP97 !== null ? roundCoordinate(baselineP97, 2) : null,
      baselineMaxM3s: baselineMax !== null ? roundCoordinate(baselineMax, 2) : null,
      ratioToMedian,
      trend3dPct,
      ensemblePeakP75M3s,
    },
    dischargeSeries,
    attribution,
  };
}

export async function fetchOpenMeteoFlood(
  latitude: number,
  longitude: number,
  options: { timeoutMs: number; todayIsoDate?: string; fetchImpl?: typeof fetch },
): Promise<NormalizedFloodUpstream> {
  const today = options.todayIsoDate ?? getTodayIsoDateAr();
  const startDate = shiftIsoDate(today, -FLOOD_RISK_THRESHOLDS.historicalBaselineDays);
  const endDate = shiftIsoDate(today, FLOOD_RISK_THRESHOLDS.forecastHorizonDays);

  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    daily: 'river_discharge,river_discharge_median,river_discharge_p75,river_discharge_max',
    start_date: startDate,
    end_date: endDate,
  });

  const url = `${OFFICIAL_URLS.openMeteoFlood}?${params.toString()}`;
  const raw = await fetchJsonWithResilience(url, {
    timeoutMs: options.timeoutMs,
    sourceName: 'Open-Meteo Flood (GloFAS v4)',
    fetchImpl: options.fetchImpl,
  });

  return normalizeOpenMeteoFlood(raw, today);
}
