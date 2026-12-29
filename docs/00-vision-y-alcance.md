# 00 · Visión y Alcance — `dev-tiempo` (AlertaClima)

> **Estado del documento:** Aprobado para Fase 2  
> **Fecha:** 2026-12-29  
> **Nombre visible provisional:** `AlertaClima` (configurable mediante `VITE_APP_NAME`)  
> **Ámbito geográfico:** Provincia de Buenos Aires (PBA) + margen del Delta del Paraná  
> **Ubicación inicial por defecto:** San Pedro, Buenos Aires (`-33.6795, -59.6669`)

---

## 1. Problema concreto en la Provincia de Buenos Aires

Quien vive o se desplaza habitualmente en el norte bonaerense y la Provincia de Buenos Aires —y en particular en **San Pedro** y localidades ribereñas del Paraná y la llanura pampeana— enfrenta cuatro fenómenos hidrometeorológicos y ambientales recurrentes cuya información hoy aparece fragmentada en portales lentos, poco amigables en celular o sin integración territorial:

1. **Tormentas convectivas y lluvias intensas en llanura:** Eventos de lluvia acumulada en 24–72 horas provocan anegamientos rápidos en zonas urbanas, caminos rurales y cuencas de bajo gradiente (río Arrecifes, río Luján, cuenca del Salado).
2. **Crecidas fluviales del Río Paraná y el Delta:** El caudal en el corredor Paraná–San Pedro–Zárate responde a lluvias ocurridas cientos de kilómetros aguas arriba; un usuario local necesita ver no solo la lluvia local, sino si el caudal del río supera sus valores habituales.
3. **Incendios de pastizales e islas del Delta del Paraná:** Quemas en las islas frente a San Pedro, Baradero, San Nicolás y Zárate generan episodios frecuentes de **humo denso** con deterioro brusco de la calidad del aire (`PM2.5`, `US AQI`), incluso cuando no hay fuego en el continente.
4. **Dispersión de fuentes y falta de contexto explicable:** Consultar por separado pronóstico por hora, caudal fluvial, focos satelitales de calor, calidad del aire y alertas del SMN resulta lento en emergencias cotidianas y difícil de interpretar sin umbrales claros.

**AlertaClima (`dev-tiempo`)** resuelve esta fragmentación reuniendo en una única **Progressive Web App (PWA)** rápida, instalable, gratuita y de uso personal la lectura integrada del clima, el riesgo de inundación, el peligro de incendios/humo y un mapa interactivo enfocado en PBA.

---

## 2. Perfil de usuario y contexto de uso

| Dimensión | Definición |
| :--- | :--- |
| **Perfil principal** | Usuario personal residente o frecuente en **San Pedro** y localidades de la **Provincia de Buenos Aires**. |
| **Dispositivos** | Teléfono móvil (Android/iOS en navegador o instalada como PWA en pantalla de inicio) y computadora de escritorio (Chrome, Edge, Firefox, Safari). |
| **Conectividad esperada** | Redes móviles 4G/LTE intermitentes en ruta o zona ribereña, además de Wi-Fi domiciliario; se requiere consulta del último estado en caché cuando se pierde señal. |
| **Frecuencia de uso** | Revisión diaria rápida (pronóstico + badge compacto de humo/aire) y consulta intensiva ante tormentas fuertes, crecidas del Paraná o presencia de humo de islas. |
| **Huso horario e idioma** | Español rioplatense (`es-AR`), huso horario `America/Argentina/Buenos_Aires` (UTC-3), unidades métricas por defecto (`°C`, `km/h`, `mm`, `m³/s`, `μg/m³`). |

---

## 3. Objetivos del MVP

1. **Lectura inmediata en menos de 3 segundos (4G):** Mostrar al abrir la app las condiciones actuales, pronóstico horario/diario, **badge compacto de calidad del aire/humo** y las tarjetas resumidas de riesgo de inundación e incendio para **San Pedro** (o la ubicación seleccionada/GPS autorizada).
2. **Integración verificada a costo USD 0 estricto:** Operar íntegramente con APIs públicas verificadas (`docs/fuentes.md`), mapas vectoriales sin clave (`MapLibre GL JS` + `OpenFreeMap`) y hosting gratuito (`Vercel Hobby`), sin tarjeta de crédito ni servicios pagos.
3. **Motor de riesgo determinístico y transparente:** Traducir variables físicas (lluvia acumulada, caudal GloFAS, regla 30-30-30, focos VIIRS y PM2.5) en 4 niveles comprensibles (`Bajo`, `Moderado`, `Alto`, `Muy Alto`) explicando siempre **por qué** se llegó a ese nivel.
4. **Mapa interactivo enfocado en PBA + Delta:** Permitir activar/desactivar capas de focos de calor satelitales (NASA FIRMS sobre el bbox `-63.5,-41.1,-56.6,-33.1`), indicador hidrológico y calidad del aire en modo claro y oscuro.
5. **Resiliencia ante fallos y conectividad intermitente:** Degradación controlada (fallback a MET Norway si falla Open-Meteo Forecast, operación parcial si falta `FIRMS_MAP_KEY`, caché offline en el dispositivo) con atribución y marcas de tiempo visibles.
6. **Portabilidad arquitectónica:** Diseñar el BFF en `api/` sobre interfaces estándar Web (`Request`/`Response`) para habilitar migración limpia a Cloudflare Pages + Workers si el uso dejara de ser personal (ver `ADR-002`).

---

## 4. No-objetivos (fuera de alcance del MVP)

Para preservar foco, calidad y presupuesto USD 0, quedan explícitamente **excluidos del MVP**:

- **Sin cuentas de usuario, autenticación ni base de datos remota:** Toda preferencia (tema, unidades, ubicación activa, localidades favoritas y caché offline) persiste localmente en el navegador (`localStorage` / IndexedDB).
- **Sin notificaciones push en segundo plano (Web Push / SMS / WhatsApp):** Requieren infraestructura de colas/cron persistente y gestión de suscripciones; se reservan para una iteración futura (`docs/11-roadmap.md`).
- **Sin reemplazo de organismos oficiales:** La aplicación **NO** es un sistema oficial de alerta temprana ni reemplaza al Servicio Meteorológico Nacional (SMN), Defensa Civil PBA, Bomberos Voluntarios ni Prefectura Naval Argentina.
- **Sin integración no verificada de endpoints internos:** No se consumirá `ws.smn.gob.ar` ni endpoints no documentados del INA en el MVP (ambos figuran como `NO VERIFICADO` en `docs/fuentes.md`). En su lugar se brindan avisos estimados transparentes y acceso directo al SAT oficial del SMN (`https://www.smn.gob.ar/alertas`).
- **Sin cobertura global garantizada de alertas locales:** Aunque Open-Meteo devuelve clima global, los umbrales de riesgo, el bounding box de focos FIRMS (`-63.5,-41.1,-56.6,-33.1`) y la priorización de búsqueda están calibrados exclusivamente para **Provincia de Buenos Aires y el Delta del Paraná**.
- **Sin historial analítico multi-año en servidor ni pronóstico de mareas/sudestada hidrodinámica:** Quedan documentados como posibles evoluciones futuras.

---

## 5. Alcance geográfico y parámetros fundacionales

| Parámetro | Valor aprobado | Referencia |
| :--- | :--- | :--- |
| **Ubicación inicial** | San Pedro, Buenos Aires (`-33.6795, -59.6669`) | `ADR-004` |
| **Bounding Box PBA + Delta** | `-63.5,-41.1,-56.6,-33.1` (`Oeste,Sur,Este,Norte`) | `ADR-002`, `ADR-004` |
| **Zona horaria por defecto** | `America/Argentina/Buenos_Aires` (UTC-3) | `ADR-004` |
| **Estilos de mapa** | OpenFreeMap `liberty` (claro) y `dark` (oscuro) | `ADR-003` |
| **Idioma por defecto** | Español Argentina (`es-AR`) | `docs/12-accesibilidad-e-i18n.md` |

---

## 6. Métricas de éxito del MVP

| Categoría | Métrica objetivo | Cómo se verifica (Fase 4) |
| :--- | :--- | :--- |
| **Rendimiento** | Carga inicial interactiva (FCP/LCP) **< 3,0 s** en perfil 4G simulado; mapa MapLibre cargado en _lazy loading_ sin bloquear la portada. | Lighthouse mobile (throttling 4G) + inspección de bundles Vite. |
| **Costo operativo** | **USD 0,00 / mes**, 0 tarjetas registradas, consumo mensual dentro de cuotas gratuitas (Vercel Hobby, Open-Meteo, MET Norway, NASA FIRMS, OpenFreeMap). | Revisión de arquitectura, variables de entorno y política de caché (`ADR-002`). |
| **Transparencia y veracidad** | **100 %** de las pantallas de datos muestran fuente, licencia/atribución y fecha-hora de última actualización en UTC-3 (con aviso explícito cuando los datos están en caché o degradados). | Checklist visual y pruebas E2E Playwright. |
| **Calidad técnica** | Cobertura de tests unitarios **≥ 90 %** en `shared/risk/` y normalizadores; 0 errores de TypeScript estricto y ESLint. | Vitest coverage report + CI en GitHub Actions. |
| **Accesibilidad** | Cumplimiento **WCAG 2.1 AA** (contraste ≥ 4,5:1 texto normal / ≥ 3:1 texto grande e iconos, navegación completa por teclado, score Lighthouse Accessibility ≥ 90). | Auditoría Lighthouse + pruebas manuales de teclado y contraste. |
| **Resiliencia** | **7/7 casos borde** cubiertos con pruebas automatizadas o verificación guiada (offline, API caída, 429, GPS denegado, datos incompletos, zona fuera de PBA, cambio de huso horario). | Suite de integración/E2E y `informe-de-verificacion.md`. |

---

## 7. Referencias vinculantes

- [`docs/fuentes.md`](fuentes.md) — Registro oficial de APIs, límites y licencias verificadas.
- [`docs/adr/ADR-001-frontend-pwa-react-vite-ts.md`](adr/ADR-001-frontend-pwa-react-vite-ts.md) a [`ADR-005`](adr/ADR-005-modelo-de-riesgo-inundacion-e-incendio.md) — Decisiones arquitectónicas aprobadas en Fase 1.
