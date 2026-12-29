import { formatDateTimeAr } from '@shared/risk/datetime';
import type { LocationItem } from '@shared/schemas/location';
import type { WeatherSnapshot } from '@shared/schemas/weather';
import type { WildfireSnapshot } from '@shared/schemas/wildfire';
import { AlertTriangle, Compass, Info, MapPinOff, RefreshCw, WifiOff } from 'lucide-react';
import { interpolateMessage, MESSAGES_ES_AR } from '@/i18n/es-AR';
import type { DomainErrors } from '@/services/useWeatherData';

interface StatusBannersProps {
  isOnline: boolean;
  isShowingCachedOffline: boolean;
  cachedSavedAt: string | null;
  location: LocationItem;
  weather: WeatherSnapshot | null;
  wildfire: WildfireSnapshot | null;
  errors: DomainErrors;
  gpsNotice: string | null;
  onDismissGpsNotice: () => void;
  onBackToSanPedro: () => void;
  onOpenLocationSearch: () => void;
  onRetryAll: () => void;
}

/**
 * Cobertura visual explícita de los 7 casos borde obligatorios (docs/01 §3).
 */
export function StatusBanners({
  isOnline,
  isShowingCachedOffline,
  cachedSavedAt,
  location,
  weather,
  wildfire,
  errors,
  gpsNotice,
  onDismissGpsNotice,
  onBackToSanPedro,
  onOpenLocationSearch,
  onRetryAll,
}: StatusBannersProps) {
  const rateLimitErr =
    [errors.weather, errors.airQuality, errors.flood, errors.wildfire].find(
      (e) => e?.code === 'RATE_LIMITED',
    ) ?? null;

  const isFallbackWeather = weather?.attribution.isFallback === true;
  const isFirmsMissingConfig = wildfire?.configStatus === 'MISSING_CONFIG';
  const showOffline = !isOnline || isShowingCachedOffline;

  if (
    !showOffline &&
    location.isInPba &&
    !isFallbackWeather &&
    !rateLimitErr &&
    !gpsNotice &&
    !isFirmsMissingConfig
  ) {
    return null;
  }

  return (
    <div className="banners-stack">
      {/* Caso borde 1: Modo offline */}
      {showOffline && (
        <div className="banner banner-danger" role="alert">
          <div className="banner-content">
            <WifiOff size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>{MESSAGES_ES_AR.banners.offlineTitle}: </strong>
              {cachedSavedAt
                ? interpolateMessage(MESSAGES_ES_AR.banners.offlineBody, {
                    timestamp: formatDateTimeAr(cachedSavedAt),
                  })
                : MESSAGES_ES_AR.banners.offlineEmpty}
            </div>
          </div>
          {isOnline && (
            <button type="button" className="btn btn-secondary" onClick={onRetryAll}>
              <RefreshCw size={15} aria-hidden="true" />
              <span>{MESSAGES_ES_AR.common.retry}</span>
            </button>
          )}
        </div>
      )}

      {/* Caso borde 3: Límite de uso superado (HTTP 429) */}
      {rateLimitErr && (
        <div className="banner banner-warning" role="alert">
          <div className="banner-content">
            <AlertTriangle
              size={18}
              aria-hidden="true"
              style={{ flexShrink: 0, marginTop: '2px' }}
            />
            <div>
              {interpolateMessage(MESSAGES_ES_AR.banners.rateLimited, {
                minutes: Math.max(1, Math.ceil((rateLimitErr.retryAfterSeconds ?? 60) / 60)),
              })}
            </div>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onRetryAll}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>{MESSAGES_ES_AR.common.retry}</span>
          </button>
        </div>
      )}

      {/* Caso borde 2: Fallback automático MET Norway */}
      {isFallbackWeather && (
        <div className="banner banner-info" role="status">
          <div className="banner-content">
            <Info size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{MESSAGES_ES_AR.banners.fallbackActive}</span>
          </div>
        </div>
      )}

      {/* Caso borde 5: Falta FIRMS_MAP_KEY (MISSING_CONFIG) */}
      {isFirmsMissingConfig && (
        <div className="banner banner-info" role="status">
          <div className="banner-content">
            <Info size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{MESSAGES_ES_AR.banners.firmsMissingConfig}</span>
          </div>
        </div>
      )}

      {/* Caso borde 6: Zona fuera de Provincia de Buenos Aires */}
      {!location.isInPba && (
        <div className="banner banner-warning" role="status">
          <div className="banner-content">
            <Compass size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>{MESSAGES_ES_AR.banners.outsidePbaTitle}: </strong>
              {MESSAGES_ES_AR.banners.outsidePbaBody}
            </div>
          </div>
          <button type="button" className="btn btn-primary" onClick={onBackToSanPedro}>
            {MESSAGES_ES_AR.banners.backToSanPedro}
          </button>
        </div>
      )}

      {/* Caso borde 4: GPS denegado o no disponible */}
      {gpsNotice && (
        <div className="banner banner-info" role="status">
          <div className="banner-content">
            <MapPinOff size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{gpsNotice}</span>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" onClick={onOpenLocationSearch}>
              Elegir localidad
            </button>
            <button type="button" className="btn btn-secondary" onClick={onDismissGpsNotice}>
              {MESSAGES_ES_AR.common.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
