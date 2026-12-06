# QA reaudit follow-up — Central Noturna

Deliver the remaining findings in order. Work locally; publishing and deployment are separate decisions.

## Specs

- S1: «comienza las remediaciones, tienes luz verde».
- S2: «`Cliente Teste QA 1` devuelve solo sus cierres; `ZZZ 1` no devuelve ninguno; las búsquedas por nombre sin dígitos y por CNPJ, con o sin máscara, siguen funcionando.»

## Tasks

- T1 | S1–S2 | H39 history filter | inline | verified | commit: `fix: keep mixed client names out of CNPJ matching`.
- T2 | S1 | H33 PDF identification | verified | commit: `fix: identify clients and contracts in closing PDFs`.
- T3 | S1 | H35 invoice audit events | verified and reviewed | commit: `2dbd45d`.
- T4 | S1 | H37 reopened-closing discrepancy | verified | commit: `fix: warn when a reopened draft no longer matches its invoice`.
- T5 | S1 | Reproduce H05/H12/H23, then H08/H22/H36 and H38/H51 | H23 and H05 not reproducible; H12 reproduced and fixed | commit: `fix: refuse a damaged visit date instead of saving it`; H08/H22/H36/H38/H51 pending.
- T6 | S1 | Visit calculation and preview: H10/H11/H25/H28/H29 | verified | commit: `fix: show per-modality previews and honest band meanings`.
- T7 | S1 | Forms and rejected actions: H06/H13/H26/H31 | pending.
- T8 | S1 | Parts and photos: H18/H19/H20/H21/H47 | pending.
- T9 | S1 | State and navigation: H07/H41/H43/H46/H50 | pending.
- T10 | S1 | Copy and account: H04/H34/H52 | pending.
- T11 | S1 | Full regression and evidence per original PDF finding | pending.

## Log

- L1: «comienza las remediaciones, tienes luz verde».
- L2: H39 reproduced at the history API (RED: 3/4 passed; mixed names returned another client's closing). Restricted CNPJ matching to digit/format-only input. GREEN: 4/4 focused, build, OpenAPI, 526/526 full suite, and clean diff check. Commit `f9f3dba`.
- L3: H33 RED confirmed missing client CNPJ, unformatted payer CNPJ, and shortened contract ID. GREEN: 23/23 focused; A4 text and coordinates verified with a long synthetic client name, no visual inspection. Build, OpenAPI, 528/528 full suite and diff check passed. Native assessment: medium, under budget. Commit `4da6326`.
- L4: H35: invoice changes and their timestamped actor events commit atomically; the closing UI distinguishes registration/correction without a state-transition chip. RED covered missing events, stale chronology and a stale UI state after concurrent payment/reopen. GREEN: 19/19 original backend focus, 39/39 chronology, 21/21 web, 533/533 total plus build and OpenAPI. Independent verifier confirmed migration, rollback, contention and follow-up fixes. Existing actorless events stay unchanged; the displayed actor name is current. Risk: items 1 and 4.
- L5: Native review `review-e65ba82e892c2d26` approved and acknowledged H35. Non-blocking follow-up R4-001: a concurrent invoice edit with unchanged closing state may leave the local invoice stale after refresh; do not reopen this review to address it.
- L6: H37: a reopened DRAFT with a retained invoice now shows the live-total difference before resend, and the frozen comparison is hidden in DRAFT to avoid mixing meanings. No calculation, snapshot, transition or request changed. RED: 21/22 (warning absent). GREEN: 29/29 focused, build, OpenAPI, 541/541 full suite and clean diff check. The re-entry test simulates the adjusted total; it does not perform a real part edit.
- L7: H10: overnight visits now show one per-day reading of the same window, naming a holiday only on the day it falls; total, amount and calculation untouched. RED: 2/6 focused (no split anywhere). GREEN: 11/11 focused, 258/258 web, build, OpenAPI and 552/552 full suite. The boundary case caught a phantom multi-day bug in the first implementation. The split is derived in the web layer, so it mirrors rather than queries the API classification.
- L8: Browser reproduction of the unconfirmed trio (/tmp/rma-unconfirmed-qa.mjs): H23 and H05 did not reproduce — a rejected 11 MB upload kept creation mode, showed the error and kept the typed date; the rate date accepted direct input with no corrupted year. H12 reproduced: a click ~8 px from the left edge focuses the YEAR segment, so typing over a valid 2026-12-03 produced 0007-02-02.
- L9: H12 fixed: a damaged year no longer replaces a valid visit date; the field restores the last accepted date and explains the refusal, and submit refuses the damaged value even without blur. RED: 2 of 5 focused failed with the exact Chromium transition. GREEN: 7/7 focused, 265/265 web, build, OpenAPI and 559/559 full suite. Limits: it is a 2000–2100 heuristic, so a plausible-but-wrong year is not distinguishable from intentional typing; the wizard shares the guard but has no dedicated test; other date fields remain unguarded.
- L10: H11/H25/H28/H29 done: absence shows an explicit local zero preview before saving; editing no longer counts the edited visit in the position; the fixed contract uses its own wording with no zero denominator; each band card states what its minutes and value mean for the month's modality. Presentation and preview only — no arithmetic, snapshot, API or stored value changed. RED per finding (absence panel absent; positions 2nd/3rd instead of 1st/2nd; "1 de 0"; identical generic band note). GREEN: 10/10 focused, 279/279 web. Residuals: the position still counts same-date visits by date; the absence preview is local so it no longer surfaces required charge treatment (submit still refuses it).
- L11: H08 confirmed by real measurement and fixed: the new-client name field measured 106 px (clientWidth 104) at 1920 and 1440 because the 11rem CNPJ floor shared a `sm:grid-cols-[1fr_1fr_auto]` row inside an 18–22rem master column; the edit form had the same 59 px squeeze. The panel is now an inline-size container: both forms stack until the panel itself reaches 32rem, then rebalance. Verified in Chromium at 1920/1440/1280/1024/800/768/390 — name 316/316/316/384/322 px, CNPJ mask fits, no overflow at 390 — plus a guard test that fails if the container rule, the stack rule or the 11rem floor is removed. H36 was not reproduced (the help paragraph did not render in that run) and remains unproven.
- L13: H22 resolved: the photo panel now shows a per-column in-progress state while the upload or deletion and its list read are in flight, blocks a second mutation, and advances the counter only once the server list confirms it; a failure keeps the previous count with the reason visible. RED: 2 of 4 focused failed (no in-progress text). GREEN: 4/4 focused, 283/283 web, build, OpenAPI and 577/577 full suite. Deliberate choice: no optimistic count, so a very slow list still shows the old number, now explained by the status line. No browser check of the new line.
- L12: Full suite with H08 plus H11/H25/H28/H29 together: build, OpenAPI and 573/573 tests pass.
