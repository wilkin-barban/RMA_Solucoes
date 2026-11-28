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

- S10: "Sumá las nuevas specs (`S10+`) y tareas (`T5+`) en `odd/tasks/design-prototypes.md` antes de editar código." "Agregá `<link rel="icon" href="../branding/logo-concept-icon.png" type="image/png">` en `index.html`, `site-1..4.html` y `app-1..4.html`".
- S11: "Descargá tipografías reales offline en `prototypes/assets/fonts/`"; "Si alguna fuente falla por red, no te trabes: usá fallback limpio sin bloquear el avance."
- S12: "Reglas de diseño que no podés violar"; exact rules and JS contracts in L10.
- S13: "Web Pública — 4 arquitecturas realmente diferentes (`site-1..4.html` + estilos dedicados/modulares)"; all four detailed architectures in L10.
- S14: "Painel `/app` — 4 Dashboards operativos con módulos bien definidos (`app-1..4.html`)"; all four detailed dashboards and required IDs/data in L10.
- S15: "Verificá que pasen `node prototypes/app-calc.test.js`, `node prototypes/ui.test.js`, `node prototypes/hub.test.js`, `node prototypes/site.test.js`, `node --check` de todos los JS, HTTP 200 de todos los archivos/assets/fonts" and the exact detector invocation in L10.
- S16: "trabajá directo y secuencialmente sobre el repo sin delegar a subagentes externos `gentle-ai-worker`"; "sin instalar `node_modules` ni frameworks y sin push"; "en `main` con commits atómicos convencionales sin `Co-Authored-By`".

- S17: "Bugs visuales y de contraste encontrados en las capturas"; preserve the concrete selectors and fixes in L15.
- S18: "Íconos SVG reales y distintos por módulo/servicio (no más copias idénticas)".
- S19: "Diferenciar de entrada (`above the fold`) los 4 Dashboards y las 4 Webs Públicas"; preserve all layouts and effects in L15.
- S20: "corré todas las suites de `node prototypes/*.test.js` y `node --check`, verificá HTTP 200"; "corré **una sola vez**" the detector; "después vuelvo a pasar Chromium real sobre todo."

- S21: "Wilkin ya eligió la dupla ganadora y pidió desechar el resto"; "Web pública: Opción 1 (`prototypes/site-1.html` — Catálogo Técnico Bento)"; "Panel `/app`: Opción 4 (`prototypes/app-4.html` — Central Noturna · Frota & Máquinas)"; "dejando únicamente esos dos prototipos elegidos, sin código muerto ni pruebas apuntando a archivos borrados"; remaining exact paths, checks and requirements in L21.

## Tasks
- T1 [S1,S4,S5,S6] done — commits c9567ab and 5547d78; Chromium and interaction checks passed as reported by the user in L9.
- T2 [S2,S3,S5,S6] done — commit 3de4234; Chromium and image checks passed as reported by the user in L9.
- T3 [S1-S6] done — user reports Chromium desktop/mobile, console, interaction and detector checks passed; see L9.
- T4 [S7-S9] done — commit 5547d78; contrast and four distinct panel flows; four Node suites and HTTP checks passed.

- T5 [S10,S11,S12,S16] done — parent: ODD, three offline font families, nine favicons and hub; commit 30d81cc.
- T6 [S12,S13,S16] done — parent: four distinct public concepts and effects; commit 53171c3.
- T7 [S12,S14,S16] done — parent: four dashboard compositions and effects; commit baa925c.
- T8 [S15,S16] done — user reports all six Node suites, Chromium desktop/mobile and detector [] on 8d0084f; see L15.

- T9 [S17,S18,S19] done — parent: corrected public site layouts, icons, motion and visual defects; commit 5aa3690; Chromium verification remains for the user.
- T10 [S17,S18,S19] done — parent: distinct dashboard entries, dark mode and functional tabs; commit d5a01e3; Chromium verification remains for the user.
- T11 [S20] done — user reports six Node suites, detector [] and Chromium desktop/mobile captures on 86b0629; see L19.
- T12 [S17-S20] done — parent: four small visual fixes; six Node suites, JS syntax and one detector pass succeeded; commit containing this entry.

- T13 [S21] done — parent: retained selected prototypes, cleaned hub/assets/styles/tests, documented decision and verified; commit containing this task entry.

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

L10: Che, Wilkin revisó las 8 propuestas en vivo en el navegador y nos dio feedback directo: hoy los 4 diseños del sitio público y los 4 de /app comparten casi la misma estructura/esqueleto (60 líneas en site.css y 88 en app.css) y parecen estar cambiando solo colores y orden. Quiere una mejora real con profundidad visual y estructural:

- Web pública (`site-1.html` a `site-4.html`): mucho mejor nivel visual, más dinamismo/efectos pensados con criterio (motion fluido, transiciones reales, galerías/tabs interactivos, spotlight/inclinación sutil, buen ritmo espacial y tipografías propias), y 4 propuestas verdaderamente distintas entre sí.
- Panel `/app` (`app-1.html` a `app-4.html`): tiene que sentirse como un **Dashboard** operativo real, con módulos bien definidos (Indicadores KPI con desglose visual de horas/montos, Registro/Lançamentos, Simulador en vivo, Parâmetros/Vigências, Catálogo de Máquinas y Medição Mensal / Prévia PDF), y cada una de las 4 propuestas con topología y flujo claramente diferentes.

Igual que en la ronda anterior, trabajá directo y secuencialmente sobre el repo sin delegar a subagentes externos `gentle-ai-worker` (tienen las rutas externas bloqueadas), sin instalar `node_modules` ni frameworks y sin push. Mantené el `pt-BR` natural en toda la UI, cero datos inventados (ni clientes ni testimonios ni tarifas públicas ficticias), y trabajá en `main` con commits atómicos convencionales sin `Co-Authored-By`.

Te paso las reglas técnicas y de diseño concretas para esta iteración:

1. **Planeamiento ODD y Assets Compartidos**
   - Sumá las nuevas specs (`S10+`) y tareas (`T5+`) en `odd/tasks/design-prototypes.md` antes de editar código.
   - Agregá `<link rel="icon" href="../branding/logo-concept-icon.png" type="image/png">` en `index.html`, `site-1..4.html` y `app-1..4.html` para evitar 404 de favicon.
   - Descargá tipografías reales offline en `prototypes/assets/fonts/` usando `/home/wilkin/.gemini/antigravity-cli/skills/impeccable/scripts/impeccable font-fetch "<Family>" --weights 400,600,700 --out prototypes/assets/fonts` (sugeridas: `Space Grotesk`, `Plus Jakarta Sans`, `Barlow Condensed`, `IBM Plex Sans`, `Syne`, `Outfit`, `JetBrains Mono` para datos/CNAE/código). Si alguna fuente falla por red, no te trabes: usá fallback limpio sin bloquear el avance.

2. **Reglas de diseño que no podés violar**
   - Prohibido poner kickers o eyebrows arriba de los `<h1>`/`<h2>` (ni numeraciones decorativas `01 / 02`, ni gradientes sobre texto, ni bordes de un solo lado en cajas redondeadas, ni emojis como íconos: usá SVG geométricos inline consistentes).
   - Contraste WCAG AA >= 4.5:1 siempre (sobre `#e86f1a` usá `#08141f`), `font-variant-numeric: tabular-nums` en montos, horas y fechas, focus visible claro (`:focus-visible`), scrollbars/selección sutiles desde la paleta y cero scroll horizontal en `1440px` y `390px`.
   - Motion con propósito (`cubic-bezier(0.16, 1, 0.3, 1)`): el contenido arranca visible si JS falla; en `:hover` no muevas el contorno exterior de la tarjeta bajo el mouse (animá un hijo o imagen interna con `overflow: hidden`); incluí `@media (prefers-reduced-motion: reduce)`.
   - Mantené los archivos JS testeados por Node limpios: dejá `site.js`, `app-calc.js`, `app.js` y `app-filter.js` con sus contratos/mocks actuales (para que `site.test.js`, `app-calc.test.js`, `ui.test.js` y `hub.test.js` sigan pasando) y poné los efectos nuevos e interacciones de dashboard en `prototypes/site-effects.js` y `prototypes/app-dashboard.js`.

3. **Web Pública — 4 arquitecturas realmente diferentes (`site-1..4.html` + estilos dedicados/modulares)**
   - **Proposta 01 (`site-1.html`) — Catálogo Técnico Bento:** Barra superior limpia translúcida, Hero split asimétrico de 12 columnas con visor enmarcado de `hero-industrial.png` + tarjeta técnica flotante con inclinación 3D sutil controlada al puntero (`--rx/--ry`), sección Serviços en **mosaico Bento asimétrico (`2+1+1`)** con íconos SVG técnicos, **galería interactiva por pestañas** para setores/equipamentos (`mec-linha.png`, `camara-fria.png`, `eletrica-pneumatica.png`) con transición suave, barra de progreso de scroll superior y asegurá que el `#chat-launcher` no pise nada en `1440x900`.
   - **Proposta 02 (`site-2.html`) — Editorial Industrial / Galería Acordeão:** Display condensado (`Barlow Condensed`) con Hero editorial en luz de taller, **galería acordeón horizontal interactiva** con las 3 fotos de equipamentos (hover/click expande el panel suavemente revelando detalle), Servicios como **índice técnico de 2 columnas con título sticky a la izquierda y filas interactivas con líneas divisorias** (sin grillas iguales de tarjetas) y tabla comparativa *Avulso vs Contrato*.
   - **Proposta 03 (`site-3.html`) — Frente de Fábrica Escura:** Hero full-bleed oscuro cinemático sobre `hero-industrial.png` con **spotlight radial sutil que sigue al mouse** + acceso rápido a WhatsApp visible sin scrollear, header sticky oscuro, **Palco de Mídia interactivo** donde el selector lateral cambia la imagen principal grande del setor, y pestañas/switch segmentado en Serviços antes del bloque de alto contraste *Avulso vs Contrato*.
   - **Proposta 04 (`site-4.html`) — Linha Direta Curitiba (Triagem no Hero):** Split asimétrico Steel Navy + Safety Amber que pone un **módulo interactivo de triagem rápida directo en el Hero** (mismo armado hacia WhatsApp sin romper `#chat-form` flotante), bloques escalonados de capacidades con zoom suave dentro del marco al hacer hover, **tira interactiva de cidades/regiões** (Fazendinha, CIC, Araucária, São José dos Pinhais) y botón de copiar telefone/CNPJ con confirmación visual.

4. **Painel `/app` — 4 Dashboards operativos con módulos bien definidos (`app-1..4.html`)**
   - Conservá todos los IDs y datos exigidos por `ui.test.js` (`02/09/2026`, `10/09/2026`, `15/09/2026`, `17/09/2026`, `1.166,83`, `1.000,00`, `1.800,00`, `1.562,67`, `#calculator`, `#result`, `#rate-history`, `#save-version`, `#visit-filter`, `<table id="visit-table">`, `.timeline`, `Medição Mensal`, `#client-selector`) y sumá en todos chips de estado claros (`Cobrado`, `Sem Cobrança`, `Ausência`), encabezado por módulo con ícono SVG y **visualización proporcional CSS/SVG de Setembro 2026** (`25h23` normais `91,8%` R$ 5.076,67 vs `01h35` extras `8,2%` R$ 452,83 = R$ 5.529,50):
     - **Dashboard 01 (`app-1.html`) — Cockpit Executivo:** Sidebar izquierda fija (`#0F2942`) con módulos agrupados + topbar del cliente/período + tira de 4 módulos KPI + módulo Lançamentos (`#visit-filter` + `#visit-table`) a la izquierda y módulo Simulador/Vigência a la derecha + dock inferior de 3 módulos (*Parâmetros*, *Equipamentos*, *Prévia PDF*).
     - **Dashboard 02 (`app-2.html`) — Painel de Campo (Top Tabs + Bancada):** Sin sidebar; topbar horizontal con jump-tabs de módulos y gráfico de barras horizontales por cada visita de setembro, columna izquierda sticky dedicada al **Módulo Simulador/Lançamento** + *Vigência*, columna derecha con KPIs + **Módulo Diário (`<ol class="timeline">`)** con nodos de línea de tiempo y módulos de *Equipamentos* y *Fechamento*.
     - **Dashboard 03 (`app-3.html`) — Estação Financeira & Fechamento:** Cinta de telemetría superior + selector de vista por tabs en el workspace (manteniendo el DOM accesible), banda financiera superior con **gráfico donut SVG de horas/valores** + *Resumo do Período* + *Vigência R$ 200/286/330*, **hoja A4 protagonizando o Módulo Medição Mensal (`#fechamento`)** con desglose completo y botón `[data-print]`, y fila operativa inferior (*Simulador* + *Máquinas*).
     - **Dashboard 04 (`app-4.html`) — Central Noturna · Frota & Máquinas:** Rail compacto lateral de íconos en modo oscuro industrial (`#0C1821`) + toolbar con `#client-selector` (`Casa Croissant`) + 4 KPIs oscuros + **Módulo Mapa de Frota (`#maquinas`)** con tarjetas de máquinas interactivas (`Flowpack`, `Câmara Fria`, `Laminadora / Formadora To Go` mostrando sus visitas/montos y filtro por máquina) + grid inferior con Simulador noturno y Fechamento.

5. **Entrega y verificación**
   - Pulí también `index.html` si hace falta (ej. resumen corto del concepto elegido al cambiar tabs, manteniendo intactos los IDs de `hub.test.js`).
   - Hacé commits atómicos convencionales y acotados en `main` (separando por frente: por ej. fonts/ODD/hub, Web Pública, Dashboards `/app`).
   - Verificá que pasen `node prototypes/app-calc.test.js`, `node prototypes/ui.test.js`, `node prototypes/hub.test.js`, `node prototypes/site.test.js`, `node --check` de todos los JS, HTTP 200 de todos los archivos/assets/fonts y al terminar corré una vez `/home/wilkin/.gemini/antigravity-cli/skills/impeccable/scripts/impeccable detect --json prototypes/index.html prototypes/site-*.html prototypes/app-*.html` corrigiendo cualquier hallazgo.
   - Actualizá `odd/tasks/design-prototypes.md` con los commits reales y resultados de tests/detector, y quedate `idle` sin cerrar el panel.

L11: RED: redesign.test.js failed on missing hub favicon. GREEN: all nine favicon links pass, and the existing four Node suites pass. Font-fetch downloaded Barlow Condensed (400/600/700), Plus Jakarta Sans and IBM Plex Sans into prototypes/assets/fonts; these are offline assets. User's 91.8% / 8.2% figures match monetary shares, not hour shares; label them as values, not time. Commit 30d81cc.

L12: Public concepts implemented with separate site-effects.js and site-variants.css. RED: redesign.test.js failed on missing architecture markers. GREEN: redesign.test.js, site.test.js, hub.test.js and site-effects.js syntax pass. Commit 53171c3. Detailed interaction, HTTP and detector checks remain for T8; no real browser result is claimed.

L13: Dashboard concepts implemented with separate app-dashboard.js and app-dashboards.css. RED: redesign.test.js failed on missing cockpit markers. GREEN: redesign.test.js, app-calc.test.js, ui.test.js, hub.test.js, site.test.js and JS syntax checks pass. Values 91.8% and 8.2% explicitly describe monetary shares. Commit baa925c.

L14: All four requested Node suites, redesign.test.js and effects.test.js passed; effects tests cover gallery selection and fleet filtering. node --check passed for all JavaScript. Nine pages passed HTTP link, anchor, unique-ID and nesting checks; 42 prototype/branding files returned HTTP 200 including all fonts. The one authorized detector invocation exited 2 with 11 findings: nine overused-font warnings, one site-3 low-contrast warning and one site-4 typography-hierarchy warning. Changed primary faces to IBM Plex Sans, added site-3 foreground colors on light surfaces and explicit site-4 heading sizes, then reran Node checks successfully. The detector was not run again because the user explicitly requested one invocation; therefore resolution of its findings is not verified. No browser executable was available for visual, overflow, motion or console verification. T8 remains blocked on this missing proof; the earlier L9 browser evidence applies to the previous version only.

L15: User reports on 8d0084f: six Node suites pass, impeccable detect [], and full Chromium screenshots at 1440x900 and 390x844; these are user-reported, not agent-observed. New review requests: fix app-4 dark summary/rates/inputs, site-3 initial hidden parts, dark-header logo lockup, site-1 bento gaps, app-1 table and date/button sizing, app-3 machines full width; distinct semantic icons on site-1 and app modules; individually redesign dashboard first view as cockpit, field simulator, financial focus tabs, and fleet toolbar/map; Swiss editorial site-2 hero and image in site-4 hero; intersection motion, gallery crossfade, chat transitions and real credentials; run all Node suites, syntax, HTTP and exactly one detector invocation; user will run Chromium afterwards. Full details are the current user request in the conversation.

L16: Public-site RED: redesign.test.js failed because site-3's initial parts panel was not hidden. GREEN: redesign, effects and site suites and site-effects.js syntax pass after changes. Commit 5aa3690. Real-browser rendering remains assigned to the user; the one detector run is reserved for final verification.

L17: Dashboard focus RED: effects.test.js failed because focus tabs had no handlers. GREEN: focus toggles PDF, simulator and all modules correctly in a VM; all six Node suites and node --check pass; nine HTML files have valid checked nesting, unique IDs and local anchors. Commit d5a01e3. Chromium rendering remains for the user.

L18: All six Node suites and node --check passed; HTTP 200 for 42 prototype/branding files, and nine HTML pages passed unique-ID, nesting and anchor checks. The one authorized detector invocation exited 2 with one warning: app-4 flat type hierarchy (body 16px, h2 19.5px, h1 20px). Increased the toolbar h1 to 1.7rem and reran the Node suites and JS syntax checks successfully. Detector resolution was unverified at this point; L19 records subsequent user-reported verification. Type-hierarchy correction commit: 86b0629.

L19: User reports six Node suites, impeccable detect [] and Chromium captures at 1440x900 and 390x844 on 86b0629. User requests: "white-space: nowrap" for first five visit-table columns on desktop; prevent the app-2 KPI value wrapping; flex-wrap the date/button version row in app-1 and app-2; align site-1 Bento SVGs with maintenance, refrigeration, electrical and parts. Run six Node suites, node --check and one detector pass; one atomic commit on main; user will review visual result. These results were reported by the user, not rerun by the agent.

L20: RED: redesign.test.js failed on the incorrectly mapped maintenance icon. GREEN: all six prototypes/*.test.js suites passed, as did node --check for all JS and git diff --check. The single requested impeccable detect invocation returned [] with exit 0. Chromium visual rendering for this revision was not rerun by the agent.

L21: Che, Wilkin ya eligió la dupla ganadora y pidió desechar el resto:
- **Web pública:** Opción 1 (`prototypes/site-1.html` — Catálogo Técnico Bento).
- **Panel `/app`:** Opción 4 (`prototypes/app-4.html` — Central Noturna · Frota & Máquinas).

Necesito que limpies el repositorio dejando únicamente esos dos prototipos elegidos, sin código muerto ni pruebas apuntando a archivos borrados, y registres la decisión tomada (aún sin implementar código de producción `packages/*` ni hacer push):

1. **Plan ODD primero:**
   - Agregá `S21` y `T13` en `odd/tasks/design-prototypes.md` antes de borrar archivos.

2. **Desechar prototipos, fuentes y código muerto de las opciones descartadas:**
   - Borrá `prototypes/site-2.html`, `prototypes/site-3.html`, `prototypes/site-4.html`, `prototypes/app-1.html`, `prototypes/app-2.html`, `prototypes/app-3.html` y `prototypes/app-filter.js`.
   - Limpiá `prototypes/assets/fonts/` y `prototypes/fonts.css` dejando solo las fuentes realmente usadas por `index.html`, `site-1.html` y `app-4.html` (`ibm-plex-sans-*`), eliminando `barlow-condensed-*` y `plus-jakarta-sans-*`.
   - Limpiá de `prototypes/site.css`, `prototypes/site-variants.css` y `prototypes/site-effects.js` las reglas y handlers que pertenecían solo a `s2`, `s3` y `s4` (acordeón, spotlight, service-switch, triage del hero, region-strip, copy-contact, editorial-band), preservando todo lo de `site-1.html` (scroll-progress, tilt-card, bento-grid, gallery-tabs con crossfade, credential-strip, chat drawer con `@starting-style`, `IntersectionObserver`, `prefers-reduced-motion`).
   - Limpiá de `prototypes/app.css`, `prototypes/app-dashboards.css` y `prototypes/app-dashboard.js` lo que pertenecía solo a `v1`, `v2` y `v3` (`cockpit-nav`, `field-bars`, `finance-donut`, `financial-top`, `timeline`, `bottom-dock`, `data-dashboard-target`, `data-dashboard-view`, `version-row` de `v1/v2` si no la usa `v4` — chequeá cómo renderiza `.v4 #save-version` y si `.version-row` ayuda en `v4` mantenela limpia), preservando 100% la `Central noturna` de `app-4.html` y `#calculator` + `[data-fleet-filter]` + modo oscuro completo.

3. **Actualizar `prototypes/index.html` para la dupla elegida:**
   - Hoy `index.html` apunta por defecto a `app-1.html` y muestra botones `01–04`. Cambialo a un visor limpio de los **2 prototipos aprobados**: botón `Site público` -> `site-1.html` y botón `Painel /app` -> `app-4.html`, manteniendo el selector `Desktop` / `Celular` y el botón `Abrir proposta em nova aba ↗` (en `pt-BR`). Eliminá los botones de `Proposta 01–04` que apuntarían a archivos borrados.

4. **Actualizar suites de test y documentar la elección:**
   - Actualizá `prototypes/hub.test.js`, `prototypes/ui.test.js`, `prototypes/redesign.test.js` y `prototypes/effects.test.js` para probar únicamente `index.html`, `site-1.html`, `app-4.html`, `site.js`, `site-effects.js`, `app-calc.js`, `app.js` y `app-dashboard.js` (e incluí verificación de que los 6 HTML descartados + `app-filter.js` no existen más). Mantené `prototypes/app-calc.test.js` y `prototypes/site.test.js` pasando intactos.
   - Documentá la decisión elegida en `docs/public-website-design.md` (nota breve confirmando Opción 1 para `/` y Opción 4 para `/app`, sin inventar features) y creá `DESIGN.md` en la raíz con el sistema visual confirmado para ambas superficies en inglés neutro (paleta `#0F2942`, `#E86F1A`, `#F8FAFC` + oscuro `#0C1821` / `#17323E` para `/app`, `IBM Plex Sans`, reglas de `tabular-nums`, Bento `/` + Central Noturna `/app`).

5. **Verificación y cierre:**
   - Verificá que pasen todas las suites `node prototypes/*.test.js`, `node --check` sobre todos los `.js`, HTTP 200 al servir `prototypes/` sin ningún 404 ni enlace roto, y corré **una sola vez** `/home/wilkin/.gemini/antigravity-cli/skills/impeccable/scripts/impeccable detect --json prototypes/index.html prototypes/site-1.html prototypes/app-4.html` corrigiendo cualquier hallazgo si tocás HTML/CSS.
   - Hacé commits atómicos convencionales en `main` sin `Co-Authored-By`, actualizá `odd/tasks/design-prototypes.md` con hashes y evidencia y quedate `idle` sin cerrar el panel.

L22: RED: updated hub.test.js failed while discarded option controls remained; redesign.test.js failed while discarded HTML files remained. GREEN: six Node suites passed, including selected hub transitions, fleet filtering, calculator, chat, gallery, icon mapping and discarded-file absence; original app-calc.test.js and site.test.js are unchanged. node --check passed for all JS. HTTP 200: 27 local files and 54 file/link/font checks; three pages passed local link, anchor and unique-ID checks. The single requested detector invocation returned [] with exit 0; afterward, the unused cockpit-kpis class was removed from app-4.html without another detector run. No Chromium visual run was performed for this cleanup; the existing validation pertains to earlier candidates. The T13 commit contains this entry; its hash can be read from Git after commit.
