import { formatCalendarDateAr } from '@shared/risk/datetime';
import { formatDischargeM3s, formatNumberEsAr, formatPrecipitationMm } from '@shared/risk/units';
import type { FloodRiskSnapshot } from '@shared/schemas/flood';
import { RefreshCw, Waves } from 'lucide-react';
import { AttributionFooter } from '@/components/AttributionFooter';
import { RiskBadge } from '@/components/RiskBadge';
import { MESSAGES_ES_AR } from '@/i18n/es-AR';
import type { ClientApiError } from '@/services/apiClient';

interface FloodDetailProps {
  flood: FloodRiskSnapshot | null;
  error: ClientApiError | null;
  isOfflineCache: boolean;
  cachedSavedAt: string | null;
  onRetry: () => void;
}

export function FloodDetail({
  flood,
  error,
  isOfflineCache,
  cachedSavedAt,
  onRetry,
}: FloodDetailProps) {
  if (!flood) {
    return (
      <section className="card" role="alert">
        <div className="card-title-row">
          <Waves size={20} aria-hidden="true" />
          <h2>{MESSAGES_ES_AR.flood.detailTitle}</h2>
        </div>
        <p className="meta-text">
          {error?.userMessage ?? 'Sin datos disponibles del modelo hidrológico en este momento.'}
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

  const maxSeriesVal = Math.max(
    1,
    ...flood.dischargeSeries.map((pt) => pt.dischargeM3s ?? 0),
    flood.fluvialMetrics.baselineP90M3s ?? 0,
  );

  return (
    <section className="card" aria-labelledby="flood-detail-heading">
      <div className="card-header">
        <span className="card-title-row">
          <Waves size={20} aria-hidden="true" />
          <h2 id="flood-detail-heading">{MESSAGES_ES_AR.flood.detailTitle}</h2>
        </span>
        <RiskBadge level={flood.level} prefix={`Puntaje ${flood.score}/100`} />
      </div>

      {flood.status === 'degraded' && (
        <div className="banner banner-info" role="status">
          <span>
            Evaluación parcial (degradada): alguna sub-fuente no estuvo disponible en la última
            consulta.
          </span>
        </div>
      )}

      <div className="metrics-grid">
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.pluvialIndex}</span>
          <span className="metric-value tabular-nums">
            {flood.pluvialSubIndex !== null ? `${flood.pluvialSubIndex} / 100` : '—'}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.fluvialIndex}</span>
          <span className="metric-value tabular-nums">
            {flood.fluvialSubIndex !== null
              ? `${flood.fluvialSubIndex} / 100`
              : flood.fluvialApplicable
                ? '—'
                : 'No aplica'}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.rain24h}</span>
          <span className="metric-value tabular-nums">
            {formatPrecipitationMm(flood.pluvialMetrics.rain24hMm)}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.rain72h}</span>
          <span className="metric-value tabular-nums">
            {formatPrecipitationMm(flood.pluvialMetrics.rain72hMm)}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.rain7d}</span>
          <span className="metric-value tabular-nums">
            {formatPrecipitationMm(flood.pluvialMetrics.rain7dAntecedentMm)}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.currentDischarge}</span>
          <span className="metric-value tabular-nums">
            {formatDischargeM3s(flood.fluvialMetrics.currentDischargeM3s)}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.peak7d}</span>
          <span className="metric-value tabular-nums">
            {formatDischargeM3s(flood.fluvialMetrics.peakForecast7dM3s)}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.median365}</span>
          <span className="metric-value tabular-nums">
            {formatDischargeM3s(flood.fluvialMetrics.baselineP50M3s)}
            {flood.fluvialMetrics.ratioToMedian !== null
              ? ` (${formatNumberEsAr(flood.fluvialMetrics.ratioToMedian, 2)}×)`
              : ''}
          </span>
        </div>
      </div>

      {/* Gráfico simple accesible de caudal GloFAS (7 d pasados + 14 d previstos) */}
      {flood.fluvialApplicable && flood.dischargeSeries.length > 0 && (
        <figure className="chart-box">
          <svg
            role="img"
            aria-label="Evolución del caudal fluvial GloFAS de los últimos 7 días y próximos 14 días"
            viewBox={`0 0 ${Math.max(320, flood.dischargeSeries.length * 24)} 120`}
            style={{ width: '100%', height: '120px', display: 'block' }}
          >
            <title>Caudal fluvial diario GloFAS (m³/s)</title>
            {flood.fluvialMetrics.baselineP90M3s !== null && (
              <line
                x1="0"
                x2={Math.max(320, flood.dischargeSeries.length * 24)}
                y1={105 - (flood.fluvialMetrics.baselineP90M3s / maxSeriesVal) * 90}
                y2={105 - (flood.fluvialMetrics.baselineP90M3s / maxSeriesVal) * 90}
                stroke="var(--risk-high-border)"
                strokeDasharray="4 4"
                strokeWidth="1.5"
              />
            )}
            {flood.dischargeSeries.map((pt, i) => {
              const val = pt.dischargeM3s ?? 0;
              const barHeight = Math.max(2, (val / maxSeriesVal) * 90);
              const x = i * 24 + 4;
              const y = 105 - barHeight;
              return (
                <rect
                  key={pt.date}
                  x={x}
                  y={y}
                  width="16"
                  height={barHeight}
                  rx="3"
                  fill={pt.isForecast ? 'var(--primary)' : 'var(--text-secondary)'}
                  opacity={pt.isForecast ? 0.9 : 0.55}
                >
                  <title>
                    {`${formatCalendarDateAr(pt.date, false)}: ${formatDischargeM3s(pt.dischargeM3s)}`}
                  </title>
                </rect>
              );
            })}
          </svg>
          <figcaption className="meta-text" style={{ marginTop: '4px' }}>
            Barras grises: últimos 7 días · Barras azules: pronóstico 14 días · Línea punteada:
            percentil 90 anual ({formatDischargeM3s(flood.fluvialMetrics.baselineP90M3s)}).
          </figcaption>
        </figure>
      )}

      {flood.factors.length > 0 && (
        <div>
          <h3 style={{ marginBottom: '0.5rem' }}>Factores considerados</h3>
          <ul className="factors-list">
            {flood.factors.map((factor) => (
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
        <h3 style={{ marginBottom: '0.25rem' }}>{MESSAGES_ES_AR.flood.limitationsTitle}</h3>
        <ul className="limitations-list">
          {flood.limitations.map((lim) => (
            <li key={lim}>{lim}</li>
          ))}
        </ul>
      </div>

      <AttributionFooter
        attributions={flood.attributions}
        isOfflineCache={isOfflineCache}
        cachedSavedAt={cachedSavedAt}
      />
    </section>
  );
}
