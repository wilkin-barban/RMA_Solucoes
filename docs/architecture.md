# System Architecture — RMA_Solucoes

> **Billing model note:** this document records the current deployed architecture. The planned contract, extra-service, parts/photo, collection/payment, history and notification changes are in [`architecture-v2.md`](architecture-v2.md). Do not implement conflicting billing assumptions from this file after v2 is accepted.

Confirmed technical stack, monorepo structure, data architecture, and isolation guarantees for **RMA Solução e Prestação de Serviços Ltda.** (Option A, confirmed **2026-11-27**).

> **Zero-Coupling Guarantee:** Although this architecture reuses proven engineering patterns (Fastify + SQLite + React/Vite + Kotlin/Compose), **RMA_Solucoes shares zero code, zero databases, zero Docker containers, zero secrets, and zero runtime dependencies with any other project** (such as `Trindade`). It is built to migrate cleanly to a dedicated VPS in a single copy-and-boot operation.

---

## 1. High-Level Topology (Single-Domain Routing)

```mermaid
flowchart LR
    PUB["Public Website (Astro)<br/>https://rmasolucoes.duckdns.org/"] --> NGX["Nginx Reverse Proxy<br/>(Single TLS Cert)"]
    WEB["Admin Web App (React + Vite)<br/>https://rmasolucoes.duckdns.org/app"] -->|HTTPS + JWT| NGX
    AND["Android App (Kotlin + Room)<br/>Offline Queue in Field"] -->|HTTPS /api| NGX
    NGX -->|"/ → static"| SITE["packages/site"]
    NGX -->|"/app → static SPA"| WEB_APP["packages/web (base: /app/)"]
    NGX -->|"/api → proxy"| API["Backend API & Hours Engine<br/>(Node 24 + Fastify 5 + Zod)"]
    API --> PDF["PDF Generator (pdfkit)"]
    API -->|SQLite WAL| DB[("rma_solucoes.db")]
    API --> VOL[("Persistent Volume<br/>Photos / PDFs / APKs")]
```

## 1.1 Confirmed Routing & Verified Infrastructure (2026-11-27)

**Routing Choice Confirmed (Alternative 1):** Single primary domain (`rmasolucoes.duckdns.org`) using path-based routing under one Certbot TLS certificate. When a `.com.br` domain is registered later, Nginx binds the same three location blocks to the custom domain with zero application rewrites.

| Path / Resource | Target | Notes |
|-----------------|--------|-------|
| `/` | `packages/site` (Astro static) | Public B2B site (`pt-BR`), SEO metadata, bespoke imagery, intelligent chat launcher |
| `/app` | `packages/web` (React SPA, `base: "/app/"`) | Ronaldo's private admin/operations console (history fallback to `/app/index.html`) |
| `/api` | `packages/backend` (Fastify API) | Auth, domain endpoints, PDF measurement export, `/api/health`, `/api/app/download-apk` |
| GitHub Repository | <https://github.com/wilkin-barban/RMA_Solucoes> | **Exists (`PUBLIC`, empty)** — local Git initialized on `main`; `.xlsx`/`.xlsm`/`.xls` files are gitignored. |
| Primary DNS | `rmasolucoes.duckdns.org` | **Resolves to `13.140.37.20`** — single TLS cert covers `/`, `/app`, and `/api` (Nginx vhost & Certbot pending deploy). |
| Future Custom Domain | e.g., `rmasolucoescuritiba.com.br` | Unregistered; binds directly to the same Nginx path map when purchased. |

---

## 2. Technology Stack (Option A)

| Package | Stack | Responsibility |
|---------|-------|----------------|
| `packages/contracts` | **OpenAPI 3.1** (generated from backend Zod schemas) | Single API contract shared by Web and Android clients |
| `packages/backend` | **Node 24, Fastify 5, TypeScript, Zod, `better-sqlite3`, `pdfkit`** | Auth, hours calculation engine, SQLite WAL migrations, lightweight PDF generation (no Chromium overhead), APK release metadata |
| `packages/site` | **Astro** (static HTML/CSS, `pt-BR` SEO) | Public brand website at `/`, service catalog (CNAE scope), Fazendinha map, WhatsApp CTA, Schema.org `LocalBusiness` |
| `packages/web` | **React 19, Vite 6, TypeScript, Tailwind CSS** | Private operations console for Ronaldo at `/app` (clients, contracts, versioned rates, entries, monthly closings, analytics) |
| `packages/android` | **Kotlin, Jetpack Compose, Hilt, Retrofit, Room** | Field app for Ronaldo with local offline queue (`Room`) and signed APK self-update |
| Infrastructure | **Docker Compose + Nginx** | Isolated container stack with dedicated named volumes and `.env` |

---

## 3. Isolation & VPS Portability Contract

If **RMA_Solucoes** initially shares a host alongside other projects and later moves to its own dedicated VPS (or directly to client-owned infrastructure):

1. **Dedicated Repository & Toolchain:** Standalone Git repository (<https://github.com/wilkin-barban/RMA_Solucoes>) with independent `package.json`, `docker-compose.yml`, Dockerfiles, and CI workflows.
2. **Isolated Data Volumes:** Own SQLite database file (`rma_solucoes.db`), own photo/PDF/APK storage volume, and own automated daily snapshot backups.
3. **Separate Network & Routing:** Runs on its own Docker network and `.env`-configurable localhost ports, exposed strictly through its own Nginx virtual host (`rmasolucoes.duckdns.org` serving `/`, `/app`, `/api`, plus any future `.com.br` domain).
4. **Independent Credentials & Signing:** Dedicated `.env` secrets, JWT keys, and standalone Android release keystore (`com.rmasolucoes.app`) pointing to `https://rmasolucoes.duckdns.org/api/`.
5. **One-Step Migration Path:** Moving to a new VPS requires only:
   - `git clone https://github.com/wilkin-barban/RMA_Solucoes.git`
   - Copying `.env` and the persistent data volume (`rma_solucoes.db` + attachments + APK releases)
   - Running `docker compose up -d` and updating the DuckDNS / `.com.br` DNS IP to the new server IP

---

## 4. Core Data Model (Replacing the Excel Workbook)

| Entity | Purpose | Key Design Upgrade Over Excel |
|--------|---------|-------------------------------|
| `clients` | Client companies (starting with *Casa Croissant*) | Supports multiple clients in one system |
| `contracts` | Service contracts per client (e.g., *Atendimento 4 Contrato*) | Supports `HOURLY_FROM_FIRST_VISIT` (default) or optional retainer mode |
| `rate_schedules` | Effective-dated time bands (`normal`, `extra`, `special`) and `BRL` hourly rates | Changing future rates **never mutates closed historical months**; reads bands dynamically |
| `equipments` | Per-client machinery catalog (*Flowpack*, *Laminadora*, *Pingadeira*, *Forno Ramalhos*, etc.) | Structured history & failure metrics instead of free-text typos |
| `service_entries` | Individual service visits (`BILLED`, `UNBILLED_SERVICE`, `ABSENCE`) | Allows multiple visits per day, enforces lunch/dinner deductions properly, stores immutable `client_uuid` for offline Android sync |
| `entry_attachments` / `entry_materials` | Photos and optional spare parts/travel costs per visit | Separates labor from materials and preserves visual repair evidence |
| `monthly_closings` | Monthly billing lock (`DRAFT → SENT → BILLED → PAID`) + frozen PDF snapshot | One-click client report with RMA brand and payment status tracking |
| `holidays` | National + Paraná / Curitiba holiday calendar | Automatic `Hora especial` classification without manual lookup |

---

## 5. API & Security Boundaries

- **Single Operator Auth:** Dedicated authentication for Ronaldo (`POST /api/auth/login`, `/refresh`, `/logout`) bootstrapped from `.env` initial credentials (no public signup), scrypt password hashing, short-lived access JWT + rotating refresh token. Every session has an absolute **8-hour** lifetime (`SESSION_HOURS`), enforced in the access token middleware, refresh rotation and the web client timer; after that the operator returns to login. The optional **Lembrar sessão** stores only the refresh token and e-mail in `localStorage`; the password is never stored (the browser password manager handles it).
- **Idempotent Offline Sync:** Android creates records locally in `Room` with a client-generated `client_uuid` so retries after poor signal inside cold rooms or factory floors never duplicate entries.
- **Immutable Closed Months:** Once a `monthly_closing` reaches `SENT` / `BILLED` / `PAID`, edits to entries or rates in that period require an explicit reopen action with audit logging.
- **Health & Release Distribution:** `/api/health` for container health checks and `/api/app/latest-release` + `/api/app/download-apk` for controlled Android APK updates.

---

## 6. Target Monorepo Layout (When Implementation Begins)

```text
RMA_Solucoes/
├── branding/                  # Brand identity, palette, and logos
├── docs/                      # Dossier, audits, domain spec, and architecture
├── inputs/                    # Reference spreadsheets
├── docker/                    # Dockerfiles and Nginx configs (future)
├── scripts/                   # CI, backups, and OpenAPI verification (future)
└── packages/                  # Application packages (future)
    ├── contracts/
    ├── backend/
    ├── site/
    ├── web/
    └── android/
```
