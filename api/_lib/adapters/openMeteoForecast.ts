import { DEFAULT_TIMEZONE } from '../../../shared/constants/geography.js';
import { WILDFIRE_RISK_THRESHOLDS } from '../../../shared/constants/risk.js';
import { OFFICIAL_URLS, SOURCE_CATALOG } from '../../../shared/constants/sources.js';
import { describeWmoCode } from '../../../shared/constants/wmo.js';
import { normalizeOpenMeteoLocalTimestamp } from '../../../shared/risk/datetime.js';
import { isInsidePbaBbox, roundCoordinate } from '../../../shared/risk/geo.js';
import {
  WeatherSnapshotSchema,
  type DailyWeatherPoint,
  type HourlyWeatherPoint,
  type PrecipitationSummary,
  type WeatherSnapshot,
} from '../../../shared/schemas/weather.js';
import { z } from 'zod';
import { BffError } from '../errors.js';
import { fetchJsonWithResilience } from '../httpClient.js';

const NullableNumArray = z.array(z.number().nullable()).optional();

const OpenMeteoForecastRawSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  utc_offset_seconds: z.number().default(-10800),
  timezone: z.string().default(DEFAULT_TIMEZONE),
  current: z.object({
    time: z.string(),
    temperature_2m: z.number(),
    relative_humidity_2m: z.number().nullable().optional(),
    apparent_temperature: z.number().nullable().optional(),
    precipitation: z.number().nullable().optional(),
    weather_code: z.number().nullable().optional(),
    wind_speed_10m: z.number().nullable().optional(),
    wind_direction_10m: z.number().nullable().optional(),
    wind_gusts_10m: z.number().nullable().optional(),
    is_day: z.number().optional(),
  }),
  hourly: z
    .object({
      time: z.array(z.string()),
      temperature_2m: NullableNumArray,
      relative_humidity_2m: NullableNumArray,
      precipitation_probability: NullableNumArray,
      precipitation: NullableNumArray,
      weather_code: NullableNumArray,
      wind_speed_10m: NullableNumArray,
      wind_gusts_10m: NullableNumArray,
      wind_direction_10m: NullableNumArray,
    })
    .optional(),
  daily: z
    .object({
      time: z.array(z.string()),
      weather_code: NullableNumArray,
      temperature_2m_max: NullableNumArray,
      temperature_2m_min: NullableNumArray,
      precipitation_sum: NullableNumArray,
      precipitation_probability_max: NullableNumArray,
      wind_speed_10m_max: NullableNumArray,
      wind_gusts_10m_max: NullableNumArray,
    })
    .optional(),
});

function nonNegativeOrNull(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.max(0, value);
}

function clampOrNull(value: number | null | undefined, min: number, max: number): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, value));
}

function normalizeDegreesOrNull(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return roundCoordinate(((value % 360) + 360) % 360, 1);
}

function sumNullableSlice(values: readonly (number | null)[]): number | null {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) return null;
  const total = valid.reduce((acc, v) => acc + Math.max(0, v), 0);
  return roundCoordinate(total, 1);
}

export function normalizeOpenMeteoForecast(
  rawPayload: unknown,
  latitude: number,
  longitude: number,
  fetchedAt: string = new Date().toISOString(),
): WeatherSnapshot {
  const parsed = OpenMeteoForecastRawSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'Open-Meteo Forecast payload failed schema validation',
      userMessage: 'Los datos recibidos de Open-Meteo Forecast tienen un formato inesperado.',
      httpStatus: 502,
      retryable: true,
      source: 'open-meteo-forecast',
    });
  }

  const data = parsed.data;
  const utcOffset = data.utc_offset_seconds;
  const currentIso = normalizeOpenMeteoLocalTimestamp(data.current.time, utcOffset);
  const currentDate = data.current.time.slice(0, 10);
  const currentHourPrefix = data.current.time.slice(0, 13);

  const weatherCode =
    data.current.weather_code !== null && data.current.weather_code !== undefined
      ? Math.round(data.current.weather_code)
      : null;

  // Normalización de serie horaria (buscando el índice de la hora actual)
  const hourlyTimes = data.hourly?.time ?? [];
  const hourlyPrecip = data.hourly?.precipitation ?? [];

  let currentHourIdx = hourlyTimes.findIndex((t) => t.startsWith(currentHourPrefix));
  if (currentHourIdx < 0) {
    currentHourIdx = hourlyTimes.findIndex((t) => t >= data.current.time);
  }
  if (currentHourIdx < 0) {
    currentHourIdx = Math.max(0, hourlyTimes.length - 48);
  }

  const hourly: HourlyWeatherPoint[] = [];
  const hourlyEnd = Math.min(hourlyTimes.length, currentHourIdx + 48);
  for (let i = currentHourIdx; i < hourlyEnd; i += 1) {
    const rawTime = hourlyTimes[i];
    if (!rawTime) continue;
    hourly.push({
      time: normalizeOpenMeteoLocalTimestamp(rawTime, utcOffset),
      temperatureC: data.hourly?.temperature_2m?.[i] ?? null,
      relativeHumidityPct: clampOrNull(data.hourly?.relative_humidity_2m?.[i], 0, 100),
      precipitationProbabilityPct: clampOrNull(data.hourly?.precipitation_probability?.[i], 0, 100),
      precipitationMm: nonNegativeOrNull(data.hourly?.precipitation?.[i]),
      windSpeedKmh: nonNegativeOrNull(data.hourly?.wind_speed_10m?.[i]),
      windGustsKmh: nonNegativeOrNull(data.hourly?.wind_gusts_10m?.[i]),
      windDirectionDeg: normalizeDegreesOrNull(data.hourly?.wind_direction_10m?.[i]),
      weatherCode:
        data.hourly?.weather_code?.[i] !== null && data.hourly?.weather_code?.[i] !== undefined
          ? Math.round(data.hourly.weather_code[i] as number)
          : null,
    });
  }

  // Normalización de serie diaria (past_days=7 + forecast_days=7)
  const dailyTimes = data.daily?.time ?? [];
  const dailyPrecip = data.daily?.precipitation_sum ?? [];
  let todayIdx = dailyTimes.indexOf(currentDate);
  if (todayIdx < 0) {
    todayIdx = dailyTimes.findIndex((d) => d >= currentDate);
  }
  if (todayIdx < 0) {
    todayIdx = 0;
  }

  const daily: DailyWeatherPoint[] = [];
  const dailyEnd = Math.min(dailyTimes.length, todayIdx + 7);
  for (let i = todayIdx; i < dailyEnd; i += 1) {
    const date = dailyTimes[i];
    if (!date) continue;
    daily.push({
      date,
      weatherCode:
        data.daily?.weather_code?.[i] !== null && data.daily?.weather_code?.[i] !== undefined
          ? Math.round(data.daily.weather_code[i] as number)
          : null,
      temperatureMaxC: data.daily?.temperature_2m_max?.[i] ?? null,
      temperatureMinC: data.daily?.temperature_2m_min?.[i] ?? null,
      precipitationSumMm: nonNegativeOrNull(data.daily?.precipitation_sum?.[i]),
      precipitationProbabilityMaxPct: clampOrNull(
        data.daily?.precipitation_probability_max?.[i],
        0,
        100,
      ),
      windSpeedMaxKmh: nonNegativeOrNull(data.daily?.wind_speed_10m_max?.[i]),
      windGustsMaxKmh: nonNegativeOrNull(data.daily?.wind_gusts_10m_max?.[i]),
    });
  }

  // Acumulados de lluvia para inundaciones (pluvial) e incendios (déficit hídrico)
  const last24hFromHourly =
    currentHourIdx > 0
      ? sumNullableSlice(hourlyPrecip.slice(Math.max(0, currentHourIdx - 24), currentHourIdx))
      : null;
  const last72hFromHourly =
    currentHourIdx > 0
      ? sumNullableSlice(hourlyPrecip.slice(Math.max(0, currentHourIdx - 72), currentHourIdx))
      : null;
  const next24hFromHourly = sumNullableSlice(
    hourlyPrecip.slice(currentHourIdx, Math.min(hourlyPrecip.length, currentHourIdx + 24)),
  );
  const next72hFromHourly = sumNullableSlice(
    hourlyPrecip.slice(currentHourIdx, Math.min(hourlyPrecip.length, currentHourIdx + 72)),
  );

  const pastDailyPrecip = dailyPrecip.slice(Math.max(0, todayIdx - 7), todayIdx);
  const last7dMm = sumNullableSlice(pastDailyPrecip);
  const last24hMm =
    last24hFromHourly ??
    (pastDailyPrecip.length > 0
      ? nonNegativeOrNull(pastDailyPrecip[pastDailyPrecip.length - 1])
      : null);
  const last72hMm =
    last72hFromHourly ??
    (pastDailyPrecip.length > 0 ? sumNullableSlice(pastDailyPrecip.slice(-3)) : null);
  const next24hMm = next24hFromHourly ?? (daily[0] ? daily[0].precipitationSumMm : null);
  const next72hMm =
    next72hFromHourly ?? sumNullableSlice(daily.slice(0, 3).map((d) => d.precipitationSumMm));

  // Lluvia ya ocurrida hoy hasta la hora actual (corta la racha seca del día en curso si >= 2 mm)
  let todayObservedRainMm: number | null = null;
  if (hourlyTimes.length > 0 && hourlyPrecip.length > 0) {
    const todayHours: (number | null)[] = [];
    for (let i = 0; i <= Math.min(currentHourIdx, hourlyTimes.length - 1); i += 1) {
      if (hourlyTimes[i]?.startsWith(currentDate)) {
        todayHours.push(hourlyPrecip[i] ?? null);
      }
    }
    todayObservedRainMm = sumNullableSlice(todayHours);
  }
  const currentInstantRainMm = nonNegativeOrNull(data.current.precipitation) ?? 0;

  let daysWithoutSignificantRain: number | null = null;
  if (pastDailyPrecip.length > 0) {
    const threshold = WILDFIRE_RISK_THRESHOLDS.rule303030.significantRainMm;
    if (
      (todayObservedRainMm !== null && todayObservedRainMm >= threshold) ||
      currentInstantRainMm >= threshold
    ) {
      daysWithoutSignificantRain = 0;
    } else {
      let dryStreak = 0;
      for (let i = pastDailyPrecip.length - 1; i >= 0; i -= 1) {
        const mm = pastDailyPrecip[i];
        if (mm === null || mm === undefined) break;
        if (mm < threshold) {
          dryStreak += 1;
        } else {
          break;
        }
      }
      daysWithoutSignificantRain = dryStreak;
    }
  }

  const precipitationSummary: PrecipitationSummary = {
    last24hMm,
    last72hMm,
    last7dMm,
    next24hMm,
    next72hMm,
    daysWithoutSignificantRain,
  };

  const meta = SOURCE_CATALOG['open-meteo-forecast'];
  const validated = WeatherSnapshotSchema.safeParse({
    location: {
      latitude,
      longitude,
      timezone: data.timezone || DEFAULT_TIMEZONE,
      isInPba: isInsidePbaBbox(latitude, longitude),
    },
    current: {
      time: currentIso,
      temperatureC: data.current.temperature_2m,
      apparentTemperatureC: data.current.apparent_temperature ?? null,
      relativeHumidityPct: clampOrNull(data.current.relative_humidity_2m, 0, 100),
      precipitationMm: nonNegativeOrNull(data.current.precipitation),
      windSpeedKmh: nonNegativeOrNull(data.current.wind_speed_10m),
      windDirectionDeg: normalizeDegreesOrNull(data.current.wind_direction_10m),
      windGustsKmh: nonNegativeOrNull(data.current.wind_gusts_10m),
      weatherCode,
      conditionLabelEs: describeWmoCode(weatherCode).labelEs,
      isDay: data.current.is_day !== 0,
    },
    hourly,
    daily,
    precipitationSummary,
    status: 'ok',
    attribution: {
      sourceId: 'open-meteo-forecast',
      sourceName: meta.sourceName,
      license: meta.license,
      licenseUrl: meta.licenseUrl,
      sourceUrl: meta.sourceUrl,
      fetchedAt,
      dataTimestamp: currentIso,
      isFallback: false,
      isStale: false,
    },
    generatedAt: fetchedAt,
  });

  if (!validated.success) {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'Normalized Open-Meteo Forecast snapshot failed schema validation',
      userMessage: 'Los datos de Open-Meteo Forecast contienen valores fuera de rango.',
      httpStatus: 502,
      retryable: true,
      source: 'open-meteo-forecast',
    });
  }

  return validated.data;
}

export async function fetchOpenMeteoForecast(
  latitude: number,
  longitude: number,
  options: { timeoutMs: number; fetchImpl?: typeof fetch },
): Promise<WeatherSnapshot> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current:
      'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day',
    hourly:
      'temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max',
    past_days: '7',
    forecast_days: '7',
    timezone: DEFAULT_TIMEZONE,
  });

  const url = `${OFFICIAL_URLS.openMeteoForecast}?${params.toString()}`;
  const raw = await fetchJsonWithResilience(url, {
    timeoutMs: options.timeoutMs,
    sourceName: 'Open-Meteo Forecast',
    fetchImpl: options.fetchImpl,
  });

  return normalizeOpenMeteoForecast(raw, latitude, longitude);
}
