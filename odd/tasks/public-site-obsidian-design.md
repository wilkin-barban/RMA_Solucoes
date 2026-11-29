# Public site: Obsidian design
Objective: adapt Vivid+Co to the existing RMA public site, preserving real photos and the operational app.
Risk: item 3 (existing public-site behavior and shared selectors), item 5 (production deployment).

## Specs
- S1: "manteniendo **intacto** `/app` en *Central Noturna*"; "manteniendo las fotos reales de RMA" (`hero-industrial.png`, `mec-linha.png`, `camara-fria.png`, `eletrica-pneumatica.png`).
- S2: "Lienzo Obsidian `--color-obsidian: #101010`, bandas Graphite Veil `--color-graphite-veil: #495764`"; "texto e interactivos `--color-bone-white: #fffdf9`"; "líneas divisorias `1px solid #403f3f`"; "**cero `box-shadow`**"; RGB `#ff2a2a` / `#2a7fff` / `#2aff2a` exclusivamente en cubos SVG; `kVfqLU` 6.65s y `prefers-reduced-motion`; contraste WCAG >= 4.5:1.
- S3: "Peso `400` dominante (y `700` reservado solo a subtítulos ~`36px`)"; `clamp(3rem, 7vw, 6.2rem)`; "line-height: 1.00–1.05", "letter-spacing: -0.02em"; hero `max-width: 440px`; transición `0.5s cubic-bezier(0.52, 0.01, 0, 1)`; `'IBM Plex Sans', system-ui, sans-serif`, sin fuentes 404 ni CDN.
- S4: "Cabecera sticky sobre `#101010` (mantené `.site-header.scrolled`)"; links limpios; WhatsApp con borde blanco y radio 5px; "`logo-primary.png`: tiene fondo blanco ... enmarcalo con prolijidad (por ejemplo placa minimalista `#fffdf9` o versión legible sin parche blanco mal cortado)"; sin `mix-blend-mode: multiply`.
- S5: Hero con técnico y prisma; cuatro servicios con `.service-meta` y CNAEs; equipamiento con tres fotos `loading="eager"`, tabs y 14 máquinas; `.step-number` x3; modelos, cobertura, dudas, contacto `.copy-row` x3 y mapa en línea propia; footer, `404.astro` y `AssistantLauncher.astro` con `data-mode="whatsapp-triage"`.
- S6: "**Cero datos inventados:** solo datos reales de `PRODUCT.md`"; CNPJ `22.248.823/0001-73`, IE `9096270876`, Fazendinha/Curitiba, WhatsApp `5541997760585`; actualizar solo pruebas visuales necesarias y preservar `dist.test.mjs`, `whatsapp.test.mjs`, IDs únicos.
- S7: Chromium `1440×900` y `390×844`; `npm exec --yes --package=node-linux-x64@22.23.4 -- npm run check`, `npm audit --omit=dev --audit-level=high`, `impeccable detect --json` `[]`; Compose con env-file preservando volumen, verificar live y vecinos; limpiar QA; commits `<=400` líneas en `main` sin `Co-Authored-By`, push y `gh run watch`; panel y sesión abiertos.

## Tasks
- T1 [S1-S6] done — production design 7a52e69, tests 9573b5d, reference 23adb13, baseline sync e539e2a.
- T2 [S1-S7] done — independent verification, Chromium and native review review-fcdb9a9aa16ff9cc approved; see L2.
- T3 [S7] done — deployed and cleaned; CI 46210738781 success on 8a0ccbd; closing documentation commit follows.

## Log
L4: CI 46210738781 completed successfully for 8a0ccbd after publication. User-requested source, tests, deployment, live checks and cleanup completed; documentation closeout remains the only follow-up commit.

L3: Compose rebuild and recreation completed with existing rma_solucoes_rma-data mounted; API and web healthy. Live /, /app/ and /api/health returned 200, unknown route 404; neighboring domains returned 200/307/200. Live stylesheet BaseLayout.88o0Njj2.css contains the Obsidian token. `git diff 8d7bda5 -- packages/web` is empty. QA screenshots and temporary browser dependencies created by this session were removed, and the workspace was verified empty. Push and CI remain pending.

L2: Node 22.23.4 check 88/88 and production audit 0; impeccable detect [] for homepage and 404. Independent verifier passed focused checks; Chromium 1440x900 and 390x844 confirmed real photos and logo loaded, no document overflow or console errors, menu and 404; gallery clone no longer doubles viewer height, and tilt rule restored. Desktop CTA visible after retaining requested exact clamp. Native review review-fcdb9a9aa16ff9cc approved and acknowledged; informational R3-001 flagged possible equipment grid clipping just above 820px. Parent checked 820, 821 and 900px: no document overflow or equipment elements outside viewport. Contrast checks are not an exhaustive audit of all interactive states. App source was unchanged. Production deployment and CI remain pending.

L1: User request: adapt the new `DESIGN.md` (*Vivid+Co*: *prismatic light through obsidian*) to the public site and 404 while keeping `/app` and all four real RMA photos intact; detailed requirements and exact strings are recorded in S1–S7. User explicitly requested this separate feature document, reviewed slices on `main`, deployment and green CI.
