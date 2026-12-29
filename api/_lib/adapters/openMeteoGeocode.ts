import {
  DEFAULT_COUNTRY_CODE,
  DEFAULT_TIMEZONE,
  PBA_ADMIN1_PRIORITY_NAMES,
} from '../../../shared/constants/geography.js';
import { OFFICIAL_URLS, SOURCE_CATALOG } from '../../../shared/constants/sources.js';
import { isInsidePbaBbox } from '../../../shared/risk/geo.js';
import {
  GeocodeResponseSchema,
  type GeocodeResponse,
  type LocationItem,
} from '../../../shared/schemas/location.js';
import { z } from 'zod';
import { BffError } from '../errors.js';
import { fetchJsonWithResilience } from '../httpClient.js';

const OpenMeteoGeocodeRawSchema = z.object({
  results: z
    .array(
      z.object({
        id: z.number(),
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
        elevation: z.number().nullable().optional(),
        country_code: z.string().optional(),
        timezone: z.string().optional(),
        population: z.number().nullable().optional(),
        admin1: z.string().optional(),
        admin2: z.string().optional(),
      }),
    )
    .optional(),
});

function isPriorityPbaAdmin1(admin1: string): boolean {
  const normalized = admin1.trim().toLowerCase();
  return PBA_ADMIN1_PRIORITY_NAMES.includes(normalized);
}

export function normalizeOpenMeteoGeocode(
  rawPayload: unknown,
  query: string,
  fetchedAt: string = new Date().toISOString(),
): GeocodeResponse {
  const parsed = OpenMeteoGeocodeRawSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new BffError({
      code: 'UPSTREAM_INVALID_PAYLOAD',
      message: 'Open-Meteo Geocoding payload failed schema validation',
      userMessage: 'No se pudo interpretar la respuesta del buscador de localidades.',
      httpStatus: 502,
      retryable: true,
      source: 'open-meteo-geocoding',
    });
  }

  const rawResults = parsed.data.results ?? [];
  const mapped: LocationItem[] = rawResults.map((item) => {
    const admin1 = item.admin1?.trim() || 'Argentina';
    const isInPba = isInsidePbaBbox(item.latitude, item.longitude);
    return {
      id: `om-${item.id}`,
      name: item.name.trim(),
      admin1,
      admin2: item.admin2?.trim() || null,
      countryCode: (item.country_code || DEFAULT_COUNTRY_CODE).toUpperCase().slice(0, 2),
      latitude: item.latitude,
      longitude: item.longitude,
      timezone: item.timezone || DEFAULT_TIMEZONE,
      elevationM: item.elevation ?? null,
      population:
        item.population !== null && item.population !== undefined && item.population >= 0
          ? Math.round(item.population)
          : null,
      isInPba,
      isDefault: false,
      isFavorite: false,
    };
  });

  // Priorizar Buenos Aires y CABA, luego cercanía al bbox PBA y población descendente
  mapped.sort((a, b) => {
    const aPbaAdmin = isPriorityPbaAdmin1(a.admin1) ? 1 : 0;
    const bPbaAdmin = isPriorityPbaAdmin1(b.admin1) ? 1 : 0;
    if (aPbaAdmin !== bPbaAdmin) return bPbaAdmin - aPbaAdmin;

    const aBox = a.isInPba ? 1 : 0;
    const bBox = b.isInPba ? 1 : 0;
    if (aBox !== bBox) return bBox - aBox;

    return (b.population ?? 0) - (a.population ?? 0);
  });

  const meta = SOURCE_CATALOG['open-meteo-geocoding'];
  return GeocodeResponseSchema.parse({
    query,
    results: mapped,
    status: 'ok',
    attribution: {
      sourceId: 'open-meteo-geocoding',
      sourceName: meta.sourceName,
      license: meta.license,
      licenseUrl: meta.licenseUrl,
      sourceUrl: meta.sourceUrl,
      fetchedAt,
      dataTimestamp: fetchedAt,
      isFallback: false,
      isStale: false,
    },
    generatedAt: fetchedAt,
  });
}

export async function fetchOpenMeteoGeocode(
  query: string,
  options: { timeoutMs: number; fetchImpl?: typeof fetch },
): Promise<GeocodeResponse> {
  const params = new URLSearchParams({
    name: query,
    count: '10',
    language: 'es',
    format: 'json',
    countryCode: DEFAULT_COUNTRY_CODE,
  });
  const url = `${OFFICIAL_URLS.openMeteoGeocoding}?${params.toString()}`;

  const raw = await fetchJsonWithResilience(url, {
    timeoutMs: options.timeoutMs,
    sourceName: 'Open-Meteo Geocoding',
    fetchImpl: options.fetchImpl,
  });

  return normalizeOpenMeteoGeocode(raw, query);
}
