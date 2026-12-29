import { ESTIMATED_ALERT_THRESHOLDS } from '../constants/risk.js';
import { OFFICIAL_URLS, SOURCE_CATALOG } from '../constants/sources.js';
import type { AirQualitySnapshot } from '../schemas/airQuality.js';
import type { AlertItem } from '../schemas/alerts.js';
import type { DataAttribution, RiskLevel } from '../schemas/common.js';
import type { FloodRiskSnapshot } from '../schemas/flood.js';
import type { WeatherSnapshot } from '../schemas/weather.js';
import type { WildfireSnapshot } from '../schemas/wildfire.js';
import { RISK_LEVEL_LABELS_ES, RISK_LEVEL_ORDER } from './scoring.js';
import {
  formatDistanceKm,
  formatHeightM,
  formatNumberEsAr,
  formatPm25,
  formatPrecipitationMm,
} from './units.js';

export interface EstimatedAlertsInput {
  locationId: string;
  weather?: WeatherSnapshot | null;
  airQuality?: AirQualitySnapshot | null;
  flood?: FloodRiskSnapshot | null;
  wildfire?: WildfireSnapshot | null;
  nowIso?: string;
}

function buildEstimatedAttribution(timestampIso: string): DataAttribution {
  const meta = SOURCE_CATALOG['estimated-rules'];
  return {
    sourceId: 'estimated-rules',
    sourceName: meta.sourceName,
    license: meta.license,
    licenseUrl: meta.licenseUrl,
    sourceUrl: meta.sourceUrl,
    fetchedAt: timestampIso,
    dataTimestamp: timestampIso,
    isFallback: false,
    isStale: false,
  };
}

const OFFICIAL_SMN_REFERENCE = {
  organism: 'SMN' as const,
  label: 'Consultar alertas oficiales vigentes en el SAT del SMN',
  url: OFFICIAL_URLS.smnAlerts,
};

const OFFICIAL_PNA_REFERENCE = {
  organism: 'PNA' as const,
  label: 'Consultar alturas oficiales en Prefectura Naval (PNA)',
  url: OFFICIAL_URLS.pnaAlturas,
};

const OFFICIAL_INA_REFERENCE = {
  organism: 'INA' as const,
  label: 'Consultar alertas hidrológicas en INA SIyAH',
  url: OFFICIAL_URLS.inaPortal,
};

/**
 * Generador determinístico y transparente de avisos estimados (docs/07-logica-de-riesgo.md §4).
 * Todos los ítems llevan `kind: 'estimated_advisory'` y nunca se presentan como alertas oficiales.
 */
export function generateEstimatedAlerts(input: EstimatedAlertsInput): AlertItem[] {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const attribution = buildEstimatedAttribution(nowIso);
  const alerts: AlertItem[] = [];
  const thresholds = ESTIMATED_ALERT_THRESHOLDS;

  if (input.weather) {
    const next24h = input.weather.hourly.slice(0, 24);
    const today = input.weather.daily[0];
    const effectiveUntil = next24h[next24h.length - 1]?.time ?? null;

    // Ráfagas estrictamente dentro de la ventana de 24 h (usa serie horaria cuando existe; nunca lee daily[1] completo)
    const hasHourlyGusts = next24h.some(
      (h) => h.windGustsKmh !== null && h.windGustsKmh !== undefined,
    );
    const maxGusts24h = hasHourlyGusts
      ? Math.max(
          input.weather.current.windGustsKmh ?? 0,
          ...next24h.map((h) => h.windGustsKmh ?? 0),
        )
      : Math.max(input.weather.current.windGustsKmh ?? 0, today?.windGustsMaxKmh ?? 0);

    // 1. Tormenta eléctrica / granizo (WMO 95, 96, 97, 99)
    const observedWmoCodes = [
      input.weather.current.weatherCode,
      ...next24h.map((h) => h.weatherCode),
      today?.weatherCode ?? null,
    ].filter((c): c is number => c !== null);

    const hasVeryHighStorm = observedWmoCodes.some((c) =>
      thresholds.thunderstormVeryHighWmoCodes.includes(c),
    );
    const hasHighStorm = observedWmoCodes.some((c) =>
      thresholds.thunderstormHighWmoCodes.includes(c),
    );
    const hasStorm = hasVeryHighStorm || hasHighStorm;
    const mergeModerateGustsIntoStorm =
      hasStorm &&
      maxGusts24h >= thresholds.windGustModerateKmh &&
      maxGusts24h < thresholds.windGustHighKmh;

    if (hasStorm) {
      const severity: RiskLevel = hasVeryHighStorm ? 'very_high' : 'high';
      const maxCode = Math.max(
        ...observedWmoCodes.filter(
          (c) =>
            thresholds.thunderstormHighWmoCodes.includes(c) ||
            thresholds.thunderstormVeryHighWmoCodes.includes(c),
        ),
      );
      const stormTriggers = [`Código meteorológico WMO ${maxCode} en ventana de 24 h`];
      if (mergeModerateGustsIntoStorm) {
        stormTriggers.push(
          `Ráfagas asociadas de hasta ${formatNumberEsAr(maxGusts24h, 0)} km/h en próximas 24 h`,
        );
      }

      alerts.push({
        id: `est-weather-storm-${input.locationId}`,
        domain: 'weather',
        severity,
        kind: 'estimated_advisory',
        title: hasVeryHighStorm
          ? 'Tormenta eléctrica fuerte o con granizo'
          : 'Probabilidad de tormenta eléctrica en próximas 24 h',
        summary: `El pronóstico señala actividad eléctrica (código WMO ${maxCode})${
          mergeModerateGustsIntoStorm
            ? ` acompañada de ráfagas de hasta ${formatNumberEsAr(maxGusts24h, 0)} km/h`
            : ''
        } para las próximas horas. Verificá avisos oficiales en el SMN.`,
        recommendations: [
          'Evitar actividades al aire libre y permanecer en lugares cerrados durante descargas eléctricas.',
          'Asegurar objetos sueltos en patios, balcones y embarcaciones.',
          'No circular por calles anegadas ni refugiarse bajo árboles aislados.',
        ],
        triggeredBy: stormTriggers,
        effectiveFrom: input.weather.current.time,
        effectiveUntil,
        locationId: input.locationId,
        officialReference: OFFICIAL_SMN_REFERENCE,
        officialReferences: [OFFICIAL_SMN_REFERENCE],
        attribution,
      });
    }

    // 2. Ráfagas fuertes en ventana de 24 h (independiente si no hay tormenta o si >= 80 km/h)
    if (
      maxGusts24h >= thresholds.windGustModerateKmh &&
      (!hasStorm || maxGusts24h >= thresholds.windGustHighKmh)
    ) {
      const severity: RiskLevel = maxGusts24h >= thresholds.windGustHighKmh ? 'high' : 'moderate';
      alerts.push({
        id: `est-weather-wind-${input.locationId}`,
        domain: 'weather',
        severity,
        kind: 'estimated_advisory',
        title: severity === 'high' ? 'Ráfagas muy fuertes de viento' : 'Ráfagas fuertes de viento',
        summary: `Se estiman ráfagas de hasta ${formatNumberEsAr(maxGusts24h, 0)} km/h en las próximas 24 h. Precaución en rutas, arbolado y zona costera.`,
        recommendations: [
          'Asegurar toldos, macetas, chapas y elementos livianos al aire libre.',
          'Extremar precaución al conducir en rutas abiertas (Ruta 9 / caminos rurales) y actividades náuticas.',
        ],
        triggeredBy: [
          `Ráfagas máximas estimadas de ${formatNumberEsAr(maxGusts24h, 0)} km/h (24 h)`,
        ],
        effectiveFrom: input.weather.current.time,
        effectiveUntil,
        locationId: input.locationId,
        officialReference: OFFICIAL_SMN_REFERENCE,
        officialReferences: [OFFICIAL_SMN_REFERENCE],
        attribution,
      });
    }

    // 3. Calor extremo (Tmax >= 35 °C o sensación térmica >= 38 °C; muy alto >= 40 °C o ST >= 43 °C)
    const maxTemp = Math.max(
      input.weather.current.temperatureC,
      today?.temperatureMaxC ?? -Infinity,
      ...next24h.map((h) => h.temperatureC ?? -Infinity),
    );
    const apparent = input.weather.current.apparentTemperatureC ?? -Infinity;

    if (maxTemp >= thresholds.heatHighTempC || apparent >= thresholds.heatHighApparentC) {
      const severity: RiskLevel =
        maxTemp >= thresholds.heatVeryHighTempC || apparent >= thresholds.heatVeryHighApparentC
          ? 'very_high'
          : 'high';
      alerts.push({
        id: `est-weather-heat-${input.locationId}`,
        domain: 'weather',
        severity,
        kind: 'estimated_advisory',
        title:
          severity === 'very_high' ? 'Calor extremo estimado' : 'Temperaturas elevadas estimadas',
        summary: `Temperatura máxima proyectada de ${formatNumberEsAr(maxTemp, 1)} °C${
          Number.isFinite(apparent)
            ? ` (sensación térmica actual ${formatNumberEsAr(apparent, 1)} °C)`
            : ''
        }.`,
        recommendations: [
          'Hidratarse con frecuencia aunque no se sienta sed y evitar exposición solar entre las 11 y las 17 h.',
          'Prestar especial atención a niños, personas mayores y mascotas.',
        ],
        triggeredBy: [
          maxTemp >= thresholds.heatHighTempC
            ? `Temperatura máxima prevista ${formatNumberEsAr(maxTemp, 1)} °C`
            : `Sensación térmica actual ${formatNumberEsAr(apparent, 1)} °C`,
        ],
        effectiveFrom: input.weather.current.time,
        effectiveUntil,
        locationId: input.locationId,
        officialReference: OFFICIAL_SMN_REFERENCE,
        officialReferences: [OFFICIAL_SMN_REFERENCE],
        attribution,
      });
    }

    // 4. Lluvia intensa en 24 h (si no existe ya un aviso de inundación de igual o mayor severidad)
    const rain24 = Math.max(
      input.weather.precipitationSummary.last24hMm ?? 0,
      input.weather.precipitationSummary.next24hMm ?? 0,
    );
    const floodAlreadyHigh =
      input.flood && (input.flood.level === 'high' || input.flood.level === 'very_high');
    if (rain24 >= thresholds.heavyRain24hHighMm && !floodAlreadyHigh) {
      const severity: RiskLevel =
        rain24 >= thresholds.heavyRain24hVeryHighMm ? 'very_high' : 'high';
      alerts.push({
        id: `est-weather-rain-${input.locationId}`,
        domain: 'weather',
        severity,
        kind: 'estimated_advisory',
        title: 'Lluvia acumulada intensa en 24 horas',
        summary: `Se estiman ${formatPrecipitationMm(rain24)} en una ventana de 24 horas, con posibilidad de anegamientos locales.`,
        recommendations: [
          'Verificar desagües y evitar transitar por zonas bajas o calles con agua acumulada.',
          'Consultar actualizaciones del SMN y Defensa Civil local.',
        ],
        triggeredBy: [`Precipitación en 24 h: ${formatPrecipitationMm(rain24)}`],
        effectiveFrom: input.weather.current.time,
        effectiveUntil,
        locationId: input.locationId,
        officialReference: OFFICIAL_SMN_REFERENCE,
        officialReferences: [OFFICIAL_SMN_REFERENCE],
        attribution,
      });
    }
  }

  // 5. Riesgo de inundación Alto / Muy Alto
  if (input.flood && (input.flood.level === 'high' || input.flood.level === 'very_high')) {
    const levelLabel = RISK_LEVEL_LABELS_ES[input.flood.level];
    const station = input.flood.primaryStation ?? null;
    const bluffZone = input.flood.topographicZones?.find((z) => z.zone === 'bluff_urban');
    const sudestadaActive = input.flood.sudestadaMetrics?.active === true;

    const summary = station
      ? `Puntaje ${input.flood.score}/100 · Puerto ${station.name}: ${formatHeightM(station.heightM)}${
          station.alertLevelM !== null ? ` (alerta ${formatHeightM(station.alertLevelM)})` : ''
        }${sudestadaActive ? ' + viento SE/S (sudestada)' : ''}.${
          bluffZone
            ? ` Casco urbano (barranca): ${RISK_LEVEL_LABELS_ES[bluffZone.level]}; impacto principal en costanera e islas.`
            : ''
        }`
      : `Puntaje determinístico ${input.flood.score}/100 combinando lluvias acumuladas y caudal fluvial GloFAS.`;

    alerts.push({
      id: `est-flood-${input.locationId}`,
      domain: 'flood',
      severity: input.flood.level,
      kind: 'estimated_advisory',
      title:
        station && bluffZone && bluffZone.level === 'low'
          ? `Riesgo ${levelLabel.toLowerCase()} estimado en zona ribereña e islas`
          : `Riesgo ${levelLabel.toLowerCase()} estimado de inundación`,
      summary,
      recommendations: [
        'Evitar circular por sectores ribereños, costanera baja, muelle, islas y caminos rurales anegados.',
        'Consultar altura oficial vigente en Prefectura Naval Argentina (PNA) e INA SIyAH y avisos de Defensa Civil.',
      ],
      triggeredBy:
        input.flood.factors.length > 0
          ? input.flood.factors.slice(0, 4).map((f) => `${f.label}: ${f.valueFormatted}`)
          : [`Nivel de riesgo de inundación: ${levelLabel}`],
      effectiveFrom: input.flood.generatedAt,
      effectiveUntil: null,
      locationId: input.locationId,
      officialReference: OFFICIAL_PNA_REFERENCE,
      officialReferences: [OFFICIAL_PNA_REFERENCE, OFFICIAL_INA_REFERENCE],
      attribution,
    });
  }

  // 6 y 7. Evaluar humo / aire degradado primero para evitar duplicar con aviso de incendio si es humo puro
  const usAqi = input.airQuality?.current.usAqi ?? input.wildfire?.smokeMetrics?.usAqi ?? null;
  const pm25 = input.airQuality?.current.pm25 ?? input.wildfire?.smokeMetrics?.pm25 ?? null;

  const isVeryHighSmoke =
    (usAqi !== null && usAqi >= thresholds.smokeVeryHighUsAqi) ||
    (pm25 !== null && pm25 >= thresholds.smokeVeryHighPm25);
  const isHighSmoke =
    (usAqi !== null && usAqi >= thresholds.smokeHighUsAqi) ||
    (pm25 !== null && pm25 >= thresholds.smokeHighPm25);
  const hasSmokeAlert = isVeryHighSmoke || isHighSmoke;

  // 6. Riesgo de incendio Alto / Muy Alto (omitir si fue disparado exclusivamente por humo y ya se emite aviso de aire)
  if (input.wildfire && (input.wildfire.level === 'high' || input.wildfire.level === 'very_high')) {
    const meteoSub = input.wildfire.meteorologicalSubIndex ?? 0;
    const hotspotSub = input.wildfire.hotspotSubIndex ?? 0;
    const smokeOnlyWildfire = hasSmokeAlert && meteoSub < 50 && hotspotSub < 50;

    if (!smokeOnlyWildfire) {
      const levelLabel = RISK_LEVEL_LABELS_ES[input.wildfire.level];
      const nearest = input.wildfire.nearbyCounts.nearestHotspotKm;
      alerts.push({
        id: `est-wildfire-${input.locationId}`,
        domain: 'wildfire',
        severity: input.wildfire.level,
        kind: 'estimated_advisory',
        title: hasSmokeAlert
          ? `Riesgo ${levelLabel.toLowerCase()} estimado de incendios`
          : `Riesgo ${levelLabel.toLowerCase()} estimado de incendios y humo`,
        summary: `Puntaje determinístico ${input.wildfire.score}/100${
          nearest !== null ? ` · foco satelital más cercano a ${formatDistanceKm(nearest)}` : ''
        }.`,
        recommendations: [
          'No realizar quemas de pastizales, podas ni fogatas al aire libre.',
          'Ante columnas de humo visibles o fuego descontrolado, comunicarse de inmediato con Bomberos (100).',
          'Precaución por posible reducción de visibilidad en rutas (Ruta 9 / accesos ribereños).',
        ],
        triggeredBy:
          input.wildfire.factors.length > 0
            ? input.wildfire.factors.slice(0, 3).map((f) => `${f.label}: ${f.valueFormatted}`)
            : [`Nivel de riesgo de incendio: ${levelLabel}`],
        effectiveFrom: input.wildfire.generatedAt,
        effectiveUntil: null,
        locationId: input.locationId,
        officialReference: OFFICIAL_SMN_REFERENCE,
        officialReferences: [OFFICIAL_SMN_REFERENCE],
        attribution,
      });
    }
  }

  // 7. Humo / Calidad del aire elevada (US AQI >= 101 o PM2.5 >= 35.5)
  if (hasSmokeAlert) {
    const severity: RiskLevel = isVeryHighSmoke ? 'very_high' : 'high';
    alerts.push({
      id: `est-air-quality-${input.locationId}`,
      domain: 'air_quality',
      severity,
      kind: 'estimated_advisory',
      title: isVeryHighSmoke
        ? 'Presencia intensa de humo / aire perjudicial'
        : 'Calidad del aire degradada (grupos sensibles)',
      summary: `Nivel estimado US AQI ${usAqi !== null ? Math.round(usAqi) : '—'} y PM2.5 ${formatPm25(pm25)} (modelo CAMS).`,
      recommendations: [
        'Reducir actividad física intensa al aire libre, especialmente en niños, adultos mayores y personas con asma o afecciones respiratorias.',
        'Mantener puertas y ventanas cerradas si se percibe olor a humo en exteriores.',
      ],
      triggeredBy: [
        `US AQI: ${usAqi !== null ? Math.round(usAqi) : '—'}`,
        `PM2.5: ${formatPm25(pm25)}`,
      ],
      effectiveFrom: input.airQuality?.current.time ?? nowIso,
      effectiveUntil: null,
      locationId: input.locationId,
      officialReference: OFFICIAL_SMN_REFERENCE,
      officialReferences: [OFFICIAL_SMN_REFERENCE],
      attribution,
    });
  }

  return alerts.sort((a, b) => RISK_LEVEL_ORDER[b.severity] - RISK_LEVEL_ORDER[a.severity]);
}
