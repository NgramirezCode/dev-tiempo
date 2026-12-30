import { SAN_PEDRO_COORDS } from '../../../shared/constants/geography.js';
import {
  HYDROLOGY_V2_THRESHOLDS,
  PARANA_CORRIDOR_STATIONS,
  PARANA_CORRIDOR_WFS_UNIDS,
  type CorridorStationCatalogEntry,
} from '../../../shared/constants/hydrology.js';
import { OFFICIAL_URLS, SOURCE_CATALOG } from '../../../shared/constants/sources.js';
import { getTodayIsoDateAr, shiftIsoDate } from '../../../shared/risk/datetime.js';
import { haversineDistanceKm, roundCoordinate } from '../../../shared/risk/geo.js';
import type { DataAttribution } from '../../../shared/schemas/common.js';
import {
  HydrologyCorridorFeedSchema,
  type HydrologyCorridorFeed,
  type HydrologyOfficialStatus,
  type HydrologyStationRole,
  type HydrologyStationSnapshot,
  type HydrologyTrend,
} from '../../../shared/schemas/hydrology.js';
import { z } from 'zod';
import { CircuitBreaker } from '../circuitBreaker.js';
import type { ServerEnv } from '../env.js';
import { BffError } from '../errors.js';
import { fetchJsonWithResilience } from '../httpClient.js';

const INA_L1_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutos en memoria por contenedor cálido

const inaWfsCircuitBreaker = new CircuitBreaker({
  failureThreshold: 3,
  cooldownMs: 5 * 60 * 1000,
});

const inaA5CircuitBreaker = new CircuitBreaker({
  failureThreshold: 3,
  cooldownMs: 5 * 60 * 1000,
});

interface CachedRawCorridor {
  readonly fetchedAt: string;
  readonly fetchedAtMs: number;
  readonly stationsRaw: readonly NormalizedStationCore[];
}

interface CachedA5Station {
  readonly fetchedAt: string;
  readonly fetchedAtMs: number;
  readonly core: NormalizedStationCore;
}

interface NormalizedStationCore {
  readonly catalog: CorridorStationCatalogEntry;
  readonly seriesId: number;
  readonly heightM: number;
  readonly previousHeightM: number | null;
  readonly delta24hM: number | null;
  readonly trend: HydrologyTrend;
  readonly officialStatus: HydrologyOfficialStatus;
  readonly alertLevelM: number | null;
  readonly evacuationLevelM: number | null;
  readonly lowWaterLevelM: number | null;
  readonly zeroIgnM: number | null;
  readonly observedAt: string;
  readonly telemetryKind: 'pna_scale' | 'sat2_hourly';
}

let inaL1Cache: CachedRawCorridor | null = null;
const inaA5L1Cache = new Map<number, CachedA5Station>();

/** Reinicia el estado SRE en memoria (exclusivo para pruebas determinísticas). */
export function resetInaHydrologyState(): void {
  inaWfsCircuitBreaker.reset();
  inaA5CircuitBreaker.reset();
  inaL1Cache = null;
  inaA5L1Cache.clear();
}

/** Inspección de estado del circuit breaker WFS para pruebas unitarias determinísticas. */
export function getInaWfsCircuitState(nowMs: number = Date.now()) {
  return inaWfsCircuitBreaker.getState(nowMs);
}

/**
 * Preprocesamiento estricto para campos numéricos opcionales del WFS/API INA:
 * convierte cadenas vacías ("", "   "), null o undefined en `null` en lugar de coercer "" -> 0.
 */
const OptionalStrictNumberSchema = z.preprocess((value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  return value;
}, z.number().finite().nullable().optional());

const RequiredStrictIntSchema = z.preprocess((value) => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}, z.number().int());

const OptionalStrictIntSchema = z.preprocess((value) => {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}, z.number().int().optional());

const InaWfsFeatureSchema = z.object({
  geometry: z
    .object({
      coordinates: z.tuple([z.number(), z.number()]).optional(),
    })
    .nullable()
    .optional(),
  properties: z.object({
    unid: RequiredStrictIntSchema,
    series_id: OptionalStrictIntSchema,
    nombre: z.string().optional(),
    tabla: z.string().optional(),
    valor: OptionalStrictNumberSchema,
    valor_precedente: OptionalStrictNumberSchema,
    fecha: z.string().nullable().optional(),
    timeend: z.string().nullable().optional(),
    tendencia: z.string().nullable().optional(),
    estado: z.string().nullable().optional(),
    nivel_de_alerta: OptionalStrictNumberSchema,
    nivel_de_evacuacion: OptionalStrictNumberSchema,
    nivel_de_aguas_bajas: OptionalStrictNumberSchema,
    cero_ign: OptionalStrictNumberSchema,
    timeseries: z.unknown().optional(),
  }),
});

const InaWfsCollectionSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(InaWfsFeatureSchema),
});

const InaA5ObservationSchema = z.array(
  z.object({
    series_id: OptionalStrictIntSchema,
    timestart: z.string(),
    valor: OptionalStrictNumberSchema,
  }),
);

function normalizeIsoUtc(raw: string | null | undefined, fallbackIso: string): string {
  if (!raw) return fallbackIso;
  const trimmed = raw.trim();
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return fallbackIso;
  return new Date(parsed).toISOString();
}

function roundOpt(value: number | null | undefined, decimals = 2): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return roundCoordinate(value, decimals);
}

function mapInaTrend(
  rawTrend: string | null | undefined,
  delta24hM: number | null,
): HydrologyTrend {
  const token = rawTrend?.trim().toLowerCase() ?? '';
  if (token.includes('crece') || token.includes('sube')) return 'rising';
  if (token.includes('baja') || token.includes('desc')) return 'falling';
  if (token.includes('estac') || token.includes('perm') || token.includes('estab')) {
    return 'steady';
  }
  if (delta24hM !== null) {
    if (delta24hM >= 0.03) return 'rising';
    if (delta24hM <= -0.03) return 'falling';
    return 'steady';
  }
  return 'unknown';
}

function mapInaStatus(
  rawStatus: string | null | undefined,
  heightM: number,
  alertLevelM: number | null,
  evacuationLevelM: number | null,
  lowWaterLevelM: number | null,
): HydrologyOfficialStatus {
  // Priorizar umbrales numéricos verificados para evitar subestimaciones si la metadata de INA difiere de PNA (ej. Victoria 4,90 m vs 5,90 m)
  if (evacuationLevelM !== null && heightM >= evacuationLevelM) return 'evacuation';
  if (alertLevelM !== null && heightM >= alertLevelM) return 'alert';

  const token = rawStatus?.trim().toLowerCase() ?? '';
  if (token.includes('evacu')) return 'evacuation';
  if (token.includes('alerta')) return 'alert';
  if (token.includes('baja')) return 'low_water';
  if (token.includes('normal')) return 'normal';

  if (lowWaterLevelM !== null && heightM <= lowWaterLevelM) return 'low_water';
  return alertLevelM !== null ? 'normal' : 'unknown';
}

function extractPreviousFromTimeseries(rawTimeseries: unknown, observedMs: number): number | null {
  let entries: unknown = rawTimeseries;
  if (typeof rawTimeseries === 'string') {
    try {
      entries = JSON.parse(rawTimeseries);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(entries) || entries.length < 2) return null;

  let bestVal: number | null = null;
  let bestDiff = Infinity;
  const targetMs = observedMs - 24 * 3_600_000;

  for (const row of entries) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const tsMs = Date.parse(String(row[0]));
    const val = Number(row[1]);
    if (Number.isNaN(tsMs) || !Number.isFinite(val)) continue;
    if (tsMs >= observedMs - 3_600_000) continue;
    const diff = Math.abs(tsMs - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestVal = val;
    }
  }

  return bestVal !== null ? roundCoordinate(bestVal, 2) : null;
}

function buildInaAttribution(
  fetchedAt: string,
  dataTimestamp: string,
  notes?: string,
): DataAttribution {
  const meta = SOURCE_CATALOG['ina-siyah'];
  return {
    sourceId: 'ina-siyah',
    sourceName: meta.sourceName,
    license: meta.license,
    licenseUrl: meta.licenseUrl,
    sourceUrl: meta.sourceUrl,
    fetchedAt,
    dataTimestamp,
    isFallback: false,
    isStale: false,
    ...(notes ? { notes } : {}),
  };
}

/**
 * Normaliza el GeoJSON WFS de INA SIyAH (`public2:ultimas_alturas_con_timeseries`)
 * consolidando las 11 localidades curadas del corredor Paraná Inferior + Delta
 * (prefiriendo lecturas telemétricas horarias `sat2` cuando son más frescas).
 */
export function normalizeInaWfsCorridor(
  rawPayload: unknown,
  fetchedAt: string = new Date().toISOString(),
): NormalizedStationCore[] {
  const parsed = InaWfsCollectionSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'INA SIyAH WFS payload failed schema validation',
      userMessage: 'Los datos hidrométricos del INA tienen un formato inesperado.',
      httpStatus: 502,
      retryable: true,
      source: 'ina-siyah',
    });
  }

  const byUnid = new Map<number, z.infer<typeof InaWfsFeatureSchema>>();
  for (const feature of parsed.data.features) {
    byUnid.set(feature.properties.unid, feature);
  }

  const results: NormalizedStationCore[] = [];

  for (const catalog of PARANA_CORRIDOR_STATIONS) {
    const pnaFeature = byUnid.get(catalog.unid);
    const sat2Feature = catalog.sat2Unid !== undefined ? byUnid.get(catalog.sat2Unid) : undefined;

    const pnaVal = roundOpt(pnaFeature?.properties.valor);
    const sat2Val = roundOpt(sat2Feature?.properties.valor);

    const pnaTimeStr = pnaFeature?.properties.fecha ?? pnaFeature?.properties.timeend ?? null;
    const sat2TimeStr = sat2Feature?.properties.fecha ?? sat2Feature?.properties.timeend ?? null;
    const pnaMs = pnaTimeStr ? Date.parse(pnaTimeStr) : Number.NaN;
    const sat2Ms = sat2TimeStr ? Date.parse(sat2TimeStr) : Number.NaN;

    const useSat2 =
      sat2Feature !== undefined &&
      sat2Val !== null &&
      (pnaVal === null || (!Number.isNaN(sat2Ms) && (Number.isNaN(pnaMs) || sat2Ms > pnaMs)));

    const chosen = useSat2 ? sat2Feature : pnaFeature;
    const chosenVal = useSat2 ? sat2Val : pnaVal;

    if (!chosen || chosenVal === null) continue;

    const observedAt = normalizeIsoUtc(
      chosen.properties.fecha ?? chosen.properties.timeend,
      fetchedAt,
    );
    const observedMs = Date.parse(observedAt);

    const prevFromField = roundOpt(chosen.properties.valor_precedente);
    const prevFromSeries =
      prevFromField ?? extractPreviousFromTimeseries(chosen.properties.timeseries, observedMs);
    const delta24hM =
      prevFromSeries !== null ? roundCoordinate(chosenVal - prevFromSeries, 2) : null;

    const alertLevelM =
      roundOpt(pnaFeature?.properties.nivel_de_alerta ?? chosen.properties.nivel_de_alerta) ??
      catalog.alertLevelM;
    const evacuationLevelM =
      catalog.evacuationLevelOverrideM ??
      roundOpt(
        pnaFeature?.properties.nivel_de_evacuacion ?? chosen.properties.nivel_de_evacuacion,
      ) ??
      catalog.evacuationLevelM;
    const lowWaterLevelM =
      roundOpt(
        pnaFeature?.properties.nivel_de_aguas_bajas ?? chosen.properties.nivel_de_aguas_bajas,
      ) ?? catalog.lowWaterLevelM;
    const zeroIgnM =
      roundOpt(pnaFeature?.properties.cero_ign ?? chosen.properties.cero_ign, 3) ??
      catalog.zeroIgnM;

    results.push({
      catalog,
      seriesId:
        chosen.properties.series_id ??
        (useSat2 && catalog.sat2SeriesId ? catalog.sat2SeriesId : catalog.seriesId),
      heightM: chosenVal,
      previousHeightM: prevFromSeries,
      delta24hM,
      trend: mapInaTrend(chosen.properties.tendencia, delta24hM),
      officialStatus: mapInaStatus(
        chosen.properties.estado,
        chosenVal,
        alertLevelM,
        evacuationLevelM,
        lowWaterLevelM,
      ),
      alertLevelM,
      evacuationLevelM,
      lowWaterLevelM,
      zeroIgnM,
      observedAt,
      telemetryKind: useSat2 ? 'sat2_hourly' : 'pna_scale',
    });
  }

  return results;
}

/**
 * Fallback quirúrgico vía API `a5` para la estación más cercana del catálogo (<= 35 km) si WFS falla.
 */
export function normalizeInaA5SeriesObservations(
  rawPayload: unknown,
  catalog: CorridorStationCatalogEntry,
  _fetchedAt: string = new Date().toISOString(),
): NormalizedStationCore | null {
  const parsed = InaA5ObservationSchema.safeParse(rawPayload);
  if (!parsed.success || parsed.data.length === 0) return null;

  const sorted = parsed.data
    .filter(
      (obs): obs is { series_id?: number; timestart: string; valor: number } =>
        typeof obs.valor === 'number' &&
        Number.isFinite(obs.valor) &&
        !Number.isNaN(Date.parse(obs.timestart)),
    )
    .sort((a, b) => Date.parse(a.timestart) - Date.parse(b.timestart));

  const latest = sorted[sorted.length - 1];
  if (!latest) return null;

  const heightM = roundCoordinate(latest.valor, 2);
  const observedAt = new Date(Date.parse(latest.timestart)).toISOString();
  const observedMs = Date.parse(observedAt);

  // Buscar observación más cercana a 24 h atrás
  let previousHeightM: number | null = null;
  let bestDiff = Infinity;
  const targetMs = observedMs - 24 * 3_600_000;
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const obs = sorted[i];
    if (!obs) continue;
    const ms = Date.parse(obs.timestart);
    const diff = Math.abs(ms - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      previousHeightM = roundCoordinate(obs.valor, 2);
    }
  }

  const delta24hM = previousHeightM !== null ? roundCoordinate(heightM - previousHeightM, 2) : null;
  const effectiveEvacM = catalog.evacuationLevelOverrideM ?? catalog.evacuationLevelM;

  return {
    catalog,
    seriesId: catalog.seriesId,
    heightM,
    previousHeightM,
    delta24hM,
    trend: mapInaTrend(null, delta24hM),
    officialStatus: mapInaStatus(
      null,
      heightM,
      catalog.alertLevelM,
      effectiveEvacM,
      catalog.lowWaterLevelM,
    ),
    alertLevelM: catalog.alertLevelM,
    evacuationLevelM: effectiveEvacM,
    lowWaterLevelM: catalog.lowWaterLevelM,
    zeroIgnM: catalog.zeroIgnM,
    observedAt,
    telemetryKind: 'pna_scale',
  };
}

function findNearestCatalogStation(
  latitude: number,
  longitude: number,
  maxDistanceKm: number,
): CorridorStationCatalogEntry | null {
  let nearest: CorridorStationCatalogEntry | null = null;
  let nearestDist = Infinity;
  for (const station of PARANA_CORRIDOR_STATIONS) {
    const dist = haversineDistanceKm(latitude, longitude, station.latitude, station.longitude);
    if (dist <= maxDistanceKm && dist < nearestDist) {
      nearest = station;
      nearestDist = dist;
    }
  }
  return nearest;
}

function projectCorridorForLocation(
  cores: readonly NormalizedStationCore[],
  referenceLat: number,
  referenceLon: number,
  fetchedAt: string,
  nowMs: number,
): { stations: HydrologyStationSnapshot[]; primaryStation: HydrologyStationSnapshot | null } {
  if (cores.length === 0) {
    return { stations: [], primaryStation: null };
  }

  const withDistance = cores.map((core) => ({
    core,
    distanceKm: roundCoordinate(
      haversineDistanceKm(
        referenceLat,
        referenceLon,
        core.catalog.latitude,
        core.catalog.longitude,
      ),
      1,
    ),
  }));

  let nearestEligible: (typeof withDistance)[number] | null = null;
  for (const item of withDistance) {
    if (item.distanceKm <= HYDROLOGY_V2_THRESHOLDS.maxPrimaryStationDistanceKm) {
      if (!nearestEligible || item.distanceKm < nearestEligible.distanceKm) {
        nearestEligible = item;
      }
    }
  }

  // Si la ubicación está lejos del río (ej. Pergamino/La Plata), ordenar roles respecto a San Pedro (orden 7)
  const pivotOrder = nearestEligible?.core.catalog.corridorOrder ?? 7;

  const stations: HydrologyStationSnapshot[] = withDistance
    .map(({ core, distanceKm }) => {
      const isPrimary = nearestEligible?.core.catalog.unid === core.catalog.unid;
      let role: HydrologyStationRole;
      if (isPrimary) {
        role = 'primary';
      } else if (core.catalog.corridorOrder < pivotOrder) {
        role = 'upstream';
      } else if (core.catalog.unid === 45) {
        role = 'delta';
      } else {
        role = 'downstream';
      }

      const ageHours = (nowMs - Date.parse(core.observedAt)) / 3_600_000;
      const isStale =
        !Number.isFinite(ageHours) || ageHours > HYDROLOGY_V2_THRESHOLDS.staleHoursThreshold;
      const marginToAlertM =
        core.alertLevelM !== null ? roundCoordinate(core.alertLevelM - core.heightM, 2) : null;
      const marginToEvacuationM =
        core.evacuationLevelM !== null
          ? roundCoordinate(core.evacuationLevelM - core.heightM, 2)
          : null;

      return {
        stationId: `ina-${core.catalog.unid}`,
        externalPortId: core.catalog.externalPortId,
        seriesId: core.seriesId,
        name: core.catalog.name,
        river: core.catalog.river,
        latitude: core.catalog.latitude,
        longitude: core.catalog.longitude,
        distanceKm,
        role,
        corridorOrder: core.catalog.corridorOrder,
        heightM: core.heightM,
        previousHeightM: core.previousHeightM,
        delta24hM: core.delta24hM,
        trend: core.trend,
        officialStatus: core.officialStatus,
        alertLevelM: core.alertLevelM,
        evacuationLevelM: core.evacuationLevelM,
        lowWaterLevelM: core.lowWaterLevelM,
        zeroIgnM: core.zeroIgnM,
        marginToAlertM,
        marginToEvacuationM,
        observedAt: core.observedAt,
        isStale,
        telemetryKind: core.telemetryKind,
        source: buildInaAttribution(
          fetchedAt,
          core.observedAt,
          core.telemetryKind === 'sat2_hourly'
            ? 'Lectura telemétrica horaria SAT2 (INA).'
            : 'Lectura de escala Prefectura Naval Argentina vía INA SIyAH.',
        ),
      };
    })
    .sort((a, b) => a.corridorOrder - b.corridorOrder);

  const primaryStation = stations.find((s) => s.role === 'primary') ?? null;
  return { stations, primaryStation };
}

export interface InaHydrologyFetchOptions {
  readonly fetchImpl?: typeof fetch;
  readonly nowMs?: number;
  readonly bypassCache?: boolean;
}

export interface InaHydrologyResult {
  readonly feed: HydrologyCorridorFeed;
  readonly primaryStation: HydrologyStationSnapshot | null;
}

/**
 * Obtiene el corredor hidrométrico del Río Paraná Inferior y Delta desde INA SIyAH
 * con feature flag, circuit breaker SRE, caché L1 y degradación elegante garantizada.
 */
export async function fetchInaHydrologyCorridor(
  referenceLat: number = SAN_PEDRO_COORDS.latitude,
  referenceLon: number = SAN_PEDRO_COORDS.longitude,
  env: ServerEnv,
  options: InaHydrologyFetchOptions = {},
): Promise<InaHydrologyResult> {
  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (!env.hydrologyInaEnabled) {
    const feed = HydrologyCorridorFeedSchema.parse({
      corridor: 'parana-inferior-delta',
      enabled: false,
      circuitOpen: false,
      stations: [],
      status: 'degraded',
      attribution: buildInaAttribution(
        nowIso,
        nowIso,
        'Deshabilitado por HYDROLOGY_INA_ENABLED=false.',
      ),
      generatedAt: nowIso,
    });
    return { feed, primaryStation: null };
  }

  const useL1Cache = !options.bypassCache && !options.fetchImpl;
  if (useL1Cache && inaL1Cache && nowMs - inaL1Cache.fetchedAtMs < INA_L1_CACHE_TTL_MS) {
    const projected = projectCorridorForLocation(
      inaL1Cache.stationsRaw,
      referenceLat,
      referenceLon,
      inaL1Cache.fetchedAt,
      nowMs,
    );
    const latestObs =
      projected.primaryStation?.observedAt ?? projected.stations[0]?.observedAt ?? nowIso;
    const feed = HydrologyCorridorFeedSchema.parse({
      corridor: 'parana-inferior-delta',
      enabled: true,
      circuitOpen: false,
      stations: projected.stations,
      status: projected.stations.length > 0 ? 'ok' : 'degraded',
      attribution: buildInaAttribution(inaL1Cache.fetchedAt, latestObs),
      generatedAt: nowIso,
    });
    return { feed, primaryStation: projected.primaryStation };
  }

  const wfsCanRequest = inaWfsCircuitBreaker.canRequest(nowMs);
  const nearestEligibleCatalog = findNearestCatalogStation(
    referenceLat,
    referenceLon,
    HYDROLOGY_V2_THRESHOLDS.maxPrimaryStationDistanceKm,
  );

  let cores: NormalizedStationCore[] = [];
  let usedA5Fallback = false;
  let fallbackStationName: string | null = null;

  if (wfsCanRequest) {
    const cql = `unid IN (${PARANA_CORRIDOR_WFS_UNIDS.join(',')})`;
    const params = new URLSearchParams({
      service: 'WFS',
      version: '1.0.0',
      request: 'GetFeature',
      typeName: 'public2:ultimas_alturas_con_timeseries',
      outputFormat: 'application/json',
      CQL_FILTER: cql,
    });
    const wfsUrl = `${OFFICIAL_URLS.inaWfsOws}?${params.toString()}`;

    try {
      const rawWfs = await fetchJsonWithResilience(wfsUrl, {
        timeoutMs: env.inaTimeoutMs,
        maxRetries: 1,
        sourceName: 'INA SIyAH (WFS)',
        headers: {
          'User-Agent': env.metUserAgent,
          Accept: 'application/json',
        },
        fetchImpl: options.fetchImpl,
      });
      cores = normalizeInaWfsCorridor(rawWfs, nowIso);
      if (cores.length > 0) {
        inaWfsCircuitBreaker.recordSuccess();
        if (useL1Cache) {
          inaL1Cache = {
            fetchedAt: nowIso,
            fetchedAtMs: nowMs,
            stationsRaw: cores,
          };
        }
      } else {
        inaWfsCircuitBreaker.recordFailure(nowMs);
      }
    } catch {
      // Registrar fallo en el breaker WFS de forma independiente del respaldo /a5
      inaWfsCircuitBreaker.recordFailure(nowMs);
    }
  }

  // Fallback puntual vía API /a5 para la estación más cercana (<= 35 km), con caché L1 y breaker propio
  if (cores.length === 0 && nearestEligibleCatalog) {
    const cachedA5 = useL1Cache ? inaA5L1Cache.get(nearestEligibleCatalog.unid) : undefined;
    if (cachedA5 && nowMs - cachedA5.fetchedAtMs < INA_L1_CACHE_TTL_MS) {
      cores = [cachedA5.core];
      usedA5Fallback = true;
      fallbackStationName = nearestEligibleCatalog.name;
    } else if (inaA5CircuitBreaker.canRequest(nowMs)) {
      try {
        const today = getTodayIsoDateAr(new Date(nowMs));
        const start = shiftIsoDate(today, -3);
        const end = shiftIsoDate(today, 1);
        const a5Url = `${OFFICIAL_URLS.inaA5SeriesBase}/${nearestEligibleCatalog.seriesId}/observaciones?timestart=${start}&timeend=${end}`;
        const rawA5 = await fetchJsonWithResilience(a5Url, {
          timeoutMs: env.inaTimeoutMs,
          maxRetries: 0,
          sourceName: 'INA SIyAH (API a5)',
          headers: {
            'User-Agent': env.metUserAgent,
            Accept: 'application/json',
          },
          fetchImpl: options.fetchImpl,
        });
        const fallbackCore = normalizeInaA5SeriesObservations(
          rawA5,
          nearestEligibleCatalog,
          nowIso,
        );
        if (fallbackCore) {
          inaA5CircuitBreaker.recordSuccess();
          if (useL1Cache) {
            inaA5L1Cache.set(nearestEligibleCatalog.unid, {
              fetchedAt: nowIso,
              fetchedAtMs: nowMs,
              core: fallbackCore,
            });
          }
          cores = [fallbackCore];
          usedA5Fallback = true;
          fallbackStationName = nearestEligibleCatalog.name;
        } else {
          inaA5CircuitBreaker.recordFailure(nowMs);
        }
      } catch {
        inaA5CircuitBreaker.recordFailure(nowMs);
      }
    }
  }

  if (cores.length === 0) {
    const wfsOpen = inaWfsCircuitBreaker.getState(nowMs) === 'open';
    const feed = HydrologyCorridorFeedSchema.parse({
      corridor: 'parana-inferior-delta',
      enabled: true,
      circuitOpen: wfsOpen,
      stations: [],
      status: 'degraded',
      attribution: buildInaAttribution(
        nowIso,
        nowIso,
        wfsOpen
          ? 'Circuit breaker SRE abierto temporalmente ante fallos previos del INA.'
          : 'INA SIyAH temporalmente no disponible; degradación automática a GloFAS.',
      ),
      generatedAt: nowIso,
    });
    return { feed, primaryStation: null };
  }

  const projected = projectCorridorForLocation(cores, referenceLat, referenceLon, nowIso, nowMs);
  const latestObs =
    projected.primaryStation?.observedAt ?? projected.stations[0]?.observedAt ?? nowIso;

  const feed = HydrologyCorridorFeedSchema.parse({
    corridor: 'parana-inferior-delta',
    enabled: true,
    circuitOpen: inaWfsCircuitBreaker.getState(nowMs) === 'open',
    stations: projected.stations,
    status: usedA5Fallback ? 'degraded' : 'ok',
    attribution: buildInaAttribution(
      nowIso,
      latestObs,
      usedA5Fallback
        ? `Respaldo puntual INA API a5 (${fallbackStationName ?? 'estación cercana'}).`
        : undefined,
    ),
    generatedAt: nowIso,
  });

  return { feed, primaryStation: projected.primaryStation };
}
