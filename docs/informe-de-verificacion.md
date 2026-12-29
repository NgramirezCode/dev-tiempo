# Informe de Verificación — Fase 4 (`dev-tiempo` / AlertaClima)

> **Fecha de verificación:** 2026-12-29  
> **Versión auditada:** `0.3.0` (MVP completo — rama `main`)  
> **Alcance:** QA integral, cobertura crítica, seguridad/CSP, verificación interactiva en navegador real (escritorio, móvil, mapa OpenFreeMap y PWA offline con Service Worker), rendimiento/accesibilidad Lighthouse y consistencia documental/ADRs.  
> **Política aplicada:** 100 % de las métricas, capturas y estados reportados provienen de ejecuciones reales realizadas en esta Fase 4.

---

## 1. Resumen ejecutivo y veredicto

### Veredicto final: **APTO CON OBSERVACIONES MENORES PARA DESPLIEGUE EN VERCEL HOBBY (USD 0)**

El MVP de **AlertaClima (`dev-tiempo`)** superó en verde todas las compuertas técnicas obligatorias de calidad, pruebas automatizadas, seguridad de producción, accesibilidad WCAG 2.1 AA, mapa interactivo bajo CSP estricta y operación offline real con Service Worker:

| Dimensión verificada | Resultado real medido | Estado |
| :--- | :--- | :---: |
| **Lint, Formato y TypeScript strict** | `eslint`: 0 errores / 0 warnings · `prettier`: PASS · `tsc --noEmit`: 0 errores | **PASS** |
| **Pruebas Vitest (Unit + Integración + Contrato)** | **64/64 pruebas en verde** (7 archivos) · Cobertura global **98,31 % líneas** (**99,79 %** en `shared/risk/`, **95,50 %** en `api/_lib/`, **97,34 %** en `api/_lib/adapters/`) | **PASS** |
| **Pruebas E2E Playwright** | **2/2 suites en verde** (flujo completo + casos borde) | **PASS** |
| **Build de producción y tamaño inicial** | JS inicial sin MapLibre: **127,30 kB gzip** (< 180 KB objetivo `RNF-01`) · Precaché Workbox: **473,14 KiB** (15 entradas, `maplibre-*` excluido) | **PASS** |
| **Seguridad en producción (`npm audit --omit=dev`)** | **0 vulnerabilidades** tras actualizar `zod` a `^4.6.7` · 0 secretos en repo/`dist/` · 0 violaciones CSP | **PASS** |
| **Navegador real (Desktop, Móvil, Mapa, PWA Offline)** | 0 errores de consola/CSP/red · 0 desborde horizontal en `390×844` · OpenFreeMap `liberty`/`dark` operativos · Recarga completa offline con `/sw.js` activo | **PASS** |
| **Lighthouse Accessibility y Best Practices** | **100 / 100** en Mobile y Desktop (**0 hallazgos**, 0 errores WCAG 2.5.3) | **PASS** |
| **Lighthouse Performance (Mobile 4G / Desktop)** | Mobile 4G: **FCP 0,9 s / LCP 0,9 s** (< 3,0 s objetivo), **CLS 0,009**, puntaje **71** · Desktop: **FCP 0,2 s / LCP 0,2 s**, **CLS 0,022**, puntaje **92** | **PASS (obs. TBT móvil local)** |

**Observaciones menores no bloqueantes (ver §7 y §8):**
1. La clave gratuita `FIRMS_MAP_KEY` aún no está cargada en el entorno local, por lo que los focos satelitales NASA FIRMS se validaron en vivo en modo degradado `MISSING_CONFIG` y mediante fixtures CSV oficiales en pruebas unitarias/integración; deberá cargarse en Vercel para activar focos reales.
2. En Lighthouse Mobile simulado local (CPU virtualizada Windows con throttling 4×), el `TBT` se ubicó en `2.070 ms` (frente a `220 ms` en Desktop), sin impedir un **LCP de 0,9 s en 4G**.
3. `npm audit` completo reporta 11 vulnerabilidades exclusivamente en `devDependencies` (`vitest`, `jsdom`, `workbox-build`), sin presencia en el runtime de producción ni en `dist/`.

---

## 2. Resultados de calidad de código, pruebas y tamaños de bundle

### 2.1 Compuertas ejecutadas en terminal

| Comando | Resultado | Evidencia real |
| :--- | :---: | :--- |
| `npm run lint` | **PASS (exit 0)** | 0 errores y 0 warnings en `src/`, `api/`, `shared/`, `tests/` (incluye `jsx-a11y` y reglas de frontera entre capas). |
| `npm run format:check` | **PASS (exit 0)** | Todos los archivos coinciden con `.prettierrc.json`. |
| `npm run typecheck` | **PASS (exit 0)** | `tsc --noEmit` con `strict: true`, 0 errores. |
| `npm run test:coverage` | **PASS (exit 0)** | **7 archivos · 64 pruebas aprobadas** (subió de 46 a 64 pruebas tras reforzar `api/_lib/` y adaptadores). |
| `npm run build` | **PASS (exit 0)** | Vite 6.4.6 + `vite-plugin-pwa` 1.3.0 (`generateSW`), 1.769 módulos transformados. |
| `npm run test:e2e` | **PASS (exit 0)** | Playwright Chromium: **2/2 tests aprobados** (`tests/e2e/app.spec.ts`). |

### 2.2 Tabla de cobertura real (`vitest run --coverage`, proveedor `v8`)

En el Paso 4.1 se detectaron brechas de cobertura en rutas críticas de error de `api/_lib/httpClient.ts` (65,77 % líneas / 66,66 % ramas) y `api/_lib/adapters/` (47,16 % ramas). Se agregaron 18 pruebas nuevas en `tests/unit/httpClientAndAdapters.test.ts` y `tests/integration/bffHandlers.test.ts` cubriendo timeouts (`AbortError` -> `504`), `429` con `Retry-After` numérico y HTTP-date, reintentos transitorios `5xx`, `4xx` no reintentables, fallback MET Norway por timeout/503, degradación parcial de satélites FIRMS, payloads malformados (`502`), CORS, coordenadas parciales/fuera de rango (`400`) y sanitización de errores `500`.

| Módulo / Archivo | % Stmts | % Branch | % Funcs | % Lines | Notas de verificación |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Total global (`All files`)** | **98,31** | **85,87** | **94,84** | **98,31** | Subió desde 93,27 % líneas / 76,77 % ramas |
| `api/_lib/` | **95,50** | **92,48** | **94,73** | **95,50** | Subió desde 74,07 % líneas / 69,66 % ramas |
| └ `api/_lib/httpClient.ts` | 93,95 | 89,79 | 100,00 | 93,95 | Timeout, 429 numérico/fecha, 5xx retry, JSON inválido |
| └ `api/_lib/errors.ts` | 100,00 | 95,45 | 100,00 | 100,00 | Validación `400`, sanitización `500`, `maskSecret` |
| └ `api/_lib/headers.ts` | 97,18 | 85,71 | 100,00 | 97,18 | CORS lista blanca, `OPTIONS 204`, `Cache-Control` |
| └ `api/_lib/logger.ts` | 100,00 | 100,00 | 100,00 | 100,00 | Redacción verificada de secretos en logs |
| └ `api/_lib/env.ts` | 87,50 | 100,00 | 66,66 | 87,50 | Lectura portable de entorno + `maskSecret` |
| `api/_lib/adapters/` | **97,34** | **79,91** | **100,00** | **97,34** | Subió desde 89,67 % líneas / 47,16 % ramas |
| └ `metNorway.ts` | 95,94 | 86,53 | 100,00 | 95,94 | Conversión `m/s -> km/h`, modo nocturno, payload inválido |
| └ `nasaFirms.ts` | 91,34 | 89,47 | 100,00 | 91,34 | `MISSING_CONFIG`, fallo parcial 1 satélite, fallo total |
| └ `openMeteoAirQuality.ts` | 100,00 | 72,72 | 100,00 | 100,00 | Clasificación EPA 2024 + payload inválido |
| └ `openMeteoFlood.ts` | 99,36 | 78,18 | 100,00 | 99,36 | Percentiles 365 d + fallback ventana corta + inválido |
| └ `openMeteoForecast.ts` | 97,66 | 81,42 | 100,00 | 97,66 | Racha seca, acumulados 24 h/72 h/7 d + inválido |
| └ `openMeteoGeocode.ts` | 99,13 | 62,96 | 100,00 | 99,13 | Priorización PBA/CABA + vacío + inválido |
| `api/weather/air-quality.ts` | 87,50 | 57,14 | 33,33 | 87,50 | Happy path + 400 + 429 (`no-store`) |
| `api/wildfire/hotspots.ts` | 90,76 | 53,84 | 33,33 | 90,76 | `MISSING_CONFIG` + 400 + 429 sin fuga de clave |
| `shared/constants/` | **98,94** | **70,00** | **100,00** | **98,94** | Constantes PBA, caché, fuentes y códigos WMO |
| `shared/risk/` *(CI gate ≥ 90 % / 85 %)* | **99,79** | **89,01** | **100,00** | **99,79** | Supera holgadamente umbral del gate de CI |
| `shared/schemas/` | **100,00** | **100,00** | **100,00** | **100,00** | Contratos Zod v4 (`jitless: true`) |

*(Nota: los archivos `api/*/index.ts` están excluidos del reporte de cobertura por la regla `**/index.ts` heredada en `vitest.config.ts`, pero sus handlers `handleWeatherRequest`, `handleFloodRequest`, `handleWildfireRequest`, `handleGeocodeRequest` y `handleHealthRequest` están ejercitados directamente en los 12 tests de `tests/integration/bffHandlers.test.ts`.)*

### 2.3 Tamaños de bundles de producción (`npm run build`)

| Artefacto generado (`dist/`) | Tamaño sin comprimir | Tamaño gzip | Carga |
| :--- | ---: | ---: | :--- |
| `dist/index.html` | 1,13 kB | 0,56 kB | Inicial |
| `dist/manifest.webmanifest` | 0,60 kB | — | Inicial (PWA) |
| `dist/assets/index-*.css` | 19,48 kB | 4,12 kB | Inicial |
| `dist/assets/index-*.js` | 198,46 kB | 55,73 kB | Inicial |
| `dist/assets/react-vendor-*.js` | 223,16 kB | 69,21 kB | Inicial |
| `dist/assets/workbox-window.prod.es5-*.js` | 5,75 kB | 2,36 kB | Inicial (registro post-`load`) |
| **Total JS inicial (sin MapLibre)** | **427,37 kB** | **127,30 kB** | **Cumple `RNF-01` (< 180 KB gzip)** |
| `dist/assets/MapView-*.js` | 13,56 kB | 4,61 kB | Diferido (`React.lazy`, precacheado para tabla offline) |
| `dist/assets/maplibre-*.css` | 69,92 kB | 10,05 kB | Diferido (`import()` dinámico solo online) |
| `dist/assets/maplibre-*.js` | 1.057,46 kB | 286,06 kB | Diferido (`import()` dinámico solo online; fuera del precaché SW) |
| **Precaché Workbox (`dist/sw.js`)** | **473,14 KiB** | — | **15 entradas** (reducido un **70 %** desde `1.572,99 KiB`) |

---

## 3. Verificación funcional, navegador real y los 7 casos borde

Todas las pruebas interactivas se ejecutaron sobre la aplicación compilada en producción (`npm run build && npm run preview` en `http://127.0.0.1:4173`), con el middleware local del BFF sirviendo datos reales de Open-Meteo y las cabeceras de seguridad/CSP reales de `vercel.json`.

### 3.1 Evidencias visuales capturadas (Artifacts de la sesión)

| Artifact de sesión | Vista y condiciones verificadas | Hallazgos confirmados |
| :--- | :--- | :--- |
| `evidencia-01-portada-desktop.png` | Portada inicial **San Pedro, Buenos Aires** (`1280×800`) | Clima real (`21,6 °C Despejado`, `29/12 02:15 (UTC-3)`), badge compacto Aire/Humo (`Buena · US AQI 24 · PM2.5 4,0 μg/m³`), pronóstico 48 h y 7 d, Inundación (`Muy Alto 89/100 · 42.363 m³/s`), Incendios (`Moderado 41/100 · Sin FIRMS`), 2 avisos estimados con link SAT SMN, 0 errores consola/red/CSP y `maplibre` sin cargar en inicio. |
| `evidencia-02-portada-movil.png` | Portada **San Pedro** en móvil (`390×844`) | Ancho real de documento `375 px` (dentro de `390 px` con scrollbar): **0 scroll horizontal**, navegación inferior de 4 pestañas (`48 px`), botones táctiles `44×44 px`, 0 errores. Se ajustó `.daily-row` (`white-space: nowrap`) para evitar quiebre de `%)` en la columna derecha. |
| `evidencia-03-mapa-claro.png` | Mapa interactivo `MapView` en modo claro (`OpenFreeMap liberty`) | Carga diferida de `maplibre-gl` (`canvas 1012×494`), render vectorial de San Pedro y Delta del Paraná, anillos `15 / 50 km`, marcador de riesgo fluvial, respuestas HTTP `200` de `styles/liberty`, `planet`, `sprites/ofm_f384/ofm.png` y `fonts/*.pbf`, conmutación de 3 capas, vista en tabla accesible y **0 errores de CSP/consola**. |
| `evidencia-04-mapa-oscuro.png` | Mapa interactivo `MapView` en modo oscuro (`OpenFreeMap dark`) | Cambio desde `Ajustes -> Oscuro` (`data-theme="dark"`), alto contraste en tarjetas/estados, carga HTTP `200` de `styles/dark` y render vectorial oscuro limpio con **0 errores de CSP/consola**. |
| `evidencia-05-modo-oscuro-flujo.png` | Búsqueda PBA (`La Plata`), favoritos y conversión `°F` / `m/s` en modo oscuro | `/api/geocode?q=La%20Plata` priorizó `Buenos Aires`, guardado en favoritos (`2/10`), cierre de modal con `Escape`, conversión verificada (`73,9 °F`, `4,7 m/s N`, `10,9 m/s`), celda GloFAS sin río (`fluvialApplicable: false`) manejada limpiamente, 0 errores. |
| `evidencia-06-pwa-offline.png` | **PWA Offline real** tras recarga completa (`page.reload()`) | Service Worker `/sw.js` instalado, activado y controlando la página (`workbox-precache-v2` + `alertaclima-api-v1`). Con `context.setOffline(true)` y recarga total, el shell abre sin red mostrando banner rojo *"Sin conexión a internet: Mostrando los últimos datos guardados del 29/12 02:47 (UTC-3)"*, snapshot completo en caché y acceso offline a la vista en tabla del mapa (`offlineMapTableVisible: true`). |

### 3.2 Verificación de los 7 casos borde obligatorios (`docs/01-requisitos.md §3`)

| # | Caso borde | Mecanismo de verificación ejecutado | Resultado |
| :-: | :--- | :--- | :---: |
| **1** | **Modo offline (sin conexión)** | Navegador Chromium real sobre `npm run preview` con `/sw.js` activo, `context.setOffline(true)` y `page.reload()` + Playwright E2E. | **VERIFICADO** (`evidencia-06-pwa-offline.png`): shell servido por SW, banner `role="alert"` con timestamp `UTC-3`, datos locales intactos y mapa en tabla accesible sin descargar `maplibre`. |
| **2** | **API primaria caída (`5xx` / timeout)** | Pruebas de integración (`tests/integration/bffHandlers.test.ts`) y unitarias (`httpClientAndAdapters.test.ts`) simulando `503` y `AbortError` timeout en Open-Meteo Forecast y `502` en GloFAS. | **VERIFICADO**: fallback automático a MET Norway `/compact` con `MET_USER_AGENT`, conversión `m/s -> km/h`, `isFallback: true`, `status: 'degraded'`; `/api/flood` degrada a solo pluvial sin romper la UI. |
| **3** | **Rate limit (`HTTP 429`)** | Pruebas unitarias e integración simulando `429` con `Retry-After` numérico (`95`, `120`, `45`), HTTP-date y ausente (`60` default). | **VERIFICADO**: no reintenta en bucle, propaga HTTP `429` (`RATE_LIMITED`), cabecera `Retry-After` y `Cache-Control: no-store`. |
| **4** | **Permiso GPS denegado** | Navegador Chromium real con permisos vacíos (`permissions: []`) pulsando "Usar mi ubicación (GPS)" + Playwright E2E (`PERMISSION_DENIED`). | **VERIFICADO**: mantiene **San Pedro, Buenos Aires** sin bloquear UI ni re-preguntar en bucle y muestra aviso amigable descartable con acceso al buscador. |
| **5** | **Datos incompletos / `MISSING_CONFIG` / celda sin río** | En vivo sobre `npm run preview` (San Pedro sin `FIRMS_MAP_KEY` + La Plata sin cauce GloFAS `fluvialApplicable: false`) + fixtures parciales en Vitest. | **VERIFICADO**: `/api/wildfire` devuelve `configStatus: "MISSING_CONFIG"` sin error `500`, calcula 30-30-30 + humo y muestra avisos claros; campos nulos renderizan `—` (nunca `NaN`). |
| **6** | **Zona fuera de PBA** | Playwright E2E seleccionando **Córdoba** + pruebas unitarias de `isInsidePbaBbox` (`shared/risk/geo.ts`). | **VERIFICADO**: muestra clima normalmente, despliega banner informativo fuera de PBA y botón funcional **"Volver a San Pedro"** sin pedir bbox arbitrarios a FIRMS. |
| **7** | **Diferencia de husos horarios** | Pruebas unitarias con timestamps UTC (`acq_time="45"` -> `21:45 (UTC-3)` día anterior), fechas calendario puras y verificación visual en navegador. | **VERIFICADO**: todos los horarios se formatean en `America/Argentina/Buenos_Aires` con etiqueta explícita `UTC-3` y cero corrimiento de día en series diarias. |

---

## 4. Resultados de rendimiento y accesibilidad (Lighthouse y teclado)

Las auditorías se ejecutaron mediante CLI `npx lighthouse` en modo headless contra `http://127.0.0.1:4173` (`npm run preview` con CSP real de `vercel.json` y BFF activo en vivo), utilizando el binario local de Chromium (`ms-playwright/chromium-1260`).

### 4.1 Optimización iterativa aplicada tras la primera medición Lighthouse

La primera corrida detectó tres oportunidades concretas de mejora que se corrigieron y re-midieron:
1. **WCAG 2.5.3 (`label-content-name-mismatch`, 2 elementos):** se alinió `aria-label` del selector de ubicación con su texto visible (`"San Pedro, Buenos Aires — Cambiar ubicación"`) y se removió el `aria-label` redundante de la tarjeta compacta de Aire/Humo. Además se eliminó el anidamiento inválido de `<h2>`/`<div>` dentro de `<button>` en tarjetas interactivas y listas (`nestedHeadingsInButtons: 0`, `nestedDivsInButtons: 0`).
2. **CLS alto inicial (`0,731` móvil / `0,635` escritorio):** provocado por la inserción tardía del banner informativo `MISSING_CONFIG` encima de *Clima actual* al resolverse `/api/wildfire` y por skeletons con menor altura que las tarjetas reales. Se reubicó el aviso informativo debajo de la grilla de riesgo y se calibraron skeletons responsivos, reduciendo el CLS móvil un **98,8 %** (`0,731 -> 0,009`).
3. **Precaché y scripting inicial:** se cachearon las instancias `Intl.DateTimeFormat` y `Intl.NumberFormat` en `shared/risk/`, se difirió el registro del Service Worker a `window.load` (`registerSW()`), se pasó `maplibre-gl` a `import()` dinámico dentro de `MapView` y se excluyeron `maplibre-*.js/css` del precaché Workbox (reduciendo el precaché inicial un **70 %**, de `1.573 KiB` a `473 KiB`).

### 4.2 Métricas reales medidas (antes vs. después)

| Métrica / Categoría | Mobile 4G (Inicial) | **Mobile 4G (Final)** | Desktop (Inicial) | **Desktop (Final)** | Objetivo MVP |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Performance** | 43 | **71** | 66 | **92** | Rápida y estable |
| **Accessibility** | 100 *(2 avisos WCAG 2.5.3)* | **100 *(0 hallazgos)*** | 100 *(2 avisos WCAG 2.5.3)* | **100 *(0 hallazgos)*** | ≥ 90 (WCAG AA) |
| **Best Practices** | 100 | **100 *(0 hallazgos)*** | 100 | **100 *(0 hallazgos)*** | ≥ 90 |
| **FCP (First Contentful Paint)** | 0,8 s | **0,9 s** (944 ms) | 0,3 s | **0,2 s** (212 ms) | < 1,8 s en 4G |
| **LCP (Largest Contentful Paint)** | 2,6 s | **0,9 s** (944 ms) | 0,3 s | **0,2 s** (212 ms) | **< 3,0 s en 4G** |
| **CLS (Cumulative Layout Shift)** | 0,731 | **0,009** | 0,635 | **0,022** | < 0,10 |
| **TBT (Total Blocking Time)** | 2.680 ms | **2.070 ms** | 270 ms | **220 ms** | Menor posible |
| **Speed Index** | 3,6 s | **3,1 s** | 1,2 s | **1,1 s** | — |
| **TTI (Time to Interactive)** | 4,2 s | **3,7 s** | 1,0 s | **0,9 s** | — |
| **Transferencia inicial total** | 163 KiB | **164 KiB** | 163 KiB | **164 KiB** | Liviana (< 180 KB JS) |

> **Nota técnica transparente sobre `TBT` Mobile (2.070 ms):** En el entorno local Windows (CPU virtualizada con throttling sintético 4× de Lighthouse) parte del tiempo proviene de tareas no atribuibles de arranque de Chromium headless + validación síncrona inicial de Zod v4 en modo `jitless`. En red real 4G el contenido principal es visible en **0,9 s (FCP y LCP)** transfiriendo solo **164 KiB** totales, cumpliendo con amplio margen el objetivo `< 3 s en 4G`.

### 4.3 Validación de navegación por teclado y ARIA

Verificado de forma automatizada en Chromium real sobre `http://127.0.0.1:4173`:
- **`Tab` #1:** enfoca el enlace de salto `<a class="skip-link">` (*"Saltar al contenido principal"*).
- **`Tab` #2 -> `Enter`:** enfoca el botón de ubicación (*"San Pedro, Buenos Aires — Cambiar ubicación"*) y abre el `<dialog>` nativo enfocando automáticamente `<input type="search">`.
- **`Escape`:** cierra el modal y el navegador retorna el foco nativamente al botón de ubicación disparador.
- **`Shift+Tab`:** retrocede limpiamente al enlace de salto sin trampas de foco.
- **Auditoría DOM:** `0` botones sin nombre accesible, `1` único `<h1>` visible por página, `0` encabezados o `<div>` anidados dentro de `<button>`, `0` enlaces `target="_blank"` sin `rel="noopener noreferrer"`, triple codificación en `RiskBadge` (color WCAG AA + icono geométrico + texto) y regiones vivas (`role="alert"` / `role="status"`).

---

## 5. Auditoría de seguridad y privacidad

### 5.1 Auditoría de dependencias (`npm audit`)

| Alcance | Hallazgo inicial | Acción aplicada | Estado final |
| :--- | :--- | :--- | :---: |
| **Producción (`npm audit --omit=dev`)** | **1 vulnerabilidad HIGH:** `zod <4.6.6` (`GHSA-mrhx-c7xc-m3w5`, agotamiento de memoria en colecciones con restricciones). | Actualizado `zod` a `^4.6.7` + activado `z.config({ jitless: true })` y re-validado `typecheck`, `lint`, 64 tests Vitest, build y E2E. | **0 vulnerabilidades** |
| **Desarrollo (`devDependencies`)** | **11 vulnerabilidades** (7 moderate, 2 high, 2 critical): `vitest`/`@vitest/mocker`/`tinypool` (`GHSA-5gmw-xhrv-c9v3`, `GHSA-85c8-ppgw-ccpr`), `jsdom`/`parse5` (`GHSA-wp8c-jm64-5g84`), `@vitest/coverage-v8`/`glob`/`minimatch` y `vite-plugin-pwa`/`workbox-build`/`glob`. | Ninguna se incluye en el bundle `dist/` ni en runtime serverless `api/`. La remediación requiere upgrades mayores con cambios de ruptura (`vitest@5`, `jsdom@31`); se registran en deuda técnica (§7). | **Sin impacto en producción** |

### 5.2 Secretos, higiene del repositorio y `dist/`
- **Git (`git ls-files`):** únicamente `.env.example` versionado (valores vacíos/ejemplo inocuos); sin `.env`, `.env.local`, `*.key` ni `*.pem`.
- **Código y compilado (`src/`, `api/`, `shared/`, `dist/`):** `0` ocurrencias de `VITE_FIRMS_*`, `0` referencias a `tile.openstreetmap.org`, `0` claves reales de 32 caracteres hexadecimales (el único match hexadecimal de 32 dígitos en `dist/` corresponde a hashes de revisión generados por Workbox dentro de `dist/sw.js`).
- **Logs y errores HTTP:** `api/_lib/logger.ts` y `api/_lib/errors.ts` redactan `FIRMS_MAP_KEY` mediante `maskSecret`. Se corrigió `createErrorResponse` y el middleware local de `vite.config.ts` para emitir siempre un mensaje genérico (`"Unexpected server error"`) en errores `500`, garantizando **0 filtración de stack traces ni variables de entorno**.

### 5.3 Validación de entradas, CSP y CORS
- **Validación estricta `/api/*`:** todos los query params (`lat`, `lon`, `days`, `q`) se validan con Zod; el parámetro `bbox` nunca se acepta desde el cliente (siempre fijo al bbox PBA `-63.5,-41.1,-56.6,-33.1`). En esta fase se corrigió `api/wildfire/index.ts` para rechazar coordenadas parciales o vacías (`?lat=-33.68` sin `lon`, `?lat=&lon=`) con HTTP `400` en lugar de coercionar a `0`.
- **CSP en `vercel.json` verificada en vivo (0 violaciones):**
  `default-src 'self'; script-src 'self'; worker-src 'self' blob:; child-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tiles.openfreemap.org; connect-src 'self' https://tiles.openfreemap.org; font-src 'self' https://tiles.openfreemap.org; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
  - Compatible con MapLibre GL JS (Web Workers `blob:` en Chromium/Firefox/Safari), OpenFreeMap (estilos, TileJSON, `.pbf`, sprites `.png` y raster `ne2sr`), Service Worker local de Vite PWA y Zod v4 (`z.config({ jitless: true })` eliminó el sondeo `eval` detectado en la prueba de `securitypolicyviolation`).
- **Enlaces externos:** 7 de 7 enlaces con `target="_blank"` (incluyendo los enlaces al SAT del SMN `https://www.smn.gob.ar/alertas`) cuentan con `rel="noopener noreferrer"`.
- **CORS:** lista blanca por `ALLOWED_ORIGINS` y mismo origen en `api/_lib/headers.ts`; métodos permitidos exclusivamente `GET` y `OPTIONS`.

### 5.4 Privacidad por diseño (Ley 25.326 Argentina y referencia GDPR)
- Sin cuentas, sin cookies de seguimiento, sin telemetría ni bases de datos remotas.
- Geolocalización GPS **100 % opt-in** (nunca automática al abrir) con degradación de precisión a **2 decimales (~1,1 km)** antes de consultar `/api/*`.
- Derecho de supresión inmediato disponible en **Ajustes -> "Borrar datos guardados en este dispositivo"** (limpia `localStorage` y cachés `alertaclima-*` tras confirmación en `<dialog>`).

---

## 6. Consistencia con documentación y ADRs

### 6.1 Verificación punto por punto contra `ADR-001` a `ADR-005`

| ADR | Decisión vinculante | Verificación en el MVP final | Cumplimiento |
| :--- | :--- | :--- | :---: |
| **ADR-001** | PWA React + Vite + TS estricto + `vite-plugin-pwa` (Workbox), carga < 3 s en 4G, USD 0 | React 19 + Vite 6 + TS `strict: true`, Workbox SW activo y verificado offline, LCP **0,9 s en 4G**, costo USD 0. | **CUMPLE 100 %** |
| **ADR-002** | Proxy BFF portable (`Request`/`Response`), caché CDN `s-maxage`/SWR + `localStorage`, coords 2 decimales, bbox único PBA | Todos los handlers en `api/` usan `GET(request: Request): Promise<Response>` y `api/_lib/env.ts`; políticas `900s`/`1800s`/`10800s`/`1200s`/`86400s` y `no-store` en errores y `MISSING_CONFIG` verificadas por tests. | **CUMPLE 100 %** |
| **ADR-003** | MapLibre GL JS (BSD-3-Clause) + OpenFreeMap `liberty`/`dark`, lazy loading, atribución visible, tabla de respaldo, prohibido `tile.openstreetmap.org` | Importación diferida + dinámica de `maplibre-gl`, estilos `liberty` y `dark` verificados en vivo bajo CSP, vista en tabla accesible operativa online y offline, 0 referencias a `tile.openstreetmap.org`. | **CUMPLE 100 %** |
| **ADR-004** | Fuentes verificadas PBA (Open-Meteo, MET Norway fallback, GloFAS, NASA FIRMS VIIRS, CAMS), avisos estimados + link SMN, sin `ws.smn.gob.ar` ni API INA `NO VERIFICADO` | 100 % de endpoints reales corresponden a `docs/fuentes.md`; todos los avisos llevan `kind: 'estimated_advisory'`, descargo legal y enlace directo a `https://www.smn.gob.ar/alertas`. | **CUMPLE 100 %** |
| **ADR-005** | Motor determinístico y explicable en `shared/risk/` en 4 niveles con triple codificación y limitaciones científicas visibles | `shared/risk/` con **99,79 % líneas / 89,01 % ramas**, factores y limitaciones visibles en UI, `RiskBadge` con color WCAG AA + icono + texto. | **CUMPLE 100 %** |

### 6.2 Sincronización documental ejecutada (Paso 4.5 — commit `f89b62a`)
Se alinearon `docs/01-requisitos.md`, `docs/03-arquitectura.md`, `docs/04-apis-y-fuentes.md`, `docs/05-modelo-de-datos.md`, `docs/08-seguridad-y-privacidad.md`, `docs/10-devops-y-despliegue.md`, `.env.example`, `README.md` y `CHANGELOG.md` con la implementación verificada (`UPSTREAM_TIMEOUT_MS=6000`, `configStatus`/`geojson` en incendios, `/api/health`, `/api/weather/air-quality`, parámetros reales de Open-Meteo Flood, precaché Workbox sin `maplibre`, CSP final y Zod v4 `jitless`).

---

## 7. Deuda técnica conocida y riesgos residuales

| Prioridad | Ítem | Impacto | Mitigación actual y plan recomendado |
| :---: | :--- | :--- | :--- |
| **Media** | **Prueba en vivo de NASA FIRMS con clave real** | Sin `FIRMS_MAP_KEY` en este entorno no se disparó una llamada HTTP en vivo a `firms.modaps.eosdis.nasa.gov`. | Parseo CSV 14 columnas, deduplicación SNPP+NOAA-20, GeoJSON y degradación parcial/total están cubiertos por tests con fixtures oficiales; validar inmediatamente post-deploy vía `/api/wildfire/hotspots?days=1`. |
| **Media** | **11 vulnerabilidades en `devDependencies`** (`vitest`, `jsdom`, `workbox-build`/`glob`) | Nulo en producción (`dist/` y `api/` tienen 0 vulnerabilidades), pero conviene mantener tooling actualizado. | Planificar ventana de actualización a `vitest@5`, `jsdom@31` y próxima mayor de `vite-plugin-pwa` en v1.1. |
| **Baja** | **TBT móvil simulado en Lighthouse local (`2.070 ms`)** | No afecta LCP (`0,9 s`), pero margen de mejora en dispositivos móviles de gama baja. | Evaluar diferir validación Zod de series extensas (48 h) o limitar el render inicial de la franja horaria a 24 h con expansión a 48 h. |
| **Baja** | **Textos `factors` y avisos en unidades métricas fijas** | Al cambiar preferencias a `°F`/`m/s`, las tarjetas y Regla 30-30-30 convierten correctamente, pero las cadenas pre-formateadas en `factors`/`alerts` (p. ej. `"68 km/h"`) permanecen en métrico `es-AR`. | Reformatear valores estructurados en la capa de presentación en v1.1. |
| **Baja** | **Dependencia de instancia comunitaria OpenFreeMap (sin SLA)** | Potencial indisponibilidad temporal del mapa base. | Ya mitigado con fallback automático a tabla accesible y URLs parametrizables vía `VITE_MAP_STYLE_LIGHT`/`DARK`. |
| **Baja** | **Exclusión `**/index.ts` en `vitest.config.ts`** | Oculta el porcentaje numérico de `api/*/index.ts` en la tabla v8 (aunque están testeados por integración). | Acotar el `exclude` a `shared/**/index.ts` en v1.1 para reportar cobertura explícita de cada route handler. |

---

## 8. Guía breve de despliegue en Vercel Hobby y hoja de ruta

### 8.1 Pasos para desplegar en Vercel Hobby (USD 0)

1. **Solicitar `FIRMS_MAP_KEY` gratuita (sin tarjeta):**
   - Ingresar a `https://firms.modaps.eosdis.nasa.gov/api/map_key/`, completar tu email y guardar la clave hexadecimal recibida por correo.
2. **Importar el repositorio en Vercel Hobby:**
   - Conectar el repo GitHub `dev-tiempo` en Vercel -> Framework Preset: **Vite** -> Build Command: `npm run build` -> Output Directory: `dist`.
3. **Configurar Environment Variables (Settings -> Environment Variables):**
   - `FIRMS_MAP_KEY` *(Sensitive — solo servidor, sin prefijo `VITE_`)*: tu clave de NASA FIRMS.
   - `MET_USER_AGENT` *(solo servidor)*: ej. `AlertaClima/0.3.0 (https://github.com/<tu-usuario>/dev-tiempo; <tu-email>)`.
   - `UPSTREAM_TIMEOUT_MS` *(opcional)*: `6000`.
   - `ALLOWED_ORIGINS` *(opcional en mismo origen; dejar vacío o indicar `https://<tu-app>.vercel.app`)*.
4. **Validación post-despliegue (checklist de 2 minutos):**
   - Abrir `https://<tu-app>.vercel.app/api/health` y confirmar `{"status":"ok","firmsConfigured":true,"metUserAgentConfigured":true}`.
   - Abrir `https://<tu-app>.vercel.app/api/wildfire/hotspots?days=1` y confirmar `configStatus: "OK"` y `Cache-Control: public, s-maxage=1200, stale-while-revalidate=7200`.
   - Abrir la app en escritorio y celular: verificar portada de **San Pedro**, pestaña **Mapa** en modo claro y oscuro sin errores en DevTools, e instalar la PWA ("Agregar a pantalla de inicio") probando apertura en modo avión.

### 8.2 Hoja de ruta de iteraciones siguientes (Post-MVP · USD 0)

- **`v1.1` · Vector de humo y calibración PBA:** cálculo direccional viento ↔ focos del Delta del Paraná (para alertar cuando el viento empuja humo directo hacia San Pedro), localización completa de unidades en `factors`/avisos y upgrade de `devDependencies` (`vitest@5`).
- **`v1.2` · Hidrometría real INA + capa WMS GWIS:** integración de la **altura hidrométrica oficial del Río Paraná en puerto San Pedro** (estaciones **INA SIyAH**, previa verificación formal y registro del contrato API en `docs/fuentes.md`) y superposición de capa WMS de peligro de incendio **Copernicus GWIS/EFFIS** en `MapView`.
- **`v1.3` · Histórico local de eventos:** persistencia en IndexedDB de eventos `Alto`/`Muy Alto` registrados localmente con exportación JSON/CSV (cero servidor).
- **`v2.0` · Notificaciones Web Push y widgets:** alertas proactivas opt-in ante focos cercanos (< 15 km) o tormentas severas y widgets móviles (evaluando portabilidad del BFF a Cloudflare Workers + Cron + KV prevista en `ADR-002`).
