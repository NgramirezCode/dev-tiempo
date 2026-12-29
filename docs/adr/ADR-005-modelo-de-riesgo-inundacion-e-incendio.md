# ADR-005: Modelo transparente de cálculo y comunicación del riesgo (Inundación e Incendio)

- **Estado:** Aceptada
- **Fecha:** 2026-12-28

## Contexto

Las APIs gratuitas entregan variables físicas (caudal en `m³/s`, lluvia en `mm`, focos de calor en coordenadas, humedad, viento y PM2.5), pero el usuario final necesita entender rápidamente el nivel de riesgo (`Bajo`, `Moderado`, `Alto`, `Muy Alto`) sin caer en falsas alarmas ni en falsa sensación de seguridad.

## Decisión

Implementar un **motor de riesgo determinístico, testeable y explicable** en `shared/risk/`, devolviendo siempre:

- Nivel estandarizado en 4 escalas (`low`, `moderate`, `high`, `very_high`) con código de color accesible (WCAG AA) + icono + texto (nunca solo color).
- Lista explícita de factores contribuyentes (ej. _"Lluvia acumulada 24 h: 68 mm"_, _"Caudal fluvial por encima del percentil 75 histórico"_, _"3 focos VIIRS a menos de 25 km"_).
- Metadatos obligatorios: fuente, hora de actualización y etiqueta clara de **estimación informativa**.

### Reglas base (a detallar con fórmulas exactas en `docs/07-logica-de-riesgo.md`)

1. **Riesgo de Inundación:** Máximo ponderado entre dos sub-índices:
   - _Sub-índice pluvial:_ Lluvia acumulada observada/prevista en 24 h y 72 h (umbrales calibrados para llanura pampeana/PBA).
   - _Sub-índice fluvial:_ Relación del caudal actual/previsto (`river_discharge`) frente a la mediana y percentil 75/máximo de la serie GloFAS en esa celda.
2. **Riesgo de Incendio y Humo:** Combinación de:
   - _Peligro meteorológico:_ Regla 30-30-30 (temperatura mayor a 30 °C, humedad menor a 30 %, viento mayor a 30 km/h) + días sin lluvia significativa.
   - _Proximidad de focos activos (FIRMS):_ Distancia mínima y cantidad de detecciones VIIRS (ponderando confianza `high`/`nominal` y descartando o atenuando `low` aislados) en radios de 15 km y 50 km (clave para humo de islas del Delta en San Pedro).
   - _Impacto de humo:_ `pm2_5` y `us_aqi` de Open-Meteo Air Quality.

## Alternativas descartadas

- **Modelos de ML caja negra o índices sin trazabilidad:** Imposibles de auditar sin dataset histórico etiquetado de emergencias locales y difíciles de explicar al usuario.

## Consecuencias

- **Positivas:** 100 % cubrible con tests unitarios, explicable al usuario y resiliente si falta una de las sub-fuentes.
- **Obligación ética y de diseño:** Incluir siempre aviso visible de que la app es una herramienta informativa personal y **no reemplaza** alertas ni indicaciones del SMN, Defensa Civil PBA, Bomberos ni Prefectura Naval.
