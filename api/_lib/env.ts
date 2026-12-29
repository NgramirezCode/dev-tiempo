import {
  DEFAULT_INA_TIMEOUT_MS,
  DEFAULT_UPSTREAM_TIMEOUT_MS,
} from '../../shared/constants/cache.js';
import { ALLOWED_FIRMS_SOURCES, DEFAULT_FIRMS_SOURCES } from '../../shared/constants/sources.js';

export type RawEnvSource = Record<string, string | undefined>;

export interface ServerEnv {
  readonly firmsMapKey: string | null;
  readonly firmsConfigured: boolean;
  readonly metUserAgent: string;
  readonly metUserAgentConfigured: boolean;
  readonly firmsSources: readonly string[];
  readonly allowedOrigins: readonly string[];
  readonly upstreamTimeoutMs: number;
  readonly hydrologyInaEnabled: boolean;
  readonly inaTimeoutMs: number;
}

const FALLBACK_MET_USER_AGENT =
  'AlertaClima/0.3.0 (https://github.com/dev-tiempo/dev-tiempo; contacto@alertaclima.local)';

function getDefaultRawEnv(): RawEnvSource {
  if (typeof process !== 'undefined' && process.env) {
    return process.env;
  }
  return {};
}

/**
 * Lector portable de variables de entorno de servidor (compatible con Node/Vercel y Cloudflare Workers).
 * Nunca expone valores secretos en logs ni los serializa al cliente.
 */
export function readServerEnv(source: RawEnvSource = getDefaultRawEnv()): ServerEnv {
  const rawFirmsKey = source.FIRMS_MAP_KEY?.trim() ?? '';
  const firmsMapKey = rawFirmsKey.length > 0 ? rawFirmsKey : null;

  const rawMetUa = source.MET_USER_AGENT?.trim() ?? '';
  const metUserAgentConfigured = rawMetUa.length > 0;
  const metUserAgent = metUserAgentConfigured ? rawMetUa : FALLBACK_MET_USER_AGENT;

  const rawSources = source.FIRMS_SOURCES?.trim() ?? '';
  const parsedSources = rawSources
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is (typeof ALLOWED_FIRMS_SOURCES)[number] =>
      (ALLOWED_FIRMS_SOURCES as readonly string[]).includes(s),
    );
  const firmsSources = parsedSources.length > 0 ? parsedSources : [...DEFAULT_FIRMS_SOURCES];

  const rawOrigins = source.ALLOWED_ORIGINS?.trim() ?? '';
  const allowedOrigins = rawOrigins
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);

  const parsedTimeout = Number(source.UPSTREAM_TIMEOUT_MS);
  const upstreamTimeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout >= 1000 && parsedTimeout <= 20000
      ? Math.round(parsedTimeout)
      : DEFAULT_UPSTREAM_TIMEOUT_MS;

  const rawInaEnabled = source.HYDROLOGY_INA_ENABLED?.trim().toLowerCase() ?? '';
  const hydrologyInaEnabled = !['false', '0', 'off', 'no'].includes(rawInaEnabled);

  const parsedInaTimeout = Number(source.INA_TIMEOUT_MS);
  const inaTimeoutMs =
    Number.isFinite(parsedInaTimeout) && parsedInaTimeout >= 1000 && parsedInaTimeout <= 15000
      ? Math.round(parsedInaTimeout)
      : DEFAULT_INA_TIMEOUT_MS;

  return {
    firmsMapKey,
    firmsConfigured: firmsMapKey !== null,
    metUserAgent,
    metUserAgentConfigured,
    firmsSources,
    allowedOrigins,
    upstreamTimeoutMs,
    hydrologyInaEnabled,
    inaTimeoutMs,
  };
}

/**
 * Redacta secretos conocidos de cualquier texto antes de emitir logs o mensajes técnicos.
 */
export function maskSecret(text: string, secret: string | null | undefined): string {
  if (!secret || secret.length < 4) return text;
  return text.split(secret).join('[REDACTED]');
}
