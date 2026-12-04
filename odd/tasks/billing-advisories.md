# Billing advisories remediation

Objective: close the non-blocking advisories left by the billing v2 reviews, in small verified slices, without changing stored billing data. Branch `main`.

## Specs

- S1: «vamos primero a remediar los Avisos no bloqueantes».
- S2: The notification badge reflects a scheduler refresh while the app stays open: it reloads on a bounded interval and when the window regains focus or visibility, without opening the panel.
- S3: A late notification list response never restores a notification already dismissed: responses older than the latest load are ignored.
- S4: A part update never silently overwrites a concurrent edit: `PUT /api/parts/:id` accepts the `version` the operator read, a stale version returns `409 part_version_conflict`, and the stored part and its version stay unchanged.
- S5: Existing behavior is preserved: dismissals survive refresh, resolved conditions stay hidden, holiday version conflicts keep their contract, and part creation/photo endpoints are unchanged.

## Tasks

- T1 [S2,S3] — Notification freshness and stale-response guard, component tests; done; commit 8e9369d.
- T2 [S4] — Part version column, conflict route and error message, API and migration tests; done; commit 32126e5.
- T3 [S1] — Suite, browser QA and close; done; commit pending.

## Log

- L1: «vamos primero a remediar los Avisos no bloqueantes».

- L2: T1 adds a load sequence: a response older than the latest load is ignored, and dismissing invalidates in-flight list requests. The badge reloads on `focus`, on `visibilitychange` and every five minutes while the document is visible. Component tests: late response cannot restore a dismissal; focus reloads the badge without opening the panel.
- L3: T2 adds `parts.version` (additive column with migration for existing databases), starts at 0, returns it in every part, bumps it on a committed update and rejects a stale `version` with `409 part_version_conflict` without touching the row. Omitting `version` keeps the old contract. There is no part-edit UI today, so no screen change was needed; the error message is mapped for when one exists.
- L4: Suite 456/456. Browser QA 13/13 at 1440 and 390: badge refresh on focus after an external scheduler refresh, dismissal removing the row and surviving a reload, and the part version conflict through the real API leaving the stored part unchanged.
