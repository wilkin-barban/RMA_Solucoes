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

## Containers (web + API)

The stack has two services. The **web** container (Nginx) serves the public
site at `/` and the operator panel at `/app/`, and proxies `/api/` to the
**API** container (Fastify, `packages/backend`). The API listens on port
`3000` inside its container only: it publishes no host port and never joins
the shared edge network, so it is reachable only through the web container.
The web bind defaults to `127.0.0.1:8088`; override it with `WEB_BIND` and
`WEB_PORT`. The public URL is `https://rmasolucoes.duckdns.org`; TLS
terminates at the shared VPS edge proxy, not inside the web container. That
proxy reaches the web container as `rma-web` on the existing
`portafolio_default` network, which `docker-compose.edge.yml` joins (web
only, with that alias).

The API requires `JWT_SECRET` (at least 32 characters in production) and
fails closed without it, so a bare `docker compose up -d --build` does not
work on its own. Keep that value outside the repository in a private env
file, for example `~/.config/rma-solucoes/api.env` with mode `600`, and
deploy through the script, which reads that file, joins the shared edge
network by default, verifies that the web reaches the API through
`/api/health` and that the `rma-web` alias is present, and only then tags
the deployed images:

```sh
scripts/deploy.sh              # production shape: edge network joined by default
RMA_EDGE=0 scripts/deploy.sh   # local-only stack, no shared edge network
RMA_DRY_RUN=1 scripts/deploy.sh  # print the commands without running them
RMA_DRY_RUN=1 scripts/deploy.sh --api-only  # planejar apenas a API (não aplica)
```

`RMA_EDGE` and `RMA_DRY_RUN` only accept `0` or `1`; any other value (for
example `true`) aborts the deploy instead of being guessed. See
[docs/deploy-edge-network.md](docs/deploy-edge-network.md) for the shared
network contract. To run the stack by hand locally instead of through the
script, pass the env file explicitly and opt out of the edge network:
`docker compose --env-file ~/.config/rma-solucoes/api.env up -d --build`
(the base Compose file alone does not join `portafolio_default`).

O modo `--api-only` ainda não aplica mudanças. Veja o [runbook de implantação somente da API](docs/deploy-api-only.md) para os bloqueios e os critérios que precisam ser comprovados antes de habilitá-lo.

The SQLite database and uploaded photos live in the `rma-data` volume. Create or reset the operator account with `npm run seed --workspace @rma/backend` and your own `SEED_EMAIL` / `SEED_PASSWORD`; never commit those values or the env file.

## Error auditing and incident limits

The project provides secure, bounded, persistent audit logging across both the Web (Nginx) and API layers using separate dedicated named volumes.

### Web (Nginx) audit logging

- **Storage & Volume**: Persisted in the dedicated named volume `rma-audit-web` mounted at `/var/log/nginx/audit`. The volume survives container recreation (removed only by explicit `docker compose down -v`).
- **Permissions & Isolation**: The directory is owned by `nginx:nginx` with strict `0700` mode (private, non-root-writable). Nginx enforces `disable_symlinks on;` to prevent symlink traversal attacks.
- **Log Format & Privacy**: Requests are recorded in `/var/log/nginx/audit/access.log` using a structured JSON format (`audit`) capturing:
  - `time`: UTC ISO 8601 timestamp (`$time_iso8601`)
  - `source`: `"web"` (distinguishes edge/web entries from API logs)
  - `method`: HTTP method (`$request_method`)
  - `uri`: normalized request path without query arguments (`$uri`; strips `$args`)
  - `status`: HTTP status code (`$status`)
  - `upstream_status`: backend proxy status (`$upstream_status`)
  - `request_time`: request processing duration in seconds (`$request_time`)
  - `body_bytes`: response body size in bytes (`$body_bytes_sent`)
  - `request_id`: unique request identifier (`$request_id`)
  - **Strict redaction**: query strings, cookies, `Authorization` headers, request bodies, and response bodies are never logged.
- **Error Log**: Server-level diagnostic notices and errors are recorded in `/var/log/nginx/audit/error.log`.
- **Bounded Rotation & Symlink Checks**: A background rotation monitor (`/usr/local/bin/audit-rotate.sh` started via `/docker-entrypoint.d/40-audit-rotate.sh`) checks log sizes periodically. Files exceeding 1 MiB are rotated to `.1` (overwriting the previous backup) after explicitly verifying they are regular files and not symlinks (`[ -L ... ]`). Nginx is notified via `nginx -s reopen` to continue writing without downtime. Bounded to one web process.

### API audit logging

- **Storage & Volume**: Persisted in the dedicated named volume `rma-audit` mounted at `/app/audit`. Kept completely separate from the web audit volume.
- **Permissions**: Owned by `node:node` with strict `0700` mode. The API verifies directory ownership, mode, and absence of symlinks at startup (`O_NOFOLLOW`).
- **Safe Metadata**: Records only 5xx responses in `api.log` with UTC timestamp, `source: "api"`, HTTP status, and safe HTTP method. Paths, queries, bodies, credentials, headers, stack traces, and personal data are omitted.
- **Bounded Rotation**: The active file and `api.1.log` are each capped at 1 MiB. Serialized for a single API process. Audit write failures emit `API audit write failed` to stderr without failing the request.

### Distinguishing failures and diagnosing incidents

- **API 500**: Appears in `access.log` with `upstream_status: "500"` and in `api.log` with `source: "api"` and `status: 500`.
- **Upstream unreachable / timeout (502 / 504)**: Appears in `access.log` with `status: 502/504` and `upstream_status: "502"/"504"`, while absent from `api.log`, indicating the API container was down or unresponsive.
- **Web / Static asset error (404 / 500)**: Appears in `access.log` with an empty or `-` upstream status, indicating an issue within Nginx or static file serving (e.g., missing asset in `/app/`).
- **External reverse proxy**: Failures occurring before reaching the RMA container stack must be diagnosed using edge logs outside the compose deployment.

Inspect audit logs non-destructively:
```sh
docker compose exec web cat /var/log/nginx/audit/access.log
docker compose exec web cat /var/log/nginx/audit/error.log
docker compose exec api cat /app/audit/api.log
```

Previous live checks observed `/app` redirecting (301 to `/app/`), `/app/` returning 200, and `/api/health` returning 200; the reported 500 error could not be reproduced from these baseline checks. Correlate timestamps between `rma-audit-web` and `rma-audit` to diagnose recurring failures safely.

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

Run the checks above (`npm run check` covers build, OpenAPI and tests). The backend and the operational panel are implemented and deployed as the web + API stack described above; the future chat integration remains a separate phase.
