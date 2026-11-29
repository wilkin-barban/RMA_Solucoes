# App dialogs and contract deletion
Objective: let operators delete client contracts and replace inline/native messages with app-styled modal dialogs.
Risk: items 1 (persisted billing data), 3 (shared panel behavior).

## Specs
- S1: "en /app, en Parâmetros & clientes, quiero poder excluir los contratos de los clientes".
- S2: "en toda la /app los mensajes no los quiero dibujados en la /app, los quiero en ventanas emergentes con integracion al diseño de la /app, asi como las ventanas de confirmacion".
- S3: Deletion must never silently destroy billing history: a contract with service entries, closings, or non-DRAFT state is refused with a clear Portuguese reason; a deletable contract removes its rate periods in one transaction. Every dialog must be keyboard accessible (focus trap, Escape), styled with Central Noturna tokens, and no native confirm/alert remains.

## API contract
- `DELETE /api/contracts/:id` → 204; 409 `contract_has_entries` (service entries exist), 409 `contract_has_closings` (monthly closings or closing events exist), 404.

## Tasks
- T1 [S1,S3] in_progress — backend contract deletion with protections and tests; worker; commit pending.
- T2 [S1-S3] in_progress — app-styled dialog provider, replace inline errors and native confirms in every module, contract delete UI; worker; commit pending.

## Log
L1: en /app, en Parâmetros & clientes, quiero poder excluir los contratos de los clientes, ademas en toda la /app los mensajes no los quiero dibujados en la /app, los quiero en ventanas emergentes con integracion al diseño de la /app, asi como las ventanas de confirmacion
L2: Current state: Parameters renders one inline ErrorBox, other modules import the same box for load errors, and destructive actions use native window.confirm through forms.js. No modal or toast system exists.
