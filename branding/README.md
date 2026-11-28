# Brand Identity & Naming Guidelines

Brand foundation for **RMA Solução e Prestação de Serviços Ltda.** (`CNPJ 22.248.823/0001-73`, Curitiba - PR).

## Project & Brand Naming

| Context | Recommended Name | Rationale |
|---------|------------------|-----------|
| Repository & Folder | `RMA_Solucoes` | Clean ASCII identifier without accents/spaces; matches the company's own prefix (`rmasolucoes@outlook.com.br`) and translates cleanly to GitHub, Docker, and Android package IDs (`com.rmasolucoes.app`) |
| Commercial Display Name (Primary) | **RMA Soluções Industriais** | Clearly signals core CNAE (`33.14-7/99` + `46.63-0/00`) and distinguishes the firm from *RMA Soluções em TI* (Curitiba/Batel) |
| Commercial Display Name (Alternative) | **RMA Soluções — Manutenção e Peças** | Directly highlights both repair services and industrial parts/tools sales |
| Legal Footer Name | `RMA Solução e Prestação de Serviços Ltda.` | Exact Razão Social for invoices, quotes, contracts, and LGPD privacy notices |

## Logo Concepts

Two initial concepts are stored in this folder:

| File | Variant | Intended Use |
|------|---------|--------------|
| [logo-concept-primary.png](logo-concept-primary.png) | Horizontal/square lockup on white background | Website header, PDF quotes/invoices, email signature, signage |
| [logo-concept-icon.png](logo-concept-icon.png) | Compact emblem on deep navy background | Android app launcher icon, WhatsApp Business avatar, Instagram/LinkedIn profile photo, favicon |

> **Next design step:** Once a concept direction is approved, vectorize the chosen mark into clean `.svg` source files (`logo-color.svg`, `logo-mono-dark.svg`, `logo-mono-light.svg`, and Android adaptive icon layers).

## Color Palette

| Role | Name | Hex | Usage |
|------|------|-----|-------|
| Primary | Steel Navy | `#0F2942` | Headers, primary buttons, brand lockup, trust & industrial engineering tone |
| Accent | Safety Amber | `#E86F1A` | Call-to-action buttons, alerts, mechanical accent detail, highlight badges |
| Neutral Dark | Slate Charcoal | `#1E293B` | Body text and high-contrast numbers in calculators/tables |
| Neutral Mid | Cool Steel | `#4A5D70` | Secondary labels, captions, table borders |
| Surface | Workshop White | `#F8FAFC` | App backgrounds and card surfaces |

## Typography Direction

- **Headings & Brand Marks:** Bold geometric/grotesque sans-serif (e.g., *Space Grotesk*, *Plus Jakarta Sans*, or *Barlow Condensed*) for a technical, mechanical feel.
- **UI, Tables & Financial Numbers:** *Inter* or *IBM Plex Sans* with `tabular-nums` enabled so financial columns, quotes, and part quantities align cleanly across Web and Android.

## Pre-Launch Brand Checklist

- [ ] Confirm preferred commercial display name with Ronaldo Mendes de Andrade.
- [ ] Verify trademark availability on INPI BuscaWeb (`https://busca.inpi.gov.br/pePI/`) under holder CNPJ `22.248.823/0001-73` and wordmark `RMA`.
- [ ] Approve or iterate on the logo concepts in `branding/`.
- [ ] Register matching `.com.br` domain and reserve handles (`@rmasolucoescuritiba` or `@rmasolucoes.pr`) across Instagram and LinkedIn.
