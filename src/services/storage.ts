import { STORAGE_KEYS } from '@shared/constants/cache';
import {
  DEFAULT_LOCATION_DATA,
  MAX_CACHED_LOCATIONS,
  MAX_FAVORITE_LOCATIONS,
} from '@shared/constants/geography';
import { buildLocationCacheKey } from '@shared/risk/geo';
import { LocationItemSchema, type LocationItem } from '@shared/schemas/location';
import {
  LocationCacheEntrySchema,
  UserPreferencesSchema,
  type LocationCacheEntry,
  type UserPreferences,
} from '@shared/schemas/preferences';
import { z } from 'zod';

const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'system',
  tempUnit: 'C',
  windUnit: 'kmh',
  activeLocationId: DEFAULT_LOCATION_DATA.id,
};

export const DEFAULT_LOCATION: LocationItem = LocationItemSchema.parse(DEFAULT_LOCATION_DATA);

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
    const parsed = UserPreferencesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_PREFERENCES;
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
    const parsed = z.array(LocationItemSchema).safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.length === 0) {
      return [DEFAULT_LOCATION];
    }
    const hasDefault = parsed.data.some((loc) => loc.id === DEFAULT_LOCATION.id);
    const list = hasDefault ? parsed.data : [DEFAULT_LOCATION, ...parsed.data];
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
    const parsed = z.array(z.string()).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function saveCacheIndex(keys: string[]): void {
  safeSetStorage(STORAGE_KEYS.cacheIndex, JSON.stringify(keys));
}

export function loadLocationCache(latitude: number, longitude: number): LocationCacheEntry | null {
  const cacheKey = buildLocationCacheKey(latitude, longitude);
  const raw = safeGetStorage(`${STORAGE_KEYS.cachePrefix}${cacheKey}`);
  if (!raw) return null;
  try {
    const parsed = LocationCacheEntrySchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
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
  const existing = loadLocationCache(latitude, longitude);
  const next: LocationCacheEntry = {
    cacheKey,
    savedAt: new Date().toISOString(),
    weather: partial.weather !== undefined ? partial.weather : (existing?.weather ?? null),
    airQuality:
      partial.airQuality !== undefined ? partial.airQuality : (existing?.airQuality ?? null),
    flood: partial.flood !== undefined ? partial.flood : (existing?.flood ?? null),
    wildfire: partial.wildfire !== undefined ? partial.wildfire : (existing?.wildfire ?? null),
  };

  safeSetStorage(`${STORAGE_KEYS.cachePrefix}${cacheKey}`, JSON.stringify(next));

  // Política LRU: máximo 10 ubicaciones guardadas en caché local
  const index = loadCacheIndex().filter((k) => k !== cacheKey);
  index.unshift(cacheKey);
  while (index.length > MAX_CACHED_LOCATIONS) {
    const evicted = index.pop();
    if (evicted) {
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
