# Changelog

Todos los cambios relevantes de **dev-tiempo (AlertaClima)** se documentan en este archivo siguiendo el formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

---

## [Unreleased]

### Planificado (Fase 3 y Fase 4 — pendiente de aprobación)
- Implementación del núcleo compartido (`shared/constants`, `shared/schemas`, `shared/risk`).
- Implementación del Proxy BFF portable en `api/` (`/api/weather`, `/api/weather/air-quality`, `/api/flood`, `/api/wildfire`, `/api/wildfire/hotspots`, `/api/geocode`).
- Implementación del frontend PWA React + Vite + TypeScript, mapa interactivo MapLibre + OpenFreeMap y caché offline.
- Suite de pruebas Vitest + Playwright, CI en GitHub Actions y verificación integral con Lighthouse.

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
