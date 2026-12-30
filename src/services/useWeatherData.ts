import { MANUAL_REFRESH_COOLDOWN_MS } from '@shared/constants/cache';
import { generateEstimatedAlerts } from '@shared/risk/estimatedAlerts';
import type { AirQualitySnapshot } from '@shared/schemas/airQuality';
import type { AlertItem } from '@shared/schemas/alerts';
import type { FloodRiskSnapshot } from '@shared/schemas/flood';
import type { LocationItem } from '@shared/schemas/location';
import type { TempUnit, WindUnit } from '@shared/schemas/preferences';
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
  resetAll: () => void;
}

const EMPTY_ERRORS: DomainErrors = {
  weather: null,
  airQuality: null,
  flood: null,
  wildfire: null,
};

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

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

export function useWeatherData(
  location: LocationItem,
  isOnline: boolean,
  tempUnit: TempUnit = 'C',
  windUnit: WindUnit = 'kmh',
): WeatherDataState {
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
  const [resetEpoch, setResetEpoch] = useState<number>(0);

  const mainAbortRef = useRef<AbortController | null>(null);
  const domainAbortRefs = useRef<Record<keyof DomainErrors, AbortController | null>>({
    weather: null,
    airQuality: null,
    flood: null,
    wildfire: null,
  });
  const cityEpochRef = useRef<number>(0);
  const wildfireDaysRef = useRef<1 | 2>(2);
  const cooldownTimerRef = useRef<number | null>(null);

  const abortAllRequests = useCallback(() => {
    mainAbortRef.current?.abort();
    mainAbortRef.current = null;
    for (const key of ['weather', 'airQuality', 'flood', 'wildfire'] as const) {
      domainAbortRefs.current[key]?.abort();
      domainAbortRefs.current[key] = null;
    }
  }, []);

  const fetchAllDomains = useCallback(
    async (manual = false) => {
      abortAllRequests();
      const epoch = (cityEpochRef.current += 1);
      const controller = new AbortController();
      mainAbortRef.current = controller;
      const days = wildfireDaysRef.current;

      // 1. Limpieza atómica e hidratación de caché local (nunca arrastra dominios de la ciudad previa)
      const cached = loadLocationCache(location.latitude, location.longitude);
      setErrors(EMPTY_ERRORS);
      if (cached) {
        setWeather(cached.weather ?? null);
        setAirQuality(cached.airQuality ?? null);
        setFlood(cached.flood ?? null);
        setWildfire(cached.wildfire ?? null);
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

      if (controller.signal.aborted || cityEpochRef.current !== epoch) return;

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
          // Si /api/weather no incluyó airQuality, intentar endpoint dedicado respetando abort
          try {
            const aq = await fetchAirQualitySnapshot(
              location.latitude,
              location.longitude,
              controller.signal,
            );
            if (controller.signal.aborted || cityEpochRef.current !== epoch) return;
            nextAq = aq;
            setAirQuality(aq);
          } catch (aqErr) {
            if (
              controller.signal.aborted ||
              cityEpochRef.current !== epoch ||
              isAbortError(aqErr)
            ) {
              return;
            }
            nextErrors.airQuality = toClientError(aqErr);
          }
        }
      } else {
        const err = toClientError(weatherRes.reason);
        nextErrors.weather = err;
        if (!err.isNetworkError || err.httpStatus !== 0) allFailedWithNetwork = false;
      }

      if (controller.signal.aborted || cityEpochRef.current !== epoch) return;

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
        if (controller.signal.aborted || cityEpochRef.current !== epoch) return;
        startTransition(() => {
          if (nextFlood) setFlood(nextFlood);
          if (nextWildfire) setWildfire(nextWildfire);
        });
      }

      if (controller.signal.aborted || cityEpochRef.current !== epoch) return;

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
    [abortAllRequests, location.latitude, location.longitude, isOnline],
  );

  useEffect(() => {
    void fetchAllDomains(false);
    return () => {
      abortAllRequests();
    };
  }, [fetchAllDomains, abortAllRequests, resetEpoch]);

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
      domainAbortRefs.current[domain]?.abort();
      const controller = new AbortController();
      domainAbortRefs.current[domain] = controller;
      const epoch = cityEpochRef.current;

      setErrors((prev) => ({ ...prev, [domain]: null }));
      try {
        if (domain === 'weather') {
          const data = await fetchWeatherSnapshot(
            location.latitude,
            location.longitude,
            controller.signal,
          );
          if (controller.signal.aborted || cityEpochRef.current !== epoch) return;
          setWeather(data);
          if (data.airQuality) setAirQuality(data.airQuality);
          saveLocationCache(location.latitude, location.longitude, {
            weather: data,
            airQuality: data.airQuality ?? undefined,
          });
        } else if (domain === 'airQuality') {
          const data = await fetchAirQualitySnapshot(
            location.latitude,
            location.longitude,
            controller.signal,
          );
          if (controller.signal.aborted || cityEpochRef.current !== epoch) return;
          setAirQuality(data);
          saveLocationCache(location.latitude, location.longitude, { airQuality: data });
        } else if (domain === 'flood') {
          const data = await fetchFloodSnapshot(
            location.latitude,
            location.longitude,
            controller.signal,
          );
          if (controller.signal.aborted || cityEpochRef.current !== epoch) return;
          setFlood(data);
          saveLocationCache(location.latitude, location.longitude, { flood: data });
        } else if (domain === 'wildfire') {
          const data = await fetchWildfireSnapshot(
            location.latitude,
            location.longitude,
            wildfireDaysRef.current,
            controller.signal,
          );
          if (controller.signal.aborted || cityEpochRef.current !== epoch) return;
          setWildfire(data);
          saveLocationCache(location.latitude, location.longitude, { wildfire: data });
        }
        setHasNetworkError(false);
        setIsShowingCachedOffline(false);
      } catch (err) {
        if (controller.signal.aborted || cityEpochRef.current !== epoch || isAbortError(err)) {
          return;
        }
        setErrors((prev) => ({ ...prev, [domain]: toClientError(err) }));
      }
    },
    [isOnline, location.latitude, location.longitude],
  );

  // Al cambiar 24 h / 48 h, consultar exclusivamente /api/wildfire (1 sola petición, sin refetchear clima/flood)
  const handleSetWildfireDays = useCallback(
    (days: 1 | 2) => {
      wildfireDaysRef.current = days;
      setWildfireDays(days);
      if (!isOnline) return;

      domainAbortRefs.current.wildfire?.abort();
      const controller = new AbortController();
      domainAbortRefs.current.wildfire = controller;
      const epoch = cityEpochRef.current;

      setErrors((prev) => ({ ...prev, wildfire: null }));
      void fetchWildfireSnapshot(location.latitude, location.longitude, days, controller.signal)
        .then((data) => {
          if (controller.signal.aborted || cityEpochRef.current !== epoch) return;
          setWildfire(data);
          saveLocationCache(location.latitude, location.longitude, { wildfire: data });
        })
        .catch((err) => {
          if (controller.signal.aborted || cityEpochRef.current !== epoch || isAbortError(err)) {
            return;
          }
          setErrors((prev) => ({ ...prev, wildfire: toClientError(err) }));
        });
    },
    [isOnline, location.latitude, location.longitude],
  );

  // Limpieza total en RAM y recarga fresca (incluso si la ubicación activa ya era San Pedro)
  const resetAll = useCallback(() => {
    abortAllRequests();
    cityEpochRef.current += 1;
    wildfireDaysRef.current = 2;
    setWildfireDays(2);
    setWeather(null);
    setAirQuality(null);
    setFlood(null);
    setWildfire(null);
    setCachedSavedAt(null);
    setErrors(EMPTY_ERRORS);
    setHasNetworkError(false);
    setIsShowingCachedOffline(false);
    setLoading(true);
    setResetEpoch((prev) => prev + 1);
  }, [abortAllRequests]);

  const alerts = useMemo(
    () =>
      generateEstimatedAlerts({
        locationId: location.id,
        weather,
        airQuality,
        flood,
        wildfire,
        tempUnit,
        windUnit,
      }),
    [location.id, weather, airQuality, flood, wildfire, tempUnit, windUnit],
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
    resetAll,
  };
}
