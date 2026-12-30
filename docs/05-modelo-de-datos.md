# 05 · Modelo de Datos y Contratos TypeScript + Zod

> **Estado del documento:** Sincronizado con Iteración 2 (v0.4.0 — Zod v4.6.7 `jitless: true` en BFF + validadores livianos en cliente)  
> **Fecha:** 2026-12-29  
> **Ubicación del código:** `shared/schemas/`  
> **Principio rector:** Ninguna respuesta de API externa llega sin validar ni sin normalizar al frontend. Todos los contratos se definen con **Zod v4** (`z.config({ jitless: true })` para cumplir CSP `script-src 'self'` sin sondeos `eval`) en `shared/schemas/` y generan los tipos TypeScript mediante `z.infer<typeof ...>`.

---

## 1. Tipos base y enumeraciones compartidas

```ts
import { z } from 'zod';

export const RiskLevelSchema = z.enum(['low', 'moderate', 'high', 'very_high']);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const SnapshotStatusSchema = z.enum(['ok', 'degraded', 'offline_cache']);
export type SnapshotStatus = z.infer<typeof SnapshotStatusSchema>;

export const IsoTimestampSchema = z.string().datetime({ offset: true });
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
```

---

## 2. Contratos del modelo interno unificado

### 2.1 `DataAttribution`
Obligatorio en toda respuesta para garantizar veracidad, atribución legal y transparencia temporal (`RNF-09`).

```ts
export const DataAttributionSchema = z.object({
  sourceId: z.enum([
    'open-meteo-forecast',
    'met-norway-compact',
    'open-meteo-air-quality',
    'open-meteo-geocoding',
    'open-meteo-flood',
    'ina-siyah',
    'nasa-firms-viirs',
    'estimated-rules',
  ]),
  sourceName: z.string().min(1),
  license: z.string().min(1),
  licenseUrl: z.string().url(),
  sourceUrl: z.string().url(),
  fetchedAt: IsoTimestampSchema,        // Momento en que el BFF obtuvo el dato (UTC ISO)
  dataTimestamp: IsoTimestampSchema,    // Hora de referencia/emisión del dato de la fuente
  isFallback: z.boolean().default(false),
  isStale: z.boolean().default(false),
  notes: z.string().optional(),
});

export type DataAttribution = z.infer<typeof DataAttributionSchema>;
```

---

### 2.2 `TypedApiError`
Formato único de error emitido por todos los endpoints `/api/*` con `Cache-Control: no-store`.

```ts
export const ApiErrorCodeSchema = z.enum([
  'INVALID_PARAMS',
  'OUT_OF_RANGE_COORDS',
  'RATE_LIMITED',
  'UPSTREAM_TIMEOUT',
  'UPSTREAM_UNAVAILABLE',
  'UPSTREAM_INVALID_PAYLOAD',
  'MISSING_CONFIG',
  'FIRMS_KEY_MISSING',
  'INTERNAL_ERROR',
]);

export const TypedApiErrorSchema = z.object({
  error: z.object({
    code: ApiErrorCodeSchema,
    message: z.string(),               // Mensaje técnico breve en inglés para logs
    userMessage: z.string(),           // Mensaje claro en es-AR apto para mostrar al usuario
    retryable: z.boolean(),
    retryAfterSeconds: z.number().int().positive().nullable().optional(),
    httpStatus: z.number().int().min(400).max(599),
    source: z.string().optional(),
    requestId: z.string().optional(),
    timestamp: IsoTimestampSchema,
  }),
});

export type TypedApiError = z.infer<typeof TypedApiErrorSchema>;
```

---

### 2.3 `LocationItem`
Representa San Pedro (ubicación por defecto), resultados de `/api/geocode`, coordenadas GPS aprobadas y localidades favoritas en `localStorage`.

```ts
export const LocationItemSchema = z.object({
  id: z.string().min(1),               // Ej. "ar-san-pedro-pba" o "om-3428576" o "gps:-33.68,-59.67"
  name: z.string().min(1),             // Ej. "San Pedro"
  admin1: z.string().min(1),           // Ej. "Buenos Aires"
  admin2: z.string().nullable().optional(), // Ej. "Partido de San Pedro"
  countryCode: z.string().length(2).default('AR'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone: z.string().default('America/Argentina/Buenos_Aires'),
  elevationM: z.number().nullable().optional(),
  population: z.number().int().nonnegative().nullable().optional(),
  isInPba: z.boolean(),                // True si está dentro del bbox PBA + Delta (-63.5,-41.1,-56.6,-33.1)
  isDefault: z.boolean().default(false),
  isFavorite: z.boolean().default(false),
});

export type LocationItem = z.infer<typeof LocationItemSchema>;
```

---

### 2.4 `AirQualitySnapshot` y `WeatherSnapshot`
`AirQualitySnapshot` se consume desde `GET /api/weather/air-quality` (TTL 30 min) y puede embeberse como propiedad opcional en la vista agregada de cliente; `WeatherSnapshot` proviene de `GET /api/weather` (TTL 15 min).

```ts
export const AirQualityHourlyPointSchema = z.object({
  time: IsoTimestampSchema,
  pm25: z.number().nonnegative().nullable(),
  usAqi: z.number().nonnegative().nullable(),
});

export const AirQualitySnapshotSchema = z.object({
  location: LocationItemSchema.pick({ latitude: true, longitude: true, isInPba: true }),
  current: z.object({
    time: IsoTimestampSchema,
    pm25: z.number().nonnegative().nullable(),          // μg/m³
    pm10: z.number().nonnegative().nullable(),          // μg/m³
    carbonMonoxide: z.number().nonnegative().nullable(),// μg/m³
    usAqi: z.number().nonnegative().nullable(),
    europeanAqi: z.number().nonnegative().nullable(),
    category: RiskLevelSchema,                          // Mapeo unificado de 4 niveles (docs/07)
    categoryLabelEs: z.string(),                        // "Buena", "Moderada", "Dañina (sensibles)", "Muy perjudicial / Humo intenso"
  }),
  hourly: z.array(AirQualityHourlyPointSchema).max(48),
  status: SnapshotStatusSchema,
  attribution: DataAttributionSchema,
  generatedAt: IsoTimestampSchema,
});

export type AirQualitySnapshot = z.infer<typeof AirQualitySnapshotSchema>;

export const CurrentWeatherSchema = z.object({
  time: IsoTimestampSchema,
  temperatureC: z.number(),
  apparentTemperatureC: z.number().nullable(),          // null en fallback MET Norway /compact
  relativeHumidityPct: z.number().min(0).max(100).nullable(),
  precipitationMm: z.number().nonnegative().nullable(),
  windSpeedKmh: z.number().nonnegative().nullable(),
  windDirectionDeg: z.number().min(0).max(360).nullable(),
  windGustsKmh: z.number().nonnegative().nullable(),    // null en fallback MET Norway /compact
  pressureHpa: z.number().positive().nullable().optional(),
  weatherCode: z.number().int().nullable(),             // Código WMO 0..99 (mapeado en MET Norway)
  conditionLabelEs: z.string(),
  isDay: z.boolean(),
});

export const HourlyWeatherPointSchema = z.object({
  time: IsoTimestampSchema,
  temperatureC: z.number().nullable(),
  precipitationProbabilityPct: z.number().min(0).max(100).nullable(),
  precipitationMm: z.number().nonnegative().nullable(),
  windSpeedKmh: z.number().nonnegative().nullable(),
  weatherCode: z.number().int().nullable(),
});

export const DailyWeatherPointSchema = z.object({
  date: IsoDateSchema,
  weatherCode: z.number().int().nullable(),
  temperatureMaxC: z.number().nullable(),
  temperatureMinC: z.number().nullable(),
  precipitationSumMm: z.number().nonnegative().nullable(),
  precipitationProbabilityMaxPct: z.number().min(0).max(100).nullable(),
  windSpeedMaxKmh: z.number().nonnegative().nullable(),
  windGustsMaxKmh: z.number().nonnegative().nullable(),
});

export const PrecipitationSummarySchema = z.object({
  last24hMm: z.number().nonnegative().nullable(),
  last72hMm: z.number().nonnegative().nullable(),
  last7dMm: z.number().nonnegative().nullable(),
  next24hMm: z.number().nonnegative().nullable(),
  next72hMm: z.number().nonnegative().nullable(),
  daysWithoutSignificantRain: z.number().int().nonnegative().nullable(), // Días consecutivos con < 2 mm (ventana 7d)
});

export const WeatherSnapshotSchema = z.object({
  location: LocationItemSchema.pick({ latitude: true, longitude: true, timezone: true, isInPba: true }),
  current: CurrentWeatherSchema,
  hourly: z.array(HourlyWeatherPointSchema).max(48),
  daily: z.array(DailyWeatherPointSchema).max(7),
  precipitationSummary: PrecipitationSummarySchema,
  airQuality: AirQualitySnapshotSchema.nullable().optional(), // Embebido en paralelo por GET /api/weather
  status: SnapshotStatusSchema,
  attribution: DataAttributionSchema,
  generatedAt: IsoTimestampSchema,
});

export type WeatherSnapshot = z.infer<typeof WeatherSnapshotSchema>;
```

---

### 2.5 `FloodRiskSnapshot` y `HydrologyStationSnapshot`
Devuelto por `GET /api/flood` (y el corredor completo por `GET /api/hydrology/stations`), definido en `shared/schemas/flood.ts` y `shared/schemas/hydrology.ts` (`ADR-006` y `ADR-007`). Incluye campos retrocompatibles de hidrometría real (`primaryStation`, `corridorStations`, `gaugeSubIndex`, `hydrologySource`, `sudestadaMetrics`, `topographicZones`, `officialLinks`) y percentiles plurianuales GloFAS (`baselineP97M3s` sobre 5 años).

```ts
export const RiskFactorSchema = z.object({
  id: z.string(),
  domain: z.enum(['pluvial', 'fluvial', 'meteorological', 'hotspots', 'smoke', 'system']),
  label: z.string(),                   // Texto breve explicativo en es-AR
  valueFormatted: z.string(),          // Ej. "68 mm", "42.363 m³/s (p90: 29.308)"
  impact: RiskLevelSchema,
});

export const RiverDischargePointSchema = z.object({
  date: IsoDateSchema,
  dischargeM3s: z.number().nonnegative().nullable(),
  ensembleMeanM3s: z.number().nonnegative().nullable().optional(),
  ensembleMedianM3s: z.number().nonnegative().nullable().optional(),
  ensembleP75M3s: z.number().nonnegative().nullable(),
  ensembleMaxM3s: z.number().nonnegative().nullable(),
  isForecast: z.boolean(),
});

export const FloodRiskSnapshotSchema = z.object({
  location: LocationItemSchema.pick({ latitude: true, longitude: true, isInPba: true }),
  level: RiskLevelSchema,
  score: z.number().min(0).max(100),
  pluvialSubIndex: z.number().min(0).max(100).nullable(),
  fluvialSubIndex: z.number().min(0).max(100).nullable(),
  fluvialApplicable: z.boolean(),      // False si la celda GloFAS 5 km tiene baselineP50 < 1 m³/s
  pluvialMetrics: z.object({
    rain24hMm: z.number().nonnegative().nullable(),
    rain72hMm: z.number().nonnegative().nullable(),
    rain7dAntecedentMm: z.number().nonnegative().nullable(),
  }),
  fluvialMetrics: z.object({
    currentDischargeM3s: z.number().nonnegative().nullable(),
    peakForecast7dM3s: z.number().nonnegative().nullable(),
    peakForecastDate: IsoDateSchema.nullable(),
    baselineP50M3s: z.number().nonnegative().nullable(),
    baselineP75M3s: z.number().nonnegative().nullable(),
    baselineP90M3s: z.number().nonnegative().nullable(),
    baselineMaxM3s: z.number().nonnegative().nullable(),
    ratioToMedian: z.number().nonnegative().nullable(),
    trend3dPct: z.number().nullable(),
  }),
  dischargeSeries: z.array(RiverDischargePointSchema).max(21), // Últimos 7 días + próximos 14 días para gráfico
  factors: z.array(RiskFactorSchema),
  limitations: z.array(z.string()),
  disclaimer: z.string(),
  status: SnapshotStatusSchema,
  attributions: z.array(DataAttributionSchema).min(1),
  generatedAt: IsoTimestampSchema,
});

export type FloodRiskSnapshot = z.infer<typeof FloodRiskSnapshotSchema>;
```

---

### 2.6 `WildfireSnapshot` y `FireHotspot`
Devuelto por `GET /api/wildfire` (y el listado puro de focos por `GET /api/wildfire/hotspots`).

```ts
export const FireConfidenceSchema = z.enum(['low', 'nominal', 'high']);

export const WildfireConfigStatusSchema = z.enum(['OK', 'MISSING_CONFIG']);
export type WildfireConfigStatus = z.infer<typeof WildfireConfigStatusSchema>;

export const FireHotspotSchema = z.object({
  id: z.string(),                      // Hash determinístico (satellite + coords4 + acq_date + acq_time)
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  acquiredAt: IsoTimestampSchema,      // Reconstruido desde acq_date + acq_time UTC
  acqDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  acqTime: z.string().regex(/^\d{4}$/),
  satellite: z.string(),               // Ej. "SNPP", "NOAA-20", "NOAA-21"
  instrument: z.string(),              // "VIIRS"
  confidence: FireConfidenceSchema,    // Normalizado desde 'l' | 'n' | 'h'
  frpMw: z.number().nonnegative().nullable(), // Fire Radiative Power (MW)
  brightTi4K: z.number().positive().nullable(),
  dayNight: z.enum(['D', 'N']),
  distanceKm: z.number().nonnegative().nullable().optional(), // Distancia Haversine a la ubicación activa
  bearingDeg: z.number().min(0).max(360).nullable().optional(),
});

export type FireHotspot = z.infer<typeof FireHotspotSchema>;

export const FireHotspotFeatureCollectionSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(
    z.object({
      type: z.literal('Feature'),
      id: z.string(),
      geometry: z.object({
        type: z.literal('Point'),
        coordinates: z.tuple([z.number(), z.number()]),
      }),
      properties: z.object({
        id: z.string(),
        acquiredAt: IsoTimestampSchema,
        acqDate: z.string(),
        acqTime: z.string(),
        satellite: z.string(),
        instrument: z.string(),
        confidence: FireConfidenceSchema,
        frpMw: z.number().nonnegative().nullable(),
        brightTi4K: z.number().positive().nullable(),
        dayNight: z.enum(['D', 'N']),
        distanceKm: z.number().nonnegative().nullable().optional(),
        bearingDeg: z.number().min(0).max(360).nullable().optional(),
      }),
    }),
  ),
});

export const WildfireHotspotsFeedSchema = z.object({
  bbox: z.string(),
  days: z.number().int().min(1).max(2),
  configStatus: WildfireConfigStatusSchema, // 'MISSING_CONFIG' cuando falta FIRMS_MAP_KEY
  status: SnapshotStatusSchema,
  hotspots: z.array(FireHotspotSchema),
  geojson: FireHotspotFeatureCollectionSchema,
  messageEs: z.string().optional(),
  attribution: DataAttributionSchema,
  generatedAt: IsoTimestampSchema,
});

export const WildfireSnapshotSchema = z.object({
  location: LocationItemSchema.pick({ latitude: true, longitude: true, isInPba: true }),
  level: RiskLevelSchema,
  score: z.number().min(0).max(100),
  configStatus: WildfireConfigStatusSchema.default('OK'),
  meteorologicalSubIndex: z.number().min(0).max(100).nullable(),
  hotspotSubIndex: z.number().min(0).max(100).nullable(),
  smokeSubIndex: z.number().min(0).max(100).nullable(),
  rule303030: z.object({
    temperatureC: z.number().nullable(),
    humidityPct: z.number().nullable(),
    windSpeedKmh: z.number().nullable(),
    tempOver30: z.boolean(),
    humidityUnder30: z.boolean(),
    windOver30: z.boolean(),
    conditionsMet: z.number().int().min(0).max(3),
    evaluatedAt: IsoTimestampSchema.nullable().optional(),
  }),
  dryDaysCount: z.number().int().nonnegative().nullable(),
  nearbyCounts: z.object({
    within15kmTotal: z.number().int().nonnegative(),
    within15kmReliable: z.number().int().nonnegative(), // confidence high o nominal
    within50kmTotal: z.number().int().nonnegative(),
    within50kmReliable: z.number().int().nonnegative(),
    nearestHotspotKm: z.number().nonnegative().nullable(),
  }),
  hotspots: z.array(FireHotspotSchema), // Focos del bbox PBA + Delta para mapa y lista
  geojson: FireHotspotFeatureCollectionSchema, // FeatureCollection listo para capa MapLibre GL JS
  smokeMetrics: z.object({
    pm25: z.number().nonnegative().nullable(),
    pm10: z.number().nonnegative().nullable(),
    carbonMonoxide: z.number().nonnegative().nullable(),
    usAqi: z.number().nonnegative().nullable(),
  }).nullable(),
  factors: z.array(RiskFactorSchema),
  limitations: z.array(z.string()),
  disclaimer: z.string(),
  status: SnapshotStatusSchema,
  attributions: z.array(DataAttributionSchema).min(1),
  generatedAt: IsoTimestampSchema,
});

export type WildfireSnapshot = z.infer<typeof WildfireSnapshotSchema>;
```

---

### 2.7 `AlertItem`
Avisos estimados generados determinísticamente por `shared/risk/estimatedAlerts.ts`.

```ts
export const OfficialReferenceSchema = z.object({
  organism: z.enum(['SMN', 'PNA', 'INA']),
  label: z.string().min(1),
  url: z.enum([
    'https://www.smn.gob.ar/alertas',
    'https://contenidosweb.prefecturanaval.gob.ar/alturas/',
    'https://alerta.ina.gob.ar/',
  ]),
});

export const AlertItemSchema = z.object({
  id: z.string(),
  domain: z.enum(['weather', 'flood', 'wildfire', 'air_quality']),
  severity: RiskLevelSchema,
  kind: z.literal('estimated_advisory'), // Nunca se rotula como alerta oficial
  title: z.string().min(1),
  summary: z.string().min(1),
  recommendations: z.array(z.string()).min(1),
  triggeredBy: z.array(z.string()).min(1),
  effectiveFrom: IsoTimestampSchema,
  effectiveUntil: IsoTimestampSchema.nullable().optional(),
  locationId: z.string(),
  officialReference: OfficialReferenceSchema,
  officialReferences: z.array(OfficialReferenceSchema).min(1).optional(), // PNA + INA en avisos hidrológicos (`est-flood`); SMN en avisos meteorológicos/incendios/aire
  attribution: DataAttributionSchema,
});

export type AlertItem = z.infer<typeof AlertItemSchema>;
```

---

## 3. Tabla de mapeo desde APIs externas hacia el modelo interno

| API externa | Campo / estructura origen | Campo interno destino | Transformación aplicada en el BFF |
| :--- | :--- | :--- | :--- |
| **Open-Meteo Forecast** | `current.temperature_2m`, `apparent_temperature`, `relative_humidity_2m`, `precipitation`, `wind_speed_10m`, `wind_direction_10m`, `wind_gusts_10m`, `weather_code`, `is_day` | `WeatherSnapshot.current.*` | `is_day` (`1`/`0`) → `boolean`; `time` (`YYYY-MM-DDTHH:mm`) + `utc_offset_seconds` → ISO-8601 con offset `-03:00`; `weather_code` → `conditionLabelEs`. |
| **Open-Meteo Forecast** | `daily.precipitation_sum` (`past_days=7` + `forecast_days=7`) y `hourly.precipitation` | `WeatherSnapshot.precipitationSummary.*` | Suma exacta de últimas 24 h / 72 h / 7 d y próximas 24 h / 72 h; conteo hacia atrás de días consecutivos con `< 2 mm` para `daysWithoutSignificantRain`. |
| **MET Norway `/compact`** | `properties.timeseries[0].data.instant.details` (`air_temperature`, `relative_humidity`, `wind_speed`, `wind_from_direction`, `air_pressure_at_sea_level`) | `WeatherSnapshot.current.*` | `wind_speed * 3.6` (`m/s` → `km/h`); `next_1_hours.summary.symbol_code` → código WMO equivalente aproximado + `conditionLabelEs`; `apparentTemperatureC = null`, `windGustsKmh = null`; `attribution.isFallback = true`, `status = 'degraded'`. |
| **Open-Meteo Air Quality** | `current.pm2_5`, `pm10`, `carbon_monoxide`, `us_aqi`, `european_aqi`; `hourly.pm2_5`, `hourly.us_aqi` | `AirQualitySnapshot.*` y `WildfireSnapshot.smokeMetrics` | Clasifica `us_aqi` / `pm2_5` según umbrales EPA 2024 a `RiskLevel` (`low`/`moderate`/`high`/`very_high`) y recorta `hourly` a 48 puntos. |
| **Open-Meteo Geocoding** | `results[].{id, name, admin1, admin2, country_code, latitude, longitude, timezone, elevation, population}` | `LocationItem[]` | Ordena primero `admin1` en `Buenos Aires` / `Ciudad Autónoma de Buenos Aires`; calcula `isInPba` verificando `-63.5 <= lon <= -56.6 && -41.1 <= lat <= -33.1`. |
| **Open-Meteo Flood (GloFAS)** | `daily.time`, `daily.river_discharge`, `daily.river_discharge_p75`, `daily.river_discharge_max` (`365d + 14d`) | `FloodRiskSnapshot.fluvialMetrics` y `dischargeSeries` | Calcula percentiles `p50`, `p75`, `p90` y `max` sobre los 365 días pasados no nulos; toma los últimos 7 días + próximos 14 días para `dischargeSeries`; detecta `fluvialApplicable = baselineP50 >= 1`. |
| **NASA FIRMS CSV (VIIRS)** | `latitude, longitude, bright_ti4, acq_date, acq_time, satellite, instrument, confidence, frp, daynight` | `FireHotspot[]` | `confidence`: `'l'→'low'`, `'n'→'nominal'`, `'h'→'high'`; `acq_date + padStart(acq_time,4,'0')` → ISO UTC (`Z`); `satellite` `'N'→'SNPP'`, `'N20'/'1'→'NOAA-20'`, `'N21'/'2'→'NOAA-21'`; calcula distancia Haversine (`distanceKm`) y rumbo (`bearingDeg`) respecto a la ubicación activa; deduplica entre `SNPP` y `NOAA20`. |

---

## 4. Persistencia local en el navegador (`localStorage`)

Todas las claves se prefijan con versión de esquema para evitar incompatibilidades entre despliegues:

| Clave `localStorage` | Contenido validado con Zod | Límite / política |
| :--- | :--- | :--- |
| `alertaclima:v1:preferences` | `{ theme: 'system' \| 'light' \| 'dark', tempUnit: 'C' \| 'F', windUnit: 'kmh' \| 'ms', activeLocationId: string }` | < 1 KB |
| `alertaclima:v1:favorites` | `LocationItem[]` | Máx. 10 ubicaciones |
| `alertaclima:v1:last-location` | `LocationItem` (última localidad activa no favorita) | < 1 KB |
| `alertaclima:v1:cache:index` | `string[]` (índice LRU de claves guardadas) | Máx. 10 ubicaciones |
| `alertaclima:v1:cache:{lat2},{lon2}` | `{ cacheKey, weather?, airQuality?, flood?, wildfire?, savedAt }` | Máx. 10 ubicaciones (evicción LRU) |
