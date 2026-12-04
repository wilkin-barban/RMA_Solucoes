# Acceptance audit v2

Objective: exercise the whole product with synthetic clients and contracts in an isolated environment, validate calculations against the Excel workbook as oracle in several situations, and deliver a findings report with any remediation. Production data is never written.

## Specs

- S1: «quiero ahora que trabajes con clientes de prueba, simula los contrados con esos clientes, calcula incluyendo feriados, almuerzo, comida, varia el valor de las horas, edita, trabaja los clientes en todos los modulos, cierra contratos, verifica las notificaciones, crea equipamientos, investa sus fotos, en fin, de manera visual interactua con el proyecto para ver si todo esta correcto, la parte de los calculos validala contra la planilla excel para ver si da lo mismo en varias situaciones, si da lo mismo con y sin almuerzo, con o sin feriados, en fin usa la planilla para verificar los calculos y al finalizar, entregame un reporte con todos los hallazgos, las remediaciones si encontramos problemas y las concluciones, quiero ver si hasta aqui en el desarrollo de este proyecto las cosas estan como deverian».
- S2: The audit runs against an isolated database and local servers built from `main`; production, its volume and its database are read-only for this work.
- S3: Calculation parity uses the workbook `inputs/spreadsheets/PLANILHA DE HORAS MÉS 09.2026 CROASSANT ATENDIMENTO CONTRATO.xlsx` as oracle: rates 200/286/330 BRL, bands 08:00–18:00 normal, 18:00–22:00 extra, 22:00–08:00 special; Saturday extra, Sunday special; lunch and dinner 60 minutes each.
- S4: Parity is proven for the workbook's September 2026 visits (weekdays, no meals, no holiday visit): 09-02 13:00–18:35, 09-10 09:00–14:00, 09-15 08:00–17:00, 09-17 11:37–19:00, total R$ 5.529,50.
- S5: Scenario matrix covers weekday normal, lunch, dinner, both meals, extra band, special band, overnight, Saturday, Sunday, enabled and disabled holiday, varied hourly rates, entry edit and deletion, fixed contract with included visits and variable contract with retainer.
- S6: UI flows cover login, clients, contracts, rate schedules, holidays, entries, equipment, parts and photos, closings with invoice and payment, notifications, history and trash, at desktop and mobile widths.
- S7: Findings are reported with evidence; defects found are remediated with tests when they are inside the reviewed scope.
- S8: The final report lists findings, remediations and conclusions.

## Tasks

- T1 [S3,S4,S5] — API calculation oracle and workbook parity, with isolated database; done; 30/30 checks and 40 workbook rows replayed.
- T2 [S6] — Browser end-to-end flows across modules with screenshots; done; 24/24 desktop and 4/4 mobile.
- T3 [S7,S8] — Remediations, report and close; done; no product defects found, report in `docs/acceptance-report-v2.md`.

## Log

- L1: User request quoted verbatim in S1.
- L2: Environment decision: isolated `:memory:` API plus local static/browser servers; production untouched.
- L3: Oracle matrix (30 checks) covered weekday, lunch, dinner, both meals, extra and special bands, overnight, Saturday, Sunday, holiday enabled/disabled, varied rates, explicit meal minutes, edit, delete, absence, fixed contract and retainer with included visits. All matched the independent implementation.
- L4: Workbook parity replayed all 40 billed rows of Jan–Sep 2026. Seven months matched exactly, including September's R$ 5.529,50; March and July differ by one cent because the app rounds each visit half-up (documented rule) while the workbook rounds its monthly display. The sum of the workbook's own displayed rows equals the app.
- L5: Browser run covered clients, contract creation with rates, holiday creation and toggling, entry with lunch, holiday entry, entry edit, equipment, part with photo, closing, invoice divergence, payment, notification and dismissal, history, trash and restore, plus mobile checks. No product defects.
- L6: No remediation was needed. Report delivered; production untouched.
