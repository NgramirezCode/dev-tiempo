// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusBanners } from '@/components/StatusBanners';
import { DEFAULT_LOCATION } from '@/services/storage';
import { fetchWeatherSnapshot, type ClientApiError } from '@/services/apiClient';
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
});
