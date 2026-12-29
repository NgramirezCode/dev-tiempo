# 10 · DevOps, CI/CD, Despliegue y Operación (USD 0)

> **Estado del documento:** Sincronizado con MVP verificado (Fase 4)  
> **Fecha:** 2026-12-29  
> **Hosting aprobado:** Vercel Hobby (`ADR-002`) · **CI aprobado:** GitHub Actions gratuito (`docs/fuentes.md`).

---

## 1. Entornos del ciclo de vida

| Entorno | URL / Ejecución | Variables de entorno | Propósito |
| :--- | :--- | :--- | :--- |
| **Local (Dev)** | `http://localhost:5173` (Vite) + `vercel dev` en `http://localhost:3000` | `.env.local` (ignorado por Git) | Desarrollo rápido con HMR y ejecución local real de handlers `api/` y `src/`. |
| **Preview (PR)** | `https://<branch>-dev-tiempo.vercel.app` (generada por Vercel en cada PR) | Vercel Environment Variables (scope *Preview*) | Revisión visual, pruebas E2E contra build real y auditoría Lighthouse previa a merge. |
| **Producción** | `https://<proyecto>.vercel.app` (rama `main`) | Vercel Environment Variables (scope *Production*) | Instancia personal instalada como PWA en móvil y escritorio. |

---

## 2. Pipeline CI en GitHub Actions (`.github/workflows/ci.yml` — a implementar en Fase 3)

Se dispara en cada `push` a `main` y en cada `pull_request`:

```mermaid
flowchart LR
    CO["Checkout + Node 22 LTS\n+ npm ci (cache)"] --> LINT["Lint & Format\nESLint + Prettier check"]
    LINT --> TYPE["Typecheck estricto\ntsc --noEmit"]
    TYPE --> TEST["Tests Vitest\nUnit + Integration + Contract\n(Coverage gate >= 90% shared/risk)"]
    TEST --> BUILD["Build producción\nVite + vite-plugin-pwa"]
    BUILD --> E2E["Playwright E2E\n(Chromium headless sobre preview/dist)"]
    E2E --> SEC["Chequeo de higiene\nSin VITE_FIRMS_*, sin .env versionado"]
```

### Optimización de minutos gratuitos en GitHub Actions
- Uso de caché de `npm` (`actions/setup-node` con `cache: 'npm'`) y caché de binarios de Playwright por versión.
- Concurrencia configurada (`cancel-in-progress: true`) para cancelar corridas obsoletas al pushear nuevos commits en una rama.
- Ejecución en `ubuntu-latest` (gratis en repositorios públicos; consumo mínimo de pocos minutos por PR en privados).

---

## 3. Gestión de variables de entorno y secretos

| Variable | Scope | Requerida | Carga en Producción |
| :--- | :--- | :---: | :--- |
| `FIRMS_MAP_KEY` | Solo servidor (`api/`) | Recomendada (degrada sin ella) | Vercel → Settings → Environment Variables (Sensitive) |
| `MET_USER_AGENT` | Solo servidor (`api/`) | Sí (para fallback MET Norway) | Vercel → Settings → Environment Variables |
| `FIRMS_SOURCES` | Solo servidor (`api/`) | No (default `VIIRS_SNPP_NRT,VIIRS_NOAA20_NRT`) | Vercel → Environment Variables |
| `ALLOWED_ORIGINS` | Solo servidor (`api/`) | No (mismo origen por defecto) | Vercel → Environment Variables |
| `UPSTREAM_TIMEOUT_MS` | Solo servidor (`api/`) | No (default `6000`) | Vercel → Environment Variables |
| `VITE_APP_NAME` | Pública cliente (`src/`) | No (default `AlertaClima`) | Vercel → Environment Variables |
| `VITE_API_BASE_URL` | Pública cliente (`src/`) | No (default `""` relativo) | Vercel → Environment Variables |
| `VITE_MAP_STYLE_LIGHT` | Pública cliente (`src/`) | No (default OpenFreeMap `liberty`) | Vercel → Environment Variables |
| `VITE_MAP_STYLE_DARK` | Pública cliente (`src/`) | No (default OpenFreeMap `dark`) | Vercel → Environment Variables |

---

## 4. Configuración de despliegue unificado en Vercel Hobby

- **Framework Preset:** Vite (`dist/` como directorio de salida).
- **Funciones BFF:** Detectadas automáticamente en la carpeta raíz `api/` usando Node.js 22.x con firma Web estándar `export async function GET(request: Request): Promise<Response>`.
- **Ruteo SPA (`vercel.json` en Fase 3):**
  - Rutas `/api/*` resuelven directamente las serverless functions.
  - Resto de rutas de navegación cliente (ej. `/mapa`, `/alertas`, `/configuracion`) reescriben a `/index.html`.
  - Cabeceras de seguridad (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`) aplicadas en `vercel.json`.
  - `sw.js` y `manifest.webmanifest` servidos con `Cache-Control: no-cache` para que la PWA detecte actualizaciones limpiamente.

### Presupuesto de cuotas en Vercel Hobby (uso personal)
Con los límites verificados en `docs/fuentes.md` (100 GB Fast Data Transfer, 1M CDN requests, 1M Function Invocations, 4 CPU-hrs/mes):
- Un usuario personal consultando 15 veces al día genera ~450 sesiones/mes (< 0,5 % de la cuota de invocaciones y < 0,1 % del ancho de banda gracias al caché Edge `s-maxage`).

---

## 5. Monitoreo y observabilidad sin costo (USD 0)

1. **Endpoint liviano de diagnóstico (`GET /api/health` implementado en `api/health/index.ts`):**
   - Devuelve JSON sin secretos: `{ status: "ok", version, firmsConfigured: boolean, metUserAgentConfigured: boolean, timestamp }`.
   - Permite verificar rápidamente tras un despliegue que las variables de entorno existen sin exponer su valor.
2. **Logs nativos de Vercel Hobby:**
   - Registro estructurado en JSON desde `api/_lib/logger.ts` incluyendo solo `route`, `status`, `upstream`, `latencyMs`, `isFallback`, `errorCode` (sin `FIRMS_MAP_KEY` ni coordenadas de más de 2 decimales).
3. **Verificación de cuotas y salud de terceros:**
   - Métrica visual discreta en la vista "Acerca de / Estado de fuentes" indicando qué fuentes respondieron `ok`, `fallback` o `degraded` en la última consulta.

---

## 6. Estrategia de rollback instantáneo

1. **Rollback inmediato en Vercel (< 30 segundos):** Desde *Deployments* en el panel de Vercel → seleccionar el último despliegue estable anterior → **Instant Rollback** (promueve el build inmutable previo sin esperar recompilación).
2. **Rollback en Git:** En paralelo, revertir el commit defectuoso en `main` mediante `git revert <sha>` (nunca `git push --force` en `main`) para mantener sincronizados código y producción.
3. **Recuperación de Service Worker PWA:** `vite-plugin-pwa` configurado con `registerType: 'autoUpdate'` (o aviso de nueva versión con recarga segura) garantiza que un rollback de producción actualice el Service Worker del celular al reabrir la app sin quedar atrapado en una versión rota.
