import { STORAGE_KEYS } from '@shared/constants/cache';
import {
  DEFAULT_LOCATION_DATA,
  MAX_CACHED_LOCATIONS,
  MAX_FAVORITE_LOCATIONS,
} from '@shared/constants/geography';
import { buildLocationCacheKey } from '@shared/risk/geo';
import type { LocationItem } from '@shared/schemas/location';
import type { LocationCacheEntry, UserPreferences } from '@shared/schemas/preferences';

const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'system',
  tempUnit: 'C',
  windUnit: 'kmh',
  activeLocationId: DEFAULT_LOCATION_DATA.id,
};

export const DEFAULT_LOCATION: LocationItem = { ...DEFAULT_LOCATION_DATA };

// Caché L1 en memoria para evitar lecturas/parseos redundantes de localStorage en el main thread
const memoryLocationCache = new Map<string, LocationCacheEntry>();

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

function isValidLocationCacheEntry(value: unknown): value is LocationCacheEntry {
  if (!isRecord(value)) return false;
  return (
    typeof value.cacheKey === 'string' &&
    value.cacheKey.length > 0 &&
    typeof value.savedAt === 'string' &&
    value.savedAt.length > 0
  );
}

function safeGetStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Almacenamiento lleno o restringido (modo privado); degradación silenciosa
  }
}

function safeRemoveStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Sin acción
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

function loadCacheIndex(): string[] {
  const raw = safeGetStorage(STORAGE_KEYS.cacheIndex);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

function saveCacheIndex(keys: string[]): void {
  safeSetStorage(STORAGE_KEYS.cacheIndex, JSON.stringify(keys));
}

export function loadLocationCache(latitude: number, longitude: number): LocationCacheEntry | null {
  const cacheKey = buildLocationCacheKey(latitude, longitude);
  const inMem = memoryLocationCache.get(cacheKey);
  if (inMem) return inMem;

  const raw = safeGetStorage(`${STORAGE_KEYS.cachePrefix}${cacheKey}`);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidLocationCacheEntry(parsed)) return null;
    memoryLocationCache.set(cacheKey, parsed);
    return parsed;
  } catch {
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

  memoryLocationCache.set(cacheKey, next);
  safeSetStorage(`${STORAGE_KEYS.cachePrefix}${cacheKey}`, JSON.stringify(next));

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
  saveCacheIndex(index);

  return next;
}

/**
 * Derecho de supresión instantáneo (Ley 25.326): elimina preferencias, favoritos y caché offline.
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
