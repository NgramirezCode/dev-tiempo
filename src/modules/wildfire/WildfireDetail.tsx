import { formatDateTimeAr } from '@shared/risk/datetime';
import {
  formatDistanceKm,
  formatNumberEsAr,
  formatPm25,
  formatTemperature,
  formatWindSpeed,
} from '@shared/risk/units';
import type { AirQualitySnapshot } from '@shared/schemas/airQuality';
import type { TempUnit, WindUnit } from '@shared/schemas/preferences';
import type { WildfireSnapshot } from '@shared/schemas/wildfire';
import { Flame, Map as MapIcon, RefreshCw, Wind } from 'lucide-react';
import { AttributionFooter } from '@/components/AttributionFooter';
import { RiskBadge } from '@/components/RiskBadge';
import { MESSAGES_ES_AR } from '@/i18n/es-AR';
import type { ClientApiError } from '@/services/apiClient';

interface WildfireDetailProps {
  wildfire: WildfireSnapshot | null;
  airQuality: AirQualitySnapshot | null;
  error: ClientApiError | null;
  tempUnit: TempUnit;
  windUnit: WindUnit;
  isOfflineCache: boolean;
  cachedSavedAt: string | null;
  onRetry: () => void;
  onOpenMap: () => void;
}

export function WildfireDetail({
  wildfire,
  airQuality,
  error,
  tempUnit,
  windUnit,
  isOfflineCache,
  cachedSavedAt,
  onRetry,
  onOpenMap,
}: WildfireDetailProps) {
  if (!wildfire) {
    return (
      <section className="card" role="alert">
        <div className="card-title-row">
          <Flame size={20} aria-hidden="true" />
          <h2>{MESSAGES_ES_AR.wildfire.detailTitle}</h2>
        </div>
        <p className="meta-text">
          {error?.userMessage ?? 'Sin datos disponibles del módulo de incendios en este momento.'}
        </p>
        <div>
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>{MESSAGES_ES_AR.common.retry}</span>
          </button>
        </div>
      </section>
    );
  }

  const smoke = airQuality?.current ?? wildfire.smokeMetrics;

  return (
    <section className="card" aria-labelledby="wildfire-detail-heading">
      <div className="card-header">
        <span className="card-title-row">
          <Flame size={20} aria-hidden="true" />
          <h2 id="wildfire-detail-heading">{MESSAGES_ES_AR.wildfire.detailTitle}</h2>
        </span>
        <RiskBadge level={wildfire.level} prefix={`Puntaje ${wildfire.score}/100`} />
      </div>

      {wildfire.configStatus === 'MISSING_CONFIG' && (
        <div className="banner banner-info" role="status">
          <span>
            Focos satelitales NASA FIRMS no habilitados en este servidor. El nivel actual refleja la
            Regla 30-30-30, los días secos y la presencia de humo (CAMS).
          </span>
        </div>
      )}

      {/* Regla 30-30-30 */}
      <div>
        <h3 style={{ marginBottom: '0.25rem' }}>
          {MESSAGES_ES_AR.wildfire.rule303030} ({wildfire.rule303030.conditionsMet}/3 activas)
        </h3>
        <p className="meta-text" style={{ marginBottom: '0.5rem' }}>
          Valores correspondientes a la hora pico más desfavorable evaluada en las próximas 24 h
          (co-ocurrencia horaria de temperatura, humedad y viento)
          {wildfire.rule303030.evaluatedAt
            ? ` · Hora evaluada: ${formatDateTimeAr(wildfire.rule303030.evaluatedAt)}`
            : ''}
          .
        </p>
        <div className="rule-grid">
          <div className={`rule-pill ${wildfire.rule303030.tempOver30 ? 'rule-pill-active' : ''}`}>
            <span>{tempUnit === 'F' ? 'Temperatura > 86 °F' : 'Temperatura > 30 °C'}</span>
            <strong className="tabular-nums">
              {formatTemperature(wildfire.rule303030.temperatureC, tempUnit, 1)}{' '}
              {wildfire.rule303030.tempOver30 ? '(Activa)' : '(Normal)'}
            </strong>
          </div>
          <div
            className={`rule-pill ${wildfire.rule303030.humidityUnder30 ? 'rule-pill-active' : ''}`}
          >
            <span>Humedad &lt; 30 %</span>
            <strong className="tabular-nums">
              {wildfire.rule303030.humidityPct !== null
                ? `${Math.round(wildfire.rule303030.humidityPct)} %`
                : '—'}{' '}
              {wildfire.rule303030.humidityUnder30 ? '(Activa)' : '(Normal)'}
            </strong>
          </div>
          <div className={`rule-pill ${wildfire.rule303030.windOver30 ? 'rule-pill-active' : ''}`}>
            <span>{windUnit === 'ms' ? 'Viento > 8,3 m/s' : 'Viento > 30 km/h'}</span>
            <strong className="tabular-nums">
              {formatWindSpeed(wildfire.rule303030.windSpeedKmh, windUnit)}{' '}
              {wildfire.rule303030.windOver30 ? '(Activa)' : '(Normal)'}
            </strong>
          </div>
          <div className="rule-pill">
            <span>{MESSAGES_ES_AR.wildfire.dryDays}</span>
            <strong className="tabular-nums">
              {wildfire.dryDaysCount !== null ? `${wildfire.dryDaysCount} días` : '—'}
            </strong>
          </div>
        </div>
      </div>

      {/* Conteo de focos satelitales */}
      <div className="metrics-grid">
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.wildfire.hotspots15km}</span>
          <span className="metric-value tabular-nums">
            {wildfire.nearbyCounts.within15kmTotal} ({wildfire.nearbyCounts.within15kmReliable}{' '}
            alta/nom.)
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.wildfire.hotspots50km}</span>
          <span className="metric-value tabular-nums">
            {wildfire.nearbyCounts.within50kmTotal} ({wildfire.nearbyCounts.within50kmReliable}{' '}
            alta/nom.)
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.wildfire.nearestHotspot}</span>
          <span className="metric-value tabular-nums">
            {formatDistanceKm(wildfire.nearbyCounts.nearestHotspotKm)}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">Total focos en PBA y Delta</span>
          <span className="metric-value tabular-nums">{wildfire.hotspots.length}</span>
        </div>
      </div>

      {/* Detalle de calidad del aire y humo */}
      <div
        style={{
          padding: '0.75rem',
          borderRadius: 'var(--radius-md)',
          backgroundColor: 'var(--surface-subtle)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
        }}
      >
        <div className="card-header">
          <span className="card-title-row">
            <Wind size={18} aria-hidden="true" />
            <h3>{MESSAGES_ES_AR.wildfire.smokeSection}</h3>
          </span>
          {airQuality && (
            <RiskBadge
              level={airQuality.current.category}
              labelOverride={airQuality.current.categoryLabelEs}
            />
          )}
        </div>
        <div className="metrics-grid">
          <div className="metric-item">
            <span className="metric-label">US AQI</span>
            <span className="metric-value tabular-nums">
              {smoke?.usAqi !== null && smoke?.usAqi !== undefined ? Math.round(smoke.usAqi) : '—'}
            </span>
          </div>
          <div className="metric-item">
            <span className="metric-label">PM2.5</span>
            <span className="metric-value tabular-nums">{formatPm25(smoke?.pm25)}</span>
          </div>
          <div className="metric-item">
            <span className="metric-label">PM10</span>
            <span className="metric-value tabular-nums">{formatPm25(smoke?.pm10)}</span>
          </div>
          <div className="metric-item">
            <span className="metric-label">Monóxido de carbono (CO)</span>
            <span className="metric-value tabular-nums">
              {smoke?.carbonMonoxide !== null && smoke?.carbonMonoxide !== undefined
                ? `${formatNumberEsAr(smoke.carbonMonoxide, 0)} μg/m³`
                : '—'}
            </span>
          </div>
        </div>
      </div>

      {wildfire.factors.length > 0 && (
        <div>
          <h3 style={{ marginBottom: '0.5rem' }}>Factores considerados</h3>
          <ul className="factors-list">
            {wildfire.factors.map((factor) => (
              <li key={factor.id} className="factor-row">
                <span>{factor.label}</span>
                <span className="tabular-nums" style={{ fontWeight: 600 }}>
                  {factor.valueFormatted}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <button type="button" className="btn btn-primary" onClick={onOpenMap}>
          <MapIcon size={16} aria-hidden="true" />
          <span>{MESSAGES_ES_AR.wildfire.viewOnMap}</span>
        </button>
      </div>

      <div>
        <h3 style={{ marginBottom: '0.25rem' }}>{MESSAGES_ES_AR.wildfire.limitationsTitle}</h3>
        <ul className="limitations-list">
          {wildfire.limitations.map((lim) => (
            <li key={lim}>{lim}</li>
          ))}
        </ul>
      </div>

      <AttributionFooter
        attributions={wildfire.attributions}
        isOfflineCache={isOfflineCache}
        cachedSavedAt={cachedSavedAt}
      />
    </section>
  );
}
