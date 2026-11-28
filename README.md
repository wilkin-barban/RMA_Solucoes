# RMA_Solucoes

Digital transformation, brand identity, web visibility, and operational software project for **RMA Solução e Prestação de Serviços Ltda.** (Curitiba, Paraná, Brazil).

This workspace centralizes verified company intelligence, brand assets, the future online presence plan, and the incoming operational Excel spreadsheet that will serve as the source of truth for building the **Web** and **Android** management applications.

## Public site development

The Astro site lives in `packages/site` and builds static files into `packages/site/dist/`. Node.js 22.23.4 is required and used by CI.

```sh
npm ci
npm run build
npm run check:openapi
npm test
```

Run `npm run build` before `npm test` or `npm run check:openapi`: the tests and OpenAPI generator use the built workspaces. After modifying shared contracts, regenerate the specification with `npm run openapi --workspace @rma/contracts`. Cross-field time-band ordering, effective date ordering and minute-sum invariants are enforced by the shared Zod schemas and documented in OpenAPI descriptions; a JSON Schema validator alone does not enforce those invariants. Billing-mode and attendance conditionals are also represented in the generated OpenAPI schema. The site tests inspect the generated output. The contact assistant forwards a prepared message to WhatsApp; the future chat backend is not connected.

## Standalone container

Build and run the static website independently with `docker compose up -d --build`. The default bind is `127.0.0.1:8088`; override it with the `WEB_BIND` and `WEB_PORT` environment variables. The future API port is `3015`, and the public URL is `https://rmasolucoes.duckdns.org`; the API is not implemented yet. For the shared VPS edge only, use `docker compose -f docker-compose.yml -f docker-compose.edge.yml up -d --build`; its optional override connects to the existing `portafolio_default` network. TLS terminates at the edge, not inside the web container.

The API requires `JWT_SECRET` and fails closed without it. Keep that value outside the repository in a private env file, for example `~/.config/rma-solucoes/api.env` with mode `600`, and recreate the containers with:

```sh
docker compose --env-file ~/.config/rma-solucoes/api.env -f docker-compose.yml -f docker-compose.edge.yml up -d
```

The SQLite database and uploaded photos live in the `rma-data` volume. Create or reset the operator account with `npm run seed --workspace @rma/backend` and your own `SEED_EMAIL` / `SEED_PASSWORD`; never commit those values or the env file.

## Project status

| Area | Status | Location |
|------|--------|----------|
| Company Research | Verified (RFB & IE data as of Nov 2026) | [Company Dossier](docs/company-dossier.md) |
| Digital & Domain Audit | Completed (no public web/social footprint) | [Digital Presence Audit](docs/digital-presence-audit.md) |
| Brand Identity & Logos | Initial concepts & guidelines ready | [Branding Guide](branding/README.md) |
| Digital Roadmap | Phased plan ready for review | [Digital Roadmap](docs/digital-roadmap.md) |
| Excel Workbook Input | Audited (`2026-01` to `2026-09` data mapped) | [Spreadsheets Intake](inputs/spreadsheets/README.md) |
| Spreadsheet Audit | Completed (5 workbook bugs & full totals documented) | [Spreadsheet Analysis](docs/spreadsheet-analysis.md) |
| Domain Specification | Confirmed core rules (single operator, bands, holidays) | [Domain Specification](docs/domain-specification.md) |
| Product Record | Confirmed product truth & constraints (`impeccable` schema) | [PRODUCT.md](PRODUCT.md) |
| Public Website Blueprint | `pt-BR` page structure, imagery plan & intelligent chat preview | [Public Website Design](docs/public-website-design.md) |
| System Architecture | Confirmed Option A stack & 100% standalone VPS portability | [System Architecture](docs/architecture.md) |
| Repository & DNS | `github.com/wilkin-barban/RMA_Solucoes` and `rmasolucoes.duckdns.org` | [System Architecture](docs/architecture.md) |
| Web & Android Apps | Architecture locked; ready for project scaffolding when authorized | — |

## Quick Path

1. Review the [Company Dossier](docs/company-dossier.md) and [Spreadsheet Analysis](docs/spreadsheet-analysis.md) (46 rows / 232.73 h audited).
2. Validate the remaining owner questions in [Domain Specification](docs/domain-specification.md) (`AUSÊNCIA` meaning, spare parts pricing, lunch duration).
3. Review the confirmed standalone stack in [System Architecture](docs/architecture.md).
4. Choose or refine a logo direction in [branding/](branding/README.md) and lock the `.com.br` domain.
5. Begin implementation phase-by-phase (landing site, backend/contracts, Web console, Android app).

## Repository Structure

```text
RMA_Solucoes/
├── README.md
├── PRODUCT.md
├── .gitignore
├── branding/
│   ├── README.md
│   ├── logo-concept-primary.png
│   └── logo-concept-icon.png
├── docs/
│   ├── README.md
│   ├── architecture.md
│   ├── company-dossier.md
│   ├── digital-presence-audit.md
│   ├── digital-roadmap.md
│   ├── domain-specification.md
│   ├── public-website-design.md
│   └── spreadsheet-analysis.md
├── packages/
│   └── site/                  # Astro public website
└── inputs/
    └── spreadsheets/
        └── README.md  (*.xlsx kept local via .gitignore)
```

## Snapshot of Verified Company Data

| Field | Value |
|-------|-------|
| Legal Name | `RMA SOLUCAO E PRESTACAO DE SERVICOS LTDA` |
| CNPJ | `22.248.823/0001-73` |
| Status | Active (`ATIVA` since `2015-03-11`) |
| Managing Partner | Ronaldo Mendes de Andrade |
| Location | Rua Pedro Floriano Sobrinho, 894 — Fazendinha, Curitiba - PR (`81330-620`) |
| Core Activity | Maintenance and repair of industrial machinery and equipment (`CNAE 33.14-7/99`) |
| Secondary Activities | Wholesale of industrial machinery/parts (`46.63-0/00`), Retail of hardware/tools (`47.44-0/01`) |
| Public Contact (RFB) | `(41) 9776-0585` / `(41) 99776-0585` · `rmasolucoes@outlook.com.br` |
| GitHub Repository | <https://github.com/wilkin-barban/RMA_Solucoes> |
| Project DNS | `rmasolucoes.duckdns.org` → `13.140.37.20` (confirmed path routing: `/` public site, `/app` admin console, `/api` backend; Nginx vhost & TLS pending) |

## Next Step

Run the public-site checks above. The backend, operational application, and future chat integration remain separate implementation phases.
