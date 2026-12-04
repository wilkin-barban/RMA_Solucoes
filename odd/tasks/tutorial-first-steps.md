# Tutorial for first steps (production)

Objective: with the owner's explicit authorization, create example clients in production and capture a real walkthrough of every module, then deliver a tutorial PDF in `docs/`.

## Specs

- S1: «Publica y despliega, otra cosa que aras despues del despliegue: crea en produccion un cliente y paso a paso ve generando un PDF explicativo de cada modulo, desde la creacion hasta el fechamento (…) el PDF devera tener las capturas para apoiar la explicacion (…) deja el PDF guardado en la carpeta doc/ del proyecto, sera el tutorial para el uso del proyecto».
- S2: The walkthrough runs on the live site with the owner's session, creating only clearly fictional example data (`Padaria Aurora`, `Mercado Bom Dia`) that stays as a hands-on tutorial.
- S3: Every module gets real screenshots taken at the moment the action happens: login, overview, parameters (client, contract, rates, holidays), equipment, entries, parts and photos, closing (draft, invoice, billed, payment), retainer contracts, notifications, history, trash and account.
- S4: The PDF explains the platform in plain Portuguese, with no jargon, in the order the work happens, and answers the questions an administrator would ask.
- S5: Screenshots are captured from production only; no fabricated screens. The file lands in `docs/` and the temporary capture workspace is removed from the repository.

## Tasks

- T1 [S2,S3] — Capture the walkthrough in production; done; 46 steps, screenshots under a temporary directory outside the repository.
- T2 [S4] — Write the narrative and build the PDF; done.
- T3 [S5] — Deliver `docs/tutorial-central-noturna.pdf`; done.

## Log

- L1: «Publica y despliega (…) crea en produccion un cliente y paso a paso ve generando un PDF explicativo de cada modulo».
- L2: The owner supplied the administrator password in the conversation; the session token was used only for the captures and never written to the repository, the PDF or memory.
- L3: Two example clients were created: `Padaria Aurora` (hourly contract, vigência 01/01/2026, rates 200/286/330) and `Mercado Bom Dia` (retainer, 2 included visits, R$ 800/month, rates 180/240/300). A municipal holiday was added on 08/12/2026 as a demonstration.
- L4: Examples left in production: three entries for Aurora in 12/2026 (one with lunch, one on the holiday, one on a Saturday), a part with before/after photos, and December closed, invoiced, billed and paid. The retainer client has three December entries so the included-visit rule is visible.
- L5: A disposable `Oficina Exemplo` client was used to demonstrate the trash and restored afterwards, then removed for good so the tutorial data stays clean.
- L6: The PDF has 50 A4 pages and 5.4 MB, built with Chromium print-to-PDF from a self-contained HTML that embeds the PNG captures.
