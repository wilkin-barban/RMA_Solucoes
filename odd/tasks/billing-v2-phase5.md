# Billing v2 — phase 5 (notifications)

Objective: in-app notification center for the administrator with the collection rules from the architecture, refreshed daily. Branch `main`; delivery in reviewable slices.

## Specs

- S1: «seguimos con fase 5».
- S2: «Phase 5 — Notifications / In-app notification center. / Daily scheduler. / Due/overdue/unclosed rules. / Optional Telegram delivery later.»
- S3: «PENDENTE charge with `due_date` in the past: “Pagamento pendente há mais de 30 dias”.»
- S4: «Charge closed and unpaid: reminder as due date approaches.»
- S5: «Contract without a closing for the previous month after its configured closing day: “Contrato sem fechamento”.»
- S6: «External invoice total differs from calculated total: reconciliation notification.»
- S7: Admin-only, consistent with the single administrator model; notifications are informational and never change billing data or send messages outside the app.

## Decisions

- There is no stored closing-day configuration today. To avoid inventing a contract term, the unclosed-contract rule starts on the first day of the month after the missing one and is documented as such; a configurable day is future work.
- Notifications are materialized with a stable key (rule + entity + period) so the daily refresh is idempotent and dismissals survive a refresh of the same condition.
- No Telegram delivery in this phase; it stays optional and out of scope.

## Tasks

- T1 [S2,S3,S4,S5,S6] — Notifications schema, rules service and authenticated API with idempotent refresh and dismissal; route parent + verifier; in progress; commit pending.
- T2 [S2] — In-app notification center UI with unread badge, rule labels and actions to the related closing/contract; route parent + verifier; commit pending.
- T3 [S2] — Daily scheduler wired to the API lifecycle with a safe failure path; route parent + verifier; commit pending.
- T4 [S2] — Browser QA and phase close; route parent + verifier; commit pending.

## Log

- L1: «si, push, despliegue y seguimos con fase 5». Phase 4 deployed (site, app and API 200; parts endpoint 401 without session).
