# AlertaClima (`dev-tiempo`)

> **PWA personal de clima, calidad del aire/humo, riesgo de inundación e incendios para la Provincia de Buenos Aires (PBA)** — con ubicación inicial en **San Pedro** (`-33.6795, -59.6669`), arquitectura **USD 0** y fuentes abiertas verificadas.

> [!IMPORTANT]
> **Estado actual del proyecto:** **`v0.4.3` verificada (Iteración 2 endurecida — Bloque A completo)** — Apta para despliegue en **Vercel Hobby (USD 0)**. Consultá los cambios recientes en [`CHANGELOG.md`](CHANGELOG.md) y el historial base de verificación en [`docs/informe-de-verificacion.md`](docs/informe-de-verificacion.md).

---

## Propósito

Integrar en una sola aplicación web rápida, instalable (PWA) y utilizable con conectividad intermitente la información más crítica para la vida cotidiana en **San Pedro** y la **Provincia de Buenos Aires**:

- **Clima actual y pronóstico (48 h y 7 días)** con fallback automático si falla la fuente primaria.
- **Calidad del aire y humo (`PM2.5`, `PM10`, `CO`, `US AQI`)** en formato compacto en portada y detallado para episodios de humo provenientes de islas del Delta del Paraná.
- **Riesgo de inundación determinístico (Modelo v2)** combinando altura real oficial del Río Paraná (INA SIyAH / Prefectura Naval en el corredor Paraná–Delta), factor sudestada, zonificación topográfica, lluvia acumulada (24 h, 72 h, 7 días) y caudal fluvial GloFAS v4 (5 años) con aislamiento completo para el interior de PBA.
- **Riesgo de incendios y focos activos satelitales** combinando la Regla 30-30-30, déficit de lluvia, focos NASA FIRMS VIIRS en el bounding box PBA + Delta (`-63.5,-41.1,-56.6,-33.1`) y humo.
- **Mapa interactivo vectorial** en modo claro y oscuro con capas conmutables (MapLibre GL JS + OpenFreeMap).
- **Avisos estimados transparentes** claramente rotulados como no oficiales, con enlace directo al Sistema de Alerta Temprana del SMN.

> [!CAUTION]
> **Aviso legal:** `AlertaClima` es una herramienta informativa de uso personal. **NO reemplaza** las alertas ni indicaciones oficiales del **Servicio Meteorológico Nacional (SMN)** (`https://www.smn.gob.ar/alertas`), **Defensa Civil PBA**, **Bomberos Voluntarios** ni **Prefectura Naval Argentina**.

---

## Stack técnico aprobado

| Capa | Tecnología | Referencia |
| :--- | :--- | :--- |
| **Frontend PWA** | React + Vite + TypeScript estricto + `vite-plugin-pwa` (Workbox) | [`ADR-001`](docs/adr/ADR-001-frontend-pwa-react-vite-ts.md) |
| **Proxy BFF & Hosting** | Vercel Hobby (Node.js con Web `Request`/`Response`, portable a Cloudflare Workers) | [`ADR-002`](docs/adr/ADR-002-bff-proxy-hosting-y-cache.md) |
| **Mapas** | MapLibre GL JS (BSD-3-Clause) + OpenFreeMap (`liberty` y `dark`) | [`ADR-003`](docs/adr/ADR-003-motor-de-mapas-y-teselas.md) |
| **Fuentes de datos** | Open-Meteo (Forecast, Air Quality, Geocoding, Flood/GloFAS), INA SIyAH (hidrometría real Paraná/PNA), MET Norway (fallback), NASA FIRMS (VIIRS NRT) | [`ADR-004`](docs/adr/ADR-004-fuentes-de-datos-y-estrategia-pba.md), [`ADR-006`](docs/adr/ADR-006-hidrometria-real-ina-y-resiliencia-sre.md) |
| **Contratos y Riesgo** | Zod + motor determinístico puro en `shared/risk/` (Modelo Hidrológico v2) | [`ADR-005`](docs/adr/ADR-005-modelo-de-riesgo-inundacion-e-incendio.md), [`ADR-007`](docs/adr/ADR-007-modelo-hidrologico-v2-sudestada-y-topologia.md) |
| **Calidad y CI** | ESLint, Prettier, Vitest, Playwright, GitHub Actions | [`docs/09`](docs/09-testing-y-calidad.md), [`docs/10`](docs/10-devops-y-despliegue.md) |

---

## Estructura del repositorio

```text
dev-tiempo/
├── .github/workflows/    # CI/CD en GitHub Actions (Fase 3)
├── .vscode/              # Configuración recomendada del editor y depuración
├── api/                  # Proxy BFF (/api/weather, /api/flood, /api/wildfire, /api/geocode)
├── docs/                 # Documentación técnica completa (00 a 12), fuentes.md y ADRs
├── public/icons/         # Iconos y recursos públicos PWA
├── shared/               # Esquemas Zod, constantes PBA y motor determinístico de riesgo
├── src/                  # Frontend PWA modular (weather, flood, wildfire, alerts, map, geolocation, settings)
├── tests/                # Pruebas unitarias, integración, contrato y E2E Playwright
├── .env.example          # Plantilla documentada de variables de entorno
└── AGENTS.md             # Reglas y convenciones para agentes IA
```

---

## Índice de documentación

- **Registro de verificación:** [`docs/fuentes.md`](docs/fuentes.md)
- **ADRs aprobados:** [`ADR-001`](docs/adr/ADR-001-frontend-pwa-react-vite-ts.md) · [`ADR-002`](docs/adr/ADR-002-bff-proxy-hosting-y-cache.md) · [`ADR-003`](docs/adr/ADR-003-motor-de-mapas-y-teselas.md) · [`ADR-004`](docs/adr/ADR-004-fuentes-de-datos-y-estrategia-pba.md) · [`ADR-005`](docs/adr/ADR-005-modelo-de-riesgo-inundacion-e-incendio.md) · [`ADR-006`](docs/adr/ADR-006-hidrometria-real-ina-y-resiliencia-sre.md) · [`ADR-007`](docs/adr/ADR-007-modelo-hidrologico-v2-sudestada-y-topologia.md)
- **Especificación técnica completa:**
  - [`00-vision-y-alcance.md`](docs/00-vision-y-alcance.md)
  - [`01-requisitos.md`](docs/01-requisitos.md)
  - [`02-historias-de-usuario.md`](docs/02-historias-de-usuario.md)
  - [`03-arquitectura.md`](docs/03-arquitectura.md)
  - [`04-apis-y-fuentes.md`](docs/04-apis-y-fuentes.md)
  - [`05-modelo-de-datos.md`](docs/05-modelo-de-datos.md)
  - [`06-diseno-ux-ui.md`](docs/06-diseno-ux-ui.md)
  - [`07-logica-de-riesgo.md`](docs/07-logica-de-riesgo.md)
  - [`08-seguridad-y-privacidad.md`](docs/08-seguridad-y-privacidad.md)
  - [`09-testing-y-calidad.md`](docs/09-testing-y-calidad.md)
  - [`10-devops-y-despliegue.md`](docs/10-devops-y-despliegue.md)
  - [`11-roadmap.md`](docs/11-roadmap.md)
  - [`12-accesibilidad-e-i18n.md`](docs/12-accesibilidad-e-i18n.md)
  - [`informe-de-verificacion.md`](docs/informe-de-verificacion.md) *(Fase 4 — QA, seguridad, Lighthouse y guía de despliegue)*

---

## Arranque local rápido (`npm install && npm run dev`)

Tanto el servidor de desarrollo (`npm run dev`) como la vista previa de producción compilada (`npm run build && npm run preview`) incluyen un middleware local para `/api/*` conectado a los mismos handlers Web (`Request`/`Response`) de `api/`, por lo que podés levantar frontend + BFF en un solo comando sin iniciar sesión en Vercel CLI:

```bash
cp .env.example .env.local
npm install
npm run dev
```

- **Frontend + `/api/*` en desarrollo:** `http://localhost:5173` (también compatible con `npx vercel dev` en `http://localhost:3000`).
- **Build de producción + PWA + Service Worker + CSP local:** `npm run build && npm run preview` (`http://localhost:4173`).
- **Diagnóstico local sin secretos:** `GET /api/health`.
- **Verificación de calidad:** `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test:coverage` y `npm run test:e2e`.
- Si `FIRMS_MAP_KEY` queda vacía en `.env.local`, `/api/wildfire` y `/api/wildfire/hotspots` degradan de forma tipada (`configStatus: "MISSING_CONFIG"`) sin interrumpir el resto de la aplicación.

## Configuración de variables de entorno

Copiá [`.env.example`](.env.example) a `.env.local` (ignorado por Git) y completá tus valores locales:

- `FIRMS_MAP_KEY`: clave gratuita de NASA FIRMS solicitada solo con email en https://firms.modaps.eosdis.nasa.gov/api/map_key/ (ver guía detallada en [`docs/04-apis-y-fuentes.md`](docs/04-apis-y-fuentes.md)).
- `MET_USER_AGENT`: identificador de aplicación con contacto exigido por los Terms of Service de MET Norway.
- `UPSTREAM_TIMEOUT_MS`: timeout HTTP upstream en milisegundos (por defecto `6000`).

---

## Licencia y atribuciones

- Código fuente bajo licencia **[MIT](LICENSE)**.
- Datos provistos bajo sus respectivas licencias abiertas: **Open-Meteo (CC BY 4.0)**, **MET Norway (CC BY 4.0)**, **Copernicus GloFAS y CAMS (CC BY 4.0)**, **NASA FIRMS (LANCE/ESDIS)** y **OpenFreeMap / OpenMapTiles / OpenStreetMap**.
