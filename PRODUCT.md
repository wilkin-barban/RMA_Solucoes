# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Astro (static `pt-BR` public website in `packages/site`), part of confirmed Option A monorepo alongside Node 24 + Fastify 5 + SQLite WAL (`packages/backend`), React 19 + Vite 6 + Tailwind CSS (`packages/web`), and Kotlin + Jetpack Compose + Room (`packages/android`).

## Users

- **Public Website Visitors (Persuade):** Plant managers, maintenance supervisors, and owners of food/bakery plants (such as *Casa Croissant*-style operations) and general industrial SMEs in Curitiba and Região Metropolitana (Fazendinha, CIC, Araucária, São José dos Pinhais) facing machine downtime, needing preventive contracts, or sourcing industrial parts.
- **Operations Console & Android App (Operate):** Single operator — **Ronaldo Mendes de Andrade** (owner and technician of RMA Soluções) logging field visits, hours, equipment interventions, and monthly contract billing.

## Product Purpose

Give **RMA Solução e Prestação de Serviços Ltda.** (`CNPJ 22.248.823/0001-73`) a credible, modern public presence to win industrial B2B and local SME clients, while preparing the operational foundation to replace its manual Excel billing workbook with synchronized Web and Android software.

## Positioning

Over 11 years of active field experience in Curitiba (`2015–2026`, active `Simples Nacional` and Paraná `IE 9096270876`) combining mechanical, electrical, pneumatic, and industrial refrigeration maintenance with agile industrial parts and hardware supply under one accountable technical partner.

## Operating Context

- Customers frequently experience urgent production stoppages (ovens, cold rooms, compressors, conveyors, flowpacks, laminators) and need immediate WhatsApp or phone access rather than slow corporate forms.
- Base of operations is in **Fazendinha, Curitiba - PR**, serving Curitiba and surrounding industrial corridors.
- Operational field logging often happens inside machine rooms and cold storage areas with poor mobile connectivity, driving the offline-first Android requirement documented in `docs/architecture.md`.

## Capabilities and Constraints

- **v1 Public Website:** Present the complete service catalog (4 core pillars across CNAEs `33.14-7/99`, `46.63-0/00`, `47.44-0/01`), equipment types serviced, avulso vs. monthly contract options, verified registration credentials, and direct multi-channel contact (WhatsApp, phone, email, Fazendinha map).
- **Future AI Chat Slot:** Design the floating action/chat launcher so v1 routes cleanly to WhatsApp with structured context while visually previewing and reserving the UI/component slot for a future AI assistant (`v2`).
- **Constraints:** No unverified testimonials, no fabricated client logos, no hardcoded public hourly rates, and zero application code or generated marketing photos until design preview sign-off.
- **Repository Hygiene:** `.xlsx`/`.xlsm`/`.xls` client workbooks are gitignored and remain local only because the GitHub repository (`wilkin-barban/RMA_Solucoes`) is public.

## Brand Commitments

- **Commercial Display Name:** **RMA Soluções Industriais** (or **RMA Soluções — Manutenção e Peças**) to distinguish clearly from unrelated Curitiba IT/performance businesses.
- **Legal Footer Name:** `RMA Solução e Prestação de Serviços Ltda.` — `CNPJ 22.248.823/0001-73`.
- **Visual Assets & Palette:** Confirmed logo concepts in `branding/logo-concept-primary.png` and `branding/logo-concept-icon.png`; Steel Navy (`#0F2942`), Safety Amber (`#E86F1A`), Slate Charcoal (`#1E293B`), Cool Steel (`#4A5D70`), Workshop White (`#F8FAFC`).

## Evidence on Hand

- Verified Receita Federal, IBGE CNAE, and SINTEGRA/IE records (`docs/company-dossier.md`).
- Verified domain/RDAP and brand-collision audit plus active staging DNS `rmasolucoes.duckdns.org` (`docs/digital-presence-audit.md`).
- Audited 2026 operational spreadsheet rules and machine categories (`docs/spreadsheet-analysis.md`, `docs/domain-specification.md`).
- **Missing Real Assets (To Be Generated or Provided):** Bespoke service/machinery images for the public landing page; real workshop photographs (optional future replacement).

## Product Principles

1. **Immediate Clarity Over Clutter:** Visitors must understand what RMA repairs, where it operates, and how to contact Ronaldo within the first screen.
2. **Verifiable Trust Only:** Lead with real registration facts (since 2015, active CNPJ/IE, Fazendinha base, concrete machinery categories) instead of synthetic social proof.
3. **Direct Human Contact First, AI-Ready Later:** Never trap an urgent factory call behind a broken bot; bridge straight to WhatsApp today while leaving clean room for AI triage in v2.
4. **One Source of Truth Across Surfaces:** Business scope, contact info, and visual brand stay consistent across the public site, PDF reports, Web console, and Android app.
