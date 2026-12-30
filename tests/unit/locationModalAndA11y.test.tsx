// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SOURCE_CATALOG } from '@shared/constants/sources';
import { shiftIsoDate } from '@shared/risk/datetime';
import { evaluateFloodRisk } from '@shared/risk/floodRisk';
import type { DataAttribution } from '@shared/schemas/common';
import type { HydrologyStationSnapshot } from '@shared/schemas/hydrology';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { selectCompactCorridorStations } from '@/modules/flood/corridorCompact';
import { FloodDetail } from '@/modules/flood/FloodDetail';
import { LocationModal } from '@/modules/geolocation/LocationModal';
import { DEFAULT_LOCATION } from '@/services/storage';

const INA_ATTR: DataAttribution = {
  sourceId: 'ina-siyah',
  sourceName: SOURCE_CATALOG['ina-siyah'].sourceName,
  license: SOURCE_CATALOG['ina-siyah'].license,
  licenseUrl: SOURCE_CATALOG['ina-siyah'].licenseUrl,
  sourceUrl: SOURCE_CATALOG['ina-siyah'].sourceUrl,
  fetchedAt: '2026-12-30T15:00:00Z',
  dataTimestamp: '2026-12-30T12:00:00Z',
  isFallback: false,
  isStale: false,
};

const FLOOD_ATTR: DataAttribution = {
  sourceId: 'open-meteo-flood',
  sourceName: SOURCE_CATALOG['open-meteo-flood'].sourceName,
  license: SOURCE_CATALOG['open-meteo-flood'].license,
  licenseUrl: SOURCE_CATALOG['open-meteo-flood'].licenseUrl,
  sourceUrl: SOURCE_CATALOG['open-meteo-flood'].sourceUrl,
  fetchedAt: '2026-12-30T15:00:00Z',
  dataTimestamp: '2026-12-30T00:00:00Z',
  isFallback: false,
  isStale: false,
};

function build11CorridorStations(): HydrologyStationSnapshot[] {
  const entries: Array<{
    id: string;
    name: string;
    order: number;
    dist: number;
    role: HydrologyStationSnapshot['role'];
    status: HydrologyStationSnapshot['officialStatus'];
    height: number;
  }> = [
    {
      id: 'ina-31',
      name: 'Diamante',
      order: 1,
      dist: 190,
      role: 'upstream',
      status: 'evacuation',
      height: 5.93,
    },
    {
      id: 'ina-32',
      name: 'Victoria',
      order: 2,
      dist: 118,
      role: 'upstream',
      status: 'evacuation',
      height: 5.69,
    },
    {
      id: 'ina-34',
      name: 'Rosario',
      order: 3,
      dist: 114,
      role: 'upstream',
      status: 'normal',
      height: 4.1,
    },
    {
      id: 'ina-35',
      name: 'Villa Constitución',
      order: 4,
      dist: 69,
      role: 'upstream',
      status: 'alert',
      height: 4.36,
    },
    {
      id: 'ina-36',
      name: 'San Nicolás',
      order: 5,
      dist: 58,
      role: 'upstream',
      status: 'normal',
      height: 3.85,
    },
    {
      id: 'ina-37',
      name: 'Ramallo',
      order: 6,
      dist: 38,
      role: 'upstream',
      status: 'alert',
      height: 3.71,
    },
    {
      id: 'ina-38',
      name: 'San Pedro',
      order: 7,
      dist: 1.9,
      role: 'primary',
      status: 'normal',
      height: 3.16,
    },
    {
      id: 'ina-39',
      name: 'Baradero',
      order: 8,
      dist: 19,
      role: 'downstream',
      status: 'normal',
      height: 2.8,
    },
    {
      id: 'ina-40',
      name: 'Zárate',
      order: 9,
      dist: 72,
      role: 'downstream',
      status: 'normal',
      height: 2.01,
    },
    {
      id: 'ina-41',
      name: 'Campana',
      order: 10,
      dist: 84,
      role: 'downstream',
      status: 'normal',
      height: 1.92,
    },
    {
      id: 'ina-45',
      name: 'Ibicuy',
      order: 11,
      dist: 65,
      role: 'downstream',
      status: 'normal',
      height: 1.75,
    },
  ];

  return entries.map((e, i) => ({
    stationId: e.id,
    externalPortId: String(250 + i * 10),
    seriesId: 30 + i,
    name: e.name,
    river: 'Río Paraná',
    latitude: -33.67 + i * 0.05,
    longitude: -59.65 - i * 0.05,
    distanceKm: e.dist,
    role: e.role,
    corridorOrder: e.order,
    heightM: e.height,
    previousHeightM: e.height - 0.02,
    delta24hM: 0.02,
    trend: 'rising',
    officialStatus: e.status,
    alertLevelM: 3.4,
    evacuationLevelM: 3.6,
    lowWaterLevelM: 0.84,
    zeroIgnM: 0.714,
    marginToAlertM: 3.4 - e.height,
    marginToEvacuationM: 3.6 - e.height,
    observedAt: '2026-12-30T15:00:00Z',
    isStale: false,
    telemetryKind: 'pna_scale',
    source: INA_ATTR,
  }));
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

beforeEach(() => {
  // jsdom no implementa HTMLDialogElement.prototype.showModal/close por defecto
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Bloque A1: accesibilidad, combobox ARIA, corredor colapsable móvil y contraste', () => {
  it('LocationModal usa <h2> (sin doble <h1>) e implementa combobox ARIA con ArrowDown + Enter', () => {
    const onSelectLocation = vi.fn();
    const onClose = vi.fn();

    const { container } = render(
      <LocationModal
        open={true}
        isOnline={true}
        activeLocation={DEFAULT_LOCATION}
        favorites={[DEFAULT_LOCATION]}
        onClose={onClose}
        onSelectLocation={onSelectLocation}
        onToggleFavorite={() => {}}
        onRequestGps={() => {}}
        gpsLoading={false}
      />,
    );

    // Ningún <h1> dentro del modal (mantiene único <h1> de la página)
    expect(container.querySelectorAll('h1')).toHaveLength(0);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Cambiar ubicación' }),
    ).toBeInTheDocument();

    const combobox = screen.getByRole('combobox');
    expect(combobox).toHaveAttribute('aria-expanded', 'true');
    expect(combobox).toHaveAttribute('aria-autocomplete', 'list');

    const listboxId = combobox.getAttribute('aria-controls');
    expect(listboxId).toBeTruthy();
    const listbox = document.getElementById(listboxId!);
    expect(listbox).not.toBeNull();
    expect(listbox).toHaveAttribute('role', 'listbox');

    const options = within(listbox!).getAllByRole('option');
    expect(options.length).toBeGreaterThan(2);

    // Navegación con ArrowDown -> resalta opción 0 y actualiza aria-activedescendant + aria-selected
    fireEvent.keyDown(combobox, { key: 'ArrowDown' });
    expect(combobox).toHaveAttribute('aria-activedescendant', options[0]!.id);
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(options[0]).toHaveClass('location-result-active');

    // Segundo ArrowDown -> mueve a opción 1 y Enter la selecciona
    fireEvent.keyDown(combobox, { key: 'ArrowDown' });
    expect(combobox).toHaveAttribute('aria-activedescendant', options[1]!.id);
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    expect(options[0]).toHaveAttribute('aria-selected', 'false');

    fireEvent.keyDown(combobox, { key: 'Enter' });
    expect(onSelectLocation).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('selectCompactCorridorStations destaca primero la estación local y prioriza críticas/cercanas', () => {
    const stations = build11CorridorStations();
    const compact = selectCompactCorridorStations(stations, 4);

    expect(compact).toHaveLength(4);
    expect(compact[0]?.name).toBe('San Pedro');
    expect(compact[0]?.role).toBe('primary');
    // Las siguientes 3 son las 2 en evacuación (Victoria más cerca que Diamante) y la alerta más cercana (Ramallo)
    expect(compact.slice(1).map((s) => s.name)).toEqual(['Victoria', 'Diamante', 'Ramallo']);
  });

  it('FloodDetail en viewport móvil (< 640 px) colapsa a 4 estaciones, expande a 11 con botón accesible, evita doble (UTC-3) y ofrece tabla GloFAS', () => {
    const matchMediaMock = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(max-width: 639px)',
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    vi.stubGlobal('matchMedia', matchMediaMock);

    const stations = build11CorridorStations();
    const primary = stations.find((s) => s.role === 'primary')!;
    const dischargeSeries = Array.from({ length: 7 }, (_, idx) => ({
      date: shiftIsoDate('2026-12-25', idx),
      dischargeM3s: 19000 + idx * 400,
      ensembleP75M3s: 19500 + idx * 400,
      ensembleMaxM3s: 20500 + idx * 400,
      isForecast: idx >= 4,
    }));

    const flood = evaluateFloodRisk({
      location: { latitude: -33.68, longitude: -59.67, isInPba: true },
      precipitationSummary: {
        last24hMm: 2,
        last72hMm: 4,
        last7dMm: 10,
        next24hMm: 1,
        next72hMm: 3,
        daysWithoutSignificantRain: 2,
      },
      fluvialMetrics: {
        currentDischargeM3s: 20600,
        peakForecast7dM3s: 21400,
        peakForecastDate: '2026-12-31',
        baselineP50M3s: 14500,
        baselineP75M3s: 19800,
        baselineP90M3s: 29300,
        baselineP97M3s: 37500,
        baselineMaxM3s: 42657,
        ratioToMedian: 1.48,
        trend3dPct: 1.2,
      },
      dischargeSeries,
      primaryStation: primary,
      corridorStations: stations,
      attributions: [INA_ATTR, FLOOD_ATTR],
      generatedAt: '2026-12-30T15:00:00Z',
    });

    const { container } = render(
      <FloodDetail
        flood={flood}
        error={null}
        isOfflineCache={false}
        cachedSavedAt={null}
        onRetry={() => {}}
      />,
    );

    const tbodyRowsBefore = container.querySelectorAll('.stations-table tbody tr');
    expect(tbodyRowsBefore).toHaveLength(4);
    expect(tbodyRowsBefore[0]?.textContent).toContain('San Pedro');

    // Sin (UTC-3) duplicado en celdas de fecha de la tabla
    const lastCells = Array.from(container.querySelectorAll('.stations-table tbody td:last-child'));
    expect(lastCells.length).toBe(4);
    for (const cell of lastCells) {
      expect(cell.textContent).not.toContain('UTC-3');
      expect(cell.textContent).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
    }

    const toggleBtn = screen.getByRole('button', {
      name: 'Ver las 11 estaciones del corredor',
    });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelectorAll('.stations-table tbody tr')).toHaveLength(11);

    // Tabla accesible colapsable bajo gráfico SVG GloFAS
    const glofasSummary = screen.getByText(/Ver tabla de datos del gráfico GloFAS \(7 días\)/);
    expect(glofasSummary).toBeInTheDocument();
  });

  it('tokens.css cumple contraste no textual WCAG 1.4.11 (>= 3:1) en --border-strong y --risk-low-border', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');

    const lightBorderStrong = css.match(
      /:root\s*\{[\s\S]*?--border-strong:\s*(#[0-9a-fA-F]{6})/,
    )?.[1];
    const lightRiskLowBorder = css.match(
      /:root\s*\{[\s\S]*?--risk-low-border:\s*(#[0-9a-fA-F]{6})/,
    )?.[1];
    const darkBlock = css.match(/:root\[data-theme='dark'\]\s*\{([\s\S]*?)\}/)?.[1] ?? '';
    const darkBorderStrong = darkBlock.match(/--border-strong:\s*(#[0-9a-fA-F]{6})/)?.[1];

    expect(lightBorderStrong).toBeDefined();
    expect(lightRiskLowBorder).toBeDefined();
    expect(darkBorderStrong).toBeDefined();

    // Claro: contra --surface (#ffffff) y --surface-subtle (#f1f5f9)
    expect(contrastRatio(lightBorderStrong!, '#ffffff')).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lightBorderStrong!, '#f1f5f9')).toBeGreaterThanOrEqual(3);
    // Claro: barra verde contra --surface (#ffffff) y --border-subtle (#e2e8f0)
    expect(contrastRatio(lightRiskLowBorder!, '#ffffff')).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lightRiskLowBorder!, '#e2e8f0')).toBeGreaterThanOrEqual(3);
    // Oscuro: contra --surface (#111827) y --surface-subtle (#1e293b)
    expect(contrastRatio(darkBorderStrong!, '#111827')).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(darkBorderStrong!, '#1e293b')).toBeGreaterThanOrEqual(3);
  });
});
