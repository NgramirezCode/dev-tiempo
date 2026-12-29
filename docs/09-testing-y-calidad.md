# 09 · Estrategia de Testing, Calidad y Cobertura

> **Estado del documento:** Aprobado para Fase 2  
> **Fecha:** 2026-12-29  
> **Herramientas aprobadas:** TypeScript `strict`, ESLint, Prettier, **Vitest** (unitarias, integración y contrato) y **Playwright** (E2E y verificación visual en navegador).

---

## 1. Pirámide de pruebas

```mermaid
flowchart TB
    E2E["E2E (Playwright · tests/e2e/)\nFlujos críticos reales + offline + temas + accesibilidad"]
    CONTRACT["Contrato de APIs (Vitest + Zod · tests/contract/)\nValidación de fixtures reales contra esquemas internos y upstream"]
    INT["Integración BFF y UI (Vitest + Testing Library · tests/integration/)\nHandlers /api/* con fetch mockeado, fallback MET Norway, 429, caché"]
    UNIT["Unitarias (Vitest · tests/unit/)\nshared/risk/*, normalizadores, Haversine, fechas UTC-3, unidades"]

    E2E --> CONTRACT --> INT --> UNIT
```

---

## 2. Objetivos de cobertura y umbrales de calidad (CI Gates)

| Capa / Carpeta | Objetivo de cobertura (lines/branches) | Condición de bloqueo en CI |
| :--- | :---: | :---: |
| `shared/risk/` (motor determinístico inundación, incendio, humo, avisos) | **≥ 95 % líneas / ≥ 90 % ramas** | Sí (falla CI si baja de 90 %) |
| Normalizadores BFF (`api/_lib/` y mapeadores de Open-Meteo / MET Norway / FIRMS / GloFAS) | **≥ 90 % líneas / ≥ 85 % ramas** | Sí |
| `shared/schemas/` y `shared/constants/` | **≥ 90 %** | Sí |
| Componentes críticos UI (`src/modules/*`, `src/services/*`) | **≥ 75 %** | Advertencia / seguimiento |
| Typecheck (`tsc --noEmit`) y Lint (`eslint`) | **0 errores, 0 warnings críticos** | Sí |

---

## 3. Estrategia de fixtures y mocks determinísticos

Para garantizar pruebas rápidas, repetibles, sin consumo de cuotas gratuitas y resistentes a cambios climáticos del día:

1. **Fixtures reales congelados (`tests/fixtures/`):**
   - `open-meteo-forecast-san-pedro.json`: captura real del 2026-12-29 + variantes sintéticas controladas (tormenta extrema 95 mm/24 h, sequía 7 días + 30-30-30, campos `null` parciales).
   - `met-norway-compact-san-pedro.json`: fixture GeoJSON `/compact` conforme a especificación oficial (`wind_speed` en `m/s`, sin ráfagas).
   - `open-meteo-air-quality-smoke.json`: escenario aire limpio (`US AQI 23`) y escenario humo intenso del Delta (`PM2.5 64 μg/m³`, `US AQI 158`).
   - `open-meteo-flood-san-pedro.json`: serie real 365 d + 14 d (crecida Paraná `42.363 m³/s` vs `p50 13.995 m³/s`), escenario caudal normal y escenario celda sin río (`p50 < 1 m³/s`).
   - `nasa-firms-viirs-pba.csv`: CSV oficial 14 columnas con focos `h`/`n`/`l`, `acq_time` con y sin cero inicial (`45`, `1742`), duplicados entre `SNPP` y `NOAA20`, y CSV vacío (solo cabecera).
   - `open-meteo-geocode-san-pedro.json`: captura real con homónimos en Buenos Aires, Misiones y San Luis.
2. **Reloj congelado (`vi.useFakeTimers()`):** Todos los tests de fechas/tendencias fijan `2026-12-29T15:00:00Z` y se ejecutan probando además `TZ=UTC` y `TZ=Europe/Madrid` para confirmar salida estable en `America/Argentina/Buenos_Aires` (UTC-3).
3. **Aislamiento de red:** En tests unitarios e integración se intercepta `globalThis.fetch` (o MSW) de modo que ninguna prueba salga a Internet por accidente.

---

## 4. Casos de prueba obligatorios por nivel

### 4.1 Pruebas Unitarias (`tests/unit/`)
- **Riesgo de Inundación (`floodRisk.test.ts`):**
  - Lluvia normal + río normal → `low`.
  - Lluvia 24 h = 65 mm sin río aplicable (`baselineP50 < 1`) → `high`, `fluvialApplicable = false`.
  - Lluvia 72 h = 160 mm + suelo saturado (`7d = 155 mm`) → `very_high`.
  - Lluvia baja + crecida fluvial real de San Pedro (`Q = 42.363`, `p50 = 13.995`, `max = 42.657`) → `very_high`.
  - Combinación moderada pluvial + alta fluvial elevando por bono compuesto `+0,15 * min`.
  - Degradación cuando `fluvialSubIndex === null` (caída de GloFAS).
- **Riesgo de Incendio y Humo (`wildfireRisk.test.ts`):**
  - Cumplimiento simultáneo de regla 30-30-30 (`33 °C`, `24 %`, `35 km/h`) → piso mínimo `75` (`very_high`).
  - Un foco `low` aislado a 8 km → `moderate` (nunca `high` ni `very_high`).
  - Tres focos `nominal`/`high` a 10 km en islas del Delta → `very_high`.
  - Humo intenso (`PM2.5 = 60 μg/m³`, `US AQI = 155`) con 0 focos detectados (ocultos por nubes) → `very_high` por `smokeSubIndex`.
  - Ausencia de focos por falta de `FIRMS_MAP_KEY` → calcula con 30-30-30 + humo y marca `status: 'degraded'`.
- **Utilidades geográficas, temporales y de unidades:**
  - Distancia Haversine entre San Pedro (`-33.6795, -59.6669`) y Zárate (`-34.0981, -59.0286`) ≈ `75 km` (±1 km).
  - Verificación `isInsidePbaBbox` para San Pedro (`true`), Bahía Blanca (`true`), Córdoba Capital (`false`).
  - Conversión `acq_date + acq_time="45"` UTC → `21:45 UTC-3` del día anterior.
  - Conversión `°C ↔ °F` y `km/h ↔ m/s`.

### 4.2 Pruebas de Integración (`tests/integration/`)
- `GET /api/weather`: happy path Open-Meteo + verificación de `Cache-Control: public, s-maxage=900, stale-while-revalidate=1800`.
- `GET /api/weather`: fallback automático a MET Norway ante `503`/timeout de Open-Meteo, verificando envío de `User-Agent`, conversión `m/s → km/h`, `isFallback: true` y `apparentTemperatureC: null`.
- `GET /api/weather`: respuesta `429` respetando `Retry-After` y `Cache-Control: no-store`.
- `GET /api/wildfire`: operación degradada controlada sin `FIRMS_MAP_KEY` (HTTP `200` degradado con `hotspotSubIndex: null`, nunca `500` no controlado) y parseo + deduplicación de `SNPP` + `NOAA20`.
- `GET /api/geocode`: priorización de resultados `admin1 === 'Buenos Aires'` / `CABA` sobre otras provincias.
- `GET /api/*`: rechazo HTTP `400` (`INVALID_PARAMS`) ante `lat=999`, `lon=abc` o `days=99`.

### 4.3 Pruebas de Contrato (`tests/contract/`)
- Validación con Zod de todos los fixtures normalizados contra `WeatherSnapshotSchema`, `AirQualitySnapshotSchema`, `FloodRiskSnapshotSchema`, `WildfireSnapshotSchema`, `LocationItemSchema`, `AlertItemSchema` y `TypedApiErrorSchema`.
- Script opt-in manual (`npm run test:contract:live`, excluido del CI por defecto para no depender de redes externas) que verifica en vivo los 4 endpoints abiertos de Open-Meteo antes de un release mayor.

### 4.4 Pruebas E2E en Playwright (`tests/e2e/`)
1. **Arranque por defecto en San Pedro:** abre `/`, verifica título "San Pedro, Buenos Aires", temperatura, badge compacto de aire, tarjetas de inundación e incendio y marcas de atribución/timestamp UTC-3.
2. **Búsqueda PBA y favoritos:** busca "Zárate", selecciona el resultado bonaerense, guarda como favorito, recarga y confirma persistencia.
3. **Detección fuera de PBA:** selecciona una localidad fuera de PBA (ej. Córdoba), verifica el banner informativo y el botón "Volver a San Pedro".
4. **GPS denegado:** deniega geolocalización en el contexto Playwright, pulsa "Usar mi ubicación" y verifica aviso amigable sin bloqueo.
5. **Mapa y degradación:** navega a Mapa, verifica carga diferida y conmutación de capas; simula fallo de `tiles.openfreemap.org` y verifica vista alternativa en lista.
6. **Modo offline y tema oscuro:** intercepta respuestas iniciales para poblar caché local, activa `context.setOffline(true)`, recarga y verifica banner offline con datos guardados; cambia a modo oscuro y verifica aplicación de clase/tema.
7. **Avisos y enlace oficial SMN:** con fixture de tormenta/incendio alto, verifica rótulo "Aviso estimado (no oficial)" y atributo `href="https://www.smn.gob.ar/alertas"`.
