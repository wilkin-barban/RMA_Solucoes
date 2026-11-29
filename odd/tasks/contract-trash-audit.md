# Contract trash and audit trail
Objective: make contract deletion recoverable and auditable.
Risk: item 1 (persisted billing configuration and schema migration).

## Specs
- S1: "prepara una Papelera y registro de auditoría de qué contrato se eliminó con la posivilidad de recuperarlo si fue eliminado por error".
- S2: Deleting a contract must move it to a trash instead of destroying it; existing databases must keep working through an idempotent migration. Trashed contracts disappear from scope and lists but keep their rate periods.
- S3: Every deletion and restoration records who acted and when; the trash lists the client, billing mode, deletion time and operator, and offers restore with confirmation.
- S4: Billing-history protections stay: a contract with entries or closings cannot be trashed.

## API contract
- Migration (idempotent, legacy-safe): `contracts.deleted_at TEXT`, `contracts.deleted_by TEXT`; new table `audit_events(id TEXT PRIMARY KEY, entity TEXT, entity_id TEXT, action TEXT, actor_id TEXT, created_at TEXT)`.
- `DELETE /api/contracts/:id` → 204; sets `deleted_at`/`deleted_by` and writes `contract.trashed`; keeps 409 `contract_has_entries`/`contract_has_closings` and 404.
- `GET /api/contracts` (and scope payloads) exclude trashed contracts by default.
- `GET /api/contracts/trash` → `[{id, clientId, clientName, billingMode, includedVisits, retainerFeeCents, deletedAt, deletedBy}]`, newest first.
- `POST /api/contracts/:id/restore` → 200 restored contract and `contract.restored` audit event; 404 unknown; 409 `contract_not_deleted` when active.
- Mutating rate periods of a trashed contract → 404.

## Tasks
- T1 [S1-S4] in_progress — migration, soft delete, trash list, restore, audit events and tests; worker; commit pending.
- T2 [S2-S3] in_progress — trash panel with restore and audit details in Parámetros; worker; commit pending.

## Log
L1: prepara una Papelera y registro de auditoría de qué contrato se eliminó con la posivilidad de recuperarlo si fue eliminado por error
L2: The current DELETE physically removes the contract and its rate periods after checking entries and closings. No undo and no record of the operator exist.

L3: Implemented soft delete with legacy-safe migration, audit_events, trash listing with operator name and restore; entries, previews, summaries and closings now reject trashed contracts. Panel adds a Lixeira section with restore confirmation; deletion wording moved to "Mover para a lixeira". Verified: 134/134 with Node 22.23.4, production audit 0; isolated Chromium 1440x1000 ran create → trash → list with operator → restore, header renders the brand icon (favicon-192, natural width 192), no console errors. Native review review-f9319581ad1e64c0 approved with one informational advisory about a timezone-dependent test, fixed by rendering UTC timestamps deterministically (c7b4ad1). Deployed healthy; CI 46268492531 success.
