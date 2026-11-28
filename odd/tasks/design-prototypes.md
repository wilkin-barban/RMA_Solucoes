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

## Tasks
- T1 [S1,S4,S5,S6] in_progress — parent: build sequentially as requested after delegated attempts could not access skills; hub drafted; no panel files or commits yet.
- T2 [S2,S3,S5,S6] pending — parent: four public prototypes, test and commit.
- T3 [S1-S6] pending — parent: end-to-end verification, fixes and final evidence.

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

L4: T1 panel files and shared calculator created. RED: node prototypes/app-calc.test.js initially failed because app-calc.js did not exist. GREEN: 7 calculator cases pass; app UI VM initialization/input/status/print checks pass; Node syntax checks pass; Python HTTP server checked HTML language, static links, anchors and assets for hub and four panels. First HTTP check produced server-side broken-pipe traces because response bodies were not consumed; repeated with fully consumed responses and passed cleanly. A real browser is not installed, so visual and browser-console verification remain pending; do not claim them as passed. Site links in the hub remain dependent on T2. No dependencies installed.
