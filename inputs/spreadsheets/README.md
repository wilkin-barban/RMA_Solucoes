# Spreadsheets Intake (`inputs/spreadsheets/`)

Drop the company's current Excel workbook(s) here so we can reverse-engineer every calculation, account, and operational rule before designing the Web and Android applications.

## What to Include

1. **Original Excel file(s):** `.xlsx`, `.xlsm` (if it contains macros), or `.xls` — keep existing formulas intact rather than exporting values only.
2. **Sample filled data (if safe to share locally):** A few realistic example rows so edge cases (taxes, discounts, units, rounding, partial payments) can be verified accurately.
3. **Notes on daily usage (short bullet list or voice summary):**
   - Who fills in each sheet (office vs. technician/field)?
   - Which calculations are most critical or error-prone today?
   - Which outputs get shared with customers (e.g., PDF quotes, WhatsApp messages, receipts)?

## Security & Git Hygiene

- `.gitignore` excludes all `.xlsx`, `.xlsm`, `.xls`, and temporary lock files (`~$*.xlsx`, `~$*.xlsm`, `~$*.xls`) so real client spreadsheets stay strictly local and are never pushed to the public GitHub repository.
- Only anonymized data structures, parity examples, and calculation specs live in `docs/`.

## Analysis Checklist (2026 Casa Croissant Workbook)

- [x] Inventory all worksheets, named ranges, filters, and epoch settings (`date1904="1"`).
- [x] Extract every formula, hidden column (`H`, `J`, `K`, `PARÂMETROS!C:D`), and business rule into [`docs/spreadsheet-analysis.md`](../../docs/spreadsheet-analysis.md).
- [x] Document confirmed time-band/holiday/single-operator rules and parity test cases in [`docs/domain-specification.md`](../../docs/domain-specification.md).
- [ ] Confirm remaining open items with Ronaldo (`AUSÊNCIA` meaning, parts/travel billing, lunch duration) and map database schema before coding.
