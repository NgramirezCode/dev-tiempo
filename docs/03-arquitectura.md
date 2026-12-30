# 03 · Arquitectura del Sistema — `dev-tiempo` (AlertaClima)

> **Estado del documento:** Sincronizado con `v0.4.3` (Iteración 2 endurecida — Bloque A)  
> **Fecha:** 2026-12-30  
> **ADRs vinculantes:** `ADR-001` a `ADR-005` + `ADR-006` (Hidrometría real INA SIyAH + SRE) + `ADR-007` (Modelo Hidrológico v2 con sudestada y topología).

---

## 1. Visión arquitectónica

La aplicación adopta una arquitectura de **repositorio unificado (monorepo liviano sin workspaces complejos)** dividida en tres capas con responsabilidad clara:

1. **Frontend PWA (`src/`):** SPA/PWA construida con React, Vite, TypeScript estricto y `vite-plugin-pwa` (Workbox). Nunca almacena secretos ni llama directamente a APIs con credenciales o encabezados restringidos; consume únicamente `/api/*` del propio origen y las teselas públicas de OpenFreeMap (desde el módulo diferido de mapa).
2. **Proxy BFF (`api/`):** Funciones serverless livianas en Node.js desplegadas en **Vercel Hobby**, escritas sobre interfaces estándar Web (`Request` / `Response`) para mantener portabilidad directa hacia Cloudflare Workers. Custodia `FIRMS_MAP_KEY` y `MET_USER_AGENT`, aplica validación de parámetros, gestiona fallback a MET Norway, normaliza payloads externos hacia el modelo interno y configura cabeceras de caché CDN Edge.
3. **Núcleo compartido (`shared/`):** Constantes geográficas de PBA/San Pedro, esquemas de validación **Zod** y el **motor determinístico de riesgo** (`shared/risk/`). Al ser código TypeScript puro sin dependencias del DOM ni de Node.js, se ejecuta tanto en el BFF como en el frontend y se prueba de forma aislada.

---

## 2. Diagrama de contexto (C4 — Nivel 1)

```mermaid
flowchart LR
    U["Usuario personal (PBA / San Pedro)\nMóvil PWA o Escritorio"]

    subgraph APP["AlertaClima (dev-tiempo · Vercel Hobby)"]
        PWA["Frontend PWA\nReact + Vite + TS + Workbox"]
        BFF["Proxy BFF (/api/*)\nNode.js Web Request/Response"]
    end

    OMF["Open-Meteo Forecast\napi.open-meteo.com"]
    OMAQ["Open-Meteo Air Quality (CAMS)\nair-quality-api.open-meteo.com"]
    OMG["Open-Meteo Geocoding\ngeocoding-api.open-meteo.com"]
    OMFL["Open-Meteo Flood (GloFAS v4)\nflood-api.open-meteo.com"]
    MET["MET Norway Locationforecast 2.0\napi.met.no (Fallback)"]
    FIRMS["NASA FIRMS Area API\nfirms.modaps.eosdis.nasa.gov\n(FIRMS_MAP_KEY)"]
    OFM["OpenFreeMap Styles & Vector Tiles\ntiles.openfreemap.org"]
    SMN["SAT SMN (Enlace externo oficial)\nwww.smn.gob.ar/alertas"]

    U -->|"HTTPS"| PWA
    U -.->|"Enlace directo en nueva pestaña"| SMN
    PWA -->|"GET /api/* (JSON unificado)"| BFF
    PWA -->|"Estilos liberty / dark (WebGL lazy)"| OFM

    BFF -->|"Clima primario"| OMF
    BFF -.->|"Clima fallback + User-Agent"| MET
    BFF -->|"Humo y AQI"| OMAQ
    BFF -->|"Búsqueda PBA"| OMG
    BFF -->|"Caudal 365d + 14d"| OMFL
    BFF -->|"CSV VIIRS bbox PBA"| FIRMS
```

---

## 3. Diagrama de componentes (C4 — Nivel 2)

```mermaid
flowchart TD
    subgraph FRONTEND["src/ · Frontend PWA"]
        UI_W["modules/weather\nClima actual, 48h, 7d + badge aire"]
        UI_FL["modules/flood\nRiesgo pluvial + fluvial GloFAS"]
        UI_WF["modules/wildfire\n30-30-30, focos VIIRS, detalle humo"]
        UI_AL["modules/alerts\nAvisos estimados + link SAT SMN"]
        UI_MAP["modules/map (Lazy)\nMapLibre GL JS + capas"]
        UI_GEO["modules/geolocation\nBuscador PBA, favoritos, GPS opt-in"]
        UI_SET["modules/settings\nTema, unidades, fuentes/licencias"]
        SVC["services/\nCliente HTTP BFF + caché offline localStorage"]
    end

    subgraph SHARED["shared/ · Código Isomórfico Puro"]
        CONST["constants/\nSan Pedro, BBOX PBA, umbrales"]
        SCHEMAS["schemas/\nContratos Zod unificados"]
        RISK["risk/\nfloodRisk, wildfireRisk, estimatedAlerts"]
    end

    subgraph BACKEND["api/ · Proxy BFF"]
        LIB["_lib/\nhttpClient, headers, env, errors, logger\nadapters/ (Open-Meteo, MET Norway, FIRMS)"]
        EP_W["weather/\nGET /api/weather\nGET /api/weather/air-quality"]
        EP_FL["flood/\nGET /api/flood"]
        EP_WF["wildfire/\nGET /api/wildfire\nGET /api/wildfire/hotspots"]
        EP_GEO["geocode/\nGET /api/geocode"]
        EP_HP["health/\nGET /api/health"]
    end

    UI_W & UI_FL & UI_WF & UI_AL & UI_GEO --> SVC
    UI_MAP --> SVC
    UI_SET --> SVC
    SVC -->|"Fetch /api/*"| EP_W & EP_FL & EP_WF & EP_GEO

    UI_FL & UI_WF & UI_AL --> RISK
    SVC --> SCHEMAS
    EP_W & EP_FL & EP_WF & EP_GEO & EP_HP --> LIB
    EP_W & EP_FL & EP_WF & EP_GEO --> SCHEMAS
    EP_FL & EP_WF & EP_W --> RISK
    RISK --> CONST
```

---

## 4. Diagrama de secuencia: flujo de consulta, caché y fallback MET Norway

```mermaid
sequenceDiagram
    actor User as Usuario (San Pedro)
    participant PWA as Frontend PWA + Cache Local
    participant CDN as Vercel Edge CDN
    participant BFF as BFF (/api/weather)
    participant OM as Open-Meteo Forecast
    participant MET as MET Norway (/compact)

    User->>PWA: Abre AlertaClima
    PWA->>PWA: Lee último snapshot local (si existe) para render instantáneo
    PWA->>CDN: GET /api/weather?lat=-33.68&lon=-59.67 (redondeado a 2 decimales)

    alt Cache HIT fresco en Vercel Edge (<= 15 min)
        CDN-->>PWA: 200 OK (JSON WeatherSnapshot, Age < 900s)
    else Cache MISS o expirado
        CDN->>BFF: Reenvía solicitud
        BFF->>BFF: Valida lat/lon con Zod y redondea a 2 decimales
        BFF->>OM: GET /v1/forecast (timeout 6s, hasta 2 reintentos en 5xx/red)

        alt Open-Meteo responde 200 OK
            OM-->>BFF: JSON horario/diario/actual (past_days=7, forecast_days=7)
            BFF->>BFF: Normaliza + valida Zod + genera avisos estimados
            BFF-->>CDN: 200 OK + Cache-Control: public, max-age=0, s-maxage=900, stale-while-revalidate=1800
            CDN-->>PWA: 200 OK (status: "ok")
        else Open-Meteo falla (5xx / 429 / timeout)
            OM--xBFF: Error o timeout
            BFF->>MET: GET /compact?lat=-33.68&lon=-59.67 (Header User-Agent: MET_USER_AGENT)
            alt MET Norway responde 200 OK
                MET-->>BFF: GeoJSON compact
                BFF->>BFF: Normaliza (m/s -> km/h), marca isFallback=true, status="degraded"
                BFF-->>CDN: 200 OK + Cache-Control: public, max-age=0, s-maxage=900, stale-while-revalidate=1800
                CDN-->>PWA: 200 OK (status: "degraded", fuente MET Norway)
            else Ambos fallan
                MET--xBFF: Error
                BFF-->>CDN: 503 TypedApiError (UPSTREAM_UNAVAILABLE, Cache-Control: no-store)
                CDN-->>PWA: 503 (o stale-while-revalidate si existía en Edge)
                PWA->>PWA: Mantiene snapshot local con insignia "Datos guardados"
            end
        end
    end

    PWA->>PWA: Guarda snapshot actualizado en localStorage + renderiza UI con timestamp UTC-3
```

---

## 5. Estrategia de caché de doble capa y ahorro de cuotas

Alineada estrictamente con `ADR-002` y `docs/fuentes.md`:

### 5.1 Capa 1: Vercel Edge CDN (compartida vía `Cache-Control`)

| Endpoint BFF | Datos cubiertos | Normalización de clave | `Cache-Control` exacto | Motivo técnico |
| :--- | :--- | :--- | :--- | :--- |
| `GET /api/weather` | Clima actual, horario 48 h, diario 7 d, acumulados lluvia y `airQuality` embebido en paralelo (degradación independiente) | `lat`/`lon` redondeados a **2 decimales** (~1,1 km) | `public, max-age=0, s-maxage=900, stale-while-revalidate=1800` | 15 min fresco / 30 min respaldo en CDN con revalidación inmediata del navegador (`max-age=0`); protege cuota de Open-Meteo. |
| `GET /api/weather/air-quality` | Humo y calidad del aire CAMS (`pm2_5`, `pm10`, `co`, `us_aqi`, `european_aqi`) dedicado | `lat`/`lon` redondeados a **2 decimales** | `public, max-age=0, s-maxage=1800, stale-while-revalidate=3600` | CAMS global (~45 km) actualiza a escala horaria; 30 min fresco / 60 min respaldo en CDN. |
| `GET /api/flood` | Altura real INA/PNA (solo en corredor Paraná–Delta `<= 60 km`), factor sudestada, topología local, serie GloFAS v4 (5 años + 14 d) y lluvia (fallback MET Norway) | `lat`/`lon` redondeados a **2 decimales** | `public, max-age=0, s-maxage=1800, stale-while-revalidate=7200` (corredor con INA) / `10800`/`43200` (interior PBA o solo GloFAS) | 30 min fresco / 2 h SWR en CDN cuando hay hidrometría real; en interior PBA omite INA por completo y cachea 3 h / 12 h SWR. |
| `GET /api/hydrology/stations` | Corredor hidrométrico Paraná Inferior y Delta (11 puertos PNA + 5 telemétricas `sat2` vía INA SIyAH WFS + fallback `/a5`) | Sin `lat`/`lon` obligatorios (default San Pedro) | `public, max-age=0, s-maxage=1800, stale-while-revalidate=7200` (`no-store` si circuito abierto o deshabilitado) | Protege al INA (≤ 2 req/h reales) con *circuit breaker* 5 min y *feature flag* `HYDROLOGY_INA_ENABLED`. |
| `GET /api/wildfire/hotspots` | Focos activos NASA FIRMS (`VIIRS_SNPP_NRT` + `VIIRS_NOAA20_NRT`) + GeoJSON para toda PBA | **Sin `lat`/`lon`**: bbox único provincial `-63.5,-41.1,-56.6,-33.1` + `days` (`1` o `2`) | `public, max-age=0, s-maxage=1200, stale-while-revalidate=7200` (`no-store` si `configStatus: "MISSING_CONFIG"`) | Un único feed provincial cacheado 20 min / 2 h en CDN sirve a cualquier localidad de PBA y al mapa sin gastar transacciones extra de FIRMS. |
| `GET /api/wildfire` | Snapshot combinado de incendios/humo + `configStatus` para una localidad (consume feed provincial PBA) | `lat`/`lon` redondeados a **2 decimales** (default San Pedro) + `days` | `public, max-age=0, s-maxage=1200, stale-while-revalidate=7200` (`no-store` si degradado: `MISSING_CONFIG` o fallo FIRMS) | Misma frescura de 20 min alineada con pasadas VIIRS NRT; `no-store` en degradación evita envenenar el Edge CDN. |
| `GET /api/geocode` | Búsqueda de localidades AR priorizando PBA/CABA | `q` normalizada (trim, minúsculas, sin espacios duplicados) | `public, max-age=0, s-maxage=86400` | Los nombres y coordenadas de ciudades prácticamente no cambian; 24 h en CDN. |
| `GET /api/health` | Diagnóstico liviano sin secretos (`status`, `version`, `firmsConfigured`, `metUserAgentConfigured`) | Sin parámetros | `no-store` | Permite verificar configuración del BFF post-despliegue sin exponer claves ni cachear estado. |

> **Regla sobre errores:** Ninguna respuesta HTTP `4xx` o `5xx` del BFF debe cachearse en CDN; todas las respuestas de error emiten `Cache-Control: no-store`.

### 5.2 Capa 2: Cliente PWA (`Workbox` + `localStorage`)

1. **Shell de la aplicación (Service Worker / Workbox):** Estrategia *Precache* sin duplicados (`15` entradas únicas, `~431 KiB`, `includeManifestIcons: false`) para HTML, JS/CSS principales, `MapView` (tabla offline), manifiesto (`orientation: 'any'`) e iconos PWA generados por `vite-plugin-pwa`, con ciclo `registerType: 'prompt'` (banner controlado *"Actualizar ahora"* y recuperación única anti-bucle en `vite:preloadError`) y *runtime caching* `NetworkFirst` (`alertaclima-api-v2`, `fetchOptions: { cache: 'no-cache' }`, `networkTimeoutSeconds: 9`) para `/api/*`. Excluye explícitamente `maplibre-*.js` y `maplibre-*.css` del precaché inicial para no penalizar el arranque móvil; `MapView` importa `maplibre-gl` dinámicamente solo cuando hay conectividad.
2. **Snapshots de dominio (`localStorage` con versionado de esquema `alertaclima:v1:*`):**
   - Guarda por cada clave de ubicación (`lat2,lon2`) el último `WeatherSnapshot`, `AirQualitySnapshot`, `FloodRiskSnapshot` y `WildfireSnapshot` con su timestamp `savedAt`.
   - En modo online: patrón *stale-while-revalidate* en cliente (muestra último dato local si tiene menos de 2 h mientras busca en paralelo el dato fresco, señalizando discretamente la actualización).
   - En modo offline: muestra el último dato persistido independientemente de su antigüedad, acompañado de un banner visible con fecha y hora exacta en UTC-3.
   - Límite de retención: máximo 10 ubicaciones en caché (LRU) para mantener bajo uso de almacenamiento local (< 500 KB).
3. **Teselas vectoriales OpenFreeMap:** No se realiza precarga ni descarga masiva offline para respetar estrictamente las políticas de uso comunitarias (`ADR-003` y `docs/fuentes.md`).

---

## 6. Diagrama de despliegue (Vercel Hobby) y ruta de migración a Cloudflare

```mermaid
flowchart TB
    DEV["Desarrollador\nVS Code / Antigravity"] -->|"git push / PR"| GH["GitHub Repository\n+ GitHub Actions CI\n(lint, typecheck, unit, build)"]
    GH -->|"Deploy automático Preview / Prod"| VERCEL_SG

    subgraph VERCEL_SG["Vercel Hobby (Despliegue Unificado · USD 0)"]
        STATIC["Static Assets CDN\n(dist/ · PWA React + Vite)"]
        EDGE["Vercel Edge Cache\n(s-maxage + SWR)"]
        FN["Serverless Functions (Node.js)\n/api/weather, /api/weather/air-quality,\n/api/flood, /api/wildfire, /api/wildfire/hotspots,\n/api/geocode, /api/health"]
        ENV["Environment Variables\nFIRMS_MAP_KEY, MET_USER_AGENT"]
    end

    STATIC --> USER["Navegador / PWA Instalada"]
    EDGE --> FN
    ENV -.->|"Solo runtime servidor"| FN
```

### Portabilidad planificada hacia Cloudflare Pages + Workers (`ADR-002`)
Para evitar acoplamiento propietario con Vercel:
- Cada endpoint en `api/` expone la firma estándar Web `export async function GET(request: Request): Promise<Response>` (soportada nativamente por Vercel Functions y por Cloudflare Pages Functions con un adaptador mínimo de 5 líneas `onRequestGet(context)`).
- La lectura de variables de entorno se centraliza en `api/_lib/env.ts` (acepta `process.env` en Node.js/Vercel o el objeto `env` inyectado por Cloudflare Workers).
- La red usa únicamente `fetch`, `URL`, `Headers`, `Request` y `Response` estándar de Web Fetch API (sin módulos nativos exclusivos de Node como `fs` o `http`).
- **Condición de migración:** Si en el futuro el proyecto pasara a uso público/comercial o requiriera KV global persistente, se traslada `dist/` a Cloudflare Pages y `api/` a Cloudflare Workers, optimizando el parseo CSV de FIRMS en streaming para permanecer holgadamente debajo del techo de CPU del plan Free (10 ms/req según `docs/fuentes.md`).

---

## 7. Estructura de directorios y reglas de dependencia

```text
dev-tiempo/
├── src/        -> Puede importar de `src/` y `shared/`. PROHIBIDO importar de `api/`.
├── api/        -> Puede importar de `api/_lib/` y `shared/`. PROHIBIDO importar de `src/`.
├── shared/     -> Código TypeScript puro (solo Zod y stdlib). PROHIBIDO importar de `src/` o `api/`.
└── tests/      -> Puede importar de `shared/`, `api/` y `src/` según tipo de test.
```

Esta separación unidireccional impide que código de servidor o secretos se filtren al bundle del navegador y asegura que la lógica de riesgo en `shared/risk/` produzca exactamente los mismos resultados en BFF, frontend y tests unitarios.
