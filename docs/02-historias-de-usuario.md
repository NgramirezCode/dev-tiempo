# 02 · Historias de Usuario y Casos de Uso (MoSCoW)

> **Estado del documento:** Aprobado para Fase 2  
> **Fecha:** 2026-12-29  
> **Escenario base:** Uso personal diario y ante eventos hidrometeorológicos/humo en San Pedro y localidades de la Provincia de Buenos Aires (PBA).

---

## 1. Épicas del producto

| ID | Épica | Propósito | Prioridad MVP |
| :---: | :--- | :--- | :---: |
| **EP-01** | Panorama Climático y Aire/Humo | Conocer el tiempo actual, pronóstico horario/diario y presencia de humo al abrir la app. | Must |
| **EP-02** | Monitoreo de Inundaciones (Pluvial + Fluvial) | Anticipar anegamientos por lluvia intensa y crecidas del Paraná / cuencas bonaerenses. | Must |
| **EP-03** | Monitoreo de Incendios y Humo del Delta | Detectar focos de calor satelitales cercanos y condiciones 30-30-30 en PBA e islas del Delta. | Must |
| **EP-04** | Mapa Interactivo Territorial | Visualizar focos activos y contexto territorial de PBA en modo claro y oscuro. | Must |
| **EP-05** | Avisos Estimados y Enlace Oficial | Recibir avisos claros, explicables y sin confusión con alertas oficiales del SMN. | Must |
| **EP-06** | Ubicaciones, Preferencias y Resiliencia PWA | Moverse por localidades de PBA, usar GPS opcional, cambiar tema/unidades y consultar offline. | Must / Should |

---

## 2. Historias de usuario priorizadas (MoSCoW)

### Must Have (Imprescindibles en el MVP)

#### HU-01 · Apertura inmediata en San Pedro (`EP-01`)
- **Como** usuario residente en San Pedro,  
- **quiero** que al abrir la app aparezca inmediatamente el clima actual, la calidad del aire/humo y los niveles de riesgo de inundación e incendio para San Pedro,  
- **para** decidir en segundos cómo vestirme, si llevar abrigo/piloto o si hay riesgo de humo o tormenta antes de salir.
- **Criterios de aceptación:**
  1. Sin permisos de GPS previos, carga `San Pedro, Buenos Aires (-33.6795, -59.6669)`.
  2. Muestra temperatura, sensación térmica, viento, humedad, condición WMO, badge compacto `US AQI / PM2.5` y semáforos de inundación e incendio.
  3. Indica claramente hora de actualización en UTC-3 y fuente de cada bloque.

#### HU-02 · Pronóstico horario y de 7 días (`EP-01`)
- **Como** usuario que planifica viajes o actividades al aire libre en PBA,  
- **quiero** revisar el pronóstico hora a hora (próximas 24–48 h) y el extendido de 7 días con probabilidad de lluvia y viento,  
- **para** identificar la franja exacta en la que ingresan tormentas o rotaciones de viento.
- **Criterios de aceptación:**
  1. Despliegue claro de próximas 24–48 h en hora argentina (`HH:mm`).
  2. Lista diaria de 7 días con mínima, máxima, milímetros estimados y probabilidad máxima.

#### HU-03 · Lectura explicable de riesgo de inundación (`EP-02`)
- **Como** habitante de una ciudad ribereña del Paraná (San Pedro) y zonas llanas de PBA,  
- **quiero** ver un nivel de riesgo de inundación que combine la lluvia acumulada (24 h, 72 h y 7 días) con el caudal del río (GloFAS) respecto a valores habituales,  
- **para** distinguir si el problema es anegamiento urbano por lluvia corta, saturación del suelo o crecida sostenida del río.
- **Criterios de aceptación:**
  1. Muestra nivel (`Bajo`, `Moderado`, `Alto`, `Muy Alto`) con color + icono + texto.
  2. Detalla por separado los factores pluviales (`mm` 24 h / 72 h / 7 d) y fluviales (`m³/s` actual, pico previsto a 7 días y referencia `p50`/`p75` anual).
  3. Explica las limitaciones del modelo (resolución 5 km, no contempla alcantarillado urbano ni altura hidrométrica oficial del INA).

#### HU-04 · Focos activos de incendio y humo del Delta (`EP-03`)
- **Como** usuario expuesto al humo de quemas en las islas del Delta frente a San Pedro, Baradero y San Nicolás,  
- **quiero** ver cuántos focos satelitales activos hay a menos de 15 km y 50 km, su confianza, la condición meteorológica 30-30-30 y el nivel de humo (`PM2.5` / `US AQI`),  
- **para** cerrar ventanas a tiempo, evitar actividad física intensa al aire libre o extremar precauciones en ruta (visibilidad en Ruta 9).
- **Criterios de aceptación:**
  1. Muestra conteo de focos en radios de 15 km y 50 km y distancia al foco más cercano.
  2. Permite distinguir focos de confianza `alta`/`nominal` frente a `baja`.
  3. Integra el detalle de calidad del aire (`PM2.5`, `PM10`, `CO`, `US AQI`) y el estado de la regla 30-30-30 + días sin lluvia.

#### HU-05 · Mapa interactivo de PBA con capas conmutables (`EP-04`)
- **Como** usuario que necesita contexto espacial de dónde están los focos de calor respecto a mi ciudad y al río,  
- **quiero** abrir un mapa fluido centrado en mi ubicación sobre PBA y activar o desactivar capas (focos FIRMS, riesgo hidrológico, humo/aire),  
- **para** ubicar visualmente si los focos están en las islas del Delta o en campos cercanos y consultar el detalle de cada foco.
- **Criterios de aceptación:**
  1. Usa MapLibre GL JS + OpenFreeMap (`liberty` claro / `dark` oscuro) sincronizado con el tema de la app.
  2. Al tocar un foco VIIRS se abre un popup accesible con fecha/hora local (UTC-3), satélite, confianza, potencia radiativa (`FRP`) y distancia a la ubicación activa.
  3. Si el mapa no puede cargar, ofrece vista de lista ordenada por distancia.

#### HU-06 · Avisos estimados transparentes y acceso al SMN (`EP-05`)
- **Como** usuario que consulta la app ante mal tiempo o humo,  
- **quiero** ver avisos destacados solo cuando se superen umbrales relevantes y poder saltar en un clic al Sistema de Alerta Temprana del SMN,  
- **para** estar informado rápidamente sin confundir una estimación de la app con una alerta oficial.
- **Criterios de aceptación:**
  1. Cada aviso incluye rótulo visible **"Aviso estimado (no oficial)"**, motivo numérico y recomendaciones breves.
  2. Incluye botón/enlace directo a `https://www.smn.gob.ar/alertas` y descargo legal claro.

#### HU-07 · Buscador de localidades PBA y geolocalización opt-in (`EP-06`)
- **Como** usuario que viaja por la Provincia de Buenos Aires (ej. Zárate, Pergamino, La Plata, Mar del Plata),  
- **quiero** buscar cualquier localidad bonaerense o usar el GPS de mi celular cuando yo lo indique,  
- **para** revisar el clima y los riesgos del lugar al que voy.
- **Criterios de aceptación:**
  1. Búsqueda priorizada a PBA/CABA mediante `/api/geocode`.
  2. Botón explícito "Usar mi ubicación"; si el GPS es denegado, la app informa amablemente y mantiene la ubicación actual.
  3. Si las coordenadas quedan fuera de PBA + Delta, muestra banner informativo de cobertura reducida de incendios/inundación y botón "Volver a San Pedro".

#### HU-08 · Resiliencia ante fallos, degradación y modo offline (`EP-06`)
- **Como** usuario en ruta o con señal móvil inestable,  
- **quiero** que la app siga funcionando con el último dato guardado si pierdo internet o si falla una API externa, indicándome con claridad la antigüedad o fuente alternativa de los datos,  
- **para** no quedar ante una pantalla rota ni tomar decisiones con información desactualizada sin saberlo.
- **Criterios de aceptación:**
  1. Sin red, carga el último snapshot local con banner de modo offline y fecha/hora exacta.
  2. Si falla Open-Meteo Forecast, el BFF cambia automáticamente a MET Norway e informa "Fuente alternativa".
  3. Si falta `FIRMS_MAP_KEY` o cae NASA FIRMS, el módulo de incendios muestra igualmente índice 30-30-30 + humo y explica la ausencia de focos satelitales.

---

### Should Have (Deseables dentro del MVP si no comprometen simplicidad)

#### HU-09 · Favoritos locales y cambio rápido de ciudad (`EP-06`)
- **Como** usuario con lugares recurrentes (San Pedro, San Nicolás, Zárate, CABA),  
- **quiero** guardar localidades favoritas en mi dispositivo y alternar entre ellas en un toque,  
- **para** evitar escribir el mismo nombre cada vez.

#### HU-10 · Preferencias de tema y unidades (`EP-06`)
- **Como** usuario que consulta la app de noche o prefiere distintas unidades,  
- **quiero** elegir modo claro, oscuro o automático del sistema, y alternar `°C`/`°F` y `km/h`/`m/s`,  
- **para** leer con comodidad sin encandilarme y en las unidades que prefiero.

---

### Could Have (Opcionales / Fase posterior si sobra capacidad)

#### HU-11 · Comparación rápida de dirección del viento respecto al foco más cercano (`EP-03`)
- **Como** usuario en San Pedro,  
- **quiero** ver una indicación simple de si el viento sopla desde el sector del foco más cercano hacia mi ciudad (ej. viento del noreste con focos en islas al noreste),  
- **para** anticipar si el humo podría llegar a la ciudad en las próximas horas.

---

### Won't Have en MVP (Diferidos a Roadmap — `docs/11-roadmap.md`)

- **HU-12 (Won't MVP):** Altura hidrométrica oficial en metros del puerto de San Pedro desde el INA (pendiente de verificación de contrato API estable).
- **HU-13 (Won't MVP):** Notificaciones push en segundo plano cuando el riesgo supere `Alto`.
- **HU-14 (Won't MVP):** Sincronización en la nube entre dispositivos con cuenta de usuario.
- **HU-15 (Won't MVP):** Historial descargable de eventos de lluvia/incendios pasados.

---

## 3. Casos de uso críticos (flujos paso a paso)

### CU-01 · Chequeo matutino en San Pedro con humo de islas
1. El usuario abre `AlertaClima` desde el ícono PWA en su celular.
2. La app muestra caché reciente (si existe) mientras solicita en paralelo `/api/weather`, `/api/weather/air-quality`, `/api/flood` y `/api/wildfire` para San Pedro (`-33.6795, -59.6669`).
3. En la portada ve `28 °C`, viento NE a `24 km/h`, **badge compacto de aire en nivel Alto (`US AQI 124 · PM2.5 45 μg/m³`)** y tarjeta de Incendios en nivel **Alto**.
4. Toca la tarjeta de Incendios: observa **4 focos VIIRS (3 nominales, 1 alto) a 11 km al noreste** en islas del Delta y el detalle horario de `PM2.5`.
5. Pulsa "Ver en mapa": se carga MapLibre GL JS (lazy) centrado entre San Pedro y el Delta, mostrando los 4 focos sobre el río Paraná. Toca un foco para ver la hora exacta de pasada satelital en UTC-3.

### CU-02 · Consulta en ruta durante tormenta fuerte con conectividad intermitente
1. El usuario viaja hacia Pergamino; la señal 4G cae brevemente mientras intenta abrir la app.
2. El Service Worker responde inmediatamente con el shell PWA y la UI carga el último snapshot guardado en `localStorage`, mostrando el banner **"Sin conexión — datos del 29/12 14:15 UTC-3"**.
3. Al recuperar señal, pulsa "Actualizar": el BFF detecta que Open-Meteo Forecast responde `503`, activa fallback transparente a **MET Norway** y devuelve clima actualizado con insignia de fuente alternativa.
4. En el panel de Avisos aparece un **Aviso estimado (no oficial)** por lluvia acumulada > 55 mm en 24 h junto al enlace directo a `https://www.smn.gob.ar/alertas` para confirmar alertas oficiales del SMN.

### CU-03 · Consulta de otra localidad bonaerense y detección de zona fuera de PBA
1. El usuario abre el buscador y escribe "Bahía Blanca".
2. `/api/geocode` devuelve "Bahía Blanca, Buenos Aires" en primer lugar (`isInPba: true`); al seleccionarla, todos los módulos se recalculan para esas coordenadas y el usuario la marca como favorita.
3. Si luego busca "Bariloche" (`isInPba: false`), la app muestra normalmente el clima y el aire global de Open-Meteo, pero exhibe un aviso claro indicando que el monitoreo satelital de incendios y umbrales locales están acotados a PBA + Delta, junto al botón "Volver a San Pedro".
