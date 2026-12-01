# Billing v2 — phase 1
Objective: additive schema and migrations; branch `feat/billing-v2-phase1`; delivery strategy: ask-on-risk, forecast >400 authored lines.
Tests: isolated database and existing suite; strict RED → GREEN → refactor. Preserve historical snapshots and existing behavior.

## Specs
- S1: «comienza por la fase 1» — scope from `odd/tasks/billing-v2.md` and `docs/architecture-v2.md`: model and migrations for CNPJ, contract types, meal minutes, collection and invoice data, parts and photos.
- S2: «el valor fijo cubre visitas ilimitadas»; «vamos con tu propuesta» (explicit Included/Extra selector).
- S3: «desde la emisión de la factura de la Receita, esta es una opcion que el administrador debe poder colocarle al contrato».
- S4: «es la misma persona, fui yo que me equivoque de nombre, seguimos sin roles»; «obligatorio, lo usaremos para verificar su pago con el pix que le llegue a Ronaldo del banco».
- S5: Excel is the parity oracle, no historical import in this phase; existing closed snapshots are preserved and no client data is invented.

## Tasks
- T1 [S1,S2,S3,S4,S5] — Map additive migration strategy and compatibility; route explorer + parent; done (read-only evidence); commit pending.
- T2 [S1,S2,S3,S4,S5] — Contract/client schema and migration with RED/GREEN tests; route parent; done; commit 33d06e2, review approved.
- T3 [S1,S5] — Meal, closing and invoice schema and migration with RED/GREEN tests; route parent; done; commit 7e8f380, review approved.
- T4 [S1,S5] — Parts/photo schema with RED/GREEN tests; route parent; done; commit b7dfe6a, review approved.
- T5 [S1,S2,S5] — Complete entry charge-treatment schema, full checks and independent/native review; route parent + verifier; done; commit 185af7a, review approved.

## Log
- L1: «comienza por la fase 1».
- L2: Scope limited to phase 1; behavior/API/UI belong to later phases unless essential for compatibility. No production deployment authorized by this request.
- L3: Existing architecture text describes PIX reference and mismatch handling beyond the user's explicit confirmation; do not implement a payment enforcement policy in this schema phase or assume a bank integration.
- L4: Explorer mapped `packages/backend/src/db.js`: legacy CHECK constraints and existing API require additive columns, retaining legacy `billing_mode` and `state` until subsequent behavioral migration. Use contract-level payment terms; do not invent legacy CNPJ or rewrite snapshots.
- L5: T2 RED: 2 tests failed for missing `cnpj` and `contract_type`. Added additive schema; focused migration/database tests 10/10 GREEN and `npm test` 212/212 GREEN. Independent risk-1 verifier ran focused checks 10/10 and confirmed snapshot bytes in a simplified fixture; SQLite integer affinity and production-copy migration remain limitations. CNPJ validation and new behaviors remain later phases. Commit 33d06e2; native review `review-c2b6319d36c7d51a` approved and acknowledged. Initial inspect rejected abbreviated base SHA; corrected to full SHA before START.
- L6: T3 RED missing meal columns. First implementation passed 11/11 focused and 213/213 full but independent verifier found reopen and partial-schema gaps. Corrective RED proved closed minutes missing; legacy entries receive start-date schedule minutes including closed entries without altering snapshots; absent schedule remains NULL and partial schema is guarded. RED for missing invoice_number preceded addition of payment/invoice fields. Added crossing-month overnight and partial-schema/retry fixtures; full suite 214/214 GREEN, independent risk-1 verification 12/12 GREEN for tested scenarios. Limitations: real reopen route, production-copy migration, all partial schemas/states and amount bounds not verified. Later API must maintain per-entry minutes and protect frozen snapshots. Commit 7e8f380; native review `review-efea3b77749347e8` approved and acknowledged.
- L7: T4 RED missing `parts` table; additive `parts`/`part_photos` schema added. Independent verifier identified cross-client integrity gaps and deletion behavior requiring phase-4 handling. Added failing cross-client cases then consistency triggers; corrected suite 215/215 GREEN and independent verifier 10/10 GREEN. Added explicit part-update trigger test GREEN. Resolved contradictory `entry_parts` wording by documenting direct `parts.entry_id` link. 5+5 count, content MIME validation, private serving, and deletion error handling are phase 4 prerequisites before parts are used. Commit b7dfe6a; native review `review-1e7a9df7e5b01157` approved and acknowledged.
- L8: T5 RED: missing `charge_treatment`; added nullable checked `INCLUDED`/`EXTRA` column, preserving unspecified legacy entries. Independent risk verification 10/10 GREEN, including both values and migrated entries. Build, OpenAPI and full suite 215/215 GREEN under isolated Node 22.23.4. Selector and enforcement belong to later implementation; real production-copy migration remains unverified. Commit 185af7a; native review `review-c37ef553bc222a3e` approved and acknowledged.
- L9: Full build initially failed: local Node 22.23.2 is below Astro requirement >=22.23.4; npx attempts continued using the old binary and an isolated install with scripts disabled had no executable. Installing Node 22.23.4 in a temporary directory with its installer enabled then passed build, OpenAPI and all 215 tests.
