# Billing v2 — contracts, meals, holidays, collection and history

## Status

Planning artifact. No code changed. Architecture: `docs/architecture-v2.md`.

## Specs

- **S1** — Two contract types: `FIXED_MONTHLY` (monthly fee covers ordinary visits) and `VARIABLE` (hourly with optional abono/included visits). Migrate the current hourly/retainer modes into `VARIABLE`.
- **S2** — Fixed contracts cover unlimited ordinary visits; extras are charged separately. The lançamento must state `INCLUDED` or `EXTRA`; no guessing.
- **S3** — Meal breaks use per-entry minutes. Selected lunch/dinner requires hours and minutes; not selected means zero deduction. The entry minutes override schedule defaults and preserve the minute invariant.
- **S4** — Holidays are automatic from the calendar. A date that is not a holiday cannot be marked as holiday. The administrator can disable a holiday, and disabled holidays do not classify the date.
- **S5** — Clients have a validated, mandatory CNPJ for new clients. Legacy clients without one are flagged. Payment terms default to 30 days. No invented client data.
- **S6** — Closing states are `ABIERTO`, `PENDENTE` and `PAGO`. Only pending (red) and paid (green) are collection states. Closing freezes the snapshot; payment changes only the payment fields.
- **S7** — Payment is full and manual when the PIX arrives. The due date is external invoice issue date + the contract's configurable payment-term days (default 30). Store paid date/actor, payer CNPJ, PIX reference and amount; a payer CNPJ different from the client CNPJ is rejected or explicitly reconciled with audit. Reopening requires reason and audit.
- **S8** — The PDF is an internal “Espelho interno de cobrança”, never a tax invoice. WhatsApp sharing is optional and manual.
- **S9** — The external Receita Federal invoice number/total can be recorded; a mismatch with the calculated total is a visible reconciliation warning.
- **S10** — Parts belong to a machine, client and lançamento; cannot exist without an entry; max 5 before + 5 after photos; photos only, max 10 MB each; cost adds to the total.
- **S11** — History module lists clients/contracts/months, filters, totals, invoice reference, payment status and actions.
- **S12** — Notifications alert pending payments over 30 days, contracts without closing, and invoice mismatches. In-app first; Telegram later.
- **S13** — Excel is a parity oracle only, not an import source in this phase. App calculations must match validated workbook cases.

## Tasks

- **T1 [S1, S2, S5]** — Add failing tests and migration for contract types, fixed monthly fee, CNPJ and payment terms; migrate existing modes to `VARIABLE`; preserve snapshots.
- **T2 [S3]** — RED tests for variable lunch/dinner minutes, zero deduction, clamping and invariant; add `lunch_minutes`/`dinner_minutes`, backfill open entries, update calculation and UI.
- **T3 [S4]** — RED tests for automatic/disabled holidays and non-holiday rejection; remove arbitrary holiday selection.
- **T4 [S6, S7, S8, S9]** — RED tests for close/pending/paid, full payment, reopen audit and invoice mismatch; migrate legacy states; replace PDF/help labels.
- **T5 [S10]** — RED tests for part-entry requirement, client/machine linkage, cost snapshot, 5/5 photo limits, MIME and 10 MB rejection; implement parts/photo storage and history.
- **T6 [S11]** — RED tests/API for filtered history; build Histórico module with red/green status and actions.
- **T7 [S12]** — RED tests for notification deduplication, 30-day rule and unclosed contract; implement in-app center and scheduler.
- **T8 [S13]** — Build Excel parity fixtures (six documented rows + monthly totals); run before accepting migration.
- **T9** — Browser QA desktop/mobile; no overflow, no console errors, existing flows preserved.

## TDD gates

For each task: write the failing test first, run it, record RED, implement the smallest change, run GREEN, then refactor. No production edit without a failing test. Tests must be deterministic and use isolated databases.

## Log

- **L1** — Ronaldo answers: monthly fixed fee covers visits; variable may keep abono; full payment per contract; next invoice must match Receita Federal; no roles; parts require entries; automatic holidays with admin disable; Excel is calculation reference.
- **L2** — Add History module to view/manage client/contract history by month.
- **L3** — Architecture and artifacts created.
- **L4** — Ronaldo confirmed: explicit INCLUDED/EXTRA treatment; fixed fee covers unlimited ordinary visits; due date starts at the external Receita Federal invoice issue date and the payment term is configurable per contract. Implementation not started.
- **L5** — Final decisions: Excel is only a parity oracle (no import now); “Edinaldo” was a naming mistake, Ronaldo is the single administrator with no roles; CNPJ is mandatory for new clients and is the key to match the bank PIX payment.
