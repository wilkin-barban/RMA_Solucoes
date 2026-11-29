# Parâmetros & clientes UX remediation
Objective: make client → contract → rate periods → holidays understandable and correctable, and add per-module help.
Risk: items 1 (billing records and closed months), 3 (existing panel behavior and API contracts).

## Specs
- S1: "vamos a remediar en /app en el modulo Parâmetros & clientes, esta confuso y no se entiende bien como trabajar con el".
- S2: "cuando creo un Cliente como le vinculo Modalidade, Visitas incluídas y Abono mensal (R$), visualmente esto tiene que estar conectado". Model: these three belong to a contract of the selected client; the UI must show the chain client → contract → periods.
- S3: "si creo mas de un Histórico de tarifas por vigência no puedo eliminarlo, no puedo corregir si me equiboco en Histórico de tarifas por vigência". Need edit and delete of periods, protecting closed months and leaving no unexplained gaps.
- S4: "los Feriados, no se como se conectan visualmente". Explain that holidays are global and classify worked hours as special for every contract.
- S5: "seria bueno crear un boton de Ayuda en cada modulo explicando cada opcion". One help affordance per module with real option explanations.
- S6: Contract and period changes must never alter closed months; deletion must keep the schedule resolvable for every date that previously had a period.

## API contract (agreed before parallel work)
- `PUT /api/contracts/:id` body `{billingMode, includedVisits, retainerFeeCents}` → 200 updated contract; 409 `closed_month_immutable` when any non-DRAFT closing exists; 404; 400 invalid.
- `PUT /api/contracts/:id/rates/:rateId` body `{effectiveFrom, effectiveTo, normalStart, normalEnd, extraEnd, normalRateCents, extraRateCents, specialRateCents, lunchMinutes, dinnerMinutes}` → 200 schedule; 409 `duplicate_effective_from`, `overlapping_rate_schedule` or `closed_month_immutable`; 404; 400.
- `DELETE /api/contracts/:id/rates/:rateId` → 204; extending the previous period to cover the freed range; 409 `closed_month_immutable` or `last_rate_schedule`; 404.
- UI translates `duplicate_effective_from`, `overlapping_rate_schedule`, `closed_month_immutable`, `last_rate_schedule`, `client_has_contracts`, `client_has_equipments`, `invalid_request` into Portuguese.

## Tasks
- T1 [S2,S3,S6] in_progress — backend contract/period update and delete with closed-month protection; worker; commit pending.
- T2 [S1-S5] in_progress — panel restructure, period edit/delete, holiday delete, help per module; worker; commit pending.

## Log
L1: vamos a remediar en /app en el modulo Parâmetros & clientes, esta confuso y no se entiende bien como trabajar con el, cuando creo un Cliente como le vinculo Modalidade, Visitas incluídas y Abono mensal (R$), visualmente esto tiene que estar conectado, si me equivoco corrigeme, ademas si creo mas de un Histórico de tarifas por vigência no puedo eliminarlo, no puedo corregir si me equiboco en Histórico de tarifas por vigência, y los Feriados, no se como se conectan visualmente, seria bueno crear un boton de Ayuda en cada modulo explicando cada opcion
L2: Model correction shared with the user: modality, included visits and retainer belong to the contract created for the selected client; periods belong to that contract; holidays are global and mark hours as special for every contract. The current module renders these as unrelated panels, which is the confusion reported.

L3: Implemented and deployed. Backend caf8ea0 adds PUT contract, PUT/DELETE rate period with transactional closed-month comparison and gap repair (previous period absorbs the freed range, or the next period moves back when the deleted one was earliest); rejects the last period. Panel: fc8da01 help dialog with accessible focus trap and Escape in all five modules, 3b58981 extracted panels plus API helpers (Parameters 943 → 205 lines), f641514 connects the numbered chain client → contract (modality, included visits, retainer) → periods, adds inline period edit/delete and holiday delete, and explains holidays are global. Verification: 108/108 with Node 22.23.4, production audit 0, detect [] with app CSS resolved; isolated Chromium at 1440x900 and 390x844 ran create client, select, create retainer contract, two periods, edit a period to R$ 210, delete the second period, register and delete a holiday, open and close help, with zero overflow and no console errors. Deployed with healthy containers; live app asset contains the new controls. CI 46220291017 success on f641514. Native review review-5b5840a65ca966c3: risk lens captured; reliability lens failed twice with commandcode provider (socket closed, then response truncated at the 65536-token cap) on a 1673-line candidate, so no approval is claimed; splitting the candidate and using the configured reviewer profile are the next steps.
