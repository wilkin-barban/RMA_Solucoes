# Parts and before/after photos

## Specs

- **S1** — A part is a replacement piece for a machine, linked to a client, machine and service entry. It cannot exist without a lançamento.
- **S2** — Each part has a name, manual cost, optional notes and a history.
- **S3** — A part has at most 5 `BEFORE` and 5 `AFTER` photos.
- **S4** — Uploads accept images only, validated by MIME and magic bytes; each file is at most 10 MB.
- **S5** — Part cost is copied to the entry/collection snapshot and added exactly once to the monthly total.
- **S6** — Deleting an entry with parts requires confirmation and is blocked when the month is closed.
- **S7** — Existing `equipments` remain machines; parts are a separate `parts` entity with `entry_id` and `equipment_id`.

## Tasks

- **P1** — RED tests for missing entry/client/machine rejection and cost snapshot.
- **P2** — Schema plus API for create/edit/list/history; entry and client authorization.
- **P3** — Upload validation tests: 6th before photo, 6th after photo, PDF disguised as image, >10 MB, valid image.
- **P4** — Private storage, thumbnails, authenticated retrieval, cleanup on failed transaction.
- **P5** — UI within Lançamentos/Equipamentos with two photo columns and cost; browser QA.
- **P6** — Totals/PDF/history integration and closed-month protection.

## Out of scope

- Parts without lançamento.
- Inventory quantity control.
- Automatic supplier pricing.
