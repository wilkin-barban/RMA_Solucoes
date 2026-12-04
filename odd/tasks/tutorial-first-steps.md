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
- L7: The owner asked for real before/after photos with their effect on the calculation. Photos in the December example were 1×1 stubs, and the thumbnails did not render at all: the deployed CSP allowed `img-src 'self' data:` while the panel shows photos from a `blob:` URL. Repro reproduced with the browser console and `naturalWidth: 0`; fixed in `a142bf3` (`docker/nginx.conf` allows `blob:`), pinned by `packages/site/test/deploy.test.mjs`, deployed, and verified again with `naturalWidth: 1200` and no console errors.
- L8: Real photos were produced as image files: an SVG scene of the burnt element and of the new element, rendered to JPEG by Chromium. They are kept in `docs/tutorial/photos/peca-antes.jpg` and `peca-depois.jpg` and uploaded to production on the January visit, an open month, so the paid December example stayed untouched.
- L9: Chapter 6 was rewritten as "Peças e fotos: a prova do serviço": the January visit, the part form, the panel with both photos, the enlarged pair, what each photo must show, and the formula where the part cost is added in full to the hours. The PDF now has 52 pages.
- L10: Owner feedback: the PDF title referenced a person instead of the project, the core modules were too thin, and the FAQ was too short. The file is now `docs/central-noturna-guia-primeiros-passos.pdf`; the cover reads RMA Soluções · Central Noturna, with a running header and page number in the footer.
- L11: Chapters expanded: parameters now explain why vigências exist and what happens when one is missing, with a table of where each setting lives; entries explain the classification priority (holiday → Sunday → Saturday → weekday band), how meal deductions are applied, and the anatomy of a visit total; closing gains the five states, the reason behind each payment rule, and what a divergence means. The FAQ grew to five groups (registration, entries, parts and photos, closing, errors, mobile) plus a glossary and two mobile screenshots.
- L12: The document now has 59 pages and 6.3 MB.
- L13: Owner reported three gaps: chapter 4 (Equipamentos) had no real data and almost no explanation, and the chapter 6 shots showed an entry without photos, which read as a broken image. Chapter 4 was rewritten: why the fleet exists (table of what it is and is not for), how to create a machine, how to read a card (Em uso / Sem histórico and the three icon actions), what the detail panel contains, and an explicit section answering where photos are attached — `Lançamentos` inside the part, never in `Equipamentos` — with the step-by-step path. Four new captures came from the Mercado Bom Dia fleet plus the bakery detail panel.
- L14: Chapter 6 now opens with the saved visit (machine in the table), then the part form, then the untouched panel (0/5), then the cropped panel with both photos and 1/5 on each side, then the enlarged pair. Every image in the chapter has a photo or a form in it; nothing shows an empty/broken frame.
- L15: Duplicated machines created while capturing were removed from production so the example fleet stays clean (one Balcão Refrigerado and one Câmara Fria for the Mercado).
- L16: The PDF has 61 pages and 6.4 MB.
