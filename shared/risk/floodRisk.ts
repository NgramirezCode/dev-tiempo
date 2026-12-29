import { FLOOD_RISK_THRESHOLDS } from '../constants/risk.js';
import { FLOOD_LIMITATIONS_ES, LEGAL_DISCLAIMER_ES } from '../constants/sources.js';
import type { DataAttribution, RiskFactor, SnapshotStatus } from '../schemas/common.js';
import type {
  FloodFluvialMetrics,
  FloodPluvialMetrics,
  FloodRiskSnapshot,
  RiverDischargePoint,
} from '../schemas/flood.js';
import type { PrecipitationSummary } from '../schemas/weather.js';
import { clamp, lerpClamped, piecewiseLinearScore, scoreToRiskLevel } from './scoring.js';
import { formatDischargeM3s, formatNumberEsAr, formatPrecipitationMm } from './units.js';

export interface PluvialEvaluationResult {
  subIndex: number | null;
  metrics: FloodPluvialMetrics;
  factors: RiskFactor[];
}

export interface FluvialInput extends FloodFluvialMetrics {
  ensemblePeakP75M3s?: number | null;
}

export interface FluvialEvaluationResult {
  applicable: boolean;
  subIndex: number | null;
  factors: RiskFactor[];
}

export interface FloodRiskEvaluationInput {
  location: {
    latitude: number;
    longitude: number;
    isInPba: boolean;
  };
  precipitationSummary?: PrecipitationSummary | null;
  fluvialMetrics?: FluvialInput | null;
  fluvialUnavailableReason?: string | null;
  dischargeSeries?: RiverDischargePoint[];
  attributions: DataAttribution[];
  generatedAt?: string;
}

/**
 * Sub-índice Pluvial (0–100) según docs/07-logica-de-riesgo.md §2.1.
 */
export function computePluvialSubIndex(
  summary: PrecipitationSummary | null | undefined,
): PluvialEvaluationResult {
  if (!summary) {
    return {
      subIndex: null,
      metrics: { rain24hMm: null, rain72hMm: null, rain7dAntecedentMm: null },
      factors: [],
    };
  }

  const has24h = summary.last24hMm !== null || summary.next24hMm !== null;
  const has72h = summary.last72hMm !== null || summary.next72hMm !== null || has24h;

  if (!has24h && !has72h) {
    return {
      subIndex: null,
      metrics: {
        rain24hMm: null,
        rain72hMm: null,
        rain7dAntecedentMm: summary.last7dMm,
      },
      factors: [],
    };
  }

  const last24 = summary.last24hMm ?? 0;
  const next24 = summary.next24hMm ?? 0;
  const last72 = summary.last72hMm ?? 0;
  const next72 = summary.next72hMm ?? 0;
  const rain7d = summary.last7dMm ?? 0;

  const rain24hMm = Math.max(last24, next24);
  const rain72hMm = Math.max(last72, next72, last24 + next24);

  const s24 = piecewiseLinearScore(rain24hMm, FLOOD_RISK_THRESHOLDS.rain24hPoints);
  const s72 = piecewiseLinearScore(rain72hMm, FLOOD_RISK_THRESHOLDS.rain72hPoints);

  let saturationBonus = 0;
  for (const tier of FLOOD_RISK_THRESHOLDS.antecedent7dBonuses) {
    if (rain7d >= tier.minMm) {
      saturationBonus = tier.bonus;
      break;
    }
  }

  let rawScore = Math.min(100, Math.round(Math.max(s24, s72) + saturationBonus));

  // Regla de guarda: evitar falsas alarmas días después de despejado cuando no llueve
  if (
    rain24hMm < FLOOD_RISK_THRESHOLDS.dryGuardRain24hMm &&
    rain72hMm < FLOOD_RISK_THRESHOLDS.dryGuardRain72hMm
  ) {
    rawScore = Math.min(rawScore, FLOOD_RISK_THRESHOLDS.dryGuardMaxScore);
  }

  const subIndex = clamp(rawScore, 0, 100);
  const factors: RiskFactor[] = [
    {
      id: 'pluvial-24h',
      domain: 'pluvial',
      label: 'Lluvia máxima en ventana de 24 h (observada/prevista)',
      valueFormatted: formatPrecipitationMm(rain24hMm),
      impact: scoreToRiskLevel(Math.round(s24)),
    },
    {
      id: 'pluvial-72h',
      domain: 'pluvial',
      label: 'Lluvia acumulada en 72 h',
      valueFormatted: formatPrecipitationMm(rain72hMm),
      impact: scoreToRiskLevel(Math.round(s72)),
    },
  ];

  if (saturationBonus > 0) {
    factors.push({
      id: 'pluvial-saturation-7d',
      domain: 'pluvial',
      label: 'Suelo húmedo/saturado (acumulado previo 7 días)',
      valueFormatted: `${formatPrecipitationMm(rain7d)} (+${saturationBonus} pts)`,
      impact: saturationBonus >= 15 ? 'high' : 'moderate',
    });
  }

  return {
    subIndex,
    metrics: {
      rain24hMm,
      rain72hMm,
      rain7dAntecedentMm: summary.last7dMm,
    },
    factors,
  };
}

/**
 * Sub-índice Fluvial (0–100) sobre serie GloFAS v4 (docs/07-logica-de-riesgo.md §2.2).
 */
export function computeFluvialSubIndex(
  metrics: FluvialInput | null | undefined,
): FluvialEvaluationResult {
  if (!metrics || metrics.baselineP50M3s === null || metrics.peakForecast7dM3s === null) {
    return {
      applicable: false,
      subIndex: null,
      factors: [],
    };
  }

  if (metrics.baselineP50M3s < FLOOD_RISK_THRESHOLDS.fluvialMinBaselineP50M3s) {
    return {
      applicable: false,
      subIndex: null,
      factors: [
        {
          id: 'fluvial-not-applicable',
          domain: 'fluvial',
          label:
            'Celda sin cauce fluvial principal en grilla GloFAS (5 km); se evalúa solo componente pluvial',
          valueFormatted: formatDischargeM3s(metrics.baselineP50M3s),
          impact: 'low',
        },
      ],
    };
  }

  const p50 = metrics.baselineP50M3s;
  const p75 = metrics.baselineP75M3s ?? p50 * 1.35;
  const p90 = metrics.baselineP90M3s ?? p75 * 1.3;
  const maxRef = metrics.baselineMaxM3s ?? p90 * 1.25;
  const p97 =
    metrics.baselineP97M3s !== null && metrics.baselineP97M3s !== undefined
      ? Math.max(p90, metrics.baselineP97M3s)
      : Math.max(p90 * 1.15, FLOOD_RISK_THRESHOLDS.fluvialMaxFractionVeryHigh * maxRef);
  const peak7d = metrics.peakForecast7dM3s;
  const ratio = peak7d / p50;

  // Criterio por percentiles locales plurianuales (5 años)
  let pctScore: number;
  if (peak7d <= p50) {
    pctScore = lerpClamped(peak7d, 0, p50, 0, 12);
  } else if (peak7d <= p75) {
    pctScore = lerpClamped(peak7d, p50, p75, 12, 24);
  } else if (peak7d <= p90) {
    pctScore = lerpClamped(peak7d, p75, p90, 25, 49);
  } else if (peak7d < p97) {
    pctScore = lerpClamped(peak7d, p90, p97, 50, 74);
  } else {
    const upperCap = Math.max(maxRef * 1.15, p97 * 1.2, p97 + 1);
    pctScore = lerpClamped(peak7d, p97, upperCap, 75, 100);
  }

  // Criterio por razón sobre la mediana climatológica local
  const ratioScore = piecewiseLinearScore(ratio, FLOOD_RISK_THRESHOLDS.fluvialRatioPoints);
  const baseFluvial = Math.max(pctScore, ratioScore);

  let trendBonus = 0;
  const factors: RiskFactor[] = [
    {
      id: 'fluvial-peak-7d',
      domain: 'fluvial',
      label: 'Caudal modelado pico 7 días vs. mediana climatológica (GloFAS 5 km)',
      valueFormatted: `${formatDischargeM3s(peak7d)} (${formatNumberEsAr(ratio, 2)}× p50)`,
      impact: scoreToRiskLevel(Math.round(baseFluvial)),
    },
  ];

  if (
    metrics.trend3dPct !== null &&
    metrics.trend3dPct >= FLOOD_RISK_THRESHOLDS.fluvialTrend3dThresholdPct
  ) {
    trendBonus += FLOOD_RISK_THRESHOLDS.fluvialTrendBonus;
    factors.push({
      id: 'fluvial-trend-3d',
      domain: 'fluvial',
      label: 'Tendencia de caudal en ascenso sostenido (3 días)',
      valueFormatted: `+${formatNumberEsAr(metrics.trend3dPct, 1)} %`,
      impact: 'moderate',
    });
  }

  if (
    metrics.ensemblePeakP75M3s !== null &&
    metrics.ensemblePeakP75M3s !== undefined &&
    metrics.ensemblePeakP75M3s > p90 &&
    peak7d <= p90
  ) {
    trendBonus += FLOOD_RISK_THRESHOLDS.fluvialEnsembleBonus;
    factors.push({
      id: 'fluvial-ensemble-p75',
      domain: 'fluvial',
      label: 'Dispersión alcista del ensamble fluvial (p75 supera p90 histórico)',
      valueFormatted: formatDischargeM3s(metrics.ensemblePeakP75M3s),
      impact: 'moderate',
    });
  }

  let subIndex = clamp(Math.round(baseFluvial + trendBonus), 0, 100);
  const isRecedingModel =
    metrics.trend3dPct !== null &&
    metrics.trend3dPct <= FLOOD_RISK_THRESHOLDS.fluvialRecedingTrendThresholdPct;
  if (isRecedingModel && subIndex > FLOOD_RISK_THRESHOLDS.fluvialRecedingCapScore) {
    subIndex = FLOOD_RISK_THRESHOLDS.fluvialRecedingCapScore;
    factors.push({
      id: 'fluvial-receding-model-cap',
      domain: 'fluvial',
      label: 'Caudal modelado en descenso (sin confirmación de escala real: tope Alto)',
      valueFormatted: `${formatNumberEsAr(metrics.trend3dPct, 1)} % (3 d)`,
      impact: 'high',
    });
  }

  return {
    applicable: true,
    subIndex,
    factors,
  };
}

/**
 * Evaluación integrada del riesgo de inundación (docs/07-logica-de-riesgo.md §2.3).
 */
export function evaluateFloodRisk(input: FloodRiskEvaluationInput): FloodRiskSnapshot {
  const pluvial = computePluvialSubIndex(input.precipitationSummary);
  const fluvial = computeFluvialSubIndex(input.fluvialMetrics);

  const factors: RiskFactor[] = [...pluvial.factors, ...fluvial.factors];
  let status: SnapshotStatus = 'ok';

  if (input.fluvialUnavailableReason) {
    status = 'degraded';
    factors.push({
      id: 'fluvial-unavailable',
      domain: 'system',
      label: input.fluvialUnavailableReason,
      valueFormatted: 'Degradado',
      impact: 'low',
    });
  }

  let score = 0;
  if (pluvial.subIndex !== null && fluvial.subIndex !== null) {
    const primary = Math.max(pluvial.subIndex, fluvial.subIndex);
    const secondary = Math.min(pluvial.subIndex, fluvial.subIndex);
    const secondaryBonus =
      secondary >= FLOOD_RISK_THRESHOLDS.combinedSecondaryMinScore
        ? FLOOD_RISK_THRESHOLDS.combinedSecondaryWeight * secondary
        : 0;
    score = clamp(Math.round(primary + secondaryBonus), 0, 100);
  } else if (pluvial.subIndex !== null) {
    score = pluvial.subIndex;
  } else if (fluvial.subIndex !== null) {
    score = fluvial.subIndex;
  } else {
    status = 'degraded';
  }

  const fluvialMetrics: FloodFluvialMetrics = input.fluvialMetrics
    ? {
        currentDischargeM3s: input.fluvialMetrics.currentDischargeM3s,
        peakForecast7dM3s: input.fluvialMetrics.peakForecast7dM3s,
        peakForecastDate: input.fluvialMetrics.peakForecastDate,
        baselineP50M3s: input.fluvialMetrics.baselineP50M3s,
        baselineP75M3s: input.fluvialMetrics.baselineP75M3s,
        baselineP90M3s: input.fluvialMetrics.baselineP90M3s,
        baselineP97M3s: input.fluvialMetrics.baselineP97M3s ?? null,
        baselineMaxM3s: input.fluvialMetrics.baselineMaxM3s,
        ratioToMedian: input.fluvialMetrics.ratioToMedian,
        trend3dPct: input.fluvialMetrics.trend3dPct,
      }
    : {
        currentDischargeM3s: null,
        peakForecast7dM3s: null,
        peakForecastDate: null,
        baselineP50M3s: null,
        baselineP75M3s: null,
        baselineP90M3s: null,
        baselineP97M3s: null,
        baselineMaxM3s: null,
        ratioToMedian: null,
        trend3dPct: null,
      };

  return {
    location: input.location,
    level: scoreToRiskLevel(score),
    score,
    pluvialSubIndex: pluvial.subIndex,
    fluvialSubIndex: fluvial.subIndex,
    fluvialApplicable: fluvial.applicable,
    pluvialMetrics: pluvial.metrics,
    fluvialMetrics,
    dischargeSeries: (input.dischargeSeries ?? []).slice(-21),
    factors,
    limitations: [...FLOOD_LIMITATIONS_ES],
    disclaimer: LEGAL_DISCLAIMER_ES,
    status,
    attributions: input.attributions,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
  };
}
