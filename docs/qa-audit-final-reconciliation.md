# Central Noturna QA audit — local reconciliation

Reference: 05 December 2026 external QA report, 51 findings, H01–H52 excluding H49. Candidate: `2afe87b` on `fix/qa-audit-followup`. Build, OpenAPI and 701/701 tests passed; the Account integration also passed 67 focused checks and native review `review-d3d714542117632d`. These results attest the original local candidate, not a production rollout. The integrated implementation on `main` is `c8c8427`: 767/767 local tests and CI run `48081452367` passed. The H52 server and web cuts closed native reviews `review-2470b8473e0dd2cf` and `review-2973449ee4652b3d`, respectively. The classification below is not a claim of production rollout.

**Disposition:** 45 verified locally within agreed scope, 4 not reproduced, 1 partial, 1 not a defect. “Verified” means there is code and test or prior documented runtime evidence; it does not imply a new browser pass for every finding.

| ID | Status | Evidence and limits |
|---|---|---|
| H01 | Verified | Normalized unique CNPJ guard and conflict checks; `check:cnpj`, resources tests and recorded deployment verification. |
| H02 | Verified | Shared contract label separates fixed, retainer and hourly modes; contract label tests. |
| H03 | Verified | CNPJ field fits the mask; layout tests and prior viewport measurements. |
| H04 | Verified | Date/time readings stay visible by agreement, labelled and styled separately; field-reading render tests. |
| H05 | Not reproduced | Direct entry in the rate date field worked in the earlier Chromium run. |
| H06 | Verified | Client creation rejects invalid or missing CNPJ with actionable text; parameter error tests. |
| H07 | Verified | Current contract scope is called selected, not active; contract panel tests. |
| H08 | Verified | Client name field stacks in a narrow panel; real Chromium measurements at seven widths. |
| H09 | Verified | Entry form identifies the holiday; the 08/12 name correction was separately recorded in production. |
| H10 | Verified | Overnight entry splits hours by calendar day and labels holidays on the correct day; overnight visit tests. |
| H11 | Verified | Absence previews zero before save; visit preview tests. |
| H12 | Verified | Chromium reproduced the corrupted year; invalid input restores the accepted date or is refused on submit. |
| H13 | Verified | Invalid holiday explains the field and corrective action; parameter error tests. |
| H14 | Verified | Gross hours and net band hours are labelled separately; metric label tests. |
| H15 | Verified | Oversize photo failures are visible and recoverable; scoped parts-photo limit is 10 MB, not the 5 MB suggested in the report. |
| H16 | Verified | Entry photo viewer enlarges photos and can be closed by keyboard; viewer tests. |
| H17 | Verified | Monthly breakdown includes parts and reconciliation notice; billing transparency tests. |
| H18 | Verified | Same bytes rejected inside a column, allowed across columns; readable legacy photos checked; backend photo tests. |
| H19 | Verified | Photo deletion requires confirmation; interaction and counter regression tests. |
| H20 | Verified | Equipment history shows larger labelled thumbnails, cost and viewer; equipment history tests. |
| H21 | Verified | pt-BR cost edit preserves valid cents and refuses negative or excess-precision input; public UI tests. |
| H22 | Verified | Server-confirmed count updates automatically with a pending indicator; photo counter tests, no new Chromium run. |
| H23 | Not reproduced | A failed upload did not change form mode in the earlier Chromium run. |
| H24 | Verified | Counters distinguish attendance type from billing treatment; metrics tests. |
| H25 | Verified | Editing excludes the edited visit from its own position; visit preview tests. |
| H26 | Verified | Last amount remains visible through recalculation, including failure and retry; entry amount tests. |
| H27 | Verified | Fixed-fee breakdown includes monthly fee and parts; billing transparency tests. |
| H28 | Verified | Fixed visit preview avoids retainer wording and a zero denominator; visit preview tests. |
| H29 | Verified | Band explanations are specific to the billing modality; visit preview tests. |
| H30 | Verified | Overview uses the real closing state; closing-state tests and prior browser run. |
| H31 | Verified | Closed month blocks editing before form entry and uses consistent wording; closed-month tests. |
| H32 | Not reproduced | Chromium displayed R$ 5.526,17 and submitted/stored exactly 552617 cents. No rounding change. |
| H33 | Verified | A4 PDF includes masked client CNPJ, separate payer CNPJ and full contract ID; PDF tests, no new visual print pass. |
| H34 | Verified | Closing WhatsApp draft includes actual state, known invoice number and parts amount; draft-link tests, nothing sent. |
| H35 | Verified | Invoice creation/correction events record actor and date atomically; audit tests and approved review. |
| H36 | Not reproduced | Chromium rendered full payment help in Closing and wizard across 320–1440 px; narrow wizard requires scrolling, not clipping. |
| H37 | Verified | Reopened draft warns when the live total and retained invoice differ; invoice interaction tests. |
| H38 | Partial | Warning, extension and transient refresh handling are tested; original ~30-minute event was not reproduced end to end. |
| H39 | Verified | Mixed text and digits no longer search as a CNPJ fragment; public history API tests. |
| H40 | Verified | Closing notifications identify the contract; notification tests. |
| H41 | Verified | Scope loading no longer displays a false empty state; transient failures preserve work and account changes clear scope. |
| H42 | Verified | Audit/shredded-item labels translate technical codes; prior audit and UI tests. |
| H43 | Verified | Paid wizard has no next action; legacy paid records without invoices do not request registration. |
| H44 | Verified | Parts photo UI, help and API agree on 10 MB; proxy configured for 12 MB. Separate generic attachments endpoint is not covered. |
| H45 | Verified | History row labels retainer as Abono; contract-type filter remains independent. |
| H46 | Verified | Equipment header counts filtered results, including zero; UI interaction tests. |
| H47 | Verified | Equipment and entry icon targets measured 44×44 px in Chromium at 390/1440; mobile entries table still scrolls horizontally. |
| H48 | Verified | New contract defaults follow the selected contract's modality; contract form tests. |
| H50 | Verified | Overview disclosure persists across module switches in the same session; Closing remains unchanged; happy-dom and differential render check. |
| H51 | Not a defect | The alleged alternate email was not an application-generated account value, per prior reconciliation. |
| H52 | Verified within agreed scope | Account creation date, own sessions, targeted revocation, existing one-time recovery regeneration and conflict integration are tested and reviewed. Roles and account deletion were explicitly excluded. sid-less access can remain until original expiry; refresh stops immediately. |

H32/H36 browser evidence: `/tmp/rma-h32-h36-qa/run-1796598748340/report.json`, 82/82 checks, local synthetic data. The session timestamp-null advisory from the integration review remains follow-up work. No merge into `main`, push, deployment or production retest was performed in this reconciliation.
