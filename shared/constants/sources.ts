/**
 * URLs oficiales verificadas (docs/fuentes.md), atribuciones legales y descargos.
 */

export const OFFICIAL_URLS = {
  smnAlerts: 'https://www.smn.gob.ar/alertas' as const,
  openMeteoForecast: 'https://api.open-meteo.com/v1/forecast',
  openMeteoAirQuality: 'https://air-quality-api.open-meteo.com/v1/air-quality',
  openMeteoFlood: 'https://flood-api.open-meteo.com/v1/flood',
  openMeteoGeocoding: 'https://geocoding-api.open-meteo.com/v1/search',
  metNorwayCompact: 'https://api.met.no/weatherapi/locationforecast/2.0/compact',
  nasaFirmsAreaCsvBase: 'https://firms.modaps.eosdis.nasa.gov/api/area/csv',
  nasaFirmsMapKeyDocs: 'https://firms.modaps.eosdis.nasa.gov/api/map_key/',
  openFreeMapStyleLight: 'https://tiles.openfreemap.org/styles/liberty',
  openFreeMapStyleDark: 'https://tiles.openfreemap.org/styles/dark',
  inaPortal: 'https://alerta.ina.gob.ar/' as const,
  inaWfsOws: 'https://alerta.ina.gob.ar/geoserver/ows',
  inaA5SeriesBase: 'https://alerta.ina.gob.ar/a5/obs/puntual/series',
  pnaAlturas: 'https://contenidosweb.prefecturanaval.gob.ar/alturas/' as const,
} as const;

export const DEFAULT_FIRMS_SOURCES = ['VIIRS_SNPP_NRT', 'VIIRS_NOAA20_NRT'] as const;

export const ALLOWED_FIRMS_SOURCES = [
  'VIIRS_SNPP_NRT',
  'VIIRS_NOAA20_NRT',
  'VIIRS_NOAA21_NRT',
  'MODIS_NRT',
] as const;

export const LEGAL_DISCLAIMER_ES =
  'AlertaClima es una herramienta informativa de uso personal basada en modelos meteorológicos, hidrológicos y detecciones satelitales abiertas. NO reemplaza al Servicio Meteorológico Nacional (SMN), Defensa Civil PBA, Bomberos Voluntarios ni Prefectura Naval Argentina.';

export const EMERGENCY_NUMBERS_ES =
  'Emergencias: 100 Bomberos · 103 Defensa Civil · 106 Prefectura Naval';

export function buildFloodLimitationsEs(
  inParanaCorridor: boolean,
  stationName?: string | null,
): string[] {
  if (!inParanaCorridor) {
    return [
      'GloFAS v4 (resolución 5 km) modela caudales diarios de grandes cuencas, pero no modela desagües pluviales urbanos, arroyos menores ni zanjas locales.',
      'Las tormentas convectivas en la Provincia de Buenos Aires pueden concentrar lluvias locales superiores al promedio de la grilla global (~9–11 km) de Open-Meteo.',
    ];
  }

  const localityRef = stationName
    ? `el casco urbano en zona alta/barranca de ${stationName}`
    : 'el casco urbano en zona alta o sobre barranca (~20–30 m)';

  return [
    'Las alturas en metros provienen de INA SIyAH (red Prefectura Naval Argentina cada 3–12 h y estaciones telemétricas horarias SAT2); verificá siempre el último parte oficial en PNA e INA.',
    'GloFAS v4 (resolución 5 km) modela caudales diarios de cuenca y actúa como tendencia/respaldo, pero no modela desagües pluviales urbanos, zanjas ni microtopografía de barranca.',
    `El impacto fluvial varía según la cota local: ${localityRef} responde a lluvia local, mientras que costanera, puerto e islas del Delta (0–3 m) dependen de la altura del río y la sudestada.`,
    'Las tormentas convectivas de verano en PBA pueden concentrar lluvias locales superiores al promedio de la grilla global (~9–11 km) de Open-Meteo.',
  ];
}

export function buildWildfireLimitationsEs(inParanaCorridor: boolean): string[] {
  return [
    'La nubosidad densa o el humo espeso pueden ocultar focos activos durante la pasada satelital VIIRS (posibles falsos negativos).',
    inParanaCorridor
      ? 'Fuentes térmicas no incendiarias (industrias ribereñas, acerías en el corredor San Nicolás–Campana o reflejos solares) pueden generar falsos positivos, sobre todo en confianza baja.'
      : 'Fuentes térmicas no incendiarias (industrias, quemas controladas pequeñas o reflejos solares) pueden generar falsos positivos, sobre todo en confianza baja.',
    inParanaCorridor
      ? 'La calidad del aire CAMS Global tiene una resolución aproximada de 45 km: una pluma angosta de humo desde las islas del Delta puede percibirse localmente antes de reflejarse completamente en el promedio de celda.'
      : 'La calidad del aire CAMS Global tiene una resolución aproximada de 45 km: una pluma angosta de humo rural o urbano puede percibirse localmente antes de reflejarse completamente en el promedio de celda.',
  ];
}

export const FLOOD_LIMITATIONS_ES: readonly string[] = buildFloodLimitationsEs(true);

export const WILDFIRE_LIMITATIONS_ES: readonly string[] = buildWildfireLimitationsEs(true);

export const SOURCE_CATALOG = {
  'open-meteo-forecast': {
    sourceName: 'Open-Meteo Forecast',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://open-meteo.com/',
    attributionTextEs: 'Datos meteorológicos por Open-Meteo.com (CC BY 4.0)',
  },
  'met-norway-compact': {
    sourceName: 'MET Norway Locationforecast 2.0',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://api.met.no/weatherapi/locationforecast/2.0/documentation',
    attributionTextEs: 'Datos meteorológicos de respaldo por MET Norway (CC BY 4.0)',
  },
  'open-meteo-air-quality': {
    sourceName: 'Open-Meteo Air Quality (Copernicus CAMS)',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://open-meteo.com/en/docs/air-quality-api',
    attributionTextEs:
      'Calidad del aire y humo por Open-Meteo / Copernicus Atmosphere Monitoring Service (CAMS, CC BY 4.0)',
  },
  'open-meteo-geocoding': {
    sourceName: 'Open-Meteo Geocoding',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://open-meteo.com/en/docs/geocoding-api',
    attributionTextEs: 'Geocodificación de localidades por Open-Meteo.com (CC BY 4.0)',
  },
  'open-meteo-flood': {
    sourceName: 'Open-Meteo Flood (Copernicus GloFAS v4)',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    sourceUrl: 'https://open-meteo.com/en/docs/flood-api',
    attributionTextEs:
      'Caudales fluviales por Open-Meteo / Copernicus Emergency Management Service (GloFAS v4, CC BY 4.0)',
  },
  'ina-siyah': {
    sourceName: 'INA SIyAH (Red PNA / SAT2)',
    license: 'Datos públicos INA/PNA (sin SLA)',
    licenseUrl: 'https://www.ina.gob.ar/alerta/',
    sourceUrl: 'https://alerta.ina.gob.ar/',
    attributionTextEs:
      'Alturas hidrométricas provistas por el Instituto Nacional del Agua (INA SIyAH) sobre escalas de Prefectura Naval Argentina y estaciones telemétricas SAT2.',
  },
  'nasa-firms-viirs': {
    sourceName: 'NASA FIRMS (VIIRS NRT)',
    license: 'NASA EOSDIS LANCE (Uso abierto con atribución)',
    licenseUrl: 'https://www.earthdata.nasa.gov/data/tools/firms/faq',
    sourceUrl: 'https://firms.modaps.eosdis.nasa.gov/',
    attributionTextEs:
      'Focos activos provistos por NASA FIRMS (LANCE/ESDIS). Agradecemos el uso de datos de NASA Fire Information for Resource Management System.',
  },
  'estimated-rules': {
    sourceName: 'Motor determinístico AlertaClima (estimación informativa)',
    license: 'MIT',
    licenseUrl: 'https://opensource.org/licenses/MIT',
    sourceUrl: 'https://www.smn.gob.ar/alertas',
    attributionTextEs:
      'Avisos estimados calculados localmente sobre datos abiertos; verificar siempre en el SAT oficial del SMN.',
  },
} as const;
