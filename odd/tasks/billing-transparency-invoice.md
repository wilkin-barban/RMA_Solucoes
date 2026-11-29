# Billing transparency, retainer without rates and market invoice
Objective: make every amount explainable to the business owner and allow a retainer-only closing.
Risk: items 1 (billing data and PDF content) and 3 (panel and API contracts).

## Specs
- S1: "en Abono com visitas incluídas debe ser incluido la fecha y hora de la visita, asi queda en registros la constancia y Ronaldo sabe cuando se hizo la visita".
- S2: "deja claridad en la UI de donde vienen los datos, como se calcula y el porque del resultado, el dueño del negocio tiene que saber de donde se saco el resultado".
- S3: "cuando des un mensaje de error por diseño espesifica este porque y que hacer" — never leave the operator or Ronaldo without knowing what happened, why, and what to do.
- S4: "en el cierre, en el PDF ... explica que y porque, muestra una factura acorde a las del mercado actual, bien formatada y con letra legible, eliminando el endereco o direccion del negocio".
- S5 (confirmed rules): the retainer quota counts BILLED visits per month; the fee is charged every month even with no visits; a retainer contract may close without any rate period when there are no excess visits.
- S6: Preserve closed-month protection, per-visit rounding, vigência-by-start-date and coverage invariants.

## Breakdown contract (shared by UI and PDF)
`calculateEntry` adds `included` (boolean) and `schedule` (null when not needed): `{id, effectiveFrom, normalRateCents, extraRateCents, specialRateCents, normalStart, normalEnd, extraEnd, lunchMinutes, dinnerMinutes}`.
`summarizeMonth` adds `breakdown`:
```
{
  modality, retainerFeeCents, includedVisits, includedUsed, excessVisits,
  rounding: 'per-visit-half-up',
  bands: { normal:{minutes,rateCents,amountCents}, extra:{...}, special:{...} },
  visits: [{id,date,start,end,attendance,included,normalMinutes,extraMinutes,specialMinutes,amountCents,
            schedule:{...}|null}]
}
```
`totals.amountCents` must equal `retainerFeeCents + sum(visits.amountCents)`; `includedUsed` counts included visits; `excessVisits` counts billed visits not included. Errors keep their codes and gain an actionable `detail` in Portuguese.

## Tasks
- T1 [S1,S5,S6] done — engine: resolve vigência only when chargeable, included marker, breakdown; tests.
- T2 [S2,S3] done — UI: breakdown in Entries/Overview/Closing, included visits with date and time, why/action error copy; tests.
- T3 [S1,S4] done — invoice model and redesigned PDF (logo, invoice number, bands, fee, included visits with date/time, calculation notes, CNPJ/IE/Simples/WhatsApp, no address), legible type; tests.

## Verification plan
- API tests: retainer with no rates and only included visits closes; excess without rates returns 409 with code and detail; included visits carry date/start/end; totals equal fee plus visits; hourly unchanged.
- PDF: pure `invoiceModel` asserted for bands, fee, included visit timestamps, absence of any address string, CNPJ present; binary starts `%PDF-`.
- Chromium isolated at 1440x900 and 390x844: create retainer contract without rates, log included visit, see date/time and explanation, close, open PDF, and force an excess-without-rates error to read the modal copy; zero overflow and console errors.
- Suite Node 22.23.4, production audit, impeccable detect []; native review per slice plus independent verifier; deploy preserving the volume; CI green.

## Log
L1: plan presented and approved: quota counts visits, fee monthly, retainer closes without rates when no excess; add included-visit date/time record; UI and invoice must explain origin and reasons; errors must say what/why/do; remove business address from the PDF; market-grade legible invoice.

L2: Delivered. Engine e86fe71: rate resolution is optional for included and unbilled visits (keeps worked minutes when a period exists, zero minutes without one), 4xx errors carry Portuguese detail, and summarizeMonth exposes breakdown with fee, quota, excess, worked minutes, bands (mixedRates when rates differ) and visits with date/start/end/included/schedule. Invoice e21e350/537e9dd/5792d7b: market A4 factura with invoice number, issue date, bands as "valor referencial", fee, all visits (included, excess, unbilled, absence) with dates, times and duration, "Como foi calculado" notes, CNPJ/IE/Simples/WhatsApp and no address; old snapshots are labelled unavailable instead of asserting a mode. UI 41f8a9a/9960ebd: "Como este total foi calculado" in preview, overview and closing, included visits itemized, counts split into com/sem cobrança, no-vigência notice that explains unclassified hours and the action. Verification: 160/160 Node 22.23.4, production audit 0, impeccable detect [] with app CSS resolved; isolated Chromium 1440x900 created a retainer contract without rates, previewed and saved an included visit (preview shows included and R$ 0,00), overview shows fee, 1 de 1, worked minutes 05h35 and the unclassified notice, an excess without rates shows the actionable message, and the API returned a %PDF invoice; rendered invoice page visually reviewed. Native review review-9b6fbcf7ea75ee03 approved; three informational advisories left as later work (hourly invoices show zero quota instead of no retainer, mixed-rate invoices do not itemize per-visit bands/rates, counts naming). CI 46280029359 success on 5792d7b; live asset index-C_95IB-M.js contains the breakdown.

L3: Both final advisories addressed in ebe3373: hourly invoices no longer send a quota (render shows "Sem abono mensal neste contrato.") and mixed-rate months itemize each visit with duration × rate under the visit row. Added a regression with two visits at different rates and one absence. 161/161 tests. Native review review-98fc9cadfef1153e approved; rendered the mixed-rate invoice and verified visually. Deployed, CI 46281486864 success. Two new informational advisories remain for later work: the per-visit detail does not prefix the band name (Normal/Extra/Especial), and old snapshots without breakdown label every billed visit as charged instead of unknown.

L4: Both remaining advisories closed in 1f2d433: per-visit mixed-rate detail now prefixes the band name (Normal/Extra/Especial) and legacy snapshots without breakdown label billed visits "classificação indisponível" instead of asserting a charge. Regression for the legacy snapshot added. 162/162. Native review review-e25578c1aaeb185f approved; deployed, CI 46283581426 success on 1f2d433. New informational advisories, intentionally left: the Closing PDF error message is generic, and the redesigned invoice omits the contract identifier and closing state that the previous PDF showed.

L5: Closing advisories closed in 4da8ebc: the invoice now shows the contract identifier and closing state, a DRAFT closing carries "Documento de conferência — não é fatura definitiva", and a PDF failure returns `pdf_generation_failed` with a fixed public message plus the closing code, records `closing.pdf_failed` in audit_events, and the panel shows that detail instead of a generic error. The global error handler only exposes flagged, fixed messages (never stacks or internals). Tests: domain and PDF failure path plus draft/sent identification; 164/164. Native review review-3d670aec4ad9b472 approved; the reviewer refuted a quota-ordering edge (adding an earlier included visit can retroactively exceed the quota without rates) as non-blocking. Rendered the draft invoice and verified contract, state and warning visually.
