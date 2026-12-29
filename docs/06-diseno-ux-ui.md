# 06 · Diseño UX/UI, Flujos, Wireframes y Sistema de Diseño

> **Estado del documento:** Aprobado para Fase 2  
> **Fecha:** 2026-12-29  
> **Principio rector:** Diseño *mobile-first*, alta densidad informativa sin ruido visual, accesibilidad WCAG 2.1 AA en modo claro/oscuro y comunicación transparente del riesgo (nunca solo color).

---

## 1. Arquitectura de información y flujo de navegación

La aplicación organiza sus pantallas en **4 destinos principales** (barra inferior fija en móvil / barra lateral o superior compacta en escritorio) más un **drawer/modal de ubicación** accesible desde cualquier vista:

```mermaid
flowchart TD
    HDR["Cabecera global\n[Ubicación activa: San Pedro ▾] [GPS] [Actualizar] [Tema]"]

    HDR --> LOC["Modal / Drawer de Ubicaciones\nBuscador PBA (/api/geocode) +\nFavoritos locales + Volver a San Pedro"]

    NAV["Navegación principal (4 vistas)"]
    NAV --> V1["1. Inicio (Resumen)\nClima actual + Badge compacto Aire/Humo +\nTarjetas Riesgo Inundación & Incendio +\nPronóstico 48h y 7d"]
    NAV --> V2["2. Riesgos y Avisos\nDetalle Inundación (lluvia + GloFAS) +\nDetalle Incendios/Humo (30-30-30, VIIRS, PM2.5) +\nAvisos estimados + Botón SAT SMN"]
    NAV --> V3["3. Mapa PBA (Lazy)\nMapLibre GL JS + OpenFreeMap (liberty/dark)\nCapas: Focos FIRMS, Hidrología, Humo\n+ Vista alternativa en tabla"]
    NAV --> V4["4. Ajustes y Fuentes\nTema, Unidades (°C/°F, km/h/m/s),\nEstado de APIs, Licencias, Privacidad,\nBorrar datos locales"]

    V1 -->|"Clic en badge Aire/Humo o tarjetas Riesgo"| V2
    V2 -->|"Clic en Ver en mapa"| V3
```

---

## 2. Wireframes de vistas clave

### 2.1 Portada — Vista Inicio (Móvil 390 px)

```text
+--------------------------------------------------+
| [📍 San Pedro, BA ▾]      [🎯]  [↻]  [🌙]       | <- Cabecera fija (44px touch targets)
+--------------------------------------------------+
| (Banner condicional: Offline / Degradado / PBA)  | <- Solo visible cuando aplica
+--------------------------------------------------+
|  CLIMA ACTUAL · 29/12 14:30 (UTC-3)              |
|   ☀️  23,2 °C        Sensación: 24,4 °C          |
|   Despejado          Humedad: 76 %               |
|                      Viento: 15 km/h NNE         |
|                      Ráfagas: 28 km/h            |
|  Fuente: Open-Meteo (CC BY 4.0)                  |
+--------------------------------------------------+
|  [💨 Aire / Humo: BUENA · US AQI 23 · PM2.5 4,6] | <- Badge/tarjeta compacta clicable
|  Ver detalle de humo (CAMS) →                    |
+--------------------------------------------------+
|  +--------------------+  +--------------------+  |
|  | 🌊 INUNDACIÓN      |  | 🔥 INCENDIOS/HUMO  |  | <- Tarjetas de riesgo (color+icono+texto)
|  | [▲ MODERADO]       |  | [✓ BAJO]           |  |
|  | Lluvia 24h: 12 mm  |  | Focos ≤15km: 0     |  |
|  | Paraná: 19.200 m³/s|  | 30-30-30: 1/3      |  |
|  | Ver detalle →      |  | Ver detalle →      |  |
|  +--------------------+  +--------------------+  |
+--------------------------------------------------+
|  AVISOS ESTIMADOS (0 activos)                    |
|  Sin avisos activos · [Consultar SAT SMN ↗]      |
+--------------------------------------------------+
|  PRÓXIMAS 48 HORAS (UTC-3)                       |
|  [15h 25° 0%] [16h 26° 10%] [17h 27° 20%] →      | <- Scroll horizontal accesible
+--------------------------------------------------+
|  PRÓXIMOS 7 DÍAS                                 |
|  Hoy    ⛅  20° / 31°   0,0 mm   18%             |
|  Mié 30 ⛈️  16° / 25°   6,6 mm   86%             |
|  Jue 31 ☀️  13° / 24°   0,0 mm    0%             |
+--------------------------------------------------+
|  ⓘ Herramienta informativa personal. No reemplaza|
|  al SMN, Defensa Civil PBA, Bomberos ni Prefectura|
+--------------------------------------------------+
|  [ Inicio ]  [ Riesgos ]  [ Mapa ]  [ Ajustes ]  | <- Bottom navigation
+--------------------------------------------------+
```

### 2.2 Vista Mapa Interactivo PBA (Escritorio / Móvil)

```text
+-------------------------------------------------------------------+
|  [← Volver]  Mapa PBA · San Pedro y Delta     [Tabla accesible]   |
+-------------------------------------------------------------------+
|  Capas: [☑ Focos FIRMS (4)] [☑ Hidrología] [☐ Humo/Aire]         |
|  Filtro confianza: [Todos] [Alta/Nominal]   Ventana: [24h] [48h] |
+-------------------------------------------------------------------+
|                                                                   |
|     (Canvas MapLibre GL JS · OpenFreeMap liberty / dark)          |
|         • Marcador ubicación activa (San Pedro)                   |
|         • Anillos de referencia opcionales 15 km y 50 km          |
|         • Focos VIIRS: color + forma por confianza y tamaño FRP   |
|                                                                   |
|          +---------------------------------------+                |
|          | 🔥 Foco VIIRS (NOAA-20)               |                |
|          | Confianza: Alta · FRP: 28,4 MW        |                |
|          | Pasada: 28/12 14:42 (UTC-3)           |                |
|          | Distancia: 11,4 km al NE de San Pedro |                |
|          +---------------------------------------+                |
|                                                                   |
|  [+][-][🎯 Centrar]   OpenFreeMap · © OpenMapTiles · OSM         |
+-------------------------------------------------------------------+
```

### 2.3 Panel de Avisos y Detalle de Riesgos

```text
+--------------------------------------------------+
|  ⚠️ AVISO ESTIMADO (NO OFICIAL) · ALTO           |
|  Tormenta eléctrica y ráfagas fuertes            |
|  Motivo: Código WMO 96 y ráfagas de 67 km/h      |
|  Ventana: Mié 30/12 06:00 – 18:00 (UTC-3)        |
|  • Asegurar objetos sueltos en patios/balcones   |
|  • Evitar circular por calles anegadas           |
|  [Verificar alerta oficial en SAT SMN ↗]         |
+--------------------------------------------------+
|  🌊 DETALLE INUNDACIÓN · Nivel: ALTO (62/100)    |
|  Sub-índice Pluvial: 58  |  Sub-índice Fluvial:44|
|  Lluvia 24h: 56 mm · 72h: 74 mm · 7d: 92 mm      |
|  Caudal GloFAS: 21.400 m³/s (p50: 13.995 m³/s)   |
|  [Gráfico simple 7d pasados + 14d previstos]     |
|  Factores: • Lluvia prevista 24h supera 50 mm    |
|  Limitaciones: GloFAS 5 km no modela desagües... |
+--------------------------------------------------+
|  🔥 DETALLE INCENDIOS Y HUMO · Nivel: MODERADO   |
|  Regla 30-30-30: 31°C [✓] · 42% [✗] · 22km/h [✗] |
|  Días sin lluvia (<2mm): 4 días                  |
|  Focos VIIRS: 0 en ≤15 km · 2 confiables en ≤50km|
|  Calidad del aire (CAMS ~45 km):                 |
|  US AQI: 68 (Moderada) · PM2.5: 19,2 μg/m³       |
|  PM10: 28,4 μg/m³ · CO: 245 μg/m³                |
+--------------------------------------------------+
```

### 2.4 Buscador y Favoritos (Modal / Drawer)

```text
+--------------------------------------------------+
|  Cambiar ubicación                          [✕]  |
+--------------------------------------------------+
|  [🔍 Buscar localidad en Buenos Aires...      ]  |
|  [🎯 Usar mi ubicación actual (GPS)]             |
+--------------------------------------------------+
|  RESULTADOS (PBA priorizada)                     |
|  • San Pedro · Partido de San Pedro, BA     [★]  |
|  • Zárate · Partido de Zárate, BA           [☆]  |
|  • Pergamino · Partido de Pergamino, BA     [☆]  |
+--------------------------------------------------+
|  MIS FAVORITOS (guardados en este dispositivo)   |
|  [★ San Pedro (Defecto)]  [★ Zárate]  [★ CABA]   |
+--------------------------------------------------+
```

---

## 3. Sistema de Diseño y Tokens

### 3.1 Tipografía, espaciado y elevación
- **Familia tipográfica:** Pila de sistema rápida sin descargas bloqueantes (`Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`) para cumplir carga < 3 s en 4G; `font-variant-numeric: tabular-nums` obligatorio en temperaturas, caudales, milímetros y horas.
- **Escala tipográfica:**
  - Dato hero (temperatura): `2.5rem` (40 px), peso `700`, `line-height: 1.1`.
  - Título de página (`h1`): `1.375rem` (22 px), peso `700`.
  - Título de tarjeta (`h2`): `1.0625rem` (17 px), peso `600`.
  - Cuerpo principal: `0.9375rem` (15 px), peso `400`, `line-height: 1.5`.
  - Metadatos / atribución / timestamps: `0.8125rem` (13 px), nunca menor a `12 px`.
- **Espaciado:** Base de `4 px` (`4`, `8`, `12`, `16`, `24`, `32`). Radio de tarjetas `12 px`, badges `9999 px` (pill), inputs/botones `10 px`.

### 3.2 Paleta de colores con contraste WCAG 2.1 AA verificado matemáticamente

Todos los pares de texto/fondo han sido calculados mediante la fórmula de luminancia relativa WCAG 2.1 (umbral AA texto normal `≥ 4,50:1`, AAA `≥ 7,00:1`):

#### Modo Claro (`light` — Mapa OpenFreeMap `liberty`)
| Token | Uso | Color texto / primer plano | Color fondo | Contraste verificado | Estado WCAG |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `--bg` / `--text-primary` | Fondo app y texto principal | `#0F172A` | `#F8FAFC` | **17,06 : 1** | PASS AAA |
| `--surface` / `--text-primary` | Tarjetas y encabezados | `#0F172A` | `#FFFFFF` | **17,85 : 1** | PASS AAA |
| `--surface` / `--text-secondary` | Subtítulos, unidades y timestamps | `#475569` | `#FFFFFF` | **7,58 : 1** | PASS AAA |
| `--primary` / `--surface` | Enlaces y botones fantasma | `#0369A1` | `#FFFFFF` | **5,93 : 1** | PASS AA |
| `--primary-btn` | Botón primario relleno | `#FFFFFF` | `#0369A1` | **5,93 : 1** | PASS AA |
| `--risk-low` | Badge/tarjeta Riesgo **Bajo** (`borde #10B981`) | `#065F46` | `#ECFDF5` | **7,29 : 1** | PASS AAA |
| `--risk-moderate` | Badge/tarjeta Riesgo **Moderado** (`borde #D97706`) | `#92400E` | `#FFFBEB` | **6,84 : 1** | PASS AA+ |
| `--risk-high` | Badge/tarjeta Riesgo **Alto** (`borde #EA580C`) | `#9A3412` | `#FFF7ED` | **6,88 : 1** | PASS AA+ |
| `--risk-very-high` | Badge/tarjeta Riesgo **Muy Alto** (`borde #DC2626`) | `#991B1B` | `#FEF2F2` | **7,60 : 1** | PASS AAA |

#### Modo Oscuro (`dark` — Mapa OpenFreeMap `dark`)
| Token | Uso | Color texto / primer plano | Color fondo | Contraste verificado | Estado WCAG |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `--bg` / `--text-primary` | Fondo app y texto principal | `#F1F5F9` | `#0B1120` | **17,19 : 1** | PASS AAA |
| `--surface` / `--text-primary` | Tarjetas y encabezados | `#F1F5F9` | `#111827` | **16,19 : 1** | PASS AAA |
| `--surface` / `--text-secondary` | Subtítulos y etiquetas | `#CBD5E1` | `#111827` | **11,95 : 1** | PASS AAA |
| `--surface` / `--text-muted` | Metadatos y atribuciones | `#94A3B8` | `#111827` | **6,92 : 1** | PASS AA+ |
| `--primary` / `--surface` | Enlaces y foco | `#38BDF8` | `#111827` | **8,28 : 1** | PASS AAA |
| `--primary-btn` | Botón primario relleno | `#0B1120` | `#38BDF8` | **8,79 : 1** | PASS AAA |
| `--risk-low` | Badge/tarjeta Riesgo **Bajo** (`borde #34D399`) | `#A7F3D0` | `#064E3B` | **7,58 : 1** | PASS AAA |
| `--risk-moderate` | Badge/tarjeta Riesgo **Moderado** (`borde #FBBF24`) | `#FDE68A` | `#451A03` | **12,03 : 1** | PASS AAA |
| `--risk-high` | Badge/tarjeta Riesgo **Alto** (`borde #FB923C`) | `#FED7AA` | `#431407` | **11,56 : 1** | PASS AAA |
| `--risk-very-high` | Badge/tarjeta Riesgo **Muy Alto** (`borde #F87171`) | `#FECACA` | `#450A0A` | **11,16 : 1** | PASS AAA |

---

## 4. Especificación obligatoria de estados de interfaz

Cada módulo (`weather`, `flood`, `wildfire`, `alerts`, `map`, `geolocation`) debe implementar explícitamente estos **5 estados**:

| Estado | Apariencia y comportamiento | Ejemplo de texto `es-AR` |
| :--- | :--- | :--- |
| **1. Carga (`loading`)** | Skeletons con las dimensiones exactas de cada tarjeta (evita Cumulative Layout Shift `CLS < 0,1`), `aria-busy="true"`. Si ya existe dato en `localStorage`, se muestra inmediatamente el dato local con indicador discreto "Actualizando..." en cabecera en lugar de borrar la pantalla. | *"Actualizando datos para San Pedro..."* |
| **2. Vacío (`empty`)** | Diseño tranquilo y afirmativo (no parece un error) con icono neutro y contexto temporal. | *"Sin avisos estimados activos para las próximas 24 horas."* / *"No se detectaron focos de calor en PBA en las últimas 48 horas."* |
| **3. Error (`error`)** | Aislado al módulo afectado (nunca pantalla blanca global); incluye motivo legible sin jerga técnica, botón **"Reintentar"** y preservación del dato local anterior si existe. | *"No pudimos consultar el caudal fluvial (GloFAS) en este momento. Reintentar."* |
| **4. Offline (`offline`)** | Banner superior persistente (`role="alert"`) indicando la fecha y hora exacta del último snapshot local en UTC-3; buscador remoto deshabilitado con acceso directo a favoritos guardados y lista de focos guardada. | *"Sin conexión a internet — mostrando últimos datos guardados del 29/12 14:15 (UTC-3)."* |
| **5. Datos degradados / parciales (`degraded`)** | Insignia informativa dentro de la tarjeta afectada explicando exactamente qué fuente alternativa se usó o qué sub-componente falta; campos ausentes muestran `—` (nunca `NaN` ni `0` falso). | *"Fuente alternativa activa: MET Norway (sin sensación térmica ni ráfagas)."* / *"Focos satelitales FIRMS no disponibles; el riesgo refleja 30-30-30 y humo."* |
