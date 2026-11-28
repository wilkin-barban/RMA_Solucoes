# Spreadsheet Analysis — Casa Croissant Hours Control

Technical audit of [`PLANILHA DE HORAS MÉS 09.2026 CROASSANT ATENDIMENTO CONTRATO.xlsx`](../inputs/spreadsheets/PLANILHA%20DE%20HORAS%20M%C3%89S%2009.2026%20CROASSANT%20ATENDIMENTO%20CONTRATO.xlsx) conducted on **2026-11-27** without modifying the source workbook.

## Executive Summary

The workbook tracks daily industrial maintenance visits and monthly contract billing for client **Casa Croissant** (*"CONTROLE DE HORAS (CASA CROISSANT ATENDIMENTO 4 CONTRATO)"*). Across **January–September 2026**, it holds **46 operational rows** (**40 billed work days** and **6 absence/unbilled entries**) totaling **232.73 hours** and **R$ 50,244.50** at the currently saved rates.

The audit also uncovered **5 structural defects** in the spreadsheet that directly justify migrating to a dedicated **Web + Android** application.

---

## Workbook Metadata

| Property | Observed Value |
|----------|----------------|
| Sheets | `PARÂMETROS` (rates & bands), `LANÇAMENTOS` (daily logs & totals) |
| Internal Title (`LANÇAMENTOS!B2`) | `CONTROLE DE HORAS (CASA CROISSANT  ATENDIMENTO 4 CONTRATO) ` |
| Creator / Last Modified By | `Usuario` / `Ronaldo Andrade` |
| Created / Last Modified | `2024-10-23T13:48:09Z` / `2026-09-30T12:09:37Z` |
| Application | Microsoft Excel `16.0300` |
| Date Epoch (`workbookPr`) | **`date1904="1"`** (1904 date system) |
| Saved Filter (`autoFilter`) | `B6:S371` filtered to **September 2026** (visible rows `250–279`) |

---

## Sheet Structure & Formulas

### 1. `PARÂMETROS` (`B3:E5`)

Columns `C` and `D` are hidden (`hidden="1"`), leaving only the label and hourly rate visible in normal use.

| Row | Label (`B`) | Start (`C`, hidden) | End (`D`, hidden) | Rate (`E`) |
|-----|-------------|---------------------|-------------------|------------|
| 3 | `Hora normal` | `08:00` (`0.33333...`) | `18:00` (`0.75`) | `R$ 200,00` |
| 4 | `Hora extra` | `18:00` (`0.75`) | `22:00` (`0.91666...`) | `R$ 286,00` |
| 5 | `Hora especial` | `22:00` (`0.91666...`) | `08:00` (`0.33333...`) | `R$ 330,00` |

### 2. `LANÇAMENTOS` (`B6:S371`)

Covers all 365 days of 2026 (`2026-01-01` in Row 7 through `2026-12-31` in Row 371).

| Col | Header | Visibility | Input / Formula Logic |
|-----|--------|------------|-----------------------|
| `B` | `DATA` | Visible | Serial `44561` (`2026-01-01` under 1904 epoch) + `=B(r-1)+1` |
| `C` | `DIA DA SEMANA` | Visible | `=TEXT(B{r},"dddd")` (Portuguese weekday name) |
| `D` | `SITUAÇÃO` | Visible | Dropdown list: `AUSÊNCIA`, `EXPEDIENTE` |
| `E` | `ENTRADA` | Visible | Manual start time (`hh:mm`) |
| `F` | `SAÍDA` | Visible | Manual end time (`hh:mm`) |
| `G` | `FEZ HORÁRIO DE ALMOÇO?` | Visible | Dropdown list: `SIM`, `NÃO` (empty in all 2026 rows) |
| `H` | *(Unlabeled — Lunch duration)* | **Hidden** | `=IF(G{r}="SIM", 1h, 0)` — **only present in rows `358:371`** |
| `I` | `FEZ HORÁRIO DE JANTA?` | Visible | Dropdown list: `SIM`, `NÃO` (empty in all 2026 rows) |
| `J` | *(Unlabeled — Dinner duration)* | **Hidden** | `=IF(I{r}="SIM", 1h, 0)` across rows `7:371` |
| `K` | `HORAS TRABALHADAS` | **Hidden** | `=IF(F="","",MOD((F-E)-H-J,1))` |
| `L` | `HORAS NORMAIS` | Visible | `0` on `sábado`/`domingo`; otherwise overlap with `08:00–18:00` minus `H` (handles `F < E`) |
| `M` | `HORAS EXTRAS` | Visible | Full `K` on `sábado`; otherwise overlap with `18:00–22:00` minus `J` (handles `F < E`) |
| `N` | `HORAS ESPECIAIS` | Visible | Full `K` on `domingo`; otherwise remainder `K - L - M` (`22:00–08:00`) |
| `O` | `VALOR DAS HORAS NORMAIS` | Visible | `=IF(L="","",L*24*PARÂMETROS!$E$3)` |
| `P` | `VALOR DAS HORAS EXTRAS` | Visible | `=IF(M="","",M*24*PARÂMETROS!$E$4)` |
| `Q` | `VALOR DAS HORAS ESPECIAIS` | Visible | `=IF(N="","",N*24*PARÂMETROS!$E$5)` |
| `R` | `TOTAL` | Visible | `=IF(F="","",SUM(O:Q))` |
| `S` | `OBSERVAÇÕES` | Visible | Free-text service log, equipment names, parts, and travel notes |

Row 5 (`L5:R5`) uses `=SUBTOTAL(9, L7:L1273)` .. `=SUBTOTAL(9, R7:R1273)` so filtered views sum only visible rows.

---

## Observed 2026 Monthly Summary (Cached Workbook Values)

| Month | `EXPEDIENTE` | `AUSÊNCIA` | Total Hours | Normal (`L`) | Extra (`M`) | Special (`N`) | Cached Total (`BRL`) |
|-------|-------------:|-----------:|------------:|-------------:|------------:|--------------:|---------------------:|
| `2026-01` | 4 | 0 | `23.00 h` | `22.50 h` | `0.00 h` | `0.50 h` | `R$ 4.665,00` |
| `2026-02` | 4 | 0 | `26.33 h` | `24.75 h` | `0.00 h` | `1.58 h` | `R$ 5.472,50` |
| `2026-03` | 6 | 0 | `31.85 h` | `23.68 h` | `8.17 h` | `0.00 h` | `R$ 7.072,33` |
| `2026-04` | 3 | 4 | `7.40 h` | `5.40 h` | `2.00 h` | `0.00 h` | `R$ 1.652,00` |
| `2026-05` | 5 | 0 | `17.10 h` | `17.10 h` | `0.00 h` | `0.00 h` | `R$ 3.420,00` |
| `2026-06` | 4 | 0 | `21.42 h` | `21.08 h` | `0.33 h` | `0.00 h` | `R$ 4.312,00` |
| `2026-07` | 5 | 0 | `28.32 h` | `27.98 h` | `0.33 h` | `0.00 h` | `R$ 5.692,00` |
| `2026-08` | 5 | 2 | `50.35 h` | `29.83 h` | `7.00 h` | `13.52 h` | `R$ 12.429,17` |
| `2026-09` *(active filter)* | 4 | 0 | `26.97 h` | `25.38 h` | `1.58 h` | `0.00 h` | `R$ 5.529,50` |
| **Total (Jan–Sep 2026)** | **40** | **6** | **`232.73 h`** | **`197.72 h`** | **`19.42 h`** | **`15.60 h`** | **`R$ 50.244,50`** |

### Operational Context Extracted from `OBSERVAÇÕES`

- **Machinery & Systems Serviced:** Flowpack (`FLOUPAK` / `FLOW PACK`), Laminator (`LAMINADORA`), Depositor (`PINGADEIRA`), Croissant / To Go Former (`FORMADORA TO GO` / `340`), Cold Room & Compressors (`CÂMARA FRIA`), Fermentation Chamber (`CÂMARA DE FERMENTAÇÃO`), Biscuit & Ramalhos Ovens (`FORNO DE BISCOITO` / `FORNO RAMALHOS`), Chocolate Depositor (`INJETORA DE CHOCOLATE`), `TORNADO` mixer/laminator, Dough Moulder (`MODELADORA 02`), Hydraulic Press, Tray Washers, Carts & Welding, plus electrical/lighting/pneumatic work.
- **Travel & Inspection:** Out-of-town equipment inspection trip to *Galtama* (Rio Grande do Sul) on `2026-08-17` (`03:28–23:59`, `20.52 h`) and return on `2026-08-18` (`01:00–12:00`, `11.00 h`).
- **Parts Mentioned in Free Text:** M6x10 screws, circuit breaker (`disjuntor`), felt belts (`feltros`), casters (`rodízios`), belts (`esteiras`), flame sensor/igniter, lamps — currently unpriced inside `OBSERVAÇÕES`.

---

## Defects & Fragilities Discovered

| # | Defect | Technical Cause in Workbook | Business Impact |
|---|--------|-----------------------------|-----------------|
| 1 | **Broken Lunch Deduction** | Column `H` formula (`=IF(G="SIM",1h,0)`) exists only in rows `358:371` (Dec 17–31). Rows `7:357` have empty `H` cells with no formula. | Selecting `"SIM"` in `FEZ HORÁRIO DE ALMOÇO?` during Jan–Dec 16 subtracts **0 hours** and overbills the client by 1 hour. |
| 2 | **Time Bands Ignored from `PARÂMETROS`** | `L` and `M` hardcode `TIME(8,0,0)`, `TIME(18,0,0)`, and `TIME(22,0,0)` instead of referencing `PARÂMETROS!$C$3:$D$5`. | Editing start/end hours in `PARÂMETROS` has zero effect on hour classification. |
| 3 | **Retroactive Historical Mutation** | Single global `PARÂMETROS!$E$3:$E$5` applies to all 365 rows simultaneously. | Updating hourly rates for a contract renewal silently alters previously billed months, forcing monthly file copies. |
| 4 | **`1904` Date Epoch Hazard** | Workbook uses `date1904="1"`. | Copying dates to/from standard 1900-epoch Excel workbooks or naive parsers shifts every date by **4 years and 1 day** (`2026-09-01` appears as `2022-09-01`). |
| 5 | **Single-Visit / Single-Client Limits** | One row per calendar day (`B7:B371`), one contract per file, `SUBTOTAL` extending past data (`L7:L1273`), and fragmented shared formulas (`K`, `R`, `C`, `J`). | Cannot log two separate visits on the same day, track multiple clients, price spare parts, or track payment status. |
