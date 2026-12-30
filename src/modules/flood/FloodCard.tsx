import { RISK_LEVEL_LABELS_ES } from '@shared/risk/scoring';
import {
  formatDischargeM3s,
  formatHeightM,
  formatPrecipitationMm,
  formatSignedDeltaM,
} from '@shared/risk/units';
import type { FloodRiskSnapshot } from '@shared/schemas/flood';
import type { HydrologyTrend } from '@shared/schemas/hydrology';
import { ChevronRight, RefreshCw, Waves } from 'lucide-react';
import { RiskBadge } from '@/components/RiskBadge';
import { MESSAGES_ES_AR } from '@/i18n/es-AR';
import type { ClientApiError } from '@/services/apiClient';

interface FloodCardProps {
  flood: FloodRiskSnapshot | null;
  loading: boolean;
  error: ClientApiError | null;
  onOpenDetail: () => void;
  onRetry: () => void;
}

const TREND_SHORT_ES: Record<HydrologyTrend, string> = {
  rising: 'Crece',
  steady: 'Estac.',
  falling: 'Baja',
  unknown: '',
};

export function FloodCard({ flood, loading, error, onOpenDetail, onRetry }: FloodCardProps) {
  if (loading && !flood) {
    return (
      <section
        className="card"
        aria-busy="true"
        aria-label="Cargando riesgo de inundación"
        style={{ minHeight: '152px' }}
      >
        <div className="skeleton" style={{ height: '24px', width: '60%' }} />
        <div className="skeleton" style={{ height: '44px', width: '100%' }} />
        <div className="skeleton" style={{ height: '22px', width: '100%' }} />
      </section>
    );
  }

  if (!flood) {
    return (
      <section className="card" role="alert">
        <div className="card-title-row">
          <Waves size={18} aria-hidden="true" />
          <h2>{MESSAGES_ES_AR.flood.title}</h2>
        </div>
        <p className="meta-text">
          {error?.userMessage ?? 'No pudimos evaluar el riesgo de inundación en este momento.'}
        </p>
        <div>
          <button type="button" className="btn btn-secondary" onClick={onRetry}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>{MESSAGES_ES_AR.common.retry}</span>
          </button>
        </div>
      </section>
    );
  }

  const station = flood.primaryStation ?? null;
  const bluffZone = flood.topographicZones?.find((z) => z.zone === 'bluff_urban');
  const riverfrontZone = flood.topographicZones?.find((z) => z.zone === 'riverfront_lowland');
  const islandsZone = flood.topographicZones?.find((z) => z.zone === 'delta_islands');
  const trendLabel = station ? TREND_SHORT_ES[station.trend] : '';

  return (
    <section className="card card-interactive-section" aria-labelledby="flood-card-heading">
      <div className="card-header" style={{ width: '100%' }}>
        <span className="card-title-row">
          <Waves size={18} aria-hidden="true" />
          <h2 id="flood-card-heading" style={{ fontSize: '1rem' }}>
            {MESSAGES_ES_AR.flood.title}
          </h2>
        </span>
        <RiskBadge level={flood.level} />
      </div>

      <div
        className="metrics-grid"
        style={{ width: '100%', gridTemplateColumns: 'repeat(2, 1fr)' }}
      >
        <div className="metric-item">
          <span className="metric-label">
            {station ? `Puerto ${station.name} (INA)` : MESSAGES_ES_AR.flood.currentDischarge}
          </span>
          <span className="metric-value tabular-nums">
            {station
              ? `${formatHeightM(station.heightM)}${trendLabel ? ` · ${trendLabel}` : ''}`
              : flood.fluvialApplicable
                ? formatDischargeM3s(flood.fluvialMetrics.currentDischargeM3s)
                : 'Solo pluvial'}
          </span>
          {station && station.alertLevelM !== null && (
            <span className="meta-text tabular-nums">
              {station.isStale
                ? `Dato antiguo (> 24 h) · Alerta ${formatHeightM(station.alertLevelM)}`
                : `Alerta ${formatHeightM(station.alertLevelM)}${
                    station.delta24hM !== null
                      ? ` (${formatSignedDeltaM(station.delta24hM)} 24 h)`
                      : ''
                  }`}
            </span>
          )}
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.rain24h}</span>
          <span className="metric-value tabular-nums">
            {formatPrecipitationMm(flood.pluvialMetrics.rain24hMm)}
          </span>
          {flood.sudestadaMetrics?.active && (
            <span className="meta-text">Sudestada SE/S activa</span>
          )}
        </div>
      </div>

      {bluffZone && riverfrontZone && islandsZone ? (
        <div className="meta-text">
          Barranca: <strong>{RISK_LEVEL_LABELS_ES[bluffZone.level]}</strong> · Costanera:{' '}
          <strong>{RISK_LEVEL_LABELS_ES[riverfrontZone.level]}</strong> · Islas:{' '}
          <strong>{RISK_LEVEL_LABELS_ES[islandsZone.level]}</strong>
        </div>
      ) : bluffZone && riverfrontZone ? (
        <div className="meta-text">
          Barranca: <strong>{RISK_LEVEL_LABELS_ES[bluffZone.level]}</strong> · Costanera:{' '}
          <strong>{RISK_LEVEL_LABELS_ES[riverfrontZone.level]}</strong>
        </div>
      ) : null}

      <div
        className="meta-text"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          marginTop: 'auto',
        }}
      >
        <span>Puntaje estimado: {flood.score}/100</span>
        <button
          type="button"
          className="card-stretched-btn"
          onClick={onOpenDetail}
          aria-label="Ver detalle de riesgo de inundación"
        >
          <span>{MESSAGES_ES_AR.common.viewDetail}</span>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
