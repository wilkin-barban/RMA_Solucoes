# Digital Transformation Roadmap

End-to-end plan to establish **RMA Solução e Prestação de Serviços Ltda.** online and replace its manual Excel spreadsheet with synchronized **Web** and **Android** operational applications.

## Phase Overview

| Phase | Objective | Key Deliverables | Dependency |
|-------|-----------|------------------|------------|
| **1. Brand Foundation** | Establish visual identity and consistent naming | Final logo files, color palette, typography, commercial display name | Client confirmation of logo concept |
| **2. Online Visibility** | Make the company discoverable and credible to Curitiba B2B/B2C clients | `.com.br` domain, corporate email, Google Business Profile, landing page (`docs/public-website-design.md`), WhatsApp Business, Instagram/LinkedIn | Design blueprint ready; awaiting image/code green light |
| **3. Spreadsheet Discovery** | Reverse-engineer the Excel workbook into exact business rules | Data dictionary, formula parity spec, user roles, edge-case catalog | **Completed** (`docs/spreadsheet-analysis.md` & `docs/domain-specification.md`) |
| **4. Web & Android Apps** | Replace spreadsheet calculations & accounting with reliable software | Shared backend/API, responsive Web admin/operations app, native Android field/workshop app | Architecture confirmed (`docs/architecture.md`); awaiting implementation authorization |

---

## Phase 1 — Brand Foundation

1. Confirm whether the public commercial name will be **RMA Soluções Industriais**, **RMA Soluções Técnicas**, or **RMA Soluções Curitiba** (avoiding confusion with *RMA Soluções em TI* in Batel and *RMA Soluções em Aço* in SP).
2. Select and refine the logo from [branding/](../branding/README.md) and export SVG/PNG sizes for web, Android adaptive icon, uniforms, quotes/PDFs, and WhatsApp.
3. Run a formal **INPI BuscaWeb** trademark check (`22.248.823/0001-73` and `"RMA"`) before investing in signage or printing.

## Phase 2 — Internet & Social Visibility

- **Domain & Email:** Initial project DNS `rmasolucoes.duckdns.org` is already active (`13.140.37.20`, verified `2026-11-27`) for staging, API, and app access. For public B2B credibility and email (`contato@<domain>.com.br`), register a `.com.br` domain under the company CNPJ when ready.
- **Google Business Profile:** High-priority for local Curitiba industrial searches (`manutenção de máquinas industriais Curitiba`, `peças industriais Fazendinha`); add categories aligned with CNAEs `33.14-7/99`, `46.63-0/00`, and `47.44-0/01`.
- **Institutional Landing Page (Portuguese `pt-BR`):** Fast static/SSR site highlighting service scope (preventive/corrective repair, parts wholesale, hardware/tools), Fazendinha location map, CNPJ trust badge, and direct WhatsApp CTA.
- **Social Channels:**
  - **WhatsApp Business:** Catalog of maintenance services, business hours, automated greeting, and quick quote intake.
  - **Instagram & LinkedIn:** Before/after repair showcases (with client privacy respected), equipment types serviced, and B2B credibility for Curitiba/CIC/Araucária industrial hubs.

## Phase 3 — Excel Workbook Discovery (Completed Baseline)

Audited [`PLANILHA DE HORAS MÉS 09.2026 CROASSANT ATENDIMENTO CONTRATO.xlsx`](../inputs/spreadsheets/PLANILHA%20DE%20HORAS%20M%C3%89S%2009.2026%20CROASSANT%20ATENDIMENTO%20CONTRATO.xlsx) — see full findings in [Spreadsheet Analysis](spreadsheet-analysis.md) and rules in [Domain Specification](domain-specification.md):
- **Single Operator Scope Confirmed:** Ronaldo manages all entries, clients, and contracts directly; clients receive external PDF/WhatsApp reports.
- **Confirmed Calculation Rules:** `08:00–18:00` Normal, `18:00–22:00` + Saturdays Extra, `22:00–08:00` + Sundays + public holidays Special.
- **Spreadsheet Bugs Identified:** Missing lunch formula (`Col H` rows `7:357`), hardcoded time bands ignoring `PARÂMETROS!C3:D5`, retroactive global rate edits, `1904` date epoch hazard, and unstructured parts/travel notes inside `OBSERVAÇÕES`.
- **Remaining Owner Questions:** Meaning of April `AUSÊNCIA` entries (`1–4`), whether spare parts/travel have line-item billing, and fixed vs. variable lunch duration.

## Phase 4 — Web & Android Application Architecture (Next Design Step)

Core principles grounded in the audited workbook and confirmed single-operator workflow:
- **Single Source of Truth:** One backend/database and shared calculation engine so Web and Android produce identical, audited results without fragile Excel formulas.
- **Versioned Parameters & Multi-Client Contracts:** Effective-dated rate and time-band schedules per client/contract so rate renewals never alter historical months.
- **Brazilian Localization (`pt-BR` UI):** Currency (`BRL` / `R$`), CPF/CNPJ validation, Brazilian holiday calendar, Curitiba DDD `(41)` formatting, PDF measurement reports with the RMA brand, and WhatsApp-ready summaries.
- **Android Field Reliability:** Fast check-in/check-out or manual entry with offline local queue for factory floors and cold rooms, structured equipment selection, photo attachments, and optional parts/materials tracking.
