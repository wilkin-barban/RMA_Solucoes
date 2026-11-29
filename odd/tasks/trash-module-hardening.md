# Trash module, client recovery and item-1 hardening
Objective: turn the trash into a first-class module and close the remaining billing-data risks.
Risk: items 1 (persisted data, migration, purge) and 3 (panel navigation and existing flows).

## Specs
- S1: "vamos a remediar todos lo que todavia no esta resuelto en item 1 (los 5 puntos que me descrives)": controlled purge/retention, no client deadlock, full audit history, automatic backup before destructive operations, documented schema rollback.
- S2: "vamos a colocarlo como modulo, no como una opcion ne el modulo Parâmetros & clientes": the trash becomes its own rail module with contract and client sections plus audit history.
- S3: "tambien quiero poder eliminar Clientes y poderlos recuperar, identificando en la Papelera cual es cliente y cual es contrato": clients are soft-deleted and restorable, and each trash row states its kind.
- S4: Preserve billing protections: active contracts with entries/closings cannot be trashed; a trashed client or contract accepts no entries, contracts, equipments, closings, summaries or rate edits.

## API contract
- Migration (legacy-safe): `clients.deleted_at TEXT`, `clients.deleted_by TEXT`; keep `contracts.deleted_at/deleted_by` and `audit_events`.
- `DELETE /api/clients/:id` → 204 soft delete and `client.trashed`; 409 `client_has_contracts` only for ACTIVE contracts; 409 `client_has_equipments` for any equipment; 404.
- `GET /api/clients` and scope exclude trashed clients.
- `POST /api/clients/:id/restore` → 200 and `client.restored`; 409 `client_not_deleted`; 404.
- `GET /api/trash` → `{clients:[{id,name,deletedAt,deletedByName}],contracts:[{id,clientId,clientName,billingMode,includedVisits,retainerFeeCents,deletedAt,deletedByName,clientTrashed}]}`.
- `POST /api/contracts/:id/restore` → 200; 409 `client_trashed` while its client is trashed; 409 `contract_not_deleted`; 404.
- `POST /api/trash/purge` body `{kind:'clients'|'contracts'|'all'}` → 200 `{removed:{clients,contracts},backup}`; takes a SQLite backup first into `BACKUP_DIR` (default `/app/data/backups`, keep last 5), deletes rates before contracts, deletes clients only when no contract remains, writes `*.purged` audit events. 409 `purge_blocked` if a selected client still has any contract.
- `GET /api/audit?limit=100` → newest-first `[{id,entity,entityId,action,actor,createdAt}]` with actor name.
- Mutations for trashed parents return 404 (contract creation for trashed client, equipment creation, entries, previews, summaries, closings, rate edits).
- `npm run trash:rollback --workspace @rma/backend -- --yes` drops `audit_events` and the four soft-delete columns after taking a backup; refuses without `--yes`.

## Tasks
- T1 [S1-S4] in_progress — backend soft-delete for clients, unified trash, purge with backup, audit listing, rollback script and tests; worker; commit pending.
- T2 [S2-S3] in_progress — Lixeira module in the rail with client/contract sections, kind labels, restore, purge confirmation and audit history; worker; commit pending.

## Log
L1: vamos a remediar todos lo que todavia no esta resuelto en item 1 (los 5 puntos que me descrives), ademas vamos a colocarlo como modulo, no como una opcion ne el modulo Parâmetros & clientes, tambien quiero poder eliminar Clientes y poderlos recuperar, identificando en la Papelera cual es cliente y cual es contrato, vamos a darle a la papelera su funcion de verdad
L2: Open item-1 gaps from the previous report: no controlled purge/retention, client blocked by trashed contracts, audit only visible per row, no automatic backup before destructive operations, no documented schema rollback.

L3: Delivered and deployed. Backend (0df1f21, 8223424, c90318f): clients trashed/restored through legacy-safe migration; unified GET /trash; restore contract blocked while its client is trashed; purge writes a private (0700 dir, 0600 file) SQLite snapshot, keeps five, skips no-op purges, retries on concurrent writes, deletes rates before contracts and writes *.purged events; GET /audit paginates with limit/offset; trash:rollback detects concurrent writes; mutations reject trashed parents. Panel (f546ba1, 8223424, c90318f): Lixeira is its own rail module with Clientes and Contratos sections labelled by kind, restore with modal confirmation, per-kind and full purge with backup warning, audit history with load-more. Verification: 143/143 then 144/144 with Node 22.23.4, production audit 0; isolated Chromium at 1440 ran client and contract trash, restore, purge with a backup file, audit rows and no console errors. Native reviews found real defects that were fixed before approval: rollback concurrent-write window, no-op purge retention, audit pagination capped at 100 events, backup permissions; final approval review-78a2315493bb74e2 with no blocking findings. Live asset index-uWlfymBf.js contains the module; CI 46272195768 success. Informational advisories left as later work: retention happens before a snapshot is accepted on a retry, audit offset capped at 100000, load-more lacks an error guard, and a failed scope refresh after a successful purge keeps the old trash list visible.
