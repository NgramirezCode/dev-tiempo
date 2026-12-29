import {
  EMERGENCY_NUMBERS_ES,
  LEGAL_DISCLAIMER_ES,
  OFFICIAL_URLS,
} from '@shared/constants/sources';
import { ExternalLink, Info } from 'lucide-react';

export function DisclaimerBanner() {
  return (
    <aside className="disclaimer-box" aria-label="Aviso legal e información oficial">
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
        <Info size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
        <p>{LEGAL_DISCLAIMER_ES}</p>
      </div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: '0.5rem',
          alignItems: 'center',
        }}
      >
        <strong>{EMERGENCY_NUMBERS_ES}</strong>
        <a
          href={OFFICIAL_URLS.smnAlerts}
          target="_blank"
          rel="noopener noreferrer"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}
        >
          <span>Sistema de Alerta Temprana (SMN)</span>
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      </div>
    </aside>
  );
}
