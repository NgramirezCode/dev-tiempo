# ADR-004: Selección de fuentes de datos verificadas para Provincia de Buenos Aires

- **Estado:** Aceptada
- **Fecha:** 2026-12-28

## Contexto

La app integra clima, inundaciones, incendios, humo y alertas con foco en Provincia de Buenos Aires (San Pedro como punto inicial). Se aplicó la Regla de Veracidad contra documentación oficial vigente.

## Decisión

1. **Clima actual, horario y diario:** Open-Meteo Forecast API (`api.open-meteo.com/v1/forecast`) como primaria; MET Norway Locationforecast 2.0 (`api.met.no/weatherapi/locationforecast/2.0/compact`) como fallback.
2. **Geocoding (búsqueda en PBA):** Open-Meteo Geocoding API (`geocoding-api.open-meteo.com/v1/search`) filtrando `countryCode=AR` y priorizando `admin1 = Buenos Aires` / `Ciudad Autónoma de Buenos Aires`.
3. **Inundaciones:** Combinación de **Open-Meteo Flood API (GloFAS v4)** (`flood-api.open-meteo.com/v1/flood`) para caudal fluvial + **precipitación acumulada (24 h, 72 h, 7 días)** de Open-Meteo Forecast para anegamiento pluvial.
4. **Incendios activos:** **NASA FIRMS Area API** (`firms.modaps.eosdis.nasa.gov/api/area/csv/{MAP_KEY}/VIIRS_SNPP_NRT/{bbox}/{days}` complementable con `VIIRS_NOAA20_NRT`), consultando el bounding box de Provincia de Buenos Aires + margen del Delta del Paraná (`-63.5,-41.1,-56.6,-33.1`) en ventana de 24–48 h.
5. **Humo y calidad del aire:** **Open-Meteo Air Quality API (CAMS Global)** (`air-quality-api.open-meteo.com/v1/air-quality`) para `pm2_5`, `pm10`, `carbon_monoxide` y `us_aqi`.
6. **Alertas meteorológicas:** Generación transparente de **avisos meteorológicos estimados** a partir de umbrales objetivos sobre variables de Open-Meteo + enlace directo oficial al SAT del SMN (`https://www.smn.gob.ar/alertas`).

## Alternativas descartadas / marcadas como NO VERIFICADO

- **Endpoint interno `ws.smn.gob.ar` del SMN:** Marcado como **NO VERIFICADO COMO API PÚBLICA OFICIAL**; no posee documentación ni SLA oficial para terceros y puede cambiar o bloquearse sin aviso. No se asume como dependencia crítica del MVP.
- **API REST del INA (`alerta.ina.gob.ar`):** Portal operativo confirmado con estaciones en cuenca del Plata, pero su documentación formal de endpoints públicos, autenticación y rate limits queda marcada como **NO VERIFICADO**; se planifica como mejora futura para altura exacta del Río Paraná en San Pedro.
- **Copernicus GWIS/EFFIS GeoTIFF:** Descartado para consulta en tiempo real por tamaño de archivo (~24,7 MB/raster).

## Consecuencias

- **Positivas:** Todas las dependencias del MVP están verificadas, tienen licencia clara y funcionan con USD 0.
- **Limitaciones asumidas:** Open-Meteo (resolución ~9–11 km) y CAMS Global (~45 km) son modelos numéricos; GloFAS (~5 km) no modela desagües urbanos ni arroyos pequeños. Estas limitaciones se comunicarán explícitamente en la UI y en `docs/07-logica-de-riesgo.md`.
