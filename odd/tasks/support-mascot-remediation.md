# Remediación de Soporte y mascota — Central Noturna

Plan derivado de la auditoría R8 entregada el 2026-12-11 sobre `origin/main@59fb1ce`, revisada contra
`f80e74d` (PR #19 no cambia los hallazgos centrales). Base de trabajo: `f80e74d`. Rama:
`feat/support-remediation`. Nada de esto se publica ni despliega sin pedido explícito.

## Specs

- S1 (I3). La mascota responde en local, en pt-BR y sin IA, las preguntas de cálculo que hoy no cubre:
  qué son las bandas Normal/Extra/Especial; cómo se descuentan almuerzo y cena; cómo se parte una visita
  nocturna por día calendario; qué cambia un feriado activo; cómo funciona el abono (visitas incluidas,
  excedentes y posiciones); qué es una vigência y cómo cambia el precio; por qué el total del mes no
  coincide con la suma de visitas (piezas); vigência de tarifa frente a vencimiento de la factura. Cada
  respuesta es una regla verificada en el código actual, no una invención, y ninguna ejecuta acciones.
- S2 (I4). Una respuesta válida y segura corta no se descarta: "Abra o PDF A4." debe aceptarse. El filtro
  sigue rechazando respuestas en castellano o inglés, enlaces, HTML y caracteres de control. No se envía
  nada nuevo al proveedor: sigue recibiendo solo el tema y el hecho catalogados.
- S3 (P1, P2). Todo control marcado del catálogo se resuelve unívocamente en su módulo renderizado; las
  filas repetidas se desambiguan por la fila activa y ningún control señalable queda `ambiguous` por
  falta de marcado. Renombrar un botón sin actualizar el catálogo rompe la suite.
- S3b (decisión del dueño). Un test de navegador real (Playwright, dependencia de desarrollo) verifica el
  apuntado sobre el panel renderizado: objetivo visible, no ocluido, y el dedo apoyado en el control.
- S4 (I5). "¿Por qué esta visita dio R$ X?" responde en local con los componentes del cálculo ya
  congelado del mes autorizado (minutos por banda, tarifa aplicada, piezas), sin IA y sin escribir.
- S5 (P4, P5). Un objetivo que aparece después de un fetch se destaca igual (ventana de aparición
  configurable, reintento); un `aria-modal="true"` que no corresponde a un modal real no aborta el
  destacado.
- S6 (B1, B2, B3). La documentación declara el estado real de producción (DeepSeek activo con
  `deepseek-flash`), el módulo se llama **Suporte** en el panel pt-BR de forma consistente, y el ejemplo
  del documento está en pt-BR.
- S6b (D2). Los textos de recordatorio y los tokens de prueba (OK/AZUL) se derivan de una sola constante
  por área, sin copias a mano que puedan divergir.
- S7 (D3). Ningún test de Soporte compara regex contra el código fuente como única prueba de un
  comportamiento; los pins estructurales se sustituyen por assertions sobre el efecto observable.
- S8 (invariantes, de la auditoría §4). Se conserva: el apuntado con sus cuatro rechazos independientes
  (pantalla, oculto/modal, ambigüedad, oclusión), nunca click, nunca mutación de datos, el proveedor sin
  texto libre, nombres, identificadores ni registros, y los 45 tests de Soporte en verde.

## Tasks

- T1 | S1 | Pack de cálculo en la base local de Soporte | inline | commit: ver L6
- T2 | S6 | Estado real en la documentación y nombre unificado del módulo | inline | commit: ver L7
- T3 | S3 | Test de resolución sobre módulos renderizados (incremento 1: `entries`) | worker | commit: ver L12
- T3b | S3b | Arpón de apuntado en navegador real con Playwright | worker + inline | commit: ver L23
- T4 | S5 | Ventana de aparición y detección de modal real | inline | commit: ver L9
- T5 | S2 | **Revertido por decisión del dueño**: el chat no usa el texto del modelo | inline | commit: ver L17
- T6 | S4 | Componentes del cálculo de una visita | worker + inline | commit: ver L11
- T7 | S7 | Sustituir pins estructurales por comportamiento | worker + inline | **comprobado por comportamiento**: 32 pins sustituidos (chat, asistente DeepSeek, recordatorio, nombrado, gestos del launcher, shell de `App` y movimiento reducido). Verificación por mutación **pendiente** por OOM del host: no es un RED de TDD ni invalida la cobertura, que está en verde. Ver L31–L34
- T8 | S6b | Una sola fuente para recordatorios y tokens de prueba | inline | commit: ver L24
- T9 | S8 | Suite completa, build, OpenAPI y evidencia | inline | **comprobado y entregado**: `npm run check` 978/978 (build Astro + `check:openapi`), `test:e2e` 3/3; commit `8f5c502`, merge a `main` y deploy `20261212T004359Z`. Ver L35–L36

## Log

- L1. Pedido del dueño, literal: "vamos a planificar la remediacion para cubrir todos los hallazgos que
  encontraste y mejorar mi mascota, puedes comenzar".
- L2. Decisiones del dueño (cuestionario de 4 preguntas), literales: (1) inteligencia → "Ampliar catálogo
  y consultas locales (recomendado)"; (2) precisión → "Además, navegador real con Playwright";
  (3) alcance → "Todos los slices, en el orden propuesto"; (4) DeepSeek en producción → "Dejarlo activo
  como está".
- L3. Evidencia de la auditoría: informe entregado el 2026-12-11 con 13 hallazgos (I1–I5, P1–P5, B1–B3,
  D2–D3) sobre `origin/main@59fb1ce`, 45/45 tests de Soporte verdes, y verificación de producción
  (imagen `20261211T004431Z`, `support_provider.enabled=1`, modelo `deepseek-flash`). Revisado contra
  `f80e74d`: `safeConversationMessages` sigue sin incluir el texto del operador y
  `usableConversationAnswer` sigue exigiendo dos marcadores pt-BR, así que I1 e I4 permanecen.
- L4. Consecuencia de la decisión 1: el modelo **no** recibe texto del operador. S2 queda reducida a
  aceptar respuestas cortas seguras; cualquier cambio de esa frontera exige una decisión nueva del dueño.
- L5. Consecuencia de la decisión 4: DeepSeek sigue activo en producción durante la remediación. La
  documentación se corrige (T2) para que no afirme lo contrario.

- L6. T1. Ocho entradas nuevas en `support-business.js` y sus reglas de enrutado, todas derivadas del
  código real del motor (`packages/contracts/src/hours.ts`, `services/calculation.js`): sábado entero es
  Extra en cualquier horario; domingo y feriado activo son Especial todo el día; el almuerzo se descuenta
  primero de los minutos Normales y la cena de los Extras, con respaldo en minutos no útiles si el día no
  tuvo minutos de esa banda; una visita que cruza la medianoche se clasifica día por día pero se tarifa
  con la vigencia de su fecha de inicio; el abono incluye por orden de mes entre visitas con cobro y una
  visita sin cobro no consume posición; cada visita se redondea una vez (medio centavo hacia arriba) y las
  bandas una vez por mes, por eso la suma de bandas puede diferir unos centavos del total; el total del
  mes suma visitas, piezas y mensalidad o abono; y sin vigencia que cubra la fecha el cálculo se rechaza.
  Las ocho reglas se evaluaron **sin** el gate `general` (que exige fórmulas como «como funciona»), porque
  una pregunta de cálculo puede empezar con «como o painel decide»; para no dejar muerta la entrada
  `holiday-policy`, el lado de cálculo exige un marcador explícito (cálculo, valor, especial, clasific,
  muda) y el lado operativo conserva su regla. RED: las ocho devolvían `null`; GREEN: 4/4 en el archivo y
  64/64 en el conjunto de Soporte (backend + web).

- L7. T2. `odd/tasks/support-mascot.md` gana L18: producción tiene `support_provider.enabled=1` con
  `deepseek-flash` y la imagen `20261211T004431Z` sirve Suporte, así que la afirmación de L12 («DeepSeek
  ficou desativado em produção») ya no vale; el dueño decidió mantenerlo activo durante la remediación.
  El módulo pasa a llamarse **Suporte** en los tres puntos visibles (`App.jsx` rail, `Support.jsx`
  cabecera, `panelLabels`), en la línea de guía del backend y en `docs/support-module.md`; los alias del
  catálogo conservan «soporte» para que una pregunta en español siga resolviendo. El ejemplo del
  documento pasa a pt-BR («Como tiro o PDF?»). Dos pins que afirmaban la forma anterior se actualizaron
  (`support.test.mjs` para la etiqueta, `support-conversation.test.mjs` para la línea de guía enviada al
  modelo). El roteiro R8 queda con su redacción original por ser artefacto datado de auditoría. 64/64 en
  el conjunto de Soporte.

- L8. T5. `usableConversationAnswer` exigía dos marcadores pt-BR distintos, así que una respuesta
  correcta como "Abra o PDF A4." se descartaba y el operario recibía el párrafo local. Ahora basta uno,
  más la exigencia de al menos una letra; siguen intactas las guardas de longitud (1000), enlaces,
  HTML, caracteres de control y las palabras que delatan castellano o inglés. Comprobado a mano:
  "Abra o PDF A4." y "Clique em Abrir PDF A4." pasan; "Abre el PDF del cierre." y "Open the PDF." no.
  No se envía nada nuevo al proveedor (decisión 1 del dueño: la frontera de privacidad no se mueve).
  **Corregido tras la revisión nativa (R2-001, R3-001):** contar marcadores no distingue idiomas, porque
  «abra» existe en los dos; «Abra el documento.» pasaba con un solo marcador. La guarda ya no cuenta:
  rechaza cuando aparece una palabra que solo existe en castellano (el, los, las, del, es, con, cuando…)
  o una señal inglesa, y acepta si el texto trae letras que solo el portugués usa (ã, õ, ç, á, ê…) o al
  menos un marcador pt-BR. Los cuatro casos compartidos quedaron como pins.
  7/7 en el archivo y 65/65 en el conjunto de Soporte.

- L9. T4. Dos correcciones en el destacado: `blocked()` abortaba con solo existir cualquier nodo
  `aria-modal="true"` en el documento, incluso oculto; ahora `modalOpen(doc)` exige que el nodo esté
  renderizado (rects) y fuera de un subárbol oculto/inerte. Y la ventana de aparición pasa de 1,6 s a
  `GUIDE_APPEAR_WINDOW_MS = 4000`, porque una lista que llega por fetch puede tardar más que lo que el
  botón tarda en pintarse; el reintento sigue cada 100 ms. Ambas cosas quedan como funciones
  exportadas y pinadas en `support-assistance.test.mjs` (4/4), con el caso "declarado pero no
  renderizado" explícito. 66/66 en el conjunto de Soporte.

- L10. T3, reencuadre tras un primer intento fallido. La primera delegación cubría los nueve módulos
  renderizados y volvió sin producir archivo: demasiada superficie para un solo turno. Se reduce a
  `entries` (Lançamentos) como plantilla — dos visitas con fila repetida y una pieza con foto — y cada
  módulo restante será un incremento posterior sobre el mismo arnés, copiado de `entry-amount.test.mjs`.
  También se corrige el alcance del hallazgo P2: en las listas donde cada fila lleva la misma acción y
  no existe concepto de «fila seleccionada» (Histórico, Lixeira, vigências, feriados, notificaciones)
  `ambiguous` es el comportamiento correcto, no un defecto; el defecto real es que un control que sí
  está seleccionado no se resuelva, y eso es lo que el test tiene que distinguir declarando cada caso.

- L11. T6 (S4). `visitBreakdown` en `support-operational.js` valida alcance por JOIN (cliente, contrato, mes,
  visita), usa el `snapshot_json` cuando el mes salió de DRAFT y si no llama a `calculateEntry`; devuelve
  minutos por banda, tarifa, vigencia aplicada (`effectiveFrom`), `included`, `holiday` y piezas con costo.
  La ruta sirve la operación antes del proveedor, con `source:'panel'`; sin visita seleccionada responde
  local pidiendo seleccionar. En la web el bloque se extrajo a `VisitBreakdown` (exportado, con `brl()` del
  panel en vez de formato duplicado) y se probó renderizándolo: bandas, valor, vigencia, abono, feriado y
  piezas, sin markup inyectado. Integración de ruta: respuesta `panel` con `amountCents` 80000 y minutos
  `{240,0,0,240}`, **cero llamadas al proveedor**, base byte-idéntica, alcance de otro cliente rechazado
  sin filtrar el nombre de la pieza, y sin visita un pedido de selección. Tres intentos de fixture
  fallaron hasta dar con el contrato real (`client_uuid`, `updated_at`, trigger `parts_client_mismatch`
  que exige una máquina del mismo cliente, y `operationQuery` exigiendo UUIDs). 14/14 en `support.test.mjs`.
- L12. T3 (S3), incremento 1. El test renderiza `Entries` con dos visitas, una pieza con foto y el
  marcado de fila activa, y resuelve **todos** los ids del catálogo que aplican: 14 `ready`, 1
  `ambiguous` (`entries-remove`, destructivo repetido sin selección que lo desambigüe) y 52 `missing`,
  cada uno con el estado que lo expondría. La tabla es exhaustiva en ambos sentidos: falla si el catálogo
  trae un id sin declarar y si declara un id que ya no existe. **Límite declarado:** el montaje es el
  módulo aislado, así que la navegación, el cromo de la app, el login y los controles de la mascota se
  declaran `missing`; renombrar un control global todavía no lo detecta este test. Siguiente incremento:
  montar el shell real (`App` autenticado) para cubrir ese cromo, sin reinterpretar la ausencia en el
  montaje aislado como comportamiento de producción.

- L13. Estado tras `cc4467c`: suite completa **969/969** con build (Astro incluido) y `check:openapi`.
  Cerrados en este tramo: S1, S6, S5, S2, S4 y S3 (incremento 1). Pendientes: S3b (Playwright, decisión
  del dueño), S7 (sustituir pins estructurales), S6b (fuente única de recordatorios y tokens) y S8
  (verificación final). Frontera de slice: la rama llega a **631 líneas autoradas en 9 commits**, por
  encima de la guía de ~400; la unidad se mantiene deliberadamente junta porque los siete hallazgos se
  pidieron y verificaron como una sola ronda, y los commits separan backend, panel y documentación.

- L14. Revisión nativa de este tramo: lineage `review-0753465d48f5f16d`, consentimiento concedido por el
  dueño, cuatro lentes. Los revisores señalaron dos CRITICAL sobre mi propia relajación de S2 («Abra el
  documento.» pasaba con un solo marcador compartido). Corregí con evidencia léxica y el **validador
  dirigido rechazó la corrección** por dos motivos: el criterio original seguía sin cumplirse («Abra la
  puerta.», porque faltaban `la`, `una`, `un`, `y`, `al`) y una regresión nombrada `CV-001` por la palabra
  `quando`. Verifiqué `CV-001`: **no se reproduce** — mi lista incluía `cuando`, no `quando`, y «Use seu
  painel quando precisar.» se acepta. El proveedor escaló a `escalated` con acción `stop`
  (`native_stop_required`), así que esta línea no se continúa ni se reintenta; una nueva revisión requiere
  un START nuevo con consentimiento del dueño.
  Correcciones aplicadas después del rechazo: lista de artículos y partículas que el portugués no usa
  (`la`, `una`, `un`, `unos`, `unas`, `al`, `y`) más pins de los casos; marcadores pt añadidos (`veja`,
  `hora`, `valor`, `visita`, `total`, `abrir`…) para no perder respuestas válidas sin acentos; una visita
  sin vigencia ahora responde con guía en vez de propagar el error del motor (R4-001); `modalOpen()` mira
  también `visibility`, `opacity` y `display`, porque un modal oculto por CSS conserva rectángulos
  (R3-002), con test de los cuatro casos. Suite completa **970/970** con build y `check:openapi`.
  Pendientes registrados de la revisión: `R2-002` (la regla de «centavos» gana a la consulta de una visita
  cuando la pregunta menciona centavos) y `R3-003` (el camino del mes congelado todavía no tiene test
  propio: hay que congelar un mes, cambiar tarifa o piezas vivas y comprobar que la proyección sigue
  devolviendo el snapshot).

- L15. Los dos pendientes que nombró la revisión quedan cerrados con test propio. **R2-002**: la consulta
  de una visita concreta gana a la regla del redondeo, porque la referencia deíctica al registro («esta
  visita», «deste atendimento») separa una consulta de datos de una regla general; «por que o valor da
  visita tem centavos?» sigue recibiendo la explicación de redondeo. **R3-003**: el test congela un mes
  (snapshot real creado por el producto y transición a SENT), después sube la tarifa viva a 999,00/h y
  agrega una pieza posterior, y comprueba que la proyección sigue devolviendo el importe congelado
  (R$ 800,00), la tarifa congelada (200,00/h), las piezas del snapshot (ninguna) y cero llamadas al
  proveedor. Suite completa **972/972** con build y `check:openapi`.

- L16. Segunda revisión nativa del candidato completo: lineage `review-d564bc791e92a24b`, consentimiento
  del dueño, cuatro lentes, refuter. Resultado: **escalada** (`escalated`), no aprobada. El refuter
  **corroboró R2-001** con un caso que mi guarda no cubría: «Abra sesión.» pasaba, porque mi lista de
  letras exclusivas del portugués incluía `á é í ó ú`, que el castellano también usa. La causa R3-001
  quedó con causalidad desconocida, y el proveedor cerró la línea con acción de mantenedor (informativa,
  sin corrección posible dentro de esa autoridad).
  Corrección de raíz aplicada después: la aceptación ya no depende de marcadores compartidos ni de
  vocales acentuadas. Solo se acepta una respuesta que traiga letras que el castellano no escribe
  (ã õ ç â ê ô) o una palabra que existe únicamente en portugués (o, os, um, do, da, em, você, não, seu,
  com, visita, fechamento, peças, opção, mês, painel, hora, valor, total, abrir, fechar, clique…), y se
  rechaza si aparece cualquier artículo, partícula o inflexión que el portugués no usa (`el`, `la`, `un`,
  `al`, `y`, `sesión`, `documento`, señales inglesas). Dieciséis casos verificados a mano —nueve en
  portugués aceptados, siete en castellano o inglés rechazados— y pins de los cuatro casos compartidos
  más «Abra sesión.». Suite completa **972/972** con build y `check:openapi`.
  Estado honesto del tramo: dos revisiones nativas, ninguna aprobada; el candidato queda sin dictamen
  favorable. Una tercera revisión exige consentimiento nuevo del dueño.

- L17. Decisión del dueño tras la tercera revisión: opción 1, eliminar el uso del texto del modelo.
  Consecuencia técnica: `conversationPlan` sigue enrutando, pero `/conversation` devuelve siempre el
  hecho catalogado en pt-BR (`source:'local'`) y **no llama al proveedor**. Por eso desaparece la función
  que clasificaba el idioma de la respuesta, con sus listas `ptOnly`/`ptLetters`/`foreign` y la clase de
  defecto que produjo seis CRITICAL en tres rondas (R2-001, R2-002, R3-001, R3-002): ya no hay prosa del
  modelo que validar. El proveedor queda detrás de la demostración guiada del administrador (`/chat`,
  con la captura ficticia). Tests adaptados: el chat responde `local`, no hay llamada al proveedor, un
  proveedor caído no cambia lo que el panel dice (sin `reason:'provider'`), y apagar el asistente cierra
  el chat con 503 sin dejar respuestas a medias. Suite completa **970/970** con build y `check:openapi`.
  Costo asumido y dicho: las respuestas del chat dejan de tener la fluidez del modelo; se gana que nada
  pueda llegar en otro idioma.

- L18. **Defecto de la fachada, reproducible.** El slot `review.capture-validation` (validador dirigido) no
  se puede enviar: tres intentos con el binding exacto recién emitido por STATUS, en dos lineages
  (`review-0753465d48f5f16d` y `review-30d4fce8d6df26d3`) y con dos revisiones distintas, devuelven
  `capture-binding-rejected` / "collectBinding is missing or stale for current STATUS". Los slots de
  revisores y del refuter funcionaron siempre con el mismo procedimiento, así que el problema es
  específico del validador. Consecuencia: ninguna corrección puede validarse y ninguna línea puede
  cerrarse aprobada. No se reintenta más ni se inventan bindings; el diagnóstico queda acá para que el
  mantenedor lo inspeccione.
- L19. Estado tras la decisión "opción 1": `3767906` elimina el uso del texto del modelo en el chat, con
  lo que desaparecen la función de clasificación de idioma y las seis CRITICAL que atacaban. Suite
  **970/970** con build y `check:openapi`. La revisión nativa queda sin dictamen favorable por el defecto
  de L18; el candidato, en cambio, ya no contiene la clase de defecto que tres rondas señalaron.

- L20. **Cuarta revisión: aprobada.** Lineage `review-caf260f12c06532d`, candidato
  `sha256:9c96cf06100451a2770c64ddfc3d26369f74cc13994b9ab97686beeab51fcc52`, 848 líneas, cuatro lentes,
  sin refuter ni validador (no hubo hallazgo grave). Autoridad quemada con
  `review.acknowledge-approved` (`gentle-ai.review-acknowledged/v1`). La entrega sigue siendo política
  ordinaria del repositorio: no publica ni despliega nada por sí sola.
  Seis hallazgos **no bloqueantes** (informativos, sin transición de corrección) que quedan como trabajo
  posterior: R2-001 y R3-003, la documentación de operación todavía describe respuestas generadas por el
  modelo y su fallback, que el chat ya no usa; R2-002 y R4-001, el `catch` del desglose convierte todo
  fallo (base, snapshot corrupto) en «falta vigencia», y debería separar la condición conocida del error
  inesperado y registrar esto último; R3-001, un modal oculto por `opacity` en un ancestro sigue
  bloqueando el destacado, porque la opacidad no se hereda en el estilo computado; R3-002, el test de
  apuntado en navegador real sigue pendiente (el actual sustituye rectángulos en un DOM simulado).

- L21. Hallazgos no bloqueantes de la revisión aprobada, cerrados en `b0fc75a` (suite 972/972 con build y
  `check:openapi`). **R2-002 y R4-001**: el `catch` del desglose ya no convierte todo en «falta de
  vigencia»; solo la condición conocida (`missing_rate_schedule`) manda a revisar tarifas, y cualquier
  otro fallo (snapshot ilegible, lectura de base) se registra en el log y se informa como lo que es, con
  un test que congela un mes con `snapshot_json` corrupto y comprueba que la respuesta no menciona
  tarifas. **R3-001**: `modalOpen()` recorre los ancestros, porque `opacity`, `visibility` y `display` no
  se heredan en el valor computado y un padre transparente dejaba el modal bloqueando; test de los cuatro
  casos. **R2-001 y R3-003**: `docs/support-module.md` ya no describe respuestas generadas por el modelo
  ni fallback del proveedor en el chat; dice que la respuesta sale del catálogo revisado y del contexto
  autorizado, y que el modelo queda en las pruebas administrativas de texto y visión.
- L22. R3-002 queda como S3b: el test de apuntado en navegador real (Playwright como dependencia de
  desarrollo, fuera de `npm run check` para no atar la suite a la descarga del navegador).

- L23. T3b (S3b). Arpón de apuntado en Chromium real: `@playwright/test` como dependencia de desarrollo,
  `playwright.config.mjs` con servidores aislados (base SQLite temporal, usuario y Soporte sintéticos) y
  `packages/web/e2e/mascot-pointing.spec.mjs`, que siembra datos por API, entra por el formulario, pide la
  pregunta del PDF, acepta el destacado y mide el layout de verdad. Resultado medido: botón
  `(481.19, 469.33)–(593.38, 507.72)`, mano `609–677 × 455–523`, **punta `(591.38, 488.52)` dentro del
  botón**, centro sin oclusión y Escape limpia el destacado. `npm run check` no cambia; el navegador se
  valida con `npm run test:e2e` (requiere `npx playwright install chromium`), documentado en
  `docs/support-module.md`. La espera inicial dependía de `animation.playState === 'finished'`, que es
  frágil (una animación infinua nunca termina y la espera podía superar la vida del destacado) y produjo
  una intermitencia: se sustituyó por una comprobación de geometría estable durante tres frames, más una
  reafirmación de que el destacado sigue puesto antes de medir. Tres corridas seguidas en verde.
- L24. T8 (S6b). Se eliminó la copia de tokens del panel: `probeResult` ya no guarda `expected` ni la
  lista de colores, porque el servidor decide el token y devuelve `verified` con la respuesta; el panel
  solo conserva las etiquetas y comprueba la forma de lo que muestra. Se añadió un test de deriva para los
  códigos del radar, que viven en el SQL del backend y en las etiquetas del panel: cada código que el
  backend puede emitir tiene etiqueta y ninguna etiqueta sobrevive sin código. Además se endureció un
  flake preexistente de `history-module`: esperaba cuatro ticks y bajo carga fallaba; ahora espera al
  elemento con un límite. Suite completa **973/973** en tres corridas.

## Estado final del tramo

- Cerrados: S1 (pack de cálculo), S3 (cobertura renderizada de `entries`), S3b (arpón en navegador real),
  S4 (desglose de una visita), S5 (ventana y modal real), S6 (estado y nombre), S6b (fuente única), y los
  seis hallazgos no bloqueantes de la revisión aprobada. S2 quedó **eliminado** por decisión del dueño.
- Pendiente: S7 (sustituir los pins que comparan regex contra el código fuente por aserciones de
  comportamiento) y S8 (verificación final y decisión de entrega, que es del dueño).
- Verificación al cerrar este tramo: `npm run check` **973/973** con build de Astro y `check:openapi`;
  `npm run test:e2e` 1/1 en tres corridas consecutivas.
- Frontera de slice: 1.127 líneas autoradas en 20 commits, muy por encima de la guía de ~400. La unidad se
  mantiene junta porque los hallazgos se pidieron y revisaron como una sola ronda, las revisiones nativas
  ya aprobaron **este** candidato y volver a partirlo invalidaría esa aprobación; los commits separan
  cálculo, panel, documentación, pruebas y el arnés de navegador para que la revisión humana sea posible.
- Nada publicado ni desplegado.
- Actualización posterior (L29–L34): S7 quedó **cerrado por comportamiento** —32 pins sustituidos; Node
  `support-chat` 6/6, `support-shell` 2/2, `support` 6/6, `support-identity` 3/3, `support-reminders`
  3/3 y Playwright 3/3—. Ver T7. S8 quedó **verificado y entregado** (L35–L36: `npm run check`
  978/978, e2e 3/3, merge a `main` y deploy `20261212T004359Z`); la comprobación por mutación sigue
  bloqueada por memoria del host y no es un RED de TDD.

- L25. Quinta revisión del tramo (S3b + hallazgos no bloqueantes), lineage `review-5a5e371c806230f9`,
  consentimiento del dueño, cuatro lentes. El refuter corroboró **R3-001, y era un defecto real que
  introduje yo**: al recorrer los ancestros metí `visibility` en el bucle, pero CSS permite que un
  descendiente la sobrescriba con `visibility: visible`, así que un modal genuinamente visible dentro de
  un ancestro `visibility: hidden` se trataba como cerrado y el guía podía activarse detrás. Corrección
  en `c5176b3`: solo la `visibility` del propio modal es autoritativa; `opacity` sigue recorriendo
  ancestros porque no se hereda en el valor computado; y `display: none` ya queda cubierto por el chequeo
  de rectángulos. Tests ajustados a esa semántica (el nodo sin caja no necesita estilo).
  Suite **973/973** y `npm run test:e2e` 1/1 tras la corrección.
- L26. **El validador dirigido vuelve a ser inservible**: cuarto rechazo del slot
  `review.capture-validation` con el binding exacto recién emitido por STATUS, ahora en un tercer lineage
  (`review-5a5e371c806230f9`), después de declarar el plan de corrección (35 líneas, aceptado). Igual que
  en L18, los slots de revisores y refuter funcionaron. Sin validador no hay cierre aprobado de esta
  corrección: la línea queda en `correction_required` y no se reintenta.

- L27. Defecto de fachada reportado upstream. Clasificación: lo produjo una invocación de Gentle AI (su
  propia fachada rechazó el binding que su propio STATUS emitió), así que es reportable. Búsqueda
  definitiva en abiertos y cerrados del repositorio de Gentle AI: el tracker canónico es **#5206**
  («Pi capture rejects a verbatim provider-issued targeted-validator collectBinding as missing or
  stale»), cerrado `NOT_PLANNED` y con ocurrencias hasta 5.3.0, es decir **sin arreglo publicado** que
  aplicar. Correspondió un comentario de ocurrencia, sin tocar etiquetas, con evidencia observada y
  escaneo de privacidad previo (sin rutas absolutas, sin nombre de proyecto ni de usuario):
  https://github.com/Gentleman-Programming/gentle-ai/issues/5206#issuecomment-7626105949
  Datos aportados: gentle-ai 5.3.0 / gentle-pi 5.3.0 estables, Linux x64, cuatro rechazos en tres
  lineages dentro de una sesión, y el detalle de que en el último caso el rechazo llega **antes** del
  forecast del modelo, con el binding byte-idéntico reemitido por STATUS.

- L28. T7 (S7), incremento 1 — **parcial, y así queda registrado**. Tres intentos de delegación frenaron en
  fronteras del encargo (superficies cerradas, `cp` prohibido, y luego el reparto de la prueba de
  mutación); el cuarto entregó cuatro reemplazos en `support.test.mjs`: el enlace del portafolio, el
  asistente visible solo para administradores, el mensaje de configuración no disponible y el interruptor
  de la mascota, todos sobre el componente renderizado con esbuild + happy-dom + React.
  **Verifiqué la propiedad de mutación yo mismo**, rompiendo y restaurando `Support.jsx`:
  `href` del portafolio cambiado a otra URL → test rojo; `settings.canManage` forzado a `true` → test rojo;
  en ambos casos `git diff --quiet` confirmó restauración limpia. Mi primer intento con `settings.canManage?`
  no matcheó por un espacio en la línea real: repetido en la forma exacta, falló como debía.
  Sigue pendiente: 22 pins estructurales en `support.test.mjs`, 3 en `support-identity.test.mjs` y 5 en
  `support-reminders.test.mjs` (navegación, controles de mascota y chat, proveedor, procedencia,
  identidad, recordatorios). El fallo de `session-expiry` que reportó el worker **no reproduce**: 61/61
  aislado y 973/973 en la suite, así que fue carga, no regresión.

- L29. Sexta revisión (`review-39239b978800e033`, dos lentes, candidato `sha256:e408a0de…`, 465 líneas):
  **aprobada** sin refuter; autoridad quemada. Tres hallazgos no bloqueantes, y dos eran ciertos y míos:
  - **R2-001 y R3-001**: el test de deriva de códigos del radar era **tautológico** — comparaba una lista
    literal consigo misma (`const codes=[...]` y luego `codes.filter(radarLabel)`), así que un código nuevo
    del backend sin etiqueta, o una etiqueta huérfana, pasaban inadvertidos. Reescrito: el conjunto que el
    backend puede emitir se **deriva** del SQL con un regex, el conjunto de etiquetas se consulta a
    `radarLabel`, y se comparan. Comprobado con mutación real: insertar `'review_orphan_probe'` en el SQL
    pone el test en rojo con «every emitted code has a label»; restaurado y `git diff` limpio.
  - **R2-002**: la guía decía en el mismo párrafo que las conversaciones nunca llegan al proveedor **y** que
    el chat declara su orientación local si el proveedor falla. Contradicción corregida: un proveedor
    indisponible no altera el chat y no hay fallback de modelo que declarar.
  Suite completa **973/973** con build y `check:openapi`.

- L30. T7 (S7), incremento 2. En `support.test.mjs` el test de la interfaz pasó de leer el fuente a
  **renderizar** el componente y afirmar lo que el operario ve: el botón «Baixar guia em PDF», el enlace
  de contacto (comparado como `href` real), la ausencia de `input[type=file]` y de las opciones retiradas,
  el interruptor de la mascota con su estado `checked` y el `fieldset` bloqueado cuando no hay proveedor
  configurado. Verificado con **dos mutaciones propias** sobre `Support.jsx`: cambiar el `mailto` → rojo;
  `disabled={!available}` → `disabled={false}` → rojo en dos tests. Restauraciones comprobadas con
  `git diff --quiet`. Los tres pins de eventos (`onContextMenu`, `onPointerDown`, `Escape`) se conservan
  con justificación: no tienen forma renderizada, y el camino de Escape ya lo cubre la suite del visor de
  fotos. Suite **973/973** con build y `check:openapi`.
  Queda pendiente: 16 pins en `support.test.mjs` (navegación y montaje de `App`, apertura y clave del chat,
  resultados de las pruebas del proveedor, procedencia del turno) y 1 en `support-identity.test.mjs`
  (`profileName` del perfil autenticado). Son los que exigen montar `App` o `MascotChat` con respuestas del
  proveedor; quedan listados aquí para la próxima sesión, no ocultos.

- L31. T7 (S7), incremento 3 — **arnés de la conversación**. `packages/web/test/support-chat.test.mjs`
  monta `SupportMascot` con esbuild + happy-dom + React y ejerce el chat por su comportamiento visible:
  cerrado no hay composer y el launcher declara `aria-expanded="false"`; abrirlo lo muestra con
  `aria-expanded="true"`; el panel sale con `data-direction="below"` cuando hay sitio y `"above"` pegado
  al borde inferior (dos posiciones reales de `chatPlacement`); el composer está etiquetado «Sua
  pergunta»; el saludo usa el nombre del perfil (`Oi, Ronaldo!`); un envío produce **una** petición cuyo
  cuerpo es exactamente `{module,text,thread}` —sin el perfil— con `thread` UUID; el transcript es
  `role="log"` con `aria-label="Respostas da mascote"` y declara `Fonte: Consulta do painel` o `Guia
  local`; y el flyout no contiene radar, opciones de mascote, diagnóstico, ocultar ni desactivar. Cambiar
  `context` o `configEpoch` descarta los turnos y conserva el composer.
  Sustituye por comportamiento 8 pins estructurales de `support.test.mjs` (los 7 del test de la
  conversación anclada y el de `conversationOrigin(turn.source)`) y 1 de `support-identity.test.mjs` (la
  igualdad literal de la llamada). Queda un solo guard negativo de fuente: que no reaparezca el toolbox
  eliminado. Verificación: `support-chat.test.mjs` 2/2, `support.test.mjs` 7/7 y
  `support-identity.test.mjs` 4/4, con `--max-old-space-size=384 --test-concurrency=1`.
  **Evidencia de mutación: no obtenida, y así queda registrada.** Esto es una comprobación por mutación
  (que la aserción muerda), no un RED previo al desarrollo. El intento único —`{open && <MascotChat` →
  `{true && …}` en `/tmp/rma-mut` bajo `MemoryMax=1500M`, `MemorySwapMax=0`— terminó sin veredicto
  (exit 1, sin salida TAP), consistente con el OOM del host que en dos corridas anteriores mató un
  proceso Node de GPUI; el mismo cgroup ejecuta `node -e` con éxito, así que el límite es la explicación
  más probable pero no está probada. Se paró ahí por riesgo de memoria y no se repitió. El arnés está
  verde; que sus aserciones detecten una regresión queda pendiente de un host con memoria holgada, un
  caso por vez.
  Frontera: sin commit (no fue pedido), sin push, sin fusión ni despliegue. Revisión nativa: la sexta
  sigue aprobada y quemada; no hay lineage abierto ni aprobación pendiente que sortear.

- L32. T7 (S7), incremento 4 — **asistente, recordatorio y nombrado**, 9 pins más retirados. El mismo arnés
  (`support-chat.test.mjs`, ahora 5 tests) monta también `Support` (default export):
  - **Asistente DeepSeek:** secreto → `POST /api/support/candidate` → select con los modelos devueltos →
    paso de pruebas; el estado `pending` es visible («Testando texto no DeepSeek…») mientras el proveedor
    responde; texto solo **no** habilita «Avançar»; texto + visión sí; y se comprueba que las dos pruebas
    envían `{model:'deepseek-flash', kind:'text'|'vision'}`. Gotcha de arnés: `new FormData(form)` con la
    `FormData` global de Node (undici) **no lee** los campos del DOM; hay que exponer `window.FormData` de
    happy-dom en `globalThis`, o el formulario viaja vacío.
  - **Recordatorio:** el aviso «O fechamento está em rascunho…» aparece una sola vez para su
    alcance/estado, ofrece «Abrir Fechamento» y «Fechar aviso» lo descarta; con la página oculta y el
    `visibilitychange` disparado antes del asentamiento no se ofrece nada.
  - **Nombrado:** la invitación aparece en el primer render y no se repite en el segundo para el mismo
    perfil.
  Retirados por comportamiento: los 4 pins del asistente, los 4 del recordatorio (incluido
  `visibilitychange` y `reminderGate.offer(dedupScope,code)`) y el de `claimNamingInvite` en el
  componente. Verificación: `support-chat` 5/5, `support` 7/7, `support-identity` 4/4 y
  `support-reminders` 4/4 con `--max-old-space-size=384 --test-concurrency=1`. Sin evidencia de
  mutación por la misma restricción de memoria del host: el arnés está verde; no es RED de TDD.
  **Pendiente real de S7:** los 8 pins de cableado de `App` (entrada del menú, orden de render, flags de
  disponibilidad de la mascota y `profileName={user.name}`), los tres de eventos sin forma renderizada
  (`onContextMenu`, `onPointerDown`, `Escape`) y los tres de CSS de movimiento reducido. Montar `App`
  completo (626 líneas con sesión y router) quedó fuera de este incremento por alcance y riesgo de
  memoria; los CSS no tienen forma de comportamiento en este runner. Sin commit, push, fusión ni
  despliegue.

- L33. T7 (S7), incremento 5 — **shell de `App`**, los 8 pins de cableado retirados. Nuevo
  `packages/web/test/support-shell.test.mjs` (2 tests) que monta `App` completo con esbuild +
  happy-dom: inicia sesión por la **UI real** (email/contraseña → `POST /api/auth/login`),
  `storeSession` monta el shell, la entrada «Suporte» existe en el menú y navega al módulo; con
  clientes/contratos deliberadamente pendientes, Soporte renderiza y **no** aparece «Carregando
  clientes e contratos…»; la mascota solo se monta con proveedor configurado y preferencia leída
  para la identidad autenticada (`rma.support.mascot.42`), y el chat abierto saluda «Oi,
  Ronaldo!» con el nombre del perfil de la sesión. Retirados 7 pins de `App.jsx` en
  `support.test.mjs` y el de `profileName={user.name}` en `support-identity.test.mjs`. Gotchas:
  (1) `import.meta.env.BASE_URL` rompe el bundle CJS; se define a `"/"` en esbuild. (2) Los
  tokens viven en el módulo de `api.js`, así que cada mount debe cerrarse con `clearSession()`
  exportado del bundle, o el segundo mount arranca «restaurando sesión» con el token del anterior.
  Verificación: shell **2/2**, chat **5/5**, support **6/6**, identity **3/3**, reminders **4/4**
  con `--max-old-space-size=512 --test-concurrency=1`. La suite completa no se repitió por el
  riesgo de memoria del host. Quedan solo los 3 pins de eventos sin forma renderizada y los 3 de
  CSS de movimiento reducido, más la comprobación por mutación pendiente (el arnés está verde; no
  es RED de TDD). Sin commit, push, fusión ni despliegue.

- L34. T7 (S7), incremento 6 — **los 6 residuales, cerrados con evidencia real**. Los 3 eventos pasan a
  comportamiento en `support-chat.test.mjs`: click derecho sobre el launcher abre Soporte
  (`onOpenSupport` una vez); el arrastre (pointerdown/move/up) persiste la posición `[30,20]` en
  `localStorage` bajo el operador y **soltar no abre el chat**; `Escape` cierra el chat y devuelve el
  foco al launcher. Los 3 de CSS salen del runner de Node y pasan a
  `packages/web/e2e/mascot-motion.spec.mjs`: con `reducedMotion: 'reduce'` **ninguna** animación corre
  dentro de `.rma-mascot`; con `no-preference` `support-mascot-breathe` corre con duración distinta de
  cero. El contraste prueba que el media query es lo que desactiva, no que todo esté muerto. Retirados
  del test de Node los 3 pins de eventos y los 3 de CSS; el guard de `dangerouslySetInnerHTML` se
  conserva. Verificación: Node `support-chat` **6/6**, `support` **6/6**, `support-reminders`
  **3/3**; Playwright completo **3/3** (motion 2/2 + pointing 1/1) con servidores reales. Queda solo
  la comprobación por mutación, pendiente de un host con memoria holgada: el arnés está verde y no es
  RED de TDD. Sin commit, push, fusión ni despliegue.

- L35. T9 (S8) — **verificación final del tramo**. `npm run build` + `npm run check:openapi` + suite
  completa: **978/978**, 0 fallos, en 2m56s con `NODE_OPTIONS=--max-old-space-size=768` y
  `--test-concurrency=1` (contención de memoria del host; no cambia la verificación). El total cuadra:
  973 previos + 8 tests nuevos del arnés − 3 pins convertidos en un único test. `npm run test:e2e`:
  **3/3** en 13.6s (movimiento reducido 2/2 + apuntado 1/1; medidas del apuntado sin cambios: punta
  `(591.38, 488.52)` dentro del botón, sin oclusión). La suite corre sobre el worktree con el bloque S7
  sin commitear. **Entrega pendiente y es decisión del dueño**: commit del bloque S7, fusión a `main`,
  push y despliegue no se ejecutaron. La comprobación por mutación sigue pendiente por memoria del host
  y no se cuenta como RED de TDD.

- L36. T9 (S8), **entrega ejecutada por decisión del dueño**. Commit `8f5c502` (`test(suporte): prove
  the mascot surface by behaviour`, 7 archivos, 505 inserciones), fast-forward `f80e74d..8f5c502` a
  `main` y push a `origin/main`. Assess del rango: risk **medium**, `reviewDue:false` (under budget),
  sin revisión nativa pendiente. CI de `main` **verde** (`48907307725`: build, `check:openapi`, tests,
  retención, audit y Compose). Deploy `RMA_EDGE=1`: tag **`20261212T004359Z`**, api y web healthy;
  `/app/` **200** en local y público, `/api/health` `{"status":"ok"}` en local y **200** público,
  bundle servido `index-Cog6gpc4.js` (distinto del anterior porque el tramo incluye los incrementos de
  producto de S7, no solo las pruebas). La retención quedó en dry-run: 10 imágenes a borrar, sin
  `--apply`. El registro ODD viajó en `94ea344` (CI verde `48908026879`), sin re-deploy: la
  documentación no entra en la imagen. La comprobación por mutación sigue sin evidencia y no es RED de
  TDD.
