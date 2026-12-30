import { RISK_LEVEL_LABELS_ES } from '@shared/risk/scoring';
import type { RiskLevel } from '@shared/schemas/common';
import { AlertOctagon, AlertTriangle, CheckCircle2, ShieldAlert, TrendingDown } from 'lucide-react';

interface RiskBadgeProps {
  level: RiskLevel;
  labelOverride?: string;
  prefix?: string;
  toneOverride?: 'low_water';
}

/**
 * Triple codificación WCAG AA: color contrastado + icono geométrico distinto + texto explícito.
 */
export function RiskBadge({ level, labelOverride, prefix, toneOverride }: RiskBadgeProps) {
  const text = labelOverride ?? RISK_LEVEL_LABELS_ES[level];
  const toneClass = toneOverride ? `risk-${toneOverride}` : `risk-${level}`;

  const renderIcon = () => {
    if (toneOverride === 'low_water') {
      return <TrendingDown size={15} aria-hidden="true" />;
    }
    switch (level) {
      case 'low':
        return <CheckCircle2 size={15} aria-hidden="true" />;
      case 'moderate':
        return <AlertTriangle size={15} aria-hidden="true" />;
      case 'high':
        return <AlertOctagon size={15} aria-hidden="true" />;
      case 'very_high':
        return <ShieldAlert size={15} aria-hidden="true" />;
    }
  };

  return (
    <span className={`risk-badge ${toneClass}`}>
      {renderIcon()}
      <span>{prefix ? `${prefix}: ${text}` : text}</span>
    </span>
  );
}
