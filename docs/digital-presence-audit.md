# Digital Presence & Domain Audit

Baseline audit conducted on **2026-11-27** for **RMA Solução e Prestação de Serviços Ltda.** (`22.248.823/0001-73`).

## Executive Finding

The company currently has **zero owned public web presence**: no corporate website, no `.br` domain registered under its CNPJ, no indexed social media channels, and no rich Google Business Profile (photos, reviews, hours, or services).

## Domain Audit (`Registro.br` RDAP & HTTP Checks)

### Active Project DNS (Operational / Staging)
- **`rmasolucoes.duckdns.org`** (verified `2026-11-27`): resolves to **`13.140.37.20`**. Confirmed routing uses this single domain (`/` for the public Astro site, `/app` for Ronaldo's React panel, and `/api` for the Fastify API); Nginx vhost and TLS certificate are not yet deployed.
- Suitable immediately for backend API hosting, Ronaldo's private web panel, and Android APK distribution/sync; for public B2B branding and Google Curitiba SEO, registering a `.com.br` domain later remains recommended.

### CNPJ Entity Check
- Query `https://rdap.registro.br/entity/22248823000173` returned **HTTP 404** (no `.br` domain registered to this CNPJ).

### Registered Lookalike Domains (Belong to Other Businesses)

| Domain | Registered Holder | Collision Risk |
|--------|-------------------|----------------|
| `rmasolucoes.com.br` | *RMA Soluções em Aço Ltda.* (`52.572.894/0001-98`, Limeira/SP) | High — avoid confusing customers |
| `rmasolucao.com.br` | *Rodrigo Medeiros Assunção Consultoria em Tecnologia* (`65.454.240/0001-01`) | High |
| `rmamanutencao.com.br` | *Ricardo Agudo Romão Junior* | High |
| `rma.com.br` | *RMA Construtora Ltda.* (`02.481.571/0001-10`) | High |

### Unregistered `.com.br` Candidates (Observed Available on `2026-11-27`)

| Candidate Domain | Fit | Notes |
|------------------|-----|-------|
| `rmasolucoescuritiba.com.br` | Strong (Local SEO) | Clear geographic differentiator from SP/SC companies |
| `rmasolucoespr.com.br` | Strong (Regional SEO) | Good if serving Região Metropolitana / Paraná |
| `rmamaquinas.com.br` | Strong (Service clarity) | Directly communicates industrial machinery repair & parts |
| `rmaequipamentos.com.br` | Strong | Pairs well with CNAE `33.14-7/99` + `46.63-0/00` |
| `rmaindustrial.com.br` | Strong | B2B positioning |
| `rmasolucoescwb.com.br` | Moderate | Short Curitiba airport-code variant |
| `rmaservicos.com.br` | Moderate | Generic; easily confused with outsourcing firms |
| `rmaprestacaodeservicos.com.br` | Low | Too long for verbal sharing |

> Tested `.com` equivalents (`rmasolucoes.com`, `rmasolucao.com`, `rmasolucoescuritiba.com`, `rmaservicos.com`, `rmasolucoescwb.com`) returned no active web response during HTTP header checks. Availability must be verified via a domain registrar before purchasing.

## Social Media, Maps, and Directory Findings

| Platform | Observed Status | Details |
|----------|-----------------|---------|
| Official Website | Missing | Registered contact uses free email `rmasolucoes@outlook.com.br` |
| Google Maps / Business Profile | Unclaimed / Minimal | No indexed rich listing with photos, logo, reviews, or opening hours |
| Instagram | None indexed | No public profile tied to CNPJ, address, phone, or owner in Curitiba |
| Facebook | None indexed | No verified business page found |
| LinkedIn | None indexed | Important gap for B2B industrial maintenance contracts |
| YouTube | None indexed | No channel found |
| Local Directories | Passive mirrors only | Telelistas (`telelistas.com`) and CNPJ scrapers (`juridicoonline`, etc.) mirror RFB data |
| Reclame Aqui | Clean / No history | No complaints or reputation profile indexed |
| INPI (Trademarks) | None indexed | Verify directly by holder CNPJ on `https://busca.inpi.gov.br/pePI/` before finalizing trademarked visuals |

## Name Collision Map in Curitiba

When setting up SEO, Google Business Profile, and social handles, explicitly differentiate **RMA Soluções (Fazendinha — Manutenção Industrial)** from unrelated entities sharing the `RMA` acronym:

- **RMA Soluções em TI Ltda.** (`20.892.974/0001-34`, Batel, Curitiba — computer/IT repair)
- **Rma Performance Ltda.** (`54.396.033/0001-21`, Portão, Curitiba — sales promotion)
- **RMA Automação** (`rma.ind.br` — Chapecó, SC)
- **RMA Advogados** (`rma.adv.br` — law firm headquartered in São Paulo)
- **RMA Eletricista** (`48.945.373/0001-61` — closed Curitiba electrical ME)

## Priority Actions for Visibility

- [ ] Register one primary `.com.br` domain under CNPJ `22.248.823/0001-73` (recommended: `rmasolucoescuritiba.com.br` or `rmamaquinas.com.br`).
- [ ] Provision corporate email (`contato@<domain>.com.br`) instead of `@outlook.com.br`.
- [ ] Claim and verify **Google Business Profile** (*Perfil da Empresa no Google*) with Fazendinha address, verified phone/WhatsApp, CNAE service categories, hours, logo, and real workshop/service photos.
- [ ] Standardize social handles across **Instagram**, **LinkedIn**, and **WhatsApp Business**.
