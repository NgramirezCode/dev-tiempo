import { RISK_SCORE_THRESHOLDS, WILDFIRE_RISK_THRESHOLDS } from '../constants/risk.js';
import type { RiskLevel } from '../schemas/common.js';

export interface ScorePoint {
  readonly value: number;
  readonly score: number;
}

export const RISK_LEVEL_ORDER: Record<RiskLevel, number> = {
  low: 0,
  moderate: 1,
  high: 2,
  very_high: 3,
};

export const RISK_LEVEL_LABELS_ES: Record<RiskLevel, string> = {
  low: 'Bajo',
  moderate: 'Moderado',
  high: 'Alto',
  very_high: 'Muy Alto',
};

export const AIR_QUALITY_LABELS_ES: Record<RiskLevel, string> = {
  low: 'Buena',
  moderate: 'Moderada',
  high: 'Dañina (grupos sensibles)',
  very_high: 'Perjudicial / Humo intenso',
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerpClamped(
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number,
): number {
  if (inMax === inMin) return outMax;
  const ratio = clamp((value - inMin) / (inMax - inMin), 0, 1);
  return outMin + ratio * (outMax - outMin);
}

/**
 * Interpolación lineal por tramos sobre puntos crecientes de `value`.
 */
export function piecewiseLinearScore(value: number, points: readonly ScorePoint[]): number {
  if (points.length === 0) return 0;
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return 0;
  if (value <= first.value) return first.score;
  if (value >= last.value) return last.score;

  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    if (p0 && p1 && value >= p0.value && value <= p1.value) {
      return lerpClamped(value, p0.value, p1.value, p0.score, p1.score);
    }
  }

  return last.score;
}

/**
 * Escala determinística unificada de 4 niveles (docs/07-logica-de-riesgo.md §1).
 */
export function scoreToRiskLevel(score: number): RiskLevel {
  if (score >= RISK_SCORE_THRESHOLDS.veryHighMin) return 'very_high';
  if (score >= RISK_SCORE_THRESHOLDS.highMin) return 'high';
  if (score >= RISK_SCORE_THRESHOLDS.moderateMin) return 'moderate';
  return 'low';
}

/**
 * Calcula percentil (0..100) con interpolación lineal sobre valores finitos positivos o cero.
 */
export function computePercentile(values: readonly number[], percentile: number): number | null {
  const valid = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  if (valid.length === 1) return valid[0] ?? null;

  const clampedP = clamp(percentile, 0, 100) / 100;
  const rank = clampedP * (valid.length - 1);
  const lowerIdx = Math.floor(rank);
  const upperIdx = Math.ceil(rank);
  const lowerVal = valid[lowerIdx] ?? 0;
  const upperVal = valid[upperIdx] ?? lowerVal;

  if (lowerIdx === upperIdx) return lowerVal;
  return lowerVal + (upperVal - lowerVal) * (rank - lowerIdx);
}

/**
 * Clasificación unificada de calidad del aire / humo (US EPA AQI + PM2.5 rev. mayo 2024).
 */
export function classifyAirQuality(
  usAqi: number | null | undefined,
  pm25: number | null | undefined,
): {
  score: number | null;
  category: RiskLevel;
  categoryLabelEs: string;
} {
  const scores: number[] = [];

  if (usAqi !== null && usAqi !== undefined && Number.isFinite(usAqi)) {
    scores.push(
      Math.round(
        piecewiseLinearScore(Math.max(0, usAqi), WILDFIRE_RISK_THRESHOLDS.smoke.usAqiPoints),
      ),
    );
  }
  if (pm25 !== null && pm25 !== undefined && Number.isFinite(pm25)) {
    scores.push(
      Math.round(
        piecewiseLinearScore(Math.max(0, pm25), WILDFIRE_RISK_THRESHOLDS.smoke.pm25Points),
      ),
    );
  }

  if (scores.length === 0) {
    return {
      score: null,
      category: 'low',
      categoryLabelEs: 'Sin dato',
    };
  }

  const maxScore = clamp(Math.max(...scores), 0, 100);
  const category = scoreToRiskLevel(maxScore);
  return {
    score: maxScore,
    category,
    categoryLabelEs: AIR_QUALITY_LABELS_ES[category],
  };
}
