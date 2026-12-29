# 08 · Seguridad, Custodia de Secretos y Privacidad

> **Estado del documento:** Sincronizado con MVP verificado (Fase 4)  
> **Fecha:** 2026-12-29  
> **Marco normativo de referencia:** Ley 25.326 de Protección de Datos Personales (República Argentina) y principios de privacidad por diseño del RGPD/GDPR (UE).

---

## 1. Modelo de amenazas y superficie de ataque

Aunque `AlertaClima` (`dev-tiempo`) es una aplicación de uso personal sin cuentas ni base de datos, opera expuesta por HTTPS en Internet (Vercel Hobby) y consume APIs externas con límites y una credencial (`FIRMS_MAP_KEY`). Los riesgos principales y sus controles obligatorios son:

| Riesgo | Vector posible | Control técnico obligatorio |
| :--- | :--- | :--- |
| **Exposición de `FIRMS_MAP_KEY`** | Prefijo `VITE_`, commit accidental en `.env`, log de URL completa en consola o error devuelto al cliente. | Solo existe en variables de servidor (`process.env.FIRMS_MAP_KEY`), jamás `VITE_*`. Redacción obligatoria en logs (`maskSecret`) y prohibición de incluir URLs upstream con clave en `TypedApiError`. |
| **Abuso de cuota / SSRF por terceros** | Peticiones masivas a `/api/*` con coordenadas aleatorias o parámetros maliciosos. | Validación estricta de query params con Zod, truncado de coordenadas a 2 decimales, bbox fijo provincial en FIRMS (no acepta bbox arbitrario del cliente), CORS por lista blanca (`ALLOWED_ORIGINS`) y caché Edge `s-maxage`. |
| **Inyección / XSS en UI o popups del mapa** | Nombres de localidades o strings de respuestas externas renderizados como HTML crudo. | React escapa todo texto por defecto; prohibido `dangerouslySetInnerHTML`. En popups de MapLibre GL JS se construye contenido vía DOM seguro (`textContent`) o componente React controlado, nunca concatenación HTML. |
| **Violación de TOS de MET Norway** | Envío de `User-Agent` genérico o peticiones duplicadas sin caché. | El BFF exige `MET_USER_AGENT` identificatorio configurado por entorno, redondea coordenadas a ≤ 4 decimales (2 decimales en nuestro BFF) y aplica caché `s-maxage=900`. |
| **Seguimiento involuntario de ubicación** | Solicitar GPS automáticamente al abrir o enviar coordenadas precisas a servidores/logs. | Geolocalización **100 % opt-in**; truncado de coordenadas a 2 decimales (~1,1 km) antes de llamar al BFF; cero persistencia remota de coordenadas. |

---

## 2. Custodia estricta de secretos y configuración de entorno

1. **Separación cliente/servidor:**
   - Variables de servidor (`FIRMS_MAP_KEY`, `MET_USER_AGENT`, `FIRMS_SOURCES`, `ALLOWED_ORIGINS`, `UPSTREAM_TIMEOUT_MS`): leídas exclusivamente desde `api/_lib/env.ts`.
   - Variables de cliente (`VITE_APP_NAME`, `VITE_API_BASE_URL`, `VITE_MAP_STYLE_LIGHT`, `VITE_MAP_STYLE_DARK`): solo valores públicos no sensibles.
2. **Higiene en Git y CI:**
   - `.gitignore` bloquea `.env`, `.env.local`, `.env.*.local`, `*.key`, `*.pem`.
   - `.env.example` documenta todas las variables con valores vacíos o de ejemplo inocuos.
   - En los logs del BFF jamás se imprime `FIRMS_MAP_KEY` ni la URL cruda de NASA FIRMS; se loguea solo ruta sanitizada (`/api/area/csv/[REDACTED]/VIIRS_SNPP_NRT/...`).
3. **Rotación:** Si se sospecha exposición accidental de `FIRMS_MAP_KEY`, se solicita una nueva clave gratuita en `https://firms.modaps.eosdis.nasa.gov/api/map_key/` y se actualiza inmediatamente en Vercel Environment Variables.

---

## 3. Validación de entradas y sanitización en el BFF (`api/`)

Todo endpoint en `api/` valida `URLSearchParams` con esquemas Zod antes de emitir cualquier llamada upstream:

| Parámetro | Regla de validación estricta | Sanitización aplicada |
| :--- | :--- | :--- |
| `lat` | Número finito en `[-90, 90]` | Redondeo a **2 decimales** (`Math.round(lat * 100) / 100`) para clave de caché y privacidad (~1,1 km). |
| `lon` | Número finito en `[-180, 180]` | Redondeo a **2 decimales**. |
| `q` (`/api/geocode`) | String de `2` a `80` caracteres; solo letras Unicode, números, espacios, guiones, comas y puntos (`/^[\p{L}\p{N}\s.,'-]{2,80}$/u`) | `.trim()`, colapso de espacios múltiples y `encodeURIComponent` al armar URL upstream. |
| `days` (`/api/wildfire`) | Entero `1` o `2` (por defecto `2`) | Rechaza cualquier valor fuera de `[1, 2]` con HTTP `400` (`INVALID_PARAMS`). |
| `bbox` | **NO aceptado como parámetro del cliente** | Fijo en servidor desde `shared/constants` (`-63.5,-41.1,-56.6,-33.1`), bloqueando ataques de consumo arbitrario de transacciones FIRMS. |

---

## 4. Cabeceras HTTP de seguridad y política CORS

### 4.1 Cabeceras de seguridad recomendadas (`vercel.json` + `api/_lib/headers.ts`)
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Permissions-Policy: geolocation=(self), camera=(), microphone=(), payment=()`
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (aplicado sobre HTTPS en producción)
- `Content-Security-Policy` (CSP estricta verificada en navegador real para PWA + MapLibre WebGL + OpenFreeMap + Zod v4 `jitless: true`):
  - `default-src 'self'`
  - `script-src 'self'`
  - `worker-src 'self' blob:` y `child-src 'self' blob:` (requeridos por Web Workers de MapLibre GL JS en Chromium/Firefox/Safari y Service Worker)
  - `style-src 'self' 'unsafe-inline'`
  - `img-src 'self' data: blob: https://tiles.openfreemap.org` (iconos locales, blobs WebGL, sprites PNG y teselas raster `ne2sr` de OpenFreeMap)
  - `connect-src 'self' https://tiles.openfreemap.org`
  - `font-src 'self' https://tiles.openfreemap.org`
  - `object-src 'none'`
  - `frame-ancestors 'none'`
  - `base-uri 'self'`
  - `form-action 'self'`

### 4.2 Política CORS en `/api/*`
- En despliegue unificado de Vercel (mismo origen), las peticiones de la PWA no requieren CORS abierto (`*`).
- `api/_lib/headers.ts` (`buildCorsHeaders` / `createOptionsResponse`) permite explícitamente solo los orígenes listados en `ALLOWED_ORIGINS` (y mismo origen), respondiendo con `Vary: Origin` sin cabecera `Access-Control-Allow-Origin` para orígenes no autorizados, y aceptando únicamente métodos `GET` y `OPTIONS`.

---

## 5. Privacidad por diseño (Ley 25.326 Argentina y referencia GDPR)

`AlertaClima` adopta el principio de **minimización radical de datos**:

1. **Cero datos personales en servidor (Ley 25.326, Art. 4 — Calidad y finalidad de los datos):**
   - No existen cuentas de usuario, formularios de registro, correos electrónicos, cookies de rastreo ni bases de datos en el servidor.
   - No se incorporan scripts de terceros de publicidad ni telemetría comportamental.
2. **Consentimiento expreso para geolocalización (Ley 25.326, Art. 5 y GDPR Art. 6.1.a):**
   - La app nunca invoca la Geolocation API automáticamente; requiere un clic explícito en "Usar mi ubicación".
   - El usuario puede revocar el uso de GPS en cualquier momento seleccionando una ciudad manual o eliminando datos locales.
3. **Seudonimización / degradación de precisión geográfica:**
   - Al consultar el BFF, las coordenadas se redondean a **2 decimales** (~1,1 km de grilla), lo que impide identificar un domicilio exacto en los logs transitorios de acceso HTTP de Vercel y maximiza el acierto de caché compartida.
4. **Derecho de supresión instantáneo (en el dispositivo):**
   - El panel de Configuración incluye un botón **"Borrar datos guardados en este dispositivo"** que limpia inmediatamente preferencias, favoritos y caché offline en `localStorage`/Cache Storage sin trámites ni contacto externo.
5. **Transparencia de infraestructura:**
   - La pantalla "Acerca de / Privacidad" explica de forma sencilla qué peticiones realiza el navegador (al BFF propio en Vercel y a OpenFreeMap para teselas de mapa) y qué datos permanecen exclusivamente en el dispositivo del usuario.
