# Changelog

Todos los cambios relevantes de **dev-tiempo (AlertaClima)** se documentan en este archivo siguiendo el formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

---

## [0.4.0] - 2026-12-29 (Iteración 2 — Hotfixes 2A + Hidrometría Real Paraná 2B)

### Corregido y Optimizado (Iteración 2A)
- **Calibración hidrológica y de incendios:** Ampliación de la línea base climatológica de GloFAS v4 de 1 año a **5 años** (`1825` d), corrección de off-by-one en ventana pico 7 días, tope preventivo `Alto (74)` para caudal modelado en descenso sin escala real, evaluación **co-ocurrente por hora** de la Regla 30-30-30 en `api/wildfire/index.ts` (evitando mezclar temperatura seca diurna con viento de frente de lluvia posterior) y aplicación del bono compuesto `+0,15 × secundario` solo cuando el secundario es `>= 25` (`Moderado`).
- **Avisos estimados (`shared/risk/estimatedAlerts.ts`):** Ventana estricta de 24 h para ráfagas horarias (eliminando lectura fuera de rango de `daily[1]`), fusión de ráfagas moderadas (`60–79 km/h`) dentro del aviso de tormenta eléctrica (`WMO 95–99`), deduplicación entre incendio y humo puro (`air_quality`) y separación de `heatVeryHighApparentC` (`43 °C`).
- **Encabezado *sticky* sin solapamiento (`src/App.tsx`, `src/styles/global.css`):** Eliminación del *stacking context* residual de `.main-nav` (`z-index: 45` activo en flex item con `position: static`) integrando ubicación, pestañas y acciones en una sola barra *sticky* compacta de `~60 px` en escritorio (`>= 768 px`), `scroll-padding-top` (WCAG 2.4.11) e `isolation: isolate` en `.map-container-wrap`.
- **Rendimiento móvil (TBT y bundle inicial):** Eliminación de Zod v4 `jitless` del bundle cliente (reemplazado por guardas estructurales livianas para respuestas same-origin ya validadas por Zod en el BFF), caché L1 en RAM en `storage.ts`, eliminación de `geojson` duplicado en `WildfireSnapshot`, `React.lazy()` en vistas secundarias/modal, render inicial 24 h con expansión a 48 h, `content-visibility: auto` y `scheduler.yield()`/`startTransition`, reduciendo `index.js` un **58,5 %** (`23,13 kB` gzip; JS inicial total `< 95 kB` gzip).

### Agregado (Iteración 2B — Hidrometría Real del Río Paraná y Modelo Hidrológico v2)
- **Hidrometría real INA SIyAH + SRE (`ADR-006`):** Nuevo adaptador `api/_lib/adapters/inaHydrology.ts` sobre WFS `public2:ultimas_alturas_con_timeseries` filtrado por `CQL_FILTER` (11 puertos del corredor Diamante–Rosario–Ramallo–San Pedro–Baradero–Zárate–Campana–Ibicuy + 4 telemétricas horarias `sat2`), fallback puntual `/a5/obs/puntual/series/38/observaciones`, *circuit breaker* (`api/_lib/circuitBreaker.ts`), *feature flag* `HYDROLOGY_INA_ENABLED`, `INA_TIMEOUT_MS` y endpoint compartido `GET /api/hydrology/stations` (`s-maxage=1800, stale-while-revalidate=7200`).
- **Modelo Hidrológico v2 (`ADR-007`):** Prioridad a altura real en metros vs. cotas oficiales de alerta/evacuación (`3,40 / 3,60 m` en San Pedro), bono de propagación de onda aguas arriba, **factor sudestada** (viento sostenido sector ESE–S `110°–195°`), **zonificación topológica** (casco urbano sobre barranca vs. costanera/puerto vs. islas del Delta) y degradación automática a GloFAS v4.
- **UI y Mapa:** `FloodCard` y `FloodDetail` con altura real, barra de cotas, aviso de sudestada, impacto topológico, tabla del corredor y enlaces directos a INA y Prefectura Naval (PNA); nueva capa conmutable **"Estaciones INA/PNA"** en `MapView` con popups DOM seguros y tabla accesible offline.
- **Documentación:** Registro en `docs/fuentes.md`, nuevos `ADR-006` y `ADR-007`, actualización de `.env.example` y sincronización documental.

---

## [0.3.0] - 2026-12-29 (Fase 3 y Fase 4 — MVP Verificado)

### Agregado (Fase 3 — Base del MVP, BFF, PWA, Pruebas y CI)
- **Tooling y calidad:** `package.json`, `tsconfig.json` (`strict: true`, aliases `@/*` y `@shared/*`), Vite + React + TypeScript, `vercel.json`, ESLint (TS + React Hooks + jsx-a11y + reglas de frontera entre capas), Prettier, Vitest, Playwright, Husky, lint-staged y Commitlint.
- **Núcleo compartido (`shared/`):** Constantes geográficas PBA/San Pedro, TTLs de caché, umbrales de riesgo, códigos WMO, contratos Zod unificados (`WeatherSnapshot`, `AirQualitySnapshot`, `FloodRiskSnapshot`, `WildfireSnapshot` con GeoJSON y `configStatus`, `AlertItem`, `LocationItem`, `DataAttribution`, `RiskAssessment`, `TypedApiError`) y motor determinístico (`floodRisk`, `wildfireRisk`, `estimatedAlerts`, `firmsCsv`, `geo`, `units`, `datetime`).
- **Proxy BFF portable (`api/`):** Cliente HTTP resiliente (`AbortController` timeout configurable con default `6000 ms`, hasta 2 reintentos con backoff + jitter en `5xx`/red, respeto de `429`/`Retry-After`), cabeceras de seguridad/CORS/`Cache-Control`, endpoints `/api/weather`, `/api/weather/air-quality`, `/api/flood`, `/api/wildfire`, `/api/wildfire/hotspots`, `/api/geocode` y `/api/health`, fallback automático Open-Meteo -> MET Norway y degradación tipada `MISSING_CONFIG` si falta `FIRMS_MAP_KEY`.
- **Arranque local sin fricción:** Middleware de Vite dev y preview en `vite.config.ts` para servir frontend + `/api/*` directamente con `npm run dev` y `npm run preview` (con cabeceras CSP de `vercel.json`).
- **Frontend PWA y Mapa (`src/`):** Módulos `weather` (con badge compacto de aire/humo), `flood`, `wildfire`, `alerts` (con enlace directo al SAT del SMN), `geolocation` (modal `<dialog>`, buscador PBA, favoritos y GPS opt-in), `settings` (tema claro/oscuro/sistema, unidades, atribuciones y borrado local Ley 25.326), mapa diferido con importación dinámica de MapLibre GL JS + OpenFreeMap (`liberty`/`dark`) y vista alternativa en tabla accesible, iconos PWA válidos y Service Worker (`vite-plugin-pwa`).
- **Testing y CI:** Suite Vitest + Playwright E2E y pipeline gratuito en `.github/workflows/ci.yml`.

### Corregido y Verificado (Fase 4 — Verificación Integral, Seguridad y Rendimiento)
- **Cobertura crítica del BFF:** Ampliación de la suite Vitest a **64 pruebas** (7 archivos; 98,31 % líneas globales, 99,79 % líneas en `shared/risk/`, 95,50 % en `api/_lib/` y 97,34 % en `api/_lib/adapters/`), cubriendo timeouts (`504`), `429` con `Retry-After` numérico y HTTP-date, fallback MET Norway, payloads malformados (`502`), CORS y sanitización de errores.
- **Seguridad y CSP:** Actualización a `zod@^4.6.7` resolviendo `GHSA-mrhx-c7xc-m3w5` (**0 vulnerabilidades en producción** en `npm audit --omit=dev`), `z.config({ jitless: true })` para **0 violaciones CSP `eval`**, rechazo estricto HTTP `400` ante coordenadas parciales en `/api/wildfire`, sanitización de errores `500` y endurecimiento de CSP en `vercel.json` (`child-src 'self' blob:`, `img-src ... https://tiles.openfreemap.org`, `object-src 'none'`).
- **Rendimiento y Accesibilidad (Lighthouse):** Corrección de WCAG 2.5.3 (`label-content-name-mismatch`) y anidamiento semántico en tarjetas (100/100 en Accessibility y Best Practices con 0 hallazgos), caché de formateadores `Intl.DateTimeFormat`/`Intl.NumberFormat`, skeletons responsivos que redujeron el CLS móvil un 98,8 % (`0,731 -> 0,009`), registro de Service Worker post-`load` y exclusión de `maplibre-*` del precaché Workbox (-70 %, de `1.573 KiB` a `473 KiB`), logrando **LCP 0,9 s en 4G** y **Performance Desktop 92**.
- **Documentación y entregable final:** Sincronización de `docs/01`, `03`, `04`, `05`, `08`, `10`, `README.md` y `.env.example`, y emisión de [`docs/informe-de-verificacion.md`](docs/informe-de-verificacion.md).

---

## [0.2.0] - 2026-12-29 (Fase 2 — Documentación y Scaffolding)

### Agregado
- Estructura completa del repositorio unificado (`src/`, `api/`, `shared/`, `tests/`, `public/icons/`, `.github/workflows/`) con `.gitkeep` en carpetas reservadas para Fase 3.
- Configuración de desarrollo en `.vscode/` (`settings.json`, `extensions.json`, `launch.json`), `.env.example` documentado y `.gitignore`.
- Documentación técnica completa en `docs/00-vision-y-alcance.md` a `docs/12-accesibilidad-e-i18n.md`, cubriendo visión, requisitos y 7 casos borde, historias de usuario MoSCoW, arquitectura con diagramas Mermaid y caché de doble capa, APIs y ejemplos reales verificados, modelo de datos TypeScript + Zod, diseño UX/UI con paleta WCAG AA verificada, lógica determinística de riesgo, seguridad y privacidad (Ley 25.326 / GDPR), estrategia de testing, DevOps en Vercel Hobby, roadmap y accesibilidad/i18n `es-AR`.
- Verificaciones complementarias en `docs/fuentes.md` mediante consultas `GET` reales sobre Open-Meteo (Forecast, Air Quality, Geocoding y Flood 365 d + 14 d para San Pedro), OpenFreeMap TileJSON, códigos VIIRS `l`/`n`/`h` de NASA FIRMS y puntos de corte PM2.5 EPA 2024.
- Archivos raíz del repositorio: `AGENTS.md`, `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md` y `LICENSE` (MIT).

---

## [0.1.0] - 2026-12-28 (Fase 0 y Fase 1 — Planificación, Investigación y ADRs)

### Agregado
- Definición de alcance personal para Provincia de Buenos Aires (San Pedro como ubicación inicial, bbox PBA + Delta del Paraná `-63.5,-41.1,-56.6,-33.1`, presupuesto estricto USD 0).
- Registro de fuentes técnicas verificadas en `docs/fuentes.md`.
- Decisiones arquitectónicas aprobadas: `ADR-001` a `ADR-005` en `docs/adr/`.
