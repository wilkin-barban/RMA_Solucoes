# Public website
Objective: production static Astro public site; branch main as explicitly requested.
Delivery: atomic Conventional Commits and authorized push; test runner: npm test / npm run build; forecast >400 authored lines, review slices by work unit.

## Specs
- S1: "Leé `PRODUCT.md`, `DESIGN.md`, `docs/company-dossier.md`, `docs/public-website-design.md` y `docs/architecture.md`." "Agregá `.astro/` a `.gitignore`".
- S2: "Ya dejé aprobada la foto final en `~/.agent-workspace/RMA_Solucoes/hero-industrial-logo.jpg`." "Convertila con `ffmpeg -y` a PNG limpio en `prototypes/assets/hero-industrial.png` y en `packages/site/public/images/hero-industrial.png`." "favicon.png", "apple-touch-icon.png" and "og-image.png"; see L1.
- S3: "Astro (`output: 'static'`, `site: 'https://rmasolucoes.duckdns.org'`)"; root workspaces and build/test/check scripts; see L1.
- S4: "SEO completo"; "JSON-LD `LocalBusiness`"; "src/pages/404.astro"; "public/robots.txt", "public/sitemap.xml"; exact verified data in L1.
- S5: "Header fijo (`SiteHeader.astro`)"; "Hero de alta conversión (`HeroSection.astro`)"; "Catálogo Bento 4 Pilares (`ServiceBento.astro`)"; exact interactions in L1.
- S6: "Galería + Mapa interactivo de Máquinas (`EquipmentShowcase.astro`)"; "Cómo funciona (`HowItWorks.astro`)"; "Avulso vs Contrato + Cobertura RMC + FAQ"; "Contacto y Triagem en página (`ContactTriage.astro`)"; "Componente aislado `AssistantLauncher.astro`"; exact content and constraints in L1.
- S7: "Cero hallazgos de diseño (`craft-floor.md`)"; "cero testimonios/clientes/precios falsos"; "contenido visible aunque JS falle"; "cero menciones a \"Protótipo visual\" en la web pública".
- S8: "tests reales (`node --test`)"; "verificación integral de `packages/site/dist/` tras `npm run build`"; "Mantené también pasando `prototypes/*.test.js` dentro de `npm test`"; exact checks in L1.
- S9: "Actualizá `README.md`"; "Creá `.github/workflows/ci.yml`"; "Node 22", "npm ci", "npm run build", "npm test"; "chequeo de que no haya `.xlsx` trackeados"; "commitear `package-lock.json`".
- S10: "Verificá `npm run build`, `npm test`, `node --check`, HTTP 200"; "corré **una vez**" detector; "hacé `git push -u origin main`" and verify GitHub Actions "completed" / "success"; exact instructions in L1.
- S11: "Trabajá directo y secuencialmente sobre el repo sin delegar a subagentes externos `gentle-ai-worker`, todo en `main` con commits atómicos convencionales y **cero `Co-Authored-By` ni menciones de IA**."

- S12: "ServiceBento.astro" footer spacing; "SiteHeader y global.css" responsive header and `.scrolled`; assistant contrast; "HowItWorks.astro" cards and progressive reveals; aligned copy controls; logo treatment and regenerated `og-image.png`; exact request in L8.
- S13: "Verificá `npm run build`, `npm test`, `node --check` sobre el JS cliente y `impeccable detect --json packages/site/dist/index.html packages/site/dist/404.html`"; Chromium at "1440×900", "900×700" and "390×844"; "hacé `git push -u origin main`" and watch CI.

## Tasks
- T1 [S1-S3,S11] done — assets c1f9543, dependencies 7595366; native review approved and acknowledged (L14).
- T2 [S4-S7,S11] done — modular site and tests committed in 9e65f7c; verified in L10.
- T3 [S8-S9,S11] done — tests 9e65f7c, README and CI aae2769; native review approved and acknowledged (L14).
- T4 [S10,S11,S13] done — final checks passed; push and GitHub Actions run 46159860124 completed/success for 63eda1d (L15).
- T5 [S12,S13] done — responsive corrections in 9e65f7c and assets c1f9543; verified in L10.

## Log
L1: Che, Wilkin dio luz verde total para cerrar la imagen del trabajador con el logo y construir de punta a punta la **web pública real de producción** (nada de prototipo; solo la integración del backend de chat inteligente IA v2 queda pendiente), con push a GitHub y CI en verde.

Trabajá directo y secuencialmente sobre el repo sin delegar a subagentes externos `gentle-ai-worker`, todo en `main` con commits atómicos convencionales y **cero `Co-Authored-By` ni menciones de IA**.

Te detallo el plan completo que tenés que ejecutar:

1. **Plan ODD primero (`odd/tasks/public-website.md`):**
   - Leé `PRODUCT.md`, `DESIGN.md`, `docs/company-dossier.md`, `docs/public-website-design.md` y `docs/architecture.md`.
   - Creá `odd/tasks/public-website.md` antes del código con specs `S#`, tareas atómicas `T#` y criterios de aceptación.
   - Agregá `.astro/` a `.gitignore` (respetando la exclusión de `*.xlsx`, `*.xlsm`, `*.xls`, `node_modules/`, `dist/`).

2. **Foto del trabajador con logo en el uniforme + assets sociales:**
   - Ya dejé aprobada la foto final en `~/.agent-workspace/RMA_Solucoes/hero-industrial-logo.jpg`.
   - Convertila con `ffmpeg -y` a PNG limpio en `prototypes/assets/hero-industrial.png` y en `packages/site/public/images/hero-industrial.png`.
   - Copiá también `mec-linha.png`, `camara-fria.png`, `eletrica-pneumatica.png`, `branding/logo-concept-primary.png`, `branding/logo-concept-icon.png` y `prototypes/assets/fonts/ibm-plex-sans-*.woff2` dentro de `packages/site/public/`.
   - Generá en `packages/site/public/` los archivos para `app-icons` y `social-previews`: `favicon.png`, `apple-touch-icon.png` y un `og-image.png` limpio (`1200x630`, armado con `ffmpeg` combinando fondo `#0F2942`, logo `branding/logo-concept-primary.png` / marca o hero sin textos deformados).

3. **Monorepo y paquete `packages/site` (Astro estático, producción real `pt-BR`):**
   - Creá `package.json` raíz con `"workspaces": ["packages/*"]` y scripts (`build`, `test`, `check`) y `packages/site` con Astro (`output: 'static'`, `site: 'https://rmasolucoes.duckdns.org'`).
   - Implementá layout y páginas modulares (archivos cortos, bien separados, nada monolítico):
     - `src/layouts/BaseLayout.astro`: `<html lang="pt-BR">`, SEO completo (`canonical`, Open Graph `og:image`, Twitter card, favicon/apple-touch-icon, JSON-LD `LocalBusiness` con datos verificados: `RMA Solução e Prestação de Serviços Ltda.`, `CNPJ 22.248.823/0001-73`, `IE 9096270876`, `(41) 99776-0585`, `Rua Pedro Floriano Sobrinho, 894 - Fazendinha, Curitiba/PR`, `81330-620`, desde `2015-03-11`).
     - `src/pages/404.astro` (página de error limpia en `pt-BR` con regreso a `/` y acceso a WhatsApp), `public/robots.txt`, `public/sitemap.xml`.
     - **Header fijo (`SiteHeader.astro`):** barra superior fija (`position: sticky; top: 0`) siempre accesible con backdrop limpio, línea de progreso de scroll integrada, enlaces a `#servicos`, `#equipamentos`, `#como-funciona`, `#atendimento`, `#duvidas`, `#contato` con resaltado de sección activa, CTA **Fale no WhatsApp** y menú móvil accesible (`aria-expanded`, `Escape`).
     - **Hero de alta conversión (`HeroSection.astro`):** Catálogo Técnico Bento 12 columnas; titular directo y claro, subtítulo regional Curitiba & RMC desde 2015, CTAs primarios + **accesos rápidos** (*Parada urgente*, *Contrato preventivo*, *Peças e ferramentas*), imagen del trabajador con logo en el uniforme + tarjeta 3D sutil (`tilt-card`) + tira verificable de credenciales reales (`CNPJ`, `IE`, `Simples Nacional`, `Fazendinha`).
     - **Catálogo Bento 4 Pilares (`ServiceBento.astro`):** 6 columnas balanceadas (`4+2` / `3+3`), 4 SVG geométricos distintos, detalle técnico real de cada CNAE (`33.14-7/99`, `46.63-0/00`, `47.44-0/01`) y botón directo en cada frente para pre-cargar la solicitud en el asistente / WhatsApp.
     - **Galería + Mapa interactivo de Máquinas (`EquipmentShowcase.astro`):** tabs con crossfade suave (`mec-linha.png`, `camara-fria.png`, `eletrica-pneumatica.png`) + **chips clicables de todas las máquinas reales documentadas** (*Fornos e Ramalhos*, *Laminadoras*, *Flowpacks*, *Pingadeiras*, *Formadoras*, *Câmaras Frias*, *Compressores*, *Câmaras de Fermentação*, *Injetoras*, *Modeladoras*, *Prensas Hidráulicas*, *Lavadoras de Bandejas*, *Esteiras, Motores e Bombas*, *Quadros Elétricos e Pneumática*) que permiten abrir/prellenar el pedido por WhatsApp con esa máquina!
     - **Cómo funciona (`HowItWorks.astro`):** 3 pasos reales (*Contato e triagem rápida* -> *Diagnóstico ou fornecimento de peças* -> *Execução e registro transparente*).
     - **Avulso vs Contrato + Cobertura RMC + FAQ (`ServiceModels.astro` & `CoverageAndFaq.astro`):** comparativa clara (sin inventar tarifas), selector interactivo de zonas (*Fazendinha*, *CIC*, *Araucária*, *São José dos Pinhais*, *Região Metropolitana*) y FAQ accesible con `<details>` nativo sobre dúvidas B2B reais.
     - **Contacto y Triagem en página (`ContactTriage.astro`):** constructor interactivo de mensaje listo para WhatsApp + dirección completa en Fazendinha + botones **Copiar** para teléfono, e-mail y CNPJ con confirmación visual + Google Maps.
     - **Componente aislado `AssistantLauncher.astro`:** `data-mode="whatsapp-triage"` con etiqueta `"IA em breve"` (sin simular respuestas de LLM), `@starting-style`, tecla `Escape` y `[X]`, listo para integrarse con `v2` cuando hagamos el backend de IA.
   - **Cero hallazgos de diseño (`craft-floor.md`):** cero kickers/eyebrows encima de `<h1>`/`<h2>`, cero gradientes en texto, cero bordes de un solo lado en cajas redondeadas, cero emojis como íconos, cero testimonios/clientes/precios falsos, hover solo sobre elemento interno (`overflow: hidden`), contraste WCAG AA (`#08141f` sobre `#E86F1A`), `tabular-nums`, contenido visible aunque JS falle, `@media (prefers-reduced-motion: reduce)` y **cero menciones a "Protótipo visual" en la web pública**!

4. **Tests, README, GitHub Actions CI y Push:**
   - Agregá tests reales (`node --test`) para los helpers de triagem WhatsApp y una verificación integral de `packages/site/dist/` tras `npm run build` (confirmando existencia de `index.html`, `404.html`, `og-image.png`, `favicon.png`, `hero-industrial.png`, fuentes woff2, JSON-LD `LocalBusiness`, enlaces/anchors internos válidos, header sticky y cero residuos de texto "Protótipo"). Mantené también pasando `prototypes/*.test.js` dentro de `npm test`.
   - Actualizá `README.md` con los comandos reales (`npm ci`, `npm run build`, `npm test`).
   - Creá `.github/workflows/ci.yml` en `push`/`pull_request` sobre `main` (Node 22, `npm ci`, `npm run build`, `npm test`, chequeo de que no haya `.xlsx` trackeados). Asegurate de commitear `package-lock.json` (y NO commitear `node_modules/`, `.astro/` ni `dist/`).
   - Verificá `npm run build`, `npm test`, `node --check`, HTTP 200 sirviendo `packages/site/dist/` y corré **una vez** `/home/wilkin/.gemini/antigravity-cli/skills/impeccable/scripts/impeccable detect --json packages/site/dist/index.html packages/site/dist/404.html` (corrigiendo cualquier aviso antes de cerrar).
   - Commiteá en `main` en slices ordenados (sin `Co-Authored-By`), actualizá `odd/tasks/public-website.md`, **hacé `git push -u origin main`** y verificá el run de GitHub Actions con `gh run list` / `gh run watch` hasta que quede `completed` / `success` en verde (si falla cualquier job, revisá `--log-failed`, corregí, re-testeá, commiteá y volvé a pushear hasta verlo verde). Después quedate `idle` sin cerrar el panel.

L2: T1: Astro 5.18.2 installed and lockfile created. npm reported blocked lifecycle scripts for esbuild and sharp; Astro CLI version works. ffmpeg generated the requested images; hero copies have matching SHA-256; OG dimensions 1200×630, favicon 48×48, touch icon 180×180. .astro, dist, node_modules and spreadsheet ignore checks passed. Risk: item 5 (dependencies and installation); independent verification and native assessment required.

L3: Native committed-range review initially rejected abbreviated baseRef; retry with full SHA returned lens_context_budget_exceeded, no authority created, exact candidate cannot be retried; provider requires smaller reviewable candidates. This blocks that review step and publication until resolved; independent implementation continues.

L4: T2 RED: WhatsApp helper tests failed with ERR_MODULE_NOT_FOUND before implementation; GREEN: 3 helper tests passed. First build failed because src/styles did not exist; created the directory and reran successfully (2 static pages). npm test passed 12/12, including six prototype suites and built-site checks. Commit 637b748; assessment medium, reviewDue false under_budget. Real-browser verification pending.

L5: T3: clean npm ci, npm run build and npm test passed (12/12); npm 12 reported blocked lifecycle scripts, but build succeeded. CI workflow targets Node 22, npm ci/build/test and rejects tracked Excel files. Additional npm audit --omit=dev --audit-level=high returned exit 1: 5 findings (1 low, 3 high, 1 critical), including Astro, sharp, zod and esbuild. Compatibility and mitigation investigation: Astro 7.4.13 declares Node >=22.23.4; current host default is 22.23.2, so CI is pinned to 22.23.4 and a temporary Node 22.23.4 runtime is used for install/build/tests. Astro 7.4.13 on Node 22.23.4 passed a fresh npm ci, static build and all 12 tests; npm audit --omit=dev --audit-level=high then reported 0 vulnerabilities. CI and README pin Node 22.23.4. Commit 7542d45.

L6: Chromium verification initial run detected two [data-gallery-image] matches while the previous image was fading. The animation clone inherited the selector; removed it from the clone. A subsequent check incorrectly expected immediate invisibility during the close transition; changed the probe to check aria-expanded and wait for hidden. Build and 12 tests passed after the source correction. Chromium recheck passed at 1440×900 and 390×844 for HTTP, images, no document overflow, gallery, mobile menu, assistant Escape and no console/page errors; a further contact/FAQ check also passed at both sizes, including the prepared WhatsApp context and zone selector. Crossfade correction commit: 95e892f.

L7: node --check passed; HTTP serving passed 14 checks including local links and anchors, with zero tracked spreadsheet files. The one requested detector run returned [] and exit 0 before the JS-only crossfade correction; it was not rerun. Browser verification after the JS correction passed at both viewport sizes; screenshots reside in session scratch. CI and push remain unverified.

L8: User reports Chromium 1440×900, 900×700 and 390×844 and impeccable detect [] on the previous dist; asks to correct service card footer spacing; consolidate duplicate CSS; fix open menu layout at 900px and compact mobile header; apply `.scrolled`; assistant subtitle contrast and mobile placement; add numbered how-it-works cards and progressive motion; align copy rows; blend logos and regenerate OG with #F8FAFC left panel. Then run build, tests, JS syntax, detector and Chromium at all three sizes; commit, push and watch CI. User's results are reported evidence, not agent reruns.

L9: User request verbatim: Che, revisé el render real de Chromium sobre dist/ en 1440×900, 900×700 y 390×844 y quedó muy sólido (la foto nueva con el escudo en el uniforme quedó impecable e impeccable detect dio []), pero encontré seis detalles concretos de terminación, responsive y contraste antes de publicar:

1. ServiceBento.astro: en el pie de las 4 tarjetas el `<small>CNAE ...</small>` y el `<a>Solicitar atendimento</a>` están pegados sin espacio (`CNAE 33.14-7/99Solicitar atendimento`). Envolvelos en un contenedor flex (`justify-content: space-between; align-items: center; gap: .75rem; flex-wrap: wrap;`) para darles aire consistente.
2. SiteHeader y global.css:
   - Consolidá las reglas duplicadas de la primera mitad de `packages/site/src/styles/global.css`.
   - En `@media (max-width: 1000px)` falta `flex-wrap: wrap` en `.site-header` y `order: 4; flex-basis: 100%;` en `.menu-ready nav.open`: hoy a 900px al abrir `Menu`, la lista queda aplastada en el medio entre el logo y `Fale no WhatsApp`, estirando la barra a 247px y tapando el H1. Hacé que el menú desplegado baje ancho completo debajo de la fila superior y que en <= 640px el header siga compacto en una sola fila sin dos renglones desalineados.
   - Activá la clase `.scrolled` en `.site-header` al hacer scroll desde `site.mjs` (hoy no se agrega) para darle `backdrop-filter: blur(12px)`, borde y sombra sutil al panel fijo superior.
3. Contraste del asistente (`AssistantLauncher.astro` + `global.css`): dentro de `.chat-head`, el subtítulo `"Atendimento rápido · IA em breve"` sale oscuro sobre el fondo azul oscuro `#0F2942`; pasalo a `#cbd5e1` (alto contraste). Ajustá también el botón flotante en móvil para que no pise contenido al scrollear o al entrar.
4. Enriquecer visualmente `HowItWorks.astro`, tarjetas y micro-interacciones: hoy los 3 pasos de "Como funciona" están planos sobre blanco; convertilos en tarjetas con numeración técnica (`01`, `02`, `03` en `tabular-nums`), borde, jerarquía clara y hover sutil. Sumá transiciones/reveals progresivos suaves en `site.mjs` con `IntersectionObserver` + Web Animations API (nunca dejando secciones invisibles si JS no corre y respetando `prefers-reduced-motion: reduce`), más mejor alineación flex en las filas de copiar teléfono/e-mail/CNPJ en `ContactTriage.astro`.
5. Logo y `og-image.png`: en el header y en `404.astro` el PNG del logo muestra un recuadro blanco recortado sobre el fondo claro; usá `mix-blend-mode: multiply` sobre fondos claros (o contorno prolijo) y regenerá `packages/site/public/og-image.png` (1200×630) para que la mitad izquierda tenga un panel claro `#F8FAFC` limpio sin el cuadrado blanco pegado sobre azul marino.

Después de aplicar estos ajustes:
- Verificá `npm run build`, `npm test`, `node --check` sobre el JS cliente y `impeccable detect --json packages/site/dist/index.html packages/site/dist/404.html` (tiene que seguir en `[]`).
- Validá en Chromium `1440×900`, `900×700` (abriendo el menú tablet y confirmando que no se aplasta ni excede la altura esperada) y `390×844` (overflow 0, imágenes cargadas, `.site-header.scrolled` activo, galería, mapa/chips, zonas, FAQ, contacto y chat panel + Escape).
- Cerrá cualquier cambio pendiente en `odd/tasks/public-website.md`, commiteá en `main` con Conventional Commits y sin `Co-Authored-By`, hacé `git push -u origin main` y seguí el workflow con `gh run list` / `gh run watch` hasta confirmar estado `completed` / `success` en GitHub Actions. No cierres el panel ni las sesiones al terminar.

L10: RED: presentation.test.mjs failed on missing service-meta before edits. GREEN: static Astro build, 13/13 tests and client node --check passed on Node 22.23.4; the requested detector returned [] (exit 0) before a subsequent OG-image-only color correction; it was not rerun. Chromium passed at 1440×900, 900×700 and 390×844: HTTP, images, no document overflow, responsive open menu below header row and under 200px, scrolled state, gallery, contact WhatsApp context, zone selector, FAQ, assistant/Escape and no console/page errors. OG image regenerated 1200×630 with a light panel; RGB sampling verified exactly #F8FAFC, then build, tests and Chromium were rerun. CI remains pending the native review boundary noted in L3.

L11: Independent verifier inspected committed 7542d45: build/tests pass in its available Node 24 but not its default Node 22.23.2; parent independently verified Node 22.23.4 via clean npm ci/build/12 tests and audit 0. Verifier's gallery-selector concern was corrected in 95e892f and subsequently checked in Chromium. The verifier did not run Chromium or GitHub Actions; no CI claim is made.

L12: To follow the native continuation after lens_context_budget_exceeded, the unpublished commits 2608592, 637b748, 7542d45, 95e892f and fd8a60b are being re-sliced from base 7999783 into smaller reviewable units; final worktree content is preserved. A local backup ref records fd8a60b68ea941ef4e8e990fac128624aab441cf. Previous hashes remain historical evidence, not the final main lineage.

L13: Asset slice c1f9543 assessed medium/not due. Dependency slice 7595366 entered high-risk review lineage review-80e036473a46bb9a. The risk lens was captured; reliability failed twice on provider transport (UND_ERR_SOCKET and ECONNRESET), with no result submitted. Fresh STATUS still offers reliability collection; do not repeat the same failed execution without new evidence. The review remains open; no push or CI claim. Remaining final-site files and README are present in the worktree but not recommitted after re-slicing; changing HEAD while the lineage is active risks changing its committed candidate. Backup ref refs/backup/rma-public-before-reslice preserves the complete prior commit fd8a60b. Detector [] preceded only the final OG PNG exact-color correction, as recorded in L10.

L14: Dependency lineage review-80e036473a46bb9a completed with reliability reviewer openai-codex/gpt-6.1-terra; approved acknowledgement consumed the authority. Site and tests recommitted as 9e65f7c (native assess medium, not due). README and CI committed as aae2769; high-risk native review review-e639b0a11e1aadc3 approved and acknowledged. Final verification and remote CI remain pending.

L15: On main 63eda1d, Node 22.23.4 build and 13/13 tests passed, client syntax passed, impeccable detect returned [] and worktree was clean. Pushed origin/main; GitHub Actions CI run 46159860124 completed/success, including npm ci, build, tests and spreadsheet check. GitHub warned that checkout@v4 and setup-node@v4 target deprecated Node 20 and are forced to Node 24; job remained successful. This documentation closure must itself be pushed and its CI observed.

L16: User request verbatim: Che, ya actualizamos el perfil `openAI` activo de esta sesión: los revisores `review-*` quedaron en `openai-codex/gpt-6.1-terra` (`low`) y los verificadores en `openai-codex/gpt-6.1-terra` (`medium`), así que ya no depende de `commandcode/deepseek/deepseek-v4.1-flash` (`max`) que se cortaba a los 30s por ECONNRESET.

Necesito que sigas desde acá hasta dejar todo publicado en verde:
1. Consultá STATUS de `review-80e036473a46bb9a`, re-recolectá `review-reliability` con este revisor actualizado y cerrá la revisión de `7595366`.
2. Sin tocar los commits base (`c1f9543` y `7595366`), commiteá en `main` con Conventional Commits y cero `Co-Authored-By` los archivos restantes en unidades limpias (por ejemplo: `packages/site/src/*`, y luego `packages/site/test/*`, `.github/workflows/ci.yml`, `README.md` y el cierre de `odd/tasks/public-website.md`).
3. Confirmá `impeccable detect --json packages/site/dist/index.html packages/site/dist/404.html` (`[]`), `npm run build` y `npm test` (13/13) sobre el estado final de `main`, hacé `git push -u origin main` y seguí la corrida de GitHub Actions con `gh run list` y `gh run watch` hasta ver `completed` / `success` en verde (si algún job falla, inspeccioná `--log-failed`, corregí, commiteá y volvé a pushear).
4. Cuando quede en verde y el árbol limpio, podés limpiar `refs/backup/rma-public-before-reslice` si ya no hace falta y quedar idle sin cerrar el panel.
