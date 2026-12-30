import { OFFICIAL_URLS, SOURCE_CATALOG } from '@shared/constants/sources';
import { formatDateTimeAr } from '@shared/risk/datetime';
import { bearingToCardinalEs } from '@shared/risk/geo';
import { RISK_LEVEL_LABELS_ES } from '@shared/risk/scoring';
import {
  formatDischargeM3s,
  formatDistanceKm,
  formatHeightM,
  formatNumberEsAr,
  formatPm25,
  formatSignedDeltaM,
} from '@shared/risk/units';
import type { AirQualitySnapshot } from '@shared/schemas/airQuality';
import type { DataAttribution } from '@shared/schemas/common';
import type { FloodRiskSnapshot } from '@shared/schemas/flood';
import type { HydrologyOfficialStatus, HydrologyTrend } from '@shared/schemas/hydrology';
import type { LocationItem } from '@shared/schemas/location';
import type { FireHotspot, WildfireSnapshot } from '@shared/schemas/wildfire';
import { Compass, Flame, Gauge, Layers, Minus, Plus, Table2, Waves, Wind } from 'lucide-react';
import type { GeoJSONSource, Map as MapLibreMap, Popup as MapLibrePopup } from 'maplibre-gl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AttributionFooter } from '@/components/AttributionFooter';
import { RiskBadge } from '@/components/RiskBadge';
import { MESSAGES_ES_AR } from '@/i18n/es-AR';
import {
  COMPACT_CORRIDOR_LIMIT,
  selectCompactCorridorStations,
  useCompactViewport,
} from '@/modules/flood/corridorCompact';

const MAP_STYLE_LIGHT = import.meta.env.VITE_MAP_STYLE_LIGHT || OFFICIAL_URLS.openFreeMapStyleLight;
const MAP_STYLE_DARK = import.meta.env.VITE_MAP_STYLE_DARK || OFFICIAL_URLS.openFreeMapStyleDark;

interface MapViewProps {
  location: LocationItem;
  resolvedTheme: 'light' | 'dark';
  isOnline: boolean;
  wildfire: WildfireSnapshot | null;
  flood: FloodRiskSnapshot | null;
  airQuality: AirQualitySnapshot | null;
  wildfireDays: 1 | 2;
  onChangeWildfireDays: (days: 1 | 2) => void;
  isOfflineCache: boolean;
  cachedSavedAt: string | null;
}

const CONFIDENCE_LABELS_ES: Record<FireHotspot['confidence'], string> = {
  high: 'Alta',
  nominal: 'Nominal',
  low: 'Baja',
};

const STATION_STATUS_LABELS_ES: Record<HydrologyOfficialStatus, string> = {
  low_water: 'Aguas bajas',
  normal: 'Normal',
  alert: 'Alerta',
  evacuation: 'Evacuación',
  unknown: 'Sin clasificar',
};

const STATION_TREND_LABELS_ES: Record<HydrologyTrend, string> = {
  rising: 'Crece',
  steady: 'Estacionario',
  falling: 'Baja',
  unknown: 'Sin tendencia',
};

export const STATION_STATUS_COLORS_LIGHT: Record<
  Exclude<HydrologyOfficialStatus, 'unknown'>,
  string
> = {
  normal: '#0284C7',
  low_water: '#6D28D9',
  alert: '#EA580C',
  evacuation: '#DC2626',
};

export const STATION_STATUS_COLORS_DARK: Record<
  Exclude<HydrologyOfficialStatus, 'unknown'>,
  string
> = {
  normal: '#0284C7',
  low_water: '#8B5CF6',
  alert: '#EA580C',
  evacuation: '#DC2626',
};

export function getStationStatusColors(
  resolvedTheme: 'light' | 'dark',
): Record<Exclude<HydrologyOfficialStatus, 'unknown'>, string> {
  return resolvedTheme === 'dark' ? STATION_STATUS_COLORS_DARK : STATION_STATUS_COLORS_LIGHT;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Genera un ícono cuadrado con doble borde y doble onda de agua (2x HiDPI)
 * para distinguir inequívocamente las estaciones INA/PNA de los círculos FIRMS.
 */
function createStationMarkerImage(fillColor: string, isDark: boolean): ImageData | null {
  const size = 52;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const outerStroke = isDark ? '#F8FAFC' : '#0F172A';
  const innerStroke = isDark ? '#0F172A' : '#FFFFFF';

  drawRoundedRectPath(ctx, 6, 6, 40, 40, 9);
  ctx.fillStyle = fillColor;
  ctx.fill();

  ctx.lineWidth = 6;
  ctx.strokeStyle = outerStroke;
  ctx.stroke();

  drawRoundedRectPath(ctx, 8.5, 8.5, 35, 35, 7);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = innerStroke;
  ctx.stroke();

  // Doble onda de agua blanca centrada (símbolo hidrográfico inequívoco)
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const baseY of [22, 31]) {
    ctx.beginPath();
    ctx.moveTo(15, baseY);
    ctx.quadraticCurveTo(18.5, baseY - 4, 22, baseY);
    ctx.quadraticCurveTo(25.5, baseY + 4, 29, baseY);
    ctx.quadraticCurveTo(32.5, baseY - 4, 37, baseY);
    ctx.stroke();
  }

  return ctx.getImageData(0, 0, size, size);
}

/**
 * Genera un pin de ubicación estilo gota (teardrop, 2x HiDPI) independiente de la escala de fuego.
 */
function createLocationPinImage(isDark: boolean): ImageData | null {
  const w = 56;
  const h = 68;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const fill = isDark ? '#38BDF8' : '#1D4ED8';
  const halo = isDark ? '#0B1120' : '#FFFFFF';
  const rim = isDark ? '#E0F2FE' : '#0F172A';
  const centerDot = isDark ? '#0B1120' : '#FFFFFF';

  const cx = 28;
  const cy = 24;
  const r = 16;

  const tracePin = () => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.82, Math.PI * 2.18, false);
    ctx.quadraticCurveTo(cx + 10, cy + 20, cx, 61);
    ctx.quadraticCurveTo(
      cx - 10,
      cy + 20,
      cx - r * Math.cos(Math.PI * 0.18),
      cy + r * Math.sin(Math.PI * 0.18),
    );
    ctx.closePath();
  };

  tracePin();
  ctx.lineWidth = 7;
  ctx.strokeStyle = halo;
  ctx.stroke();

  tracePin();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = rim;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 6.2, 0, Math.PI * 2);
  ctx.fillStyle = centerDot;
  ctx.fill();

  return ctx.getImageData(0, 0, w, h);
}

function StationLegendSwatch({
  color,
  status,
}: {
  color: string;
  status: Exclude<HydrologyOfficialStatus, 'unknown'>;
}) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`legend-swatch-svg legend-swatch-station-${status}`}
      data-station-status={status}
      data-station-color={color}
    >
      <rect
        x="2"
        y="2"
        width="16"
        height="16"
        rx="3.5"
        fill={color}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M5 8.5 Q7.5 6.5 10 8.5 T15 8.5 M5 12.5 Q7.5 10.5 10 12.5 T15 12.5"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function LocationPinLegendSwatch({ isDark }: { isDark: boolean }) {
  const fill = isDark ? '#38BDF8' : '#1D4ED8';
  const dot = isDark ? '#0B1120' : '#FFFFFF';
  return (
    <svg
      width="14"
      height="16"
      viewBox="0 0 20 24"
      aria-hidden="true"
      className="legend-swatch-svg"
    >
      <path
        d="M10 2 C5.6 2 2.5 5.2 2.5 9.3 C2.5 14.5 10 22 10 22 C10 22 17.5 14.5 17.5 9.3 C17.5 5.2 14.4 2 10 2 Z"
        fill={fill}
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle cx="10" cy="9.2" r="3" fill={dot} />
    </svg>
  );
}

function buildSafeLocationPopupElement(locationName: string, floodLevel: string): HTMLElement {
  const root = document.createElement('div');
  root.className = 'map-popup-body';

  const title = document.createElement('strong');
  title.textContent = `Ubicación activa: ${locationName}`;
  root.appendChild(title);

  const levelLabel =
    floodLevel in RISK_LEVEL_LABELS_ES
      ? RISK_LEVEL_LABELS_ES[floodLevel as keyof typeof RISK_LEVEL_LABELS_ES]
      : '—';
  const p = document.createElement('div');
  p.textContent = `Nivel hidrológico estimado: ${levelLabel}`;
  root.appendChild(p);

  return root;
}

/**
 * Genera un polígono GeoJSON aproximado de círculo (radio en km) alrededor de un punto WGS84.
 */
function createCircleGeoJson(lat: number, lon: number, radiusKm: number, steps = 64) {
  const coords: [number, number][] = [];
  const earthRadius = 6371.0088;
  const latRad = (lat * Math.PI) / 180;
  const lonRad = (lon * Math.PI) / 180;
  const angularDist = radiusKm / earthRadius;

  for (let i = 0; i <= steps; i += 1) {
    const bearing = (i * 2 * Math.PI) / steps;
    const pLat = Math.asin(
      Math.sin(latRad) * Math.cos(angularDist) +
        Math.cos(latRad) * Math.sin(angularDist) * Math.cos(bearing),
    );
    const pLon =
      lonRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularDist) * Math.cos(latRad),
        Math.cos(angularDist) - Math.sin(latRad) * Math.sin(pLat),
      );
    coords.push([(pLon * 180) / Math.PI, (pLat * 180) / Math.PI]);
  }

  return {
    type: 'Feature' as const,
    properties: { radiusKm },
    geometry: {
      type: 'Polygon' as const,
      coordinates: [coords],
    },
  };
}

function buildSafePopupElement(props: Record<string, unknown>, locationName: string): HTMLElement {
  const root = document.createElement('div');
  root.className = 'map-popup-body';

  const title = document.createElement('strong');
  const sat = typeof props.satellite === 'string' ? props.satellite : 'VIIRS';
  title.textContent = `Foco satelital ${sat}`;
  root.appendChild(title);

  const lines: string[] = [];
  const confKey =
    props.confidence === 'high' || props.confidence === 'nominal' || props.confidence === 'low'
      ? props.confidence
      : 'low';
  lines.push(`Confianza: ${CONFIDENCE_LABELS_ES[confKey]}`);

  const frp = typeof props.frpMw === 'number' ? `${formatNumberEsAr(props.frpMw, 1)} MW` : '—';
  lines.push(`Potencia radiativa (FRP): ${frp}`);

  const acq = typeof props.acquiredAt === 'string' ? formatDateTimeAr(props.acquiredAt) : '—';
  lines.push(`Pasada: ${acq}`);

  const dist = typeof props.distanceKm === 'number' ? formatDistanceKm(props.distanceKm) : '—';
  const dir = typeof props.bearingDeg === 'number' ? bearingToCardinalEs(props.bearingDeg) : '';
  lines.push(`Distancia: ${dist}${dir ? ` al ${dir}` : ''} de ${locationName}`);

  for (const text of lines) {
    const p = document.createElement('div');
    p.textContent = text;
    root.appendChild(p);
  }
  return root;
}

function buildSafeStationPopupElement(props: Record<string, unknown>): HTMLElement {
  const root = document.createElement('div');
  root.className = 'map-popup-body';

  const title = document.createElement('strong');
  const name = typeof props.name === 'string' ? props.name : 'Estación';
  const river = typeof props.river === 'string' ? props.river : 'Río Paraná';
  title.textContent = `Puerto ${name} (${river})`;
  root.appendChild(title);

  const height = typeof props.heightM === 'number' ? formatHeightM(props.heightM) : '—';
  const delta = typeof props.delta24hM === 'number' ? formatSignedDeltaM(props.delta24hM) : '—';
  const trendKey =
    props.trend === 'rising' ||
    props.trend === 'steady' ||
    props.trend === 'falling' ||
    props.trend === 'unknown'
      ? props.trend
      : 'unknown';
  const statusKey =
    props.officialStatus === 'low_water' ||
    props.officialStatus === 'normal' ||
    props.officialStatus === 'alert' ||
    props.officialStatus === 'evacuation'
      ? props.officialStatus
      : 'unknown';
  const alertM = typeof props.alertLevelM === 'number' ? formatHeightM(props.alertLevelM) : '—';
  const evacM =
    typeof props.evacuationLevelM === 'number' ? formatHeightM(props.evacuationLevelM) : '—';
  const observed = typeof props.observedAt === 'string' ? formatDateTimeAr(props.observedAt) : '—';
  const dist = typeof props.distanceKm === 'number' ? formatDistanceKm(props.distanceKm) : '—';

  const lines = [
    `Altura actual: ${height} (${STATION_TREND_LABELS_ES[trendKey]} · 24 h: ${delta})`,
    `Estado oficial: ${STATION_STATUS_LABELS_ES[statusKey]}`,
    `Cotas: Alerta ${alertM} · Evacuación ${evacM}`,
    `Lectura: ${observed}`,
    `Distancia: ${dist} · Fuente: INA SIyAH / PNA`,
  ];

  for (const text of lines) {
    const p = document.createElement('div');
    p.textContent = text;
    root.appendChild(p);
  }

  const link = document.createElement('a');
  link.href = OFFICIAL_URLS.inaPortal;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Ver parte oficial en INA SIyAH';
  link.className = 'map-popup-link';
  root.appendChild(link);

  return root;
}

export default function MapView({
  location,
  resolvedTheme,
  isOnline,
  wildfire,
  flood,
  airQuality,
  wildfireDays,
  onChangeWildfireDays,
  isOfflineCache,
  cachedSavedAt,
}: MapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<MapLibrePopup | null>(null);
  const locationNameRef = useRef<string>(location.name);
  const prevLocationIdRef = useRef<string>(location.id);
  const tableCaptionId = useId();
  const stationsTableCaptionId = useId();
  const stationsTableId = useId();
  const isCompactViewport = useCompactViewport();
  const [corridorExpanded, setCorridorExpanded] = useState(false);

  const [showHotspots, setShowHotspots] = useState(true);
  const [showStations, setShowStations] = useState(true);
  const [showHydrology, setShowHydrology] = useState(true);
  const [showSmokeOverlay, setShowSmokeOverlay] = useState(true);
  const [confidenceFilter, setConfidenceFilter] = useState<'all' | 'reliable'>('all');
  const [viewMode, setViewMode] = useState<'map' | 'table'>('map');
  const [mapFailed, setMapFailed] = useState(false);

  const corridorStations = useMemo(() => flood?.corridorStations ?? [], [flood?.corridorStations]);
  const canCollapseCorridor = isCompactViewport && corridorStations.length > COMPACT_CORRIDOR_LIMIT;
  const visibleCorridorStations = useMemo(
    () =>
      canCollapseCorridor && !corridorExpanded
        ? selectCompactCorridorStations(corridorStations)
        : corridorStations,
    [canCollapseCorridor, corridorExpanded, corridorStations],
  );

  const stationsGeoJson = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: corridorStations.map((st) => ({
        type: 'Feature' as const,
        id: st.stationId,
        geometry: {
          type: 'Point' as const,
          coordinates: [st.longitude, st.latitude] as [number, number],
        },
        properties: {
          stationId: st.stationId,
          name: st.name,
          river: st.river,
          role: st.role,
          heightM: st.heightM,
          delta24hM: st.delta24hM,
          trend: st.trend,
          officialStatus: st.officialStatus,
          alertLevelM: st.alertLevelM,
          evacuationLevelM: st.evacuationLevelM,
          observedAt: st.observedAt,
          distanceKm: st.distanceKm,
        },
      })),
    }),
    [corridorStations],
  );

  const filteredHotspots = useMemo(() => {
    const list = wildfire?.hotspots ?? [];
    if (confidenceFilter === 'reliable') {
      return list.filter((h) => h.confidence === 'high' || h.confidence === 'nominal');
    }
    return list;
  }, [wildfire, confidenceFilter]);

  const hotspotsGeoJson = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: filteredHotspots.map((h) => ({
        type: 'Feature' as const,
        id: h.id,
        geometry: {
          type: 'Point' as const,
          coordinates: [h.longitude, h.latitude] as [number, number],
        },
        properties: {
          id: h.id,
          acquiredAt: h.acquiredAt,
          satellite: h.satellite,
          confidence: h.confidence,
          frpMw: h.frpMw,
          distanceKm: h.distanceKm ?? null,
          bearingDeg: h.bearingDeg ?? null,
        },
      })),
    }),
    [filteredHotspots],
  );

  const hydrologyGeoJson = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: [
        createCircleGeoJson(location.latitude, location.longitude, 50),
        createCircleGeoJson(location.latitude, location.longitude, 15),
        {
          type: 'Feature' as const,
          properties: {
            kind: 'active-location',
            name: location.name,
            floodLevel: flood?.level ?? 'low',
          },
          geometry: {
            type: 'Point' as const,
            coordinates: [location.longitude, location.latitude] as [number, number],
          },
        },
      ],
    }),
    [location.latitude, location.longitude, location.name, flood?.level],
  );

  // Mantener nombre actualizado de la localidad para los closures de popups MapLibre (AUD-28)
  useEffect(() => {
    locationNameRef.current = location.name;
  }, [location.name]);

  // Auto-recentrar el mapa y cerrar popups previos al cambiar de localidad (AUD-28)
  useEffect(() => {
    if (prevLocationIdRef.current === location.id) return;
    prevLocationIdRef.current = location.id;
    popupRef.current?.remove();
    const map = mapRef.current;
    if (!map) return;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      map.jumpTo({ center: [location.longitude, location.latitude], zoom: 9.2 });
    } else {
      map.flyTo({ center: [location.longitude, location.latitude], zoom: 9.2 });
    }
  }, [location.id, location.latitude, location.longitude]);

  const effectiveTableMode = viewMode === 'table' || mapFailed || !isOnline;
  const styleUrl = resolvedTheme === 'dark' ? MAP_STYLE_DARK : MAP_STYLE_LIGHT;
  const stationStatusColors = getStationStatusColors(resolvedTheme);

  // Inicialización y sincronización diferida de MapLibre GL JS + OpenFreeMap (no se descarga en modo tabla/offline)
  useEffect(() => {
    if (effectiveTableMode || !mapContainerRef.current) return;

    let cancelled = false;
    let mapInstance: MapLibreMap | null = null;

    const initMap = async () => {
      let MapCtor: typeof MapLibreMap;
      let PopupCtor: typeof MapLibrePopup;
      try {
        const [mod] = await Promise.all([
          import('maplibre-gl'),
          import('maplibre-gl/dist/maplibre-gl.css'),
        ]);
        MapCtor = mod.Map;
        PopupCtor = mod.Popup;
      } catch {
        if (!cancelled) setMapFailed(true);
        return;
      }

      if (cancelled || !mapContainerRef.current) return;

      let map: MapLibreMap;
      try {
        map = new MapCtor({
          container: mapContainerRef.current,
          style: styleUrl,
          center: [location.longitude, location.latitude],
          zoom: 9.2,
          attributionControl: { compact: false },
        });
      } catch {
        setMapFailed(true);
        return;
      }

      mapInstance = map;
      mapRef.current = map;

      const addOrUpdateLayers = () => {
        if (!map.isStyleLoaded()) return;

        const isDark = resolvedTheme === 'dark';

        // Registrar íconos programáticos HiDPI (sin URLs externas / 100 % compatibles con CSP)
        const stationStatuses: Exclude<HydrologyOfficialStatus, 'unknown'>[] = [
          'normal',
          'low_water',
          'alert',
          'evacuation',
        ];
        for (const st of stationStatuses) {
          const iconId = `ina-station-${st}`;
          if (!map.hasImage(iconId)) {
            const img = createStationMarkerImage(stationStatusColors[st], isDark);
            if (img) {
              map.addImage(iconId, img, { pixelRatio: 2 });
            }
          }
        }
        if (!map.hasImage('active-location-pin')) {
          const pinImg = createLocationPinImage(isDark);
          if (pinImg) {
            map.addImage('active-location-pin', pinImg, { pixelRatio: 2 });
          }
        }

        // Fuente y capa de anillos 15 km / 50 km
        if (!map.getSource('hydrology-context')) {
          map.addSource('hydrology-context', {
            type: 'geojson',
            data: hydrologyGeoJson,
          });
        }
        if (!map.getLayer('radius-rings-outline')) {
          map.addLayer({
            id: 'radius-rings-outline',
            type: 'line',
            source: 'hydrology-context',
            filter: ['==', ['geometry-type'], 'Polygon'],
            paint: {
              'line-color': isDark ? '#38BDF8' : '#0369A1',
              'line-width': 1.5,
              'line-dasharray': [4, 3],
              'line-opacity': 0.75,
            },
            layout: {
              visibility: showHydrology ? 'visible' : 'none',
            },
          });
        }

        // Fuente y capa de focos de calor NASA FIRMS (círculos cálidos)
        if (!map.getSource('firms-hotspots')) {
          map.addSource('firms-hotspots', {
            type: 'geojson',
            data: hotspotsGeoJson,
          });
        }
        if (!map.getLayer('firms-hotspots-layer')) {
          map.addLayer({
            id: 'firms-hotspots-layer',
            type: 'circle',
            source: 'firms-hotspots',
            paint: {
              'circle-radius': [
                'interpolate',
                ['linear'],
                ['coalesce', ['get', 'frpMw'], 10],
                0,
                6,
                25,
                9,
                60,
                13,
              ],
              'circle-color': [
                'match',
                ['get', 'confidence'],
                'high',
                '#DC2626',
                'nominal',
                '#EA580C',
                '#D97706',
              ],
              'circle-stroke-width': 1.5,
              'circle-stroke-color': '#FFFFFF',
              'circle-opacity': 0.9,
            },
            layout: {
              visibility: showHotspots ? 'visible' : 'none',
            },
          });

          map.on('click', 'firms-hotspots-layer', (event) => {
            const feature = event.features?.[0];
            if (!feature || feature.geometry.type !== 'Point') return;
            const coords = feature.geometry.coordinates as [number, number];
            popupRef.current?.remove();
            popupRef.current = new PopupCtor({ closeButton: true, maxWidth: '280px' })
              .setLngLat(coords)
              .setDOMContent(
                buildSafePopupElement(
                  (feature.properties ?? {}) as Record<string, unknown>,
                  locationNameRef.current,
                ),
              )
              .addTo(map);
          });

          map.on('mouseenter', 'firms-hotspots-layer', () => {
            map.getCanvas().style.cursor = 'pointer';
          });
          map.on('mouseleave', 'firms-hotspots-layer', () => {
            map.getCanvas().style.cursor = '';
          });
        }

        // Fuente y capa de estaciones hidrométricas oficiales INA SIyAH / PNA (cuadrado con onda)
        if (!map.getSource('ina-stations')) {
          map.addSource('ina-stations', {
            type: 'geojson',
            data: stationsGeoJson,
          });
        }
        if (!map.getLayer('ina-stations-layer')) {
          map.addLayer({
            id: 'ina-stations-layer',
            type: 'symbol',
            source: 'ina-stations',
            layout: {
              'icon-image': [
                'match',
                ['get', 'officialStatus'],
                'evacuation',
                'ina-station-evacuation',
                'alert',
                'ina-station-alert',
                'low_water',
                'ina-station-low_water',
                'ina-station-normal',
              ],
              'icon-size': ['match', ['get', 'role'], 'primary', 1.15, 0.92],
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
              visibility: showStations ? 'visible' : 'none',
            },
          });

          map.on('click', 'ina-stations-layer', (event) => {
            const feature = event.features?.[0];
            if (!feature || feature.geometry.type !== 'Point') return;
            const coords = feature.geometry.coordinates as [number, number];
            popupRef.current?.remove();
            popupRef.current = new PopupCtor({ closeButton: true, maxWidth: '300px' })
              .setLngLat(coords)
              .setDOMContent(
                buildSafeStationPopupElement((feature.properties ?? {}) as Record<string, unknown>),
              )
              .addTo(map);
          });

          map.on('mouseenter', 'ina-stations-layer', () => {
            map.getCanvas().style.cursor = 'pointer';
          });
          map.on('mouseleave', 'ina-stations-layer', () => {
            map.getCanvas().style.cursor = '';
          });
        }

        // Pin diferenciado de ubicación actual (siempre sobre los demás marcadores)
        if (!map.getLayer('active-location-point')) {
          map.addLayer({
            id: 'active-location-point',
            type: 'symbol',
            source: 'hydrology-context',
            filter: ['==', ['geometry-type'], 'Point'],
            layout: {
              'icon-image': 'active-location-pin',
              'icon-size': 1,
              'icon-anchor': 'bottom',
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
              visibility: 'visible',
            },
          });

          map.on('click', 'active-location-point', (event) => {
            const feature = event.features?.[0];
            if (!feature || feature.geometry.type !== 'Point') return;
            const coords = feature.geometry.coordinates as [number, number];
            const props = (feature.properties ?? {}) as Record<string, unknown>;
            const locName = typeof props.name === 'string' ? props.name : locationNameRef.current;
            const lvl = typeof props.floodLevel === 'string' ? props.floodLevel : 'low';
            popupRef.current?.remove();
            popupRef.current = new PopupCtor({ closeButton: true, maxWidth: '260px' })
              .setLngLat(coords)
              .setDOMContent(buildSafeLocationPopupElement(locName, lvl))
              .addTo(map);
          });

          map.on('mouseenter', 'active-location-point', () => {
            map.getCanvas().style.cursor = 'pointer';
          });
          map.on('mouseleave', 'active-location-point', () => {
            map.getCanvas().style.cursor = '';
          });
        }
      };

      map.on('load', addOrUpdateLayers);
      map.on('error', () => {
        // Si falla la carga inicial del estilo OpenFreeMap, ofrecer fallback automático en tabla
        if (!map.isStyleLoaded()) {
          setMapFailed(true);
        }
      });
    };

    void initMap();

    return () => {
      cancelled = true;
      popupRef.current?.remove();
      mapInstance?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveTableMode, styleUrl, resolvedTheme]);

  // Actualizar datos y visibilidad de capas cuando cambian filtros o ubicación sin recrear el mapa
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const hotspotsSrc = map.getSource('firms-hotspots') as GeoJSONSource | undefined;
    hotspotsSrc?.setData(hotspotsGeoJson);

    const hydroSrc = map.getSource('hydrology-context') as GeoJSONSource | undefined;
    hydroSrc?.setData(hydrologyGeoJson);

    const stationsSrc = map.getSource('ina-stations') as GeoJSONSource | undefined;
    stationsSrc?.setData(stationsGeoJson);

    if (map.getLayer('firms-hotspots-layer')) {
      map.setLayoutProperty(
        'firms-hotspots-layer',
        'visibility',
        showHotspots ? 'visible' : 'none',
      );
    }
    if (map.getLayer('ina-stations-layer')) {
      map.setLayoutProperty('ina-stations-layer', 'visibility', showStations ? 'visible' : 'none');
    }
    if (map.getLayer('radius-rings-outline')) {
      map.setLayoutProperty(
        'radius-rings-outline',
        'visibility',
        showHydrology ? 'visible' : 'none',
      );
    }
  }, [
    hotspotsGeoJson,
    hydrologyGeoJson,
    stationsGeoJson,
    showHotspots,
    showStations,
    showHydrology,
  ]);

  const mapAttributions = useMemo(() => {
    const byId = new Map<string, DataAttribution>();
    const add = (attr: DataAttribution | null | undefined) => {
      if (!attr) return;
      if (!byId.has(attr.sourceId)) {
        byId.set(attr.sourceId, attr);
      }
    };

    if (wildfire) {
      for (const attr of wildfire.attributions) {
        add(attr);
      }
    }

    const hydrologyVisible =
      showStations ||
      showSmokeOverlay ||
      showHydrology ||
      (effectiveTableMode && corridorStations.length > 0);

    if (hydrologyVisible && flood) {
      for (const attr of flood.attributions) {
        add(attr);
      }

      const hasInaData =
        corridorStations.length > 0 ||
        Boolean(flood.primaryStation) ||
        flood.hydrologySource === 'ina_real_gauge';

      if (hasInaData && !byId.has('ina-siyah')) {
        const stationSource = flood.primaryStation?.source ?? corridorStations[0]?.source;
        if (stationSource) {
          add(stationSource);
        } else {
          const meta = SOURCE_CATALOG['ina-siyah'];
          add({
            sourceId: 'ina-siyah',
            sourceName: meta.sourceName,
            license: meta.license,
            licenseUrl: meta.licenseUrl,
            sourceUrl: meta.sourceUrl,
            fetchedAt: flood.generatedAt,
            dataTimestamp: flood.generatedAt,
            isFallback: false,
            isStale: false,
          });
        }
      }
    }

    if (showSmokeOverlay && airQuality?.attribution) {
      add(airQuality.attribution);
    }

    return Array.from(byId.values());
  }, [
    wildfire,
    flood,
    airQuality,
    showStations,
    showSmokeOverlay,
    showHydrology,
    effectiveTableMode,
    corridorStations,
  ]);

  // Re-centrar suavemente (o jumpTo si prefers-reduced-motion) al cambiar de localidad
  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      map.jumpTo({ center: [location.longitude, location.latitude], zoom: 9.2 });
    } else {
      map.flyTo({ center: [location.longitude, location.latitude], zoom: 9.2 });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <section className="card" aria-labelledby="map-view-heading">
        <div className="map-controls-bar">
          <div>
            <h2 id="map-view-heading">
              {MESSAGES_ES_AR.map.title} · {location.name}
            </h2>
            <p className="meta-text">
              Estilos OpenFreeMap ({resolvedTheme === 'dark' ? 'dark' : 'liberty'}) · Área PBA y
              Delta del Paraná
            </p>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              if (mapFailed && isOnline) {
                setMapFailed(false);
                setViewMode('map');
              } else {
                setViewMode((prev) => (prev === 'map' ? 'table' : 'map'));
              }
            }}
          >
            <Table2 size={16} aria-hidden="true" />
            <span>
              {effectiveTableMode
                ? isOnline
                  ? MESSAGES_ES_AR.map.toggleMap
                  : 'Tabla accesible (offline)'
                : MESSAGES_ES_AR.map.toggleTable}
            </span>
          </button>
        </div>

        {/* Controles accesibles de capas y filtros fuera del canvas WebGL */}
        <div className="map-controls-bar" role="group" aria-label={MESSAGES_ES_AR.map.layersLabel}>
          <div className="toggle-group">
            <button
              type="button"
              className="layer-chip"
              aria-pressed={showHotspots}
              onClick={() => setShowHotspots((v) => !v)}
            >
              <Flame size={15} aria-hidden="true" />
              <span>
                {MESSAGES_ES_AR.map.layerHotspots} ({filteredHotspots.length})
              </span>
            </button>
            <button
              type="button"
              className="layer-chip"
              aria-pressed={showStations}
              onClick={() => setShowStations((v) => !v)}
            >
              <Gauge size={15} aria-hidden="true" />
              <span>
                {MESSAGES_ES_AR.map.layerStations} ({corridorStations.length})
              </span>
            </button>
            <button
              type="button"
              className="layer-chip"
              aria-pressed={showHydrology}
              onClick={() => setShowHydrology((v) => !v)}
            >
              <Waves size={15} aria-hidden="true" />
              <span>{MESSAGES_ES_AR.map.layerHydrology}</span>
            </button>
            <button
              type="button"
              className="layer-chip"
              aria-pressed={showSmokeOverlay}
              onClick={() => setShowSmokeOverlay((v) => !v)}
            >
              <Wind size={15} aria-hidden="true" />
              <span>{MESSAGES_ES_AR.map.layerSmoke}</span>
            </button>
          </div>

          <div className="toggle-group">
            <div className="segmented-control" role="group" aria-label="Filtro de confianza VIIRS">
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={confidenceFilter === 'all'}
                onClick={() => setConfidenceFilter('all')}
              >
                {MESSAGES_ES_AR.map.filterAll}
              </button>
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={confidenceFilter === 'reliable'}
                onClick={() => setConfidenceFilter('reliable')}
              >
                {MESSAGES_ES_AR.map.filterReliable}
              </button>
            </div>

            <div className="segmented-control" role="group" aria-label="Ventana temporal FIRMS">
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={wildfireDays === 1}
                onClick={() => onChangeWildfireDays(1)}
              >
                {MESSAGES_ES_AR.map.window24h}
              </button>
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={wildfireDays === 2}
                onClick={() => onChangeWildfireDays(2)}
              >
                {MESSAGES_ES_AR.map.window48h}
              </button>
            </div>
          </div>
        </div>

        {/* Capa informativa de humo / hidrología siempre legible */}
        {showSmokeOverlay && (airQuality || flood) && (
          <div className="factor-row" style={{ backgroundColor: 'var(--surface-subtle)' }}>
            {airQuality && (
              <span className="tabular-nums">
                <strong>Humo/Aire ({location.name}):</strong> {airQuality.current.categoryLabelEs} ·
                US AQI{' '}
                {airQuality.current.usAqi !== null ? Math.round(airQuality.current.usAqi) : '—'} ·
                PM2.5 {formatPm25(airQuality.current.pm25)}
              </span>
            )}
            {flood && (
              <span className="tabular-nums">
                <strong>Hidrología:</strong> {RISK_LEVEL_LABELS_ES[flood.level]} ·{' '}
                {flood.primaryStation
                  ? `Puerto ${flood.primaryStation.name} ${formatHeightM(flood.primaryStation.heightM)}${
                      flood.primaryStation.alertLevelM !== null
                        ? ` (alerta ${formatHeightM(flood.primaryStation.alertLevelM)})`
                        : ''
                    }`
                  : `Caudal ${formatDischargeM3s(flood.fluvialMetrics.currentDischargeM3s)}`}
              </span>
            )}
          </div>
        )}

        {/* Contenedor WebGL o Vista en tabla accesible automática */}
        {!effectiveTableMode ? (
          <>
            <div
              className="map-container-wrap"
              role="region"
              aria-label="Mapa interactivo de Provincia de Buenos Aires con focos de calor y riesgo hidrológico"
            >
              <div ref={mapContainerRef} className="map-canvas" />
            </div>

            <div className="map-controls-bar">
              <div className="toggle-group" aria-label="Controles de navegación del mapa">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Acercar mapa"
                  onClick={() => mapRef.current?.zoomIn()}
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Alejar mapa"
                  onClick={() => mapRef.current?.zoomOut()}
                >
                  <Minus size={16} aria-hidden="true" />
                </button>
                <button type="button" className="btn btn-secondary" onClick={handleRecenter}>
                  <Compass size={16} aria-hidden="true" />
                  <span>{MESSAGES_ES_AR.map.recenter}</span>
                </button>
              </div>

              <div className="map-legend" aria-label="Leyenda del mapa">
                <div className="map-legend-group">
                  <span className="map-legend-heading">
                    <Layers size={14} aria-hidden="true" />
                    <strong>Focos VIIRS (círculo):</strong>
                  </span>
                  <span className="map-legend-item">
                    <span className="legend-dot" style={{ background: '#DC2626' }} />
                    Alta
                  </span>
                  <span className="map-legend-item">
                    <span className="legend-dot" style={{ background: '#EA580C' }} />
                    Nominal
                  </span>
                  <span className="map-legend-item">
                    <span className="legend-dot" style={{ background: '#D97706' }} />
                    Baja
                  </span>
                </div>

                <div className="map-legend-group">
                  <span className="map-legend-heading">
                    <strong>Estaciones INA/PNA (cuadrado con onda):</strong>
                  </span>
                  <span className="map-legend-item">
                    <StationLegendSwatch status="normal" color={stationStatusColors.normal} />
                    Normal
                  </span>
                  <span className="map-legend-item">
                    <StationLegendSwatch status="low_water" color={stationStatusColors.low_water} />
                    Aguas bajas
                  </span>
                  <span className="map-legend-item">
                    <StationLegendSwatch status="alert" color={stationStatusColors.alert} />
                    Alerta
                  </span>
                  <span className="map-legend-item">
                    <StationLegendSwatch
                      status="evacuation"
                      color={stationStatusColors.evacuation}
                    />
                    Evacuación
                  </span>
                </div>

                <div className="map-legend-group">
                  <span className="map-legend-item">
                    <LocationPinLegendSwatch isDark={resolvedTheme === 'dark'} />
                    Ubicación activa
                  </span>
                  <span className="map-legend-item">
                    <span className="legend-ring" aria-hidden="true" />
                    Radios 15 / 50 km
                  </span>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {(mapFailed || !isOnline) && (
              <div className="banner banner-info" role="status">
                <span>{MESSAGES_ES_AR.map.fallbackNotice}</span>
              </div>
            )}

            {corridorStations.length > 0 && (
              <div className="corridor-table-section">
                <div
                  // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Contenedor de tabla desplazable por teclado (WCAG 2.1.1)
                  tabIndex={0}
                  role="region"
                  aria-labelledby={stationsTableCaptionId}
                  className="table-wrapper table-wrapper-corridor"
                >
                  <table id={stationsTableId} className="data-table stations-table tabular-nums">
                    <caption id={stationsTableCaptionId}>
                      Estaciones hidrométricas INA SIyAH / PNA ({corridorStations.length} puertos
                      del Paraná y Delta)
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Puerto</th>
                        <th scope="col">Altura</th>
                        <th scope="col">Var. 24 h</th>
                        <th scope="col">Alerta / Evac.</th>
                        <th scope="col">Estado</th>
                        <th scope="col">Lectura (UTC-3)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleCorridorStations.map((st) => (
                        <tr
                          key={st.stationId}
                          className={st.role === 'primary' ? 'station-row-primary' : ''}
                        >
                          <th scope="row">
                            {st.name}
                            {st.role === 'primary' && (
                              <span className="station-local-pill">Local</span>
                            )}
                          </th>
                          <td>
                            <strong>{formatHeightM(st.heightM)}</strong>
                          </td>
                          <td>
                            {formatSignedDeltaM(st.delta24hM)} ({STATION_TREND_LABELS_ES[st.trend]})
                          </td>
                          <td>
                            {formatHeightM(st.alertLevelM)} / {formatHeightM(st.evacuationLevelM)}
                          </td>
                          <td>
                            <RiskBadge
                              level={
                                st.officialStatus === 'evacuation'
                                  ? 'very_high'
                                  : st.officialStatus === 'alert'
                                    ? 'high'
                                    : st.officialStatus === 'low_water'
                                      ? 'moderate'
                                      : 'low'
                              }
                              toneOverride={
                                st.officialStatus === 'low_water' ? 'low_water' : undefined
                              }
                              labelOverride={STATION_STATUS_LABELS_ES[st.officialStatus]}
                            />
                          </td>
                          <td>{formatDateTimeAr(st.observedAt, undefined, undefined, false)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {canCollapseCorridor && (
                  <div className="corridor-toggle-wrap">
                    <span className="meta-text">
                      {corridorExpanded
                        ? `Mostrando las ${corridorStations.length} estaciones del corredor.`
                        : `Mostrando ${visibleCorridorStations.length} estaciones prioritarias de ${corridorStations.length}.`}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary corridor-toggle-btn"
                      aria-expanded={corridorExpanded}
                      aria-controls={stationsTableId}
                      onClick={() => setCorridorExpanded((prev) => !prev)}
                    >
                      {corridorExpanded
                        ? 'Mostrar solo estaciones principales'
                        : `Ver las ${corridorStations.length} estaciones del corredor`}
                    </button>
                  </div>
                )}
              </div>
            )}

            {filteredHotspots.length === 0 ? (
              <p className="meta-text">
                {wildfire?.configStatus === 'MISSING_CONFIG'
                  ? 'Sin focos satelitales: el servicio NASA FIRMS no está habilitado en este servidor.'
                  : 'No se detectaron focos de calor en PBA + Delta para el filtro y período seleccionados.'}
              </p>
            ) : (
              <div
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Contenedor de tabla desplazable por teclado (WCAG 2.1.1)
                tabIndex={0}
                role="region"
                aria-labelledby={tableCaptionId}
                className="table-wrapper"
              >
                <table className="data-table tabular-nums">
                  <caption id={tableCaptionId}>
                    Focos satelitales NASA FIRMS en PBA + Delta ({filteredHotspots.length} activos)
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Ubicación (Lat, Lon)</th>
                      <th scope="col">Confianza</th>
                      <th scope="col">Distancia a {location.name}</th>
                      <th scope="col">Intensidad (FRP, MW)</th>
                      <th scope="col">Satélite</th>
                      <th scope="col">Pasada (UTC-3)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHotspots.slice(0, 100).map((spot) => (
                      <tr key={spot.id}>
                        <th scope="row">
                          {spot.latitude.toFixed(3)}, {spot.longitude.toFixed(3)}
                        </th>
                        <td>
                          <RiskBadge
                            level={
                              spot.confidence === 'high'
                                ? 'very_high'
                                : spot.confidence === 'nominal'
                                  ? 'high'
                                  : 'moderate'
                            }
                            labelOverride={CONFIDENCE_LABELS_ES[spot.confidence]}
                          />
                        </td>
                        <td>
                          {formatDistanceKm(spot.distanceKm)}{' '}
                          {spot.bearingDeg !== null && spot.bearingDeg !== undefined
                            ? bearingToCardinalEs(spot.bearingDeg)
                            : ''}
                        </td>
                        <td>
                          {spot.frpMw !== null ? `${formatNumberEsAr(spot.frpMw, 1)} MW` : '—'}
                        </td>
                        <td>{spot.satellite}</td>
                        <td>{formatDateTimeAr(spot.acquiredAt, undefined, undefined, false)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {mapAttributions.length > 0 && (
          <AttributionFooter
            attributions={mapAttributions}
            isOfflineCache={isOfflineCache}
            cachedSavedAt={cachedSavedAt}
          />
        )}
      </section>
    </div>
  );
}
