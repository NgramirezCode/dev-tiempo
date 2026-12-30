import { formatDateTimeAr } from '@shared/risk/datetime';
import type { LocationItem } from '@shared/schemas/location';
import type { WeatherSnapshot } from '@shared/schemas/weather';
import {
  AlertTriangle,
  Compass,
  Info,
  MapPinOff,
  RefreshCw,
  ServerCrash,
  WifiOff,
} from 'lucide-react';
import { interpolateMessage, MESSAGES_ES_AR } from '@/i18n/es-AR';
import type { DomainErrors } from '@/services/useWeatherData';

interface StatusBannersProps {
  isOnline: boolean;
  isShowingCachedOffline: boolean;
  hasNetworkError?: boolean;
  cachedSavedAt: string | null;
  location: LocationItem;
  weather: WeatherSnapshot | null;
  errors: DomainErrors;
  gpsNotice: string | null;
  pwaUpdateAvailable?: boolean;
  onApplyPwaUpdate?: () => void;
  onDismissPwaUpdate?: () => void;
  onDismissGpsNotice: () => void;
  onBackToSanPedro: () => void;
  onOpenLocationSearch: () => void;
  onRetryAll: () => void;
}

/**
 * Cobertura visual explícita de los casos borde de red, servidor, cuotas y ubicación (docs/01 §3).
 */
export function StatusBanners({
  isOnline,
  isShowingCachedOffline,
  hasNetworkError = false,
  cachedSavedAt,
  location,
  weather,
  errors,
  gpsNotice,
  pwaUpdateAvailable = false,
  onApplyPwaUpdate,
  onDismissPwaUpdate,
  onDismissGpsNotice,
  onBackToSanPedro,
  onOpenLocationSearch,
  onRetryAll,
}: StatusBannersProps) {
  const rateLimitErr =
    [errors.weather, errors.airQuality, errors.flood, errors.wildfire].find(
      (e) => e?.code === 'RATE_LIMITED',
    ) ?? null;

  const serverErr =
    [errors.weather, errors.flood, errors.wildfire].find(
      (e) => e !== null && !e.isNetworkError && e.httpStatus >= 500,
    ) ?? null;

  const isFallbackWeather = weather?.attribution.isFallback === true;
  const showOffline = !isOnline || isShowingCachedOffline || hasNetworkError;
  const showServerError = !showOffline && serverErr !== null;

  if (
    !showOffline &&
    !showServerError &&
    location.isInPba &&
    !isFallbackWeather &&
    !rateLimitErr &&
    !gpsNotice &&
    !pwaUpdateAvailable
  ) {
    return null;
  }

  return (
    <div className="banners-stack">
      {/* Aviso controlado de nueva versión PWA disponible (AUD-34) */}
      {pwaUpdateAvailable && (
        <div className="banner banner-info" role="status">
          <div className="banner-content">
            <RefreshCw size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{MESSAGES_ES_AR.banners.pwaUpdateAvailable}</span>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {onApplyPwaUpdate && (
              <button type="button" className="btn btn-primary" onClick={onApplyPwaUpdate}>
                {MESSAGES_ES_AR.banners.pwaUpdateNow}
              </button>
            )}
            {onDismissPwaUpdate && (
              <button type="button" className="btn btn-secondary" onClick={onDismissPwaUpdate}>
                {MESSAGES_ES_AR.banners.pwaUpdateLater}
              </button>
            )}
          </div>
        </div>
      )}
      {/* Caso borde 1: Modo offline o fallo de transporte sin respuesta HTTP */}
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

      {/* Error de servidor / servicio temporalmente no disponible (HTTP 5xx con red activa) */}
      {showServerError && serverErr && (
        <div className="banner banner-danger" role="alert">
          <div className="banner-content">
            <ServerCrash size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>{MESSAGES_ES_AR.banners.serverErrorTitle}: </strong>
              {cachedSavedAt
                ? interpolateMessage(MESSAGES_ES_AR.banners.serverErrorCachedBody, {
                    status: serverErr.httpStatus,
                    timestamp: formatDateTimeAr(cachedSavedAt),
                  })
                : interpolateMessage(MESSAGES_ES_AR.banners.serverErrorBody, {
                    status: serverErr.httpStatus,
                  })}
            </div>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onRetryAll}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>{MESSAGES_ES_AR.common.retry}</span>
          </button>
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
