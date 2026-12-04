# Billing advisories remediation

Objective: close the non-blocking advisories left by the billing v2 reviews, in small verified slices, without changing stored billing data. Branch `main`.

## Specs

- S1: «vamos primero a remediar los Avisos no bloqueantes».
- S2: The notification badge reflects a scheduler refresh while the app stays open: it reloads on a bounded interval and when the window regains focus or visibility, without opening the panel.
- S3: A late notification list response never restores a notification already dismissed: responses older than the latest load are ignored.
- S4: A part update never silently overwrites a concurrent edit: `PUT /api/parts/:id` accepts the `version` the operator read, a stale version returns `409 part_version_conflict`, and the stored part and its version stay unchanged.
- S5: Existing behavior is preserved: dismissals survive refresh, resolved conditions stay hidden, holiday version conflicts keep their contract, and part creation/photo endpoints are unchanged.

## Tasks

- T1 [S2,S3] — Notification freshness and stale-response guard, component tests; parent; commit.
- T2 [S4] — Part version column, conflict route and error message, API tests; parent; commit.
- T3 [S1] — Suite, browser QA and close; parent; commit.

## Log

- L1: «vamos primero a remediar los Avisos no bloqueantes».
