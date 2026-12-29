# 01 · Requisitos Funcionales, No Funcionales y Casos Borde

> **Estado del documento:** Aprobado para Fase 2  
> **Fecha:** 2026-12-29  
> **Trazabilidad:** Alineado con `docs/00-vision-y-alcance.md`, `docs/fuentes.md` y `ADR-001` a `ADR-005`.

---

## 1. Requisitos Funcionales (RF)

### 1.1 Ubicación, búsqueda y favoritos
- **RF-01 · Ubicación inicial por defecto:** Al iniciar por primera vez (sin ubicación guardada), la aplicación debe cargar automáticamente **San Pedro, Buenos Aires** (`-33.6795, -59.6669`) sin requerir permisos previos ni pantalla de bloqueo.
  - *Criterio de aceptación:* En un navegador limpio (`localStorage` vacío), en menos de 3 s se renderiza la portada mostrando "San Pedro, Buenos Aires" y sus datos meteorológicos.
- **RF-02 · Geolocalización GPS bajo consentimiento explícito:** El usuario puede presionar el botón "Usar mi ubicación" para solicitar coordenadas mediante la Geolocation API del navegador. La app **nunca** solicita GPS de manera automática al abrirse por primera vez.
  - *Criterio de aceptación:* No se dispara `navigator.geolocation.getCurrentPosition` hasta interacción explícita; si el usuario acepta, actualiza la ubicación activa y recuerda la preferencia localmente.
- **RF-03 · Buscador de localidades de PBA:** El usuario puede buscar localidades por nombre mediante `/api/geocode`, filtrando por Argentina (`countryCode=AR`, `language=es`) y priorizando resultados de **Buenos Aires** y **Ciudad Autónoma de Buenos Aires** al principio de la lista.
  - *Criterio de aceptación:* Al escribir "San Pedro", "San Pedro (Partido de San Pedro, Buenos Aires)" aparece en primer lugar por encima de homónimos de Misiones o San Luis.
- **RF-04 · Gestión local de localidades favoritas:** El usuario puede guardar, seleccionar y eliminar hasta 10 ubicaciones favoritas en `localStorage`, persistiendo entre sesiones y manteniendo la última ubicación seleccionada al reabrir la app.
  - *Criterio de aceptación:* Tras agregar "Zárate" como favorita y recargar la página, "Zárate" sigue disponible y seleccionable en 1 clic sin red adicional para listar favoritos.

### 1.2 Clima actual, pronóstico y calidad del aire (humo)
- **RF-05 · Resumen climático actual:** La portada debe mostrar temperatura actual, sensación térmica, condición meteorológica (icono + descripción `es-AR` desde código WMO), humedad relativa, velocidad y dirección del viento, ráfagas (si disponibles) y precipitación actual.
  - *Criterio de aceptación:* Todos los campos reflejan unidades configuradas por el usuario y muestran fecha/hora de actualización en `America/Argentina/Buenos_Aires` (UTC-3).
- **RF-06 · Pronóstico horario y extendido:** Mostrar pronóstico horario para las próximas **24–48 horas** (temperatura, probabilidad de lluvia, lluvia en mm, viento y condición) y pronóstico diario para **7 días** (mínima, máxima, lluvia acumulada, probabilidad máxima y viento máximo).
  - *Criterio de aceptación:* Las etiquetas horarias se expresan en formato 24 h en hora argentina (`HH:mm ART` o `UTC-3`) y permiten desplazamiento accesible con teclado/táctil.
- **RF-07 · Calidad del aire y humo (tarjeta compacta + detalle):** Mostrar en la portada un **badge/tarjeta compacto** con `US AQI` y `PM2.5 (μg/m³)` categorizados por nivel, más una vista detallada (con `PM10`, monóxido de carbono `CO` y evolución horaria 48 h) dentro del módulo de incendios/humo y como capa consultable en el mapa.
  - *Criterio de aceptación:* El badge compacto aparece visible sobre el pliegue (o inmediato al clima actual) sin desplazar las tarjetas de riesgo, y al hacer clic abre el detalle de humo y calidad del aire.

### 1.3 Riesgo de inundación e incendio
- **RF-08 · Evaluación de riesgo de inundación:** Calcular y mostrar el riesgo de inundación en 4 niveles (`Bajo`, `Moderado`, `Alto`, `Muy Alto`) combinando precipitación acumulada (24 h, 72 h y 7 días desde Open-Meteo Forecast) y caudal fluvial + anomalía respecto a la serie local de 365 días de Open-Meteo Flood (GloFAS v4).
  - *Criterio de aceptación:* La tarjeta y el detalle muestran el nivel, los milímetros acumulados (24 h / 72 h / 7 d), el caudal actual/pico previsto en `m³/s`, los factores explicativos y las limitaciones del modelo (resolución 5 km, sin desagües urbanos).
- **RF-09 · Evaluación de riesgo de incendios y focos activos:** Calcular y mostrar el riesgo de incendio y humo en 4 niveles combinando la Regla 30-30-30, días consecutivos sin lluvia significativa, focos activos VIIRS de NASA FIRMS en el bounding box PBA + Delta (`-63.5,-41.1,-56.6,-33.1`) en radios de 15 km y 50 km, y calidad del aire (`PM2.5` / `US AQI`).
  - *Criterio de aceptación:* Se muestran cantidad de focos filtrables por confianza (`high`/`nominal` vs `low`), distancia al foco más cercano en km, estado de cada condición 30-30-30 y nivel de humo.

### 1.4 Avisos estimados y referencia oficial
- **RF-10 · Panel de avisos estimados:** Generar avisos claros y accionables cuando las condiciones superen umbrales definidos (tormenta eléctrica, ráfagas fuertes, calor extremo, lluvia intensa, riesgo de inundación o incendio `Alto`/`Muy Alto`, humo elevado), diferenciándolos explícitamente de alertas oficiales.
  - *Criterio de aceptación:* Cada aviso incluye severidad, motivo numérico, ventana temporal, recomendaciones prácticas, etiqueta visible **"Aviso estimado (no oficial)"** y enlace directo al **Sistema de Alerta Temprana (SAT) del SMN** (`https://www.smn.gob.ar/alertas`).
- **RF-11 · Descargo legal permanente:** Mostrar en el pie y en los paneles de riesgo/alertas el aviso inequívoco de que la aplicación es informativa de uso personal y **no reemplaza** al SMN, Defensa Civil PBA, Bomberos ni Prefectura Naval.
  - *Criterio de aceptación:* El aviso está presente en las vistas de Inundación, Incendios, Alertas y en la sección "Acerca de / Fuentes".

### 1.5 Mapa interactivo
- **RF-12 · Mapa vectorial con capas conmutables:** Renderizar un mapa interactivo con **MapLibre GL JS** y estilos **OpenFreeMap** (`liberty` en modo claro, `dark` en modo oscuro), centrado en la ubicación activa con encuadre inicial sobre San Pedro / norte bonaerense y Delta del Paraná, permitiendo activar/desactivar capas:
  1. Focos de calor activos (NASA FIRMS, coloreados por confianza/FRP y con popup de fecha UTC-3, satélite, confianza y distancia).
  2. Indicador de riesgo hidrológico/lluvia en la ubicación seleccionada y puntos de referencia PBA.
  3. Capa informativa de calidad del aire / humo (`PM2.5` / `US AQI`).
  - *Criterio de aceptación:* El mapa se carga con _lazy loading_, muestra atribución de OpenFreeMap/OpenMapTiles/OpenStreetMap y cuenta con vista alternativa en tabla/lista si WebGL o los estilos de mapa fallan.

### 1.6 Preferencias, tema y PWA
- **RF-13 · Tema claro/oscuro y preferencias de unidades:** Permitir elegir tema (`sistema`, `claro`, `oscuro`), unidades de temperatura (`°C` / `°F`) y velocidad del viento (`km/h` / `m/s`), persistiendo todo localmente en `localStorage`.
  - *Criterio de aceptación:* Al cambiar tema a `oscuro`, la UI y el estilo del mapa cambian simultáneamente (`liberty` ↔ `dark`) sin recargar la página.
- **RF-14 · Instalabilidad PWA y actualización manual:** Proveer manifiesto web válido, iconos y Service Worker (`vite-plugin-pwa`) que permita instalar la app y refrescar datos manualmente mediante botón "Actualizar".
  - *Criterio de aceptación:* El botón "Actualizar" fuerza una recarga de datos frescos respetando un anti-rebote mínimo (cooldown visual de 5 s) y actualiza la hora mostrada.

---

## 2. Requisitos No Funcionales (RNF)

| ID | Categoría | Requisito medible |
| :--- | :--- | :--- |
| **RNF-01** | **Rendimiento** | FCP < 1,8 s y LCP < 3,0 s en 4G móvil simulado; bundle inicial JS (sin MapLibre) < 180 KB gzipped; MapLibre cargado en chunk separado bajo demanda. |
| **RNF-02** | **Presupuesto** | Costo operativo **USD 0,00 / mes** sin tarjeta de crédito; respeto estricto de límites de Vercel Hobby, Open-Meteo (10.000 req/día), MET Norway (≤ 20 req/s, `User-Agent`), NASA FIRMS (5.000 tx / 10 min) y OpenFreeMap. |
| **RNF-03** | **Disponibilidad / Resiliencia** | Fallo de una fuente secundaria (p. ej. FIRMS o Air Quality) nunca provoca pantalla blanca; el resto de los módulos sigue operativo con aviso de degradación. |
| **RNF-04** | **Seguridad** | `FIRMS_MAP_KEY` nunca se incluye en código cliente ni en variables `VITE_*`; todas las entradas de API (`/api/*`) se validan estrictamente con Zod; cabeceras HTTP de seguridad y CORS restrictivo configurados en el BFF. |
| **RNF-05** | **Privacidad** | Cero analíticas invasivas de terceros, cero cuentas, cero almacenamiento de coordenadas del usuario en bases de datos; las consultas al BFF truncan `lat`/`lon` a 2 decimales (~1,1 km) para caché agregada. |
| **RNF-06** | **Accesibilidad** | Cumplimiento **WCAG 2.1 Nivel AA** en modo claro y oscuro; ninguna señal de riesgo comunicada únicamente por color (siempre color + icono + texto); navegación 100 % operable por teclado. |
| **RNF-07** | **Mantenibilidad** | TypeScript `strict: true` (sin `any` implícitos), arquitectura modular (`src/`, `api/`, `shared/`), esquemas Zod compartidos y cobertura ≥ 90 % en `shared/risk/` y normalizadores. |
| **RNF-08** | **Portabilidad** | Handlers del BFF escritos con interfaces estándar Web (`Request` / `Response`) desacoplados de APIs propietarias de Vercel para migrar a Cloudflare Workers con esfuerzo acotado (`ADR-002`). |
| **RNF-09** | **Veracidad y atribución** | Toda respuesta normalizada incluye objeto `DataAttribution` con fuente, licencia, timestamp y bandera `isFallback`/`isStale`, renderizado de forma visible en la UI. |

---

## 3. Matriz obligatoria de manejo de los 7 casos borde

| # | Caso borde | Detección esperada | Comportamiento obligatorio del sistema (BFF + UI) | Criterio de verificación |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Modo offline (sin conexión)** | `navigator.onLine === false` o error de red `TypeError: Failed to fetch`. | El Service Worker sirve el shell PWA; la app carga el último snapshot persistido en `localStorage`/IndexedDB para la ubicación activa, muestra banner superior persistente **"Sin conexión — mostrando datos guardados del DD/MM HH:mm (UTC-3)"**, deshabilita controles que requieren red (búsqueda remota) y desactiva el mapa si no hay teselas en caché ofreciendo la lista de focos guardada. | Test E2E con `context.setOffline(true)` + inspección visual. |
| **2** | **API primaria caída (5xx / timeout)** | Timeout > 6 s (`UPSTREAM_TIMEOUT_MS=6000`) o HTTP `5xx` en Open-Meteo Forecast, Flood, Air Quality o NASA FIRMS. | **Clima:** El BFF activa fallback automático a **MET Norway Locationforecast 2.0 (`/compact`)** con `MET_USER_AGENT`, marca `status: 'degraded'` e `isFallback: true` y la UI muestra insignia *"Fuente alternativa: MET Norway (sin ráfagas ni sensación térmica)"*. **Otros dominios (Flood, FIRMS, Air Quality):** si hay respuesta en caché Edge (`stale-while-revalidate`) se entrega con `isStale: true`; si no, el módulo devuelve error tipado (`UPSTREAM_UNAVAILABLE`) y la tarjeta respectiva muestra estado degradado + botón "Reintentar" sin romper el resto de la pantalla. | Tests de integración con mocks `503`/timeout en cada upstream. |
| **3** | **Rate limit alcanzado (`HTTP 429`)** | Respuesta `429 Too Many Requests` desde cualquier API externa o protección interna. | El BFF respeta el header `Retry-After` (si viene presente), evita reintentos en bucle que agraven el bloqueo, devuelve `stale` cache si existe o error tipado `RATE_LIMITED` con `retryable: true` y tiempo sugerido de espera. En la UI se muestra aviso claro (*"Límite temporal de consultas alcanzado; reintentá en X minutos"*) y se conserva el último dato local si existe. | Test de integración simulando `429` + `Retry-After`. |
| **4** | **Permiso de GPS denegado o no soportado** | `GeolocationPositionError` (`PERMISSION_DENIED`, `POSITION_UNAVAILABLE`, `TIMEOUT`) o ausencia de `navigator.geolocation`. | Nunca bloquea el uso ni vuelve a pedir permiso en bucle. Mantiene activa la ubicación previa (o **San Pedro** por defecto), muestra un aviso no intrusivo explicando cómo elegir manualmente una localidad en el buscador y cómo habilitar el permiso si se desea en el futuro. | Test unitario/E2E mockeando `PERMISSION_DENIED`. |
| **5** | **Datos incompletos o faltantes (campos `null` / falta `FIRMS_MAP_KEY`)** | Campos nulos en series horarias/diarias, celda GloFAS sin río (`baselineP50 < 1 m³/s`), respuesta vacía de FIRMS o `FIRMS_MAP_KEY` no configurada. | Los esquemas Zod tipan explícitamente valores opcionales/anulables y nunca lanzan excepciones no capturadas (`NaN`, `undefined °C`). Si falta una sub-fuente de riesgo (ej. sin `FIRMS_MAP_KEY`), el motor `shared/risk/` calcula el riesgo con los sub-índices disponibles, marca `status: 'degraded'`, muestra `—` en valores ausentes y explica en `factors` qué dato no está disponible. | Tests unitarios con fixtures parciales y sin `FIRMS_MAP_KEY`. |
| **6** | **Zona fuera de PBA / sin cobertura específica** | Coordenadas fuera del bounding box PBA + Delta (`-63.5,-41.1,-56.6,-33.1`), ya sea por GPS viajando o por selección manual. | La app **sigue mostrando clima y calidad del aire** normalmente (Open-Meteo es global), pero muestra un banner informativo claro: *"Ubicación fuera de la Provincia de Buenos Aires: los focos de incendio (FIRMS) y los umbrales de inundación están calibrados para PBA + Delta del Paraná"*, y ofrece un botón rápido **"Volver a San Pedro"**. Para focos FIRMS, no realiza consultas arbitrarias fuera del bbox provincial aprobado (protege caché y cuota). | Test unitario en `shared/constants` + test E2E con coords de Córdoba/Mendoza. |
| **7** | **Diferencia de husos horarios del dispositivo** | Navegador configurado en un huso distinto de `America/Argentina/Buenos_Aires` (UTC-3), fechas UTC de NASA FIRMS (`acq_date` + `acq_time`) y fechas `GMT` de Open-Meteo Flood. | Todas las marcas internas se transportan en ISO-8601 con offset explícito o UTC (`Z`). El formateador centralizado convierte **todos** los horarios de clima, focos satelitales y actualizaciones a `America/Argentina/Buenos_Aires` (UTC-3) por defecto —mostrando siempre la etiqueta explícita `UTC-3` (o `ART`)—, independientemente del huso horario del sistema operativo del usuario, evitando corrimientos de día en series diarias de GloFAS y FIRMS. | Tests unitarios ejecutando con `TZ=UTC` y `TZ=Europe/Madrid` verificando salida idéntica en `America/Argentina/Buenos_Aires`. |
