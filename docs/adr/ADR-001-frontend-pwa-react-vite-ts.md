# ADR-001: Elección de PWA con React, Vite y TypeScript frente a aplicaciones nativas

- **Estado:** Aceptada
- **Fecha:** 2026-12-28
- **Alcance:** Frontend del MVP (uso personal, foco en Provincia de Buenos Aires)

## Contexto

Se requiere una aplicación de clima, inundaciones e incendios que funcione en móvil y escritorio, sea rápida (carga inicial menor a 3 s en 4G), instalable con soporte offline básico y tenga costo estrictamente USD 0, desarrollada en VS Code/Antigravity.

## Decisión

Adoptar una **Progressive Web App (PWA)** construida con **React + Vite + TypeScript estricto** y `vite-plugin-pwa` (Workbox).

## Justificación

1. **Costo USD 0 real:** Evita tarifas de registro de tiendas (Google Play / Apple Developer) y ciclos de revisión.
2. **Un solo código fuente:** Funciona en navegador de escritorio, Android e iOS instalable desde la pantalla de inicio.
3. **Ecosistema geoespacial maduro:** Integración nativa y liviana con MapLibre GL JS (WebGL), Zod, Vitest y Playwright.
4. **Rendimiento:** Vite produce bundles pequeños con _code splitting_ (cargando el motor de mapa de forma diferida para no penalizar el primer render).

## Alternativas descartadas

- **React Native (Expo):** Mayor complejidad de empaquetado (EAS/APK) para uso personal y sobrecosto de mantenimiento de dependencias nativas de mapas sin aportar beneficios indispensables en el MVP.
- **Flutter:** Excelente rendimiento UI, pero implica mantener un segundo lenguaje (Dart) separado del BFF en TypeScript, rompiendo la compartición directa de esquemas Zod entre cliente y servidor.

## Consecuencias

- **Positivas:** Despliegue instantáneo vía Git, tipos compartidos entre UI y BFF, pruebas E2E directas con Playwright.
- **Negativas / Trade-offs:** Las notificaciones push en segundo plano quedan diferidas para una iteración futura (requieren infraestructura adicional y permisos Web Push).
