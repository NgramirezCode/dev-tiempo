import { formatDateTimeAr } from '@shared/risk/datetime';
import type { DataAttribution } from '@shared/schemas/common';

interface AttributionFooterProps {
  attributions: readonly DataAttribution[];
  isOfflineCache?: boolean;
  cachedSavedAt?: string | null;
}

export function AttributionFooter({
  attributions,
  isOfflineCache = false,
  cachedSavedAt = null,
}: AttributionFooterProps) {
  const primary = attributions[0];
  if (!primary) return null;

  const uniqueNames = Array.from(
    new Set(attributions.map((a) => `${a.sourceName} (${a.license})`)),
  );
  const timestampToShow = isOfflineCache && cachedSavedAt ? cachedSavedAt : primary.fetchedAt;

  return (
    <div className="attribution-bar">
      <span>
        Fuente:{' '}
        <a href={primary.sourceUrl} target="_blank" rel="noopener noreferrer">
          {uniqueNames.join(' · ')}
        </a>
        {primary.isFallback ? ' · Respaldo activo' : ''}
      </span>
      <span className="tabular-nums">
        {isOfflineCache ? 'Guardado: ' : 'Actualizado: '}
        {formatDateTimeAr(timestampToShow)}
      </span>
    </div>
  );
}
