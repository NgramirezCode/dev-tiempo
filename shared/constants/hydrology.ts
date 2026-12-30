/**
 * Catálogo curado y verificado (2026-12-29) de estaciones hidrométricas oficiales
 * del corredor Río Paraná Inferior y Delta Superior en INA SIyAH (red PNA + SAT2),
 * junto con parámetros del Modelo Hidrológico v2 (ADR-006 y ADR-007).
 */

export interface CorridorStationCatalogEntry {
  readonly unid: number;
  readonly seriesId: number;
  readonly externalPortId: string | null;
  readonly sat2Unid?: number;
  readonly sat2SeriesId?: number;
  readonly name: string;
  readonly river: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly alertLevelM: number;
  readonly evacuationLevelM: number;
  /** Cota oficial PNA verificada más conservadora cuando la metadata del INA difiere (ej. Victoria 4,90 m vs. 5,90 m). */
  readonly evacuationLevelOverrideM?: number;
  readonly lowWaterLevelM: number | null;
  readonly zeroIgnM: number | null;
  readonly corridorOrder: number; // 1 = más aguas arriba (Diamante) .. 11 = más aguas abajo (Campana)
  readonly isDelta: boolean;
  readonly sudestadaSensitive: boolean;
}

export const PARANA_CORRIDOR_STATIONS: readonly CorridorStationCatalogEntry[] = [
  {
    unid: 31,
    seriesId: 31,
    externalPortId: '250',
    sat2Unid: 5900,
    sat2SeriesId: 29439,
    name: 'Diamante',
    river: 'Río Paraná',
    latitude: -32.066,
    longitude: -60.65,
    alertLevelM: 5.3,
    evacuationLevelM: 5.5,
    lowWaterLevelM: null,
    zeroIgnM: null,
    corridorOrder: 1,
    isDelta: false,
    sudestadaSensitive: false,
  },
  {
    unid: 32,
    seriesId: 32,
    externalPortId: '260',
    sat2Unid: 5894,
    sat2SeriesId: 29438,
    name: 'Victoria',
    river: 'Riacho Victoria / Paraná',
    latitude: -32.6317,
    longitude: -60.1653,
    alertLevelM: 4.6,
    evacuationLevelM: 4.9,
    evacuationLevelOverrideM: 4.9,
    lowWaterLevelM: 2.48,
    zeroIgnM: 1.536,
    corridorOrder: 2,
    isDelta: true,
    sudestadaSensitive: false,
  },
  {
    unid: 34,
    seriesId: 34,
    externalPortId: '280',
    sat2Unid: 5893,
    sat2SeriesId: 29435,
    name: 'Rosario',
    river: 'Río Paraná',
    latitude: -32.9433,
    longitude: -60.6308,
    alertLevelM: 5.0,
    evacuationLevelM: 5.25,
    lowWaterLevelM: 1.64,
    zeroIgnM: 2.923,
    corridorOrder: 3,
    isDelta: false,
    sudestadaSensitive: false,
  },
  {
    unid: 35,
    seriesId: 35,
    externalPortId: '290',
    sat2Unid: 5905,
    sat2SeriesId: 29436,
    name: 'Villa Constitución',
    river: 'Río Paraná',
    latitude: -33.2354,
    longitude: -60.3091,
    alertLevelM: 4.0,
    evacuationLevelM: 4.5,
    lowWaterLevelM: 1.3,
    zeroIgnM: 1.981,
    corridorOrder: 4,
    isDelta: false,
    sudestadaSensitive: false,
  },
  {
    unid: 36,
    seriesId: 36,
    externalPortId: '300',
    name: 'San Nicolás',
    river: 'Río Paraná',
    latitude: -33.335,
    longitude: -60.215,
    alertLevelM: 4.2,
    evacuationLevelM: 5.0,
    lowWaterLevelM: null,
    zeroIgnM: null,
    corridorOrder: 5,
    isDelta: false,
    sudestadaSensitive: true,
  },
  {
    unid: 37,
    seriesId: 37,
    externalPortId: '310',
    name: 'Ramallo',
    river: 'Río Paraná',
    latitude: -33.4781,
    longitude: -59.9957,
    alertLevelM: 3.5,
    evacuationLevelM: 4.0,
    lowWaterLevelM: 1.1,
    zeroIgnM: 1.642,
    corridorOrder: 6,
    isDelta: false,
    sudestadaSensitive: true,
  },
  {
    unid: 38,
    seriesId: 38,
    externalPortId: '320',
    name: 'San Pedro',
    river: 'Riacho San Pedro / Paraná',
    latitude: -33.6745,
    longitude: -59.6497,
    alertLevelM: 3.4,
    evacuationLevelM: 3.6,
    lowWaterLevelM: 0.84,
    zeroIgnM: 0.714,
    corridorOrder: 7,
    isDelta: true,
    sudestadaSensitive: true,
  },
  {
    unid: 39,
    seriesId: 39,
    externalPortId: '330',
    name: 'Baradero',
    river: 'Canal Baradero / Paraná',
    latitude: -33.8007,
    longitude: -59.4956,
    alertLevelM: 2.7,
    evacuationLevelM: 3.1,
    lowWaterLevelM: 0.7,
    zeroIgnM: 0.641,
    corridorOrder: 8,
    isDelta: true,
    sudestadaSensitive: true,
  },
  {
    unid: 45,
    seriesId: 45,
    externalPortId: '400',
    name: 'Ibicuy',
    river: 'Río Ibicuy / Delta',
    latitude: -33.75,
    longitude: -59.17,
    alertLevelM: 2.0,
    evacuationLevelM: 2.3,
    lowWaterLevelM: null,
    zeroIgnM: null,
    corridorOrder: 9,
    isDelta: true,
    sudestadaSensitive: true,
  },
  {
    unid: 40,
    seriesId: 40,
    externalPortId: '340',
    sat2Unid: 5907,
    sat2SeriesId: 29437,
    name: 'Zárate',
    river: 'Paraná de las Palmas',
    latitude: -34.0988,
    longitude: -59.0109,
    alertLevelM: 2.0,
    evacuationLevelM: 2.2,
    lowWaterLevelM: 0.25,
    zeroIgnM: 0.243,
    corridorOrder: 10,
    isDelta: true,
    sudestadaSensitive: true,
  },
  {
    unid: 41,
    seriesId: 41,
    externalPortId: '350',
    name: 'Campana',
    river: 'Paraná de las Palmas',
    latitude: -34.1556,
    longitude: -58.9582,
    alertLevelM: 2.2,
    evacuationLevelM: 2.45,
    lowWaterLevelM: null,
    zeroIgnM: 0.418,
    corridorOrder: 11,
    isDelta: true,
    sudestadaSensitive: true,
  },
] as const;

export const PARANA_CORRIDOR_WFS_UNIDS: readonly number[] = [
  ...PARANA_CORRIDOR_STATIONS.map((s) => s.unid),
  ...PARANA_CORRIDOR_STATIONS.map((s) => s.sat2Unid).filter((id): id is number => id !== undefined),
];

export const HYDROLOGY_V2_THRESHOLDS = {
  /** Radio máximo para considerar una estación hidrométrica como estación local primaria. */
  maxPrimaryStationDistanceKm: 35,
  /** Radio máximo respecto al corredor Paraná/Delta para consultar INA SIyAH y mostrar la tabla del corredor. */
  maxCorridorQueryDistanceKm: 60,
  /** Antigüedad máxima (horas) para considerar fresca una lectura de escala PNA (ciclo 3–12 h). */
  staleHoursThreshold: 24,
  /** Margen por debajo de la cota de alerta donde inicia el tramo Moderado (25–49). */
  alertApproachMarginM: 0.6,
  /** Variación 24 h mínima en metros para sumar bono por ascenso local. */
  risingDelta24hM: 0.1,
  risingDeltaBonus: 6,
  /** Mínimo de estaciones aguas arriba en alerta/evacuación creciente para sumar bono de onda. */
  upstreamAlertMinStations: 2,
  upstreamWaveBonus: 6,
  /** Sector de viento que genera represamiento / sudestada (ESE–SE–SSE–S). */
  sudestadaMinDeg: 110,
  sudestadaMaxDeg: 195,
  sudestadaModerateWindKmh: 25,
  sudestadaModerateGustKmh: 45,
  sudestadaModerateHours: 3,
  sudestadaStrongWindKmh: 35,
  sudestadaStrongGustKmh: 60,
  sudestadaStrongHours: 4,
  /** Margen bajo cota de alerta a partir del cual la sudestada aplica bono completo. */
  sudestadaHighStageMarginM: 0.8,
  sudestadaBonusModerateHighStage: 8,
  sudestadaBonusModerateLowStage: 4,
  sudestadaBonusStrongHighStage: 15,
  sudestadaBonusStrongLowStage: 8,
  /** Sobrecarga de sensibilidad en islas del Delta respecto a la costa continental. */
  deltaIslandsExtraScore: 8,
} as const;
