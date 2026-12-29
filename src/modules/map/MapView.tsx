import { OFFICIAL_URLS } from '@shared/constants/sources';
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

const FLOOD_COLORS: Record<string, string> = {
  low: '#10B981',
  moderate: '#D97706',
  high: '#EA580C',
  very_high: '#DC2626',
};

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
  root.style.fontFamily = 'system-ui, sans-serif';
  root.style.fontSize = '13px';
  root.style.lineHeight = '1.4';
  root.style.color = '#0F172A';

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
  root.style.fontFamily = 'system-ui, sans-serif';
  root.style.fontSize = '13px';
  root.style.lineHeight = '1.45';
  root.style.color = '#0F172A';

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
  link.style.display = 'inline-block';
  link.style.marginTop = '4px';
  link.style.fontWeight = '600';
  link.style.color = '#0369A1';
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
  const tableCaptionId = useId();
  const stationsTableCaptionId = useId();

  const [showHotspots, setShowHotspots] = useState(true);
  const [showStations, setShowStations] = useState(true);
  const [showHydrology, setShowHydrology] = useState(true);
  const [showSmokeOverlay, setShowSmokeOverlay] = useState(true);
  const [confidenceFilter, setConfidenceFilter] = useState<'all' | 'reliable'>('all');
  const [viewMode, setViewMode] = useState<'map' | 'table'>('map');
  const [mapFailed, setMapFailed] = useState(false);

  const corridorStations = useMemo(() => flood?.corridorStations ?? [], [flood?.corridorStations]);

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

  const effectiveTableMode = viewMode === 'table' || mapFailed || !isOnline;
  const styleUrl = resolvedTheme === 'dark' ? MAP_STYLE_DARK : MAP_STYLE_LIGHT;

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

        // Fuente y capas de hidrología + anillos 15 km / 50 km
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
              'line-color': resolvedTheme === 'dark' ? '#38BDF8' : '#0369A1',
              'line-width': 1.5,
              'line-dasharray': [4, 3],
              'line-opacity': 0.75,
            },
            layout: {
              visibility: showHydrology ? 'visible' : 'none',
            },
          });
        }
        if (!map.getLayer('active-location-point')) {
          map.addLayer({
            id: 'active-location-point',
            type: 'circle',
            source: 'hydrology-context',
            filter: ['==', ['geometry-type'], 'Point'],
            paint: {
              'circle-radius': 9,
              'circle-color': FLOOD_COLORS[flood?.level ?? 'low'] ?? '#0369A1',
              'circle-stroke-width': 3,
              'circle-stroke-color': '#FFFFFF',
            },
            layout: {
              visibility: showHydrology ? 'visible' : 'none',
            },
          });
        }

        // Fuente y capa de focos de calor NASA FIRMS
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
                  location.name,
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

        // Fuente y capa de estaciones hidrométricas oficiales INA SIyAH / PNA
        if (!map.getSource('ina-stations')) {
          map.addSource('ina-stations', {
            type: 'geojson',
            data: stationsGeoJson,
          });
        }
        if (!map.getLayer('ina-stations-layer')) {
          map.addLayer({
            id: 'ina-stations-layer',
            type: 'circle',
            source: 'ina-stations',
            paint: {
              'circle-radius': ['match', ['get', 'role'], 'primary', 10, 7.5],
              'circle-color': [
                'match',
                ['get', 'officialStatus'],
                'evacuation',
                '#DC2626',
                'alert',
                '#EA580C',
                'low_water',
                '#D97706',
                '#0284C7',
              ],
              'circle-stroke-width': 2.5,
              'circle-stroke-color': '#FFFFFF',
            },
            layout: {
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
  }, [effectiveTableMode, styleUrl]);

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
    if (map.getLayer('active-location-point')) {
      map.setLayoutProperty(
        'active-location-point',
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
              Estilos OpenFreeMap ({resolvedTheme === 'dark' ? 'dark' : 'liberty'}) · Bbox PBA +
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
                <span>
                  <Layers size={14} aria-hidden="true" style={{ verticalAlign: 'middle' }} />{' '}
                  <strong>Focos VIIRS:</strong>
                </span>
                <span>
                  <span className="legend-dot" style={{ background: '#DC2626' }} />
                  Alta
                </span>
                <span>
                  <span className="legend-dot" style={{ background: '#EA580C' }} />
                  Nominal
                </span>
                <span>
                  <span className="legend-dot" style={{ background: '#D97706' }} />
                  Baja
                </span>
                <span>
                  <span className="legend-dot" style={{ background: '#0284C7' }} />
                  Estaciones INA/PNA
                </span>
                <span>
                  <span className="legend-dot" style={{ background: '#0369A1' }} />
                  Radios 15 / 50 km
                </span>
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
              <div
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Contenedor de tabla desplazable por teclado (WCAG 2.1.1)
                tabIndex={0}
                role="region"
                aria-labelledby={stationsTableCaptionId}
                className="table-wrapper"
              >
                <table className="data-table stations-table tabular-nums">
                  <caption id={stationsTableCaptionId}>
                    Estaciones hidrométricas INA SIyAH / PNA ({corridorStations.length} puertos del
                    Paraná y Delta)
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
                    {corridorStations.map((st) => (
                      <tr
                        key={st.stationId}
                        className={st.role === 'primary' ? 'station-row-primary' : ''}
                      >
                        <th scope="row">
                          {st.name}
                          {st.role === 'primary' ? ' (Local)' : ''}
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
                            labelOverride={STATION_STATUS_LABELS_ES[st.officialStatus]}
                          />
                        </td>
                        <td>{formatDateTimeAr(st.observedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {filteredHotspots.length === 0 ? (
              <p className="meta-text">
                {wildfire?.configStatus === 'MISSING_CONFIG'
                  ? 'Sin focos satelitales: falta configurar FIRMS_MAP_KEY en el servidor.'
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
                      <th scope="col">FRP (MW)</th>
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
                        <td>{formatDateTimeAr(spot.acquiredAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {wildfire && (
          <AttributionFooter
            attributions={wildfire.attributions}
            isOfflineCache={isOfflineCache}
            cachedSavedAt={cachedSavedAt}
          />
        )}
      </section>
    </div>
  );
}
