export type WeatherIconKind =
  | 'clear'
  | 'partly_cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'heavy_rain'
  | 'snow'
  | 'thunderstorm'
  | 'unknown';

export interface WmoConditionInfo {
  readonly labelEs: string;
  readonly icon: WeatherIconKind;
}

const WMO_TABLE: Record<number, WmoConditionInfo> = {
  0: { labelEs: 'Despejado', icon: 'clear' },
  1: { labelEs: 'Mayormente despejado', icon: 'partly_cloudy' },
  2: { labelEs: 'Parcialmente nublado', icon: 'partly_cloudy' },
  3: { labelEs: 'Nublado', icon: 'cloudy' },
  45: { labelEs: 'Niebla', icon: 'fog' },
  48: { labelEs: 'Niebla con escarcha', icon: 'fog' },
  51: { labelEs: 'Llovizna débil', icon: 'drizzle' },
  53: { labelEs: 'Llovizna moderada', icon: 'drizzle' },
  55: { labelEs: 'Llovizna intensa', icon: 'drizzle' },
  56: { labelEs: 'Llovizna helada débil', icon: 'drizzle' },
  57: { labelEs: 'Llovizna helada intensa', icon: 'drizzle' },
  61: { labelEs: 'Lluvia débil', icon: 'rain' },
  63: { labelEs: 'Lluvia moderada', icon: 'rain' },
  65: { labelEs: 'Lluvia fuerte', icon: 'heavy_rain' },
  66: { labelEs: 'Lluvia helada débil', icon: 'rain' },
  67: { labelEs: 'Lluvia helada fuerte', icon: 'heavy_rain' },
  71: { labelEs: 'Nieve débil', icon: 'snow' },
  73: { labelEs: 'Nieve moderada', icon: 'snow' },
  75: { labelEs: 'Nieve intensa', icon: 'snow' },
  77: { labelEs: 'Granizo fino / nieve granular', icon: 'snow' },
  80: { labelEs: 'Chaparrones débiles', icon: 'rain' },
  81: { labelEs: 'Chaparrones moderados', icon: 'rain' },
  82: { labelEs: 'Chaparrones intensos', icon: 'heavy_rain' },
  85: { labelEs: 'Chaparrones de nieve débiles', icon: 'snow' },
  86: { labelEs: 'Chaparrones de nieve fuertes', icon: 'snow' },
  95: { labelEs: 'Tormenta eléctrica', icon: 'thunderstorm' },
  96: { labelEs: 'Tormenta eléctrica con granizo débil', icon: 'thunderstorm' },
  97: { labelEs: 'Tormenta eléctrica fuerte', icon: 'thunderstorm' },
  99: { labelEs: 'Tormenta eléctrica con granizo fuerte', icon: 'thunderstorm' },
};

export function describeWmoCode(code: number | null | undefined): WmoConditionInfo {
  if (code === null || code === undefined || !Number.isFinite(code)) {
    return { labelEs: 'Condición sin dato', icon: 'unknown' };
  }
  return WMO_TABLE[code] ?? { labelEs: `Condición meteorológica (${code})`, icon: 'unknown' };
}

/**
 * Mapeo aproximado de `symbol_code` de MET Norway Locationforecast 2.0 a código WMO equivalente.
 */
export function metNorwaySymbolToWmo(symbolCode: string | null | undefined): number | null {
  if (!symbolCode) return null;
  const normalized = symbolCode.toLowerCase();

  if (normalized.includes('thunder')) {
    return normalized.includes('heavy') ? 97 : 95;
  }
  if (normalized.includes('fog')) return 45;
  if (normalized.includes('heavyrain')) return 65;
  if (normalized.includes('rainshowers')) return 80;
  if (normalized.includes('lightrain')) return 61;
  if (normalized.includes('rain')) return 63;
  if (normalized.includes('sleet') || normalized.includes('snow')) return 71;
  if (normalized.startsWith('clearsky')) return 0;
  if (normalized.startsWith('fair')) return 1;
  if (normalized.startsWith('partlycloudy')) return 2;
  if (normalized.startsWith('cloudy')) return 3;

  return null;
}
