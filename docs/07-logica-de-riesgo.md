# 07 · Lógica Determinística de Riesgo (Inundación, Incendio, Humo y Avisos)

> **Estado del documento:** Actualizado a `v0.4.3` (Modelo Hidrológico v2 endurecido — Bloque A4)  
> **Fecha:** 2026-12-30  
> **Ubicación del código:** `shared/risk/` (`floodRisk.ts`, `wildfireRisk.ts`, `estimatedAlerts.ts`, `geo.ts`)  
> **ADRs vinculantes:** [`ADR-005`](adr/ADR-005-modelo-de-riesgo-inundacion-e-incendio.md), [`ADR-006`](adr/ADR-006-hidrometria-real-ina-y-resiliencia-sre.md), [`ADR-007`](adr/ADR-007-modelo-hidrologico-v2-sudestada-y-topologia.md)

> [!CAUTION]
> **AVISO IMPORTANTE — ALCANCE INFORMATIVO (NO OFICIAL):**  
> `AlertaClima` (`dev-tiempo`) es una herramienta informativa de uso personal basada en modelos meteorológicos, hidrológicos y detecciones satelitales abiertas. **NO reemplaza** en ningún caso los avisos, alertas tempranas ni protocolos de evacuación emitidos por el **Servicio Meteorológico Nacional (SMN)**, **Defensa Civil de la Provincia de Buenos Aires**, **Bomberos Voluntarios** ni **Prefectura Naval Argentina**. Ante emergencias, consultá siempre los canales oficiales (`https://www.smn.gob.ar/alertas`, 100 Bomberos, 103 Defensa Civil, 106 Emergencias Náuticas).

---

## 1. Escala unificada de 4 niveles

Todos los módulos de riesgo y avisos emplean una escala homogénea, determinística y explicable (`0` a `100`):

| Nivel interno (`RiskLevel`) | Puntaje (`score`) | Etiqueta `es-AR` | Significado operativo |
| :--- | :---: | :--- | :--- |
| `low` | `0 – 24` | **Bajo** | Condiciones dentro de parámetros habituales; sin indicios relevantes de amenaza. |
| `moderate` | `25 – 49` | **Moderado** | Condiciones atentas o incipientes; conviene monitorear evolución y pronóstico. |
| `high` | `50 – 74` | **Alto** | Condiciones significativas con potencial impacto local; extremar precauciones y verificar SAT del SMN. |
| `very_high` | `75 – 100` | **Muy Alto** | Condiciones críticas o combinadas; priorizar seguimiento oficial continuo y medidas preventivas. |

Función auxiliar de mapeo:
```ts
scoreToRiskLevel(score):
  if score >= 75 -> 'very_high'
  if score >= 50 -> 'high'
  if score >= 25 -> 'moderate'
  else           -> 'low'
```

---

## 2. Modelo de Riesgo de Inundación (`shared/risk/floodRisk.ts`)

El riesgo de inundación combina dos mecanismos físicos distintos en la Provincia de Buenos Aires y el corredor Paraná–San Pedro: el **anegamiento pluvial** (lluvia intensa local) y la **crecida fluvial** (caudal del río modelado por GloFAS v4).

### 2.1 Sub-índice Pluvial (`pluvialSubIndex`, 0–100)

Entradas provenientes de `WeatherSnapshot.precipitationSummary`:
- $P_{24} = \max(\text{last24hMm},\ \text{next24hMm})$ (mm)
- $P_{72} = \max(\text{last72hMm},\ \text{next72hMm},\ \text{last24hMm} + \text{next24hMm})$ (mm)
- $P_{7d} = \text{last7dMm}$ (mm acumulados antecedentes para saturación del suelo pampeano)

Se calcula un puntaje continuo por interpolación lineal por tramos (`lerpClamped`) para $P_{24}$ y $P_{72}$:

| Variable | Tramo `low` (`0–24`) | Tramo `moderate` (`25–49`) | Tramo `high` (`50–74`) | Tramo `very_high` (`75–100`) |
| :--- | :---: | :---: | :---: | :---: |
| **$P_{24}$ (lluvia en 24 h)** | `0 – 19,9 mm` | `20 – 49,9 mm` | `50 – 89,9 mm` | `≥ 90 mm` (tope `100` en `140 mm`) |
| **$P_{72}$ (lluvia en 72 h)** | `0 – 39,9 mm` | `40 – 89,9 mm` | `90 – 149,9 mm` | `≥ 150 mm` (tope `100` en `220 mm`) |

**Modificador de suelo saturado ($B_{\text{sat}}$):**
- Si $P_{7d} \ge 150\text{ mm}$: $B_{\text{sat}} = +15$
- Si $100 \le P_{7d} < 150\text{ mm}$: $B_{\text{sat}} = +10$
- Si $70 \le P_{7d} < 100\text{ mm}$: $B_{\text{sat}} = +5$
- En otro caso: $B_{\text{sat}} = 0$

$$\text{pluvialSubIndex} = \min\!\big(100,\ \text{round}(\max(S_{24},\ S_{72}) + B_{\text{sat}})\big)$$

*(Nota: si $P_{24} < 5\text{ mm}$ y $P_{72} < 10\text{ mm}$, el modificador $B_{\text{sat}}$ no puede elevar por sí solo el sub-índice por encima de `35`, evitando falsas alarmas días después de despejado.)*

---

### 2.2 Sub-índice Fluvial v2: Escala Real INA/PNA + Sudestada + Fallback GloFAS 5 años (`ADR-007`)

1. **Prioridad 1 — Altura real vs. cotas oficiales (`gaugeSubIndex`):** cuando existe una estación INA/PNA a `<= 35 km` con lectura fresca (`<= 24 h`), el nivel base se interpola frente a sus cotas oficiales de alerta ($A$) y evacuación ($E$, ej. San Pedro `3,40 / 3,60 m`): `< A - 0,60` (`0–24`), `A - 0,60..A` (`25–49`), `A..E` (`50–74`), `>= E` (`75–100`), más `+6 pts` si `delta24h >= +0,10 m`, `+6 pts` si `>= 2` puertos aguas arriba están en alerta/evacuación y bono de **sudestada** (`+4..+15 pts` ante viento sostenido sector `110°–195°` ESE–S en próximas 24 h). Si la estación primaria presenta `isStale: true` (`> 24 h`), se marca `status: 'degraded'` con factor explícito `hydrology-station-stale` y se cae a GloFAS sin mezclar la altura obsoleta con el puntaje.
2. **Zonificación topológica y dominancia pluvial:** diferencia explícitamente `Casco urbano (barranca)` (gobernado por lluvia local), `Costanera, puerto y bajos ribereños` y `Islas del Delta y canales`. Cuando domina una lluvia extrema (p. ej. `>= 50 mm` / `pluvialSubIndex >= fluvialSubIndex + 20`) con río bajo, el título, factor principal y resúmenes reflejan riesgo **pluvial/urbano** en vez de costanera/islas.
3. **Aislamiento del interior de PBA (`> 60 km` del corredor Paraná) y fallback GloFAS v4 (5 años / `1825 d`):** para localidades del interior bonaerense (Pergamino, Tandil, Bahía Blanca, La Plata), `/api/flood` omite INA por completo, entrega `corridorStations: []` y `topographicZones: []` sin referencias al corredor Paraná, San Pedro ni "Ruta 9", y evalúa lluvia + GloFAS v4 (`1825 d`, `p50/p75/p90/p97`, tope preventivo `74` si `trend3dPct <= -1 %`).
4. **Bono compuesto pluvial + fluvial:** `+0,15 × min(P, F)` se aplica solo cuando ambos sub-índices son `>= 25` (`Moderado`).

> **Validación sobre San Pedro (2026-12-29):** Con altura real `3,17 m` (alerta `3,40 m`), onda aguas arriba en alerta/evacuación (`+6 pts`) y sudestada prevista el 30/12 (`+15 pts`), el modelo v2 clasifica `Alto (61/100)` en Costanera/Islas y `Bajo (12/100)` en casco urbano sobre barranca (sin sudestada: `Moderado 46/100`), corrigiendo el `Muy Alto (90/100)` previo de GloFAS sin escala real.

---

### 2.3 Combinación final del Riesgo de Inundación

- Si ambos sub-índices están disponibles (`pluvial !== null && fluvial !== null`):
  $$\text{score}_{\text{flood}} = \min\!\big(100,\ \text{round}(\max(P, F) + 0{,}15 \cdot \min(P, F))\big)$$
  *Justificación:* Un evento severo en cualquiera de las dos dimensiones domina el riesgo (no se diluye promediando), y cuando ambos coinciden (lluvia fuerte + río crecido que dificulta el desagüe en San Pedro) el bono compuesto $+0{,}15 \cdot \min(P, F)$ eleva el puntaje reflejando riesgo compuesto.
- Si solo uno está disponible (celda sin río o caída temporal de GloFAS): $\text{score}_{\text{flood}} = \text{disponible}$ (marcando `status: 'degraded'` si faltó por fallo de red).

---

## 3. Modelo de Riesgo de Incendio y Humo (`shared/risk/wildfireRisk.ts`)

Combina tres sub-índices independientes para cubrir tanto el **peligro de propagación** como los **focos activos en islas/campos** y el **impacto de humo respirable**.

### 3.1 Sub-índice Meteorológico: Regla 30-30-30 + Déficit de Lluvia (`meteorologicalSubIndex`, 0–100)

Se evalúa sobre la condición más desfavorable entre el estado actual y el pico diurno de las próximas 24 h:

1. **Componente Temperatura ($S_T$, `0–25` pts):**
   - `≤ 22 °C` → `0` pts
   - `22 – 30 °C` → interpolación lineal `0 – 20` pts
   - `> 30 °C` (cumple condición 30-30-30) → `25` pts
2. **Componente Humedad Relativa ($S_{HR}$, `0–25` pts):**
   - `≥ 60 %` → `0` pts
   - `30 – 60 %` → interpolación lineal `20 – 0` pts
   - `< 30 %` (cumple condición 30-30-30) → `25` pts
3. **Componente Viento ($S_V$, `0–25` pts):** usando $V_{\text{eff}} = \max(\text{windSpeedKmh},\ 0{,}7 \cdot \text{windGustsKmh})$
   - `≤ 12 km/h` → `0` pts
   - `12 – 30 km/h` → interpolación lineal `0 – 20` pts
   - `> 30 km/h` (cumple condición 30-30-30) → `25` pts
4. **Déficit de Lluvia Antecedente ($S_{\text{dry}}$, `0–25` pts):** días consecutivos (`dryDaysCount`, ventana de 7 días previos; se reinicia a `0` si hoy llovió `>= 2 mm`) con lluvia diaria `< 2,0 mm`:
   - `0 – 2 días` con `last7dMm >= 5 mm`: `0` pts (`+8` pts si `dryDays < 3` pero `last7dMm < 5 mm`)
   - `3 – 4 días`: `8` pts
   - `5 – 6 días`: `15` pts
   - `≥ 7 días` (o `dryDays >= 3 && last7dMm < 5 mm`): `25` pts

*(Se evalúa co-ocurrencia horaria suprimiendo horas con precipitación `>= 2 mm`, incluyendo la condición actual húmeda, y exponiendo `rule303030.evaluatedAt`.)*

**Regla de disparo 30-30-30 completa:**
$$\text{meteorologicalSubIndex} = \begin{cases} \max(75,\ \min(100,\ S_T + S_{HR} + S_V + S_{\text{dry}})) & \text{si } T > 30 \land HR < 30 \land V > 30 \\ \min(100,\ S_T + S_{HR} + S_V + S_{\text{dry}}) & \text{en caso contrario} \end{cases}$$

---

### 3.2 Sub-índice de Focos Activos Satelitales VIIRS (`hotspotSubIndex`, 0–100)

Entradas: focos NASA FIRMS (`VIIRS_SNPP_NRT` + `VIIRS_NOAA20_NRT`, últimas 48 h) dentro del bbox PBA + Delta (`-63.5,-41.1,-56.6,-33.1`). Se calcula la distancia Haversine $d$ (km) desde cada foco a la ubicación activa.

**Peso por confianza VIIRS (`confidence`):**
- `high` (`'h'`): peso $w = 1{,}00$
- `nominal` (`'n'`): peso $w = 0{,}75$
- `low` (`'l'`): peso $w = 0{,}20$ *(atenuado para mitigar falsos positivos por reflejo solar/industrias)*

Sean:
- $W_{15} = \sum_{d \le 15\text{ km}} w_i$ (suma ponderada en radio cercano **15 km**, clave para islas frente a San Pedro)
- $W_{50} = \sum_{d \le 50\text{ km}} w_i$ (suma ponderada en radio regional **50 km**)
- $\text{FRP}_{\max,15} = \max_{d \le 15\text{ km}} \text{frpMw}$

| Condición de proximidad y masa ponderada | Puntaje `hotspotSubIndex` | Nivel resultante |
| :--- | :---: | :---: |
| $W_{50} = 0$ (sin focos en 50 km) | `0` | `low` |
| Focos solo entre `15–50 km` con $0 < W_{50} < 1{,}0$ | `15` | `low` |
| Focos solo entre `15–50 km` con $1{,}0 \le W_{50} < 3{,}0$ | `32` | `moderate` |
| Focos solo entre `15–50 km` con $3{,}0 \le W_{50} < 10{,}0$ | `54` | `high` |
| Focos solo entre `15–50 km` con $W_{50} \ge 10{,}0$ | `68` | `high` |
| Focos en `≤ 15 km` con $0 < W_{15} < 0{,}75$ (o solo focos `low`, tope `≤ 35`) | `28 – 35` | `moderate` *(nunca `high` si no hay ningún foco `nominal`/`high`)* |
| Focos en `≤ 15 km` con $0{,}75 \le W_{15} < 2{,}5$ (1–3 focos `nominal`/`high`) | `62` | `high` |
| Focos en `≤ 15 km` con $W_{15} \ge 2{,}5$ (o $W_{15} \ge 1{,}0$ y $\text{FRP}_{\max,15} \ge 50\text{ MW}$) | `85 – 100` | `very_high` |

> Si la ubicación está **fuera del bbox PBA + Delta** o NASA FIRMS no está disponible (`FIRMS_KEY_MISSING` / fallo upstream), `hotspotSubIndex = null` y se registra en `factors`.

---

### 3.3 Sub-índice de Humo y Calidad del Aire (`smokeSubIndex`, 0–100)

Alineado con los puntos de corte **US EPA AQI (revisión PM2.5 vigente desde mayo 2024)** verificados en `docs/fuentes.md`:

| Nivel interno (`RiskLevel`) | `us_aqi` (Open-Meteo CAMS) | `pm2_5` (`μg/m³`, referencia EPA 2024) | Puntaje `smokeSubIndex` | Etiqueta UI `es-AR` |
| :--- | :---: | :---: | :---: | :--- |
| `low` | `0 – 50` | `0,0 – 9,0` | `0 – 24` | Buena |
| `moderate` | `51 – 100` | `9,1 – 35,4` | `25 – 49` | Moderada |
| `high` | `101 – 150` | `35,5 – 55,4` | `50 – 74` | Dañina (grupos sensibles) |
| `very_high` | `> 150` | `≥ 55,5` | `75 – 100` | Perjudicial / Humo intenso |

Se evalúa el máximo entre `score(us_aqi)` y `score(pm2_5)` (si ambos existen) para asegurar sensibilidad incluso ante picos rápidos de material particulado fino.

---

### 3.4 Combinación final del Riesgo de Incendio y Humo

Tomando los sub-índices no nulos ordenados de mayor a menor $[s_1, s_2, \dots]$:
- Si hay al menos 2 sub-índices disponibles:
  $$\text{score}_{\text{wildfire}} = \min\!\big(100,\ \text{round}(s_1 + 0{,}15 \cdot s_2)\big)$$
- Si solo hay 1 sub-índice disponible: $\text{score}_{\text{wildfire}} = s_1$ (con `status: 'degraded'`).

---

## 4. Generación determinística de Avisos Estimados (`shared/risk/estimatedAlerts.ts`)

Cada aviso generado lleva obligatoriamente `kind: 'estimated_advisory'`, respeta la ventana estricta `current + next24h`, filtra disparadores con `impact !== 'low'`, adapta unidades (`°C`/`°F`, `km/h`/`m/s`) y expone referencias oficiales por dominio (**PNA + INA** para crecida en corredor Paraná; **SAT SMN** `https://www.smn.gob.ar/alertas` para clima, incendios, humo e inundación pluvial en interior PBA):

| Condición disparadora (próximas 24 h o actual) | Dominio | Severidad |
| :--- | :--- | :---: |
| Código WMO `95`, `96`, `97` o `99` (tormenta eléctrica / granizo) | `weather` | `high` (`very_high` si `97`/`99`) |
| Ráfagas máximas `≥ 60 km/h` (o `≥ 80 km/h`) | `weather` | `moderate` (`high` si `≥ 80 km/h`) |
| Temperatura máxima `≥ 35 °C` (o sensación térmica `≥ 38 °C`) | `weather` | `high` (`very_high` si `≥ 40 °C`) |
| `FloodRiskSnapshot.level` en `high` o `very_high` | `flood` | Igual al nivel de riesgo |
| `WildfireSnapshot.level` en `high` o `very_high` | `wildfire` | Igual al nivel de riesgo |
| `AirQualitySnapshot.current.usAqi >= 101` o `pm25 >= 35,5` | `air_quality` | `high` (`very_high` si `usAqi > 150` o `pm25 >= 55,5`) |

---

## 5. Limitaciones científicas conocidas (visibles en UI)

Toda vista de riesgo debe exponer estas limitaciones de forma clara:

1. **Inundación fluvial (GloFAS v4 · 5 km):** Modela caudales diarios en ríos de gran y mediana escala (como el Paraná), pero **no modela** desagües pluviales urbanos, zanjas, arroyos menores ni sudestadas costeras, y no mide la altura hidrométrica real en metros del puerto de San Pedro (dato oficial del INA).
2. **Inundación pluvial (Open-Meteo · ~9–11 km):** Las lluvias convectivas de verano en PBA pueden concentrar acumulados muy superiores en celdas de pocos kilómetros que un modelo global promedia en una grilla de ~10 km.
3. **Incendios satelitales (NASA FIRMS VIIRS · 375 m):**
   - **Nubosidad densa o humo espeso** pueden ocultar incendios activos durante una pasada satelital (falsos negativos).
   - **Fuentes térmicas no incendiarias** (acerías/industrias en el corredor San Nicolás–Villa Constitución–Campana, quemas controladas pequeñas o reflejos solares en agua) pueden aparecer como focos de calor (falsos positivos, especialmente en confianza `low`).
   - Las pasadas de Suomi-NPP y NOAA-20 no son continuas minuto a minuto; existe latencia entre la ignición y la publicación NRT.
4. **Humo y calidad del aire (CAMS Global · ~45 km):** Su resolución espacial es gruesa; una pluma angosta de humo proveniente de islas del Delta puede sentirse fuertemente en la costa de San Pedro antes de reflejarse completamente en el promedio de la celda de 45 km.
