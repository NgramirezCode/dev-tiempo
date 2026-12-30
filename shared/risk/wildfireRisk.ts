import { WILDFIRE_RISK_THRESHOLDS } from '../constants/risk.js';
import { buildWildfireLimitationsEs, LEGAL_DISCLAIMER_ES } from '../constants/sources.js';
import type { DataAttribution, RiskFactor, SnapshotStatus } from '../schemas/common.js';
import type { WeatherSnapshot } from '../schemas/weather.js';
import type { FireHotspot, WildfireConfigStatus, WildfireSnapshot } from '../schemas/wildfire.js';
import { enrichHotspotsWithDistance } from './firmsCsv.js';
import { isLocationNearParanaCorridor } from './floodRisk.js';
import { clamp, classifyAirQuality, lerpClamped, scoreToRiskLevel } from './scoring.js';
import { formatDistanceKm, formatNumberEsAr, formatPm25 } from './units.js';

export interface WildfireWeatherInput {
  temperatureC: number | null;
  relativeHumidityPct: number | null;
  windSpeedKmh: number | null;
  windGustsKmh?: number | null;
  dryDaysCount?: number | null;
  last7dMm?: number | null;
  evaluatedAt?: string | null;
}

export interface WildfireSmokeInput {
  pm25: number | null;
  pm10: number | null;
  carbonMonoxide: number | null;
  usAqi: number | null;
}

export interface WildfireEvaluationInput {
  location: {
    latitude: number;
    longitude: number;
    isInPba: boolean;
  };
  weather?: WildfireWeatherInput | null;
  hotspots?: readonly FireHotspot[];
  firmsAvailable?: boolean;
  configStatus?: WildfireConfigStatus;
  firmsUnavailableReason?: string | null;
  smoke?: WildfireSmokeInput | null;
  attributions: DataAttribution[];
  generatedAt?: string;
}

export interface MeteorologicalSubIndexResult {
  subIndex: number | null;
  rule303030: WildfireSnapshot['rule303030'];
  dryDaysCount: number | null;
  factors: RiskFactor[];
}

/**
 * Selecciona la condición meteorológica co-ocurrente más desfavorable en las próximas 24 h
 * (nunca mezcla temperatura máxima de una hora seca con viento de un frente de lluvia posterior).
 */
export function selectWorstCooccurrentWildfireWeather(
  weather: WeatherSnapshot,
): WildfireWeatherInput {
  const cfg = WILDFIRE_RISK_THRESHOLDS.rule303030;
  const dryDaysCount = weather.precipitationSummary.daysWithoutSignificantRain;
  const last7dMm = weather.precipitationSummary.last7dMm;

  const currentIsWet =
    (weather.current.precipitationMm !== null &&
      weather.current.precipitationMm >= cfg.rainSuppressionMm) ||
    (weather.current.weatherCode !== null &&
      weather.current.weatherCode >= cfg.rainSuppressionMinWmoCode);

  const currentCandidate: WildfireWeatherInput = {
    temperatureC: weather.current.temperatureC,
    relativeHumidityPct: weather.current.relativeHumidityPct,
    windSpeedKmh: weather.current.windSpeedKmh,
    windGustsKmh: weather.current.windGustsKmh,
    dryDaysCount,
    last7dMm,
    evaluatedAt: weather.current.time,
  };

  let bestCandidate: WildfireWeatherInput | null = currentIsWet ? null : currentCandidate;
  let bestScore = bestCandidate
    ? (computeMeteorologicalSubIndex(bestCandidate).subIndex ?? -1)
    : -1;

  for (const h of weather.hourly.slice(0, 24)) {
    const isWetHour =
      (h.precipitationMm !== null && h.precipitationMm >= cfg.rainSuppressionMm) ||
      (h.weatherCode !== null && h.weatherCode >= cfg.rainSuppressionMinWmoCode);
    if (isWetHour) continue;

    // Solo usar humedad co-ocurrente de esa misma hora (o actual únicamente si el proveedor no trae RH horaria)
    const candidate: WildfireWeatherInput = {
      temperatureC: h.temperatureC,
      relativeHumidityPct: h.relativeHumidityPct ?? weather.current.relativeHumidityPct,
      windSpeedKmh: h.windSpeedKmh,
      windGustsKmh: h.windGustsKmh ?? null,
      dryDaysCount,
      last7dMm,
      evaluatedAt: h.time,
    };

    const evaluated = computeMeteorologicalSubIndex(candidate).subIndex ?? -1;
    if (bestCandidate === null || evaluated > bestScore) {
      bestScore = evaluated;
      bestCandidate = candidate;
    }
  }

  return bestCandidate ?? currentCandidate;
}

/**
 * Sub-índice Meteorológico: Regla 30-30-30 + déficit hídrico (docs/07 §3.1).
 */
export function computeMeteorologicalSubIndex(
  weather: WildfireWeatherInput | null | undefined,
): MeteorologicalSubIndexResult {
  if (!weather) {
    return {
      subIndex: null,
      rule303030: {
        temperatureC: null,
        humidityPct: null,
        windSpeedKmh: null,
        tempOver30: false,
        humidityUnder30: false,
        windOver30: false,
        conditionsMet: 0,
        evaluatedAt: null,
      },
      dryDaysCount: null,
      factors: [],
    };
  }

  const cfg = WILDFIRE_RISK_THRESHOLDS.rule303030;
  const temp = weather.temperatureC;
  const humidity = weather.relativeHumidityPct;
  const wind = weather.windSpeedKmh;
  const gusts = weather.windGustsKmh ?? null;
  const effectiveWind =
    wind !== null || gusts !== null
      ? Math.max(wind ?? 0, (gusts ?? 0) * cfg.gustEffectiveFactor)
      : null;

  if (temp === null && humidity === null && effectiveWind === null) {
    return {
      subIndex: null,
      rule303030: {
        temperatureC: null,
        humidityPct: null,
        windSpeedKmh: null,
        tempOver30: false,
        humidityUnder30: false,
        windOver30: false,
        conditionsMet: 0,
        evaluatedAt: weather.evaluatedAt ?? null,
      },
      dryDaysCount: weather.dryDaysCount ?? null,
      factors: [],
    };
  }

  const tempOver30 = temp !== null && temp > cfg.tempTriggerC;
  const humidityUnder30 = humidity !== null && humidity < cfg.humidityTriggerPct;
  const windOver30 = effectiveWind !== null && effectiveWind > cfg.windTriggerKmh;
  const conditionsMet = Number(tempOver30) + Number(humidityUnder30) + Number(windOver30);

  let sTemp = 0;
  if (temp !== null) {
    if (temp > cfg.tempTriggerC) {
      sTemp = cfg.componentTriggerMax;
    } else if (temp > cfg.tempLowC) {
      sTemp = lerpClamped(temp, cfg.tempLowC, cfg.tempTriggerC, 0, cfg.componentBaseMax);
    }
  }

  let sHumidity = 0;
  if (humidity !== null) {
    if (humidity < cfg.humidityTriggerPct) {
      sHumidity = cfg.componentTriggerMax;
    } else if (humidity < cfg.humidityHighPct) {
      sHumidity = lerpClamped(
        humidity,
        cfg.humidityHighPct,
        cfg.humidityTriggerPct,
        0,
        cfg.componentBaseMax,
      );
    }
  }

  let sWind = 0;
  if (effectiveWind !== null) {
    if (effectiveWind > cfg.windTriggerKmh) {
      sWind = cfg.componentTriggerMax;
    } else if (effectiveWind > cfg.windLowKmh) {
      sWind = lerpClamped(
        effectiveWind,
        cfg.windLowKmh,
        cfg.windTriggerKmh,
        0,
        cfg.componentBaseMax,
      );
    }
  }

  const dryDays = weather.dryDaysCount ?? null;
  const last7dMm = weather.last7dMm ?? null;
  let sDry = 0;
  let dryValueFormatted = '';
  if (dryDays !== null && dryDays >= cfg.dryDaysScores.severeMinDays) {
    sDry = cfg.dryDaysScores.severeScore;
    dryValueFormatted = `${dryDays} días secos`;
  } else if (
    (dryDays === null || dryDays >= cfg.dryDaysScores.moderateMinDays) &&
    last7dMm !== null &&
    last7dMm < cfg.dry7dTotalThresholdMm
  ) {
    sDry = cfg.dryDaysScores.severeScore;
    dryValueFormatted =
      dryDays !== null
        ? `${formatNumberEsAr(last7dMm, 1)} mm en 7 d (${dryDays} días secos)`
        : `${formatNumberEsAr(last7dMm, 1)} mm en 7 d`;
  } else if (dryDays !== null && dryDays >= cfg.dryDaysScores.highMinDays) {
    sDry = cfg.dryDaysScores.highScore;
    dryValueFormatted = `${dryDays} días secos`;
  } else if (dryDays !== null && dryDays >= cfg.dryDaysScores.moderateMinDays) {
    sDry = cfg.dryDaysScores.moderateScore;
    dryValueFormatted = `${dryDays} días secos`;
  } else if (dryDays !== null && last7dMm !== null && last7dMm < cfg.dry7dTotalThresholdMm) {
    // Llovió hace 0–2 días pero el acumulado de 7 d sigue muy bajo (< 5 mm): aporte moderado sin contradecir UI
    sDry = cfg.dryDaysScores.moderateScore;
    dryValueFormatted = `${formatNumberEsAr(last7dMm, 1)} mm en 7 d (${dryDays} días secos)`;
  }

  const rawTotal = Math.min(100, Math.round(sTemp + sHumidity + sWind + sDry));
  const subIndex =
    tempOver30 && humidityUnder30 && windOver30
      ? Math.max(cfg.fullRuleMinScore, rawTotal)
      : rawTotal;

  const factors: RiskFactor[] = [
    {
      id: 'wildfire-rule-303030',
      domain: 'meteorological',
      label: `Regla 30-30-30 (${conditionsMet}/3 condiciones activas)`,
      valueFormatted: `${temp !== null ? `${formatNumberEsAr(temp, 1)} °C` : '—'} · ${
        humidity !== null ? `${formatNumberEsAr(humidity, 0)} %` : '—'
      } · ${effectiveWind !== null ? `${formatNumberEsAr(effectiveWind, 0)} km/h` : '—'}`,
      impact: scoreToRiskLevel(subIndex),
    },
  ];

  if (sDry > 0) {
    factors.push({
      id: 'wildfire-dry-days',
      domain: 'meteorological',
      label: 'Déficit de lluvia reciente (< 2 mm/día)',
      valueFormatted: dryValueFormatted,
      impact: sDry >= 25 ? 'high' : 'moderate',
    });
  }

  return {
    subIndex,
    rule303030: {
      temperatureC: temp,
      humidityPct: humidity,
      windSpeedKmh: effectiveWind !== null ? Math.round(effectiveWind * 10) / 10 : null,
      tempOver30,
      humidityUnder30,
      windOver30,
      conditionsMet,
      evaluatedAt: weather.evaluatedAt ?? null,
    },
    dryDaysCount: dryDays,
    factors,
  };
}

export interface HotspotSubIndexResult {
  subIndex: number | null;
  enrichedHotspots: FireHotspot[];
  nearbyCounts: WildfireSnapshot['nearbyCounts'];
  factors: RiskFactor[];
}

/**
 * Sub-índice de Focos Activos Satelitales VIIRS (docs/07 §3.2).
 */
export function computeHotspotSubIndex(
  hotspots: readonly FireHotspot[],
  location: { latitude: number; longitude: number; isInPba: boolean },
  firmsAvailable: boolean,
): HotspotSubIndexResult {
  const enriched = enrichHotspotsWithDistance(hotspots, location.latitude, location.longitude);

  const cfg = WILDFIRE_RISK_THRESHOLDS.hotspots;
  let within15kmTotal = 0;
  let within15kmReliable = 0;
  let within50kmTotal = 0;
  let within50kmReliable = 0;
  let weight15 = 0;
  let weight50 = 0;
  let maxFrp15 = 0;

  for (const spot of enriched) {
    const dist = spot.distanceKm ?? Infinity;
    const weight = cfg.confidenceWeights[spot.confidence];
    const isReliable = spot.confidence === 'high' || spot.confidence === 'nominal';

    if (dist <= cfg.regionalRadiusKm) {
      within50kmTotal += 1;
      weight50 += weight;
      if (isReliable) within50kmReliable += 1;
    }
    if (dist <= cfg.nearRadiusKm) {
      within15kmTotal += 1;
      weight15 += weight;
      if (isReliable) within15kmReliable += 1;
      if (spot.frpMw !== null && spot.frpMw > maxFrp15) {
        maxFrp15 = spot.frpMw;
      }
    }
  }

  const nearestHotspotKm = enriched.length > 0 ? (enriched[0]?.distanceKm ?? null) : null;
  const nearbyCounts: WildfireSnapshot['nearbyCounts'] = {
    within15kmTotal,
    within15kmReliable,
    within50kmTotal,
    within50kmReliable,
    nearestHotspotKm,
  };

  if (!location.isInPba) {
    return {
      subIndex: null,
      enrichedHotspots: enriched,
      nearbyCounts,
      factors: [
        {
          id: 'hotspots-outside-pba',
          domain: 'system',
          label: 'Ubicación fuera del área monitoreada de PBA + Delta para NASA FIRMS',
          valueFormatted: 'Sin cobertura local',
          impact: 'low',
        },
      ],
    };
  }

  if (!firmsAvailable) {
    return {
      subIndex: null,
      enrichedHotspots: [],
      nearbyCounts: {
        within15kmTotal: 0,
        within15kmReliable: 0,
        within50kmTotal: 0,
        within50kmReliable: 0,
        nearestHotspotKm: null,
      },
      factors: [],
    };
  }

  let score = 0;
  if (weight15 > 0) {
    if (within15kmReliable === 0) {
      // Conjuntos exclusivamente de confianza baja (ej. acerías/industrias) nunca disparan Alto/Muy Alto (tope <= 35)
      score = Math.min(35, Math.max(cfg.nearLowOnlyScore, Math.round(24 + weight15 * 10)));
    } else if (
      weight15 >= cfg.nearVeryHighWeight ||
      (weight15 >= cfg.nearHighFrpWeight && maxFrp15 >= cfg.nearHighFrpMw)
    ) {
      const extra = Math.min(15, Math.round(Math.max(0, weight15 - 1) * 3));
      score = clamp(cfg.nearVeryHighBaseScore + extra, cfg.nearVeryHighBaseScore, 100);
    } else if (weight15 >= cfg.nearHighWeight) {
      score = cfg.nearHighScore;
    } else {
      score = cfg.nearLowOnlyScore;
    }
  } else if (weight50 > 0) {
    if (within50kmReliable === 0) {
      score = Math.min(
        35,
        weight50 >= cfg.regionalModerateWeight ? cfg.regionalModerateScore : cfg.regionalLightScore,
      );
    } else if (weight50 >= cfg.regionalVeryHeavyWeight) {
      score = cfg.regionalVeryHeavyScore;
    } else if (weight50 >= cfg.regionalHeavyWeight) {
      score = cfg.regionalHeavyScore;
    } else if (weight50 >= cfg.regionalModerateWeight) {
      score = cfg.regionalModerateScore;
    } else {
      score = cfg.regionalLightScore;
    }
  }

  const factors: RiskFactor[] = [];
  if (within15kmTotal > 0) {
    factors.push({
      id: 'hotspots-15km',
      domain: 'hotspots',
      label: `Focos satelitales VIIRS en radio de ${cfg.nearRadiusKm} km`,
      valueFormatted: `${within15kmTotal} total (${within15kmReliable} alta/nominal) · más cercano ${formatDistanceKm(nearestHotspotKm)}`,
      impact: scoreToRiskLevel(score),
    });
  } else if (within50kmTotal > 0) {
    factors.push({
      id: 'hotspots-50km',
      domain: 'hotspots',
      label: `Focos satelitales VIIRS entre ${cfg.nearRadiusKm} y ${cfg.regionalRadiusKm} km`,
      valueFormatted: `${within50kmTotal} total (${within50kmReliable} alta/nominal) · más cercano ${formatDistanceKm(nearestHotspotKm)}`,
      impact: scoreToRiskLevel(score),
    });
  } else {
    factors.push({
      id: 'hotspots-none',
      domain: 'hotspots',
      label: `Sin focos satelitales activos en un radio de ${cfg.regionalRadiusKm} km`,
      valueFormatted: '0 focos',
      impact: 'low',
    });
  }

  return {
    subIndex: score,
    enrichedHotspots: enriched,
    nearbyCounts,
    factors,
  };
}

/**
 * Sub-índice de Humo y Calidad del Aire (docs/07 §3.3).
 */
export function computeSmokeSubIndex(smoke: WildfireSmokeInput | null | undefined): {
  subIndex: number | null;
  factors: RiskFactor[];
} {
  if (!smoke) {
    return { subIndex: null, factors: [] };
  }

  const classified = classifyAirQuality(smoke.usAqi, smoke.pm25);
  if (classified.score === null) {
    return { subIndex: null, factors: [] };
  }

  return {
    subIndex: classified.score,
    factors: [
      {
        id: 'wildfire-smoke-aqi',
        domain: 'smoke',
        label: `Calidad del aire / humo (${classified.categoryLabelEs})`,
        valueFormatted: `US AQI ${smoke.usAqi !== null ? Math.round(smoke.usAqi) : '—'} · PM2.5 ${formatPm25(smoke.pm25)}`,
        impact: classified.category,
      },
    ],
  };
}

/**
 * Evaluación determinística combinada de riesgo de incendios y humo (docs/07 §3.4).
 */
export function evaluateWildfireRisk(input: WildfireEvaluationInput): WildfireSnapshot {
  const firmsAvailable = input.firmsAvailable ?? input.configStatus !== 'MISSING_CONFIG';
  const configStatus: WildfireConfigStatus = input.configStatus ?? 'OK';

  const meteo = computeMeteorologicalSubIndex(input.weather);
  const hotspotRes = computeHotspotSubIndex(input.hotspots ?? [], input.location, firmsAvailable);
  const smokeRes = computeSmokeSubIndex(input.smoke);

  const factors: RiskFactor[] = [...meteo.factors, ...hotspotRes.factors, ...smokeRes.factors];
  let status: SnapshotStatus = 'ok';

  if (configStatus === 'MISSING_CONFIG') {
    status = 'degraded';
    factors.push({
      id: 'firms-missing-config',
      domain: 'system',
      label:
        input.firmsUnavailableReason ??
        'Focos satelitales desactivados por falta de clave en el servidor; el riesgo refleja condiciones 30-30-30 y humo',
      valueFormatted: 'Sin clave',
      impact: 'low',
    });
  } else if (!firmsAvailable) {
    status = 'degraded';
    factors.push({
      id: 'firms-unavailable',
      domain: 'system',
      label:
        input.firmsUnavailableReason ?? 'Focos satelitales NASA FIRMS temporalmente no disponibles',
      valueFormatted: 'Degradado',
      impact: 'low',
    });
  }

  const availableScores = [meteo.subIndex, hotspotRes.subIndex, smokeRes.subIndex]
    .filter((v): v is number => v !== null)
    .sort((a, b) => b - a);

  let score = 0;
  if (availableScores.length >= 2) {
    const s1 = availableScores[0] ?? 0;
    const s2 = availableScores[1] ?? 0;
    const secondaryBonus =
      s2 >= WILDFIRE_RISK_THRESHOLDS.combinedSecondaryMinScore
        ? WILDFIRE_RISK_THRESHOLDS.combinedSecondaryWeight * s2
        : 0;
    score = clamp(Math.round(s1 + secondaryBonus), 0, 100);
  } else if (availableScores.length === 1) {
    score = availableScores[0] ?? 0;
    status = 'degraded';
  } else {
    status = 'degraded';
  }

  return {
    location: input.location,
    level: scoreToRiskLevel(score),
    score,
    configStatus,
    meteorologicalSubIndex: meteo.subIndex,
    hotspotSubIndex: hotspotRes.subIndex,
    smokeSubIndex: smokeRes.subIndex,
    rule303030: meteo.rule303030,
    dryDaysCount: meteo.dryDaysCount,
    nearbyCounts: hotspotRes.nearbyCounts,
    hotspots: hotspotRes.enrichedHotspots,
    smokeMetrics: input.smoke ?? null,
    factors,
    limitations: buildWildfireLimitationsEs(
      isLocationNearParanaCorridor(input.location.latitude, input.location.longitude),
    ),
    disclaimer: LEGAL_DISCLAIMER_ES,
    status,
    attributions: input.attributions,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
  };
}
