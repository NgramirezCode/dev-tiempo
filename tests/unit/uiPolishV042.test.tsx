// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { OFFICIAL_URLS, SOURCE_CATALOG } from '@shared/constants/sources';
import { shiftIsoDate } from '@shared/risk/datetime';
import { generateEstimatedAlerts } from '@shared/risk/estimatedAlerts';
import { evaluateFloodRisk } from '@shared/risk/floodRisk';
import { evaluateWildfireRisk } from '@shared/risk/wildfireRisk';
import type { AlertItem } from '@shared/schemas/alerts';
import type { DataAttribution } from '@shared/schemas/common';
import type { FloodRiskSnapshot } from '@shared/schemas/flood';
import type { HydrologyStationSnapshot } from '@shared/schemas/hydrology';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AlertsPanel } from '@/modules/alerts/AlertsPanel';
import { FloodDetail } from '@/modules/flood/FloodDetail';
import MapView, {
  STATION_STATUS_COLORS_DARK,
  STATION_STATUS_COLORS_LIGHT,
} from '@/modules/map/MapView';
import { SettingsView } from '@/modules/settings/SettingsView';
import { WildfireDetail } from '@/modules/wildfire/WildfireDetail';
import { DEFAULT_LOCATION } from '@/services/storage';
import { normalizeOpenMeteoForecast } from '../../api/_lib/adapters/openMeteoForecast';
import { buildOpenMeteoForecastFixture } from '../fixtures/mockPayloads';

vi.mock('maplibre-gl', () => {
  class MockMap {
    on() {
      return this;
    }
    isStyleLoaded() {
      return false;
    }
    remove() {}
  }
  class MockPopup {
    remove() {}
  }
  return {
    Map: MockMap,
    Popup: MockPopup,
  };
});

vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));

const INA_ATTR: DataAttribution = {
  sourceId: 'ina-siyah',
  sourceName: SOURCE_CATALOG['ina-siyah'].sourceName,
  license: SOURCE_CATALOG['ina-siyah'].license,
  licenseUrl: SOURCE_CATALOG['ina-siyah'].licenseUrl,
  sourceUrl: SOURCE_CATALOG['ina-siyah'].sourceUrl,
  fetchedAt: '2026-12-29T15:00:00Z',
  dataTimestamp: '2026-12-29T12:00:00Z',
  isFallback: false,
  isStale: false,
};

const FLOOD_ATTR: DataAttribution = {
  sourceId: 'open-meteo-flood',
  sourceName: SOURCE_CATALOG['open-meteo-flood'].sourceName,
  license: SOURCE_CATALOG['open-meteo-flood'].license,
  licenseUrl: SOURCE_CATALOG['open-meteo-flood'].licenseUrl,
  sourceUrl: SOURCE_CATALOG['open-meteo-flood'].sourceUrl,
  fetchedAt: '2026-12-29T15:00:00Z',
  dataTimestamp: '2026-12-29T00:00:00Z',
  isFallback: false,
  isStale: false,
};

function buildFullSeriesFloodSnapshot(): FloodRiskSnapshot {
  const spStation: HydrologyStationSnapshot = {
    stationId: 'ina-38',
    externalPortId: '320',
    seriesId: 38,
    name: 'San Pedro',
    river: 'Riacho San Pedro / Paraná',
    latitude: -33.6745,
    longitude: -59.6497,
    distanceKm: 1.9,
    role: 'primary',
    corridorOrder: 7,
    heightM: 3.45,
    previousHeightM: 3.3,
    delta24hM: 0.15,
    trend: 'rising',
    officialStatus: 'alert',
    alertLevelM: 3.4,
    evacuationLevelM: 3.6,
    lowWaterLevelM: 0.84,
    zeroIgnM: 0.714,
    marginToAlertM: -0.05,
    marginToEvacuationM: 0.15,
    observedAt: '2026-12-29T12:00:00Z',
    isStale: false,
    telemetryKind: 'pna_scale',
    source: INA_ATTR,
  };

  // 21 barras completas (7 pasadas + 14 pronóstico hasta 11/01) con caudales altos al final
  const dischargeSeries = Array.from({ length: 21 }, (_, idx) => {
    const date = shiftIsoDate('2026-12-22', idx);
    const isForecast = idx >= 7;
    const dischargeM3s = 32000 + (idx % 5) * 2100;
    return {
      date,
      dischargeM3s,
      ensembleP75M3s: dischargeM3s + 600,
      ensembleMaxM3s: dischargeM3s + 1200,
      isForecast,
    };
  });

  return evaluateFloodRisk({
    location: { latitude: -33.68, longitude: -59.67, isInPba: true },
    precipitationSummary: {
      last24hMm: 2,
      last72hMm: 6,
      last7dMm: 18,
      next24hMm: 4,
      next72hMm: 8,
      daysWithoutSignificantRain: 2,
    },
    fluvialMetrics: {
      currentDischargeM3s: 36200,
      peakForecast7dM3s: 40400,
      peakForecastDate: '2027-01-04',
      baselineP50M3s: 14500,
      baselineP75M3s: 19800,
      baselineP90M3s: 29300,
      baselineP97M3s: 37500,
      baselineMaxM3s: 42657,
      ratioToMedian: 2.79,
      trend3dPct: 2.4,
    },
    dischargeSeries,
    primaryStation: spStation,
    corridorStations: [spStation],
    attributions: [INA_ATTR, FLOOD_ATTR],
    generatedAt: '2026-12-29T15:00:00Z',
  });
}

afterEach(() => {
  cleanup();
});

describe('Pulido UI v0.4.2: AlertsPanel, gráfico GloFAS p90 y leyenda de estaciones MapView', () => {
  it('AlertsPanel renderiza enlaces oficiales PNA e INA con noopener noreferrer en est-flood y SAT SMN en est-weather-*', () => {
    const rawForecast = buildOpenMeteoForecastFixture({
      tempC: 29,
      gustsKmh: 65,
      weatherCode: 96,
      rain24h: 12,
    });
    const weather = normalizeOpenMeteoForecast(rawForecast, -33.68, -59.67);
    const flood = buildFullSeriesFloodSnapshot();
    const alerts = generateEstimatedAlerts({
      locationId: 'ar-san-pedro-pba',
      weather,
      flood,
    });

    render(<AlertsPanel alerts={alerts} />);

    const articles = screen.getAllByRole('article');
    expect(articles.length).toBeGreaterThanOrEqual(2);

    const floodArticle = articles.find((el) => /ribereña|inundación/i.test(el.textContent ?? ''));
    expect(floodArticle).toBeDefined();

    const pnaLink = within(floodArticle!).getByRole('link', {
      name: /Prefectura Naval \(PNA\)/i,
    });
    const inaLink = within(floodArticle!).getByRole('link', {
      name: /INA SIyAH/i,
    });
    expect(pnaLink).toHaveAttribute('href', OFFICIAL_URLS.pnaAlturas);
    expect(pnaLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(pnaLink).toHaveAttribute('target', '_blank');
    expect(inaLink).toHaveAttribute('href', OFFICIAL_URLS.inaPortal);
    expect(inaLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(inaLink).toHaveAttribute('target', '_blank');
    expect(
      within(floodArticle!).queryByRole('link', { name: /SAT del SMN/i }),
    ).not.toBeInTheDocument();

    const stormArticle = articles.find((el) => /tormenta eléctrica/i.test(el.textContent ?? ''));
    expect(stormArticle).toBeDefined();
    const smnLink = within(stormArticle!).getByRole('link', { name: /SAT del SMN/i });
    expect(smnLink).toHaveAttribute('href', OFFICIAL_URLS.smnAlerts);
    expect(smnLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('FloodDetail reserva margen derecho en el SVG GloFAS para que la píldora p90 nunca se superponga con las barras', () => {
    const flood = buildFullSeriesFloodSnapshot();
    render(
      <FloodDetail
        flood={flood}
        error={null}
        isOfflineCache={false}
        cachedSavedAt={null}
        onRetry={() => {}}
      />,
    );

    const svg = screen.getByTestId('glofas-chart');
    const viewBoxParts = (svg.getAttribute('viewBox') ?? '').split(/\s+/).map(Number);
    expect(viewBoxParts).toHaveLength(4);
    const [, , viewWidth, viewHeight] = viewBoxParts;

    const pillGroup = screen.getByTestId('glofas-p90-pill');
    const pillRect = pillGroup.querySelector('rect');
    expect(pillRect).not.toBeNull();
    const pillX = Number(pillRect!.getAttribute('x'));
    const pillY = Number(pillRect!.getAttribute('y'));
    const pillW = Number(pillRect!.getAttribute('width'));
    const pillH = Number(pillRect!.getAttribute('height'));

    // Dentro del viewBox sin recortarse
    expect(pillX).toBeGreaterThan(0);
    expect(pillY).toBeGreaterThanOrEqual(0);
    expect(pillX + pillW).toBeLessThanOrEqual(viewWidth!);
    expect(pillY + pillH).toBeLessThanOrEqual(viewHeight!);

    // Ninguna de las 21 barras se superpone horizontalmente con la píldora p90
    const bars = screen.getAllByTestId('glofas-bar');
    expect(bars).toHaveLength(21);
    for (const bar of bars) {
      const barRight = Number(bar.getAttribute('x')) + Number(bar.getAttribute('width'));
      expect(pillX).toBeGreaterThanOrEqual(barRight + 6);
    }
  });

  it('MapView expone 4 colores diferenciados de estación en la leyenda (claro y oscuro) con Aguas bajas en violeta/índigo', () => {
    const flood = buildFullSeriesFloodSnapshot();

    const { rerender } = render(
      <MapView
        location={DEFAULT_LOCATION}
        resolvedTheme="light"
        isOnline={true}
        wildfire={null}
        flood={flood}
        airQuality={null}
        wildfireDays={2}
        onChangeWildfireDays={() => {}}
        isOfflineCache={false}
        cachedSavedAt={null}
      />,
    );

    const assertLegendPalette = (expected: typeof STATION_STATUS_COLORS_LIGHT) => {
      const legend = screen.getByLabelText('Leyenda del mapa');
      const statuses = ['normal', 'low_water', 'alert', 'evacuation'] as const;
      const fills = new Set<string>();

      for (const status of statuses) {
        const swatch = legend.querySelector(`svg[data-station-status="${status}"]`);
        expect(swatch).not.toBeNull();
        const rect = swatch!.querySelector('rect');
        const fill = rect?.getAttribute('fill');
        expect(fill).toBe(expected[status]);
        fills.add(fill!);
      }

      // Los 4 estados tienen colores estrictamente únicos y Aguas bajas no es ámbar/naranja
      expect(fills.size).toBe(4);
      expect(expected.low_water).not.toBe('#D97706');
      expect(expected.low_water).not.toBe(expected.alert);
      expect(within(legend).getByText('Normal')).toBeInTheDocument();
      expect(within(legend).getByText('Aguas bajas')).toBeInTheDocument();
      expect(within(legend).getByText('Alerta')).toBeInTheDocument();
      expect(within(legend).getByText('Evacuación')).toBeInTheDocument();
    };

    assertLegendPalette(STATION_STATUS_COLORS_LIGHT);

    rerender(
      <MapView
        location={DEFAULT_LOCATION}
        resolvedTheme="dark"
        isOnline={true}
        wildfire={null}
        flood={flood}
        airQuality={null}
        wildfireDays={2}
        onChangeWildfireDays={() => {}}
        isOfflineCache={false}
        cachedSavedAt={null}
      />,
    );

    assertLegendPalette(STATION_STATUS_COLORS_DARK);
  });

  it('AUD-16/18/30/31: AlertsPanel compact >3 muestra CTA, FloodDetail usa violeta Aguas bajas + aviso isStale + m/s, WildfireDetail adapta °F/m/s sin jerga y Settings aísla interior PBA', () => {
    const fourAlerts: AlertItem[] = [1, 2, 3, 4].map((idx) => ({
      id: `est-test-${idx}`,
      locationId: 'ar-san-pedro-pba',
      kind: 'estimated_advisory',
      domain: 'weather',
      severity: 'high',
      title: `Aviso estimado ${idx}`,
      summary: `Resumen ${idx}`,
      triggeredBy: ['Factor de prueba'],
      effectiveFrom: '2026-12-29T15:00:00Z',
      effectiveUntil: '2026-12-30T15:00:00Z',
      recommendations: ['Seguir canales oficiales.'],
      officialReference: {
        organism: 'SMN',
        label: 'Consultar SAT SMN',
        url: OFFICIAL_URLS.smnAlerts,
      },
      attribution: FLOOD_ATTR,
    }));
    const onViewAll = vi.fn();
    render(<AlertsPanel alerts={fourAlerts} compact onViewAllAlerts={onViewAll} />);
    expect(screen.getAllByRole('article')).toHaveLength(3);
    const cta = screen.getByRole('button', { name: 'Ver todos los avisos (4)' });
    fireEvent.click(cta);
    expect(onViewAll).toHaveBeenCalledTimes(1);
    cleanup();

    // FloodDetail con estación low_water + isStale + sudestada en m/s
    const baseFlood = buildFullSeriesFloodSnapshot();
    const lowWaterStaleFlood: FloodRiskSnapshot = {
      ...baseFlood,
      primaryStation: {
        ...baseFlood.primaryStation!,
        officialStatus: 'low_water',
        isStale: true,
      },
      corridorStations: [
        {
          ...baseFlood.primaryStation!,
          officialStatus: 'low_water',
          isStale: true,
        },
      ],
      sudestadaMetrics: {
        active: true,
        severity: 'moderate',
        sustainedSeWindKmh: 36,
        maxSeGustKmh: 54,
        dominantDirectionDeg: 150,
        durationHoursNext24h: 4,
        bonusPoints: 8,
      },
    };
    const { container } = render(
      <FloodDetail
        flood={lowWaterStaleFlood}
        error={null}
        windUnit="ms"
        isOfflineCache={false}
        cachedSavedAt={null}
        onRetry={() => {}}
      />,
    );
    expect(container.querySelector('.risk-low_water')).not.toBeNull();
    expect(screen.getByText(/Lectura oficial antigua/i)).toBeInTheDocument();
    expect(screen.getByText(/10,0 m\/s/i)).toBeInTheDocument();
    cleanup();

    // WildfireDetail en °F y m/s sin jerga MISSING_CONFIG / FIRMS_MAP_KEY / bbox
    const wf = evaluateWildfireRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      weather: {
        temperatureC: 32,
        relativeHumidityPct: 26,
        windSpeedKmh: 36,
        dryDaysCount: 4,
        last7dMm: 1,
        evaluatedAt: '2026-12-29T18:00:00-03:00',
      },
      hotspots: [],
      firmsAvailable: false,
      configStatus: 'MISSING_CONFIG',
      smoke: null,
      attributions: [FLOOD_ATTR],
    });
    const wfView = render(
      <WildfireDetail
        wildfire={wf}
        airQuality={null}
        error={null}
        tempUnit="F"
        windUnit="ms"
        isOfflineCache={false}
        cachedSavedAt={null}
        onRetry={() => {}}
        onOpenMap={() => {}}
      />,
    );
    expect(screen.getByText('Temperatura > 86 °F')).toBeInTheDocument();
    expect(screen.getByText('Viento > 8,3 m/s')).toBeInTheDocument();
    expect(screen.getByText(/Hora evaluada:/i)).toBeInTheDocument();
    expect(wfView.container.textContent).not.toMatch(/MISSING_CONFIG|FIRMS_MAP_KEY|bbox/i);
    cleanup();

    // SettingsView fuera del corredor Paraná (Tandil)
    render(
      <SettingsView
        preferences={{
          theme: 'system',
          tempUnit: 'C',
          windUnit: 'kmh',
          activeLocationId: 'tandil',
        }}
        activeLocation={{
          ...DEFAULT_LOCATION,
          id: 'tandil',
          name: 'Tandil',
          latitude: -37.33,
          longitude: -59.13,
        }}
        favorites={[DEFAULT_LOCATION]}
        weather={null}
        airQuality={null}
        flood={null}
        wildfire={wf}
        onUpdatePreferences={() => {}}
        onSelectLocation={() => {}}
        onRemoveFavorite={() => {}}
        onClearAllData={async () => {}}
      />,
    );
    expect(screen.getByText('No aplica fuera del corredor Paraná')).toBeInTheDocument();
    expect(screen.queryByText(/FIRMS_MAP_KEY/)).not.toBeInTheDocument();
  });
});
