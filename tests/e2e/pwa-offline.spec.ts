import { expect, test } from '@playwright/test';

// Sin `serviceWorkers: 'block'` para validar el ciclo real del Service Worker Workbox + offline
const NOW_ISO = '2026-12-30T15:00:00Z';

const OFFLINE_WEATHER = {
  location: {
    latitude: -33.68,
    longitude: -59.67,
    timezone: 'America/Argentina/Buenos_Aires',
    isInPba: true,
  },
  current: {
    time: '2026-12-30T12:00:00-03:00',
    temperatureC: 27.6,
    apparentTemperatureC: 28.9,
    relativeHumidityPct: 50,
    precipitationMm: 0,
    windSpeedKmh: 16,
    windDirectionDeg: 90,
    windGustsKmh: 28,
    weatherCode: 1,
    conditionLabelEs: 'Mayormente despejado',
    isDay: true,
  },
  hourly: [
    {
      time: '2026-12-30T12:00:00-03:00',
      temperatureC: 27.6,
      precipitationProbabilityPct: 10,
      precipitationMm: 0,
      windSpeedKmh: 16,
      weatherCode: 1,
    },
  ],
  daily: [
    {
      date: '2026-12-30',
      weatherCode: 1,
      temperatureMaxC: 29.4,
      temperatureMinC: 17.8,
      precipitationSumMm: 0,
      precipitationProbabilityMaxPct: 10,
      windSpeedMaxKmh: 20,
      windGustsMaxKmh: 30,
    },
  ],
  precipitationSummary: {
    last24hMm: 0,
    last72hMm: 0,
    last7dMm: 8,
    next24hMm: 0,
    next72hMm: 2,
    daysWithoutSignificantRain: 3,
  },
  airQuality: {
    location: { latitude: -33.68, longitude: -59.67, isInPba: true },
    current: {
      time: '2026-12-30T12:00:00-03:00',
      pm25: 7.2,
      pm10: 11.0,
      carbonMonoxide: 120,
      usAqi: 30,
      europeanAqi: 22,
      category: 'low',
      categoryLabelEs: 'Buena',
    },
    hourly: [{ time: '2026-12-30T12:00:00-03:00', pm25: 7.2, usAqi: 30 }],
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

const OFFLINE_FLOOD = {
  location: { latitude: -33.68, longitude: -59.67, isInPba: true },
  level: 'low',
  score: 18,
  pluvialSubIndex: 8,
  fluvialSubIndex: 18,
  gaugeSubIndex: null,
  hydrologySource: 'glofas_fallback',
  fluvialApplicable: true,
  pluvialMetrics: { rain24hMm: 0, rain72hMm: 2, rain7dAntecedentMm: 8 },
  fluvialMetrics: {
    currentDischargeM3s: 14500,
    peakForecast7dM3s: 15200,
    peakForecastDate: '2027-01-01',
    baselineP50M3s: 14000,
    baselineP75M3s: 18600,
    baselineP90M3s: 29300,
    baselineMaxM3s: 42657,
    ratioToMedian: 1.09,
    trend3dPct: 0.4,
  },
  primaryStation: null,
  corridorStations: [],
  sudestadaMetrics: {
    active: false,
    severity: 'none',
    sustainedSeWindKmh: null,
    maxSeGustKmh: null,
    durationHoursNext24h: 0,
    dominantDirectionDeg: null,
    bonusPoints: 0,
  },
  topographicZones: [],
  officialLinks: {
    ina: 'https://alerta.ina.gob.ar/',
    pna: 'https://contenidosweb.prefecturanaval.gob.ar/alturas/',
  },
  dischargeSeries: [
    {
      date: '2026-12-30',
      dischargeM3s: 14500,
      ensembleP75M3s: 15000,
      ensembleMaxM3s: 15800,
      isForecast: true,
    },
  ],
  factors: [],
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

const OFFLINE_WILDFIRE = {
  location: { latitude: -33.68, longitude: -59.67, isInPba: true },
  level: 'low',
  score: 16,
  configStatus: 'OK',
  meteorologicalSubIndex: 16,
  hotspotSubIndex: 0,
  smokeSubIndex: 12,
  rule303030: {
    temperatureC: 27.6,
    humidityPct: 50,
    windSpeedKmh: 16,
    tempOver30: false,
    humidityUnder30: false,
    windOver30: false,
    conditionsMet: 0,
    evaluatedAt: '2026-12-30T12:00:00-03:00',
  },
  dryDaysCount: 3,
  nearbyCounts: {
    within15kmTotal: 0,
    within15kmReliable: 0,
    within50kmTotal: 0,
    within50kmReliable: 0,
    nearestHotspotKm: null,
  },
  hotspots: [],
  smokeMetrics: { pm25: 7.2, pm10: 11.0, carbonMonoxide: 120, usAqi: 30 },
  factors: [],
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
      dataTimestamp: NOW_ISO,
      isFallback: false,
      isStale: false,
    },
  ],
  generatedAt: NOW_ISO,
};

test('PWA real: Service Worker registra precaché, recarga la app 100 % offline y conserva el último snapshot guardado', async ({
  page,
  context,
}) => {
  // Usar context.route para interceptar tanto fetch de la página como peticiones originadas por el Service Worker
  await context.route(/\/api\/weather\?/, async (route) => {
    await route.fulfill({ json: OFFLINE_WEATHER });
  });
  await context.route(/\/api\/flood\?/, async (route) => {
    await route.fulfill({ json: OFFLINE_FLOOD });
  });
  await context.route(/\/api\/wildfire\?/, async (route) => {
    await route.fulfill({ json: OFFLINE_WILDFIRE });
  });

  await page.goto('/');
  await expect(page.getByText('27,6 °C')).toBeVisible();

  // Esperar a que el Service Worker Workbox quede registrado y activo
  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg.active);
  });
  expect(swReady).toBe(true);

  // Recargar online una vez para asegurar que el SW ya controla el cliente antes de cortar la red
  await page.reload();
  await expect(page.getByText('27,6 °C')).toBeVisible();
  const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  expect(hasController).toBe(true);

  // Cortar completamente la red del navegador y recargar la PWA desde cero
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.getByRole('heading', { level: 1 })).toContainText('San Pedro, Buenos Aires');
  await expect(page.getByText(/Sin conexión a internet/)).toBeVisible();
  await expect(page.getByText('27,6 °C')).toBeVisible();

  // Verificar que el manifiesto PWA es accesible con orientation: any cuando vuelve la red
  await context.setOffline(false);
  const manifestRes = await page.request.get('/manifest.webmanifest');
  expect(manifestRes.ok()).toBe(true);
  const manifest = (await manifestRes.json()) as { orientation?: string; name?: string };
  expect(manifest.orientation).toBe('any');
});
