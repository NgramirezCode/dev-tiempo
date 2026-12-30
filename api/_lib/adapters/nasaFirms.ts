import { PBA_BBOX_CSV } from '../../../shared/constants/geography.js';
import { OFFICIAL_URLS, SOURCE_CATALOG } from '../../../shared/constants/sources.js';
import {
  deduplicateHotspots,
  FirmsCsvParseError,
  hotspotsToGeoJson,
  MAX_FIRMS_CSV_BYTES,
  parseFirmsCsv,
} from '../../../shared/risk/firmsCsv.js';
import {
  WildfireHotspotsFeedSchema,
  type FireHotspot,
  type WildfireHotspotsFeed,
} from '../../../shared/schemas/wildfire.js';
import type { ServerEnv } from '../env.js';
import { BffError } from '../errors.js';
import { fetchTextWithResilience } from '../httpClient.js';

export async function fetchNasaFirmsPbaFeed(
  days: number,
  env: ServerEnv,
  options: { fetchImpl?: typeof fetch; fetchedAt?: string } = {},
): Promise<WildfireHotspotsFeed> {
  const fetchedAt = options.fetchedAt ?? new Date().toISOString();
  const meta = SOURCE_CATALOG['nasa-firms-viirs'];

  // Degradación elegante y tipada cuando falta FIRMS_MAP_KEY en servidor
  if (!env.firmsMapKey) {
    return WildfireHotspotsFeedSchema.parse({
      bbox: PBA_BBOX_CSV,
      days,
      configStatus: 'MISSING_CONFIG',
      status: 'degraded',
      hotspots: [],
      geojson: { type: 'FeatureCollection', features: [] },
      messageEs:
        'FIRMS_MAP_KEY no está configurada en el servidor. Los focos satelitales activos de NASA FIRMS están deshabilitados en esta instancia.',
      attribution: {
        sourceId: 'nasa-firms-viirs',
        sourceName: meta.sourceName,
        license: meta.license,
        licenseUrl: meta.licenseUrl,
        sourceUrl: meta.sourceUrl,
        fetchedAt,
        dataTimestamp: fetchedAt,
        isFallback: false,
        isStale: false,
        notes: 'MISSING_CONFIG: falta variable de servidor FIRMS_MAP_KEY.',
      },
      generatedAt: fetchedAt,
    });
  }

  const settled = await Promise.allSettled(
    env.firmsSources.map(async (source) => {
      const url = `${OFFICIAL_URLS.nasaFirmsAreaCsvBase}/${encodeURIComponent(
        env.firmsMapKey as string,
      )}/${source}/${PBA_BBOX_CSV}/${days}`;

      const csvText = await fetchTextWithResilience(url, {
        timeoutMs: env.upstreamTimeoutMs,
        sourceName: `NASA FIRMS (${source})`,
        fetchImpl: options.fetchImpl,
        secretToRedact: env.firmsMapKey,
        maxBytes: MAX_FIRMS_CSV_BYTES,
      });

      try {
        return parseFirmsCsv(csvText);
      } catch (parseErr) {
        if (parseErr instanceof FirmsCsvParseError) {
          throw new BffError({
            code: 'UPSTREAM_INVALID_PAYLOAD',
            message: parseErr.message,
            userMessage: 'NASA FIRMS devolvió un formato CSV inválido o incompleto.',
            httpStatus: 502,
            retryable: true,
            source: `NASA FIRMS (${source})`,
          });
        }
        throw parseErr;
      }
    }),
  );

  const collected: FireHotspot[] = [];
  let succeededCount = 0;
  let lastRejectedError: unknown = null;

  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      succeededCount += 1;
      collected.push(...outcome.value);
    } else {
      lastRejectedError = outcome.reason;
    }
  }

  if (succeededCount === 0) {
    if (lastRejectedError instanceof BffError) {
      throw lastRejectedError;
    }
    throw new BffError({
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'All NASA FIRMS sources failed',
      userMessage: 'No pudimos consultar los focos satelitales de NASA FIRMS en este momento.',
      httpStatus: 503,
      retryable: true,
      source: 'nasa-firms-viirs',
    });
  }

  const merged = deduplicateHotspots(collected);
  const latestTimestamp = merged[0]?.acquiredAt ?? fetchedAt;
  const isPartial = succeededCount < env.firmsSources.length;

  return WildfireHotspotsFeedSchema.parse({
    bbox: PBA_BBOX_CSV,
    days,
    configStatus: 'OK',
    status: isPartial ? 'degraded' : 'ok',
    hotspots: merged,
    geojson: hotspotsToGeoJson(merged),
    messageEs: isPartial
      ? 'Una de las fuentes satelitales VIIRS no respondió; se muestran focos parciales disponibles.'
      : undefined,
    attribution: {
      sourceId: 'nasa-firms-viirs',
      sourceName: meta.sourceName,
      license: meta.license,
      licenseUrl: meta.licenseUrl,
      sourceUrl: meta.sourceUrl,
      fetchedAt,
      dataTimestamp: latestTimestamp,
      isFallback: false,
      isStale: false,
      notes: isPartial ? 'Respuesta parcial de satélites VIIRS.' : undefined,
    },
    generatedAt: fetchedAt,
  });
}
