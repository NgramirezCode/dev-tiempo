// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusBanners } from '@/components/StatusBanners';
import {
  fetchAirQualitySnapshot,
  fetchFloodSnapshot,
  fetchGeocodeLocations,
  fetchWeatherSnapshot,
  fetchWildfireHotspotsFeed,
  fetchWildfireSnapshot,
  type ClientApiError,
} from '@/services/apiClient';
import { DEFAULT_LOCATION } from '@/services/storage';
import { useOnlineStatus } from '@/services/useOnlineStatus';
import { useWeatherData } from '@/services/useWeatherData';

function WeatherBannerHarness({ isOnline }: { isOnline: boolean }) {
  const state = useWeatherData(DEFAULT_LOCATION, isOnline);
  return (
    <StatusBanners
      isOnline={isOnline}
      isShowingCachedOffline={state.isShowingCachedOffline}
      hasNetworkError={state.hasNetworkError}
      cachedSavedAt={state.cachedSavedAt}
      location={DEFAULT_LOCATION}
      weather={state.weather}
      errors={state.errors}
      gpsNotice={null}
      onDismissGpsNotice={() => {}}
      onBackToSanPedro={() => {}}
      onOpenLocationSearch={() => {}}
      onRetryAll={() => state.refreshAll(true)}
    />
  );
}

function createMemoryStorage(): Storage {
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
      store.set(key, value);
    },
  };
}

describe('Manejo de errores HTTP 500 vs. modo sin conexión', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      writable: true,
      value: createMemoryStorage(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('apiClient clasifica un HTTP 500 en texto plano (Vercel) como error de servidor y no de red', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('A server error has occurred\nFUNCTION_INVOCATION_FAILED', {
        status: 500,
        headers: { 'Content-Type': 'text/plain' },
      }),
    );

    await expect(fetchWeatherSnapshot(-33.68, -59.67)).rejects.toMatchObject({
      name: 'ClientApiError',
      code: 'INTERNAL_ERROR',
      httpStatus: 500,
      isNetworkError: false,
      retryable: true,
    } satisfies Partial<ClientApiError>);
  });

  it('apiClient clasifica un fallo de transporte sin respuesta HTTP como isNetworkError=true', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(fetchWeatherSnapshot(-33.68, -59.67)).rejects.toMatchObject({
      name: 'ClientApiError',
      httpStatus: 0,
      isNetworkError: true,
      retryable: true,
    } satisfies Partial<ClientApiError>);
  });

  it('HTTP 500 en /api/weather, /api/flood y /api/wildfire con online=true y sin caché muestra aviso de error de servidor y NO banner offline', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response('A server error has occurred\nFUNCTION_INVOCATION_FAILED', {
          status: 500,
          headers: { 'Content-Type': 'text/plain' },
        }),
    );

    render(<WeatherBannerHarness isOnline={true} />);

    await waitFor(() => {
      expect(screen.getByText(/Servicio temporalmente no disponible/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/HTTP 500/)).toBeInTheDocument();
    expect(screen.queryByText(/Sin conexión a internet/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Sin conexión y sin datos guardados para esta ubicación/i),
    ).not.toBeInTheDocument();
  });

  it('fallo de transporte sin respuesta HTTP con online=true y sin caché sí muestra banner sin conexión', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    render(<WeatherBannerHarness isOnline={true} />);

    await waitFor(() => {
      expect(screen.getByText(/Sin conexión a internet/i)).toBeInTheDocument();
    });

    expect(
      screen.getByText(/Sin conexión y sin datos guardados para esta ubicación/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Servicio temporalmente no disponible/i)).not.toBeInTheDocument();
  });

  it('apiClient valida contratos exitosos, propaga TypedApiError, 429 Retry-After, JSON inválido y AbortError', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // TypedApiError 400
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'INVALID_PARAMS',
            message: 'Bad lat',
            userMessage: 'Parámetros inválidos.',
            httpStatus: 400,
            retryable: false,
          },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    await expect(fetchAirQualitySnapshot(-33.68, -59.67)).rejects.toMatchObject({
      code: 'INVALID_PARAMS',
      httpStatus: 400,
      retryable: false,
    });

    // 429 no-JSON con Retry-After
    fetchSpy.mockResolvedValueOnce(
      new Response('Too Many Requests', { status: 429, headers: { 'Retry-After': '45' } }),
    );
    await expect(fetchFloodSnapshot(-33.68, -59.67)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      httpStatus: 429,
      retryAfterSeconds: 45,
      retryable: true,
    });

    // 200 no-JSON
    fetchSpy.mockResolvedValueOnce(new Response('<html>oops</html>', { status: 200 }));
    await expect(fetchWildfireSnapshot(-33.68, -59.67, 1)).rejects.toMatchObject({
      code: 'UPSTREAM_INVALID_PAYLOAD',
    });

    // 200 JSON que incumple guarda estructural
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ unexpected: true }), { status: 200 }),
    );
    await expect(fetchWildfireHotspotsFeed(2)).rejects.toMatchObject({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      httpStatus: 502,
    });

    // AbortError propagado sin envolver
    fetchSpy.mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'));
    await expect(fetchGeocodeLocations('San Pedro')).rejects.toMatchObject({ name: 'AbortError' });

    // Happy paths de hotspots y geocode
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          bbox: '-63.5,-41.1,-56.6,-33.1',
          days: 2,
          configStatus: 'OK',
          status: 'ok',
          hotspots: [],
          geojson: { type: 'FeatureCollection', features: [] },
          attribution: { sourceId: 'nasa-firms-viirs' },
          generatedAt: '2026-12-30T15:00:00Z',
        }),
        { status: 200 },
      ),
    );
    const feed = await fetchWildfireHotspotsFeed(2);
    expect(feed.days).toBe(2);

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          query: 'San Pedro',
          results: [],
          status: 'ok',
          attribution: { sourceId: 'open-meteo-geocoding' },
          generatedAt: '2026-12-30T15:00:00Z',
        }),
        { status: 200 },
      ),
    );
    const geo = await fetchGeocodeLocations('  San Pedro ');
    expect(geo.query).toBe('San Pedro');
  });

  it('useOnlineStatus reacciona a eventos online y offline del navegador', () => {
    const { result } = renderHook(() => useOnlineStatus());
    expect(typeof result.current).toBe('boolean');

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(result.current).toBe(false);

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(result.current).toBe(true);
  });
});
