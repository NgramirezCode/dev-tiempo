import {
  DEFAULT_LOCALE,
  DEFAULT_TIMEZONE,
  DEFAULT_TIMEZONE_LABEL,
} from '../constants/geography.js';

const DATE_PARTS_FORMATTER_CACHE = new Map<string, Intl.DateTimeFormat>();
const WEEKDAY_UTC_FORMATTER = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  weekday: 'short',
  timeZone: 'UTC',
});

function getDatePartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = DATE_PARTS_FORMATTER_CACHE.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    DATE_PARTS_FORMATTER_CACHE.set(timeZone, formatter);
  }
  return formatter;
}

function getDatePartsInZone(
  date: Date,
  timeZone: string,
): Record<Intl.DateTimeFormatPartTypes, string> {
  const parts = getDatePartsFormatter(timeZone).formatToParts(date);
  const result = {} as Record<Intl.DateTimeFormatPartTypes, string>;
  for (const part of parts) {
    result[part.type] = part.value;
  }
  return result;
}

/**
 * Formatea un timestamp ISO-8601 a "DD/MM HH:mm (UTC-3)" en huso horario explícito,
 * independiente del TZ del dispositivo.
 */
export function formatDateTimeAr(
  isoTimestamp: string | null | undefined,
  timeZone: string = DEFAULT_TIMEZONE,
  tzLabel: string = DEFAULT_TIMEZONE_LABEL,
  includeTzLabel = true,
): string {
  if (!isoTimestamp) return '—';
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '—';

  const parts = getDatePartsInZone(date, timeZone);
  const base = `${parts.day}/${parts.month} ${parts.hour}:${parts.minute}`;
  return includeTzLabel ? `${base} (${tzLabel})` : base;
}

/**
 * Formatea solo la hora "HH:mm" en horario argentino (UTC-3 por defecto).
 */
export function formatTimeAr(
  isoTimestamp: string | null | undefined,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  if (!isoTimestamp) return '—';
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '—';

  const parts = getDatePartsInZone(date, timeZone);
  return `${parts.hour}:${parts.minute}`;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return (
    !Number.isNaN(probe.getTime()) &&
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Formatea una fecha calendario "YYYY-MM-DD" sin corrimientos de huso horario
 * (evita el bug de `new Date("2026-12-29")` en UTC-3 y rechaza fechas inexistentes como 2026-02-30).
 */
export function formatCalendarDateAr(
  isoDate: string | null | undefined,
  includeWeekday = true,
): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '—';
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (!isValidCalendarDate(year, month, day)) return '—';

  const safeUtcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  const dayMonth = `${dayStr}/${monthStr}`;
  if (!includeWeekday) return dayMonth;

  const weekday = WEEKDAY_UTC_FORMATTER.format(safeUtcNoon).replace(/\.$/, '');

  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capitalized} ${dayMonth}`;
}

/**
 * Devuelve la fecha calendario actual "YYYY-MM-DD" en America/Argentina/Buenos_Aires.
 */
export function getTodayIsoDateAr(now: Date = new Date()): string {
  const parts = getDatePartsInZone(now, DEFAULT_TIMEZONE);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Suma o resta días calendario puros sobre una fecha "YYYY-MM-DD".
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const d = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr) + deltaDays));
  const y = String(d.getUTCFullYear()).padStart(4, '0');
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Convierte `acq_date` (YYYY-MM-DD) y `acq_time` (hhmm UTC, p. ej. "45" o "1742")
 * de NASA FIRMS a timestamp ISO-8601 UTC (`YYYY-MM-DDTHH:mm:00Z`).
 */
export function parseFirmsUtcTimestamp(acqDate: string, acqTime: string): string | null {
  const cleanDate = acqDate.trim();
  const cleanTime = acqTime.trim().replace(/\D/g, '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || cleanTime.length === 0 || cleanTime.length > 4) {
    return null;
  }

  const [yearStr, monthStr, dayStr] = cleanDate.split('-');
  if (!isValidCalendarDate(Number(yearStr), Number(monthStr), Number(dayStr))) {
    return null;
  }

  const paddedTime = cleanTime.padStart(4, '0');
  const hours = Number(paddedTime.slice(0, 2));
  const minutes = Number(paddedTime.slice(2, 4));
  if (hours > 23 || minutes > 59) return null;

  const iso = `${cleanDate}T${paddedTime.slice(0, 2)}:${paddedTime.slice(2, 4)}:00Z`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return iso;
}

/**
 * Formatea un offset en segundos (ej. -10800) a cadena ISO ("-03:00").
 */
export function formatUtcOffset(utcOffsetSeconds: number): string {
  const sign = utcOffsetSeconds < 0 ? '-' : '+';
  const absSeconds = Math.abs(utcOffsetSeconds);
  const hours = Math.floor(absSeconds / 3600);
  const minutes = Math.floor((absSeconds % 3600) / 60);
  return `${sign}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Normaliza un timestamp local de Open-Meteo ("2026-12-29T00:00") agregando segundos y offset ISO.
 */
export function normalizeOpenMeteoLocalTimestamp(
  localTime: string,
  utcOffsetSeconds = -10800,
): string {
  const trimmed = localTime.trim();
  if (/(Z|[+-]\d{2}:\d{2})$/.test(trimmed)) {
    return trimmed;
  }
  const withSeconds = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed) ? `${trimmed}:00` : trimmed;
  return `${withSeconds}${formatUtcOffset(utcOffsetSeconds)}`;
}
