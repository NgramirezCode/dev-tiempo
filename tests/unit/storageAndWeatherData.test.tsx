// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { STORAGE_KEYS } from '@shared/constants/cache';
import { PBA_QUICK_LOCATIONS } from '@shared/constants/geography';
import { evaluateFloodRisk } from '@shared/risk/floodRisk';
import { evaluateWildfireRisk } from '@shared/risk/wildfireRisk';
import type { LocationItem } from '@shared/schemas/location';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { StatusBanners } from '@/components/StatusBanners';
import {
  applyPwaUpdate,
  dismissPwaUpdate,
  getPwaUpdateAvailable,
  markPwaUpdateAvailable,
  resetPwaUpdateState,
  setupVitePreloadErrorHandler,
  subscribePwaUpdate,
} from '@/services/pwaUpdates';
import {
  clearAllLocalData,
  DEFAULT_LOCATION,
  loadFavorites,
  loadLastLocation,
  loadLocationCache,
  loadPreferences,
  resetStorageMemoryCache,
  saveFavorites,
  saveLastLocation,
  saveLocationCache,
  savePreferences,
} from '@/services/storage';
import { useWeatherData } from '@/services/useWeatherData';
import { normalizeOpenMeteoAirQuality } from '../../api/_lib/adapters/openMeteoAirQuality';
import { normalizeOpenMeteoForecast } from '../../api/_lib/adapters/openMeteoForecast';
import { buildAirQualityFixture, buildOpenMeteoForecastFixture } from '../fixtures/mockPayloads';

function makeSnapshots(tempC: number, lat: number, lon: number) {
  const weather = normalizeOpenMeteoForecast(buildOpenMeteoForecastFixture({ tempC }), lat, lon);
  const airQuality = normalizeOpenMeteoAirQuality(buildAirQualityFixture(), lat, lon);
  const flood = evaluateFloodRisk({
    location: { latitude: lat, longitude: lon, isInPba: true },
    precipitationSummary: weather.precipitationSummary,
    fluvialMetrics: null,
    attributions: [weather.attribution],
  });
  const wildfire = evaluateWildfireRisk({
    location: { latitude: lat, longitude: lon, isInPba: true },
    weather: {
      temperatureC: tempC,
      relativeHumidityPct: 50,
      windSpeedKmh: 15,
      dryDaysCount: 1,
      last7dMm: 10,
    },
    hotspots: [],
    firmsAvailable: true,
    smoke: { pm25: 5, pm10: 8, carbonMonoxide: 100, usAqi: 24 },
    attributions: [weather.attribution],
  });
  return { weather: { ...weather, airQuality }, airQuality, flood, wildfire };
}

function createMemoryStorage(options?: { maxItems?: number }): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      if (options?.maxItems !== undefined && !store.has(key) && store.size >= options.maxItems) {
        throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      }
      store.set(key, value);
    },
  };
}

beforeEach(() => {
  resetStorageMemoryCache();
  resetPwaUpdateState();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    writable: true,
    value: createMemoryStorage(),
  });
  Object.defineProperty(window, 'sessionStorage', {
    configurable: true,
    writable: true,
    value: createMemoryStorage(),
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Bloque A3: storage resiliente (AUD-13/14), race conditions useWeatherData (AUD-25), ErrorBoundary (AUD-28) y PWA (AUD-34)', () => {
  it('AUD-13: sanea caché corrupta, evicta LRU ante QuotaExceededError y borra claves huérfanas alertaclima:*', async () => {
    const valid = makeSnapshots(24, -33.68, -59.67);

    // 1. JSON corrupto -> devuelve null y limpia la clave
    window.localStorage.setItem(`${STORAGE_KEYS.cachePrefix}-33.68,-59.67`, '{not-json');
    expect(loadLocationCache(-33.68, -59.67)).toBeNull();
    expect(window.localStorage.getItem(`${STORAGE_KEYS.cachePrefix}-33.68,-59.67`)).toBeNull();

    // 2. Payload parcialmente corrupto (weather válido, flood roto) -> conserva weather y descarta flood
    window.localStorage.setItem(
      `${STORAGE_KEYS.cachePrefix}-33.68,-59.67`,
      JSON.stringify({
        cacheKey: '-33.68,-59.67',
        savedAt: '2026-12-30T15:00:00Z',
        weather: valid.weather,
        flood: { broken: true },
        wildfire: null,
        airQuality: null,
      }),
    );
    const sanitized = loadLocationCache(-33.68, -59.67);
    expect(sanitized?.weather?.current.temperatureC).toBe(24);
    expect(sanitized?.flood).toBeNull();

    // 3. QuotaExceededError -> evicta entrada LRU más antigua para permitir escribir la nueva
    resetStorageMemoryCache();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      writable: true,
      value: createMemoryStorage({ maxItems: 3 }),
    });
    saveLocationCache(-33.68, -59.67, { weather: valid.weather });
    saveLocationCache(-34.92, -57.95, { weather: valid.weather });
    // Ahora hay 3 claves (2 caches + 1 index). Guardar una nueva ciudad dispara QuotaExceededError -> evicta la más vieja
    saveLocationCache(-38.72, -62.27, { weather: valid.weather });
    resetStorageMemoryCache();
    expect(loadLocationCache(-38.72, -62.27)?.weather).not.toBeNull();
    expect(loadLocationCache(-33.68, -59.67)).toBeNull();

    // 4. Clave huérfana fuera del índice -> clearAllLocalData barre todo prefijo alertaclima:
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      writable: true,
      value: createMemoryStorage(),
    });
    window.localStorage.setItem('alertaclima:v1:cache:orphan-99,99', '{"stale":1}');
    window.localStorage.setItem('other-app-key', 'keep-me');
    await clearAllLocalData();
    expect(window.localStorage.getItem('alertaclima:v1:cache:orphan-99,99')).toBeNull();
    expect(window.localStorage.getItem('other-app-key')).toBe('keep-me');
  });

  it('AUD-14: persiste última ubicación no favorita (lastLocation) entre recargas', () => {
    const tandil: LocationItem = {
      id: 'om-tandil',
      name: 'Tandil',
      admin1: 'Buenos Aires',
      admin2: 'Partido de Tandil',
      countryCode: 'AR',
      latitude: -37.32,
      longitude: -59.13,
      timezone: 'America/Argentina/Buenos_Aires',
      elevationM: 188,
      population: 123000,
      isInPba: true,
      isDefault: false,
      isFavorite: false,
    };
    saveLastLocation(tandil);
    expect(loadLastLocation()?.id).toBe('om-tandil');
    expect(loadLastLocation()?.name).toBe('Tandil');
  });

  it('AUD-25: cambio rápido de ciudad limpia caché parcial sin contaminación, aborta peticiones previas y toggle 24h/48h hace solo 1 llamada /api/wildfire', async () => {
    const sanPedro = DEFAULT_LOCATION;
    const laPlata: LocationItem = { ...PBA_QUICK_LOCATIONS.find((l) => l.name === 'La Plata')! };
    const bahia: LocationItem = { ...PBA_QUICK_LOCATIONS.find((l) => l.name === 'Bahía Blanca')! };

    const spData = makeSnapshots(31, sanPedro.latitude, sanPedro.longitude);
    const lpData = makeSnapshots(26, laPlata.latitude, laPlata.longitude);
    const bbData = makeSnapshots(19, bahia.latitude, bahia.longitude);

    // Pre-poblar caché parcial para La Plata (solo weather, sin flood ni wildfire)
    saveLocationCache(laPlata.latitude, laPlata.longitude, { weather: lpData.weather });

    let spWeatherResolve: ((r: Response) => void) | null = null;
    const calledUrls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      calledUrls.push(url);

      // Hacer lenta la respuesta de San Pedro para probar cambio rápido con respuestas desordenadas
      if (url.includes('lat=-33.68') && url.includes('/api/weather')) {
        return new Promise<Response>((resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
          spWeatherResolve = resolve;
        });
      }

      const data = url.includes('lat=-38.72')
        ? bbData
        : url.includes('lat=-34.92')
          ? lpData
          : spData;

      if (url.includes('/api/weather')) {
        return new Response(JSON.stringify(data.weather), { status: 200 });
      }
      if (url.includes('/api/flood')) {
        return new Response(JSON.stringify(data.flood), { status: 200 });
      }
      if (url.includes('/api/wildfire')) {
        return new Response(JSON.stringify(data.wildfire), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    });

    const { result, rerender } = renderHook(({ loc }) => useWeatherData(loc, true), {
      initialProps: { loc: sanPedro },
    });

    // Cambiar rápido San Pedro -> La Plata (caché parcial: flood debe quedar null, nunca arrastrado)
    rerender({ loc: laPlata });
    expect(result.current.weather?.current.temperatureC).toBe(26);
    expect(result.current.flood).toBeNull();

    // Cambiar rápido La Plata -> Bahía Blanca
    rerender({ loc: bahia });

    // Aunque se intentara resolver la promesa tardía de San Pedro, ya fue abortada y no pisa Bahía Blanca
    if (spWeatherResolve) {
      (spWeatherResolve as (r: Response) => void)(
        new Response(JSON.stringify(spData.weather), { status: 200 }),
      );
    }

    await waitFor(() => {
      expect(result.current.weather?.current.temperatureC).toBe(19);
      expect(result.current.flood?.location.latitude).toBeCloseTo(-38.72, 1);
      expect(result.current.wildfire?.location.latitude).toBeCloseTo(-38.72, 1);
    });

    // Clic en 24 h debe disparar EXACTAMENTE 1 llamada (/api/wildfire?days=1), jamás /api/weather ni /api/flood
    const beforeToggleCount = calledUrls.length;
    act(() => {
      result.current.setWildfireDays(1);
    });

    await waitFor(() => {
      expect(calledUrls.length).toBe(beforeToggleCount + 1);
    });
    const newCalls = calledUrls.slice(beforeToggleCount);
    expect(newCalls).toHaveLength(1);
    expect(newCalls[0]).toContain('/api/wildfire');
    expect(newCalls[0]).toContain('days=1');

    // AUD-14: resetAll() limpia estado en memoria y dispara recarga limpia
    const beforeResetCount = calledUrls.length;
    act(() => {
      result.current.resetAll();
    });
    await waitFor(() => {
      expect(calledUrls.length).toBeGreaterThan(beforeResetCount);
    });
  });

  it('AUD-28: ErrorBoundary ofrece recuperación mediante Reintentar y Recargar aplicación', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = () => {
      throw new Error('boom');
    };
    render(
      <ErrorBoundary fallbackTitle="Fallo de prueba">
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recargar aplicación' })).toBeInTheDocument();
    spy.mockRestore();
  });

  it('AUD-34: maneja vite:preloadError sin bucle infinito y controla el aviso de actualización PWA', () => {
    const reloadSpy = vi.fn();
    let now = 100_000;
    const cleanupHandler = setupVitePreloadErrorHandler(reloadSpy, () => now);

    const firstEvent = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(firstEvent);
    expect(firstEvent.defaultPrevented).toBe(true);
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    // Segundo error inmediato dentro de los 15 s -> NO entra en bucle de recarga
    now += 2_000;
    const secondEvent = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(secondEvent);
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    // Pasado el cooldown (> 15 s) vuelve a permitir recuperación
    now += 20_000;
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    expect(reloadSpy).toHaveBeenCalledTimes(2);
    cleanupHandler();

    // Ciclo de notificación controlada de actualización SW
    const states: boolean[] = [];
    const unsub = subscribePwaUpdate((val) => states.push(val));
    const updateSwSpy = vi.fn(async () => {});

    markPwaUpdateAvailable(updateSwSpy);
    expect(states[states.length - 1]).toBe(true);

    dismissPwaUpdate();
    expect(states[states.length - 1]).toBe(false);

    markPwaUpdateAvailable(updateSwSpy);
    applyPwaUpdate();
    expect(updateSwSpy).toHaveBeenCalledWith(true);
    expect(states[states.length - 1]).toBe(false);
    unsub();

    // Banner visible de nueva versión disponible con botón Actualizar ahora
    const onApply = vi.fn();
    const onDismiss = vi.fn();
    render(
      <StatusBanners
        isOnline={true}
        isShowingCachedOffline={false}
        cachedSavedAt={null}
        location={DEFAULT_LOCATION}
        weather={null}
        errors={{ weather: null, airQuality: null, flood: null, wildfire: null }}
        gpsNotice={null}
        pwaUpdateAvailable={true}
        onApplyPwaUpdate={onApply}
        onDismissPwaUpdate={onDismiss}
        onDismissGpsNotice={() => {}}
        onBackToSanPedro={() => {}}
        onOpenLocationSearch={() => {}}
        onRetryAll={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar ahora' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Más tarde' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(getPwaUpdateAvailable()).toBe(false);
  });

  it('cubre preferencias, favoritos, LRU > 10 entradas y Cache Storage en storage.ts', async () => {
    // Defaults y saneamiento de preferencias inválidas
    expect(loadPreferences().theme).toBe('system');
    window.localStorage.setItem(STORAGE_KEYS.preferences, '{broken');
    expect(loadPreferences().tempUnit).toBe('C');
    window.localStorage.setItem(
      STORAGE_KEYS.preferences,
      JSON.stringify({ theme: 'invalid', tempUnit: 'K', windUnit: 'knots', activeLocationId: '' }),
    );
    expect(loadPreferences()).toEqual({
      theme: 'system',
      tempUnit: 'C',
      windUnit: 'kmh',
      activeLocationId: DEFAULT_LOCATION.id,
    });
    savePreferences({
      theme: 'dark',
      tempUnit: 'F',
      windUnit: 'ms',
      activeLocationId: 'custom-1',
    });
    expect(loadPreferences().theme).toBe('dark');

    // Favoritos: defaults, JSON roto, preservación de San Pedro por defecto y tope máximo
    expect(loadFavorites()).toHaveLength(1);
    window.localStorage.setItem(STORAGE_KEYS.favorites, '{bad');
    expect(loadFavorites()[0]?.id).toBe(DEFAULT_LOCATION.id);
    const laPlata = PBA_QUICK_LOCATIONS.find((l) => l.name === 'La Plata')!;
    saveFavorites([laPlata]);
    const loadedFavs = loadFavorites();
    expect(loadedFavs.some((f) => f.id === DEFAULT_LOCATION.id)).toBe(true);
    expect(loadedFavs.some((f) => f.id === laPlata.id)).toBe(true);

    // lastLocation inválido se limpia automáticamente
    window.localStorage.setItem(STORAGE_KEYS.lastLocation, JSON.stringify({ broken: true }));
    expect(loadLastLocation()).toBeNull();
    window.localStorage.setItem(STORAGE_KEYS.lastLocation, '{broken');
    expect(loadLastLocation()).toBeNull();

    // Evicción LRU normal al superar MAX_CACHED_LOCATIONS (10)
    const snap = makeSnapshots(22, -33.68, -59.67);
    for (let i = 0; i < 12; i += 1) {
      saveLocationCache(-33 - i * 0.2, -59 - i * 0.2, { weather: snap.weather });
    }
    resetStorageMemoryCache();
    expect(loadLocationCache(-33, -59)).toBeNull();
    expect(loadLocationCache(-35.2, -61.2)?.weather).not.toBeNull();

    // Limpieza de Cache Storage `alertaclima-*` en clearAllLocalData
    const deletedCaches: string[] = [];
    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: {
        keys: async () => ['alertaclima-api-v2', 'other-cache'],
        delete: async (name: string) => {
          deletedCaches.push(name);
          return true;
        },
      },
    });
    await clearAllLocalData();
    expect(deletedCaches).toEqual(['alertaclima-api-v2']);
  });

  it('cubre modo offline con caché, retryDomain por dominio, refreshAll manual y fallback /api/weather/air-quality en useWeatherData', async () => {
    const sp = DEFAULT_LOCATION;
    const data = makeSnapshots(25, sp.latitude, sp.longitude);
    const weatherNoAq = { ...data.weather, airQuality: null };

    // 1. Modo offline con caché local preexistente -> hidrata sin hacer fetch
    saveLocationCache(sp.latitude, sp.longitude, {
      weather: data.weather,
      airQuality: data.airQuality,
      flood: data.flood,
      wildfire: data.wildfire,
    });
    const offlineFetchSpy = vi.spyOn(globalThis, 'fetch');
    const offlineHook = renderHook(() => useWeatherData(sp, false));
    await waitFor(() => {
      expect(offlineHook.result.current.isShowingCachedOffline).toBe(true);
      expect(offlineHook.result.current.weather?.current.temperatureC).toBe(25);
    });
    expect(offlineFetchSpy).not.toHaveBeenCalled();
    offlineHook.unmount();

    // 2. Online: /api/weather sin airQuality embebido dispara /api/weather/air-quality; retryDomain por cada dominio y refreshAll(true)
    resetStorageMemoryCache();
    await clearAllLocalData();
    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('/api/weather/air-quality')) {
        return new Response(JSON.stringify(data.airQuality), { status: 200 });
      }
      if (url.includes('/api/weather')) {
        return new Response(JSON.stringify(weatherNoAq), { status: 200 });
      }
      if (url.includes('/api/flood')) {
        return new Response(JSON.stringify(data.flood), { status: 200 });
      }
      if (url.includes('/api/wildfire')) {
        return new Response(JSON.stringify(data.wildfire), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    });

    const { result } = renderHook(() => useWeatherData(sp, true, 'C', 'kmh'));
    await waitFor(() => {
      expect(result.current.weather).not.toBeNull();
      expect(result.current.airQuality).not.toBeNull();
      expect(result.current.flood).not.toBeNull();
      expect(result.current.wildfire).not.toBeNull();
    });
    expect(calls.some((u) => u.includes('/api/weather/air-quality'))).toBe(true);

    // Probar retryDomain en los 4 dominios
    await act(async () => {
      result.current.retryDomain('weather');
      result.current.retryDomain('airQuality');
      result.current.retryDomain('flood');
      result.current.retryDomain('wildfire');
    });

    // Probar refreshAll(true) activando cooldown manual
    act(() => {
      result.current.refreshAll(true);
    });
    expect(result.current.cooldownActive).toBe(true);
  });
});
