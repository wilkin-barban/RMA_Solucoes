# Central Noturna: API and operational panel
Objective: implement Phase 2 in four sequential, reviewable units on `main`; preserve the live public site.
Risk: items 1 (persistent records and closings), 2 (authentication and secrets), 3 (shared contracts), 4 (offline idempotency/concurrency), 5 (dependencies, CI and deployment). Verify independently and run applicable native reviews.

## Specs
- S1: "Configurá `tsconfig.base.json` y `@rma/contracts` con esquemas Zod, DTOs compartidos y generador/chequeo de `openapi.json` (`OpenAPI 3.1`, script `check:openapi` en CI)."
- S2: "Implementá el motor puro de cálculo de horas respetando las reglas confirmadas en `docs/domain-specification.md`"; "Cubrí con `node --test` los 6 casos de paridad del Excel (`Row 28`, `Row 93`, `Row 96`, `Row 235`, `Row 236`, `Row 251`) y el cierre de septiembre 2026 (`26h58` / `R$ 5.529,50`)." "Por visita (recomendado)"; "Vigencia de inicio"; exact rules in L1 and decisions in L3 and L15.
- S3: "Migraciones SQLite WAL idempotentes"; "Auth del operador"; "fail-closed si falta `JWT_SECRET` en producción y `401` en rutas privadas sin sesión"; "`GET /api/health` verificando SQLite." Exact tables and auth routes in L1.
- S4: "Endpoints REST completos alineados a `@rma/contracts`"; "generación real de PDF mensual A4 con `pdfkit`"; "importador CLI local seguro para la planilla `.xlsx` (sin trackearla)"; "Tests de integración reales". Exact behavior in L1.
- S5: "Panel Operacional `/app` (`packages/web`: React 19 + Vite 6 + Tailwind CSS, `base: \"/app/\"`)"; "Estética **Central Noturna**"; modules, accessibility and validation in L1.
- S6: "Integración Docker/Nginx `/app` + `/api`, CI y verificación en vivo"; "`/app/` SPA fallback a `/app/index.html`"; "`/api/` proxy a `http://api:3000` preservando `X-Forwarded-Proto` del borde sin pisar `https`"; CI, secrets, publication and exact requirements in L1.
- S7: "todo en `main` con slices atómicos revisables (Ideal ≤ 400 líneas por commit para que la revisión nativa no exceda presupuesto, cero `Co-Authored-By`, sin trackear `.xlsx`)"; "pasando build, tests y CI en verde en cada hito o cierre de unidad"; "No cierres el panel."

## Tasks
- T1 [S1,S7] pending — unit 1: foundation commits 60139cf, bdab8b6; business DTOs and API paths remain pending.
- T2 [S2,S7] in_progress — unit 1: pure hours engine and six parity cases; parent; commit pending.
- T3 [S3,S7] pending — unit 2: storage, migrations and operator authentication; route pending; commit pending.
- T4 [S4,S7] pending — unit 2: business API, PDF, importer and integration tests; route pending; commit pending.
- T5 [S5,S7] pending — unit 3: operational panel, API integration and browser checks; route pending; commit pending.
- T6 [S6,S7] pending — unit 4: container, edge integration, CI, publication and live verification; route pending; commit pending.

## Log
L1: Excelente cierre de la Fase 1: quedaron en verde los dos CI (`46167051553` en RMA_Solucoes y `46166883841` en Portafolio) y la web pública ya corre por HTTPS.

Arranquemos ahora la Fase 2 del proyecto: construir `/api` y el panel `/app` (Opción 4 Central Noturna) siguiendo `PRODUCT.md`, `DESIGN.md`, `docs/architecture.md`, `docs/domain-specification.md`, `docs/spreadsheet-analysis.md` y `prototypes/app-4.html` / `prototypes/app-calc.js`, manteniendo cero acoplamiento con otros proyectos y todo en `main` con slices atómicos revisables (Ideal ≤ 400 líneas por commit para que la revisión nativa no exceda presupuesto, cero `Co-Authored-By`, sin trackear `.xlsx`).

Planificalo primero en `odd/tasks/central-noturna-api-app.md` y ejecutalo en 4 unidades limpias consecutivas (pasando build, tests y CI en verde en cada hito o cierre de unidad):

1. **Unidad 1 — Workspaces, `@rma/contracts` y motor puro de horas (`packages/contracts` + `tsconfig.base.json`):**
   - Configurá `tsconfig.base.json` y `@rma/contracts` con esquemas Zod, DTOs compartidos y generador/chequeo de `openapi.json` (`OpenAPI 3.1`, script `check:openapi` en CI).
   - Implementá el motor puro de cálculo de horas respetando las reglas confirmadas en `docs/domain-specification.md`: franjas configurables dinámicamente desde la vigencia (sin constantes fijas globales), sábado 100% extra, domingo/feriado 100% especial, turnos que cruzan medianoche (`end < start`), deducción de almuerzo/cena preservando `normal + extra + special == total`, tipos `BILLED`, `UNBILLED_SERVICE` y `ABSENCE`, modos `HOURLY_FROM_FIRST_VISIT` y `RETAINER_WITH_INCLUDED_VISITS`, y redondeo consistente a centavos.
   - Cubrí con `node --test` los 6 casos de paridad del Excel (`Row 28`, `Row 93`, `Row 96`, `Row 235`, `Row 236`, `Row 251`) y el cierre de septiembre 2026 (`26h58` / `R$ 5.529,50`).

2. **Unidad 2 — Backend API (`packages/backend`: Node 22.23.4 / 24 + Fastify 5 + Zod + `better-sqlite3` WAL + `pdfkit`):**
   - Migraciones SQLite WAL idempotentes: `users` (operador único Ronaldo), `refresh_tokens`, `clients`, `contracts`, `rate_schedules` (vigencias por fecha sin mutar meses cerrados), `holidays` (nacionales BR + PR/Curitiba), `equipments`, `service_entries` (múltiples visitas/día + `client_uuid` único para idempotencia offline), `entry_equipments`, `entry_materials`, `entry_attachments` (en `PHOTOS_DIR`), `monthly_closings` (`DRAFT -> SENT -> BILLED -> PAID` + reapertura auditada con motivo).
   - Auth del operador (`POST /api/auth/login`, `/refresh`, `/logout`, `/me`) con hash `crypto.scryptSync` + JWT acceso + refresh rotativo, fail-closed si falta `JWT_SECRET` en producción y `401` en rutas privadas sin sesión; `GET /api/health` verificando SQLite.
   - Endpoints REST completos alineados a `@rma/contracts`, vista de cálculo previo y generación real de PDF mensual A4 con `pdfkit` (`GET /api/closings/:id/pdf`) con datos verificados de RMA (`RMA Solução e Prestação de Serviços Ltda.`, CNPJ `22.248.823/0001-73`, IE `9096270876`) sin usar Chromium. Sumá además un importador CLI local seguro para la planilla `.xlsx` (sin trackearla) y seed inicial limpio de Casa Croissant + equipos para pruebas.
   - Tests de integración reales (`node --test`) cubriendo auth, CRUD, idempotencia `client_uuid`, bloqueo de meses cerrados, cálculo por vigencia y binario `%PDF-` válido.

3. **Unidad 3 — Panel Operacional `/app` (`packages/web`: React 19 + Vite 6 + Tailwind CSS, `base: \"/app/\"`):**
   - Estética **Central Noturna** (`#0C1821` fondo, `#17323E` tarjetas, `#10232E` sidebar rail, `#0F2942` header, acentos `#E86F1A` con texto `#08141F`, fuente local `IBM Plex Sans`, `tabular-nums`, SVGs geométricos, sin kickers/eyebrows/texto gradiente/emojis decorativos, respetando `prefers-reduced-motion`).
   - Módulos bien definidos y navegables: Login seguro; **Visão Geral** (selector de cliente/contrato/mes, 4 KPIs, barra de participación, resumen por categoría y estado); **Lançamentos** (alta/edición con múltiple equipamiento, almuerzo/cena/feriado, materiales, adjuntos y previsualización en tiempo real desde la API); **Equipamentos** (mapa por máquina + filtro de flota + CRUD); **Parâmetros & Clientes** (clientes, contratos, historial por vigencia de tarifas y feriados); **Fechamento** (flujo `DRAFT -> SENT -> BILLED -> PAID`, descarga de PDF real de `/api` y resumen para WhatsApp).
   - Validá build Vite, tests, `impeccable detect --json` en `[]` sobre el output de `/app` y prueba real en Chromium (`1440×900` y `390×844`, login + flujos reales + `overflowX === 0` + cero errores de consola).

4. **Unidad 4 — Integración Docker/Nginx `/app` + `/api`, CI y verificación en vivo:**
   - Actualizá `docker/Dockerfile.web` (copiando `/` de `@rma/site` y `/app/` de `@rma/web`), creá `docker/Dockerfile.api`, actualizá `docker/nginx.conf` (`/app/` SPA fallback a `/app/index.html`, `/api/` proxy a `http://api:3000` preservando `X-Forwarded-Proto` del borde sin pisar `https`, manteniendo `/404.html` para rutas rotas en `/`) y sumá el servicio `api` + volumen SQLite/fotos en `docker-compose.yml` (manteniendo `docker-compose.edge.yml` desacoplado).
   - Actualizá `.github/workflows/ci.yml` y `package.json` raíz para construir y testear todos los workspaces (`contracts`, `backend`, `site`, `web`) + `check:openapi` + cero `.xlsx` trackeados + `npm audit --omit=dev --audit-level=high` limpio.
   - Commiteá en slices ordenados en `main` sin `Co-Authored-By`, pusheá y verificá GitHub Actions en verde (`gh run watch`). Si la política de secretos bloquea generar `.env` para levantar `api` en producción al final, dejá el build de contenedores verificado con env temporal de prueba o consultame antes de exponer credenciales vivas en `https://rmasolucoes.duckdns.org/app`. No cierres el panel.

L2: Baseline before Phase 2: main 51c1033, working tree clean except this new task document. Node 22.23.4 production-site build succeeded and all 16 existing tests passed. Read-only exploration identified configurable bands, corrected meal deduction and overnight splitting, six documented parity cases and unconfirmed holiday/absence details; direct spot check: docs/domain-specification.md:18-98. No source code has been changed.

L3: User selected: "Por visita (recomendado)" — round each billable visit to cents, then sum those amounts in the monthly closing.

L4: Domain exploration and direct spot check confirmed configurable weekday bands, Saturday extra, Sundays/holidays special, overnight calendar splitting and meal deductions preserving bucket totals. Six source parity cases are documented in docs/domain-specification.md:75-82. T1 RED: contracts test failed because the built module did not exist; initial GREEN: enum and health/OpenAPI tests passed. New shared workspace foundation and generated OpenAPI currently cover attendance modes, billing modes and health; remaining business DTOs/routes are not yet implemented. Root build/test and site Dockerfile were adjusted to keep the existing site buildable; a deployment test failed before that Dockerfile correction and passed afterward.

L5: Initial contracts foundation verification: Node 22.23.4 npm run check passed 19/19 tests and npm audit --omit=dev --audit-level=high reported 0 vulnerabilities; Node 24.21.0 also passed 19/19. Docker image rebuilt successfully without restarting the live site. The stale-OpenAPI test checks nonzero exit, stderr and unchanged snapshot in isolated temporary state. Full business DTOs remain pending.

L6: Independent verification of the contracts foundation was partial and identified a real stale-source issue: standalone check:openapi checked built output without rebuilding. RED: an isolated test modified a copied source schema and showed the workspace check incorrectly passed. Changed the workspace check to rebuild first; the new test requires a failing stale check and unchanged OpenAPI snapshot. Business DTOs remain incomplete.

L7: Independent verifier rechecked the stale-source correction and ran contracts tests 4/4; no remaining finding in that scope. Clean npm ci, npm run check and production audit passed (20/20 tests, 0 vulnerabilities). Foundation remains partial: business DTOs and full API paths are pending.

L8: After stale-source correction, clean npm ci and npm run check passed 20/20 with 0 production audit findings; Node 24.21.0 also passed 20/20. Independent verifier reran the contracts suite (4/4) and confirmed the stale-source fix. The partial foundation is being committed as a reviewable slice; T1 remains open for business DTOs.

L9: Foundation commit 60139cf received native high-risk review review-450aa12e98ffe0aa approved and acknowledged. Informational claim R3-001 observed that the OpenAPI generation command could use stale compiled code. In a separate follow-up, an isolated test reproduced the incorrect old schema (RED); generator now builds before writing. Verification is in progress; remaining business DTOs and hours engine remain pending.

L10: Engine initial RED: calculation exports absent. Implemented per-minute day classification using date/holidays and configured bands and rates, per-visit integer-cent rounding, attendance/included-visit decisions, meal deductions and validated summary. A focused overnight Friday→Saturday lunch test first failed because fallback considered only start day; changed it to consider nonworking minutes. Invalid summary test first failed and now rejects inconsistent bucket totals. All six documented rows and a synthetic four-interval aggregate matching documented September totals passed. Full Node 22.23.4 check passed 33/33 and production audit reported 0; Node 24, Docker build and independent verification remain in progress. Real four-visit September intervals are not all documented in available sources.

L11: Independent verifier reported mixed weekday/nonworking meal over-deduction and JSON Schema/OpenAPI not expressing cross-field refinements. RED: Friday 17:30→Saturday 00:30 with lunch wrongly deducted 60 instead of 30; fallback now applies only if the preferred bucket was zero before deduction. OpenAPI generated descriptions now disclose the ordered-band and minute-sum application-enforced invariants; ordinary JSON Schema validators cannot enforce those cross-field comparisons. This is documentation of a remaining machine-validation limitation, not equivalent enforcement. RED test reproduced missing descriptions; full checks and independent re-verification pending.

L12: Independent verifier confirmed mixed-day deduction fixed; the OpenAPI issue remains partially resolved because the invariants are documented and Zod-enforced but are not machine-enforced by JSON Schema alone. Added separate RED test for optional fixed monthly retainer: included visit plus one excess visit must add the fixed fee once; hourly mode rejects a fixed fee. Implemented the fee in the validated monthly summary; checks pending.

L13: Independent verifier confirmed mixed-day meal correction; OpenAPI cross-field constraints remain application-enforced/documented, not machine-enforced by generic JSON Schema. A separate verifier found no defects in the fixed-fee/included-visit slice (13/13); parent had rebuilt source and passed full Node 22 check 34/34 with production audit 0. Two one-minute visits prove per-visit rounding differs from rounding the aggregate.

L14: Read-only exploration found all four real September visit intervals and amounts in odd/tasks/design-prototypes.md L7; parent spot-checked that source. This supersedes the earlier assumption in L10 that three intervals were unavailable. The monthly test now uses all four documented visits and checks each amount and the exact 26h58 / R$ 5.529,50 total; full checks pending.

L15: User selected: "Vigencia de inicio" — an overnight visit uses the rate schedule active on its start date for its entire duration; calendar-day classification still changes at midnight. Backend must resolve that schedule by visit start date. Independent verifier confirmed all four actual September intervals and amounts and total 26h58 / R$ 5.529,50. JSON Schema cross-field comparison remains descriptive only and is enforced by Zod.

L16: All four documented real September visits now assert individual minute buckets and amounts, and the monthly 26h58 / R$ 5.529,50 total; independent verifier confirmed the source values and prior test. Node 22.23.4 full check passed 34/34 and audit 0 after replacing synthetic examples and recording start-date rate selection. The optional retainer fee is charged once per monthly summary; tests independently verified the prior implementation. Engine slice awaits native review and CI.

L17: Engine commit dc5acd5 received native review review-c3063d7116a05829, approved and acknowledged. Advisory R3-001 identified a mixed-day fallback issue: a one-minute Saturday segment could cause a weekday bucket to lose an unrelated full-hour deduction. RED reproduced this as 61 rather than 120 net minutes for Friday 22:00→Saturday 00:01 with lunch. Follow-up limits fallback deductions to minutes actually worked on nonworking days; prior preferred-bucket behavior remains unchanged. Verification pending.

L18: Independent verifier confirmed the R3-001 follow-up (13/13 focused tests), including 22:00→00:01, the previous mixed-day example and six Excel rows. Parent had rebuilt and passed full Node 22/24 checks (34/34) and production audit 0; this correction is a separate commit.
