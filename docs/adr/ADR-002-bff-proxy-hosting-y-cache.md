# ADR-002: Arquitectura de Proxy BFF, hosting gratuito en Vercel Hobby y portabilidad a Cloudflare

- **Estado:** Aceptada
- **Fecha:** 2026-12-28
- **Alcance:** Capa de servicios BFF, custodia de claves, caché y despliegue

## Contexto

La app necesita:

1. Ocultar `FIRMS_MAP_KEY` de NASA FIRMS (se envía en la URL, jamás puede ir al navegador).
2. Enviar un header `User-Agent` personalizado para MET Norway (bloqueado/limitado desde navegadores).
3. Aplicar caché compartida para proteger cuotas gratuitas y agrupar respuestas.
4. Mantener costo USD 0 sin tarjeta de crédito.

El usuario ya posee cuenta en Vercel y el proyecto actual es de uso personal.

## Decisión

Desplegar el frontend estático (Vite) y el proxy ligero BFF en un **repositorio unificado** (`src/` + `api/` + `shared/`) sobre **Vercel Hobby**, implementando los handlers con interfaces estándar Web (`Request` / `Response`) para mantener portabilidad inmediata hacia **Cloudflare Pages + Workers** si en el futuro cambia a uso público o comercial.

## Estrategia de caché (doble capa)

1. **CDN Edge (`Cache-Control` en respuestas del BFF):**
   - Clima actual y pronóstico: `public, s-maxage=900, stale-while-revalidate=1800` (15 min fresco / 30 min respaldo).
   - Calidad del aire / humo: `public, s-maxage=1800, stale-while-revalidate=3600` (30 min).
   - Inundaciones (GloFAS, actualización diaria): `public, s-maxage=10800, stale-while-revalidate=43200` (3 h).
   - Focos de calor (NASA FIRMS, bounding box PBA): `public, s-maxage=1200, stale-while-revalidate=7200` (20 min).
   - Geocoding: `public, s-maxage=86400` (24 h).
2. **Cliente (PWA / `localStorage` + Workbox):** Último snapshot por ubicación con marca de tiempo visible para soporte offline.
3. **Redondeo de coordenadas:** Truncar `lat`/`lon` a 2 decimales (~1,1 km) para caché de clima/aire/inundación y usar un único bounding box provincial para FIRMS (`-63.5,-41.1,-56.6,-33.1`), maximizando la tasa de aciertos de caché.

## Alternativas descartadas (para esta etapa)

- **Cloudflare Pages + Workers Free:** Técnicamente excelente por su ancho de banda estático ilimitado, PoP en Buenos Aires, KV gratis y permiso de uso comercial. Sin embargo, el plan Free impone un techo estricto de **10 ms de CPU por invocación**, lo cual introduce riesgo de errores intermitentes (`Error 1102`) al parsear CSV de FIRMS y validar payloads extensos con Zod. Al ser una app personal y existir cuenta previa en Vercel, Vercel Hobby (4 CPU-hrs/mes, 1M invocaciones/mes, 100 GB transferencia, 300 s máx. duración) reduce fricción y elimina ese riesgo.
- **Render / FastAPI Python:** Los planes gratuitos de contenedores duermen por inactividad (_cold starts_ de 30–50 s), rompiendo el requisito de carga inicial menor a 3 s.
- **Llamadas directas solo desde navegador (sin BFF):** Inviable porque expone `FIRMS_MAP_KEY` y viola los términos de `User-Agent` de MET Norway.

## Consecuencias

- **Positivas:** Despliegue continuo sin configuración adicional, runtime Node.js con paridad local/producción y margen sobrado para uso personal.
- **Condición de migración:** Si la app pasa a uso comercial o supera tráfico personal, se migra la carpeta `api/` a Cloudflare Workers/Pages (portabilidad garantizada por handlers agnósticos).
