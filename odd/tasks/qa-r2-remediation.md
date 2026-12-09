# QA reaudit R2 — remaining Central Noturna findings (H05, H33, H02, H32, V2-H08)

Deliver the five findings the second QA report still lists as open, in the user's order, on a feature branch. Publishing and deployment remain separate decisions.

## Specs

- S1: «H05 — El campo "Vigente desde" interpreta lo que se escribe como mes/día/año. Si escribo 01/12/2026, guarda 12 de enero. Tiene que leerlo como día/mes/año, formato brasileño.»
- S2: «H33 — En el PDF A4, el CNPJ del cliente aparece completo. Enmascáralo (por ejemplo, .*.*/0001-95) y lista las piezas con nombre y valor, no solo el total.»
- S3: «H02 — En el asistente "Novo lançamento", el contrato fijo aparece como "Por hora". Tiene que decir "Mensal fixo", como ya dice en Visão geral.»
- S4: «H32 — El campo del total de la factura muestra internamente "5526.169921875". Redondea a dos decimales y acepta la coma brasileña (5526,17).»
- S5: «V2-H08 — El Histórico no ordena por pago más reciente. Ordena por fecha de pago descendente.»
- S6: «Quiero que corrijas lo que queda, en este orden» — H05, H33, H02, H32, V2-H08.
- S7: «El informe trae el detalle de cada uno en la sección 3 y el cómo hacerlo en la sección 6. Léelo completo antes de empezar.»

## Tasks

- T1 | S1 | H05 rate date read as DD/MM/YYYY | inline | verified | commit: `d2fd4c3`.
- T2 | S2 | H33 masked client CNPJ and itemized parts in the A4 PDF | inline | verified | commit: `0c8f574`.
- T3 | S3 | H02 fixed contract labelled "Mensal fixo" in the Novo lançamento wizard | inline | verified | commit: `d07c9a9`.
- T4 | S4 | H32 invoice total rounded to cents and readable with a comma | inline | verified | commit: `6335333`.
- T5 | S5 | V2-H08 Histórico ordered by payment date descending | inline | verified | commit: `45c6439`.
- T6 | S6-S7 | Full build, OpenAPI and test suite plus evidence | inline | verified | `@rma/contracts` and `@rma/web` build, `check:openapi`, 781/781 tests. `npm run build` as a whole fails before this work because `packages/site` runs Astro, which refuses the environment's Node v22.23.2 (needs >=22.23.4); that package is untouched here.

## Log

- L1: «e paso el informe de la segunda auditoría QA del panel Central Noturna. Ya corregiste casi todo: de 51 hallazgos, 43 están corregidos, incluidos los 7 graves.Quiero que corrijas lo que queda, en este orden:H05 — El campo "Vigente desde" interpreta lo que se escribe como mes/día/año. Si escribo 01/12/2026, guarda 12 de enero. Tiene que leerlo como día/mes/año, formato brasileño.H33 — En el PDF A4, el CNPJ del cliente aparece completo. Enmascáralo (por ejemplo, .*.*/0001-95) y lista las piezas con nombre y valor, no solo el total.H02 — En el asistente "Novo lançamento", el contrato fijo aparece como "Por hora". Tiene que decir "Mensal fixo", como ya dice en Visão geral.H32 — El campo del total de la factura muestra internamente "5526.169921875". Redondea a dos decimales y acepta la coma brasileña (5526,17).V2-H08 — El Histórico no ordena por pago más reciente. Ordena por fecha de pago descendente.El informe trae el detalle de cada uno en la sección 3 y el cómo hacerlo en la sección 6. Léelo completo antes de empezar.»
- L2: The referenced attachment `/home/wilkin/Downloads/Informe-QA-Central-Noturna-R2.pdf` was not present; the audit report on disk is `/home/wilkin/adjuntos/Informe-QA-Central-Noturna.pdf` (29 pages, 51 findings, §3 detail, §6 fixes), read in full. Its §3 H05/H33/H02/H32 text matches the user's description; §3 has no `V2-H08` row — the caller's `V2-H08` is the Histórico payment-order finding described in the request, not the §3 H08 client-name finding (already closed in `docs/qa-audit-final-reconciliation.md`).

- L3: The R2 report at `/home/wilkin/adjuntos/Informe-QA-Central-Noturna-R2.pdf` (19 pages, 08/12/2026) was read in full after the user pointed to it. It confirms the five open findings and their fixes: H05 must parse DD/MM/YYYY and must not read `13/01/2026` as month 13; H33 asks for `.*.***/0001-95` plus parts with name and value; H02 asks for "Mensal fixo · 3f462ebb" in the wizard; H32 asks for two-decimal rounding and the pt-BR comma; V2-H08 asks for payment date descending with pending closings last and a test with two same-day payments.
- L4: H05 done in `d2fd4c3`. The field no longer uses a native date control (its reading follows the browser locale): it keeps DD/MM/AAAA text, accepts digits in sequence, and refuses an impossible date. RED: the module import failed, then the new field test failed against `type="date"`. GREEN: 5/5 new, 44/44 with the two updated pins (`parameters-render`, `field-reading-visibility`). Limit: only the vigência field changed; the holiday date field still uses the native control.
- L5: H33 done in `0c8f574`. The client CNPJ keeps only its branch suffix (`**.***.***/0001-95`); the payer CNPJ is deliberately left whole because it documents the PIX settlement. Each part is listed with name and value from the frozen snapshot, under the parts total, and a closing without parts says so instead of printing R$ 0,00. RED: 3 new PDF assertions failed. GREEN: 10/10 `pdf`, 12/12 `billing-v2-pdf-flow`.
- L6: H02 done in `d07c9a9`. The wizard uses `contractTypeLabel`, the helper Visão geral, the rail and the equipment filter already use. RED: the new wizard label test failed. GREEN: 7/7 `contract-label`, 14/14 with the wizard render tests.
- L7: H32 done in `6335333`. The total is a pt-BR amount field (`brlInput`, `mergedCostInput`, `roundCostInput`, `parseBrlCents`): a stored fraction of a cent shows rounded, typing keeps the comma, and the payload carries integer cents. RED: 2 new cases failed. GREEN: 31/31 `invoice-interactions`, 10/10 `payment-closing-integration`, plus the `payment-wizard-integration` pin in `41e17fd` that the full suite caught. Behaviour change worth noting: `200.999` now reads as a grouped integer (R$ 2.009,99) under the pt-BR convention; the refusal pin moved to `200,999`.
- L8: V2-H08 done in `45c6439`. `sortByPaidAtDesc` orders by payment date descending and keeps unpaid closings after the paid ones in the API's month order; two payments on the same day keep the API order. RED was verified against the previous `History.jsx` (2 new tests failed), GREEN after restoring the sort. 6/6 `history-module`.
- L9: Full check `@rma/contracts` + `@rma/web` build, `check:openapi` and `npm test`: 781/781 pass, exit 0. No push, merge or deployment.
