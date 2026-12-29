# 04 · APIs, Fuentes de Datos y Plan de Contingencia

> **Estado del documento:** Sincronizado con MVP verificado (Fase 4)  
> **Fecha:** 2026-12-29  
> **Base documental vinculante:** [`docs/fuentes.md`](fuentes.md), [`ADR-002`](adr/ADR-002-bff-proxy-hosting-y-cache.md), [`ADR-003`](adr/ADR-003-motor-de-mapas-y-teselas.md), [`ADR-004`](adr/ADR-004-fuentes-de-datos-y-estrategia-pba.md).

---

## 1. Matriz comparativa consolidada (Investigación Fase 1)

Toda cifra, licencia y estado de verificación proviene de `docs/fuentes.md` (verificada entre 2026-12-28 y 2026-12-29). Cualquier dato no confirmado contra documentación oficial figura explícitamente como `NO VERIFICADO`.

### 1.1 Clima, Calidad del Aire y Geocoding

| Dominio | Proveedor | Cobertura PBA | Resolución / Frecuencia | Límite gratuito | Clave / Auth | Licencia | Latencia observada / perfil | Veredicto |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **Clima** | **Open-Meteo Forecast** (`api.open-meteo.com/v1/forecast`) | Completa | ~9–11 km (modelos globales), actualización cada 6 h | 600 req/min, 5.000/h, **10.000/día**, 300.000/mes (no comercial) | Ninguna | **CC BY 4.0** | Muy baja (~1–2 ms generación + red) | **ADOPTADO (Primario)** |
| **Clima** | **MET Norway Locationforecast 2.0** (`/compact`) | Completa | Global (ECMWF fuera de zona nórdica); máx. repetir cada 3 h | ≤ 20 req/s; respetar `Expires` / `If-Modified-Since`; coords máx. 4 decimales | Sin clave; **`User-Agent` con contacto obligatorio** | **CC BY 4.0** | Baja–media (Europa → AR) | **ADOPTADO (Fallback BFF)** |
| **Aire / Humo** | **Open-Meteo Air Quality (CAMS)** (`air-quality-api.open-meteo.com/v1/air-quality`) | Completa | CAMS global ~45 km fuera de Europa; serie horaria | Incluido en política no comercial (< 10.000/día) | Ninguna | **CC BY 4.0** (Copernicus CAMS) | Muy baja (< 1 ms generación) | **ADOPTADO (Primario)** |
| **Geocoding** | **Open-Meteo Geocoding** (`geocoding-api.open-meteo.com/v1/search`) | Completa (`countryCode=AR`, `language=es`) | Base GeoNames (localidades/partidos) | < 10.000 req/día (no comercial) | Ninguna | **CC BY 4.0** | Muy baja (< 1 ms generación) | **ADOPTADO (Primario)** |
| **Alertas oficiales** | **SMN Argentina (`ws.smn.gob.ar`)** | Nacional / PBA | — | `NO VERIFICADO` | `NO VERIFICADO` | `NO VERIFICADO` | `NO VERIFICADO` | **DESCARTADO como API MVP** (`NO VERIFICADO`). Se enlaza web oficial `https://www.smn.gob.ar/alertas` |

### 1.2 Inundaciones e Incendios

| Dominio | Proveedor | Cobertura PBA | Resolución / Frecuencia | Límite gratuito | Clave / Auth | Licencia | Veredicto |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **Inundaciones (Fluvial)** | **Open-Meteo Flood (GloFAS v4)** (`flood-api.open-meteo.com/v1/flood`) | Completa (cuenca Paraná, Salado, ríos mayores) | **5 km**, caudal diario (1984 a +7 meses) | Política no comercial Open-Meteo (< 10.000/día) | Ninguna | **CC BY 4.0** (Copernicus GloFAS) | **ADOPTADO (Primario fluvial)** |
| **Inundaciones (Pluvial)** | **Open-Meteo Forecast** (`precipitation_sum`, `precipitation`) | Completa | ~9–11 km, horario/diario (`past_days=7`, `forecast_days=7`) | Comparte llamada con Clima | Ninguna | **CC BY 4.0** | **ADOPTADO (Primario pluvial)** |
| **Hidrometría local** | **INA Argentina (SIyAH Alerta)** (`alerta.ina.gob.ar`) | Cuenca del Plata (incl. estación San Pedro) | Portal web activo; API REST `NO VERIFICADO` | `NO VERIFICADO` | `NO VERIFICADO` | `NO VERIFICADO` | **DIFERIDO a Roadmap** (`NO VERIFICADO` contrato estable) |
| **Incendios activos** | **NASA FIRMS Area API** (`firms.modaps.eosdis.nasa.gov/api/area/`) | Completa (bbox PBA + Delta `-63.5,-41.1,-56.6,-33.1`) | **375 m nominal** (`VIIRS_SNPP_NRT`, `VIIRS_NOAA20_NRT`, `VIIRS_NOAA21_NRT`), Near Real-Time | **5.000 transacciones / 10 min** | `FIRMS_MAP_KEY` gratuita por email (solo BFF) | Dominio público / atribución NASA EOSDIS LANCE | **ADOPTADO (Primario focos)** |
| **Peligro incendio raster** | **Copernicus EFFIS / GWIS** | Global | GeoTIFF diario (~24,7 MB vía HDX) y WMS/WFS | Datos abiertos | Ninguna | **CC BY 4.0** | **DESCARTADO en tiempo real MVP** por peso de archivo (~24,7 MB); capa WMS evaluable en Roadmap |

### 1.3 Mapas, Hosting y CI/CD

| Categoría | Opción elegida | Límites gratuitos verificados | Alternativa descartada (y motivo) |
| :--- | :--- | :--- | :--- |
| **Motor cartográfico** | **MapLibre GL JS** | Sin límites ni clave; licencia **BSD-3-Clause** | Mapbox GL JS / Google Maps (requieren tarjeta/facturación y licencias propietarias). |
| **Teselas y estilos** | **OpenFreeMap** (`liberty` y `dark`) | Instancia pública gratuita sin límites ni clave; atribución OSM/OpenMapTiles | `tile.openstreetmap.org` (OSMF Tile Usage Policy sin SLA, prohíbe descarga masiva/uso intensivo). |
| **Hosting + BFF** | **Vercel Hobby** (handlers Web `Request`/`Response`) | 100 GB Fast Data Transfer, 1M CDN req, 1M Function Invocations, 4 CPU-hrs/mes, 300 s máx. | Cloudflare Workers Free (techo 10 ms CPU/req con riesgo `Error 1102` en CSV+Zod; se mantiene como ruta de migración en `ADR-002`). Render Free (cold starts 30–50 s). |
| **CI/CD** | **GitHub Actions** | Gratis en repos públicos; cuota mensual incluida en privados | Runners self-hosted innecesarios en MVP. |

---

## 2. Plan de contingencia y fallbacks por dominio

| Dominio | Escenario de fallo | Acción del BFF (`api/`) | Comportamiento en UI (`src/`) |
| :--- | :--- | :--- | :--- |
| **Clima** | Open-Meteo `5xx`, `429` o timeout (> `UPSTREAM_TIMEOUT_MS`, default **6.000 ms**, con hasta 2 reintentos backoff+jitter en `5xx`/red) | Activa fallback automático a **MET Norway Locationforecast 2.0 (`/compact`)** enviando `MET_USER_AGENT` y coordenadas redondeadas (≤ 4 decimales). Marca `isFallback: true`, `status: 'degraded'`. Si ambos responden `429`, propaga HTTP `429` (`RATE_LIMITED`) respetando `Retry-After`. | Muestra datos de MET Norway con insignia visible *"Fuente alternativa activa: MET Norway..."*. Campos ausentes en `/compact` (sensación térmica, ráfagas) muestran `—`. |
| **Clima** | Fallan Open-Meteo y MET Norway | Devuelve `503`/`504` (`TypedApiError` `UPSTREAM_UNAVAILABLE` / `UPSTREAM_TIMEOUT`, `Cache-Control: no-store`). Si Edge CDN tiene copia SWR, sirve copia obsoleta. | Conserva el último `WeatherSnapshot` de `localStorage` con banner de datos guardados + botón "Reintentar". |
| **Aire / Humo** | Open-Meteo Air Quality falla o `429` | `/api/weather` consulta calidad del aire en paralelo sin bloquear clima (`airQuality: null` si falla); el endpoint dedicado `GET /api/weather/air-quality` devuelve `503` o `429` tipado independiente. | El badge de aire en portada muestra *"Calidad del aire temporalmente no disponible"* sin bloquear el clima ni el resto de módulos. |
| **Inundaciones** | Open-Meteo Flood (GloFAS) falla | `/api/flood` degrada a solo componente pluvial (lluvia de Open-Meteo Forecast) con `fluvialSubIndex: null`, `status: 'degraded'` y `Cache-Control` de clima; solo retorna `503` si fallan tanto GloFAS como Forecast. | El motor `shared/risk/floodRisk.ts` calcula el riesgo con el **sub-índice pluvial**, marca `status: 'degraded'` y advierte que el caudal fluvial no pudo consultarse. |
| **Incendios** | Falta `FIRMS_MAP_KEY`, cuota `429` o caída de NASA FIRMS | `/api/wildfire` y `/api/wildfire/hotspots` nunca crashean por falta de clave: retornan HTTP `200` (`Cache-Control: no-store`) con `configStatus: 'MISSING_CONFIG'`, `hotspots: []`, `geojson: FeatureCollection` vacío, `hotspotSubIndex: null` y `status: 'degraded'`, calculando igualmente 30-30-30 + humo. Si la clave existe y falla 1 satélite VIIRS, entrega focos parciales (`status: 'degraded'`). | Muestra peligro meteorológico (30-30-30) y humo normalmente; exhibe nota clara en Inicio, Detalle y Ajustes indicando que falta `FIRMS_MAP_KEY` en el servidor. |
| **Diagnóstico** | Verificación operativa post-despliegue | `GET /api/health` (`Cache-Control: no-store`) informa `status`, `version`, `firmsConfigured` y `metUserAgentConfigured` en formato booleano sin filtrar valores reales. | Permite auditar configuración en local y Vercel Hobby sin exponer secretos. |
| **Geocoding** | Open-Meteo Geocoding falla | Devuelve `503` tipado. | Permite elegir cualquiera de las localidades favoritas guardadas localmente y la lista integrada de localidades clave de PBA (San Pedro, San Nicolás, Zárate, Pergamino, La Plata, Mar del Plata, Bahía Blanca, Junín, Tigre). |
| **Mapa** | OpenFreeMap no responde o navegador sin WebGL | N/A (carga directa desde cliente). | Captura error de estilo/WebGL en `modules/map` y renderiza vista alternativa de lista/tabla de focos con coordenadas y distancia en km (`ADR-003`). |
| **Red completa** | Dispositivo sin internet (offline) | No aplica. | Service Worker sirve el shell PWA; `services/` lee el último snapshot de `localStorage` y muestra banner persistente de modo offline con fecha/hora UTC-3. |

---

## 3. Contratos reales de requests y responses (verificados)

Los ejemplos de **Open-Meteo (Forecast, Air Quality, Geocoding, Flood)** fueron obtenidos mediante peticiones `GET` reales sin clave para **San Pedro (`-33.6795, -59.6669`)** el **2026-12-29**. Los formatos de **NASA FIRMS** y **MET Norway** corresponden a sus especificaciones oficiales verificadas en `docs/fuentes.md`.

### 3.1 Open-Meteo Forecast (Primario Clima + Lluvia Acumulada)

**Request real verificada:**
```http
GET https://api.open-meteo.com/v1/forecast?latitude=-33.68&longitude=-59.67&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max&past_days=7&forecast_days=7&timezone=America%2FArgentina%2FBuenos_Aires
```

**Response real verificada (extracto truncado a días/horas de ejemplo):**
```json
{
  "latitude": -33.70826,
  "longitude": -59.701843,
  "utc_offset_seconds": -10800,
  "timezone": "America/Argentina/Buenos_Aires",
  "timezone_abbreviation": "GMT-3",
  "elevation": 29.0,
  "current_units": {
    "temperature_2m": "°C",
    "relative_humidity_2m": "%",
    "apparent_temperature": "°C",
    "precipitation": "mm",
    "weather_code": "wmo code",
    "wind_speed_10m": "km/h",
    "wind_direction_10m": "°",
    "wind_gusts_10m": "km/h"
  },
  "current": {
    "time": "2026-12-29T00:00",
    "interval": 900,
    "temperature_2m": 23.2,
    "relative_humidity_2m": 76,
    "apparent_temperature": 24.4,
    "precipitation": 0.0,
    "weather_code": 0,
    "wind_speed_10m": 14.6,
    "wind_direction_10m": 16,
    "wind_gusts_10m": 27.7,
    "is_day": 0
  },
  "daily": {
    "time": ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"],
    "weather_code": [3, 0, 3, 3, 96, 0],
    "temperature_2m_max": [27.3, 27.2, 29.1, 30.9, 24.9, 24.2],
    "temperature_2m_min": [18.0, 17.3, 17.6, 20.1, 15.7, 12.5],
    "precipitation_sum": [0.0, 0.0, 0.0, 0.0, 6.6, 0.0],
    "precipitation_probability_max": [84, 0, 0, 18, 86, 0],
    "wind_speed_10m_max": [29.4, 14.9, 15.8, 14.6, 33.3, 8.8],
    "wind_gusts_10m_max": [52.9, 27.4, 29.9, 28.8, 67.0, 20.5]
  }
}
```
> **Nota técnica:** Al pedir `past_days=7` y `forecast_days=7` en la misma llamada, se obtienen tanto la lluvia antecedente de los últimos 7 días (clave para saturación de suelo en inundaciones y déficit hídrico en incendios) como el pronóstico completo, consumiendo **1 sola petición**.

---

### 3.2 MET Norway Locationforecast 2.0 `/compact` (Fallback Clima — GeoJSON oficial)

**Request oficial (desde BFF únicamente):**
```http
GET https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=-33.68&lon=-59.67
User-Agent: AlertaClima/0.3.0 (https://github.com/OWNER/dev-tiempo; contacto@ejemplo.local)
Accept: application/json
```

**Estructura GeoJSON oficial (`/compact`):**
```json
{
  "type": "Feature",
  "geometry": { "type": "Point", "coordinates": [-59.67, -33.68, 29] },
  "properties": {
    "meta": {
      "updated_at": "2026-12-29T03:00:00Z",
      "units": {
        "air_pressure_at_sea_level": "hPa",
        "air_temperature": "celsius",
        "cloud_area_fraction": "%",
        "precipitation_amount": "mm",
        "relative_humidity": "%",
        "wind_from_direction": "degrees",
        "wind_speed": "m/s"
      }
    },
    "timeseries": [
      {
        "time": "2026-12-29T03:00:00Z",
        "data": {
          "instant": {
            "details": {
              "air_pressure_at_sea_level": 1014.2,
              "air_temperature": 23.1,
              "cloud_area_fraction": 12.0,
              "relative_humidity": 75.4,
              "wind_from_direction": 18.0,
              "wind_speed": 4.1
            }
          },
          "next_1_hours": {
            "summary": { "symbol_code": "clearsky_night" },
            "details": { "precipitation_amount": 0.0 }
          },
          "next_6_hours": {
            "summary": { "symbol_code": "partlycloudy_day" },
            "details": { "precipitation_amount": 0.2 }
          }
        }
      }
    ]
  }
}
```
> **Notas críticas de normalización:**
> 1. `wind_speed` viene en **`m/s`** → el normalizador convierte a `km/h` multiplicando por `3.6`.
> 2. En `/compact` no están garantizados globalmente `wind_speed_of_gust` ni `apparent_temperature` → se devuelven como `null` y la UI los representa como `—`.
> 3. Las coordenadas nunca superan **4 decimales** (en nuestro BFF se normalizan a 2 decimales, cumpliendo holgadamente la regla TOS de MET Norway).

---

### 3.3 Open-Meteo Air Quality (CAMS — Humo y Calidad del Aire)

**Request real verificada:**
```http
GET https://air-quality-api.open-meteo.com/v1/air-quality?latitude=-33.68&longitude=-59.67&current=pm2_5,pm10,carbon_monoxide,us_aqi,european_aqi&hourly=pm2_5,us_aqi&forecast_days=2&timezone=America%2FArgentina%2FBuenos_Aires
```

**Response real verificada (San Pedro, 2026-12-29):**
```json
{
  "latitude": -33.7,
  "longitude": -59.699997,
  "utc_offset_seconds": -10800,
  "timezone": "America/Argentina/Buenos_Aires",
  "timezone_abbreviation": "GMT-3",
  "current_units": {
    "pm2_5": "μg/m³",
    "pm10": "μg/m³",
    "carbon_monoxide": "μg/m³",
    "us_aqi": "USAQI",
    "european_aqi": "EAQI"
  },
  "current": {
    "time": "2026-12-29T00:00",
    "interval": 3600,
    "pm2_5": 4.6,
    "pm10": 5.9,
    "carbon_monoxide": 97.0,
    "us_aqi": 23,
    "european_aqi": 18
  }
}
```

---

### 3.4 Open-Meteo Geocoding (Búsqueda de Localidades AR / PBA)

**Request real verificada:**
```http
GET https://geocoding-api.open-meteo.com/v1/search?name=San+Pedro&count=10&language=es&format=json&countryCode=AR
```

**Response real verificada (extracto):**
```json
{
  "results": [
    {
      "id": 3428576,
      "name": "San Pedro",
      "latitude": -33.67918,
      "longitude": -59.66633,
      "elevation": 30.0,
      "feature_code": "PPLA2",
      "country_code": "AR",
      "timezone": "America/Argentina/Buenos_Aires",
      "population": 47452,
      "country": "Argentina",
      "admin1": "Buenos Aires",
      "admin2": "Partido de San Pedro"
    },
    {
      "id": 3428577,
      "name": "San Pedro",
      "latitude": -26.6218,
      "longitude": -54.10902,
      "country_code": "AR",
      "timezone": "America/Argentina/Cordoba",
      "population": 23736,
      "country": "Argentina",
      "admin1": "Provincia de Misiones",
      "admin2": "Departamento de San Pedro"
    }
  ]
}
```
> **Regla del BFF `/api/geocode`:** Se reordenan los resultados colocando primero aquellos con `admin1` igual a `"Buenos Aires"` o `"Ciudad Autónoma de Buenos Aires"` (desempate por `population` descendente) y se calcula `isInPba` contra el bbox `-63.5,-41.1,-56.6,-33.1`.

---

### 3.5 Open-Meteo Flood API (GloFAS v4 — Caudal Fluvial)

**Request real verificada (1 sola llamada: 365 días históricos + 14 días de pronóstico, ~15,5 KB):**
```http
GET https://flood-api.open-meteo.com/v1/flood?latitude=-33.68&longitude=-59.67&daily=river_discharge,river_discharge_p75,river_discharge_max&start_date=2025-12-29&end_date=2027-01-11
```

**Response real verificada (San Pedro, 2026-12-29 — extracto):**
```json
{
  "latitude": -33.674995,
  "longitude": -59.674995,
  "utc_offset_seconds": 0,
  "timezone": "GMT",
  "daily_units": {
    "time": "iso8601",
    "river_discharge": "m³/s",
    "river_discharge_p75": "m³/s",
    "river_discharge_max": "m³/s"
  },
  "daily": {
    "time": ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"],
    "river_discharge": [42168.65, 42656.97, 42363.28, 42168.65, 41878.38],
    "river_discharge_p75": [42168.65, 42656.97, 42363.28, 42168.65, 41878.38],
    "river_discharge_max": [42558.86, 42656.97, 42363.28, 42168.65, 41974.92]
  }
}
```
> **Hallazgo técnico crítico verificado en vivo e implementado en `api/_lib/adapters/openMeteoFlood.ts`:** En Open-Meteo Flood, `river_discharge_p75` y `river_discharge_max` representan percentiles **del ensamble de pronóstico de ese día** (no una climatología histórica de años previos). Por eso el BFF consulta en **una única llamada** los parámetros `daily=river_discharge,river_discharge_p75,river_discharge_max` con `start_date = today - 365d` y `end_date = today + 14d` (el normalizador además acepta opcionalmente `river_discharge_mean` y `river_discharge_median` si están presentes): los 365 días pasados construyen los percentiles locales reales (`baselineP50`, `baselineP75`, `baselineP90`, `baselineMax` —en la prueba real de San Pedro: `p50=13.995 m³/s`, `p75=18.620 m³/s`, `p90=29.308 m³/s`, `max=42.657 m³/s`—) y los 14 días futuros aportan el pronóstico y la dispersión superior (`river_discharge_p75`/`max`).

---

### 3.6 NASA FIRMS Area API (Focos Activos VIIRS — Formato CSV Oficial)

**Request oficial (ejecutada exclusivamente en el BFF sobre el bbox único PBA + Delta):**
```http
GET https://firms.modaps.eosdis.nasa.gov/api/area/csv/{FIRMS_MAP_KEY}/VIIRS_SNPP_NRT/-63.5,-41.1,-56.6,-33.1/2
GET https://firms.modaps.eosdis.nasa.gov/api/area/csv/{FIRMS_MAP_KEY}/VIIRS_NOAA20_NRT/-63.5,-41.1,-56.6,-33.1/2
```

**Esquema CSV oficial verificado (14 columnas VIIRS 375 m NRT):**
```csv
latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight
-33.58124,-59.54312,334.25,0.41,0.37,2026-12-28,1742,N,VIIRS,n,2.0NRT,297.14,12.85,D
-33.59011,-59.53890,348.70,0.41,0.37,2026-12-28,1742,N20,VIIRS,h,2.0NRT,299.80,28.40,D
```
> **Reglas obligatorias de parseo:**
> 1. `confidence` en VIIRS NRT viene como código de **un carácter**: `'l'` → `'low'`, `'n'` → `'nominal'`, `'h'` → `'high'`.
> 2. `acq_time` es hora **UTC** en formato `hhmm` (puede llegar sin ceros a la izquierda, p. ej. `45` = `00:45 UTC`); se rellena con `padStart(4, '0')` y se construye timestamp ISO UTC (`YYYY-MM-DDTHH:mm:00Z`) para mostrar en `America/Argentina/Buenos_Aires` (UTC-3).
> 3. Si FIRMS devuelve solo la línea de cabecera (sin focos activos en el período), el resultado válido es `hotspots: []` (no es un error).
> 4. El BFF combina `VIIRS_SNPP_NRT` y `VIIRS_NOAA20_NRT` en paralelo y deduplica detecciones idénticas por `(satélite, lat4, lon4, acq_date, acq_time)`.

---

## 4. Guía paso a paso para obtener `FIRMS_MAP_KEY` gratuita (sin tarjeta)

1. Ingresá a la página oficial de NASA FIRMS: **https://firms.modaps.eosdis.nasa.gov/api/map_key/**
2. Ingresá tu dirección de correo electrónico válida y aceptá las condiciones de uso de NASA EOSDIS.
3. Revisá tu casilla de correo (incluyendo carpeta de spam): recibirás una cadena hexadecimal de 32 caracteres (`MAP_KEY`) sin necesidad de tarjeta de crédito ni cuenta paga.
4. **Desarrollo local:** Copiá `.env.example` a `.env.local` y completá `FIRMS_MAP_KEY=<tu_clave>`. Verificá que `.env.local` esté ignorado por Git (`.gitignore`).
5. **Producción (Vercel Hobby):** En el panel del proyecto en Vercel → *Settings* → *Environment Variables*, agregá `FIRMS_MAP_KEY` marcada únicamente para los entornos deseados (Production / Preview), **sin** el prefijo `VITE_`.
6. **Validación segura:** Probá el endpoint interno `/api/wildfire/hotspots?days=1` (nunca pegues la `MAP_KEY` en URLs públicas ni en logs).

---

## 5. Atribuciones legales obligatorias (para mostrar en UI y Acerca de)

| Proveedor | Licencia | Texto exacto de atribución a incluir en la UI | Enlace oficial |
| :--- | :--- | :--- | :--- |
| **Open-Meteo** (Forecast, Air Quality, Geocoding, Flood) | CC BY 4.0 | `Datos meteorológicos, hidrológicos y de geocodificación por Open-Meteo.com (CC BY 4.0)` | `https://open-meteo.com/` |
| **MET Norway** (Locationforecast 2.0) | CC BY 4.0 | `Datos meteorológicos de respaldo por MET Norway (CC BY 4.0)` | `https://api.met.no/` |
| **Copernicus GloFAS & CAMS** (vía Open-Meteo) | CC BY 4.0 | `Contiene información modificada de Copernicus Climate Change / Atmosphere Monitoring / Emergency Management Service (GloFAS & CAMS)` | `https://www.copernicus.eu/` |
| **NASA FIRMS** (VIIRS S-NPP / NOAA-20 NRT) | Dominio público / Agradecimiento requerido | `Focos activos provistos por NASA FIRMS (LANCE/ESDIS)` — y en la sección "Acerca de": *"Agradecemos el uso de datos de NASA's Fire Information for Resource Management System (FIRMS), parte de NASA LANCE y ESDIS."* | `https://earthdata.nasa.gov/firms` |
| **OpenFreeMap / OpenMapTiles / OpenStreetMap** | ODbL / OpenMapTiles / OpenFreeMap | `OpenFreeMap · © OpenMapTiles · Datos de OpenStreetMap` (renderizado automáticamente en el control de atribución de MapLibre GL JS) | `https://www.openstreetmap.org/copyright` |
| **SMN Argentina (Enlace oficial)** | Consulta pública externa | `Alertas oficiales vigentes: Servicio Meteorológico Nacional (SAT)` | `https://www.smn.gob.ar/alertas` |
