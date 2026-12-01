# Histórico module

## Specs

- **S1** — Global view of clients, contracts and months.
- **S2** — Filters: client, CNPJ, contract type, year/month, payment status.
- **S3** — Row data: contract type, calculated total, external invoice number/total, due date, pending/paid status (red/green), paid date.
- **S4** — Actions: open month, internal PDF, optional WhatsApp share, mark paid (full, with payer CNPJ/PIX reference), reopen with reason/audit, view machine/part history.
- **S5** — Preserve closed snapshots; history never recalculates old months.
- **S6** — Admin-only operation, consistent with the current single administrator model.

## Tasks

- **H1** — RED API tests for filters, totals, invoice reference and payment status.
- **H2** — RED UI/component tests for empty state, filters, red/green labels and action availability.
- **H3** — API + UI implementation.
- **H4** — Browser QA desktop/mobile and regression of Fechamento/Lançamentos.
- **H5** — Add history shortcuts to Visão geral.

## Dependencies

- Billing v2 closing/payment model.
- CNPJ and external invoice fields.
