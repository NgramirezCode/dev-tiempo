export interface CachePolicy {
  readonly sMaxAgeSeconds: number;
  readonly staleWhileRevalidateSeconds: number;
}

/**
 * Políticas de caché Edge CDN por dominio (ADR-002 y docs/03-arquitectura.md).
 */
export const CACHE_POLICIES = {
  weather: {
    sMaxAgeSeconds: 900, // 15 minutos
    staleWhileRevalidateSeconds: 1800, // 30 minutos
  },
  airQuality: {
    sMaxAgeSeconds: 1800, // 30 minutos
    staleWhileRevalidateSeconds: 3600, // 60 minutos
  },
  flood: {
    sMaxAgeSeconds: 10800, // 3 horas
    staleWhileRevalidateSeconds: 43200, // 12 horas
  },
  hydrology: {
    sMaxAgeSeconds: 1800, // 30 minutos (consumo ético INA <= 2 req/h)
    staleWhileRevalidateSeconds: 7200, // 2 horas respaldo SWR
  },
  wildfire: {
    sMaxAgeSeconds: 1200, // 20 minutos
    staleWhileRevalidateSeconds: 7200, // 2 horas
  },
  geocode: {
    sMaxAgeSeconds: 86400, // 24 horas
    staleWhileRevalidateSeconds: 0,
  },
} as const satisfies Record<string, CachePolicy>;

export const COORD_CACHE_DECIMALS = 2;
export const MET_NORWAY_MAX_DECIMALS = 4;

/** Timeout por defecto para solicitudes HTTP upstream desde el BFF (en ms). */
export const DEFAULT_UPSTREAM_TIMEOUT_MS = 6000;
export const DEFAULT_INA_TIMEOUT_MS = 4500;
export const MAX_UPSTREAM_RETRIES = 2;
export const INITIAL_RETRY_BACKOFF_MS = 350;

/** Ventana en la que el caché local se muestra de inmediato mientras refresca en segundo plano. */
export const CLIENT_SOFT_FRESH_MS = 2 * 60 * 60 * 1000; // 2 horas
export const MANUAL_REFRESH_COOLDOWN_MS = 5000;

export const STORAGE_KEYS = {
  preferences: 'alertaclima:v1:preferences',
  favorites: 'alertaclima:v1:favorites',
  lastLocation: 'alertaclima:v1:last-location',
  cacheIndex: 'alertaclima:v1:cache:index',
  cachePrefix: 'alertaclima:v1:cache:',
} as const;
