import { STORAGE_KEYS } from '@shared/constants/cache';
import {
  DEFAULT_LOCATION_DATA,
  MAX_CACHED_LOCATIONS,
  MAX_FAVORITE_LOCATIONS,
} from '@shared/constants/geography';
import { buildLocationCacheKey } from '@shared/risk/geo';
import type { LocationItem } from '@shared/schemas/location';
import type { LocationCacheEntry, UserPreferences } from '@shared/schemas/preferences';
import {
  isAirQualitySnapshot,
  isFloodRiskSnapshot,
  isWeatherSnapshot,
  isWildfireSnapshot,
} from './apiClient';

const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'system',
  tempUnit: 'C',
  windUnit: 'kmh',
  activeLocationId: DEFAULT_LOCATION_DATA.id,
};

export const DEFAULT_LOCATION: LocationItem = { ...DEFAULT_LOCATION_DATA };

const STORAGE_NAMESPACE_PREFIX = 'alertaclima:';

// Caché L1 en memoria para evitar lecturas/parseos redundantes de localStorage en el main thread
const memoryLocationCache = new Map<string, LocationCacheEntry>();

/** Reinicia la caché L1 en RAM (exclusivo para pruebas unitarias determinísticas). */
export function resetStorageMemoryCache(): void {
  memoryLocationCache.clear();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidTheme(v: unknown): v is UserPreferences['theme'] {
  return v === 'system' || v === 'light' || v === 'dark';
}

function isValidTempUnit(v: unknown): v is UserPreferences['tempUnit'] {
  return v === 'C' || v === 'F';
}

function isValidWindUnit(v: unknown): v is UserPreferences['windUnit'] {
  return v === 'kmh' || v === 'ms';
}

function isValidLocationItem(value: unknown): value is LocationItem {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.name === 'string' &&
    value.name.length > 0 &&
    typeof value.admin1 === 'string' &&
    value.admin1.length > 0 &&
    typeof value.latitude === 'number' &&
    Number.isFinite(value.latitude) &&
    value.latitude >= -90 &&
    value.latitude <= 90 &&
    typeof value.longitude === 'number' &&
    Number.isFinite(value.longitude) &&
    value.longitude >= -180 &&
    value.longitude <= 180 &&
    typeof value.isInPba === 'boolean'
  );
}

/**
 * Valida y sanea estructuralmente una entrada cacheada de `localStorage`,
 * descartando cualquier dominio corrupto o incompatible con el contrato vigente.
 */
function sanitizeLocationCacheEntry(value: unknown): LocationCacheEntry | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.cacheKey !== 'string' ||
    value.cacheKey.length === 0 ||
    typeof value.savedAt !== 'string' ||
    value.savedAt.length === 0 ||
    Number.isNaN(Date.parse(value.savedAt))
  ) {
    return null;
  }

  const weather = isWeatherSnapshot(value.weather) ? value.weather : null;
  const airQuality = isAirQualitySnapshot(value.airQuality) ? value.airQuality : null;
  const flood = isFloodRiskSnapshot(value.flood) ? value.flood : null;
  const wildfire = isWildfireSnapshot(value.wildfire) ? value.wildfire : null;

  if (!weather && !airQuality && !flood && !wildfire) {
    return null;
  }

  return {
    cacheKey: value.cacheKey,
    savedAt: value.savedAt,
    weather,
    airQuality,
    flood,
    wildfire,
  };
}

function safeGetStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeRemoveStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Sin acción
  }
}

function loadCacheIndex(): string[] {
  const raw = safeGetStorage(STORAGE_KEYS.cacheIndex);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

function saveCacheIndexRaw(keys: string[]): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEYS.cacheIndex, JSON.stringify(keys));
    return true;
  } catch {
    return false;
  }
}

/**
 * Escribe en `localStorage` con evicción LRU progresiva ante `QuotaExceededError`,
 * liberando snapshots antiguos antes de desistir.
 */
function safeSetStorage(key: string, value: string, protectCacheKey?: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    // Intentar liberar espacio evictando entradas LRU más antiguas del índice
    const index = loadCacheIndex();
    let evictedAny = false;
    while (index.length > 0) {
      const oldest = index.pop();
      if (!oldest) break;
      if (oldest === protectCacheKey) {
        continue;
      }
      evictedAny = true;
      memoryLocationCache.delete(oldest);
      safeRemoveStorage(`${STORAGE_KEYS.cachePrefix}${oldest}`);
      try {
        window.localStorage.setItem(key, value);
        saveCacheIndexRaw(index);
        return true;
      } catch {
        // Continuar evictando entradas más antiguas
      }
    }

    if (evictedAny) {
      saveCacheIndexRaw(index);
    }
    return false;
  }
}

export function loadPreferences(): UserPreferences {
  const raw = safeGetStorage(STORAGE_KEYS.preferences);
  if (!raw) return DEFAULT_PREFERENCES;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return DEFAULT_PREFERENCES;
    return {
      theme: isValidTheme(parsed.theme) ? parsed.theme : DEFAULT_PREFERENCES.theme,
      tempUnit: isValidTempUnit(parsed.tempUnit) ? parsed.tempUnit : DEFAULT_PREFERENCES.tempUnit,
      windUnit: isValidWindUnit(parsed.windUnit) ? parsed.windUnit : DEFAULT_PREFERENCES.windUnit,
      activeLocationId:
        typeof parsed.activeLocationId === 'string' && parsed.activeLocationId.length > 0
          ? parsed.activeLocationId
          : DEFAULT_PREFERENCES.activeLocationId,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  safeSetStorage(STORAGE_KEYS.preferences, JSON.stringify(prefs));
}

export function loadFavorites(): LocationItem[] {
  const raw = safeGetStorage(STORAGE_KEYS.favorites);
  if (!raw) return [DEFAULT_LOCATION];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [DEFAULT_LOCATION];
    const valid = parsed.filter(isValidLocationItem);
    if (valid.length === 0) return [DEFAULT_LOCATION];
    const hasDefault = valid.some((loc) => loc.id === DEFAULT_LOCATION.id);
    const list = hasDefault ? valid : [DEFAULT_LOCATION, ...valid];
    return list.slice(0, MAX_FAVORITE_LOCATIONS);
  } catch {
    return [DEFAULT_LOCATION];
  }
}

export function saveFavorites(favorites: LocationItem[]): void {
  const clamped = favorites.slice(0, MAX_FAVORITE_LOCATIONS);
  safeSetStorage(STORAGE_KEYS.favorites, JSON.stringify(clamped));
}

export function loadLastLocation(): LocationItem | null {
  const raw = safeGetStorage(STORAGE_KEYS.lastLocation);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidLocationItem(parsed)) {
      safeRemoveStorage(STORAGE_KEYS.lastLocation);
      return null;
    }
    return parsed;
  } catch {
    safeRemoveStorage(STORAGE_KEYS.lastLocation);
    return null;
  }
}

export function saveLastLocation(location: LocationItem): void {
  safeSetStorage(STORAGE_KEYS.lastLocation, JSON.stringify(location));
}

export function loadLocationCache(latitude: number, longitude: number): LocationCacheEntry | null {
  const cacheKey = buildLocationCacheKey(latitude, longitude);
  const inMem = memoryLocationCache.get(cacheKey);
  if (inMem) return inMem;

  const storageKey = `${STORAGE_KEYS.cachePrefix}${cacheKey}`;
  const raw = safeGetStorage(storageKey);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    const sanitized = sanitizeLocationCacheEntry(parsed);
    if (!sanitized) {
      safeRemoveStorage(storageKey);
      return null;
    }
    memoryLocationCache.set(cacheKey, sanitized);
    return sanitized;
  } catch {
    safeRemoveStorage(storageKey);
    return null;
  }
}

export function saveLocationCache(
  latitude: number,
  longitude: number,
  partial: Partial<Omit<LocationCacheEntry, 'cacheKey' | 'savedAt'>>,
): LocationCacheEntry {
  const cacheKey = buildLocationCacheKey(latitude, longitude);
  const existing = memoryLocationCache.get(cacheKey) ?? loadLocationCache(latitude, longitude);
  const next: LocationCacheEntry = {
    cacheKey,
    savedAt: new Date().toISOString(),
    weather: partial.weather !== undefined ? partial.weather : (existing?.weather ?? null),
    airQuality:
      partial.airQuality !== undefined ? partial.airQuality : (existing?.airQuality ?? null),
    flood: partial.flood !== undefined ? partial.flood : (existing?.flood ?? null),
    wildfire: partial.wildfire !== undefined ? partial.wildfire : (existing?.wildfire ?? null),
  };

  const persisted = safeSetStorage(
    `${STORAGE_KEYS.cachePrefix}${cacheKey}`,
    JSON.stringify(next),
    cacheKey,
  );
  memoryLocationCache.set(cacheKey, next);

  if (persisted) {
    // Política LRU: máximo 10 ubicaciones guardadas en caché local
    const index = loadCacheIndex().filter((k) => k !== cacheKey);
    index.unshift(cacheKey);
    while (index.length > MAX_CACHED_LOCATIONS) {
      const evicted = index.pop();
      if (evicted) {
        memoryLocationCache.delete(evicted);
        safeRemoveStorage(`${STORAGE_KEYS.cachePrefix}${evicted}`);
      }
    }
    saveCacheIndexRaw(index);
  }

  return next;
}

/**
 * Derecho de supresión instantáneo (Ley 25.326): elimina preferencias, favoritos, última ubicación
 * y cualquier clave `alertaclima:*` (incluyendo huérfanas fuera de índice) + Cache Storage.
 */
export async function clearAllLocalData(): Promise<void> {
  memoryLocationCache.clear();
  const index = loadCacheIndex();
  for (const cacheKey of index) {
    safeRemoveStorage(`${STORAGE_KEYS.cachePrefix}${cacheKey}`);
  }
  safeRemoveStorage(STORAGE_KEYS.cacheIndex);
  safeRemoveStorage(STORAGE_KEYS.preferences);
  safeRemoveStorage(STORAGE_KEYS.favorites);
  safeRemoveStorage(STORAGE_KEYS.lastLocation);

  // Barrido completo por prefijo `alertaclima:` para eliminar claves huérfanas si el índice se corrompió
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_NAMESPACE_PREFIX)) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Sin acción si localStorage no permite iteración
  }

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const names = await window.caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith('alertaclima-'))
          .map((name) => window.caches.delete(name)),
      );
    } catch {
      // Sin acción si Cache Storage no está accesible
    }
  }
}
