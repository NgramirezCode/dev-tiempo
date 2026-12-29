# Changelog

Todos los cambios relevantes de **dev-tiempo (AlertaClima)** se documentan en este archivo siguiendo el formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

---

## [Unreleased]

### Agregado (Fase 3 — Base del MVP, BFF, PWA, Pruebas y CI)
- **Tooling y calidad:** `package.json`, `tsconfig.json` (`strict: true`, aliases `@/*` y `@shared/*`), Vite + React + TypeScript, `vercel.json`, ESLint (TS + React Hooks + jsx-a11y + reglas de frontera entre capas), Prettier, Vitest, Playwright, Husky, lint-staged y Commitlint.
- **Núcleo compartido (`shared/`):** Constantes geográficas PBA/San Pedro, TTLs de caché, umbrales de riesgo, códigos WMO, contratos Zod unificados (`WeatherSnapshot`, `AirQualitySnapshot`, `FloodRiskSnapshot`, `WildfireSnapshot` con GeoJSON y `configStatus`, `AlertItem`, `LocationItem`, `DataAttribution`, `RiskAssessment`, `TypedApiError`) y motor determinístico (`floodRisk`, `wildfireRisk`, `estimatedAlerts`, `firmsCsv`, `geo`, `units`, `datetime`).
- **Proxy BFF portable (`api/`):** Cliente HTTP resiliente (`AbortController` timeout configurable con default `6000 ms`, hasta 2 reintentos con backoff + jitter en `5xx`/red, respeto de `429`/`Retry-After`), cabeceras de seguridad/CORS/`Cache-Control`, endpoints `/api/weather`, `/api/weather/air-quality`, `/api/flood`, `/api/wildfire`, `/api/wildfire/hotspots`, `/api/geocode` y `/api/health`, fallback automático Open-Meteo -> MET Norway y degradación tipada `MISSING_CONFIG` si falta `FIRMS_MAP_KEY`.
- **Arranque local sin fricción:** Middleware de Vite dev en `vite.config.ts` para servir frontend + `/api/*` directamente con `npm run dev`.
- **Frontend PWA y Mapa (`src/`):** Módulos `weather` (con badge compacto de aire/humo), `flood`, `wildfire`, `alerts` (con enlace directo al SAT del SMN), `geolocation` (modal `<dialog>`, buscador PBA, favoritos y GPS opt-in), `settings` (tema claro/oscuro/sistema, unidades, atribuciones y borrado local Ley 25.326), mapa diferido `React.lazy` con MapLibre GL JS + OpenFreeMap (`liberty`/`dark`) y vista alternativa en tabla accesible, iconos PWA válidos y Service Worker (`vite-plugin-pwa`).
- **Testing y CI:** 46 pruebas unitarias, de integración y contrato en Vitest (cobertura > 99 % en líneas en `shared/risk/`), pruebas E2E determinísticas en Playwright y pipeline gratuito en `.github/workflows/ci.yml`.

### Pendiente (Fase 4 — Verificación integral)
- Auditoría Lighthouse, pruebas visuales en navegador con Artifacts, auditoría de seguridad y redacción de `docs/informe-de-verificacion.md`.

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
