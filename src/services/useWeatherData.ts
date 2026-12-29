import { MANUAL_REFRESH_COOLDOWN_MS } from '@shared/constants/cache';
import { generateEstimatedAlerts } from '@shared/risk/estimatedAlerts';
import type { AirQualitySnapshot } from '@shared/schemas/airQuality';
import type { AlertItem } from '@shared/schemas/alerts';
import type { FloodRiskSnapshot } from '@shared/schemas/flood';
import type { LocationItem } from '@shared/schemas/location';
import type { WeatherSnapshot } from '@shared/schemas/weather';
import type { WildfireSnapshot } from '@shared/schemas/wildfire';
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClientApiError,
  fetchAirQualitySnapshot,
  fetchFloodSnapshot,
  fetchWeatherSnapshot,
  fetchWildfireSnapshot,
} from './apiClient';
import { loadLocationCache, saveLocationCache } from './storage';

async function yieldToMain(): Promise<void> {
  if (typeof window !== 'undefined') {
    const sched = (window as Window & { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (sched && typeof sched.yield === 'function') {
      await sched.yield();
      return;
    }
  }
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

export interface DomainErrors {
  weather: ClientApiError | null;
  airQuality: ClientApiError | null;
  flood: ClientApiError | null;
  wildfire: ClientApiError | null;
}

export interface WeatherDataState {
  weather: WeatherSnapshot | null;
  airQuality: AirQualitySnapshot | null;
  flood: FloodRiskSnapshot | null;
  wildfire: WildfireSnapshot | null;
  alerts: AlertItem[];
  loading: boolean;
  refreshing: boolean;
  cooldownActive: boolean;
  isShowingCachedOffline: boolean;
  hasNetworkError: boolean;
  cachedSavedAt: string | null;
  errors: DomainErrors;
  wildfireDays: 1 | 2;
  setWildfireDays: (days: 1 | 2) => void;
  refreshAll: (manual?: boolean) => void;
  retryDomain: (domain: keyof DomainErrors) => void;
}

const EMPTY_ERRORS: DomainErrors = {
  weather: null,
  airQuality: null,
  flood: null,
  wildfire: null,
};

function toClientError(err: unknown): ClientApiError {
  if (err instanceof ClientApiError) return err;
  return new ClientApiError({
    code: 'UPSTREAM_UNAVAILABLE',
    message: err instanceof Error ? err.message : 'Unknown error',
    userMessage: 'No pudimos actualizar estos datos en este momento.',
    httpStatus: 503,
    retryable: true,
  });
}

export function useWeatherData(location: LocationItem, isOnline: boolean): WeatherDataState {
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [airQuality, setAirQuality] = useState<AirQualitySnapshot | null>(null);
  const [flood, setFlood] = useState<FloodRiskSnapshot | null>(null);
  const [wildfire, setWildfire] = useState<WildfireSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [cooldownActive, setCooldownActive] = useState<boolean>(false);
  const [isShowingCachedOffline, setIsShowingCachedOffline] = useState<boolean>(false);
  const [hasNetworkError, setHasNetworkError] = useState<boolean>(false);
  const [cachedSavedAt, setCachedSavedAt] = useState<string | null>(null);
  const [errors, setErrors] = useState<DomainErrors>(EMPTY_ERRORS);
  const [wildfireDays, setWildfireDays] = useState<1 | 2>(2);

  const abortRef = useRef<AbortController | null>(null);
  const cooldownTimerRef = useRef<number | null>(null);

  const fetchAllDomains = useCallback(
    async (manual = false, daysOverride?: 1 | 2) => {
      const days = daysOverride ?? wildfireDays;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      // 1. Lectura inmediata de caché local para render instantáneo (evita pantalla blanca)
      const cached = loadLocationCache(location.latitude, location.longitude);
      if (cached) {
        if (cached.weather) setWeather(cached.weather);
        if (cached.airQuality) setAirQuality(cached.airQuality);
        if (cached.flood) setFlood(cached.flood);
        if (cached.wildfire) setWildfire(cached.wildfire);
        setCachedSavedAt(cached.savedAt);
        setLoading(false);
      } else {
        setWeather(null);
        setAirQuality(null);
        setFlood(null);
        setWildfire(null);
        setCachedSavedAt(null);
        setLoading(true);
      }

      if (!isOnline) {
        setHasNetworkError(false);
        setIsShowingCachedOffline(Boolean(cached));
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setHasNetworkError(false);
      setIsShowingCachedOffline(false);
      setRefreshing(true);

      if (manual) {
        setCooldownActive(true);
        if (cooldownTimerRef.current !== null) {
          window.clearTimeout(cooldownTimerRef.current);
        }
        cooldownTimerRef.current = window.setTimeout(() => {
          setCooldownActive(false);
        }, MANUAL_REFRESH_COOLDOWN_MS);
      }

      const [weatherRes, floodRes, wildfireRes] = await Promise.allSettled([
        fetchWeatherSnapshot(location.latitude, location.longitude, controller.signal),
        fetchFloodSnapshot(location.latitude, location.longitude, controller.signal),
        fetchWildfireSnapshot(location.latitude, location.longitude, days, controller.signal),
      ]);

      if (controller.signal.aborted) return;

      const nextErrors: DomainErrors = {
        weather: null,
        airQuality: null,
        flood: null,
        wildfire: null,
      };

      let nextWeather: WeatherSnapshot | null | undefined;
      let nextAq: AirQualitySnapshot | null | undefined;
      let nextFlood: FloodRiskSnapshot | null | undefined;
      let nextWildfire: WildfireSnapshot | null | undefined;
      let allFailedWithNetwork = true;

      if (weatherRes.status === 'fulfilled') {
        allFailedWithNetwork = false;
        nextWeather = weatherRes.value;
        setWeather(weatherRes.value);
        if (weatherRes.value.airQuality) {
          nextAq = weatherRes.value.airQuality;
          setAirQuality(weatherRes.value.airQuality);
        } else {
          // Si /api/weather no incluyó airQuality, intentar endpoint dedicado
          try {
            const aq = await fetchAirQualitySnapshot(
              location.latitude,
              location.longitude,
              controller.signal,
            );
            nextAq = aq;
            setAirQuality(aq);
          } catch (aqErr) {
            if (!(aqErr instanceof DOMException && aqErr.name === 'AbortError')) {
              nextErrors.airQuality = toClientError(aqErr);
            }
          }
        }
      } else {
        const err = toClientError(weatherRes.reason);
        nextErrors.weather = err;
        if (!err.isNetworkError || err.httpStatus !== 0) allFailedWithNetwork = false;
      }

      if (floodRes.status === 'fulfilled') {
        allFailedWithNetwork = false;
        nextFlood = floodRes.value;
      } else {
        const err = toClientError(floodRes.reason);
        nextErrors.flood = err;
        if (!err.isNetworkError || err.httpStatus !== 0) allFailedWithNetwork = false;
      }

      if (wildfireRes.status === 'fulfilled') {
        allFailedWithNetwork = false;
        nextWildfire = wildfireRes.value;
      } else {
        const err = toClientError(wildfireRes.reason);
        nextErrors.wildfire = err;
        if (!err.isNetworkError || err.httpStatus !== 0) allFailedWithNetwork = false;
      }

      // Ceder el main thread antes de hidratar dominios secundarios y persistir en localStorage (Modern Web Guidance)
      if (nextFlood || nextWildfire) {
        await yieldToMain();
        if (controller.signal.aborted) return;
        startTransition(() => {
          if (nextFlood) setFlood(nextFlood);
          if (nextWildfire) setWildfire(nextWildfire);
        });
      }

      if (nextWeather || nextAq || nextFlood || nextWildfire) {
        const saved = saveLocationCache(location.latitude, location.longitude, {
          weather: nextWeather,
          airQuality: nextAq,
          flood: nextFlood,
          wildfire: nextWildfire,
        });
        setCachedSavedAt(saved.savedAt);
        setHasNetworkError(false);
        setIsShowingCachedOffline(false);
      } else if (allFailedWithNetwork) {
        setHasNetworkError(true);
        setIsShowingCachedOffline(Boolean(cached));
      } else {
        setHasNetworkError(false);
        setIsShowingCachedOffline(false);
      }

      setErrors(nextErrors);
      setLoading(false);
      setRefreshing(false);
    },
    [location.latitude, location.longitude, isOnline, wildfireDays],
  );

  useEffect(() => {
    void fetchAllDomains(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchAllDomains]);

  useEffect(() => {
    return () => {
      if (cooldownTimerRef.current !== null) {
        window.clearTimeout(cooldownTimerRef.current);
      }
    };
  }, []);

  const retryDomain = useCallback(
    async (domain: keyof DomainErrors) => {
      if (!isOnline) return;
      setErrors((prev) => ({ ...prev, [domain]: null }));
      try {
        if (domain === 'weather') {
          const data = await fetchWeatherSnapshot(location.latitude, location.longitude);
          setWeather(data);
          if (data.airQuality) setAirQuality(data.airQuality);
          saveLocationCache(location.latitude, location.longitude, {
            weather: data,
            airQuality: data.airQuality ?? undefined,
          });
        } else if (domain === 'airQuality') {
          const data = await fetchAirQualitySnapshot(location.latitude, location.longitude);
          setAirQuality(data);
          saveLocationCache(location.latitude, location.longitude, { airQuality: data });
        } else if (domain === 'flood') {
          const data = await fetchFloodSnapshot(location.latitude, location.longitude);
          setFlood(data);
          saveLocationCache(location.latitude, location.longitude, { flood: data });
        } else if (domain === 'wildfire') {
          const data = await fetchWildfireSnapshot(
            location.latitude,
            location.longitude,
            wildfireDays,
          );
          setWildfire(data);
          saveLocationCache(location.latitude, location.longitude, { wildfire: data });
        }
        setHasNetworkError(false);
        setIsShowingCachedOffline(false);
      } catch (err) {
        setErrors((prev) => ({ ...prev, [domain]: toClientError(err) }));
      }
    },
    [isOnline, location.latitude, location.longitude, wildfireDays],
  );

  const handleSetWildfireDays = useCallback(
    (days: 1 | 2) => {
      setWildfireDays(days);
      if (isOnline) {
        void fetchWildfireSnapshot(location.latitude, location.longitude, days)
          .then((data) => {
            setWildfire(data);
            saveLocationCache(location.latitude, location.longitude, { wildfire: data });
          })
          .catch((err) => {
            setErrors((prev) => ({ ...prev, wildfire: toClientError(err) }));
          });
      }
    },
    [isOnline, location.latitude, location.longitude],
  );

  const alerts = useMemo(
    () =>
      generateEstimatedAlerts({
        locationId: location.id,
        weather,
        airQuality,
        flood,
        wildfire,
      }),
    [location.id, weather, airQuality, flood, wildfire],
  );

  return {
    weather,
    airQuality,
    flood,
    wildfire,
    alerts,
    loading,
    refreshing,
    cooldownActive,
    isShowingCachedOffline,
    hasNetworkError,
    cachedSavedAt,
    errors,
    wildfireDays,
    setWildfireDays: handleSetWildfireDays,
    refreshAll: (manual = false) => {
      void fetchAllDomains(manual);
    },
    retryDomain,
  };
}
