import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const API_ROUTE_MAP: Record<string, string> = {
  '/api/weather': '/api/weather/index.ts',
  '/api/weather/air-quality': '/api/weather/air-quality.ts',
  '/api/flood': '/api/flood/index.ts',
  '/api/wildfire': '/api/wildfire/index.ts',
  '/api/wildfire/hotspots': '/api/wildfire/hotspots.ts',
  '/api/geocode': '/api/geocode/index.ts',
  '/api/health': '/api/health/index.ts',
};

interface WebHandlerModule {
  GET?: (request: Request) => Promise<Response> | Response;
  OPTIONS?: (request: Request) => Promise<Response> | Response;
}

function bffDevMiddlewarePlugin(serverEnv: Record<string, string>): Plugin {
  return {
    name: 'dev-tiempo-bff-middleware',
    configureServer(server) {
      // Cargar variables solo en el proceso Node de desarrollo (nunca en el bundle cliente)
      for (const [key, value] of Object.entries(serverEnv)) {
        if (!key.startsWith('VITE_') && process.env[key] === undefined) {
          process.env[key] = value;
        }
      }

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const rawUrl = req.url ?? '/';
        if (!rawUrl.startsWith('/api/')) {
          next();
          return;
        }

        try {
          const host = req.headers.host ?? 'localhost:5173';
          const url = new URL(rawUrl, `http://${host}`);
          const normalizedPath = url.pathname.replace(/\/+$/, '');
          const modulePath = API_ROUTE_MAP[normalizedPath];

          if (!modulePath) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(
              JSON.stringify({
                error: {
                  code: 'INVALID_PARAMS',
                  message: `API endpoint not found: ${normalizedPath}`,
                  userMessage: 'El recurso solicitado no existe en el servidor local.',
                  retryable: false,
                  httpStatus: 404,
                  timestamp: new Date().toISOString(),
                },
              }),
            );
            return;
          }

          const mod = (await server.ssrLoadModule(modulePath)) as WebHandlerModule;
          const method = (req.method ?? 'GET').toUpperCase();

          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (typeof value === 'string') {
              headers.set(key, value);
            } else if (Array.isArray(value)) {
              headers.set(key, value.join(', '));
            }
          }

          const webRequest = new Request(url.toString(), {
            method,
            headers,
          });

          const handler =
            method === 'OPTIONS' ? mod.OPTIONS : method === 'GET' ? mod.GET : undefined;

          if (!handler) {
            res.statusCode = 405;
            res.setHeader('Allow', 'GET, OPTIONS');
            res.setHeader('Cache-Control', 'no-store');
            res.end('Method Not Allowed');
            return;
          }

          const webResponse = await handler(webRequest);
          res.statusCode = webResponse.status;
          webResponse.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });

          const bodyBuffer = Buffer.from(await webResponse.arrayBuffer());
          res.end(bodyBuffer);
        } catch (err) {
          server.ssrFixStacktrace(err as Error);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(
            JSON.stringify({
              error: {
                code: 'INTERNAL_ERROR',
                message: err instanceof Error ? err.message : 'Unexpected local BFF error',
                userMessage: 'Error interno al procesar la consulta en el servidor local.',
                retryable: true,
                httpStatus: 500,
                timestamp: new Date().toISOString(),
              },
            }),
          );
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const allEnv = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [
      react(),
      bffDevMiddlewarePlugin(allEnv),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.svg',
          'icons/icon-192.png',
          'icons/icon-512.png',
          'icons/icon-maskable-512.png',
        ],
        manifest: {
          name: 'AlertaClima · Provincia de Buenos Aires',
          short_name: 'AlertaClima',
          description:
            'Clima, calidad del aire/humo, riesgo de inundación e incendios para San Pedro y la Provincia de Buenos Aires.',
          lang: 'es-AR',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait-primary',
          theme_color: '#0369A1',
          background_color: '#0B1120',
          icons: [
            {
              src: '/icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: '/icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'alertaclima-api-v1',
                networkTimeoutSeconds: 6,
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 12,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
        '@shared': path.resolve(__dirname, 'shared'),
      },
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/maplibre-gl')) {
              return 'maplibre';
            }
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'react-vendor';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      port: 5173,
      strictPort: false,
    },
  };
});
