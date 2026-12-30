import { DEFAULT_LOCATION_DATA, MAX_FAVORITE_LOCATIONS } from '@shared/constants/geography';
import { isInsidePbaBbox, roundCoordsForCache } from '@shared/risk/geo';
import type { LocationItem } from '@shared/schemas/location';
import type { UserPreferences } from '@shared/schemas/preferences';
import {
  AlertTriangle,
  ChevronDown,
  CloudSun,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Moon,
  RefreshCw,
  Settings,
  Sun,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DisclaimerBanner } from '@/components/DisclaimerBanner';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { StatusBanners } from '@/components/StatusBanners';
import { interpolateMessage, MESSAGES_ES_AR } from '@/i18n/es-AR';
import { AlertsPanel } from '@/modules/alerts/AlertsPanel';
import { FloodCard } from '@/modules/flood/FloodCard';
import { WeatherOverview } from '@/modules/weather/WeatherOverview';
import { WildfireCard } from '@/modules/wildfire/WildfireCard';
import {
  applyPwaUpdate,
  dismissPwaUpdate,
  getPwaUpdateAvailable,
  subscribePwaUpdate,
} from '@/services/pwaUpdates';
import {
  clearAllLocalData,
  DEFAULT_LOCATION,
  loadFavorites,
  loadLastLocation,
  loadPreferences,
  saveFavorites,
  saveLastLocation,
  savePreferences,
} from '@/services/storage';
import { useOnlineStatus } from '@/services/useOnlineStatus';
import { useWeatherData } from '@/services/useWeatherData';

// Lazy loading estricto de vistas secundarias y MapLibre GL JS (RNF-01 + TBT móvil)
const LazyMapView = lazy(() => import('@/modules/map/MapView'));
const LazyRisksView = lazy(() => import('@/modules/risks/RisksView'));
const LazySettingsView = lazy(() => import('@/modules/settings/SettingsView'));
const LazyLocationModal = lazy(() => import('@/modules/geolocation/LocationModal'));

type ActiveTab = 'home' | 'risks' | 'map' | 'settings';

const TAB_TITLES: Record<ActiveTab, string> = {
  home: 'Resumen climático',
  risks: 'Riesgos y Avisos',
  map: 'Mapa PBA y Delta',
  settings: 'Ajustes y Fuentes',
};

function loadInitialBootstrap() {
  const preferences = loadPreferences();
  const favorites = loadFavorites();
  const lastLocation = loadLastLocation();
  const activeLocation =
    favorites.find((f) => f.id === preferences.activeLocationId) ??
    (lastLocation && lastLocation.id === preferences.activeLocationId ? lastLocation : null) ??
    DEFAULT_LOCATION;
  return { preferences, favorites, activeLocation };
}

export function App() {
  const isOnline = useOnlineStatus();
  const initialBootstrap = useMemo(() => loadInitialBootstrap(), []);
  const [preferences, setPreferences] = useState<UserPreferences>(initialBootstrap.preferences);
  const [favorites, setFavorites] = useState<LocationItem[]>(initialBootstrap.favorites);
  const [activeLocation, setActiveLocation] = useState<LocationItem>(
    initialBootstrap.activeLocation,
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [locationModalMounted, setLocationModalMounted] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [liveStatusMessage, setLiveStatusMessage] = useState<string>('');
  const [pwaUpdateAvailable, setPwaUpdateAvailable] = useState<boolean>(getPwaUpdateAvailable);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );

  useEffect(() => subscribePwaUpdate(setPwaUpdateAvailable), []);

  const mainHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const hasInteractedTabRef = useRef(false);

  const handleSelectTab = useCallback((tab: ActiveTab) => {
    hasInteractedTabRef.current = true;
    setActiveTab(tab);
  }, []);

  // Mover foco programático al <h1> principal en cambios de pestaña iniciados por el usuario (WCAG 2.4.3)
  useEffect(() => {
    if (!hasInteractedTabRef.current) return;
    mainHeadingRef.current?.focus();
  }, [activeTab]);

  // Escuchar cambios dinámicos del esquema de color del SO (Modern Web Guidance)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' = useMemo(() => {
    if (preferences.theme === 'dark') return 'dark';
    if (preferences.theme === 'light') return 'light';
    return systemPrefersDark ? 'dark' : 'light';
  }, [preferences.theme, systemPrefersDark]);

  // Aplicar data-theme al elemento <html> raíz para sincronizar color-scheme y CSS tokens
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', preferences.theme);
    }
  }, [preferences.theme]);

  // Actualizar <title> en cambios de vista o localidad (WCAG 2.4.2)
  useEffect(() => {
    const appName = import.meta.env.VITE_APP_NAME || MESSAGES_ES_AR.appName;
    document.title = `${activeLocation.name} · ${TAB_TITLES[activeTab]} | ${appName}`;
  }, [activeLocation.name, activeTab]);

  const weatherState = useWeatherData(
    activeLocation,
    isOnline,
    preferences.tempUnit,
    preferences.windUnit,
  );
  const { resetAll: resetWeatherData } = weatherState;

  const updatePreferences = useCallback((partial: Partial<UserPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...partial };
      savePreferences(next);
      return next;
    });
  }, []);

  const handleSelectLocation = useCallback(
    (loc: LocationItem) => {
      setActiveLocation(loc);
      setGpsNotice(null);
      saveLastLocation(loc);
      updatePreferences({ activeLocationId: loc.id });
      setLiveStatusMessage(`Ubicación cambiada a ${loc.name}, ${loc.admin1}.`);
    },
    [updatePreferences],
  );

  const handleToggleFavorite = useCallback((loc: LocationItem) => {
    setFavorites((prev) => {
      const exists = prev.some((item) => item.id === loc.id);
      let next: LocationItem[];
      if (exists) {
        if (loc.id === DEFAULT_LOCATION_DATA.id) return prev;
        next = prev.filter((item) => item.id !== loc.id);
        setLiveStatusMessage(`${loc.name} eliminada de favoritos.`);
      } else {
        const entry: LocationItem = { ...loc, isFavorite: true };
        next = [...prev, entry].slice(0, MAX_FAVORITE_LOCATIONS);
        setLiveStatusMessage(`${loc.name} guardada en favoritos.`);
      }
      saveFavorites(next);
      return next;
    });
  }, []);

  const handleRemoveFavorite = useCallback((id: string) => {
    if (id === DEFAULT_LOCATION_DATA.id) return;
    setFavorites((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveFavorites(next);
      return next;
    });
  }, []);

  // Geolocalización 100 % opt-in (RF-02, Ley 25.326)
  const handleRequestGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsNotice(
        interpolateMessage(MESSAGES_ES_AR.banners.gpsDenied, {
          location: activeLocation.name,
        }),
      );
      return;
    }

    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsLoading(false);
        const rounded = roundCoordsForCache(position.coords.latitude, position.coords.longitude);
        const isInPba = isInsidePbaBbox(rounded.latitude, rounded.longitude);
        const gpsLoc: LocationItem = {
          id: `gps:${rounded.latitude.toFixed(2)},${rounded.longitude.toFixed(2)}`,
          name: 'Mi ubicación (GPS)',
          admin1: isInPba ? 'Provincia de Buenos Aires' : 'Fuera de PBA',
          admin2: `${rounded.latitude.toFixed(2)}, ${rounded.longitude.toFixed(2)}`,
          countryCode: 'AR',
          latitude: rounded.latitude,
          longitude: rounded.longitude,
          timezone: DEFAULT_LOCATION_DATA.timezone,
          elevationM: null,
          population: null,
          isInPba,
          isDefault: false,
          isFavorite: false,
        };
        handleSelectLocation(gpsLoc);
      },
      () => {
        setGpsLoading(false);
        setGpsNotice(
          interpolateMessage(MESSAGES_ES_AR.banners.gpsDenied, {
            location: activeLocation.name,
          }),
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  }, [activeLocation.name, handleSelectLocation]);

  const handleClearAllData = useCallback(async () => {
    await clearAllLocalData();
    const freshPrefs = loadPreferences();
    const freshFavs = loadFavorites();
    setPreferences(freshPrefs);
    setFavorites(freshFavs);
    setActiveLocation(DEFAULT_LOCATION);
    resetWeatherData();
    setActiveTab('home');
    setLiveStatusMessage('Datos locales borrados. Se restauró San Pedro como ubicación inicial.');
  }, [resetWeatherData]);

  const handleQuickToggleTheme = () => {
    const nextTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
    updatePreferences({ theme: nextTheme });
    setLiveStatusMessage(`Tema cambiado a modo ${nextTheme === 'dark' ? 'oscuro' : 'claro'}.`);
  };

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        {MESSAGES_ES_AR.skipToContent}
      </a>

      {/* Región viva centralizada para anuncios breves (WCAG 4.1.3) */}
      <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {liveStatusMessage}
      </div>

      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand-location-group">
            <button
              type="button"
              className="location-trigger"
              onClick={() => {
                setLocationModalMounted(true);
                setLocationModalOpen(true);
              }}
              aria-label={`${activeLocation.name}, ${activeLocation.admin1} — ${MESSAGES_ES_AR.header.changeLocation}`}
            >
              <MapPin size={17} aria-hidden="true" />
              <span className="location-trigger-text">
                {activeLocation.name}, {activeLocation.admin1}
              </span>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          </div>

          <nav className="main-nav" aria-label={MESSAGES_ES_AR.nav.label}>
            <ul className="main-nav-list">
              <li>
                <button
                  type="button"
                  className="nav-tab"
                  aria-current={activeTab === 'home' ? 'page' : undefined}
                  onClick={() => handleSelectTab('home')}
                >
                  <CloudSun size={18} aria-hidden="true" />
                  <span>{MESSAGES_ES_AR.nav.home}</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="nav-tab"
                  aria-current={activeTab === 'risks' ? 'page' : undefined}
                  onClick={() => handleSelectTab('risks')}
                >
                  <AlertTriangle size={18} aria-hidden="true" />
                  <span>
                    {MESSAGES_ES_AR.nav.risks}
                    {weatherState.alerts.length > 0 ? ` (${weatherState.alerts.length})` : ''}
                  </span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="nav-tab"
                  aria-current={activeTab === 'map' ? 'page' : undefined}
                  onClick={() => handleSelectTab('map')}
                >
                  <MapIcon size={18} aria-hidden="true" />
                  <span>{MESSAGES_ES_AR.nav.map}</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="nav-tab"
                  aria-current={activeTab === 'settings' ? 'page' : undefined}
                  onClick={() => handleSelectTab('settings')}
                >
                  <Settings size={18} aria-hidden="true" />
                  <span>{MESSAGES_ES_AR.nav.settings}</span>
                </button>
              </li>
            </ul>
          </nav>

          <div className="header-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={handleRequestGps}
              disabled={gpsLoading}
              aria-label={MESSAGES_ES_AR.header.useGps}
            >
              <LocateFixed size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => weatherState.refreshAll(true)}
              disabled={!isOnline || weatherState.refreshing || weatherState.cooldownActive}
              aria-label={MESSAGES_ES_AR.header.refresh}
            >
              <RefreshCw size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={handleQuickToggleTheme}
              aria-label={MESSAGES_ES_AR.header.toggleTheme}
            >
              {resolvedTheme === 'dark' ? (
                <Sun size={17} aria-hidden="true" />
              ) : (
                <Moon size={17} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="app-main">
        <div className="view-header">
          <h1 ref={mainHeadingRef} tabIndex={-1}>
            {activeTab === 'home'
              ? `${activeLocation.name}, ${activeLocation.admin1}`
              : `${TAB_TITLES[activeTab]} · ${activeLocation.name}`}
          </h1>
          {weatherState.refreshing && weatherState.weather && (
            <span className="meta-text">{MESSAGES_ES_AR.header.refreshing}</span>
          )}
        </div>

        <StatusBanners
          isOnline={isOnline}
          isShowingCachedOffline={weatherState.isShowingCachedOffline}
          hasNetworkError={weatherState.hasNetworkError}
          cachedSavedAt={weatherState.cachedSavedAt}
          location={activeLocation}
          weather={weatherState.weather}
          errors={weatherState.errors}
          gpsNotice={gpsNotice}
          pwaUpdateAvailable={pwaUpdateAvailable}
          onApplyPwaUpdate={applyPwaUpdate}
          onDismissPwaUpdate={dismissPwaUpdate}
          onDismissGpsNotice={() => setGpsNotice(null)}
          onBackToSanPedro={() => handleSelectLocation(DEFAULT_LOCATION)}
          onOpenLocationSearch={() => {
            setLocationModalMounted(true);
            setLocationModalOpen(true);
          }}
          onRetryAll={() => weatherState.refreshAll(true)}
        />

        {activeTab === 'home' && (
          <ErrorBoundary fallbackTitle="Error al mostrar la portada">
            <WeatherOverview
              weather={weatherState.weather}
              airQuality={weatherState.airQuality}
              loading={weatherState.loading}
              weatherError={weatherState.errors.weather}
              airQualityError={weatherState.errors.airQuality}
              tempUnit={preferences.tempUnit}
              windUnit={preferences.windUnit}
              isOfflineCache={weatherState.isShowingCachedOffline}
              cachedSavedAt={weatherState.cachedSavedAt}
              onRetryWeather={() => weatherState.retryDomain('weather')}
              onOpenSmokeDetail={() => handleSelectTab('risks')}
            />

            <div className="grid-2">
              <FloodCard
                flood={weatherState.flood}
                loading={weatherState.loading}
                error={weatherState.errors.flood}
                onOpenDetail={() => handleSelectTab('risks')}
                onRetry={() => weatherState.retryDomain('flood')}
              />
              <WildfireCard
                wildfire={weatherState.wildfire}
                loading={weatherState.loading}
                error={weatherState.errors.wildfire}
                onOpenDetail={() => handleSelectTab('risks')}
                onRetry={() => weatherState.retryDomain('wildfire')}
              />
            </div>

            {weatherState.wildfire?.configStatus === 'MISSING_CONFIG' && (
              <div className="banner banner-info" role="status">
                <div className="banner-content">
                  <span>{MESSAGES_ES_AR.banners.firmsMissingConfig}</span>
                </div>
              </div>
            )}

            <AlertsPanel
              alerts={weatherState.alerts}
              compact
              onViewAllAlerts={() => handleSelectTab('risks')}
            />
          </ErrorBoundary>
        )}

        {activeTab === 'risks' && (
          <ErrorBoundary fallbackTitle="Error al mostrar el detalle de riesgos">
            <Suspense
              fallback={
                <section className="card" aria-busy="true">
                  <h2>Cargando detalle de riesgos y avisos...</h2>
                  <div className="skeleton" style={{ height: '240px', width: '100%' }} />
                </section>
              }
            >
              <LazyRisksView
                alerts={weatherState.alerts}
                flood={weatherState.flood}
                wildfire={weatherState.wildfire}
                airQuality={weatherState.airQuality}
                errors={weatherState.errors}
                tempUnit={preferences.tempUnit}
                windUnit={preferences.windUnit}
                isOfflineCache={weatherState.isShowingCachedOffline}
                cachedSavedAt={weatherState.cachedSavedAt}
                onRetryDomain={weatherState.retryDomain}
                onOpenMap={() => handleSelectTab('map')}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'map' && (
          <ErrorBoundary fallbackTitle="Error al cargar el mapa interactivo">
            <Suspense
              fallback={
                <section className="card" aria-busy="true">
                  <h2>Cargando mapa interactivo de Provincia de Buenos Aires...</h2>
                  <div className="skeleton" style={{ height: '320px', width: '100%' }} />
                </section>
              }
            >
              <LazyMapView
                location={activeLocation}
                resolvedTheme={resolvedTheme}
                isOnline={isOnline}
                wildfire={weatherState.wildfire}
                flood={weatherState.flood}
                airQuality={weatherState.airQuality}
                wildfireDays={weatherState.wildfireDays}
                onChangeWildfireDays={weatherState.setWildfireDays}
                isOfflineCache={weatherState.isShowingCachedOffline}
                cachedSavedAt={weatherState.cachedSavedAt}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'settings' && (
          <ErrorBoundary fallbackTitle="Error al mostrar los ajustes">
            <Suspense
              fallback={
                <section className="card" aria-busy="true">
                  <h2>Cargando ajustes y fuentes...</h2>
                  <div className="skeleton" style={{ height: '240px', width: '100%' }} />
                </section>
              }
            >
              <LazySettingsView
                preferences={preferences}
                activeLocation={activeLocation}
                favorites={favorites}
                weather={weatherState.weather}
                airQuality={weatherState.airQuality}
                flood={weatherState.flood}
                wildfire={weatherState.wildfire}
                onUpdatePreferences={updatePreferences}
                onSelectLocation={(loc) => {
                  handleSelectLocation(loc);
                  setActiveTab('home');
                }}
                onRemoveFavorite={handleRemoveFavorite}
                onClearAllData={handleClearAllData}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </main>

      <footer className="app-footer">
        <DisclaimerBanner />
      </footer>

      {locationModalMounted && (
        <Suspense fallback={null}>
          <LazyLocationModal
            open={locationModalOpen}
            isOnline={isOnline}
            activeLocation={activeLocation}
            favorites={favorites}
            onClose={() => setLocationModalOpen(false)}
            onSelectLocation={handleSelectLocation}
            onToggleFavorite={handleToggleFavorite}
            onRequestGps={handleRequestGps}
            gpsLoading={gpsLoading}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
