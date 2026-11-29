# App bug remediation
Objective: fix the findings from the /app audit in severity order without weakening closed-month, billing or authentication guarantees.
Risk: items 1 (billing data and persisted history), 2 (credentials and access), 3 (API contracts) and 6 (regression coverage).

## Specs
- S1: "crea la planificacion para remediar todos los bug, en el orden de criticos primero, despues medios y por ultimo los bajos".
- S2: Clear every module's state when the selected client/contract no longer exists; a stale client's totals, entries, fleet or closing must never remain visible.
- S3: An entry may reference only equipment belonging to the client of its contract; equipment with visit history cannot move to another client.
- S4: Duplicate equipment IDs in one entry are a validation error, never a 500.
- S5: The UI must not promise material billing unless materials are actually priced, calculated and shown in the closing/PDF.
- S6: Lançamentos must expose edit and delete for open months, with confirmation, preview and actionable closed-month errors.
- S7: A failed entry calculation must show an error/retry state, not an endless ellipsis.
- S8: Server errors caused by a bad query/scope are explained and never return cross-scope data.

## Ordered tasks

### Phase 1 — Critical

- C1 [S2] done — clear stale scope state and guard async loads.
  Files: `packages/web/src/modules/{Overview,Closing,Entries,Equipment}.jsx`, a small shared `createLatestRequest`/alive guard.
  Behavior: when `contractId` becomes empty, clear summary/closing/entries; when `clientId` becomes empty, clear fleet; ignore responses from an older scope. Clear Closing before a new load and render an explicit empty state.
  Tests: client without contract (Overview/Closing/Entries), no client (Equipment), two rapid scope changes only apply the latest response; no stale KPI/table/PDF action.
  Commit: `fix: clear stale scope data across app modules`.

- C2 [S3] done — enforce equipment ownership on entry create/update and reset the form selection.
  Files: `packages/backend/src/routes/entries.js`, `packages/backend/test/entries.test.mjs`, `packages/web/src/modules/Entries.jsx`.
  Behavior: query equipment joined to the contract's client; reject foreign IDs with 400 `equipment_client_mismatch`. Reset `equipmentIds` when the contract changes so invisible old checks cannot be submitted.
  Tests: foreign equipment rejected on POST and PUT; same-client equipment accepted; switching client clears the visible selection and payload.
  Commit: `fix: bind entry equipment to the contract client`.

- C3 [S3] done — protect equipment history when changing clients.
  Files: `packages/backend/src/routes/resources.js`, `packages/backend/test/resources.test.mjs`.
  Behavior: if an equipment has any `entry_equipments`, forbid changing `clientId`; allow name/category edits. Return 409 `equipment_has_entries` with an actionable message. Reuse the existing deletion guard message or distinguish `equipment_has_history`.
  Tests: linked equipment cannot move; unlinked equipment can; rename/category still works.
  Commit: `fix: block moving equipment with visit history`.

### Phase 2 — Medium

- M1 [S5] done — material semantics decided as option (b): remove the false promise, keep parts in Observação and leave the table/endpoint for a future priced feature.
  Decision gate: (a) full material billing (description, quantity, unit price, calculation, PDF) or (b) remove the toggle and Help claim and keep materials out of billing.
  Recommendation: (b) first, to stop misleading billing; (a) only as a scoped feature with its own spec.
  Tests: if (b), no misleading toggle/help text and totals unchanged; if (a), totals and PDF include the material lines.
  Commit: `fix: stop promising unbilled materials` or `feat: bill material line items`.

- M2 [S4] done — validate duplicate equipment IDs.
  Files: `packages/backend/src/routes/entries.js` (schema `.superRefine` or dedupe), tests.
  Behavior: 400 `duplicate_equipment` before writing; no 500.
  Tests: duplicate on POST/PUT rejected; entry/associations unchanged.
  Commit: `fix: reject duplicate equipment ids`.

- M3 [S6] done — add edit and delete to Lançamentos.
  Files: `packages/web/src/modules/Entries.jsx`, tests.
  Behavior: row actions for open months; edit loads the entry into the form with its equipment/materials; delete asks for confirmation; closed-month errors show the existing actionable message; after mutation reload entries and summary.
  Tests: edit time/equipment; delete; closed month blocked; form resets after save/cancel.
  Commit: `feat: edit and delete service entries`.

- M4 [S7] done — surface calculation failures in the entries table.
  Files: `packages/web/src/modules/Entries.jsx`.
  Behavior: replace `.catch(() => {})` with a visible error state and retry; distinguish loading from failure.
  Tests: missing-rate calculation shows error text, not `…`; retry recovers after rates exist.
  Commit: `fix: show entry calculation failures`.

- M5 [S2] done — remove remaining async races.
  Files: `Closing.jsx`, `Equipment.jsx`, `Entries.jsx` (latest-request guards), tests.
  Behavior: stale responses cannot overwrite a newer scope; Closing clears closing/summary before loading and on failure.
  Commit: `fix: ignore stale module responses`.

### Phase 3 — Low

- L1 done — Closing history error state (no infinite loading) + retry.
- L2 done — Trash “Carregar mais” error handling; the button remains retryable.
- L3 done — Login distinguishes network/server failure from invalid credentials.
- L4 done — Equipment categories includes every existing category in the filter/count.
- L5 done — Rate edit exposes `effectiveTo` and meal minutes.
- L6 done — Invalid `clientId`/`contractId` query values return 400 instead of an unfiltered list.
- L7 Tests for each low fix; one commit per small group.

## Execution rules
- Red test first for every backend rule and every reproducible UI state.
- Keep API error codes/messages actionable in Portuguese.
- Do not change closed-month or billing semantics while fixing presentation bugs.
- Run the full suite after each phase; deploy only after native review when due.
- Review slices: C1/C2/C3 separate; M2/M3/M4 separate; lows grouped.

## Log
L1: crea la planificacion para remediar todos los bug, en el orden de criticos primero, despues medios y por ultimo los bajos

L2: Material decision: option (b). Removed the "Registrar material" toggle and the Help promise of inclusion in billing; parts are now described in Observação. The entry_materials table/API remain for a future costed feature. 187/187 tests.

L3: Implementation complete: scope clearing and request guards, equipment ownership/history checks, duplicate equipment validation, entry edit/delete, calculation error state, closing/trash/login low fixes, dynamic equipment categories, editable rate end/meal fields and strict scoped queries. 194/194 tests; native review review-555c47ce5110ce62 approved without findings.
