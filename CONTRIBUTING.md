# Guía de Contribución — `dev-tiempo` (AlertaClima)

Gracias por mantener el rigor técnico y documental de este repositorio. Aunque `dev-tiempo` es un proyecto de uso personal, seguimos prácticas de ingeniería profesionales para garantizar calidad, seguridad y trazabilidad.

---

## 1. Principios obligatorios antes de contribuir

1. **Respetar los ADRs y la documentación de `/docs`:** Si un cambio propone modificar una decisión arquitectónica (por ejemplo, cambiar de hosting o proveedor de mapas), primero creá un nuevo ADR (`docs/adr/ADR-00X-*.md`) antes de editar código.
2. **Regla de Veracidad:** Ningún endpoint, parámetro, cuota o licencia puede agregarse sin verificación contra documentación oficial registrada en [`docs/fuentes.md`](docs/fuentes.md).
3. **Presupuesto USD 0 y cero secretos:** Nunca incluyas claves reales, archivos `.env.local` ni servicios que requieran tarjeta de crédito.
4. **Idioma:** Documentación, textos de UI y descripciones en **español (`es-AR`)**; código, identificadores, archivos técnicos y nombres de ramas en **inglés**.

---

## 2. Flujo de trabajo con Git

1. Creá una rama descriptiva desde `main`:
   - `feat/<short-name>` (nueva funcionalidad)
   - `fix/<short-name>` (corrección)
   - `docs/<short-name>` (documentación)
   - `chore/<short-name>` (configuración/mantenimiento)
2. Realizá **commits atómicos** siguiendo **Conventional Commits**:
   - `feat(risk): implement flood sub-index calculation`
   - `fix(api): handle MET Norway wind speed conversion to km/h`
   - `docs(apis): document NASA FIRMS VIIRS CSV column mapping`
   - `test(unit): add edge cases for 30-30-30 wildfire rule`
   - `chore(repo): update vscode workspace settings`

---

## 3. Verificaciones previas al merge (a partir de Fase 3)

Antes de fusionar cambios a `main`, asegurate de que pasen localmente y en GitHub Actions:

- [ ] `npm run lint` y `npm run format:check` sin errores.
- [ ] `npm run typecheck` (`tsc --noEmit`) limpio en modo estricto.
- [ ] `npm run test` y cobertura ≥ 90 % en `shared/risk/` y normalizadores.
- [ ] `npm run build` exitoso (incluyendo Service Worker PWA).
- [ ] `npm run test:e2e` en verde para cambios de UI o flujos críticos.
- [ ] Actualización de [`CHANGELOG.md`](CHANGELOG.md) bajo la sección `[Unreleased]` cuando corresponda.

---

## 4. Reporte de errores o mejoras

Incluí siempre:
- Localidad/coordenadas probadas (ej. San Pedro `-33.6795, -59.6669`).
- Estado de red (online, offline, fuente alternativa activa).
- Comportamiento observado vs. esperado y referencia al requisito o documento correspondiente (`docs/01`, `docs/05`, `docs/07`).
