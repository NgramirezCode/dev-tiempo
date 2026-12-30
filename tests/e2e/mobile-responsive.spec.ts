import { expect, test, type Page } from '@playwright/test';

// Bloquear SW en pruebas responsive/race determinísticas para interceptar siempre /api/*
test.use({ serviceWorkers: 'block' });

const NOW_ISO = '2026-12-30T15:00:00Z';

const INA_SOURCE = {
  sourceId: 'ina-siyah',
  sourceName: 'INA SIyAH (Red PNA / SAT2)',
  license: 'Datos públicos INA/PNA (sin SLA)',
  licenseUrl: 'https://www.ina.gob.ar/alerta/',
  sourceUrl: 'https://alerta.ina.gob.ar/',
  fetchedAt: NOW_ISO,
  dataTimestamp: '2026-12-30T12:00:00Z',
  isFallback: false,
  isStale: false,
};

function makeStation(
  order: number,
  id: string,
  name: string,
  heightM: number,
  alertLevelM: number,
  evacuationLevelM: number,
  officialStatus: 'low_water' | 'normal' | 'alert' | 'evacuation',
  role: 'upstream' | 'primary' | 'downstream',
) {
  return {
    stationId: id,
    externalPortId: String(240 + order * 10),
    seriesId: 30 + order,
    name,
    river: 'Río Paraná',
    latitude: -32.0 - order * 0.2,
    longitude: -60.5 + order * 0.15,
    distanceKm: role === 'primary' ? 1.9 : Math.abs(order - 7) * 28,
    role,
    corridorOrder: order,
    heightM,
    previousHeightM: Number((heightM - 0.04).toFixed(2)),
    delta24hM: 0.04,
    trend: 'rising' as const,
    officialStatus,
    alertLevelM,
    evacuationLevelM,
    lowWaterLevelM: 0.84,
    zeroIgnM: 0.714,
    marginToAlertM: Number((alertLevelM - heightM).toFixed(2)),
    marginToEvacuationM: Number((evacuationLevelM - heightM).toFixed(2)),
    observedAt: '2026-12-30T12:00:00Z',
    isStale: false,
    telemetryKind: 'pna_scale' as const,
    source: INA_SOURCE,
  };
}

const CORRIDOR_11_STATIONS = [
  makeStation(1, 'ina-31', 'Diamante', 5.82, 5.3, 5.5, 'evacuation', 'upstream'),
  makeStation(2, 'ina-32', 'Victoria', 5.41, 4.6, 4.9, 'evacuation', 'upstream'),
  makeStation(3, 'ina-34', 'Rosario', 5.09, 5.0, 5.25, 'alert', 'upstream'),
  makeStation(4, 'ina-35', 'Villa Constitución', 4.12, 4.0, 4.5, 'alert', 'upstream'),
  makeStation(5, 'ina-36', 'San Nicolás', 3.9, 4.2, 5.0, 'normal', 'upstream'),
  makeStation(6, 'ina-37', 'Ramallo', 3.62, 3.5, 4.0, 'alert', 'upstream'),
  makeStation(7, 'ina-38', 'San Pedro', 3.17, 3.4, 3.6, 'normal', 'primary'),
  makeStation(8, 'ina-39', 'Baradero', 2.65, 2.8, 3.1, 'normal', 'downstream'),
  makeStation(9, 'ina-40', 'Zárate', 1.85, 2.2, 2.4, 'normal', 'downstream'),
  makeStation(10, 'ina-41', 'Campana', 0.62, 2.2, 2.45, 'low_water', 'downstream'),
  makeStation(11, 'ina-45', 'Ibicuy', 0.55, 2.0, 2.3, 'low_water', 'downstream'),
];

function makeWeather(lat: number, lon: number, tempC: number) {
  return {
    location: {
      latitude: lat,
      longitude: lon,
      timezone: 'America/Argentina/Buenos_Aires',
      isInPba: true,
    },
    current: {
      time: '2026-12-30T12:00:00-03:00',
      temperatureC: tempC,
      apparentTemperatureC: tempC + 1.2,
      relativeHumidityPct: 52,
      precipitationMm: 0,
      windSpeedKmh: 18,
      windDirectionDeg: 145,
      windGustsKmh: 34,
      weatherCode: 2,
      conditionLabelEs: 'Parcialmente nublado',
      isDay: true,
    },
    hourly: Array.from({ length: 24 }, (_, idx) => ({
      time: `2026-12-30T${String((12 + idx) % 24).padStart(2, '0')}:00:00-03:00`,
      temperatureC: tempC - (idx % 3),
      precipitationProbabilityPct: 15,
      precipitationMm: 0,
      windSpeedKmh: 18,
      weatherCode: 2,
    })),
    daily: [
      {
        date: '2026-12-30',
        weatherCode: 2,
        temperatureMaxC: tempC + 2,
        temperatureMinC: tempC - 8,
        precipitationSumMm: 0,
        precipitationProbabilityMaxPct: 20,
        windSpeedMaxKmh: 24,
        windGustsMaxKmh: 38,
      },
    ],
    precipitationSummary: {
      last24hMm: 0,
      last72hMm: 4,
      last7dMm: 12,
      next24hMm: 2,
      next72hMm: 6,
      daysWithoutSignificantRain: 2,
    },
    airQuality: {
      location: { latitude: lat, longitude: lon, isInPba: true },
      current: {
        time: '2026-12-30T12:00:00-03:00',
        pm25: 12.4,
        pm10: 18.0,
        carbonMonoxide: 140,
        usAqi: 48,
        europeanAqi: 30,
        category: 'low',
        categoryLabelEs: 'Buena',
      },
      hourly: [{ time: '2026-12-30T12:00:00-03:00', pm25: 12.4, usAqi: 48 }],
      status: 'ok',
      attribution: {
        sourceId: 'open-meteo-air-quality',
        sourceName: 'Open-Meteo Air Quality (Copernicus CAMS)',
        license: 'CC BY 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        sourceUrl: 'https://open-meteo.com/en/docs/air-quality-api',
        fetchedAt: NOW_ISO,
        dataTimestamp: '2026-12-30T12:00:00-03:00',
        isFallback: false,
        isStale: false,
      },
      generatedAt: NOW_ISO,
    },
    status: 'ok',
    attribution: {
      sourceId: 'open-meteo-forecast',
      sourceName: 'Open-Meteo Forecast',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      sourceUrl: 'https://open-meteo.com/',
      fetchedAt: NOW_ISO,
      dataTimestamp: '2026-12-30T12:00:00-03:00',
      isFallback: false,
      isStale: false,
    },
    generatedAt: NOW_ISO,
  };
}

function makeFlood(lat: number, lon: number, withCorridor: boolean) {
  const dischargeSeries = Array.from({ length: 21 }, (_, idx) => {
    const dt = new Date(Date.UTC(2026, 11, 23 + idx));
    return {
      date: dt.toISOString().slice(0, 10),
      dischargeM3s: 18500 + (idx % 4) * 1400,
      ensembleP75M3s: 20500,
      ensembleMaxM3s: 22500,
      isForecast: idx >= 7,
    };
  });

  return {
    location: { latitude: lat, longitude: lon, isInPba: true },
    level: withCorridor ? 'moderate' : 'low',
    score: withCorridor ? 46 : 12,
    pluvialSubIndex: 12,
    fluvialSubIndex: withCorridor ? 46 : 10,
    gaugeSubIndex: withCorridor ? 46 : null,
    hydrologySource: withCorridor ? 'ina_real_gauge' : 'glofas_fallback',
    fluvialApplicable: true,
    pluvialMetrics: { rain24hMm: 2, rain72hMm: 6, rain7dAntecedentMm: 12 },
    fluvialMetrics: {
      currentDischargeM3s: 19200,
      peakForecast7dM3s: 21200,
      peakForecastDate: '2027-01-02',
      baselineP50M3s: 14000,
      baselineP75M3s: 18600,
      baselineP90M3s: 29300,
      baselineMaxM3s: 42657,
      ratioToMedian: 1.51,
      trend3dPct: 2.1,
    },
    primaryStation: withCorridor ? CORRIDOR_11_STATIONS[6] : null,
    corridorStations: withCorridor ? CORRIDOR_11_STATIONS : [],
    sudestadaMetrics: {
      active: false,
      severity: 'none',
      sustainedSeWindKmh: null,
      maxSeGustKmh: null,
      durationHoursNext24h: 0,
      dominantDirectionDeg: null,
      bonusPoints: 0,
    },
    topographicZones: withCorridor
      ? [
          {
            zone: 'bluff_urban',
            labelEs: 'Casco urbano (barranca)',
            elevationHintEs: '~20–30 m s.n.m.',
            level: 'low',
            score: 12,
            summaryEs: 'Sin lluvias fuertes previstas.',
          },
          {
            zone: 'riverfront_lowland',
            labelEs: 'Costanera, puerto y bajos ribereños',
            elevationHintEs: '~0–4 m s.n.m.',
            level: 'moderate',
            score: 46,
            summaryEs: 'Responde a la altura en San Pedro (3,17 m).',
          },
          {
            zone: 'delta_islands',
            labelEs: 'Islas del Delta y canales',
            elevationHintEs: '~0–3 m s.n.m.',
            level: 'high',
            score: 54,
            summaryEs: 'Sensibilidad alta en islas del Delta.',
          },
        ]
      : [],
    officialLinks: {
      ina: 'https://alerta.ina.gob.ar/',
      pna: 'https://contenidosweb.prefecturanaval.gob.ar/alturas/',
    },
    dischargeSeries,
    factors: [
      {
        id: withCorridor ? 'hydrology-local-stage' : 'pluvial-24h',
        domain: withCorridor ? 'fluvial' : 'pluvial',
        label: withCorridor ? 'Altura real en Puerto San Pedro' : 'Lluvia acumulada 24 h',
        valueFormatted: withCorridor ? '3,17 m (alerta 3,40 m)' : '2,0 mm',
        impact: withCorridor ? 'moderate' : 'low',
      },
    ],
    limitations: ['Modelo informativo local.'],
    disclaimer: 'Herramienta informativa personal.',
    status: 'ok',
    attributions: [
      {
        sourceId: 'open-meteo-flood',
        sourceName: 'Open-Meteo Flood (Copernicus GloFAS v4)',
        license: 'CC BY 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        sourceUrl: 'https://open-meteo.com/en/docs/flood-api',
        fetchedAt: NOW_ISO,
        dataTimestamp: '2026-12-30T00:00:00Z',
        isFallback: false,
        isStale: false,
      },
    ],
    generatedAt: NOW_ISO,
  };
}

function makeWildfire(lat: number, lon: number) {
  return {
    location: { latitude: lat, longitude: lon, isInPba: true },
    level: 'moderate',
    score: 36,
    configStatus: 'OK',
    meteorologicalSubIndex: 36,
    hotspotSubIndex: 15,
    smokeSubIndex: 18,
    rule303030: {
      temperatureC: 28.4,
      humidityPct: 52,
      windSpeedKmh: 18,
      tempOver30: false,
      humidityUnder30: false,
      windOver30: false,
      conditionsMet: 0,
      evaluatedAt: '2026-12-30T15:00:00-03:00',
    },
    dryDaysCount: 2,
    nearbyCounts: {
      within15kmTotal: 0,
      within15kmReliable: 0,
      within50kmTotal: 1,
      within50kmReliable: 1,
      nearestHotspotKm: 28.5,
    },
    hotspots: [
      {
        id: 'NOAA-20:-33.5000:-59.4000:2026-12-30:1400',
        latitude: -33.5,
        longitude: -59.4,
        acquiredAt: '2026-12-30T14:00:00Z',
        acqDate: '2026-12-30',
        acqTime: '1400',
        satellite: 'NOAA-20',
        instrument: 'VIIRS',
        confidence: 'nominal',
        frpMw: 14.2,
        brightTi4K: 332.1,
        dayNight: 'D',
        distanceKm: 28.5,
        bearingDeg: 48,
      },
    ],
    smokeMetrics: { pm25: 12.4, pm10: 18.0, carbonMonoxide: 140, usAqi: 48 },
    factors: [
      {
        id: 'wildfire-303030',
        domain: 'meteorological',
        label: 'Regla 30-30-30',
        valueFormatted: '0/3 activas',
        impact: 'low',
      },
    ],
    limitations: ['La nubosidad densa puede ocultar focos activos.'],
    disclaimer: 'Herramienta informativa personal.',
    status: 'ok',
    attributions: [
      {
        sourceId: 'nasa-firms-viirs',
        sourceName: 'NASA FIRMS (VIIRS NRT)',
        license: 'NASA EOSDIS LANCE',
        licenseUrl: 'https://www.earthdata.nasa.gov/data/tools/firms/faq',
        sourceUrl: 'https://firms.modaps.eosdis.nasa.gov/',
        fetchedAt: NOW_ISO,
        dataTimestamp: '2026-12-30T14:00:00Z',
        isFallback: false,
        isStale: false,
      },
    ],
    generatedAt: NOW_ISO,
  };
}

async function setupMobileMocks(page: Page, options?: { delaySanPedroMs?: number }) {
  const requestedUrls: string[] = [];

  await page.route(/\/api\/weather\?/, async (route) => {
    const url = route.request().url();
    requestedUrls.push(url);
    const parsed = new URL(url);
    const lat = Number(parsed.searchParams.get('lat') ?? '-33.68');
    const lon = Number(parsed.searchParams.get('lon') ?? '-59.67');

    if (options?.delaySanPedroMs && Math.abs(lat - -33.68) < 0.05) {
      await new Promise((r) => setTimeout(r, options.delaySanPedroMs));
    }

    const temp = Math.abs(lat - -38.72) < 0.1 ? 19.5 : Math.abs(lat - -34.92) < 0.1 ? 24.0 : 28.4;
    await route.fulfill({ json: makeWeather(lat, lon, temp) });
  });

  await page.route(/\/api\/flood\?/, async (route) => {
    const url = route.request().url();
    requestedUrls.push(url);
    const parsed = new URL(url);
    const lat = Number(parsed.searchParams.get('lat') ?? '-33.68');
    const lon = Number(parsed.searchParams.get('lon') ?? '-59.67');
    const isSanPedro = Math.abs(lat - -33.68) < 0.1;
    await route.fulfill({ json: makeFlood(lat, lon, isSanPedro) });
  });

  await page.route(/\/api\/wildfire\?/, async (route) => {
    const url = route.request().url();
    requestedUrls.push(url);
    const parsed = new URL(url);
    const lat = Number(parsed.searchParams.get('lat') ?? '-33.68');
    const lon = Number(parsed.searchParams.get('lon') ?? '-59.67');
    await route.fulfill({ json: makeWildfire(lat, lon) });
  });

  await page.route(/https:\/\/tiles\.openfreemap\.org\//, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        version: 8,
        name: 'empty-test-style',
        sources: {},
        layers: [],
      }),
    });
  });

  return requestedUrls;
}

test('320×568 (100 % y 125 %): 0 overflow horizontal, <caption> full-width, iconos intactos y barra de cotas contenida', async ({
  page,
}) => {
  await setupMobileMocks(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');

  await expect(page.getByText('28,4 °C')).toBeVisible();

  const homeMetrics = await page.evaluate(() => {
    const svgs = Array.from(document.querySelectorAll('.location-trigger svg')).map(
      (el) => el.getBoundingClientRect().width,
    );
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      minIconWidth: Math.min(...svgs),
    };
  });
  expect(homeMetrics.overflowX).toBe(false);
  expect(homeMetrics.minIconWidth).toBeGreaterThanOrEqual(14);

  // Ir a Riesgos y validar caption full-width, 0 overflow y etiqueta Alerta contenida
  await page.getByRole('button', { name: /Riesgos/ }).click();
  await expect(page.getByText('Alerta 3,40 m', { exact: true })).toBeVisible();

  const assertRisksGeometry = async () => {
    const metrics = await page.evaluate(() => {
      const table = document.querySelector('.stations-table');
      const caption = table?.querySelector('caption');
      const wrap = document.querySelector('.gauge-bar-wrap')?.getBoundingClientRect();
      const alertLbl = document.querySelector('.gauge-threshold-alert')?.getBoundingClientRect();
      return {
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        captionDisplay: caption ? window.getComputedStyle(caption).display : '',
        captionWidth: caption?.getBoundingClientRect().width ?? 0,
        tableWidth: table?.getBoundingClientRect().width ?? 0,
        alertRight: alertLbl?.right ?? 0,
        alertLeft: alertLbl?.left ?? 0,
        wrapRight: wrap?.right ?? 0,
        wrapLeft: wrap?.left ?? 0,
      };
    });
    expect(metrics.overflowX).toBe(false);
    expect(metrics.captionDisplay).toBe('block');
    expect(metrics.captionWidth).toBeGreaterThanOrEqual(metrics.tableWidth * 0.9);
    expect(metrics.alertRight).toBeLessThanOrEqual(metrics.wrapRight + 2);
    expect(metrics.alertLeft).toBeGreaterThanOrEqual(metrics.wrapLeft - 2);
  };

  await assertRisksGeometry();

  // Simular escala tipográfica 125 % (WCAG 1.4.4)
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '125%';
  });
  await assertRisksGeometry();
});

test('360×800: sin trampa de scroll anidado, corredor colapsable 4->11, targets >= 44 px, foco h1 y combobox ARIA', async ({
  page,
}) => {
  await setupMobileMocks(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');

  await expect(page.getByText('28,4 °C')).toBeVisible();

  // Al cambiar de pestaña a Riesgos el foco se mueve al <h1> principal
  await page.getByRole('button', { name: /Riesgos/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Riesgos y Avisos');
  const activeTag = await page.evaluate(() => document.activeElement?.tagName);
  expect(activeTag).toBe('H1');

  // Esperar a que cargue el chunk lazy de RisksView y la tabla del corredor
  await expect(page.locator('.stations-table tbody tr').first()).toBeVisible();

  // Sin trampa de scroll vertical en .table-wrapper-corridor y colapsado inicial a 4 filas (San Pedro 1ra)
  const corridorState = await page.evaluate(() => {
    const wrapper = document.querySelector('.table-wrapper-corridor') as HTMLElement | null;
    const rows = Array.from(document.querySelectorAll('.stations-table tbody tr'));
    const duplicateTz = rows.some((row) =>
      /\(UTC-3\).*\(UTC-3\)|\(UTC-3\)/.test(row.textContent ?? ''),
    );
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      nestedScroll: wrapper ? wrapper.scrollHeight > wrapper.clientHeight + 2 : false,
      rowCount: rows.length,
      firstRowText: rows[0]?.textContent ?? '',
      duplicateTz,
    };
  });
  expect(corridorState.overflowX).toBe(false);
  expect(corridorState.nestedScroll).toBe(false);
  expect(corridorState.rowCount).toBe(4);
  expect(corridorState.firstRowText).toContain('San Pedro');
  expect(corridorState.firstRowText).toContain('Local');
  expect(corridorState.duplicateTz).toBe(false);

  // Botón accesible >= 44 px expande a las 11 estaciones
  const expandBtn = page.getByRole('button', { name: 'Ver las 11 estaciones del corredor' });
  await expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
  const expandBox = await expandBtn.boundingBox();
  expect(expandBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expandBtn.click();
  await expect(page.locator('.stations-table tbody tr')).toHaveCount(11);

  // Todos los botones visibles y enlaces .btn cumplen target táctil >= 44 px de altura
  const undersizedTargets = await page.evaluate(() => {
    const els = Array.from(
      document.querySelectorAll<HTMLElement>(
        'header button, nav button, main button, main a.btn, main a.alert-official-link',
      ),
    );
    return els
      .filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.height < 43.5;
      })
      .map((el) => ({
        text: el.textContent?.trim() || el.getAttribute('aria-label') || el.className,
        height: Math.round(el.getBoundingClientRect().height),
      }));
  });
  expect(undersizedTargets).toEqual([]);

  // Tabla accesible <details> bajo el gráfico GloFAS
  await page.getByText(/Ver tabla de datos del gráfico GloFAS/).click();
  await expect(page.locator('.glofas-data-table tbody tr')).toHaveCount(21);

  // Modal de ubicación: único <h1> en el documento y combobox ARIA
  await page.getByRole('button', { name: /Cambiar ubicación/ }).click();
  await expect(page.getByRole('combobox')).toBeVisible();
  expect(await page.locator('h1').count()).toBe(1);
});

test('844×390 (landscape): 0 overflow horizontal y mapa visible sin recorte', async ({ page }) => {
  await setupMobileMocks(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');

  await expect(page.getByText('28,4 °C')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(
    false,
  );

  await page.getByRole('button', { name: 'Mapa', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Mapa interactivo PBA/ })).toBeVisible();

  const mapMetrics = await page.evaluate(() => {
    const wrap = document.querySelector('.map-container-wrap')?.getBoundingClientRect();
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      height: wrap?.height ?? 0,
    };
  });
  expect(mapMetrics.overflowX).toBe(false);
  expect(mapMetrics.height).toBeGreaterThanOrEqual(180);
});

test('Cambio rápido de ciudad sin fuga de respuestas lentas y toggle 24 h / 48 h con 1 sola petición /api/wildfire', async ({
  page,
}) => {
  const requestedUrls = await setupMobileMocks(page, { delaySanPedroMs: 450 });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');

  // Abrir selector rápido inmediatamente mientras San Pedro aún está en vuelo
  await page.getByRole('button', { name: /Cambiar ubicación/ }).click();
  await page.locator('button.location-select-btn', { hasText: 'La Plata' }).click();

  // Cambiar de inmediato a Bahía Blanca (interior PBA)
  await page.getByRole('button', { name: /Cambiar ubicación/ }).click();
  await page.locator('button.location-select-btn', { hasText: 'Bahía Blanca' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Bahía Blanca');
  await expect(page.getByText('19,5 °C')).toBeVisible();

  // Esperar más que el retraso de San Pedro (450 ms) para confirmar que la respuesta tardía NO pisa Bahía Blanca
  await page.waitForTimeout(600);
  await expect(page.getByText('19,5 °C')).toBeVisible();
  await expect(page.getByText('28,4 °C')).toHaveCount(0);

  // Confirmar en Mapa que el toggle 24 h / 48 h dispara EXACTAMENTE 1 llamada a /api/wildfire
  await page.getByRole('button', { name: 'Mapa', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Mapa interactivo PBA/ })).toBeVisible();

  const countBeforeToggle = requestedUrls.length;
  await page.getByRole('button', { name: '24 h', exact: true }).click();
  await expect.poll(() => requestedUrls.length, { timeout: 5000 }).toBe(countBeforeToggle + 1);

  const deltaCalls = requestedUrls.slice(countBeforeToggle);
  expect(deltaCalls).toHaveLength(1);
  expect(deltaCalls[0]).toContain('/api/wildfire?');
  expect(deltaCalls[0]).toContain('days=1');
});
