import { HYDROLOGY_V2_THRESHOLDS, PARANA_CORRIDOR_STATIONS } from '../constants/hydrology.js';
import { FLOOD_RISK_THRESHOLDS } from '../constants/risk.js';
import {
  buildFloodLimitationsEs,
  LEGAL_DISCLAIMER_ES,
  OFFICIAL_URLS,
} from '../constants/sources.js';
import type { DataAttribution, RiskFactor, SnapshotStatus } from '../schemas/common.js';
import type {
  FloodFluvialMetrics,
  FloodHydrologySource,
  FloodPluvialMetrics,
  FloodRiskSnapshot,
  RiverDischargePoint,
} from '../schemas/flood.js';
import type {
  HydrologyStationSnapshot,
  SudestadaMetrics,
  TopographicZoneRisk,
} from '../schemas/hydrology.js';
import type {
  CurrentWeather,
  HourlyWeatherPoint,
  PrecipitationSummary,
} from '../schemas/weather.js';
import { haversineDistanceKm } from './geo.js';
import { clamp, lerpClamped, piecewiseLinearScore, scoreToRiskLevel } from './scoring.js';
import {
  formatDischargeM3s,
  formatHeightM,
  formatNumberEsAr,
  formatPrecipitationMm,
  formatSignedDeltaM,
  formatWindDirectionCardinal,
} from './units.js';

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

export interface GaugeEvaluationResult {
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
  primaryStation?: HydrologyStationSnapshot | null;
  corridorStations?: readonly HydrologyStationSnapshot[];
  hourlyWeather?: readonly HourlyWeatherPoint[];
  currentWeather?: Pick<
    CurrentWeather,
    'windSpeedKmh' | 'windGustsKmh' | 'windDirectionDeg'
  > | null;
  attributions: DataAttribution[];
  generatedAt?: string;
}

const TIGRE_DELTA_REF = { latitude: -34.426, longitude: -58.5796 } as const;
const SUDESTADA_MAX_EXPOSURE_KM = 45;

/**
 * Determina si una coordenada pertenece al área de influencia del corredor hidrométrico
 * Río Paraná Inferior / Delta (<= 60 km de cualquier estación del corredor o <= 45 km del Delta/Tigre).
 * Permite aislar localidades del interior bonaerense (Pergamino, Tandil, Bahía Blanca, La Plata).
 */
export function isLocationNearParanaCorridor(
  lat: number,
  lon: number,
  maxKm: number = HYDROLOGY_V2_THRESHOLDS.maxCorridorQueryDistanceKm,
): boolean {
  for (const station of PARANA_CORRIDOR_STATIONS) {
    if (haversineDistanceKm(lat, lon, station.latitude, station.longitude) <= maxKm) {
      return true;
    }
  }
  return (
    haversineDistanceKm(lat, lon, TIGRE_DELTA_REF.latitude, TIGRE_DELTA_REF.longitude) <=
    SUDESTADA_MAX_EXPOSURE_KM
  );
}

function isLocationSudestadaExposed(lat: number, lon: number): boolean {
  for (const station of PARANA_CORRIDOR_STATIONS) {
    if (!station.sudestadaSensitive) continue;
    if (
      haversineDistanceKm(lat, lon, station.latitude, station.longitude) <=
      SUDESTADA_MAX_EXPOSURE_KM
    ) {
      return true;
    }
  }
  return (
    haversineDistanceKm(lat, lon, TIGRE_DELTA_REF.latitude, TIGRE_DELTA_REF.longitude) <=
    SUDESTADA_MAX_EXPOSURE_KM
  );
}

/**
 * Evalúa el riesgo de represamiento por sudestada (viento sostenido del sector ESE–S 110°–195°)
 * en las próximas 24 h para localidades ribereñas del Paraná Inferior y Delta (ADR-007).
 */
export function evaluateSudestadaRisk(
  location: { latitude: number; longitude: number },
  hourlyWeather?: readonly HourlyWeatherPoint[],
  currentWeather?: Pick<
    CurrentWeather,
    'windSpeedKmh' | 'windGustsKmh' | 'windDirectionDeg'
  > | null,
  primaryStation?: HydrologyStationSnapshot | null,
  glofasRatioToMedian?: number | null,
): SudestadaMetrics {
  const empty: SudestadaMetrics = {
    active: false,
    severity: 'none',
    sustainedSeWindKmh: null,
    maxSeGustKmh: null,
    durationHoursNext24h: 0,
    dominantDirectionDeg: null,
    bonusPoints: 0,
  };

  if (!isLocationSudestadaExposed(location.latitude, location.longitude)) {
    return empty;
  }

  const next24 = (hourlyWeather ?? []).slice(0, 24);
  const samples: { wind: number; gust: number; dir: number }[] = [];

  for (const h of next24) {
    if (h.windDirectionDeg === null || h.windDirectionDeg === undefined) continue;
    samples.push({
      wind: h.windSpeedKmh ?? 0,
      gust: h.windGustsKmh ?? 0,
      dir: h.windDirectionDeg,
    });
  }

  if (
    samples.length === 0 &&
    currentWeather &&
    currentWeather.windDirectionDeg !== null &&
    currentWeather.windDirectionDeg !== undefined
  ) {
    samples.push({
      wind: currentWeather.windSpeedKmh ?? 0,
      gust: currentWeather.windGustsKmh ?? 0,
      dir: currentWeather.windDirectionDeg,
    });
  }

  if (samples.length === 0) {
    return empty;
  }

  const cfg = HYDROLOGY_V2_THRESHOLDS;
  let moderateHours = 0;
  let strongHours = 0;
  let maxSeWind = 0;
  let maxSeGust = 0;
  let dominantDir: number | null = null;
  let dominantIntensity = -1;

  for (const s of samples) {
    const isSeSector = s.dir >= cfg.sudestadaMinDeg && s.dir <= cfg.sudestadaMaxDeg;
    if (!isSeSector) continue;

    const isMod = s.wind >= cfg.sudestadaModerateWindKmh || s.gust >= cfg.sudestadaModerateGustKmh;
    const isStrong = s.wind >= cfg.sudestadaStrongWindKmh || s.gust >= cfg.sudestadaStrongGustKmh;

    if (isMod) {
      moderateHours += 1;
      if (s.wind > maxSeWind) maxSeWind = s.wind;
      if (s.gust > maxSeGust) maxSeGust = s.gust;
      const intensity = Math.max(s.wind, s.gust * 0.65);
      if (intensity > dominantIntensity) {
        dominantIntensity = intensity;
        dominantDir = Math.round(s.dir);
      }
    }
    if (isStrong) {
      strongHours += 1;
    }
  }

  let severity: SudestadaMetrics['severity'] = 'none';
  if (
    strongHours >= cfg.sudestadaStrongHours ||
    (moderateHours >= cfg.sudestadaStrongHours &&
      maxSeGust >= cfg.sudestadaStrongGustKmh &&
      maxSeWind >= 30)
  ) {
    severity = 'strong';
  } else if (moderateHours >= cfg.sudestadaModerateHours) {
    severity = 'moderate';
  }

  if (severity === 'none') {
    return empty;
  }

  const isHighStage =
    (primaryStation?.marginToAlertM !== null &&
      primaryStation?.marginToAlertM !== undefined &&
      primaryStation.marginToAlertM <= cfg.sudestadaHighStageMarginM) ||
    (primaryStation === null &&
      glofasRatioToMedian !== null &&
      glofasRatioToMedian !== undefined &&
      glofasRatioToMedian >= 1.8);

  const bonusPoints =
    severity === 'strong'
      ? isHighStage
        ? cfg.sudestadaBonusStrongHighStage
        : cfg.sudestadaBonusStrongLowStage
      : isHighStage
        ? cfg.sudestadaBonusModerateHighStage
        : cfg.sudestadaBonusModerateLowStage;

  return {
    active: true,
    severity,
    sustainedSeWindKmh: Math.round(maxSeWind * 10) / 10,
    maxSeGustKmh: maxSeGust > 0 ? Math.round(maxSeGust * 10) / 10 : null,
    durationHoursNext24h: moderateHours,
    dominantDirectionDeg: dominantDir,
    bonusPoints,
  };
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
 * Sub-índice Hidrométrico Real (0–100) sobre escala oficial INA/PNA + onda aguas arriba + sudestada (ADR-007).
 */
export function computeGaugeSubIndex(
  primaryStation: HydrologyStationSnapshot | null | undefined,
  corridorStations: readonly HydrologyStationSnapshot[] = [],
  sudestada: SudestadaMetrics | null = null,
): GaugeEvaluationResult {
  if (
    !primaryStation ||
    primaryStation.isStale ||
    primaryStation.alertLevelM === null ||
    primaryStation.evacuationLevelM === null
  ) {
    return {
      applicable: false,
      subIndex: null,
      factors: [],
    };
  }

  const cfg = HYDROLOGY_V2_THRESHOLDS;
  const heightM = primaryStation.heightM;
  const alertM = primaryStation.alertLevelM;
  const evacM = primaryStation.evacuationLevelM;
  const lowWaterM = primaryStation.lowWaterLevelM ?? 0;
  const approachStart = alertM - cfg.alertApproachMarginM;

  let baseScore: number;
  if (heightM < approachStart) {
    baseScore = lerpClamped(
      heightM,
      Math.min(lowWaterM, approachStart - 0.1),
      approachStart,
      0,
      24,
    );
  } else if (heightM < alertM) {
    baseScore = lerpClamped(heightM, approachStart, alertM, 25, 49);
  } else if (heightM < evacM) {
    baseScore = lerpClamped(heightM, alertM, evacM, 50, 74);
  } else {
    baseScore = lerpClamped(heightM, evacM, evacM + 0.6, 75, 100);
  }

  const marginText =
    primaryStation.marginToAlertM !== null
      ? primaryStation.marginToAlertM > 0
        ? `a ${formatHeightM(primaryStation.marginToAlertM)} del alerta`
        : primaryStation.marginToEvacuationM !== null && primaryStation.marginToEvacuationM <= 0
          ? `supera evacuación (${formatHeightM(evacM)})`
          : `supera alerta (${formatHeightM(alertM)})`
      : `alerta ${formatHeightM(alertM)}`;

  const factors: RiskFactor[] = [
    {
      id: 'hydrology-real-gauge',
      domain: 'hydrology',
      label: `Altura real en puerto ${primaryStation.name} (INA/PNA)`,
      valueFormatted: `${formatHeightM(heightM)} (${marginText})`,
      impact: scoreToRiskLevel(Math.round(baseScore)),
    },
  ];

  let bonus = 0;

  if (primaryStation.delta24hM !== null && primaryStation.delta24hM >= cfg.risingDelta24hM) {
    bonus += cfg.risingDeltaBonus;
    factors.push({
      id: 'hydrology-local-rising',
      domain: 'hydrology',
      label: `Ascenso local del río en 24 h (${primaryStation.name})`,
      valueFormatted: `${formatSignedDeltaM(primaryStation.delta24hM)} (+${cfg.risingDeltaBonus} pts)`,
      impact: 'moderate',
    });
  }

  const upstreamInAlert = corridorStations.filter(
    (s) =>
      s.role === 'upstream' &&
      !s.isStale &&
      (s.officialStatus === 'evacuation' ||
        (s.officialStatus === 'alert' && s.trend !== 'falling')),
  );

  if (upstreamInAlert.length >= cfg.upstreamAlertMinStations) {
    bonus += cfg.upstreamWaveBonus;
    const statusPriority = (status: HydrologyStationSnapshot['officialStatus']): number =>
      status === 'evacuation' ? 0 : 1;
    const prioritizedUpstream = [...upstreamInAlert].sort(
      (a, b) =>
        statusPriority(a.officialStatus) - statusPriority(b.officialStatus) ||
        b.corridorOrder - a.corridorOrder ||
        a.distanceKm - b.distanceKm,
    );
    const displayed = prioritizedUpstream.slice(0, 3).map((s) => s.name);
    const omittedCount = prioritizedUpstream.length - displayed.length;
    const namesSummary =
      omittedCount > 0 ? `${displayed.join(', ')} +${omittedCount} más` : displayed.join(', ');
    factors.push({
      id: 'hydrology-upstream-wave',
      domain: 'hydrology',
      label: `Onda de crecida aguas arriba en alerta/evacuación (${upstreamInAlert.length} puertos)`,
      valueFormatted: `${namesSummary} (+${cfg.upstreamWaveBonus} pts)`,
      impact: upstreamInAlert.some((s) => s.officialStatus === 'evacuation') ? 'high' : 'moderate',
    });
  }

  if (sudestada?.active && sudestada.bonusPoints > 0) {
    bonus += sudestada.bonusPoints;
    const cardinal = formatWindDirectionCardinal(sudestada.dominantDirectionDeg);
    factors.push({
      id: 'hydrology-sudestada',
      domain: 'sudestada',
      label: `Riesgo de represamiento por sudestada (${cardinal}, ${sudestada.durationHoursNext24h} h en 24 h)`,
      valueFormatted: `${formatNumberEsAr(sudestada.sustainedSeWindKmh, 0)} km/h${
        sudestada.maxSeGustKmh ? ` · ráf. ${formatNumberEsAr(sudestada.maxSeGustKmh, 0)} km/h` : ''
      } (+${sudestada.bonusPoints} pts)`,
      impact: sudestada.severity === 'strong' ? 'high' : 'moderate',
    });
  }

  const subIndex = clamp(Math.round(baseScore + bonus), 0, 100);
  return {
    applicable: true,
    subIndex,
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

function buildTopographicZones(
  primaryStation: HydrologyStationSnapshot | null,
  pluvialSubIndex: number | null,
  effectiveFluvialSubIndex: number | null,
  riverfrontScore: number,
  sudestada: SudestadaMetrics,
  rain24hMm: number | null,
): TopographicZoneRisk[] {
  if (!primaryStation || primaryStation.isStale) return [];

  const bluffScore = clamp(pluvialSubIndex ?? 0, 0, 100);
  const pluvialDominant =
    pluvialSubIndex !== null &&
    pluvialSubIndex >= 25 &&
    (effectiveFluvialSubIndex === null || pluvialSubIndex > effectiveFluvialSubIndex);
  const isRiverElevated =
    (primaryStation.marginToAlertM !== null &&
      primaryStation.marginToAlertM <= HYDROLOGY_V2_THRESHOLDS.alertApproachMarginM) ||
    sudestada.active;

  const islandsScore =
    pluvialDominant && !isRiverElevated
      ? clamp(Math.max(effectiveFluvialSubIndex ?? 0, Math.round(bluffScore * 0.7)), 0, 100)
      : clamp(
          riverfrontScore + (isRiverElevated ? HYDROLOGY_V2_THRESHOLDS.deltaIslandsExtraScore : 0),
          0,
          100,
        );

  return [
    {
      zone: 'bluff_urban',
      labelEs: 'Casco urbano (barranca)',
      elevationHintEs: '~20–30 m s.n.m.',
      level: scoreToRiskLevel(bluffScore),
      score: bluffScore,
      summaryEs: pluvialDominant
        ? `Riesgo dominado por lluvia intensa local (${formatPrecipitationMm(rain24hMm)} en 24 h): posibles anegamientos en calles, esquinas bajas y desagües urbanos.`
        : 'Protegido de crecidas fluviales directas; expuesto solo a lluvia intensa y desagües urbanos.',
    },
    {
      zone: 'riverfront_lowland',
      labelEs: 'Costanera, puerto y bajos ribereños',
      elevationHintEs: '~0–4 m s.n.m.',
      level: scoreToRiskLevel(riverfrontScore),
      score: riverfrontScore,
      summaryEs: pluvialDominant
        ? `Anegamiento principalmente por lluvia local (${formatPrecipitationMm(rain24hMm)}); nivel del río en ${primaryStation.name} (${formatHeightM(primaryStation.heightM)}) sin crecida crítica.`
        : `Responde a la altura en ${primaryStation.name} (${formatHeightM(primaryStation.heightM)})${
            sudestada.active ? ' amplificada por sudestada' : ''
          }.`,
    },
    {
      zone: 'delta_islands',
      labelEs: 'Islas del Delta y canales',
      elevationHintEs: '~0–3 m s.n.m.',
      level: scoreToRiskLevel(islandsScore),
      score: islandsScore,
      summaryEs:
        pluvialDominant && !isRiverElevated
          ? 'Sin crecida fluvial activa; posibles encharcamientos por lluvia intensa local.'
          : 'Máxima sensibilidad ante crecidas del Paraná, onda aguas arriba y represamiento por viento SE–S.',
    },
  ];
}

/**
 * Evaluación integrada del Modelo Hidrológico v2 (ADR-005 + ADR-007):
 * Prioriza altura real INA/PNA + sudestada + lluvia local, manteniendo GloFAS v4 como tendencia y fallback.
 */
export function evaluateFloodRisk(input: FloodRiskEvaluationInput): FloodRiskSnapshot {
  const pluvial = computePluvialSubIndex(input.precipitationSummary);
  const glofas = computeFluvialSubIndex(input.fluvialMetrics);
  const nearParanaCorridor = isLocationNearParanaCorridor(
    input.location.latitude,
    input.location.longitude,
  );
  const rawPrimaryStation = nearParanaCorridor ? (input.primaryStation ?? null) : null;
  const isPrimaryStationStale = Boolean(rawPrimaryStation && rawPrimaryStation.isStale);
  const effectivePrimaryStation =
    rawPrimaryStation && !rawPrimaryStation.isStale ? rawPrimaryStation : null;
  const corridorStations =
    nearParanaCorridor && input.corridorStations ? [...input.corridorStations] : [];

  const sudestada = evaluateSudestadaRisk(
    input.location,
    input.hourlyWeather,
    input.currentWeather,
    effectivePrimaryStation,
    input.fluvialMetrics?.ratioToMedian ?? null,
  );

  const gauge = computeGaugeSubIndex(effectivePrimaryStation, corridorStations, sudestada);

  let hydrologySource: FloodHydrologySource = 'pluvial_only';
  let effectiveFluvialSubIndex: number | null = null;
  const factors: RiskFactor[] = [];

  if (gauge.applicable && gauge.subIndex !== null) {
    hydrologySource = 'ina_real_gauge';
    effectiveFluvialSubIndex = gauge.subIndex;
    const pluvialDominant =
      pluvial.subIndex !== null && pluvial.subIndex >= 25 && pluvial.subIndex > gauge.subIndex;
    if (pluvialDominant) {
      factors.push(...pluvial.factors, ...gauge.factors);
    } else {
      factors.push(...gauge.factors, ...pluvial.factors);
    }
    // GloFAS se conserva como factor informativo de tendencia de cuenca
    const glofasPeakFactor = glofas.factors.find((f) => f.id === 'fluvial-peak-7d');
    if (glofasPeakFactor) {
      factors.push({
        ...glofasPeakFactor,
        id: 'fluvial-glofas-context',
        label: 'Tendencia de cuenca 7 d (referencia GloFAS 5 km)',
      });
    }
  } else if (glofas.applicable && glofas.subIndex !== null) {
    hydrologySource = 'glofas_fallback';
    effectiveFluvialSubIndex = clamp(glofas.subIndex + sudestada.bonusPoints, 0, 100);
    factors.push(...pluvial.factors, ...glofas.factors);
    if (sudestada.active && sudestada.bonusPoints > 0) {
      const cardinal = formatWindDirectionCardinal(sudestada.dominantDirectionDeg);
      factors.push({
        id: 'hydrology-sudestada',
        domain: 'sudestada',
        label: `Riesgo de represamiento por sudestada (${cardinal}, ${sudestada.durationHoursNext24h} h en 24 h)`,
        valueFormatted: `${formatNumberEsAr(sudestada.sustainedSeWindKmh, 0)} km/h (+${sudestada.bonusPoints} pts)`,
        impact: sudestada.severity === 'strong' ? 'high' : 'moderate',
      });
    }
  } else {
    hydrologySource = 'pluvial_only';
    factors.push(...pluvial.factors, ...glofas.factors);
  }

  let status: SnapshotStatus = 'ok';
  if (isPrimaryStationStale && rawPrimaryStation) {
    status = 'degraded';
    factors.push({
      id: 'hydrology-station-stale',
      domain: 'system',
      label: `Lectura hidrométrica de ${rawPrimaryStation.name} desactualizada (> 24 h); no se mezcla con el puntaje de respaldo GloFAS`,
      valueFormatted: 'Dato antiguo (> 24 h)',
      impact: 'moderate',
    });
  }
  if (input.fluvialUnavailableReason && hydrologySource !== 'ina_real_gauge') {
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
  if (pluvial.subIndex !== null && effectiveFluvialSubIndex !== null) {
    const primary = Math.max(pluvial.subIndex, effectiveFluvialSubIndex);
    const secondary = Math.min(pluvial.subIndex, effectiveFluvialSubIndex);
    const secondaryBonus =
      secondary >= FLOOD_RISK_THRESHOLDS.combinedSecondaryMinScore
        ? FLOOD_RISK_THRESHOLDS.combinedSecondaryWeight * secondary
        : 0;
    score = clamp(Math.round(primary + secondaryBonus), 0, 100);
  } else if (pluvial.subIndex !== null) {
    score = pluvial.subIndex;
  } else if (effectiveFluvialSubIndex !== null) {
    score = effectiveFluvialSubIndex;
  } else {
    status = 'degraded';
  }

  const topographicZones = buildTopographicZones(
    effectivePrimaryStation,
    pluvial.subIndex,
    effectiveFluvialSubIndex,
    score,
    sudestada,
    pluvial.metrics.rain24hMm,
  );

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
    fluvialSubIndex: effectiveFluvialSubIndex,
    gaugeSubIndex: gauge.subIndex,
    hydrologySource,
    fluvialApplicable: gauge.applicable || glofas.applicable,
    pluvialMetrics: pluvial.metrics,
    fluvialMetrics,
    primaryStation: rawPrimaryStation,
    corridorStations,
    sudestadaMetrics: sudestada,
    topographicZones,
    officialLinks: {
      ina: OFFICIAL_URLS.inaPortal,
      pna: OFFICIAL_URLS.pnaAlturas,
    },
    dischargeSeries: (input.dischargeSeries ?? []).slice(-21),
    factors,
    limitations: buildFloodLimitationsEs(nearParanaCorridor, effectivePrimaryStation?.name ?? null),
    disclaimer: LEGAL_DISCLAIMER_ES,
    status,
    attributions: input.attributions,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
  };
}
