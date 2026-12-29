import { expect, test, type Page } from '@playwright/test';

// Bloquear SW en E2E determinístico para que page.route intercepte siempre /api/* sin race condition
test.use({ serviceWorkers: 'block' });

const NOW_ISO = '2026-12-29T15:00:00Z';

const MOCK_WEATHER = {
  location: {
    latitude: -33.68,
    longitude: -59.67,
    timezone: 'America/Argentina/Buenos_Aires',
    isInPba: true,
  },
  current: {
    time: '2026-12-29T12:00:00-03:00',
    temperatureC: 28.4,
    apparentTemperatureC: 30.1,
    relativeHumidityPct: 54,
    precipitationMm: 0,
    windSpeedKmh: 22,
    windDirectionDeg: 45,
    windGustsKmh: 66,
    weatherCode: 96,
    conditionLabelEs: 'Tormenta eléctrica con granizo débil',
    isDay: true,
  },
  hourly: Array.from({ length: 30 }, (_, idx) => {
    const dt = new Date(Date.parse('2026-12-29T15:00:00Z') + idx * 3_600_000 - 3 * 3_600_000);
    return {
      time: `${dt.toISOString().slice(0, 19)}-03:00`,
      temperatureC: idx === 0 ? 28.4 : 29.0 - (idx % 4),
      precipitationProbabilityPct: idx === 0 ? 70 : 40,
      precipitationMm: idx === 0 ? 2.5 : 0.4,
      windSpeedKmh: idx === 0 ? 22 : 19,
      weatherCode: idx === 0 ? 96 : 3,
    };
  }),
  daily: [
    {
      date: '2026-12-29',
      weatherCode: 96,
      temperatureMaxC: 31.2,
      temperatureMinC: 19.5,
      precipitationSumMm: 18.4,
      precipitationProbabilityMaxPct: 85,
      windSpeedMaxKmh: 30,
      windGustsMaxKmh: 66,
    },
    {
      date: '2026-12-30',
      weatherCode: 1,
      temperatureMaxC: 26.8,
      temperatureMinC: 15.2,
      precipitationSumMm: 0,
      precipitationProbabilityMaxPct: 5,
      windSpeedMaxKmh: 16,
      windGustsMaxKmh: 25,
    },
  ],
  precipitationSummary: {
    last24hMm: 14.2,
    last72hMm: 22.0,
    last7dMm: 35.0,
    next24hMm: 18.4,
    next72hMm: 20.0,
    daysWithoutSignificantRain: 1,
  },
  airQuality: {
    location: { latitude: -33.68, longitude: -59.67, isInPba: true },
    current: {
      time: '2026-12-29T12:00:00-03:00',
      pm25: 18.4,
      pm10: 26.2,
      carbonMonoxide: 215,
      usAqi: 64,
      europeanAqi: 42,
      category: 'moderate',
      categoryLabelEs: 'Moderada',
    },
    hourly: [
      { time: '2026-12-29T12:00:00-03:00', pm25: 18.4, usAqi: 64 },
      { time: '2026-12-29T13:00:00-03:00', pm25: 16.0, usAqi: 59 },
    ],
    status: 'ok',
    attribution: {
      sourceId: 'open-meteo-air-quality',
      sourceName: 'Open-Meteo Air Quality (Copernicus CAMS)',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      sourceUrl: 'https://open-meteo.com/en/docs/air-quality-api',
      fetchedAt: NOW_ISO,
      dataTimestamp: '2026-12-29T12:00:00-03:00',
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
    dataTimestamp: '2026-12-29T12:00:00-03:00',
    isFallback: false,
    isStale: false,
  },
  generatedAt: NOW_ISO,
};

const MOCK_FLOOD = {
  location: { latitude: -33.68, longitude: -59.67, isInPba: true },
  level: 'moderate',
  score: 46,
  pluvialSubIndex: 22,
  fluvialSubIndex: 46,
  gaugeSubIndex: 46,
  hydrologySource: 'ina_real_gauge',
  fluvialApplicable: true,
  pluvialMetrics: { rain24hMm: 18.4, rain72hMm: 32.6, rain7dAntecedentMm: 35.0 },
  fluvialMetrics: {
    currentDischargeM3s: 19200,
    peakForecast7dM3s: 20500,
    peakForecastDate: '2026-12-31',
    baselineP50M3s: 14000,
    baselineP75M3s: 18600,
    baselineP90M3s: 29300,
    baselineMaxM3s: 42657,
    ratioToMedian: 1.46,
    trend3dPct: 6.2,
  },
  primaryStation: {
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
    heightM: 3.17,
    previousHeightM: 3.12,
    delta24hM: 0.05,
    trend: 'rising',
    officialStatus: 'normal',
    alertLevelM: 3.4,
    evacuationLevelM: 3.6,
    lowWaterLevelM: 0.84,
    zeroIgnM: 0.714,
    marginToAlertM: 0.23,
    marginToEvacuationM: 0.43,
    observedAt: '2026-12-29T03:00:00Z',
    isStale: false,
    telemetryKind: 'pna_scale',
    source: {
      sourceId: 'ina-siyah',
      sourceName: 'INA SIyAH (Red PNA / SAT2)',
      license: 'Datos públicos INA/PNA (sin SLA)',
      licenseUrl: 'https://www.ina.gob.ar/alerta/',
      sourceUrl: 'https://alerta.ina.gob.ar/',
      fetchedAt: NOW_ISO,
      dataTimestamp: '2026-12-29T03:00:00Z',
      isFallback: false,
      isStale: false,
    },
  },
  corridorStations: [
    {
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
      heightM: 3.17,
      previousHeightM: 3.12,
      delta24hM: 0.05,
      trend: 'rising',
      officialStatus: 'normal',
      alertLevelM: 3.4,
      evacuationLevelM: 3.6,
      lowWaterLevelM: 0.84,
      zeroIgnM: 0.714,
      marginToAlertM: 0.23,
      marginToEvacuationM: 0.43,
      observedAt: '2026-12-29T03:00:00Z',
      isStale: false,
      telemetryKind: 'pna_scale',
      source: {
        sourceId: 'ina-siyah',
        sourceName: 'INA SIyAH (Red PNA / SAT2)',
        license: 'Datos públicos INA/PNA (sin SLA)',
        licenseUrl: 'https://www.ina.gob.ar/alerta/',
        sourceUrl: 'https://alerta.ina.gob.ar/',
        fetchedAt: NOW_ISO,
        dataTimestamp: '2026-12-29T03:00:00Z',
        isFallback: false,
        isStale: false,
      },
    },
  ],
  sudestadaMetrics: {
    active: false,
    severity: 'none',
    sustainedSeWindKmh: null,
    maxSeGustKmh: null,
    durationHoursNext24h: 0,
    dominantDirectionDeg: null,
    bonusPoints: 0,
  },
  topographicZones: [
    {
      zone: 'bluff_urban',
      labelEs: 'Casco urbano (barranca)',
      elevationHintEs: '~20–30 m s.n.m.',
      level: 'low',
      score: 22,
      summaryEs: 'Protegido de crecidas fluviales directas.',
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
      summaryEs: 'Máxima sensibilidad ante crecidas del Paraná.',
    },
  ],
  officialLinks: {
    ina: 'https://alerta.ina.gob.ar/',
    pna: 'https://contenidosweb.prefecturanaval.gob.ar/alturas/',
  },
  dischargeSeries: [
    {
      date: '2026-12-28',
      dischargeM3s: 18900,
      ensembleP75M3s: 19000,
      ensembleMaxM3s: 19200,
      isForecast: false,
    },
    {
      date: '2026-12-29',
      dischargeM3s: 19200,
      ensembleP75M3s: 19600,
      ensembleMaxM3s: 20100,
      isForecast: true,
    },
  ],
  factors: [
    {
      id: 'fluvial-peak-7d',
      domain: 'fluvial',
      label: 'Caudal pico previsto 7 días vs. mediana anual (GloFAS)',
      valueFormatted: '20.500 m³/s (1,46× p50)',
      impact: 'moderate',
    },
  ],
  limitations: ['GloFAS v4 (5 km) no modela desagües urbanos.'],
  disclaimer: 'Herramienta informativa personal. No reemplaza al SMN ni Defensa Civil.',
  status: 'ok',
  attributions: [
    {
      sourceId: 'open-meteo-flood',
      sourceName: 'Open-Meteo Flood (Copernicus GloFAS v4)',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      sourceUrl: 'https://open-meteo.com/en/docs/flood-api',
      fetchedAt: NOW_ISO,
      dataTimestamp: '2026-12-29T00:00:00Z',
      isFallback: false,
      isStale: false,
    },
  ],
  generatedAt: NOW_ISO,
};

const MOCK_WILDFIRE = {
  location: { latitude: -33.68, longitude: -59.67, isInPba: true },
  level: 'high',
  score: 64,
  configStatus: 'OK',
  meteorologicalSubIndex: 35,
  hotspotSubIndex: 62,
  smokeSubIndex: 31,
  rule303030: {
    temperatureC: 28.4,
    humidityPct: 54,
    windSpeedKmh: 22,
    tempOver30: false,
    humidityUnder30: false,
    windOver30: false,
    conditionsMet: 0,
  },
  dryDaysCount: 1,
  nearbyCounts: {
    within15kmTotal: 1,
    within15kmReliable: 1,
    within50kmTotal: 2,
    within50kmReliable: 2,
    nearestHotspotKm: 11.4,
  },
  hotspots: [
    {
      id: 'NOAA-20:-33.6000:-59.5800:2026-12-29:1400',
      latitude: -33.6,
      longitude: -59.58,
      acquiredAt: '2026-12-29T14:00:00Z',
      acqDate: '2026-12-29',
      acqTime: '1400',
      satellite: 'NOAA-20',
      instrument: 'VIIRS',
      confidence: 'high',
      frpMw: 28.4,
      brightTi4K: 348.7,
      dayNight: 'D',
      distanceKm: 11.4,
      bearingDeg: 42,
    },
  ],
  geojson: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: 'NOAA-20:-33.6000:-59.5800:2026-12-29:1400',
        geometry: { type: 'Point', coordinates: [-59.58, -33.6] },
        properties: {
          id: 'NOAA-20:-33.6000:-59.5800:2026-12-29:1400',
          acquiredAt: '2026-12-29T14:00:00Z',
          acqDate: '2026-12-29',
          acqTime: '1400',
          satellite: 'NOAA-20',
          instrument: 'VIIRS',
          confidence: 'high',
          frpMw: 28.4,
          brightTi4K: 348.7,
          dayNight: 'D',
          distanceKm: 11.4,
          bearingDeg: 42,
        },
      },
    ],
  },
  smokeMetrics: { pm25: 18.4, pm10: 26.2, carbonMonoxide: 215, usAqi: 64 },
  factors: [
    {
      id: 'hotspots-15km',
      domain: 'hotspots',
      label: 'Focos satelitales VIIRS en radio de 15 km',
      valueFormatted: '1 total (1 alta/nominal) · más cercano 11 km',
      impact: 'high',
    },
  ],
  limitations: ['La nubosidad densa puede ocultar focos activos.'],
  disclaimer: 'Herramienta informativa personal. No reemplaza al SMN ni Bomberos.',
  status: 'ok',
  attributions: [
    {
      sourceId: 'nasa-firms-viirs',
      sourceName: 'NASA FIRMS (VIIRS NRT)',
      license: 'NASA EOSDIS LANCE',
      licenseUrl: 'https://www.earthdata.nasa.gov/data/tools/firms/faq',
      sourceUrl: 'https://firms.modaps.eosdis.nasa.gov/',
      fetchedAt: NOW_ISO,
      dataTimestamp: '2026-12-29T14:00:00Z',
      isFallback: false,
      isStale: false,
    },
  ],
  generatedAt: NOW_ISO,
};

const MOCK_GEOCODE_ZARATE = {
  query: 'Zárate',
  results: [
    {
      id: 'om-3427208',
      name: 'Zárate',
      admin1: 'Buenos Aires',
      admin2: 'Partido de Zárate',
      countryCode: 'AR',
      latitude: -34.0981,
      longitude: -59.0286,
      timezone: 'America/Argentina/Buenos_Aires',
      elevationM: 28,
      population: 98522,
      isInPba: true,
      isDefault: false,
      isFavorite: false,
    },
    {
      id: 'om-3860259',
      name: 'Córdoba',
      admin1: 'Córdoba',
      admin2: 'Capital',
      countryCode: 'AR',
      latitude: -31.4201,
      longitude: -64.1888,
      timezone: 'America/Argentina/Cordoba',
      elevationM: 400,
      population: 1329604,
      isInPba: false,
      isDefault: false,
      isFavorite: false,
    },
  ],
  status: 'ok',
  attribution: {
    sourceId: 'open-meteo-geocoding',
    sourceName: 'Open-Meteo Geocoding',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://open-meteo.com/en/docs/geocoding-api',
    fetchedAt: NOW_ISO,
    dataTimestamp: NOW_ISO,
    isFallback: false,
    isStale: false,
  },
  generatedAt: NOW_ISO,
};

async function setupDeterministicApiMocks(page: Page) {
  await page.route(/\/api\/weather\?/, async (route) => {
    await route.fulfill({ json: MOCK_WEATHER });
  });
  await page.route(/\/api\/weather\/air-quality\?/, async (route) => {
    await route.fulfill({ json: MOCK_WEATHER.airQuality });
  });
  await page.route(/\/api\/flood\?/, async (route) => {
    await route.fulfill({ json: MOCK_FLOOD });
  });
  await page.route(/\/api\/wildfire\?/, async (route) => {
    await route.fulfill({ json: MOCK_WILDFIRE });
  });
  await page.route(/\/api\/geocode\?/, async (route) => {
    await route.fulfill({ json: MOCK_GEOCODE_ZARATE });
  });
  // Simular fallo de teselas OpenFreeMap en entorno aislado para probar vista en tabla determinística
  await page.route(/https:\/\/tiles\.openfreemap\.org\//, async (route) => {
    await route.abort();
  });
}

test('Flujo principal completo: San Pedro, riesgos, mapa, favoritos, tema oscuro, unidades y offline', async ({
  page,
  context,
}) => {
  await setupDeterministicApiMocks(page);

  // 1. Carga inicial por defecto en San Pedro
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('San Pedro, Buenos Aires');
  await expect(page.getByText('28,4 °C')).toBeVisible();
  await expect(page.getByText(/US AQI 64/)).toBeVisible();
  await expect(page.getByText(/PM2\.5 18,4 μg\/m³/)).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Riesgo de Inundación', exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/3,17 m/).first()).toBeVisible();
  // Consistencia Portada/Detalle v0.4.1: 3 zonas en FloodCard + Puntaje y alta/nom. en WildfireCard
  await expect(page.getByText(/Barranca: Bajo · Costanera: Moderado · Islas: Alto/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Incendios y Humo', exact: true })).toBeVisible();
  await expect(page.getByText('1 (1 alta/nom.)')).toBeVisible();
  await expect(page.getByText('Puntaje estimado: 64/100')).toBeVisible();
  // Título horario dinámico 24 h <-> 48 h
  await expect(
    page.getByRole('heading', { name: 'Próximas 24 horas (UTC-3)', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Ver 48 h' }).click();
  await expect(
    page.getByRole('heading', { name: 'Próximas 48 horas (UTC-3)', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Ver 24 h' }).click();
  await expect(page.getByText(/Open-Meteo Forecast/)).toBeVisible();
  await expect(page.getByText(/UTC-3/).first()).toBeVisible();

  // Verificar enlace oficial al SAT del SMN y rótulo de aviso estimado
  const smnLink = page.locator('a[href="https://www.smn.gob.ar/alertas"]').first();
  await expect(smnLink).toBeVisible();
  await expect(page.getByText('Aviso estimado (no oficial)').first()).toBeVisible();

  // 1b. Navegar a Riesgos para verificar barra de cotas anclada, topología, GloFAS y aclaración 30-30-30
  await page.getByRole('button', { name: /Riesgos/ }).click();
  await expect(page.getByText('Alerta 3,40 m')).toBeVisible();
  await expect(page.getByText('Evac. 3,60 m')).toBeVisible();
  await expect(
    page.getByText(/hora pico más desfavorable evaluada en las próximas 24 h/),
  ).toBeVisible();
  const gaugeCheck = await page.evaluate(() => {
    const fill = document.querySelector('.gauge-bar-fill')?.getBoundingClientRect();
    const alertMarker = document.querySelector('.gauge-marker-alert')?.getBoundingClientRect();
    const alertLabel = document.querySelector('.gauge-threshold-alert')?.getBoundingClientRect();
    const evacLabel = document.querySelector('.gauge-threshold-evac')?.getBoundingClientRect();
    return {
      fillRight: fill?.right ?? 0,
      alertMarkerX: alertMarker ? (alertMarker.left + alertMarker.right) / 2 : 0,
      alertLabelCenter: alertLabel ? (alertLabel.left + alertLabel.right) / 2 : 0,
      alertLabelBottom: alertLabel?.bottom ?? 0,
      evacLabelTop: evacLabel?.top ?? 0,
    };
  });
  // En estado Normal (3,17 m < 3,40 m), la marca y etiqueta Alerta quedan alineadas a la derecha del fin de la barra verde y sin solapamiento vertical con Evac.
  expect(gaugeCheck.alertMarkerX).toBeGreaterThan(gaugeCheck.fillRight);
  expect(Math.abs(gaugeCheck.alertLabelCenter - gaugeCheck.alertMarkerX)).toBeLessThan(28);
  expect(gaugeCheck.alertLabelBottom).toBeLessThan(gaugeCheck.evacLabelTop);

  // 2. Navegar a Mapa y probar conmutación de capas + atribución INA + vista accesible en tabla
  await page.getByRole('button', { name: 'Mapa', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Mapa interactivo PBA/ })).toBeVisible();
  await expect(page.getByText(/INA SIyAH \(Red PNA \/ SAT2\)/)).toBeVisible();

  const hotspotsLayerBtn = page.getByRole('button', { name: /Focos FIRMS/ });
  await expect(hotspotsLayerBtn).toHaveAttribute('aria-pressed', 'true');
  await hotspotsLayerBtn.click();
  await expect(hotspotsLayerBtn).toHaveAttribute('aria-pressed', 'false');
  await hotspotsLayerBtn.click();

  const stationsLayerBtn = page.getByRole('button', { name: /Estaciones INA\/PNA/ });
  await expect(stationsLayerBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/Estaciones hidrométricas INA SIyAH/)).toBeVisible();

  // Verificar que la tabla accesible muestra el foco VIIRS NOAA-20 (fallback automático o toggle)
  await expect(page.getByText('NOAA-20')).toBeVisible();

  // 3. Buscar otra localidad de PBA (Zárate), guardarla en favoritos y seleccionar
  await page.getByRole('button', { name: /Cambiar ubicación/ }).click();
  const searchBox = page.getByRole('searchbox');
  await searchBox.fill('Zárate');
  await expect(page.getByRole('button', { name: 'Guardar Zárate en favoritos' })).toBeVisible();
  await page.getByRole('button', { name: 'Guardar Zárate en favoritos' }).click();
  await page.getByRole('button', { name: /Zárate.*Partido de Zárate/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Zárate');

  // 4. Cambiar a tema oscuro y unidades (°F y m/s) en Ajustes
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await page.getByRole('button', { name: 'Oscuro', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: '°F (Fahrenheit)', exact: true }).click();
  await page.getByRole('button', { name: 'm/s', exact: true }).click();

  // Volver a Inicio y confirmar unidades convertidas (28.4 °C = 83,1 °F)
  await page.getByRole('button', { name: 'Inicio', exact: true }).click();
  await expect(page.getByText('83,1 °F')).toBeVisible();

  // 5. Recargar para comprobar persistencia de favoritos, tema y ubicación
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Zárate');

  // 6. Simular modo offline y verificar banner + snapshot en caché local
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByText(/Sin conexión a internet/)).toBeVisible();
  await expect(page.getByText(/Mostrando los últimos datos guardados/)).toBeVisible();
  await expect(page.getByText('83,1 °F')).toBeVisible();
});

test('Casos borde: zona fuera de PBA con retorno a San Pedro y GPS denegado sin bloqueo', async ({
  page,
}) => {
  await setupDeterministicApiMocks(page);

  // Simular GPS denegado (PERMISSION_DENIED)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_ok: PositionCallback, err: PositionErrorCallback) => {
          err({
            code: 1,
            message: 'User denied Geolocation',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          } as GeolocationPositionError);
        },
      },
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('San Pedro');

  // Pulsar GPS opt-in -> aviso amigable sin bloquear San Pedro
  await page.getByRole('button', { name: 'Usar mi ubicación (GPS)' }).click();
  await expect(page.getByText(/No pudimos acceder a tu ubicación GPS/)).toBeVisible();

  // Buscar y elegir Córdoba (fuera de PBA) -> banner fuera de PBA + botón "Volver a San Pedro"
  await page.getByRole('button', { name: /Cambiar ubicación/ }).click();
  await page.getByRole('searchbox').fill('Córdoba');
  await page.getByRole('button', { name: /Córdoba.*Fuera de PBA/ }).click();
  await expect(page.getByText(/Ubicación fuera de la Provincia de Buenos Aires/)).toBeVisible();

  await page.getByRole('button', { name: 'Volver a San Pedro' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('San Pedro, Buenos Aires');
});

test('HTTP 500 sin caché local y navegador online muestra error de servidor y NO banner offline', async ({
  page,
}) => {
  await page.route(/\/api\/(weather|flood|wildfire)/, async (route) => {
    await route.fulfill({
      status: 500,
      contentType: 'text/plain; charset=utf-8',
      body: 'A server error has occurred\nFUNCTION_INVOCATION_FAILED',
    });
  });

  await page.goto('/');
  await expect(page.getByText(/Servicio temporalmente no disponible/)).toBeVisible();
  await expect(page.getByText(/HTTP 500/).first()).toBeVisible();
  await expect(page.getByText(/Sin conexión a internet/)).toHaveCount(0);
  await expect(
    page.getByText(/Sin conexión y sin datos guardados para esta ubicación/),
  ).toHaveCount(0);
});

test('Encabezado sticky y pestañas sin solapamiento al scrollear en Mapa (escritorio 1280×800 y móvil 390×844)', async ({
  page,
}) => {
  await setupDeterministicApiMocks(page);

  // 1. Escritorio 1280×800: <header> y <nav> integrados en una sola barra sticky sin colisión
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Mapa' }).click();
  await expect(page.getByRole('heading', { name: /Mapa interactivo PBA/ })).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, 220));
  const desktopBoxes = await page.evaluate(() => {
    const header = document.querySelector('header.app-header')?.getBoundingClientRect();
    const locBtn = document.querySelector('.location-trigger')?.getBoundingClientRect();
    const nav = document.querySelector('nav.main-nav')?.getBoundingClientRect();
    const actions = document.querySelector('.header-actions')?.getBoundingClientRect();
    return {
      header,
      locBtn,
      nav,
      actions,
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
    };
  });

  expect(desktopBoxes.overflowX).toBe(false);
  expect(desktopBoxes.header).not.toBeNull();
  expect(desktopBoxes.locBtn).not.toBeNull();
  expect(desktopBoxes.nav).not.toBeNull();
  expect(desktopBoxes.actions).not.toBeNull();
  // Barra única compacta pegada arriba (top = 0, altura <= 76 px)
  expect(desktopBoxes.header!.top).toBeGreaterThanOrEqual(0);
  expect(desktopBoxes.header!.height).toBeLessThanOrEqual(76);
  // Sin solapamiento horizontal entre selector de ubicación, pestañas y acciones
  expect(desktopBoxes.locBtn!.right).toBeLessThanOrEqual(desktopBoxes.nav!.left + 1);
  expect(desktopBoxes.nav!.right).toBeLessThanOrEqual(desktopBoxes.actions!.left + 1);

  // 2. Móvil 390×844: header arriba sticky y nav abajo fixed sin solaparse ni desbordar
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 260));
  const mobileBoxes = await page.evaluate(() => {
    const header = document.querySelector('header.app-header')?.getBoundingClientRect();
    const nav = document.querySelector('nav.main-nav')?.getBoundingClientRect();
    return {
      header,
      nav,
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
    };
  });

  expect(mobileBoxes.overflowX).toBe(false);
  expect(mobileBoxes.header!.top).toBeGreaterThanOrEqual(0);
  expect(mobileBoxes.header!.bottom).toBeLessThan(mobileBoxes.nav!.top);
});

test('Parche v0.4.2: enlaces PNA/INA en aviso ribereño, píldora p90 sin solapamiento SVG y leyenda con 4 colores diferenciados', async ({
  page,
}) => {
  const highFlood21d = {
    ...MOCK_FLOOD,
    level: 'high',
    score: 62,
    fluvialSubIndex: 62,
    gaugeSubIndex: 62,
    primaryStation: {
      ...MOCK_FLOOD.primaryStation,
      heightM: 3.45,
      officialStatus: 'alert',
      marginToAlertM: -0.05,
    },
    dischargeSeries: Array.from({ length: 21 }, (_, idx) => {
      const dt = new Date(Date.UTC(2026, 11, 22 + idx));
      const iso = dt.toISOString().slice(0, 10);
      const val = 31000 + (idx % 5) * 2200;
      return {
        date: iso,
        dischargeM3s: val,
        ensembleP75M3s: val + 600,
        ensembleMaxM3s: val + 1200,
        isForecast: idx >= 7,
      };
    }),
  };

  await page.route(/\/api\/weather\?/, async (route) => {
    await route.fulfill({ json: MOCK_WEATHER });
  });
  await page.route(/\/api\/weather\/air-quality\?/, async (route) => {
    await route.fulfill({ json: MOCK_WEATHER.airQuality });
  });
  await page.route(/\/api\/flood\?/, async (route) => {
    await route.fulfill({ json: highFlood21d });
  });
  await page.route(/\/api\/wildfire\?/, async (route) => {
    await route.fulfill({ json: MOCK_WILDFIRE });
  });
  // Servir estilo mínimo válido de MapLibre para evaluar la leyenda del mapa sin depender de internet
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

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  // 1. Verificar en AlertsPanel los enlaces directos a PNA e INA en el aviso ribereño (y SMN en tormenta)
  const floodAlertCard = page
    .locator('article.alert-card')
    .filter({ hasText: /ribereña|inundación/i })
    .first();
  await expect(floodAlertCard).toBeVisible();
  const pnaLink = floodAlertCard.locator(
    'a[href="https://contenidosweb.prefecturanaval.gob.ar/alturas/"]',
  );
  const inaLink = floodAlertCard.locator('a[href="https://alerta.ina.gob.ar/"]');
  await expect(pnaLink).toBeVisible();
  await expect(pnaLink).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(inaLink).toBeVisible();
  await expect(inaLink).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(floodAlertCard.locator('a[href="https://www.smn.gob.ar/alertas"]')).toHaveCount(0);

  const stormAlertCard = page
    .locator('article.alert-card')
    .filter({ hasText: /tormenta eléctrica/i })
    .first();
  await expect(stormAlertCard.locator('a[href="https://www.smn.gob.ar/alertas"]')).toBeVisible();

  // 2. Verificar geometría real de píldora p90 vs las 21 barras del gráfico SVG GloFAS en Riesgos
  await page.getByRole('button', { name: /Riesgos/ }).click();
  await expect(page.getByTestId('glofas-p90-pill')).toBeVisible();
  const svgOverlap = await page.evaluate(() => {
    const pillRect = document
      .querySelector('[data-testid="glofas-p90-pill"] rect')
      ?.getBoundingClientRect();
    const bars = Array.from(document.querySelectorAll('[data-testid="glofas-bar"]')).map((el) =>
      el.getBoundingClientRect(),
    );
    const maxBarRight = Math.max(...bars.map((r) => r.right));
    return {
      barCount: bars.length,
      pillLeft: pillRect?.left ?? 0,
      pillWidth: pillRect?.width ?? 0,
      maxBarRight,
    };
  });
  expect(svgOverlap.barCount).toBe(21);
  expect(svgOverlap.pillWidth).toBeGreaterThan(0);
  expect(svgOverlap.pillLeft).toBeGreaterThanOrEqual(svgOverlap.maxBarRight);

  // Verificar que la tabla de estaciones en móvil (390×844) use etiquetas hidrológicas y no las de focos FIRMS
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileStationLabels = await page.evaluate(() => {
    const row = document.querySelector('.stations-table tbody tr');
    if (!row) return [];
    return Array.from(row.querySelectorAll('td')).map((td) =>
      window.getComputedStyle(td, '::before').content.replace(/^"|"$/g, ''),
    );
  });
  expect(mobileStationLabels).toEqual([
    'Altura: ',
    'Var. 24 h: ',
    'Alerta / Evac.: ',
    'Estado: ',
    'Lectura (UTC-3): ',
  ]);
  await page.setViewportSize({ width: 1280, height: 800 });

  // 3. Verificar los 4 colores diferenciados de estación en la leyenda de MapView (modo claro y oscuro)
  await page.getByRole('button', { name: 'Mapa', exact: true }).click();
  const legend = page.getByLabel('Leyenda del mapa');
  await expect(legend).toBeVisible();

  const readLegendColors = async () =>
    page.evaluate(() => {
      const statuses = ['normal', 'low_water', 'alert', 'evacuation'];
      return Object.fromEntries(
        statuses.map((st) => {
          const fill = document
            .querySelector(`.map-legend svg[data-station-status="${st}"] rect`)
            ?.getAttribute('fill');
          return [st, fill];
        }),
      );
    });

  const lightColors = await readLegendColors();
  expect(lightColors).toEqual({
    normal: '#0284C7',
    low_water: '#6D28D9',
    alert: '#EA580C',
    evacuation: '#DC2626',
  });
  expect(new Set(Object.values(lightColors)).size).toBe(4);

  // Cambiar a tema oscuro y verificar color accesible de Aguas bajas (#8B5CF6)
  await page.getByRole('button', { name: /Cambiar tema claro\/oscuro/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const darkColors = await readLegendColors();
  expect(darkColors).toEqual({
    normal: '#0284C7',
    low_water: '#8B5CF6',
    alert: '#EA580C',
    evacuation: '#DC2626',
  });
  expect(new Set(Object.values(darkColors)).size).toBe(4);
});
