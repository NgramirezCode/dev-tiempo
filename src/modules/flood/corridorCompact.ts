import type { HydrologyOfficialStatus, HydrologyStationSnapshot } from '@shared/schemas/hydrology';
import { useEffect, useState } from 'react';

const COMPACT_CORRIDOR_QUERY = '(max-width: 639px)';
export const COMPACT_CORRIDOR_LIMIT = 4;

const STATUS_PRIORITY: Record<HydrologyOfficialStatus, number> = {
  evacuation: 0,
  alert: 1,
  low_water: 2,
  normal: 3,
  unknown: 4,
};

/**
 * Selecciona las estaciones prioritarias para vista móvil compacta (< 640 px):
 * 1) Estación local (`role === 'primary'`) siempre primera.
 * 2) Hasta `limit - 1` estaciones ordenadas por severidad oficial y cercanía.
 */
export function selectCompactCorridorStations(
  stations: readonly HydrologyStationSnapshot[],
  limit = COMPACT_CORRIDOR_LIMIT,
): HydrologyStationSnapshot[] {
  if (stations.length <= limit) {
    return [...stations];
  }

  const primary = stations.find((st) => st.role === 'primary') ?? null;
  const others = stations.filter((st) => st !== primary);

  others.sort((a, b) => {
    const sevDiff = STATUS_PRIORITY[a.officialStatus] - STATUS_PRIORITY[b.officialStatus];
    if (sevDiff !== 0) return sevDiff;
    const distDiff = a.distanceKm - b.distanceKm;
    if (distDiff !== 0) return distDiff;
    return a.corridorOrder - b.corridorOrder;
  });

  if (primary) {
    return [primary, ...others.slice(0, Math.max(0, limit - 1))];
  }
  return others.slice(0, limit);
}

/**
 * Detecta viewport móvil compacto (< 640 px) de forma reactiva para colapsar listas largas
 * sin generar trampas de scroll vertical anidado.
 */
export function useCompactViewport(): boolean {
  const [isCompact, setIsCompact] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(COMPACT_CORRIDOR_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia(COMPACT_CORRIDOR_QUERY);
    setIsCompact(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setIsCompact(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isCompact;
}
