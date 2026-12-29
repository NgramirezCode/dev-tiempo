import { formatDistanceKm } from '@shared/risk/units';
import type { WildfireSnapshot } from '@shared/schemas/wildfire';
import { ChevronRight, Flame, RefreshCw } from 'lucide-react';
import { RiskBadge } from '@/components/RiskBadge';
import { MESSAGES_ES_AR } from '@/i18n/es-AR';
import type { ClientApiError } from '@/services/apiClient';

interface WildfireCardProps {
  wildfire: WildfireSnapshot | null;
  loading: boolean;
  error: ClientApiError | null;
  onOpenDetail: () => void;
  onRetry: () => void;
}

export function WildfireCard({
  wildfire,
  loading,
  error,
  onOpenDetail,
  onRetry,
}: WildfireCardProps) {
  if (loading && !wildfire) {
    return (
      <section
        className="card"
        aria-busy="true"
        aria-label="Cargando riesgo de incendios"
        style={{ minHeight: '152px' }}
      >
        <div className="skeleton" style={{ height: '24px', width: '60%' }} />
        <div className="skeleton" style={{ height: '44px', width: '100%' }} />
        <div className="skeleton" style={{ height: '22px', width: '100%' }} />
      </section>
    );
  }

  if (!wildfire) {
    return (
      <section className="card" role="alert">
        <div className="card-title-row">
          <Flame size={18} aria-hidden="true" />
          <h2>{MESSAGES_ES_AR.wildfire.title}</h2>
        </div>
        <p className="meta-text">
          {error?.userMessage ?? 'No pudimos evaluar el riesgo de incendios en este momento.'}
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

  const firmsDisabled = wildfire.configStatus === 'MISSING_CONFIG';

  return (
    <section className="card card-interactive-section" aria-labelledby="wildfire-card-heading">
      <div className="card-header" style={{ width: '100%' }}>
        <span className="card-title-row">
          <Flame size={18} aria-hidden="true" />
          <h2 id="wildfire-card-heading" style={{ fontSize: '1rem' }}>
            {MESSAGES_ES_AR.wildfire.title}
          </h2>
        </span>
        <RiskBadge level={wildfire.level} />
      </div>

      <div
        className="metrics-grid"
        style={{ width: '100%', gridTemplateColumns: 'repeat(2, 1fr)' }}
      >
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.wildfire.hotspots15km}</span>
          <span className="metric-value tabular-nums">
            {firmsDisabled
              ? 'Sin FIRMS'
              : `${wildfire.nearbyCounts.within15kmTotal} (${wildfire.nearbyCounts.within15kmReliable} conf.)`}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.wildfire.rule303030}</span>
          <span className="metric-value tabular-nums">
            {wildfire.rule303030.conditionsMet} / 3 activas
          </span>
        </div>
      </div>

      <div
        className="meta-text"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
        }}
      >
        <span>
          {wildfire.nearbyCounts.nearestHotspotKm !== null
            ? `Foco más cercano: ${formatDistanceKm(wildfire.nearbyCounts.nearestHotspotKm)}`
            : `Puntaje estimado: ${wildfire.score}/100`}
        </span>
        <button
          type="button"
          className="card-stretched-btn"
          onClick={onOpenDetail}
          aria-label="Ver detalle de riesgo de incendios y humo"
        >
          <span>{MESSAGES_ES_AR.common.viewDetail}</span>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
