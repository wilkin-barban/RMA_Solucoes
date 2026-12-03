# Billing v2 — phase 3 (primary UI)

Objective: complete the primary UI for billing v2 — contract terms, charge treatment, history module and overview shortcuts — with component and browser tests. Branch `main`; delivery in reviewable slices.

## Specs

- S1: «Vamos con la fase 3».
- S2: «Phase 3 — Primary UI / Entries, Parameters, Closing, Overview. / History module. / Internal PDF and help text. / Component/browser tests.»
- S3: «New **Histórico** module for the administrator: / Search by client, CNPJ and contract. / Filter by year, month, contract type and payment status. / One row per contract/month with: client; contract type; calculated total; external invoice number/total; due date; payment status (red/green); paid date.»
- S4: «Actions: open the month/charge; download the internal PDF; WhatsApp share; mark as paid (full); reopen with reason and audit; view client/machine/part history.»
- S5: «The current per-contract `Fechamento` remains the working screen for the current month. `Histórico` is the global, filterable archive and collection-management view.»
- S6: «Preserve closed snapshots; history never recalculates old months.» Admin-only operation, consistent with the single administrator model.

## Tasks

- T1 [S2] — Contract terms in Parameters (type, monthly fee, payment term) and charge treatment in Entries; route worker + verifier; done; commit e3743e1, verified.
- T2 [S3,S6] — History API with filters and frozen totals; route worker + verifier; done; commit 237f8e8, verified.
- T3 [S3,S4,S5] — History module UI with filters, red/green status and actions; route worker + verifier; done; commits dcdfd56 and ab3ed2e, review approved.
- T4 [S2,S5] — Overview shortcuts and help text; route parent; done; commit c355fc1.
- T5 [S2,S6] — Browser QA desktop/mobile and final integrated checks; route parent + verifier; done; 24/24 syntetic checks in real Chromium.

## Log

- L1: «Vamos con la fase 3».
- L2: Phase 1 and 2 are closed and deployed; current UI already covers payment, invoice, holidays, CNPJ and PDF lines. The phase-3 gaps are contract terms, charge treatment, the global history module and overview shortcuts.
- L3: Feature document created and mirrored to Engram (`odd/billing-v2-phase3/tasks`). Two independent slices started in parallel: contract terms/charge treatment UI and history API.
- L4: T1 and T2 done. T1 commit e3743e1: contract type, monthly fee and payment term in Parameters, INCLUDED/EXTRA in entries and wizard; interaction tests found and fixed a variable-contract payload leak and a legacy-contract type injection. 428/428 full suite; independent verification 29/29 approved. T2 commit 237f8e8: `GET /api/history` with strict filters, frozen-snapshot totals, DRAFT excluded by default, 401; independent verification 7/7 approved. T3 (history UI) in progress.
- L5: History module commit dcdfd56, native review `review-aa0119190845a77b` approved with informational R3-001 (hidden client filter). Correction ab3ed2e added contract search and the visible client-filter chip, and stopped sending the UI-only label to the API; full suite 432/432.
- L6: Overview shortcut c355fc1. Real-browser synthetic QA (in-memory API, built web, Chromium 1440x1000 and emulated 390x844): 24/24 checks with zero failures covering overview shortcut, history rows (two same-name clients distinguished by CNPJ/type), payment status text+icon, invoice, status/contract filters, client chip, open-month scoping, authenticated PDF (3 KB, application/pdf), fixed-contract terms and entry treatment. Worker-based QA was blocked by its sandbox, so the parent ran it with a temporary harness under /tmp.
