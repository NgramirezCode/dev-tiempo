# ADR-007: Modelo Hidrológico v2 (Altura Real, Sudestada, Topología Local y GloFAS Fallback)

- **Estado:** Aceptada
- **Fecha:** 2026-12-29
- **Alcance:** Motor determinístico de riesgo de inundación (`shared/risk/floodRisk.ts`) y avisos estimados (`shared/risk/estimatedAlerts.ts`)

## Contexto

El modelo v1 (`ADR-005`) evaluaba el riesgo fluvial únicamente mediante caudal modelado por GloFAS v4 (resolución 5 km) comparado contra una ventana móvil de 365 días. La auditoría de producción del 29/12/2026 detectó cuatro limitaciones estructurales en el corredor San Pedro–Delta del Paraná:
1. Una ventana móvil de 365 días distorsiona los percentiles en ríos regulados con ciclos plurianuales Niño/Niña (en un año seco como 2025, `0,95 × max_365d` disparaba `Muy Alto` con caudales normales).
2. GloFAS v4 sobrestima el pico absoluto en la llanura aluvial del Paraná inferior (`42.363 m³/s` vs. `3,17 m` reales en Puerto San Pedro, por debajo de Alerta `3,40 m`) y en localidades como Rosario o Baradero el redondeo de celda de 5 km puede caer fuera del cauce.
3. No modelaba la **sudestada** (viento persistente del sector SE–S que actúa como tapón hidráulico desde el Río de la Plata y eleva rápidamente los niveles en Canal Baradero, Riacho San Pedro e islas).
4. No diferenciaba la **geomorfología local**: el casco urbano de San Pedro se ubica sobre la barranca pampeana (`+29 m` s.n.m., inmune al desborde fluvial directo y vulnerable solo a anegamiento pluvial), mientras que la Costanera/Puerto/Riacho (`0–3 m`) y las islas del Delta (`0–3 m`) responden directamente a la altura del río y la sudestada.

## Decisión

Evolucionar `shared/risk/floodRisk.ts` al **Modelo Hidrológico v2**, preservando determinismo 100 % puro, explicabilidad y compatibilidad hacia atrás:

### 1. Jerarquía de evidencia fluvial
1. **Nivel 1 (Primario): Altura real vs. cotas oficiales (`gaugeSubIndex`)** — activo cuando existe una estación INA/PNA dentro de `<= 35 km`, con lectura fresca (`<= 24 h`) y cotas oficiales de alerta ($A$) y evacuación ($E$):
   - $H < A - 0{,}60\text{ m}$ → `0–24` (`low`)
   - $A - 0{,}60\text{ m} \le H < A$ → `25–49` (`moderate`)
   - $A \le H < E$ → `50–74` (`high`)
   - $H \ge E$ → `75–100` (`very_high`)
   - **Bono de tendencia y onda aguas arriba:** `+6 pts` si `delta24hM >= +0,10 m`; `+6 pts` adicionales si `>= 2` estaciones aguas arriba (Diamante, Victoria, Rosario, Villa Constitución, San Nicolás, Ramallo) están en `alert`/`evacuation` con tendencia creciente.
2. **Nivel 2 (Amplificador hidrometeorológico): Factor Sudestada (`sudestadaBonus`, `0–15 pts`)** — evaluado sobre la serie horaria de próximas 24 h (viento proveniente del cuadrante `110°–195°` ESE–S):
   - Moderada (`>= 25 km/h` sostenidos o ráfagas `>= 45 km/h` durante `>= 3 h` en 24 h): `+8 pts` si el río está a `<= 0,80 m` del alerta (`+4 pts` si río bajo).
   - Fuerte (`>= 35 km/h` sostenidos o ráfagas `>= 60 km/h` durante `>= 4 h` en 24 h): `+15 pts` si el río está a `<= 0,80 m` del alerta (`+8 pts` si río bajo).
3. **Nivel 3 (Contexto de cuenca y Fallback automático): GloFAS v4 calibrado (5 años)** — ventana histórica ampliada a `1825 días` (`p50/p75/p90/p97`), off-by-one corregido a 7 días y tope preventivo `74` (`high`) cuando el caudal modelado está en descenso (`trend3dPct <= -1 %`) sin confirmación de escala real. Cuando hay estación INA activa, GloFAS permanece como indicador de tendencia de cuenca a 7–14 días sin sobrescribir la altura oficial.

### 2. Combinación pluvial + fluvial y zonificación topológica
- El bono compuesto `+0,15 × min(P, F)` se aplica **únicamente cuando ambos sub-índices son `>= 25` (`moderate`)**, eliminando ruido por lluvias menores.
- Para localidades ribereñas de barranca-delta (San Pedro, Baradero, Ramallo, San Nicolás, Villa Constitución, Rosario, Zárate, Campana), el snapshot expone `topographicZones` diferenciando explícitamente:
  - **`bluff_urban` (Casco urbano sobre barranca):** gobernado por el sub-índice **pluvial**.
  - **`riverfront_lowland` (Costanera / Puerto / Bajos ribereños):** gobernado por **fluvial real + sudestada + pluvial**.
  - **`delta_islands` (Islas del Delta):** máxima sensibilidad fluvial (`+8 pts` sobre escala ribereña cuando $H \ge A - 0{,}60\text{ m}$ o hay sudestada activa).

## Consecuencias

- **Positivas:** Refleja fielmente el estado real del Río Paraná en San Pedro (`3,17 m` vs. `3,40 m` alerta + alerta aguas arriba + sudestada prevista = `Alto` en Costanera/Islas y `Bajo` pluvial en casco urbano sobre barranca), elimina falsos `Muy Alto` en años secos y mantiene cobertura total para el interior de PBA sin estaciones ribereñas.
- **Obligación legal:** Todo aviso sigue rotulado como **estimación informativa (no oficial)** con enlaces directos a SMN (`https://www.smn.gob.ar/alertas`), INA (`https://alerta.ina.gob.ar/`) y PNA (`https://contenidosweb.prefecturanaval.gob.ar/alturas/`).
