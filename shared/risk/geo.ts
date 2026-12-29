import { COORD_CACHE_DECIMALS, MET_NORWAY_MAX_DECIMALS } from '../constants/cache.js';
import { EARTH_RADIUS_KM, PBA_BBOX } from '../constants/geography.js';

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

/**
 * Distancia ortodrómica en kilómetros entre dos coordenadas WGS84 usando Haversine.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const radLat1 = toRadians(lat1);
  const radLat2 = toRadians(lat2);

  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLon = Math.sin(dLon / 2);

  const a =
    sinHalfLat * sinHalfLat + Math.cos(radLat1) * Math.cos(radLat2) * sinHalfLon * sinHalfLon;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));

  return EARTH_RADIUS_KM * c;
}

/**
 * Rumbo inicial en grados [0, 360) desde el punto 1 hacia el punto 2.
 */
export function bearingDegrees(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const lambda = toRadians(lon2 - lon1);

  const y = Math.sin(lambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(lambda);

  return (toDegrees(Math.atan2(y, x)) + 360) % 360;
}

const COMPASS_8_ES = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'] as const;

export function bearingToCardinalEs(degrees: number | null | undefined): string {
  if (degrees === null || degrees === undefined || !Number.isFinite(degrees)) {
    return '—';
  }
  const normalized = ((degrees % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return COMPASS_8_ES[idx] ?? 'N';
}

/**
 * Verifica si las coordenadas caen dentro del bounding box oficial PBA + margen Delta.
 */
export function isInsidePbaBbox(latitude: number, longitude: number): boolean {
  return (
    longitude >= PBA_BBOX.west &&
    longitude <= PBA_BBOX.east &&
    latitude >= PBA_BBOX.south &&
    latitude <= PBA_BBOX.north
  );
}

/**
 * Redondeo seguro de coordenadas evitando -0.
 */
export function roundCoordinate(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Redondeo estándar a 2 decimales (~1,1 km) para caché CDN y privacidad en Open-Meteo / BFF.
 */
export function roundCoordsForCache(
  latitude: number,
  longitude: number,
): { latitude: number; longitude: number } {
  return {
    latitude: roundCoordinate(latitude, COORD_CACHE_DECIMALS),
    longitude: roundCoordinate(longitude, COORD_CACHE_DECIMALS),
  };
}

/**
 * Redondeo conforme a TOS de MET Norway (máximo 4 decimales).
 */
export function roundCoordsForMetNorway(
  latitude: number,
  longitude: number,
  decimals: number = MET_NORWAY_MAX_DECIMALS,
): { latitude: number; longitude: number } {
  const clampedDecimals = Math.min(Math.max(0, Math.floor(decimals)), MET_NORWAY_MAX_DECIMALS);
  return {
    latitude: roundCoordinate(latitude, clampedDecimals),
    longitude: roundCoordinate(longitude, clampedDecimals),
  };
}

export function buildLocationCacheKey(latitude: number, longitude: number): string {
  const rounded = roundCoordsForCache(latitude, longitude);
  return `${rounded.latitude.toFixed(COORD_CACHE_DECIMALS)},${rounded.longitude.toFixed(COORD_CACHE_DECIMALS)}`;
}
