import { formatCalendarDateAr, formatDateTimeAr, formatTimeAr } from '@shared/risk/datetime';
import {
  formatPm25,
  formatPrecipitationMm,
  formatTemperature,
  formatWindDirectionCardinal,
  formatWindSpeed,
} from '@shared/risk/units';
import type { AirQualitySnapshot } from '@shared/schemas/airQuality';
import type { TempUnit, WindUnit } from '@shared/schemas/preferences';
import type { WeatherSnapshot } from '@shared/schemas/weather';
import { ChevronRight, RefreshCw, Wind } from 'lucide-react';
import { useState } from 'react';
import { AttributionFooter } from '@/components/AttributionFooter';
import { RiskBadge } from '@/components/RiskBadge';
import { WeatherIcon } from '@/components/WeatherIcon';
import { MESSAGES_ES_AR } from '@/i18n/es-AR';
import type { ClientApiError } from '@/services/apiClient';

interface WeatherOverviewProps {
  weather: WeatherSnapshot | null;
  airQuality: AirQualitySnapshot | null;
  loading: boolean;
  weatherError: ClientApiError | null;
  airQualityError: ClientApiError | null;
  tempUnit: TempUnit;
  windUnit: WindUnit;
  isOfflineCache: boolean;
  cachedSavedAt: string | null;
  onRetryWeather: () => void;
  onOpenSmokeDetail: () => void;
}

export function WeatherOverview({
  weather,
  airQuality,
  loading,
  weatherError,
  airQualityError,
  tempUnit,
  windUnit,
  isOfflineCache,
  cachedSavedAt,
  onRetryWeather,
  onOpenSmokeDetail,
}: WeatherOverviewProps) {
  const [showFull48h, setShowFull48h] = useState(false);

  if (loading && !weather) {
    return (
      <>
        <section
          className="card weather-skeleton-hero"
          aria-busy="true"
          aria-label="Cargando clima actual"
        >
          <div className="skeleton" style={{ height: '24px', width: '45%' }} />
          <div className="skeleton" style={{ height: '72px', width: '100%' }} />
          <div className="skeleton" style={{ height: '48px', width: '100%' }} />
        </section>
        <div className="card weather-skeleton-aq" aria-hidden="true">
          <div className="skeleton" style={{ height: '24px', width: '70%' }} />
        </div>
        <section className="card weather-skeleton-hourly" aria-hidden="true">
          <div className="skeleton" style={{ height: '22px', width: '40%' }} />
          <div className="skeleton" style={{ height: '140px', width: '100%' }} />
        </section>
        <section className="card weather-skeleton-daily" aria-hidden="true">
          <div className="skeleton" style={{ height: '22px', width: '35%' }} />
          <div className="skeleton" style={{ height: '290px', width: '100%' }} />
        </section>
      </>
    );
  }

  if (!weather) {
    return (
      <section className="card" role="alert">
        <h2>No pudimos obtener el clima actual</h2>
        <p className="meta-text">
          {weatherError?.userMessage ??
            'Ocurrió un error al consultar el pronóstico meteorológico.'}
        </p>
        <div>
          <button type="button" className="btn btn-primary" onClick={onRetryWeather}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>{MESSAGES_ES_AR.common.retry}</span>
          </button>
        </div>
      </section>
    );
  }

  const { current } = weather;
  const windCardinal = formatWindDirectionCardinal(current.windDirectionDeg);

  return (
    <>
      {/* Tarjeta principal de clima actual */}
      <section className="card" aria-labelledby="weather-current-heading">
        <div className="card-header">
          <h2 id="weather-current-heading">{MESSAGES_ES_AR.weather.currentTitle}</h2>
          <span className="meta-text tabular-nums">{formatDateTimeAr(current.time)}</span>
        </div>

        <div className="weather-hero-grid">
          <div className="hero-temp-block">
            <WeatherIcon weatherCode={current.weatherCode} isDay={current.isDay} size={46} />
            <div>
              <div className="hero-temp tabular-nums">
                {formatTemperature(current.temperatureC, tempUnit, 1)}
              </div>
              <div className="meta-text">{current.conditionLabelEs}</div>
            </div>
          </div>

          <div className="metrics-grid">
            <div className="metric-item">
              <span className="metric-label">{MESSAGES_ES_AR.weather.feelsLike}</span>
              <span className="metric-value tabular-nums">
                {formatTemperature(current.apparentTemperatureC, tempUnit, 1)}
              </span>
            </div>
            <div className="metric-item">
              <span className="metric-label">{MESSAGES_ES_AR.weather.humidity}</span>
              <span className="metric-value tabular-nums">
                {current.relativeHumidityPct !== null
                  ? `${Math.round(current.relativeHumidityPct)} %`
                  : '—'}
              </span>
            </div>
            <div className="metric-item">
              <span className="metric-label">{MESSAGES_ES_AR.weather.wind}</span>
              <span className="metric-value tabular-nums">
                {formatWindSpeed(current.windSpeedKmh, windUnit)}{' '}
                {windCardinal !== '—' ? windCardinal : ''}
              </span>
            </div>
            <div className="metric-item">
              <span className="metric-label">{MESSAGES_ES_AR.weather.gusts}</span>
              <span className="metric-value tabular-nums">
                {formatWindSpeed(current.windGustsKmh, windUnit)}
              </span>
            </div>
          </div>
        </div>

        <AttributionFooter
          attributions={[weather.attribution]}
          isOfflineCache={isOfflineCache}
          cachedSavedAt={cachedSavedAt}
        />
      </section>

      {/* Badge / tarjeta compacta de Calidad del Aire y Humo en portada (RF-07) */}
      <button type="button" className="aq-compact-card" onClick={onOpenSmokeDetail}>
        <span className="aq-compact-metrics">
          <span className="card-title-row">
            <Wind size={18} aria-hidden="true" />
            <strong>{MESSAGES_ES_AR.weather.airQualityTitle}:</strong>
          </span>
          {airQuality ? (
            <>
              <RiskBadge
                level={airQuality.current.category}
                labelOverride={airQuality.current.categoryLabelEs}
              />
              <span className="meta-text tabular-nums">
                US AQI{' '}
                {airQuality.current.usAqi !== null ? Math.round(airQuality.current.usAqi) : '—'}
                {' · '}PM2.5 {formatPm25(airQuality.current.pm25)}
              </span>
            </>
          ) : (
            <span className="meta-text">
              {airQualityError
                ? MESSAGES_ES_AR.weather.airQualityUnavailable
                : MESSAGES_ES_AR.common.loading}
            </span>
          )}
        </span>
        <span className="card-title-row" style={{ color: 'var(--primary)', fontWeight: 600 }}>
          <span>{MESSAGES_ES_AR.weather.viewSmokeDetail}</span>
          <ChevronRight size={16} aria-hidden="true" />
        </span>
      </button>

      {/* Pronóstico horario (24 h inicial + expansión a 48 h para reducir DOM/TBT móvil) */}
      {weather.hourly.length > 0 && (
        <section className="card" aria-labelledby="hourly-forecast-heading">
          <div className="card-header">
            <h2 id="hourly-forecast-heading">
              {showFull48h && weather.hourly.length > 24
                ? MESSAGES_ES_AR.weather.hourlyTitle48h
                : MESSAGES_ES_AR.weather.hourlyTitle24h}
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className="meta-text">Deslizá horizontalmente</span>
              {weather.hourly.length > 24 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: '34px', padding: '0.2rem 0.65rem', fontSize: '0.8125rem' }}
                  aria-expanded={showFull48h}
                  onClick={() => setShowFull48h((v) => !v)}
                >
                  {showFull48h ? 'Ver 24 h' : 'Ver 48 h'}
                </button>
              )}
            </div>
          </div>
          <div
            className="hourly-strip"
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Franja horaria desplazable por teclado (WCAG 2.1.1)
            tabIndex={0}
            role="region"
            aria-label={`Pronóstico horario para las próximas ${showFull48h ? 48 : 24} horas`}
          >
            {weather.hourly.slice(0, showFull48h ? 48 : 24).map((point) => (
              <div key={point.time} className="hourly-item tabular-nums">
                <strong>{formatTimeAr(point.time)}</strong>
                <WeatherIcon weatherCode={point.weatherCode} size={20} />
                <span>{formatTemperature(point.temperatureC, tempUnit, 0)}</span>
                <span className="meta-text">
                  {point.precipitationProbabilityPct !== null
                    ? `${Math.round(point.precipitationProbabilityPct)} %`
                    : formatPrecipitationMm(point.precipitationMm)}
                </span>
                <span className="meta-text">{formatWindSpeed(point.windSpeedKmh, windUnit)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Pronóstico diario 7 días */}
      {weather.daily.length > 0 && (
        <section className="card below-fold-section" aria-labelledby="daily-forecast-heading">
          <h2 id="daily-forecast-heading">{MESSAGES_ES_AR.weather.dailyTitle}</h2>
          <ul className="daily-list">
            {weather.daily.map((day, idx) => (
              <li key={day.date} className="daily-row tabular-nums">
                <strong>{idx === 0 ? 'Hoy' : formatCalendarDateAr(day.date, true)}</strong>
                <WeatherIcon weatherCode={day.weatherCode} size={20} />
                <span>
                  {formatTemperature(day.temperatureMinC, tempUnit, 0)} /{' '}
                  <strong>{formatTemperature(day.temperatureMaxC, tempUnit, 0)}</strong>
                </span>
                <span className="meta-text" style={{ textAlign: 'right' }}>
                  {formatPrecipitationMm(day.precipitationSumMm)}
                  {day.precipitationProbabilityMaxPct !== null
                    ? ` (${Math.round(day.precipitationProbabilityMaxPct)} %)`
                    : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
