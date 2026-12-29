export interface BboxBounds {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}

export const DEFAULT_TIMEZONE = 'America/Argentina/Buenos_Aires';
export const DEFAULT_TIMEZONE_LABEL = 'UTC-3';
export const DEFAULT_LOCALE = 'es-AR';
export const DEFAULT_COUNTRY_CODE = 'AR';

/**
 * Bounding box vinculante de la Provincia de Buenos Aires + margen del Delta del Paraná
 * (Oeste, Sur, Este, Norte) — ADR-002 y ADR-004.
 */
export const PBA_BBOX: BboxBounds = {
  west: -63.5,
  south: -41.1,
  east: -56.6,
  north: -33.1,
} as const;

export const PBA_BBOX_CSV = `${PBA_BBOX.west},${PBA_BBOX.south},${PBA_BBOX.east},${PBA_BBOX.north}`;

/** Coordenadas por defecto de San Pedro, Provincia de Buenos Aires. */
export const SAN_PEDRO_COORDS = {
  latitude: -33.6795,
  longitude: -59.6669,
} as const;

export const DEFAULT_LOCATION_DATA = {
  id: 'ar-san-pedro-pba',
  name: 'San Pedro',
  admin1: 'Buenos Aires',
  admin2: 'Partido de San Pedro',
  countryCode: 'AR',
  latitude: SAN_PEDRO_COORDS.latitude,
  longitude: SAN_PEDRO_COORDS.longitude,
  timezone: DEFAULT_TIMEZONE,
  elevationM: 29,
  population: 47452,
  isInPba: true,
  isDefault: true,
  isFavorite: true,
} as const;

export const PBA_ADMIN1_PRIORITY_NAMES: readonly string[] = [
  'buenos aires',
  'provincia de buenos aires',
  'ciudad autónoma de buenos aires',
  'ciudad autonoma de buenos aires',
  'autonomous city of buenos aires',
];

/**
 * Localidades clave de PBA disponibles sin conexión o cuando falla el servicio de geocoding.
 */
export const PBA_QUICK_LOCATIONS = [
  DEFAULT_LOCATION_DATA,
  {
    id: 'ar-san-nicolas-pba',
    name: 'San Nicolás de los Arroyos',
    admin1: 'Buenos Aires',
    admin2: 'Partido de San Nicolás',
    countryCode: 'AR',
    latitude: -33.3358,
    longitude: -60.2252,
    timezone: DEFAULT_TIMEZONE,
    elevationM: 25,
    population: 133602,
    isInPba: true,
    isDefault: false,
    isFavorite: false,
  },
  {
    id: 'ar-zarate-pba',
    name: 'Zárate',
    admin1: 'Buenos Aires',
    admin2: 'Partido de Zárate',
    countryCode: 'AR',
    latitude: -34.0981,
    longitude: -59.0286,
    timezone: DEFAULT_TIMEZONE,
    elevationM: 28,
    population: 98522,
    isInPba: true,
    isDefault: false,
    isFavorite: false,
  },
  {
    id: 'ar-pergamino-pba',
    name: 'Pergamino',
    admin1: 'Buenos Aires',
    admin2: 'Partido de Pergamino',
    countryCode: 'AR',
    latitude: -33.89,
    longitude: -60.5736,
    timezone: DEFAULT_TIMEZONE,
    elevationM: 66,
    population: 91399,
    isInPba: true,
    isDefault: false,
    isFavorite: false,
  },
  {
    id: 'ar-tigre-pba',
    name: 'Tigre',
    admin1: 'Buenos Aires',
    admin2: 'Partido de Tigre',
    countryCode: 'AR',
    latitude: -34.426,
    longitude: -58.5796,
    timezone: DEFAULT_TIMEZONE,
    elevationM: 5,
    population: 380709,
    isInPba: true,
    isDefault: false,
    isFavorite: false,
  },
  {
    id: 'ar-la-plata-pba',
    name: 'La Plata',
    admin1: 'Buenos Aires',
    admin2: 'Partido de La Plata',
    countryCode: 'AR',
    latitude: -34.9205,
    longitude: -57.9536,
    timezone: DEFAULT_TIMEZONE,
    elevationM: 19,
    population: 694253,
    isInPba: true,
    isDefault: false,
    isFavorite: false,
  },
  {
    id: 'ar-mar-del-plata-pba',
    name: 'Mar del Plata',
    admin1: 'Buenos Aires',
    admin2: 'Partido de General Pueyrredón',
    countryCode: 'AR',
    latitude: -38.0055,
    longitude: -57.5426,
    timezone: DEFAULT_TIMEZONE,
    elevationM: 15,
    population: 618989,
    isInPba: true,
    isDefault: false,
    isFavorite: false,
  },
  {
    id: 'ar-bahia-blanca-pba',
    name: 'Bahía Blanca',
    admin1: 'Buenos Aires',
    admin2: 'Partido de Bahía Blanca',
    countryCode: 'AR',
    latitude: -38.7183,
    longitude: -62.2663,
    timezone: DEFAULT_TIMEZONE,
    elevationM: 20,
    population: 301572,
    isInPba: true,
    isDefault: false,
    isFavorite: false,
  },
  {
    id: 'ar-junin-pba',
    name: 'Junín',
    admin1: 'Buenos Aires',
    admin2: 'Partido de Junín',
    countryCode: 'AR',
    latitude: -34.5838,
    longitude: -60.9433,
    timezone: DEFAULT_TIMEZONE,
    elevationM: 81,
    population: 90305,
    isInPba: true,
    isDefault: false,
    isFavorite: false,
  },
] as const;

export const MAX_FAVORITE_LOCATIONS = 10;
export const MAX_CACHED_LOCATIONS = 10;
export const EARTH_RADIUS_KM = 6371.0088;
