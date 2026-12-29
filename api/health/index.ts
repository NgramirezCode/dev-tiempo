import { readServerEnv, type RawEnvSource } from '../_lib/env.js';
import { createJsonResponse, createOptionsResponse } from '../_lib/headers.js';

export async function handleHealthRequest(
  request: Request,
  envSource?: RawEnvSource,
): Promise<Response> {
  const env = readServerEnv(envSource);
  return createJsonResponse(
    request,
    {
      status: 'ok',
      version: '0.4.0',
      firmsConfigured: env.firmsConfigured,
      metUserAgentConfigured: env.metUserAgentConfigured,
      hydrologyInaEnabled: env.hydrologyInaEnabled,
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      noStore: true,
      env,
    },
  );
}

export async function GET(request: Request): Promise<Response> {
  return handleHealthRequest(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return createOptionsResponse(request, readServerEnv());
}
