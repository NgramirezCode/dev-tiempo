import type { CachePolicy } from '../../shared/constants/cache.js';
import type { ServerEnv } from './env.js';

export function buildSecurityHeaders(): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=()',
  };
}

export function buildCacheControlHeader(policy: CachePolicy): string {
  if (policy.staleWhileRevalidateSeconds <= 0 || policy.sMaxAgeSeconds === 86400) {
    return `public, max-age=0, s-maxage=${policy.sMaxAgeSeconds}`;
  }
  return `public, max-age=0, s-maxage=${policy.sMaxAgeSeconds}, stale-while-revalidate=${policy.staleWhileRevalidateSeconds}`;
}

export function buildCorsHeaders(
  request: Request,
  allowedOrigins: readonly string[],
): Record<string, string> {
  const origin = request.headers.get('origin')?.trim().replace(/\/+$/, '');
  if (!origin) return {};

  let requestOrigin = '';
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    requestOrigin = '';
  }

  const isSameOrigin = requestOrigin !== '' && origin === requestOrigin;
  const isAllowed = isSameOrigin || allowedOrigins.includes(origin);

  if (!isAllowed) {
    return { Vary: 'Origin' };
  }

  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    Vary: 'Origin',
  };
}

export interface JsonResponseOptions {
  status?: number;
  cachePolicy?: CachePolicy | null;
  noStore?: boolean;
  extraHeaders?: Record<string, string>;
  env?: ServerEnv;
}

export function createJsonResponse(
  request: Request,
  body: unknown,
  options: JsonResponseOptions = {},
): Response {
  const status = options.status ?? 200;
  const headers = new Headers(buildSecurityHeaders());
  headers.set('Content-Type', 'application/json; charset=utf-8');

  const corsHeaders = buildCorsHeaders(request, options.env?.allowedOrigins ?? []);
  for (const [k, v] of Object.entries(corsHeaders)) {
    headers.set(k, v);
  }

  if (status >= 400 || options.noStore || !options.cachePolicy) {
    headers.set('Cache-Control', 'no-store');
  } else {
    headers.set('Cache-Control', buildCacheControlHeader(options.cachePolicy));
  }

  if (options.extraHeaders) {
    for (const [k, v] of Object.entries(options.extraHeaders)) {
      headers.set(k, v);
    }
  }

  return new Response(JSON.stringify(body), { status, headers });
}

export function createOptionsResponse(request: Request, env?: ServerEnv): Response {
  const headers = new Headers(buildSecurityHeaders());
  const corsHeaders = buildCorsHeaders(request, env?.allowedOrigins ?? []);
  for (const [k, v] of Object.entries(corsHeaders)) {
    headers.set(k, v);
  }
  headers.set('Cache-Control', 'no-store');
  return new Response(null, { status: 204, headers });
}
