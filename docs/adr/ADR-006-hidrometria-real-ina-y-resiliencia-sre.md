# ADR-006: Integración de Hidrometría Real del Río Paraná (INA SIyAH) y Resiliencia SRE

- **Estado:** Aceptada
- **Fecha:** 2026-12-29
- **Alcance:** Adaptador hidrológico BFF (`/api/hydrology/stations` y `/api/flood`), resiliencia SRE y consumo ético (USD 0)

## Contexto

Durante la operación del MVP en diciembre de 2026, el modelo hidrológico global Open-Meteo Flood (GloFAS v4, 5 km) reportó un caudal de `42.363 m³/s` para la celda de San Pedro (`-33.675, -59.675`), disparando `Muy Alto (90/100)` mientras el hidrómetro oficial de Puerto San Pedro registraba `3,17 m` (estado **Normal**, 23 cm por debajo del nivel de alerta de `3,40 m` y 43 cm por debajo de evacuación `3,60 m`).

Al verificar en navegador (2026-12-29) los organismos oficiales argentinos:
1. **INA SIyAH (`alerta.ina.gob.ar`)** expone API JSON pública (`a5` con OpenAPI 3.1.0 en `/a5/yaml/apidocs_v3_1.yml`) y un servicio Geoserver WFS (`public2:ultimas_alturas_con_timeseries`) con soporte de `CQL_FILTER` que devuelve en **una sola petición (~40 KB, HTTP 200, sin autenticación)** las alturas oficiales en metros de la red PNA (`alturas_prefe`) y estaciones telemétricas horarias (`sat2`) para las 11 localidades del corredor Diamante–Rosario–San Pedro–Baradero–Zárate–Campana–Ibicuy, incluyendo cotas oficiales de alerta, evacuación, aguas bajas y cero IGN.
2. **Prefectura Naval Argentina (`contenidosweb.prefecturanaval.gob.ar/alturas/`)** publica una tabla PHP/HTML estática y PDF sin API JSON ni términos de uso de automatización.
3. Sin embargo, INA SIyAH **no publica SLA, rate limits formales ni licencia de API** (`NO VERIFICADO` en `docs/fuentes.md`).

## Decisión

1. **Adoptar INA SIyAH como fuente primaria de hidrometría real** exclusivamente desde el proxy BFF (`api/_lib/adapters/inaHydrology.ts`), utilizando:
   - **Primario (1 llamada liviana):** WFS `public2:ultimas_alturas_con_timeseries` filtrado con `CQL_FILTER=unid IN (...)` sobre los 16 `unid` curados del corredor Paraná Inferior + Delta superior (11 escalas PNA + 5 telemétricas horarias `sat2`, incluyendo `Riacho Victoria - Victoria` `unid 5894` / `series_id 29438`).
   - **Respaldo puntual:** si WFS falla o cambia esquema, fallback opcional acotado a `/a5/obs/puntual/series/{series_id}/observaciones` sobre la estación local principal (`series_id=38` para San Pedro).
2. **Prohibir scraping HTML de PNA:** los registros de PNA se obtienen legítimamente vía INA (`tabla: "alturas_prefe"`) y la UI ofrece enlace externo directo a `https://contenidosweb.prefecturanaval.gob.ar/alturas/` y `https://alerta.ina.gob.ar/`.
3. **Blindaje SRE en Vercel Hobby (USD 0):**
   - **Caché compartida agresiva:** endpoint dedicado `GET /api/hydrology/stations` con `Cache-Control: public, max-age=0, s-maxage=1800, stale-while-revalidate=7200` (30 min fresco / 2 h SWR en CDN + `max-age=0` en navegador) + caché L1 en memoria de instancia (15 min), manteniendo el tráfico real hacia `alerta.ina.gob.ar` por debajo de ~2 req/hora.
   - **Timeout acotado:** `INA_TIMEOUT_MS` (default `4500 ms`, máx. 1 reintento en `5xx`/red) para nunca bloquear la latencia de `/api/flood`.
   - ***Circuit breaker* por instancia (`api/_lib/circuitBreaker.ts`):** tras 3 fallos consecutivos abre el circuito por 5 minutos y realiza 1 sonda *half-open* al expirar.
   - ***Feature flag* operativo (`HYDROLOGY_INA_ENABLED`):** por defecto `true`; permite deshabilitar INA instantáneamente desde Vercel Environment Variables sin redeploy.
   - **`User-Agent` identificatorio:** reutiliza `MET_USER_AGENT` para consumo transparente y ético.
   - **Degradación elegante garantizada:** cualquier fallo, timeout o circuito abierto de INA degrada silenciosamente a `hydrologySource: 'glofas_fallback'` en `/api/flood` (HTTP 200) sin romper la UI.

## Alternativas descartadas

- **Scraping HTML de `contenidosweb.prefecturanaval.gob.ar/alturas/`:** frágil ante cambios de marcado PHP/DataTables, sin contrato oficial ni política de acceso automatizado.
- **Llamadas directas desde el navegador al INA:** aunque INA responde `Access-Control-Allow-Origin: *`, consultar directo desde el cliente impediría compartir caché Edge entre usuarios/sesiones, ampliaría innecesariamente `connect-src` en la CSP estricta y perdería *circuit breaker* + normalización Zod centralizada.
- **Persistir series en base de datos remota:** descartado por presupuesto USD 0 estricto y filosofía *stateless* del MVP.

## Consecuencias

- **Positivas:** Altura oficial real en metros y cotas de alerta/evacuación en San Pedro y todo el corredor del Paraná con costo USD 0, cero cambios en la CSP cliente y resiliencia total ante caídas estatales.
- **Negativas / Trade-offs:** En instancias *serverless* efímeras el *circuit breaker* en memoria aplica por contenedor cálido (complementado por la caché Edge SWR de Vercel). En Rosario (`5,25 m` vs. `5,30 m`), Zárate (`2,00–2,20 m` vs. `2,20–2,45 m`) y Victoria (`5,90 m` en INA vs. `4,90 m` oficial PNA) existen diferencias de cota entre ambos organismos; en todos los casos se prioriza la cota oficial verificada más conservadora (en Victoria: `4,90 m` de PNA sobre telemetría horaria `sat2 29438`), indicando la fuente exacta y enlazando ambos organismos.
