# Billing v2 — phase 4 (parts and before/after photos)

Objective: deliver parts with before/after photos inside the existing operations panel. Branch `main`; delivery in reviewable slices.

## Specs

- S1: «vamos ahora con la fase 4».
- S2: «Phase 4 — Parts/photos / CRUD, uploads, limits, MIME/bytes validation, machine history. / Transactional link to entries. / Storage/backup verification.»
- S3: «A part is a replacement piece for a machine, linked to a client, machine and service entry. It cannot exist without a lançamento.»
- S4: «Each part has a name, manual cost, optional notes and a history.»
- S5: «A part has at most 5 BEFORE and 5 AFTER photos.»
- S6: «Uploads accept images only, validated by MIME and magic bytes; each file is at most 10 MB.»
- S7: «Part cost is copied to the entry/collection snapshot and added exactly once to the monthly total.»
- S8: «Deleting an entry with parts requires confirmation and is blocked when the month is closed.»
- S9: «Existing `equipments` remain machines; parts are a separate `parts` entity with `entry_id` and `equipment_id`.»

## Tasks

- T1 [S3,S4,S8,S9] — Parts API: create/edit/delete/list with entry, client and machine linkage, closed-month protection and audited history; route worker + verifier; in progress; commit pending.
- T2 [S5,S6] — Photo upload API: 5 before + 5 after, images only by MIME and magic bytes, 10 MB limit, private authenticated retrieval, cleanup on failure; route worker + verifier; commit pending.
- T3 [S4,S5,S9] — Parts UI in Lançamentos with cost, notes, two photo columns and machine/client context; route worker + verifier; commit pending.
- T4 [S7,S8] — Snapshot/PDF/totals integration and closed-month protection in the UI; route parent + verifier; commit pending.
- T5 [S2] — Browser QA desktop/mobile, storage verification and phase close; route parent + verifier; commit pending.

## Log

- L1: «vamos ahora con la fase 4».
- L2: Phase 1 already added `parts`, `part_photos`, consistency triggers and the frozen cost in the snapshot; phase 2 added the cost to totals and the PDF. Phase 4 must add the API, uploads, UI and protection, reusing `parts.entry_id` (no `entry_parts` table).
- L3: Existing entry attachments already validate MIME and magic bytes for 2 MB; parts photos have their own 10 MB rule and 5+5 limit.
