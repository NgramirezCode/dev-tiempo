# AGENTS.md — Reglas y Convenciones para Agentes IA en `dev-tiempo`

Este repositorio alberga **dev-tiempo** (nombre visible provisional: **AlertaClima**), una PWA personal gratuita (USD 0) de clima, calidad del aire/humo, riesgo de inundación e incendios enfocada en la **Provincia de Buenos Aires (PBA)** con ubicación inicial en **San Pedro (`-33.6795, -59.6669`)**.

Todo agente IA o colaborador debe leer y respetar estas reglas antes de proponer o editar código o documentación.

---

## 1. Documentación fuente de verdad (lectura obligatoria)

Antes de modificar cualquier módulo, consultá:
1. [`docs/fuentes.md`](docs/fuentes.md) — Fuentes, límites, licencias y estado `VERIFICADO` / `NO VERIFICADO`.
2. [`docs/adr/`](docs/adr/) — Decisiones vinculantes (`ADR-001` a `ADR-005`).
3. [`docs/03-arquitectura.md`](docs/03-arquitectura.md) — Límites de capas y estrategia de caché.
4. [`docs/05-modelo-de-datos.md`](docs/05-modelo-de-datos.md) — Contratos TypeScript + Zod.
5. [`docs/07-logica-de-riesgo.md`](docs/07-logica-de-riesgo.md) — Fórmulas y umbrales exactos de riesgo.

---

## 2. Reglas innegociables

1. **Regla de Veracidad:** Prohibido inventar endpoints, parámetros, columnas CSV, límites gratuitos, ratios de contraste o licencias. Todo dato externo debe existir en `docs/fuentes.md` o verificarse primero contra documentación oficial y registrarse allí con URL y fecha. Lo no confirmado se etiqueta como `NO VERIFICADO`.
2. **Presupuesto USD 0 estricto:** Nunca introducir servicios pagos, claves que exijan tarjeta de crédito, cuentas de usuario ni bases de datos remotas en el MVP.
3. **Prohibición total de secretos en el repo:**
   - Nunca escribir claves reales (`FIRMS_MAP_KEY` u otras) en ningún archivo ni log.
   - Nunca anteponer `VITE_` a secretos de servidor.
   - Toda variable de entorno nueva debe documentarse en `.env.example`.
4. **Prohibido usar `tile.openstreetmap.org`:** El stack cartográfico aprobado es **MapLibre GL JS + OpenFreeMap** (`liberty` y `dark`) según `ADR-003`.
5. **No inventar alertas oficiales:** `ws.smn.gob.ar` y la API REST del INA están marcados como `NO VERIFICADO`. Todos los avisos generados por la app son **avisos estimados (no oficiales)** con enlace directo a `https://www.smn.gob.ar/alertas` y descargo legal explícito.
6. **Idioma:**
   - Documentación, textos de UI, mensajes al usuario y descripciones de PR/commit: **español (`es-AR`)**.
   - Identificadores de código, nombres de archivos técnicos, carpetas de código y tipos/esquemas: **inglés**.

---

## 3. Arquitectura y fronteras de importación

```text
dev-tiempo/
├── src/        # Frontend PWA React + Vite + TS (solo importa de src/ y shared/)
├── api/        # Proxy BFF Node.js con interfaces Web Request/Response (solo importa de api/_lib/ y shared/)
├── shared/     # Constantes PBA, esquemas Zod y motor determinístico de riesgo (sin dependencias DOM ni Node)
├── tests/      # unit/, integration/, contract/, e2e/
├── public/     # Iconos PWA y estáticos
└── docs/       # Documentación técnica y ADRs
```

- **Frontera estricta:** `src/` **NUNCA** importa de `api/`; `api/` **NUNCA** importa de `src/`; `shared/` es TypeScript puro isomórfico.
- **Portabilidad del BFF (`ADR-002`):** Escribir endpoints en `api/` con `export async function GET(request: Request): Promise<Response>` y leer variables únicamente vía `api/_lib/env.ts` para preservar migración limpia a Cloudflare Workers.
- **Constantes geográficas vinculantes:**
  - San Pedro por defecto: `-33.6795, -59.6669`
  - BBOX PBA + Delta del Paraná: `-63.5,-41.1,-56.6,-33.1`
  - Huso horario por defecto: `America/Argentina/Buenos_Aires` (UTC-3)

---

## 4. Convenciones de código y commits

- **TypeScript:** `strict: true`, sin `any` implícito ni `as any` sin justificación.
- **Validación:** Todo payload externo y parámetro de entrada en `/api/*` se valida con **Zod**.
- **Conventional Commits obligatorios:**
  - `feat(scope): ...` — Nueva funcionalidad
  - `fix(scope): ...` — Corrección de bug
  - `docs(scope): ...` — Documentación o ADRs
  - `chore(scope): ...` — Scaffolding, dependencias, configuración
  - `test(scope): ...` — Pruebas unitarias, integración, contrato o E2E
  - `refactor(scope): ...` — Refactor sin cambio funcional
  - `ci(scope): ...` — Workflows de GitHub Actions / despliegue
- **Commits atómicos:** Separar scaffolding/configuración, documentación y cambios de código en commits enfocados.

---

## 5. Comandos estándar (habilitados al inicializar Fase 3)

Una vez aprobada e implementada la Fase 3 (`package.json`), los comandos oficiales del repositorio serán:

| Comando | Propósito |
| :--- | :--- |
| `npm run dev` | Servidor de desarrollo Vite (frontend PWA) |
| `npx vercel dev` | Frontend + BFF `/api/*` en local (`http://localhost:3000`) |
| `npm run lint` | ESLint sobre `src/`, `api/`, `shared/`, `tests/` |
| `npm run format:check` | Verificación de formato Prettier |
| `npm run typecheck` | `tsc --noEmit` en modo estricto |
| `npm run test` | Suite Vitest (unitarias + integración + contrato) |
| `npm run test:coverage` | Cobertura Vitest (umbral ≥ 90 % en `shared/risk/`) |
| `npm run test:e2e` | Suite E2E Playwright |
| `npm run build` | Build de producción Vite + PWA |
