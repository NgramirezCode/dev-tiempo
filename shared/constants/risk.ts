/**
 * Umbrales y coeficientes determinísticos del motor de riesgo (docs/07-logica-de-riesgo.md).
 * Centralizados aquí para eliminar valores mágicos en todo el repositorio.
 */

export const RISK_SCORE_THRESHOLDS = {
  moderateMin: 25,
  highMin: 50,
  veryHighMin: 75,
  maxScore: 100,
} as const;

export const FLOOD_RISK_THRESHOLDS = {
  rain24hPoints: [
    { value: 0, score: 0 },
    { value: 20, score: 25 },
    { value: 50, score: 50 },
    { value: 90, score: 75 },
    { value: 140, score: 100 },
  ],
  rain72hPoints: [
    { value: 0, score: 0 },
    { value: 40, score: 25 },
    { value: 90, score: 50 },
    { value: 150, score: 75 },
    { value: 220, score: 100 },
  ],
  antecedent7dBonuses: [
    { minMm: 150, bonus: 15 },
    { minMm: 100, bonus: 10 },
    { minMm: 70, bonus: 5 },
  ],
  dryGuardRain24hMm: 5,
  dryGuardRain72hMm: 10,
  dryGuardMaxScore: 35,
  fluvialMinBaselineP50M3s: 1.0,
  fluvialRatioPoints: [
    { value: 0, score: 0 },
    { value: 1.0, score: 12 },
    { value: 1.3, score: 25 },
    { value: 1.8, score: 50 },
    { value: 2.5, score: 75 },
    { value: 3.5, score: 100 },
  ],
  fluvialMaxFractionVeryHigh: 0.95,
  fluvialTrend3dThresholdPct: 15,
  fluvialTrendBonus: 5,
  fluvialEnsembleBonus: 5,
  combinedSecondaryWeight: 0.15,
  historicalBaselineDays: 365,
  forecastHorizonDays: 14,
  peakWindowDays: 7,
} as const;

export const WILDFIRE_RISK_THRESHOLDS = {
  rule303030: {
    tempLowC: 22,
    tempTriggerC: 30,
    humidityHighPct: 60,
    humidityTriggerPct: 30,
    windLowKmh: 12,
    windTriggerKmh: 30,
    gustEffectiveFactor: 0.7,
    componentBaseMax: 20,
    componentTriggerMax: 25,
    fullRuleMinScore: 75,
    significantRainMm: 2.0,
    dry7dTotalThresholdMm: 5.0,
    dryDaysScores: {
      severeMinDays: 7,
      severeScore: 25,
      highMinDays: 5,
      highScore: 15,
      moderateMinDays: 3,
      moderateScore: 8,
    },
  },
  hotspots: {
    nearRadiusKm: 15,
    regionalRadiusKm: 50,
    confidenceWeights: {
      high: 1.0,
      nominal: 0.75,
      low: 0.2,
    },
    nearVeryHighWeight: 2.5,
    nearHighFrpWeight: 1.0,
    nearHighFrpMw: 50,
    nearHighWeight: 0.75,
    nearLowOnlyScore: 28,
    nearHighScore: 62,
    nearVeryHighBaseScore: 85,
    regionalVeryHeavyWeight: 10.0,
    regionalVeryHeavyScore: 68,
    regionalHeavyWeight: 3.0,
    regionalHeavyScore: 54,
    regionalModerateWeight: 1.0,
    regionalModerateScore: 32,
    regionalLightScore: 15,
  },
  smoke: {
    // Puntos de corte US EPA AQI (revisión PM2.5 vigente desde mayo 2024)
    usAqiPoints: [
      { value: 0, score: 0 },
      { value: 50, score: 24 },
      { value: 51, score: 25 },
      { value: 100, score: 49 },
      { value: 101, score: 50 },
      { value: 150, score: 74 },
      { value: 151, score: 75 },
      { value: 250, score: 100 },
    ],
    pm25Points: [
      { value: 0, score: 0 },
      { value: 9.0, score: 24 },
      { value: 9.1, score: 25 },
      { value: 35.4, score: 49 },
      { value: 35.5, score: 50 },
      { value: 55.4, score: 74 },
      { value: 55.5, score: 75 },
      { value: 150.4, score: 100 },
    ],
  },
  combinedSecondaryWeight: 0.15,
} as const;

export const ESTIMATED_ALERT_THRESHOLDS = {
  thunderstormHighWmoCodes: [95, 96] as readonly number[],
  thunderstormVeryHighWmoCodes: [97, 99] as readonly number[],
  windGustModerateKmh: 60,
  windGustHighKmh: 80,
  heatHighTempC: 35,
  heatHighApparentC: 38,
  heatVeryHighTempC: 40,
  heavyRain24hHighMm: 50,
  heavyRain24hVeryHighMm: 90,
  smokeHighUsAqi: 101,
  smokeVeryHighUsAqi: 151,
  smokeHighPm25: 35.5,
  smokeVeryHighPm25: 55.5,
} as const;
