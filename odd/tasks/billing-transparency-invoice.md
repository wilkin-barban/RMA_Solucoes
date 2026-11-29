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
- T1 [S1,S5,S6] in_progress — engine: resolve vigência only when chargeable, included marker, breakdown; tests.
- T2 [S2,S3] in_progress — UI: breakdown in Entries/Overview/Closing, included visits with date and time, why/action error copy; tests.
- T3 [S1,S4] pending — invoice model and redesigned PDF (logo, invoice number, bands, fee, included visits with date/time, calculation notes, CNPJ/IE/Simples/WhatsApp, no address), legible type; tests.

## Verification plan
- API tests: retainer with no rates and only included visits closes; excess without rates returns 409 with code and detail; included visits carry date/start/end; totals equal fee plus visits; hourly unchanged.
- PDF: pure `invoiceModel` asserted for bands, fee, included visit timestamps, absence of any address string, CNPJ present; binary starts `%PDF-`.
- Chromium isolated at 1440x900 and 390x844: create retainer contract without rates, log included visit, see date/time and explanation, close, open PDF, and force an excess-without-rates error to read the modal copy; zero overflow and console errors.
- Suite Node 22.23.4, production audit, impeccable detect []; native review per slice plus independent verifier; deploy preserving the volume; CI green.

## Log
L1: plan presented and approved: quota counts visits, fee monthly, retainer closes without rates when no excess; add included-visit date/time record; UI and invoice must explain origin and reasons; errors must say what/why/do; remove business address from the PDF; market-grade legible invoice.
