# ADR-003: MapLibre GL JS y OpenFreeMap como stack cartográfico

- **Estado:** Aceptada
- **Fecha:** 2026-12-28

## Contexto

El MVP incluye un mapa interactivo centrado en Provincia de Buenos Aires (vista inicial sobre San Pedro / norte bonaerense y Delta del Paraná) con capas conmutables de focos de calor satelitales y riesgo/caudal de inundación, soporte de modo oscuro y costo USD 0.

## Decisión

Usar **MapLibre GL JS** (BSD-3-Clause) junto con los estilos vectoriales públicos de **OpenFreeMap** (`https://tiles.openfreemap.org/styles/liberty` para modo claro y `https://tiles.openfreemap.org/styles/dark` para modo oscuro), cargados con _lazy loading_ y atribución automática visible.

## Justificación

1. **Cero claves y cero límites de vistas:** OpenFreeMap no exige registro, tarjeta ni cuotas en su instancia pública.
2. **Cumplimiento estricto de políticas OSM:** Evita consumir `tile.openstreetmap.org`, cuya política prohíbe uso intensivo y descargas masivas.
3. **Modo oscuro nativo y rendimiento WebGL:** Los focos de incendio y capas de riesgo contrastan con alta legibilidad sobre el estilo `dark`, cumpliendo WCAG AA.

## Alternativas descartadas

- **Leaflet + `tile.openstreetmap.org`:** Mayor riesgo de violar la Tile Usage Policy de OSMF y menor fluidez en renderizado vectorial/modo oscuro.
- **Mapbox GL JS / Google Maps:** Requieren tarjeta de crédito o facturación habilitada y licencias propietarias restrictivas.

## Consecuencias

- **Positivas:** Mapa profesional sin costo y con excelente rendimiento en dispositivos móviles.
- **Negativas / Mitigación:** Al depender de la instancia pública comunitaria de OpenFreeMap (sin SLA comercial), el módulo `map` debe capturar errores de carga de estilo y ofrecer vista alternativa de lista con distancias y coordenadas.
