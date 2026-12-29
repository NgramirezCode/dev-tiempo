# 12 · Accesibilidad (WCAG 2.1 AA) e Internacionalización (`es-AR`)

> **Estado del documento:** Aprobado para Fase 2  
> **Fecha:** 2026-12-29  
> **Idioma por defecto:** Español de Argentina (`es-AR`) · **Huso horario por defecto:** `America/Argentina/Buenos_Aires` (UTC-3).

---

## 1. Internacionalización (i18n) y localización `es-AR`

Aunque el MVP se entrega en **español (`es-AR`)**, todos los textos visibles se centralizan en un catálogo de mensajes (`src/i18n/es-AR.ts`) con una función liviana `t(key, params)` sin dependencias pesadas. Esto permite incorporar otros locales en el futuro sin reescribir componentes y evita cadenas sueltas en JSX.

### 1.1 Reglas lingüísticas y de formato `es-AR`
- **Idioma del documento HTML:** `<html lang="es-AR">`.
- **Tono y vocabulario:** Claro, directo y natural para Argentina (ej. *"Pronóstico"*, *"Sensación térmica"*, *"Ráfagas"*, *"Lluvia acumulada"*, *"Focos activos"*, *"Sin conexión"*, *"Reintentar"*, *"Volver a San Pedro"*).
- **Formato numérico (`Intl.NumberFormat('es-AR')`):**
  - Separador decimal: coma (`,`) — ej. `23,2 °C`, `4,6 μg/m³`.
  - Separador de miles: punto (`.`) — ej. `42.363 m³/s`, `47.452 hab.`.

### 1.2 Manejo estricto de fechas y zona horaria (Caso borde #7)
Todas las fechas visibles se formatean mediante un único módulo `shared/utils/datetime.ts` basado en `Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', ... })`:
- **Regla de oro:** El resultado debe ser idéntico sin importar si el sistema operativo del usuario está configurado en UTC-3, UTC o Europa.
- **Etiqueta explícita:** Toda hora de actualización, pronóstico horario y pasada satelital VIIRS muestra la referencia de zona horaria (`UTC-3`, p. ej. *"Actualizado: 29/12 14:30 (UTC-3)"* o *"Pasada satelital: 28/12 14:42 UTC-3"*).
- **Fechas diarias (GloFAS / Daily Forecast):** Se parsean como fechas calendario (`YYYY-MM-DD`) sin aplicar desplazamientos locales que corran el día hacia atrás (evita el clásico bug de `new Date("2026-12-29")` que en UTC-3 muestra `28/12`).

---

## 2. Conversión y presentación de unidades

Las mediciones se almacenan internamente siempre en el **sistema métrico SI/estándar** (`°C`, `km/h`, `mm`, `m³/s`, `μg/m³`, `km`, `MW`) y se convierten únicamente en la capa de presentación según `preferences`:

| Magnitud | Unidad por defecto (`es-AR`) | Alternativa configurable | Fórmula exacta de conversión | Precisión visual |
| :--- | :---: | :---: | :--- | :---: |
| **Temperatura / Sensación** | `°C` | `°F` | $T_{°F} = T_{°C} \times \frac{9}{5} + 32$ | 1 decimal (o entero en tarjetas compactas) |
| **Viento / Ráfagas** | `km/h` | `m/s` | $V_{m/s} = \frac{V_{km/h}}{3{,}6}$ | Entero en `km/h`, 1 decimal en `m/s` |
| **Precipitación** | `mm` | — *(fija en MVP)* | — | 1 decimal (`0,0 mm`) |
| **Caudal fluvial** | `m³/s` | — *(fija en MVP)* | — | Entero con miles (`42.363 m³/s`) |
| **Material particulado** | `μg/m³` | — *(fija en MVP)* | — | 1 decimal (`4,6 μg/m³`) |
| **Distancia a focos** | `km` | — *(fija en MVP)* | — | 1 decimal si `< 10 km`, entero si `≥ 10 km` |

---

## 3. Requisitos de accesibilidad (WCAG 2.1 Nivel AA)

### 3.1 Semántica HTML y estructura por regiones (`landmarks`)
- Uso estricto de `<header>`, `<nav aria-label="Navegación principal">`, `<main id="main-content">`, `<section aria-labelledby="...">`, `<aside>` y `<footer>`.
- Enlace **"Saltar al contenido principal"** (`skip-link`) visible al recibir foco por teclado (`Tab`).
- Jerarquía única y ordenada de encabezados (`<h1>` para ubicación/vista principal, `<h2>` para módulos de sección, `<h3>` para sub-bloques), sin saltos de nivel.

### 3.2 Color, contraste y daltonismo (Nunca solo color)
- Todo par texto/fondo cumple **contraste ≥ 4,5:1** en texto normal y **≥ 3:1** en texto grande e iconos de estado (paleta matemáticamente verificada en `docs/06-diseno-ux-ui.md`).
- Los 4 niveles de riesgo (`low`, `moderate`, `high`, `very_high`) se diferencian siempre mediante **triple codificación**:
  1. **Color** de fondo/borde/texto contrastado.
  2. **Icono geométrico distinto** (tilde/escudo `Bajo`, triángulo alerta `Moderado`, signo exclamación doble `Alto`, octágono/flama crítica `Muy Alto`).
  3. **Etiqueta textual explícita** (`Riesgo Bajo`, `Riesgo Moderado`, `Riesgo Alto`, `Riesgo Muy Alto`).

### 3.3 Operabilidad 100 % por teclado y gestión de foco
- Todos los controles interactivos (buscador, selector de ubicación, botón GPS, pestañas, switches de capas del mapa, chips de favoritos, botones de tema/unidades y modales/drawers) son elementos nativos (`<button>`, `<a>`, `<input>`, `<select>`) alcanzables con `Tab` / `Shift+Tab` y activables con `Enter` / `Space`.
- Anillo de foco visible de alto contraste (`outline: 2px solid var(--color-focus); outline-offset: 2px;`) usando `:focus-visible`.
- En el buscador modal/drawer de localidades:
  - Patrón ARIA combobox/listbox (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`) navegable con flechas `↑`/`↓`, `Enter` para elegir y `Escape` para cerrar restaurando el foco al botón disparador.
- Tamaño mínimo táctil y de clic: **44 × 44 px** en móvil para botones de navegación, filtros de capas y cerrar popups.

### 3.4 Lectores de pantalla, regiones vivas (`aria-live`) y accesibilidad del mapa
- **Actualizaciones dinámicas y alertas:**
  - Banners de error o modo offline: `role="alert"` (`aria-live="assertive"` solo para fallos críticos o cambio a offline).
  - Avisos no disruptivos (ej. *"Datos actualizados a las 14:30 UTC-3"*, *"Localidad agregada a favoritos"*): `role="status"` (`aria-live="polite"`).
  - Estados de carga: `aria-busy="true"` en la sección afectada y texto accesible *"Cargando datos climáticos..."*.
- **Accesibilidad específica del Mapa WebGL (MapLibre GL JS):**
  - El canvas WebGL no es legible directamente por lectores de pantalla. Por ello:
    1. El contenedor del mapa declara `role="region"` y `aria-label="Mapa interactivo de Provincia de Buenos Aires con focos de calor y riesgo hidrológico"`.
    2. Los controles de zoom, centrar en ubicación activa y conmutadores de capas (`checkbox`/`switch` con `aria-checked`) están implementados fuera del canvas con HTML nativo accesible.
    3. Debajo/junto al mapa existe un botón o pestaña **"Ver focos como tabla accesible"** (sincronizada con los mismos filtros activos) que lista cada foco con distancia, rumbo, fecha UTC-3, satélite y confianza, garantizando equivalencia funcional total para usuarios de lector de pantalla o teclado.
- **Preferencia de movimiento reducido:** Respetar `@media (prefers-reduced-motion: reduce)` desactivando animaciones de transición, pulsos en marcadores y animaciones `flyTo` del mapa (usando `jumpTo` directo).

---

## 4. Checklist de verificación de accesibilidad (Fase 4)
1. Lighthouse Accessibility score **≥ 90** en escritorio y móvil, tanto en modo claro como oscuro.
2. Recorrido completo de la aplicación usando **únicamente teclado** (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, flechas) sin trampas de foco.
3. Inspección de encabezados, `aria-live`, etiquetas de botones con icono (`aria-label`) y comportamiento con `zoom 200 %` sin scroll horizontal destructivo.
