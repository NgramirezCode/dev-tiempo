# Changelog

Todos los cambios relevantes de **dev-tiempo (AlertaClima)** se documentan en este archivo siguiendo el formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

---

## [0.4.3] - 2026-12-30 (Endurecimiento Integral — Bloque A1–A5: Responsive Móvil, Blindaje BFF, PWA, Calibración PBA y QA)

### Corregido
- **Responsive móvil, accesibilidad y corredor colapsable (A1 — `AUD-01..06`, `AUD-29`, `AUD-36..38`):**
  - Eliminada la trampa de scroll vertical anidado en `.table-wrapper-corridor` (`max-height` removido en móvil); en viewports `< 640 px` el corredor Paraná se colapsa a 4 estaciones prioritarias (estación local arriba + críticas/cercanas) con botón accesible *"Ver las 11 estaciones del corredor"* (`aria-expanded`, `aria-controls`, `>= 44 px`).
  - Corregido `.data-table caption` (`display: block; width: 100%`), `flex-shrink: 0` en iconos del header, targets táctiles `>= 44×44 px` en botones/enlaces interactivos, encabezados `<h2>` en modales (único `<h1>` por vista), combobox ARIA completo (`role="combobox"`, `aria-activedescendant`, navegación por flechas y `Enter`), contraste de bordes `>= 3:1` (`--border-strong` y `--risk-low-border`), eliminación de `(UTC-3)` duplicado en celdas tabulares, foco programático en `<h1>` al cambiar de pestaña, tabla accesible `<details>` bajo el gráfico SVG GloFAS y popups de MapLibre con tokens claro/oscuro.
- **Blindaje de adaptadores BFF y caché degradada (A2 — `AUD-07..11`, `AUD-23`, `AUD-26`, `AUD-27`):**
  - Reemplazado `z.coerce.number()` en `api/_lib/adapters/inaHydrology.ts` por preprocesamiento numérico estricto que convierte `""`/espacios/`null` en `null` (evitando falsas cotas `0 m` y falsas alertas de evacuación).
  - En `/api/wildfire` degradado (`firmsAvailable === false` o `MISSING_CONFIG`), emisión estricta de `Cache-Control: no-store` para no envenenar el Edge CDN.
  - Refuerzos en MET Norway (`next_6_hours` precipitación, `Expires`/`If-Modified-Since`/`304`, `isDay` nocturno y paso más cercano), Open-Meteo Forecast (acotado `[0..100]`/`[0..360)`), Air Quality (`currentHourIdx`), NASA FIRMS CSV (límite `5 MB` / `15.000` filas, cabecera estricta, truncado seguro `<= 32` chars), fallback MET Norway en `/api/flood` y respaldo INA `/a5` por estación cercana `<= 35 km` sin resetear el *circuit breaker* WFS. Se mantienen operativos `/api/hydrology/stations` y `/api/wildfire/hotspots` (`8/12` funciones en Vercel Hobby) con imports ESM relativos `.js` verificados bajo `NodeNext`.
- **Race conditions cliente, persistencia y ciclo PWA (A3 — `AUD-13`, `AUD-14`, `AUD-25`, `AUD-28`, `AUD-34`, `AUD-35`):**
  - `AbortController` por dominio/solicitud + limpieza atómica de estado al cambiar de ciudad; el cambio `24 h / 48 h` en mapa consulta únicamente `/api/wildfire` (1 petición).
  - `storage.ts` valida estructuralmente snapshots cacheados, aplica evicción LRU ante `QuotaExceededError`, barre claves huérfanas `alertaclima:*`, persiste `lastLocation` no favorita y expone `resetAll()`.
  - `ErrorBoundary` agrega botón *"Recargar aplicación"*; `MapView` mantiene nombre actualizado en popups y auto-recentra al cambiar localidad.
  - PWA migrada a `registerType: 'prompt'` con banner limpio de actualización disponible, recuperación única anti-bucle en `vite:preloadError`, precaché Workbox sin duplicados (`15` entradas únicas, `~431 KiB`), `networkTimeoutSeconds: 9` y `orientation: 'any'`.
- **Aislamiento interior PBA, calibración pluvial/INA obsoleto y copy (A4 — `AUD-15..21`, `AUD-30`, `AUD-31`):**
  - Localidades del interior de PBA (`Pergamino`, `Tandil`, `Bahía Blanca`, `La Plata`, `> 60 km` del corredor Paraná) quedan 100 % aisladas del corredor Paraná, de San Pedro y de menciones a "Ruta 9" (0 llamadas INA en `/api/flood`, `Cache-Control: s-maxage=10800`, avisos `est-flood` hacia SAT SMN).
  - Cuando domina lo pluvial extremo (p. ej. `110 mm`) con río bajo, el título, factor principal y zonificación reflejan riesgo **pluvial/urbano** y no costanera/islas.
  - Si INA reporta `isStale: true` (`> 24 h`), se marca `status: 'degraded'` con factor explícito `hydrology-station-stale` y aviso en UI sin mezclar la altura obsoleta con GloFAS.
  - En `wildfireRisk` y `estimatedAlerts`: supresión de `currentCandidate` húmedo, `rule303030.evaluatedAt`, corrección de `dryDays=0` con `< 5 mm` en 7 d, tope `<= 35` para focos exclusivamente `low`, ventana estricta `current + next24h`, filtrado de factores `impact !== 'low'`, soporte completo de `°F`/`m/s`, normalización de `-0,0`, rechazo de fechas inexistentes (`2026-02-30`), badge violeta `.risk-low_water` para *Aguas bajas*, CTA *"Ver todos los avisos (N)"* en `AlertsPanel` compacto y lenguaje claro en `es-AR` sin jerga interna.

### Pruebas y Seguridad (A5 — `AUD-22`, `AUD-32`, `AUD-33`)
- **Cobertura ampliada (`vitest.config.ts`):** Inclusión efectiva de todos los handlers `api/**/index.ts` y `src/services/**/*.ts` con gates de cobertura activos (`shared/risk` `98,97 %` líneas, `src/services` `93,39 %` líneas, `api/` `>= 80 %`).
- **Actualización de `devDependencies`:** Actualizados `vite@6.4.6`, `vitest@5.1.2`, `@vitest/coverage-v8@5.1.2` y `jsdom@27.4.0`, resolviendo las 2 vulnerabilidades críticas (`tinypool`), 2 altas (`parse5`/`jsdom`) y 3 moderadas (`@vitest/mocker`/`test-exclude`); `npm audit --omit=dev` permanece en **0 vulnerabilidades** (con gate agregado en CI). Las 4 moderadas restantes corresponden a `workbox-build@7.4.1 -> glob@11 -> minimatch@10` en tiempo de build (bloqueo upstream de major sin parche compatible aún en `workbox-build`; degradar con `npm audit fix` regresionaría a `workbox-build@7.3.0` y `glob@7`).
- **Nuevas suites E2E Playwright (`10/10` en verde):** `tests/e2e/mobile-responsive.spec.ts` (`320×568` 100 % y 125 %, `360×800`, `844×390`, `<caption>`, `0` overflow, targets `>= 44 px`, cambio rápido de ciudad y toggle `24 h/48 h` aislado) y `tests/e2e/pwa-offline.spec.ts` (registro real de Service Worker Workbox y recarga 100 % offline).

---

## [0.4.2] - 2026-12-29 (Parche de pulido — Catálogo PNA, Gráfico GloFAS, Enlaces Hidrológicos y Mapa)

### Corregido
- **Catálogo hidrométrico PNA sin duplicados (`shared/constants/hydrology.ts`, `docs/fuentes.md`):**
  - Verificación directa en navegador contra `https://contenidosweb.prefecturanaval.gob.ar/alturas/`: corregido `externalPortId` de **Diamante (`ina-31`)** a **`"250"`** (eliminando la duplicación con Victoria `"260"`) y **Ibicuy (`ina-45`)** a **`"400"`** (confirmado en Prefectura Ibicuy; `"370"` no tiene puerto asignado). Todos los 11 puertos del corredor tienen ahora IDs PNA únicos y verificados (`externalPortId: string | null`).
- **Gráfico SVG GloFAS sin solapamiento en píldora `p90` (`src/modules/flood/FloodDetail.tsx`, `src/styles/global.css`):**
  - Reservado margen derecho dedicado en el `viewBox` del SVG (`chartRightPad = 44`) para ubicar la píldora `p90` completamente fuera del área de barras (sin pisar las últimas barras de pronóstico `10/01`–`11/01`), con fondo opaco y contraste WCAG AA/AAA (`--risk-high-bg`/`--risk-high-fg`/`--risk-high-border`).
  - Corregida la especificidad/cascada CSS de `.data-table.stations-table` para que en móvil (`< 580 px`) las filas del corredor hidrométrico muestren etiquetas hidrológicas (`Altura`, `Var. 24 h`, `Alerta / Evac.`, `Estado`, `Lectura (UTC-3)`) en lugar de heredar las etiquetas de focos FIRMS.
- **Enlaces oficiales por dominio en avisos estimados (`shared/schemas/alerts.ts`, `shared/risk/estimatedAlerts.ts`, `src/modules/alerts/AlertsPanel.tsx`):**
  - Los avisos hidrológicos/ribereños (`est-flood-*`) exponen enlaces directos oficiales a **Prefectura Naval Argentina (PNA)** e **INA SIyAH** (`rel="noopener noreferrer"`), mientras los avisos meteorológicos, de incendios y calidad del aire mantienen el enlace al **SAT del SMN**.
- **Prioridad de onda de crecida y color accesible de `Aguas bajas` (`shared/risk/floodRisk.ts`, `src/modules/map/MapView.tsx`, `src/styles/tokens.css`, `src/styles/global.css`):**
  - Ordenamiento de los puertos aguas arriba en `computeGaugeSubIndex` por severidad primero (`evacuation` antes que `alert`, luego proximidad/orden del corredor), asegurando que puertos en **Evacuación** (`Victoria`, `Diamante`) se muestren siempre primero antes de `+N más`.
  - Diferenciación cromática de **`Aguas bajas`** en mapa (íconos HiDPI + leyenda + tokens CSS) mediante violeta/índigo accesible (`#6D28D9` en modo claro / `#8B5CF6` en modo oscuro), inequívocamente separado del naranja de **`Alerta`** (`#EA580C`).

### Pruebas
- Ampliación de pruebas unitarias, de contrato, UI (Testing Library/jsdom) y E2E (Playwright): invariantes de unicidad y correlatividad del catálogo hidrológico, ordenamiento por severidad de onda de crecida, contrato y render de enlaces PNA/INA vs. SMN, verificación geométrica/bounding-box sin solapamiento entre `p90` y barras del SVG GloFAS, y validación de los 4 colores diferenciados de estación en la leyenda de `MapView` (claro y oscuro).

---

## [0.4.1] - 2026-12-29 (Parche de auditoría en producción — Mapa, Cotas, Consistencia UI, Caché HTTP y Victoria)

### Corregido
- **Mapa interactivo (`src/modules/map/MapView.tsx`, `src/components/AttributionFooter.tsx`):**
  - Diferenciación inequívoca entre **focos VIIRS** (círculos), **estaciones INA/PNA** (íconos programáticos HiDPI cuadrados con doble borde y ondas de agua, diferenciados por estado `Normal`, `Aguas bajas`, `Alerta` y `Evacuación`) y **pin de ubicación actual** (pin tipo gota independiente de la escala de fuego), evitando que una estación en `Alerta` o la ubicación activa parezcan un foco FIRMS.
  - Leyenda del mapa agrupada con símbolos coincidentes 1:1 y los 4 estados de estación.
  - Atribución obligatoria de **INA SIyAH (Red PNA / SAT2)** siempre visible en el pie del mapa cuando la capa de estaciones, el resumen hidrológico o la tabla están visibles, con enlaces individuales por fuente.
- **Barra de cotas y detalle hidrológico (`src/modules/flood/FloodDetail.tsx`, `src/styles/global.css`):**
  - Etiquetas `Alerta` (carril superior) y `Evac.` (carril inferior) ancladas con precisión porcentual y conector vertical a sus marcas reales sobre la barra, sin solapamiento en móvil (`320–390 px`) y sin quedar jamás a la izquierda de una barra verde en estado `Normal`.
  - Encabezados alineados en las 3 tarjetas de zonificación topográfica (`flex-wrap: nowrap`, `flex-shrink: 0` en `RiskBadge` y alineación por filas con CSS `subgrid`).
  - Mayor altura visible en la tabla del corredor Paraná–Delta (`.table-wrapper-corridor`) y resaltado nítido con borde lateral e insignia `Local` en la fila primaria (San Pedro).
  - Etiquetas mínimas de escala Y (`0`, `p90`, máximo `m³/s`) y fechas X (`dd/mm` + divisor observado/pronóstico) en el gráfico SVG GloFAS.
- **Consistencia Portada/Detalle y copy (`FloodCard.tsx`, `WildfireCard.tsx`, `WeatherOverview.tsx`, `WildfireDetail.tsx`, `shared/risk/floodRisk.ts`):**
  - `FloodCard` expone el desglose fiel de las 3 zonas (`Barranca · Costanera · Islas`) sin ocultar `Islas: Alto` bajo `Moderado`.
  - `WildfireCard` incorpora `Puntaje estimado: XX/100` (simétrico con `FloodCard`) y reemplaza `(0 conf.)` por `(0 alta/nom.)`.
  - `WeatherOverview` ajusta dinámicamente el encabezado (`Próximas 24 horas (UTC-3)` / `Próximas 48 horas (UTC-3)`) según el estado de `Ver 48 h`.
  - `WildfireDetail` aclara explícitamente que los valores de la Regla 30-30-30 corresponden a la hora pico más desfavorable evaluada en 24 h.
  - `shared/risk/floodRisk.ts` añade `+N más` al factor de onda de crecida cuando hay más de 3 puertos aguas arriba en alerta/evacuación para coincidir con el conteo total.
- **Caché HTTP post-deploy (`api/_lib/headers.ts`, `vite.config.ts`):**
  - Inclusión de `max-age=0` junto a `s-maxage` en todos los endpoints cacheables `/api/*` y `fetchOptions: { cache: 'no-cache' }` + `cacheName: 'alertaclima-api-v2'` en Workbox `NetworkFirst` para impedir que el navegador sirva payloads de versiones previas tras un deploy manteniendo intacta la caché CDN Edge.
- **Verificación puntual Puerto Victoria (`shared/constants/hydrology.ts`, `api/_lib/adapters/inaHydrology.ts`, `docs/fuentes.md`):**
  - Contrastado en navegador contra Prefectura Naval Argentina (`id=260`: Alerta `4,60 m` / Evacuación `4,90 m`, estado `EVACUACION CRECE` con `5,39 m`) e INA SIyAH (`series_id 32` diaria `5,36 m` vs. `sat2 29438` horaria `5,41 m`, ambas con `nivel_de_evacuacion: 5,90 m`).
  - Se integra la telemétrica horaria `sat2` (`unid 5894` / `series_id 29438`, `cero_ign 1,536 m`) priorizando la cota oficial conservadora de PNA (`4,90 m`) y la clasificación numérica contra umbrales verificados para reflejar fielmente el estado de evacuación.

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
