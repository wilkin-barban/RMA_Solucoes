# Design prototypes
Objective: eight pt-BR comparison prototypes, beginning with hub and operational panel. Branch: main (explicit user instruction).
Delivery: ask-on-risk; local atomic conventional commits; no publishing. Checks: static serving, links, JavaScript and browser where available. Forecast: >400 authored lines; slices: hub/app, public site, final verification.

## Specs
- S1: "Un hub navegador prototypes/index.html para comparar los 4 diseños de Web Pública y los 4 del Panel /app, con vista desktop y mobile."
- S2: "prototypes/site-1.html a site-4.html: 4 conceptos visuales y estructurales realmente distintos para la web pública en portugués (pt-BR), usando branding/logo-concept-primary.png, branding/logo-concept-icon.png y dejando listas las rutas de las 4 imágenes de servicio en prototypes/assets/ (hero-industrial.png, mec-linha.png, camara-fria.png, eletrica-pneumatica.png, que ya estoy generando para vos)."
- S3: "Todos deben incluir el catálogo de 4 pilares (CNAEs reales), sectores/equipos reales, Avulso vs Contrato, contacto completo ((41) 99776-0585, Fazendinha Curitiba, CNPJ 22.248.823/0001-73 desde 2015) y el preview interactivo del botón de chat inteligente (Assistente Técnico RMA · IA em breve -> WhatsApp) como está en docs/public-website-design.md. Cero testimonios falsos, cero clientes ficticios, cero precios públicos inventados."
- S4: "prototypes/app-1.html a app-4.html: 4 enfoques de UX/layout realmente distintos para el Panel de Ronaldo (/app, pt-BR), usando datos reales de ejemplo de docs/spreadsheet-analysis.md y docs/domain-specification.md (Casa Croissant, Setembro/2026 = 25h23 normais R$ 5.076,67 + 01h35 extras R$ 452,83 = R$ 5.529,50, parámetros R$ 200 / R$ 286 / R$ 330 con historial por vigencia, calculadora en vivo de franjas + almuerzo/cena + Cobrado / Sem Cobrança / Ausência, catálogo de máquinas y vista previa de Fechamento PDF)."
- S5: "HTML, CSS y JS liviano (sin instalar frameworks ni node_modules todavía, sin backend, sin sobreingeniería)"; "Verificá enlaces, sintaxis y que no haya errores de JS al servir prototypes/."
- S6: "Trabajá directo en main con commits atómicos convencionales (sin Co-Authored-By ni menciones de IA)." "Cuando termines quedate idle sin cerrar el panel."

- S7: "Contraste WCAG AA en site.css y app.css"; "Oscurecé esa tinta sobre #e86f1a a #08141f".
- S8: "Diferenciá de verdad la estructura/flujo de los 4 paneles en app-1 a app-4 (manteniendo app-calc.js y los IDs que testea ui.test.js)"; four September entries and layouts as quoted in L7.
- S9: "Hacé un commit atómico en main por esta mejora"; "corré de nuevo las 4 suites de node"; "De la verificación visual en navegador real con Chromium me encargo yo apenas termines."

## Tasks
- T1 [S1,S4,S5,S6] done — commits c9567ab and 5547d78; Chromium and interaction checks passed as reported by the user in L9.
- T2 [S2,S3,S5,S6] done — commit 3de4234; Chromium and image checks passed as reported by the user in L9.
- T3 [S1-S6] done — user reports Chromium desktop/mobile, console, interaction and detector checks passed; see L9.
- T4 [S7-S9] done — commit 5547d78; contrast and four distinct panel flows; four Node suites and HTTP checks passed.

## Log
L1: Che, bienvenido al proyecto RMA_Solucoes. Ya hice el commit inicial de documentación en main (b4c7a1d). Antes de escribir código de producción queremos mostrarle al cliente 4 diseños distintos para la web pública (/ en pt-BR) y 4 diseños distintos para el panel operativo de Ronaldo (/app en pt-BR), así elige con cuál avanzamos.

Primero leé PRODUCT.md, branding/README.md, docs/company-dossier.md, docs/domain-specification.md, docs/public-website-design.md y docs/architecture.md para respetar al 100% los datos reales y no inventar nada.

Planificá esto en odd/tasks/design-prototypes.md y armá todo dentro de prototypes/ usando HTML, CSS y JS liviano (sin instalar frameworks ni node_modules todavía, sin backend, sin sobreingeniería). Necesito:
1. Un hub navegador prototypes/index.html para comparar los 4 diseños de Web Pública y los 4 del Panel /app, con vista desktop y mobile.
2. prototypes/site-1.html a site-4.html: 4 conceptos visuales y estructurales realmente distintos para la web pública en portugués (pt-BR), usando branding/logo-concept-primary.png, branding/logo-concept-icon.png y dejando listas las rutas de las 4 imágenes de servicio en prototypes/assets/ (hero-industrial.png, mec-linha.png, camara-fria.png, eletrica-pneumatica.png, que ya estoy generando para vos). Todos deben incluir el catálogo de 4 pilares (CNAEs reales), sectores/equipos reales, Avulso vs Contrato, contacto completo ((41) 99776-0585, Fazendinha Curitiba, CNPJ 22.248.823/0001-73 desde 2015) y el preview interactivo del botón de chat inteligente (Assistente Técnico RMA · IA em breve -> WhatsApp) como está en docs/public-website-design.md. Cero testimonios falsos, cero clientes ficticios, cero precios públicos inventados.
3. prototypes/app-1.html a app-4.html: 4 enfoques de UX/layout realmente distintos para el Panel de Ronaldo (/app, pt-BR), usando datos reales de ejemplo de docs/spreadsheet-analysis.md y docs/domain-specification.md (Casa Croissant, Setembro/2026 = 25h23 normais R$ 5.076,67 + 01h35 extras R$ 452,83 = R$ 5.529,50, parámetros R$ 200 / R$ 286 / R$ 330 con historial por vigencia, calculadora en vivo de franjas + almuerzo/cena + Cobrado / Sem Cobrança / Ausência, catálogo de máquinas y vista previa de Fechamento PDF).

Trabajá directo en main con commits atómicos convencionales (sin Co-Authored-By ni menciones de IA). Verificá enlaces, sintaxis y que no haya errores de JS al servir prototypes/. Arrancá leyendo los docs, armando el ODD y construyendo primero prototypes/index.html + app-1 a app-4 mientras te dejo las 4 imágenes en prototypes/assets/. Cuando termines quedate idle sin cerrar el panel.

L2: The hub has an HTML structural check and Node syntax check, but no browser or end-to-end verification. Four user-provided service images appeared in prototypes/assets/. All four panel writers stopped without edits because their runtime denied required external skill reads; their continuations confirmed they cannot proceed. The context backstop requires delegation for the next multi-step unit. No framework or node_modules installed; no commits made. Public sites and final verification remain pending.

L3: Che, vi que tus subagentes gentle-ai-worker quedaron bloqueados porque su política de permisos les impide leer archivos de skills fuera del repo (private paths stay blocked), y vos mismo ya leíste toda la documentación local sin problemas.

No delegues estos HTML a subagentes externos: construilos vos directo y secuencialmente dentro de prototypes/ usando solo los docs del repo (PRODUCT.md, branding/README.md, docs/company-dossier.md, docs/domain-specification.md, docs/public-website-design.md, docs/spreadsheet-analysis.md). Ya tenés las 4 fotos listas en prototypes/assets/ (hero-industrial.png, mec-linha.png, camara-fria.png, eletrica-pneumatica.png).

Hacelo en dos entregas limpias sobre main:
1. Primero creá prototypes/app-1.html a app-4.html (4 layouts distintos en pt-BR con los datos reales de Casa Croissant / Setembro 2026 = 25h23 normais R$ 5.076,67 + 01h35 extras R$ 452,83 = R$ 5.529,50, parámetros R$ 200 / R$ 286 / R$ 330 con vigencia, calculadora en vivo de franjas + almuerzo/cena + Cobrado / Sem Cobrança / Ausência, máquinas y Fechamento PDF), verificá links/sintaxis/JS sin errores y hacé commit atómico junto con odd/tasks/design-prototypes.md y prototypes/index.html (sin Co-Authored-By ni menciones de IA).
2. Después creá prototypes/site-1.html a site-4.html (4 propuestas visuales realmente distintas en pt-BR usando las 4 fotos de prototypes/assets/ + logos de branding/ + botón interactivo de chat inteligente Assistente Técnico RMA · IA em breve -> WhatsApp, cero testimonios/clientes/precios inventados), verificá y hacé el segundo commit atómico en main.

Al cerrar T1-T3, actualizá odd/tasks/design-prototypes.md con los commits y evidencia, y quedate idle sin cerrar el panel.

L4: T1 panel files and shared calculator created. RED: node prototypes/app-calc.test.js initially failed because app-calc.js did not exist. GREEN: 7 calculator cases pass; app UI VM initialization/input/status/print checks pass; Node syntax checks pass; Python HTTP server checked HTML language, static links, anchors and assets for hub and four panels. First HTTP check produced server-side broken-pipe traces because response bodies were not consumed; repeated with fully consumed responses and passed cleanly. A real browser is not installed, so visual and browser-console verification remain pending; do not claim them as passed. Site links in the hub remain dependent on T2. No dependencies installed. Commit c9567ab; RDD assess medium, reviewDue false (under_budget); boundary remains b4c7a1d pending later assessment.

L5: T2 four public prototypes use the four provided images and both existing logo assets. RED: node prototypes/site.test.js failed before site.js existed. GREEN: chat open, WhatsApp triage and Escape focus pass in a JS VM; calculator, app UI and hub VM checks pass; node --check passes; local HTTP serving, pt-BR, links and anchors pass for all nine pages. Browser rendering, real browser console and outbound WhatsApp were not verified; no browser executable found. The four images are supplied assets, not independently verified photographs of the company. T1 and T2 remain pending real-browser verification. The second commit is 3de4234. Subsequently amended first commit to c9567ab (replacing f9359af) to add ephemeral editable rate versions and date-based selection; RED for ratesForDate before implementation, GREEN for historical/effective-date lookup and UI mock. RDD assessment for c9567ab: medium, reviewDue false (under_budget). No version is persisted.

L6: One Impeccable mechanical detector run returned exit 2 and warnings including low contrast in colored regions and colored shadows. Adjusted relevant text colors and neutralized shadows; detector was not rerun under its single-run instruction, and real-browser visual/contrast validation remains pending. Re-ran all four Node test scripts and JS syntax checks after the changes; passed. Second commit contains these corrections and this log entry.

L7: Che, revisé los dos commits (c9567ab y 3de4234) y corrí los tests más el detector visual. La base y los cálculos están impecables, y los 4 sitios públicos ya tienen buena variedad visual, pero encontré 3 puntos concretos para dejar esto redondo antes de cerrar:

1. Contraste WCAG AA en site.css y app.css: el detector marcó 4.4:1 en texto #152f43 / #102b3e sobre #e86f1a (en .button, .s3 .trust, .s2 .models, .s4 .hero y revisá también .v4 .intro en app.css). Oscurecé esa tinta sobre #e86f1a a #08141f (supera 5:1) para eliminar el aviso de contraste.
2. En app-1.html a app-4.html hoy los 4 HTML son casi el mismo esqueleto cambiando solo colores/orden CSS, y faltan los 4 lançamentos reales de setembro 2026 de Casa Croissant (que suman exacto R$ 5.529,50):
   - 02/09/2026 · 13:00-18:35 · 05h00 normais + 00h35 extras · R$ 1.166,83 — Rosca suporte Flow Pak e compra de parafusos mosca M6x10 To Go
   - 10/09/2026 · 09:00-14:00 · 05h00 normais · R$ 1.000,00 — Degelo câmara fria, troca do disjuntor resistências degelo
   - 15/09/2026 · 08:00-17:00 · 09h00 normais · R$ 1.800,00 — Laminadora, reforço formador To Go e cortina de ar câmara fria
   - 17/09/2026 · 11:37-19:00 · 06h23 normais + 01h00 extra · R$ 1.562,67 — Ajuste formador To Go, recuperado formador 340 e máquina Flow Pack
3. Diferenciá de verdad la estructura/flujo de los 4 paneles en app-1 a app-4 (manteniendo app-calc.js y los IDs que testea ui.test.js):
   - app-1: estilo planilha evoluída con la tabla de los 4 lançamentos de setembro protagonista arriba (con filtro simple por máquina/texto) y resumen + calculadora a la derecha.
   - app-2: estilo diário de campo mobile-first con el formulario de lançamento/simulador protagonista arriba y tarjetas tipo linha do tempo con las 4 visitas abajo.
   - app-3: estilo mesa de fechamento con KPIs financieros + vigencias arriba y la vista previa detallada de Medição Mensal PDF (con el desglose de los 4 días) bien protagonista.
   - app-4: estilo mapa de equipamentos con selector de cliente (Casa Croissant) y tarjetas agrupadas por máquina (Flowpack, Câmara Fria, Laminadora / Formadora To Go) vinculadas a sus visitas.

Hacé un commit atómico en main por esta mejora, actualizá los hashes reales en odd/tasks/design-prototypes.md (en L4 quedó f9359af viejo en lugar de c9567ab y agregá el de 3de4234 + este nuevo) y corré de nuevo las 4 suites de node. De la verificación visual en navegador real con Chromium me encargo yo apenas termines. Quedate idle sin cerrar el panel.

L8: RED: ui.test.js failed because the four documented visits were absent; filter test failed before app-filter.js existed. GREEN: app-calc.test.js, ui.test.js, hub.test.js and site.test.js passed, including visit content, preserved IDs, date-based rates, filter matching/reset, and existing interactions. All four app pages and local links returned HTTP 200 with unique IDs; all JS passed node --check. Contrast #08141f on #e86f1a calculates 5.95:1. At this point Chromium visual and browser console verification remained pending; L9 records the subsequent user-reported results. Improvement commit: 5547d78.

L9: User-reported verification: Chromium headless at 1440×900 desktop and 390×844 mobile across index.html, site-1..4.html and app-1..4.html; impeccable detect returned [] (zero findings), all images loaded, overflow=0, zero console/page errors, and live interactions passed for hub, chat → WhatsApp and Escape, #visit-filter, calculation with almoço and rate versioning. This is evidence reported by the user, not a rerun by the agent.

User request: Che, ya corrí yo la validación completa en Chromium headless (1440x900 desktop y 390x844 mobile) + impeccable detect sobre las 9 páginas (index.html, site-1..4.html y app-1..4.html): impeccable detect dio 0 hallazgos ([]), todas las imágenes cargaron, overflow=0, 0 errores de consola/página, y pasaron las interacciones en vivo de hub, chat->WhatsApp+Escape, filtro #visit-filter, cálculo con almoço y versionado de tarifas. Actualizá odd/tasks/design-prototypes.md marcando T1, T2 y T3 como done con esta evidencia y el hash 5547d78, hacé un commit atómico en main (sin Co-Authored-By) y quedate idle sin cerrar el panel.
