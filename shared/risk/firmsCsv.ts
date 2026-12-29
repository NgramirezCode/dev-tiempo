import type {
  FireConfidence,
  FireHotspot,
  FireHotspotFeatureCollection,
} from '../schemas/wildfire.js';
import { parseFirmsUtcTimestamp } from './datetime.js';
import { bearingDegrees, haversineDistanceKm, roundCoordinate } from './geo.js';

function normalizeSatelliteName(raw: string): string {
  const token = raw.trim().toUpperCase();
  if (token === 'N' || token === 'SNPP' || token === 'S-NPP') return 'SNPP';
  if (token === 'N20' || token === '1' || token === 'NOAA-20' || token === 'NOAA20') {
    return 'NOAA-20';
  }
  if (token === 'N21' || token === '2' || token === 'NOAA-21' || token === 'NOAA21') {
    return 'NOAA-21';
  }
  if (token === 'T' || token === 'TERRA') return 'Terra';
  if (token === 'A' || token === 'AQUA') return 'Aqua';
  return token || 'VIIRS';
}

function normalizeConfidence(raw: string): FireConfidence {
  const token = raw.trim().toLowerCase();
  if (token === 'h' || token === 'high') return 'high';
  if (token === 'n' || token === 'nominal') return 'nominal';
  if (token === 'l' || token === 'low') return 'low';

  const numeric = Number(token);
  if (Number.isFinite(numeric)) {
    if (numeric >= 80) return 'high';
    if (numeric >= 30) return 'nominal';
    return 'low';
  }
  return 'low';
}

function parseOptionalNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw.trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * Parsea de forma segura un CSV oficial de NASA FIRMS Area API (VIIRS 14 columnas / MODIS)
 * sin dependencias externas. Devuelve array vacío si el CSV solo contiene cabecera.
 */
export function parseFirmsCsv(csvText: string): FireHotspot[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return [];
  }

  const headerLine = lines[0];
  if (!headerLine) return [];
  const headers = headerLine.split(',').map((h) => h.trim().toLowerCase());
  const indexOf = (name: string): number => headers.indexOf(name);

  const latIdx = indexOf('latitude');
  const lonIdx = indexOf('longitude');
  const dateIdx = indexOf('acq_date');
  const timeIdx = indexOf('acq_time');

  if (latIdx < 0 || lonIdx < 0 || dateIdx < 0 || timeIdx < 0) {
    return [];
  }

  const satIdx = indexOf('satellite');
  const instIdx = indexOf('instrument');
  const confIdx = indexOf('confidence');
  const frpIdx = indexOf('frp');
  const ti4Idx = indexOf('bright_ti4') >= 0 ? indexOf('bright_ti4') : indexOf('brightness');
  const dnIdx = indexOf('daynight');

  const results: FireHotspot[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    const cols = line.split(',');

    const latitude = parseOptionalNumber(cols[latIdx]);
    const longitude = parseOptionalNumber(cols[lonIdx]);
    const rawDate = cols[dateIdx]?.trim() ?? '';
    const rawTime = cols[timeIdx]?.trim() ?? '';

    if (
      latitude === null ||
      longitude === null ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      continue;
    }

    const acquiredAt = parseFirmsUtcTimestamp(rawDate, rawTime);
    if (!acquiredAt) continue;

    const acqTimePadded = rawTime.replace(/\D/g, '').padStart(4, '0');
    const satellite = normalizeSatelliteName(satIdx >= 0 ? (cols[satIdx] ?? '') : 'VIIRS');
    const instrument = (instIdx >= 0 ? cols[instIdx]?.trim() : '') || 'VIIRS';
    const confidence = normalizeConfidence(confIdx >= 0 ? (cols[confIdx] ?? '') : 'l');
    const frpRaw = frpIdx >= 0 ? parseOptionalNumber(cols[frpIdx]) : null;
    const frpMw = frpRaw !== null && frpRaw >= 0 ? frpRaw : null;
    const ti4Raw = ti4Idx >= 0 ? parseOptionalNumber(cols[ti4Idx]) : null;
    const brightTi4K = ti4Raw !== null && ti4Raw > 0 ? ti4Raw : null;
    const rawDn = (dnIdx >= 0 ? cols[dnIdx]?.trim().toUpperCase() : 'D') || 'D';
    const dayNight: 'D' | 'N' = rawDn === 'N' ? 'N' : 'D';

    const lat4 = roundCoordinate(latitude, 4).toFixed(4);
    const lon4 = roundCoordinate(longitude, 4).toFixed(4);
    const id = `${satellite}:${lat4}:${lon4}:${rawDate}:${acqTimePadded}`;

    results.push({
      id,
      latitude,
      longitude,
      acquiredAt,
      acqDate: rawDate,
      acqTime: acqTimePadded,
      satellite,
      instrument,
      confidence,
      frpMw,
      brightTi4K,
      dayNight,
    });
  }

  return deduplicateHotspots(results);
}

/**
 * Deduplica detecciones idénticas entre pasadas/fuentes (SNPP + NOAA-20).
 */
export function deduplicateHotspots(hotspots: readonly FireHotspot[]): FireHotspot[] {
  const byId = new Map<string, FireHotspot>();
  for (const hotspot of hotspots) {
    if (!byId.has(hotspot.id)) {
      byId.set(hotspot.id, hotspot);
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.acquiredAt.localeCompare(a.acquiredAt));
}

/**
 * Enriquece cada foco con distancia Haversine y rumbo desde la ubicación consultada.
 */
export function enrichHotspotsWithDistance(
  hotspots: readonly FireHotspot[],
  referenceLat: number,
  referenceLon: number,
): FireHotspot[] {
  return hotspots
    .map((h) => ({
      ...h,
      distanceKm: roundCoordinate(
        haversineDistanceKm(referenceLat, referenceLon, h.latitude, h.longitude),
        2,
      ),
      bearingDeg: Math.round(bearingDegrees(referenceLat, referenceLon, h.latitude, h.longitude)),
    }))
    .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
}

/**
 * Convierte focos normalizados a GeoJSON FeatureCollection compatible con MapLibre GL JS.
 */
export function hotspotsToGeoJson(hotspots: readonly FireHotspot[]): FireHotspotFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: hotspots.map((h) => ({
      type: 'Feature',
      id: h.id,
      geometry: {
        type: 'Point',
        coordinates: [h.longitude, h.latitude],
      },
      properties: {
        id: h.id,
        acquiredAt: h.acquiredAt,
        acqDate: h.acqDate,
        acqTime: h.acqTime,
        satellite: h.satellite,
        instrument: h.instrument,
        confidence: h.confidence,
        frpMw: h.frpMw,
        brightTi4K: h.brightTi4K,
        dayNight: h.dayNight,
        distanceKm: h.distanceKm ?? null,
        bearingDeg: h.bearingDeg ?? null,
      },
    })),
  };
}
