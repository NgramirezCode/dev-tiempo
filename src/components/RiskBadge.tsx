import { RISK_LEVEL_LABELS_ES } from '@shared/risk/scoring';
import type { RiskLevel } from '@shared/schemas/common';
import { AlertOctagon, AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';

interface RiskBadgeProps {
  level: RiskLevel;
  labelOverride?: string;
  prefix?: string;
}

/**
 * Triple codificación WCAG AA: color contrastado + icono geométrico distinto + texto explícito.
 */
export function RiskBadge({ level, labelOverride, prefix }: RiskBadgeProps) {
  const text = labelOverride ?? RISK_LEVEL_LABELS_ES[level];

  const renderIcon = () => {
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
    <span className={`risk-badge risk-${level}`}>
      {renderIcon()}
      <span>{prefix ? `${prefix}: ${text}` : text}</span>
    </span>
  );
}
