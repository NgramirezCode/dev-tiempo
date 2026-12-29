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

  const uniqueSources: DataAttribution[] = [];
  const seen = new Set<string>();
  for (const attr of attributions) {
    const key = `${attr.sourceId}:${attr.sourceName}:${attr.license}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueSources.push(attr);
  }

  const timestampToShow = isOfflineCache && cachedSavedAt ? cachedSavedAt : primary.fetchedAt;

  return (
    <div className="attribution-bar">
      <span>
        Fuente:{' '}
        {uniqueSources.map((attr, idx) => (
          <span key={`${attr.sourceId}-${idx}`}>
            {idx > 0 ? ' · ' : ''}
            <a href={attr.sourceUrl} target="_blank" rel="noopener noreferrer">
              {attr.sourceName} ({attr.license})
            </a>
          </span>
        ))}
        {primary.isFallback ? ' · Respaldo activo' : ''}
      </span>
      <span className="tabular-nums">
        {isOfflineCache ? 'Guardado: ' : 'Actualizado: '}
        {formatDateTimeAr(timestampToShow)}
      </span>
    </div>
  );
}
