# Domain Specification — Hours, Rates & Service Logging

> **Planned changes:** contract types, variable meal minutes, holiday disablement, fixed monthly contracts, parts/photos, collection states and history are specified in [`architecture-v2.md`](architecture-v2.md). Existing rules below remain the deployed baseline until the migration is implemented and validated.

Business rules and calculation specification derived from [`spreadsheet-analysis.md`](spreadsheet-analysis.md) and owner-confirmed requirements (confirmed **2026-11-27**).

This document defines the single source of truth that both the future **Web** and **Android** applications must implement.

## Scope & Access Model

| Decision | Confirmed Rule |
|----------|----------------|
| Operator Access | **Single operator (`Ronaldo Mendes de Andrade`)** — no multi-technician logins or client self-service portal required in v1 |
| Multi-Client Support | Ronaldo manages **multiple clients and contracts** (starting with *Casa Croissant*) inside his workspace |
| Client Delivery | External sharing via generated **Monthly Measurement PDF** and **WhatsApp summary** |

---

## Confirmed Time-Band & Rate Rules

### 1. Day Classification & Time Bands

| Day Type | Time Window | Classification | Default Rate (`BRL/h`) |
|----------|-------------|----------------|-----------------------:|
| Monday – Friday | `08:00` – `18:00` | **Normal** (`Hora normal`) | `R$ 200,00` |
| Monday – Friday | `18:00` – `22:00` | **Extra** (`Hora extra`) | `R$ 286,00` |
| Monday – Friday | `22:00` – `08:00` | **Special** (`Hora especial`) | `R$ 330,00` |
| **Saturday** | `00:00` – `24:00` (all hours) | **Extra** (`Hora extra`) | `R$ 286,00` |
| **Sunday** | `00:00` – `24:00` (all hours) | **Special** (`Hora especial`) | `R$ 330,00` |
| **Public Holidays** *(confirmed)* | `00:00` – `24:00` (all hours) | **Special** (`Hora especial`) | `R$ 330,00` |

> **Fix over Excel:** Unlike the spreadsheet, the Web/Android calculation engine **must read both time-band boundaries and hourly rates dynamically** from the contract's active parameter schedule (removing hardcoded `08:00`, `18:00`, `22:00` constants).

### 2. Rate Versioning (Preserving Historical Integrity)

Each contract stores **effective-dated rate schedules** (`effective_from`, optional `effective_to`):
- Updating rates for a new month or contract addendum creates a new version from `effective_from` forward.
- Previously logged and closed months **always retain their exact billed rates and totals**.
- An overnight visit uses the schedule effective on its **start date** for the entire visit, even if a new schedule begins after midnight. Day classification still follows each calendar day.

### 3. Meal Deductions (Lunch & Dinner)

Fixing the missing `Col H` bug from Excel:
- **Lunch deduction (`fez_almoco`):** when enabled on a workday, subtracts `lunch_minutes` (default `60 min`) from the Normal (`08:00–18:00`) bucket (clamped at `0`).
- **Dinner deduction (`fez_janta`):** when enabled, subtracts `dinner_minutes` (default `60 min`) from the Extra (`18:00–22:00`) bucket (clamped at `0`).
- **Net Worked Hours:** `total_minutes = gross_minutes - lunch_deducted - dinner_deducted`, and always preserves the invariant: `normal_minutes + extra_minutes + special_minutes == total_minutes`.

> **Design Note:** When calculating Saturday, Sunday, or holiday entries where `normal_minutes == 0` (or `extra_minutes == 0`), any selected meal deduction must deduct cleanly from the active day's worked bucket so `normal + extra + special` never diverges from `total_minutes`.

### 4. Overnight Shifts (`end_time < start_time`)

When an entry crosses midnight (e.g., `23:00` → `02:00`), split the duration across the two calendar halves:
1. `[start_time, 24:00)` evaluated under the start date's day type.
2. `[00:00, end_time]` evaluated under the next day's day type (important when Friday night crosses into Saturday, or Saturday night crosses into Sunday/holiday) — with an explicit parity mode if strict Excel single-row matching is ever needed.

---

## Attendance Types & Contract Retainer Flexibility

Because the April 2026 rows (`1`–`4`) used `AUSÊNCIA` with numbered equipment notes while 7 of 9 months (`Jan`, `Feb`, `Mar`, `May`, `Jun`, `Jul`, `Sep`) billed every `EXPEDIENTE` from visit #1 without any retainer quota, the domain model avoids hardcoding an unproven quota assumption:

| Status / Attendance Type | Hours Calculated | Billed Amount (`R$`) | Equipment History Kept | Replaces in Excel |
|--------------------------|------------------|----------------------|------------------------|-------------------|
| `BILLED` (*Atendimento Cobrado*) | Yes (Normal / Extra / Special) | Yes (`hours * rate`) | Yes | `EXPEDIENTE` |
| `UNBILLED_SERVICE` (*Atendimento sem Cobrança*) | Optional / tracked internally | `R$ 0,00` (with reason: *Incluso no contrato*, *Garantia/Retorno*, *Sem cobrança*) | Yes | April `AUSÊNCIA` rows `1–4` with notes |
| `ABSENCE` (*Ausência / Sem Atendimento*) | `0` | `R$ 0,00` | Optional note | August `AUSÊNCIA` rows without notes |

**Contract Billing Mode (Per Contract):**
- **Default:** `HOURLY_FROM_FIRST_VISIT` (matches Jan–Mar, May–Jul, Aug–Sep behavior).
- **Optional Config:** `RETAINER_WITH_INCLUDED_VISITS` (optional monthly retainer fee + `N` included visits/hours before hourly billing kicks in), disabled by default until confirmed with Ronaldo.

---

## Parity Reference Cases (From 2026 Workbook)

Every future calculation engine implementation (backend, Web, and Android) must reproduce these exact workbook cases:

| Source Row | Date (`1904` epoch) | Day | Start → End | Net Hours | Normal | Extra | Special | Total (`BRL`) | Scenario Tested |
|-----------:|---------------------|-----|-------------|----------:|-------:|------:|--------:|--------------:|-----------------|
| Row 28 | `2026-01-22` | Thu | `07:30` → `12:00` | `04:30` | `04:00` | `00:00` | `00:30` | `R$ 965,00` | Early morning (`< 08:00`) billed as Special |
| Row 93 | `2026-03-28` | Sat | `08:00` → `14:00` | `06:00` | `00:00` | `06:00` | `00:00` | `R$ 1.716,00` | Saturday 100% Extra regardless of clock time |
| Row 96 | `2026-03-31` | Tue | `16:00` → `20:10` | `04:10` | `02:00` | `02:10` | `00:00` | `R$ 1.019,67` | Split across Normal (`16:00–18:00`) + Extra (`18:00–20:10`) |
| Row 235 | `2026-08-17` | Mon | `03:28` → `23:59` | `20:31` | `10:00` | `04:00` | `06:31` | `R$ 5.294,50` | Full 3-band day (early Special + full Normal + full Extra + late Special) |
| Row 236 | `2026-08-18` | Tue | `01:00` → `12:00` | `11:00` | `04:00` | `00:00` | `07:00` | `R$ 3.110,00` | Early Special (`01:00–08:00`) + morning Normal (`08:00–12:00`) |
| Row 251 | `2026-09-02` | Wed | `13:00` → `18:35` | `05:35` | `05:00` | `00:35` | `00:00` | `R$ 1.166,83` | Minute-level Extra precision (`35/60 * 286 = 166.8333...`) |

> **Currency Rounding Rule:** Excel keeps full floating-point precision per row (`166.833333...`) and formats to 2 decimal places visually. The confirmed application rule is to round each billable visit half-up to cents, then sum the rounded visit amounts for the monthly closing. The September 2026 reference total is `R$ 5.529,50`.

---

## Owner Confirmation Checklist (Before Implementation)

- [ ] Confirm with Ronaldo what `AUSÊNCIA` in April 2026 (`1`–`4`) represented (included in fixed retainer, warranty rework, or unbilled checkups).
- [ ] Confirm whether spare parts/materials and travel expenses (`Galtama RS`, bolts, breakers, belts) should have optional cost/billing line items attached to each service order.
- [ ] Confirm whether meal breaks are always fixed `1h` deductions or variable (`start_break` / `end_break`).
- [x] Curitiba/national holiday calendar through December 2027 seeded from `packages/backend/src/holidays.js`; see [`curitiba-holidays.md`](curitiba-holidays.md). Paraná and Curitiba anniversary are not official holidays.
