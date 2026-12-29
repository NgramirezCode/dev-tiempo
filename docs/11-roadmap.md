# 11 · Roadmap, Hitos, Riesgos y Definition of Done (DoD)

> **Estado del documento:** Aprobado para Fase 2  
> **Fecha:** 2026-12-29  
> **Horizonte:** Entrega del MVP funcional en Fase 3–4 + iteraciones evolutivas post-MVP preservando costo USD 0.

---

## 1. Hoja de ruta por fases e hitos

```mermaid
flowchart LR
    F0["Fase 0 & 1\nPlanificación, Fuentes\ny ADRs 001-005\n(COMPLETADA)"]
    F2["Fase 2\nDocumentación técnica\ny scaffolding repo\n(ACTUAL)"]
    F3["Fase 3 (MVP)\nCódigo shared + BFF +\nPWA + Tests + CI"]
    F4["Fase 4\nVerificación integral,\nLighthouse e informe"]
    V11["v1.1\nCalibración PBA +\nVector humo/viento"]
    V12["v1.2\nHidrometría INA\n(si API verificada) +\nWMS GWIS"]
    V20["v2.0\nPush opcional,\nhistórico y widgets"]

    F0 --> F2 --> F3 --> F4 --> V11 --> V12 --> V20
```

---

## 2. Plan de Sprints del MVP (Fase 3 y Fase 4)

### Sprint 1 — Núcleo compartido y BFF resiliente (Fase 3A)
- Inicialización del proyecto (`package.json`, TypeScript estricto, Vite, ESLint, Prettier, Vitest).
- Implementación de `shared/constants/` (San Pedro, bbox PBA, umbrales), `shared/schemas/` (todos los contratos Zod de `docs/05`) y `shared/risk/` (motor determinístico de `docs/07`).
- Implementación de `api/_lib/` y los 4 dominios BFF (`/api/weather`, `/api/weather/air-quality`, `/api/flood`, `/api/wildfire`, `/api/wildfire/hotspots`, `/api/geocode`) con fallback MET Norway y caché Edge.
- Tests unitarios, de integración y de contrato con cobertura ≥ 90 % en `shared/risk/` y normalizadores.

### Sprint 2 — Frontend PWA, Mapa interactivo y UX accesible (Fase 3B)
- Construcción de la PWA (`vite-plugin-pwa`, manifiesto, iconos, caché offline `localStorage`).
- Módulos `weather` (con badge compacto de humo/aire), `flood`, `wildfire`, `alerts` (con enlace SAT SMN y descargo legal), `geolocation` (buscador PBA, favoritos, GPS opt-in) y `settings` (tema claro/oscuro, unidades, borrado de datos, atribuciones).
- Módulo `map` con carga diferida (`React.lazy`) sobre MapLibre GL JS + OpenFreeMap (`liberty`/`dark`), capas conmutables y vista de lista de respaldo.
- Workflow de CI en `.github/workflows/ci.yml` y suite E2E Playwright.

### Sprint 3 — Verificación, Auditoría y Despliegue (Fase 4)
- Ejecución completa de lint, typecheck, Vitest, build y Playwright E2E.
- Verificación en navegador (móvil/escritorio, modo claro/oscuro, offline, degradación de APIs y zona fuera de PBA) con evidencias en Artifacts.
- Auditoría Lighthouse (rendimiento 4G < 3 s, PWA, accesibilidad WCAG AA ≥ 90).
- Redacción de `docs/informe-de-verificacion.md` y despliegue en Vercel Hobby.

---

## 3. Iteraciones futuras (Post-MVP)

| Versión | Iniciativa | Valor para PBA / San Pedro | Dependencias / Prerrequisitos |
| :---: | :--- | :--- | :--- |
| **v1.1** | **Indicador direccional viento ↔ focos (vector de humo)** | Determinar si el viento actual arrastra humo desde los focos activos de las islas del Delta directamente hacia la ciudad elegida. | Cálculo geométrico puro en `shared/risk/geo.ts` (costo USD 0). |
| **v1.2** | **Altura hidrométrica oficial del Río Paraná (INA — puerto San Pedro)** | Complementar el caudal en `m³/s` de GloFAS con la altura real en metros y niveles oficiales de alerta/evacuación de Prefectura/INA. | Verificar primero un contrato público estable, términos de uso y rate limits oficiales del INA (`alerta.ina.gob.ar` actualmente `NO VERIFICADO`) y registrarlo en `docs/fuentes.md`. |
| **v1.2** | **Capa WMS de índice FWI (Copernicus GWIS / EFFIS)** | Superponer en el mapa la capa oficial de peligro meteorológico de incendios de Copernicus (CC BY 4.0) sin descargar GeoTIFFs de 24,7 MB. | Verificar endpoint WMS activo y CORS compatible con MapLibre raster layer. |
| **v1.3** | **Histórico local de eventos consultados** | Guardar en IndexedDB un registro personal de los últimos eventos `Alto`/`Muy Alto` ocurridos en San Pedro (lluvia acumulada, crecida, picos de PM2.5). | Sin servidor; solo IndexedDB local con exportación JSON/CSV opcional. |
| **v2.0** | **Notificaciones Push Web (opt-in) y widgets de pantalla** | Avisar proactivamente cuando aparezcan focos a < 15 km o tormenta/humo severo sin abrir la app. | Requiere evaluación de cron gratuito + Web Push VAPID (p. ej. Cloudflare Workers Cron + KV si se migra según `ADR-002`). |

---

## 4. Registro de riesgos del proyecto y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación planificada |
| :--- | :---: | :---: | :--- |
| Cambio de límites o caída prolongada de Open-Meteo | Baja | Alto | Fallback automático en BFF hacia MET Norway (`/compact`) + caché Edge SWR + caché local PWA. |
| Indisponibilidad temporal de OpenFreeMap (servicio comunitario sin SLA) | Media | Medio | Manejo de error en `modules/map` + vista alternativa de tabla/lista ordenada por distancia; diseño preparado para intercambiar URL de estilo por env var (`VITE_MAP_STYLE_*`). |
| Falta de configuración de `FIRMS_MAP_KEY` o demora en llegada del email | Media | Medio | Degradación controlada sin romper la app (`hotspotSubIndex: null`, manteniendo 30-30-30 + humo). |
| Falsos positivos de FIRMS por industrias ribereñas (corredor San Nicolás–Campana) | Alta | Medio | Atenuación de confianza `low`, visualización clara de nivel de confianza y FRP, y aviso de limitaciones científicas en UI. |
| Confusión del usuario entre avisos estimados y alertas oficiales del SMN | Media | Alto | Rótulo permanente "Aviso estimado (no oficial)", descargo legal visible y botón directo a `https://www.smn.gob.ar/alertas`. |
| Futura migración a uso público o comercial (violación de plan Vercel Hobby / cuota no comercial Open-Meteo) | Baja (en MVP personal) | Alto | BFF portable por interfaces Web `Request`/`Response` listo para migrar a Cloudflare (`ADR-002`) y desacoplamiento de proveedores detrás de normalizadores. |

---

## 5. Definition of Done (DoD)

Una funcionalidad o hito se considera **Terminado (Done)** únicamente cuando cumple **todos** estos criterios:

1. **Coherencia documental:** Alineado con los ADRs (`ADR-001` a `ADR-005`), esquemas de `docs/05-modelo-de-datos.md` y fórmulas de `docs/07-logica-de-riesgo.md`.
2. **Calidad de código:** `tsc --noEmit`, `eslint` y `prettier --check` pasan con 0 errores.
3. **Veracidad:** Ningún endpoint, parámetro, límite ni atribución inventados; todo nuevo dato técnico respaldado en `docs/fuentes.md`.
4. **Seguridad:** Sin secretos en código ni variables `VITE_*`; entradas validadas con Zod.
5. **Pruebas:** Tests unitarios/integración/E2E relevantes escritos y en verde en CI, respetando objetivos de cobertura (`docs/09`).
6. **Accesibilidad e i18n:** Textos en `es-AR`, fechas en UTC-3 explícito, contraste WCAG AA y operabilidad por teclado verificados.
7. **Evidencia:** En cierre de fase, actualización de `CHANGELOG.md` y verificación documentada.
