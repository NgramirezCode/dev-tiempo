import { OFFICIAL_URLS } from '@shared/constants/sources';
import { formatDateTimeAr } from '@shared/risk/datetime';
import type { AlertItem } from '@shared/schemas/alerts';
import { Bell, CheckCircle2, ExternalLink } from 'lucide-react';
import { RiskBadge } from '@/components/RiskBadge';
import { MESSAGES_ES_AR } from '@/i18n/es-AR';

interface AlertsPanelProps {
  alerts: AlertItem[];
  compact?: boolean;
  onViewAllAlerts?: () => void;
}

export function AlertsPanel({ alerts, compact = false, onViewAllAlerts }: AlertsPanelProps) {
  return (
    <section className="card" aria-labelledby="alerts-panel-heading">
      <div className="card-header">
        <span className="card-title-row">
          <Bell size={18} aria-hidden="true" />
          <h2 id="alerts-panel-heading">
            {MESSAGES_ES_AR.alerts.title} ({alerts.length})
          </h2>
        </span>
        <a
          href={OFFICIAL_URLS.smnAlerts}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-secondary"
        >
          <span>{MESSAGES_ES_AR.alerts.smnCta}</span>
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      </div>

      {alerts.length === 0 ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.75rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--surface-subtle)',
          }}
        >
          <CheckCircle2 size={18} aria-hidden="true" color="var(--risk-low-border)" />
          <span>{MESSAGES_ES_AR.alerts.empty}</span>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {(compact ? alerts.slice(0, 3) : alerts).map((alert) => {
            const officialReferences =
              alert.officialReferences && alert.officialReferences.length > 0
                ? alert.officialReferences
                : [alert.officialReference];
            return (
              <article
                key={alert.id}
                className={`card alert-card risk-${alert.severity}`}
                style={{ boxShadow: 'none' }}
              >
                <div className="card-header">
                  <span className="alert-kind-tag">{MESSAGES_ES_AR.alerts.badgeNonOfficial}</span>
                  <RiskBadge level={alert.severity} />
                </div>

                <h3>{alert.title}</h3>
                <p>{alert.summary}</p>

                <p className="meta-text tabular-nums" style={{ color: 'inherit', opacity: 0.9 }}>
                  Vigencia estimada desde {formatDateTimeAr(alert.effectiveFrom)}
                  {alert.effectiveUntil ? ` hasta ${formatDateTimeAr(alert.effectiveUntil)}` : ''}
                </p>

                {!compact && (
                  <>
                    <div>
                      <strong style={{ fontSize: '0.8125rem' }}>
                        {MESSAGES_ES_AR.alerts.triggeredBy}:
                      </strong>
                      <ul
                        style={{ paddingLeft: '1.25rem', marginTop: '4px', fontSize: '0.875rem' }}
                      >
                        {alert.triggeredBy.map((reason) => (
                          <li key={reason}>{reason}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <strong style={{ fontSize: '0.8125rem' }}>
                        {MESSAGES_ES_AR.alerts.recommendations}:
                      </strong>
                      <ul
                        style={{ paddingLeft: '1.25rem', marginTop: '4px', fontSize: '0.875rem' }}
                      >
                        {alert.recommendations.map((rec) => (
                          <li key={rec}>{rec}</li>
                        ))}
                      </ul>
                    </div>
                  </>
                )}

                <div className="alert-official-links">
                  {officialReferences.map((ref) => (
                    <a
                      key={`${alert.id}-${ref.organism}-${ref.url}`}
                      href={ref.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="alert-official-link"
                    >
                      <span>{ref.label}</span>
                      <ExternalLink size={14} aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </article>
            );
          })}
          {compact && alerts.length > 3 && onViewAllAlerts && (
            <div>
              <button type="button" className="btn btn-secondary" onClick={onViewAllAlerts}>
                <span>Ver todos los avisos ({alerts.length})</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
