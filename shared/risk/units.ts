import { DEFAULT_LOCALE } from '../constants/geography.js';
import type { TempUnit, WindUnit } from '../schemas/preferences.js';

export function celsiusToFahrenheit(celsius: number): number {
  return (celsius * 9) / 5 + 32;
}

export function fahrenheitToCelsius(fahrenheit: number): number {
  return ((fahrenheit - 32) * 5) / 9;
}

export function kmhToMs(kmh: number): number {
  return kmh / 3.6;
}

export function msToKmh(ms: number): number {
  return ms * 3.6;
}

const NUMBER_FORMATTER_CACHE = new Map<string, Intl.NumberFormat>();

function getNumberFormatterEsAr(decimals: number, minDecimals: number): Intl.NumberFormat {
  const key = `${minDecimals}:${decimals}`;
  let formatter = NUMBER_FORMATTER_CACHE.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(DEFAULT_LOCALE, {
      minimumFractionDigits: minDecimals,
      maximumFractionDigits: decimals,
    });
    NUMBER_FORMATTER_CACHE.set(key, formatter);
  }
  return formatter;
}

function normalizeNegativeZero(value: number, decimals: number): number {
  const factor = 10 ** Math.max(0, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) || Math.abs(rounded) < 1e-9 ? 0 : rounded;
}

export function formatNumberEsAr(
  value: number | null | undefined,
  decimals = 1,
  minDecimals = decimals,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const safe = normalizeNegativeZero(value, decimals);
  return getNumberFormatterEsAr(decimals, minDecimals).format(safe);
}

export function formatTemperature(
  tempC: number | null | undefined,
  unit: TempUnit = 'C',
  decimals = 1,
): string {
  if (tempC === null || tempC === undefined || !Number.isFinite(tempC)) {
    return '—';
  }
  const converted = unit === 'F' ? celsiusToFahrenheit(tempC) : tempC;
  const suffix = unit === 'F' ? '°F' : '°C';
  return `${formatNumberEsAr(converted, decimals)} ${suffix}`;
}

export function formatWindSpeed(
  windKmh: number | null | undefined,
  unit: WindUnit = 'kmh',
): string {
  if (windKmh === null || windKmh === undefined || !Number.isFinite(windKmh)) {
    return '—';
  }
  if (unit === 'ms') {
    return `${formatNumberEsAr(kmhToMs(windKmh), 1)} m/s`;
  }
  return `${formatNumberEsAr(Math.round(windKmh), 0)} km/h`;
}

export function formatPrecipitationMm(mm: number | null | undefined): string {
  if (mm === null || mm === undefined || !Number.isFinite(mm)) {
    return '—';
  }
  return `${formatNumberEsAr(mm, 1)} mm`;
}

export function formatDischargeM3s(m3s: number | null | undefined): string {
  if (m3s === null || m3s === undefined || !Number.isFinite(m3s)) {
    return '—';
  }
  return `${formatNumberEsAr(Math.round(m3s), 0)} m³/s`;
}

export function formatHeightM(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) {
    return '—';
  }
  return `${formatNumberEsAr(meters, 2)} m`;
}

export function formatSignedDeltaM(deltaM: number | null | undefined): string {
  if (deltaM === null || deltaM === undefined || !Number.isFinite(deltaM)) {
    return '—';
  }
  const normalized = normalizeNegativeZero(deltaM, 2);
  const sign = normalized > 0 ? '+' : '';
  return `${sign}${formatNumberEsAr(normalized, 2)} m`;
}

export function formatPm25(pm25: number | null | undefined): string {
  if (pm25 === null || pm25 === undefined || !Number.isFinite(pm25)) {
    return '—';
  }
  return `${formatNumberEsAr(pm25, 1)} μg/m³`;
}

export function formatDistanceKm(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km)) {
    return '—';
  }
  if (km < 10) {
    return `${formatNumberEsAr(km, 1)} km`;
  }
  return `${formatNumberEsAr(Math.round(km), 0)} km`;
}

const COMPASS_16_ES = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSO',
  'SO',
  'OSO',
  'O',
  'ONO',
  'NO',
  'NNO',
] as const;

export function formatWindDirectionCardinal(degrees: number | null | undefined): string {
  if (degrees === null || degrees === undefined || !Number.isFinite(degrees)) {
    return '—';
  }
  const normalized = ((degrees % 360) + 360) % 360;
  const idx = Math.round(normalized / 22.5) % 16;
  return COMPASS_16_ES[idx] ?? 'N';
}
