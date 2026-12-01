# Billing v2 — phase 2
Objective: implement calculation and API for the phase-2 scope documented in `docs/architecture-v2.md`; branch `feat/billing-v2-phase1`; delivery strategy ask-on-risk, forecast >400 authored lines.
Strict RED → GREEN → refactor; preserve historical snapshots and existing Excel parity; no production deployment.

## Specs
- S1: «continua con la fase 2» — calculation/API for variable meal minutes, validated holidays, fixed and variable contracts, part costs and external-invoice reconciliation; phase 1 baseline `odd/tasks/billing-v2-phase1.md`.
- S2: «el valor fijo cubre visitas ilimitadas»; «vamos con tu propuesta» for explicit included/extra treatment; variable retains optional abono and included visits.
- S3: «desde la emisión de la factura de la Receita, esta es una opcion que el administrador debe poder colocarle al contrato».
- S4: «es la misma persona, fui yo que me equivoque de nombre, seguimos sin roles»; «obligatorio, lo usaremos para verificar su pago con el pix que le llegue a Ronaldo del banco».
- S5: Excel is the calculation parity oracle, not an import source. Preserve frozen snapshots and avoid invented historical data. Payment remains manual and full; do not infer bank integration or unconfirmed payer-mismatch policy.

## Tasks
- T1 [S1,S5] — Map existing calculation/API and compatibility; route explorer + parent; done (read-only); commit pending.
- T2 [S1,S5] — Variable meal minutes and parity through calculation/API; route parent; done; commit c87bebb, review approved.
- T3 [S1,S5] — Automatic and administratively disabled holidays with API validation; route parent; in progress; commit pending.
- T4 [S1,S2,S3,S4,S5] — Contract/client API and fixed/variable calculation; route parent; pending; commit pending.
- T5 [S1,S3,S5] — Parts costs and invoice reconciliation in calculation/API; route parent; pending; commit pending.
- T6 [S1,S5] — Full checks, independent verification and native reviews per risk slice; route parent + verifier; pending; commit pending.

## Log
- L1: «continua con la fase 2».
- L2: Existing phase-1 branch is the unmerged base; scope excludes UI, private photo storage, deployment and production data migration.
- L3: Explorer mapped shared calculation/entries and strict schemas. Preserve legacy schedule-based defaults for callers that omit minutes, existing snapshots and Excel fixtures; contracts and holidays share these surfaces and must be integrated sequentially.
- L4: T2 RED: preview/create rejected explicit meal minutes (400); after implementation, additional RED exposed clamping across bands (60 versus expected 30). Initial suite 218/218 GREEN but independent review found legacy-backfill and old-client PUT regressions. Regression RED reproduced changed legacy total (30 versus 60); provenance flags preserve legacy behavior, omitted PUT fields preserve explicit values, null accepted, deselected meal values cleared. Focused tests GREEN including Excel rows. Shared contract zero-duration mismatch exposed by verifier, reproduced RED, corrected and documented in OpenAPI. Build/OpenAPI/full suite 220/220 GREEN; independent verification 48/48 GREEN. Legacy backfill was simulated, not verified on a production copy; closed snapshots after real migration remain a release check. Commit c87bebb; native review `review-c594a06f7ae5b9b3` approved and acknowledged.
- L5: T3 RED missing holiday toggle and arbitrary selection accepted; added calendar enabled flag, authenticated PATCH and entry validation. Additional RED covered listing enabled state and overnight following-day holiday; suite 223/223 GREEN. Independent verification found historical manual flag, idempotency and shared schema gaps; RED tests led to legacy provenance, idempotent retry handling and aligned holiday DTO. Focused 73/73 GREEN and full suite 224/224 GREEN. Re-verifier found idempotent requests skipped DTO validation and legacy provenance survived date edits; reproduced via RED, corrected and focused 4/4 GREEN. Subsequent verification found a same-date newly selected holiday could inherit legacy provenance; reproduced RED and corrected. Full build/OpenAPI/suite 224/224 GREEN; independent verification 73/73 GREEN without new blockers. Seed covers Nov 2026–Dec 2027 only; production migration and all historical cases remain unverified. Native review pending.
