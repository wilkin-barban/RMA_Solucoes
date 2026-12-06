# QA audit remediation — 05/12/2026

Objective: verify every finding of the external QA report (`Informe-QA-Central-Noturna.pdf`, 29 pages, 51 findings) against the real code and production data, then plan the fixes. No finding is accepted or dismissed without evidence.

## Verification method

Each finding was checked in three places, in this order: the production database (`/app/data/rma.db`, read-only), the live API (authenticated calls), and the source. A finding is **confirmed** only when the behaviour was reproduced here, not merely described.

## Confirmed findings (reproduced)

### Alta

| ID | Estado | Evidencia propia |
|---|---|---|
| H01 CNPJ duplicado | **Confirmado** | `clients` no tiene índice único sobre `cnpj`; `POST /api/clients` y `PUT` insertan sin consultar duplicados. Cualquier CNPJ repetido entra |
| H09 Feriado 08/12 invisible | **Confirmado con matiz** | La fila existe (`2026-12-08`, "Aniversário da cidade (exemplo)", municipal, activa, version 1) y **no viene del seeding oficial** (`holidays.js` solo trae 02/11, 15/11, 20/11 y 25/12 de 2026): se creó a mano. El formulario de visita no avisa que el día es feriado; solo el checkbox manual. El nombre "(exemplo)" es incorrecto para producción: el 08/12 es Nossa Senhora da Conceição |
| H15 Foto de ~5 MB rechazada | **Confirmado, causa raíz distinta** | El límite del endpoint es 10 MB, pero `app.js` fija `bodyLimit: 2 MB` y `multipart limits.fileSize: 2 MB` **globales**, que tapan ese valor. Por eso falla a partir de 2 MB, no de 5. El mensaje de error no llega al usuario |
| H17 Piezas fuera del desglose | **Confirmado** | `BillingBreakdown` recibe `breakdown` y `total`; `partsTotalCents` **no se pasa** y la palabra "Peças" no aparece en `Overview.jsx`. El total incluye piezas sin línea que las explique |
| H27 Mensualidad y piezas fuera del desglose fijo | **Confirmado** | `fixedFeeCents` existe en el breakdown pero no se renderiza; en el fijo faltan dos líneas (mensualidad + piezas) |
| H30 Visão geral muestra DRAFT | **Confirmado, causa raíz identificada** | `summarizeMonth` devuelve el `snapshot_json` congelado cuando el cierre no está en DRAFT, y ese snapshot guarda `state: 'DRAFT'` (se serializa al crear el cierre). Verificado en vivo: cierre `2026-12 SENT`, `summary.state = DRAFT`. Sólo `buildClosingPdf` corrige el estado al vuelo |

### Media (verificadas)

- **H02** contrato fijo etiquetado "Por hora": `${billingMode === 'RETAINER...' ? 'Abono' : 'Por hora'}` en `Scope.jsx:20` y `App.jsx:238` ignora `contractType`. Confirmado.
- **H14** horas de faixas vs KPI: el KPI suma minutos por banda (descontando comidas) y `workedMinutes` es bruto. Mismo número, distinto significado, sin etiqueta que lo distinga.
- **H16** sin visor ampliado: `PhotoThumbnail` no tiene `onClick`; las fotos solo se ven en miniatura. Confirmado.
- **H24** contadores por cobro: `Overview.jsx:197-198` cuenta `amountCents > 0`, no el tipo de visita; las incluidas caen en "Sem cobrança". Confirmado.
- **H31** edición con mes cerrado: `startEdit` no consulta el estado del cierre; el rechazo llega al guardar.
- **H38** sesión corta: `sessionHours` por defecto es **8**, no 30 minutos. El reporte observó ~30 min, probablemente por refresh token o suspensión; **no confirmado como defecto de configuración**.
- **H39** búsqueda con dígitos: reproducido en la API — `client=5` devuelve 3 resultados, `client=55` devuelve 0. El filtro compara un dígito suelto contra el CNPJ completo; con un solo dígito coincide casi todo.
- **H42** auditoría con códigos crudos: `auditLabels` en `Trash.jsx` solo traduce `client.*` y `contract.*`; `part.created/updated/deleted/photo_added` no tienen etiqueta.
- **H45** abono etiquetado "Variável": `types = { VARIABLE: 'Variável', FIXED_MONTHLY: 'Mensal fixo' }` en `History.jsx`, sin distinguir el abono.
- **H51/H52** Minha conta: no hay fecha de creación, rol, sesiones ni códigos de recuperación visibles (confirmado: no existen en `Account.jsx`). El correo "ronaldo@rmasolucoes.local" **no existe** en la base; el único usuario es `rmasolucoes@outlook.com.br`.
- **H40** notificaciones idénticas: `notifications.js:81` no incluye el contrato en el texto. Confirmado.

### Baja (muestra verificada)

- **H03** placeholder CNPJ truncado, **H04** valores en verde duplicados (son las lecturas pt-BR que agregamos), **H47** botones de 30 px (por debajo de 44), **H48** modalidad por defecto en "Novo contrato", **H50** el desglose no persiste abierto: todos confirmados por lectura del código.

## Findings discounted (not reproducible)

- **H51 (correo distinto)**: la base tiene un solo usuario; el correo del reporte no existe.
- **H38 (sesión de 30 min)**: la configuración es 8 h. Se observó una expiración temprana, pero no se reproduce como defecto de ajuste.
- **Móvil 390×844**: el reporte lo marca NO VERIFICADO. Nosotros sí lo verificamos (QA propio, 1440 y 390, sin desbordes).

## Specs

- S1: «verifica este informe, comprueba los problemas detectados y planificame sus remediaciones».
- S2: Each confirmed finding gets a root cause and a concrete fix, not a symptom description.
- S3: The plan is ordered by severity and by shared cause, so one change fixes several findings.
- S4: Every fix ships with a test that fails before and passes after.
- S5: No production data is rewritten without an explicit decision.

## Groups by shared cause (one fix, several findings)

| Grupo | Causa | Hallazgos que cierra |
|---|---|---|
| A | `state` congelado dentro del snapshot | H30 |
| B | El desglose no recibe ni renderiza piezas, mensualidad ni estado | H17, H27 |
| C | Límite de upload desalineado en tres capas | H15, H44 |
| D | Etiquetas que ignoran `contractType` | H02, H45, H28 |
| E | Falta de unicidad en CNPJ | H01 |
| F | Textos y metadatos del feriado 08/12 | H09 |
| G | Traducciones y textos de auditoría/notificación | H42, H40 |
| H | Contadores y métricas con semántica ambigua | H14, H24 |
| I | Bloqueos que llegan tarde (se rechaza al guardar) | H31, H23 |
| J | Ajustes de interfaz y tamaños táctiles | H03, H16, H47, H48, H50, H19, H20 |

## Tasks

- **T1 [S3] Grupo A — Estado real en Visão geral. HECHO.** `summarizeMonth` debe devolver el `state` de la fila `monthly_closings`, nunca el del snapshot; alternativamente, guardar el estado correcto al congelar. Test: cierre SENT → `summary.state === 'SENT'`; PAID → `'PAID'`.
- **T2 [S3] Grupo B — Desglose completo. HECHO (reapertura cerrada).** Pasar `partsTotalCents`, `fixedFeeCents` y `state` a `BillingBreakdown` y renderizar las líneas "Peças" (con enlace a Lançamentos) y "Mensalidade", de modo que la suma de las líneas sea igual al total. Test: la suma de líneas del desglose coincide con `totals.amountCents` en los tres tipos de contrato.
- **T3 [S3] Grupo C — Un solo límite de foto. PARCIAL.** Backend, formulario y Ayuda mantienen 10 MB por foto; nginx admite 12 MB, igual que el body limit de la API, para incluir el multipart. Las pruebas de coherencia y despliegue comprueban las capas; queda pendiente verificar aisladamente la prueba histórica de 3 MB anterior a `cf92d7c`.
- **T4 [S3] Grupo D — Etiqueta de contrato. HECHO.** Una sola función de etiqueta (`contractLabel` ya existe) usada en `Scope`, pie del rail, filtro de Equipamentos, desglose y `History`; el fijo dice "Mensal fixo" y el abono "Abono". Test de render por tipo.
- **T5 [S3] Grupo E — CNPJ único. HECHO y revisado.** Índice único parcial (solo clientes no borrados) sobre el CNPJ normalizado + validación en alta, edición y restauración con 409 que nombra al titular, mensaje visible en el panel de clientes. Migración aditiva y segura: conserva datos, no elige ganador y, si hubiera duplicados vivos, arranca en modo protegido con triggers en vez de caer. Informe previo al despliegue con `npm run check:cnpj` (exit 0 sin conflictos, 2 con conflictos, solo lectura). Revisión nativa aprobada y defecto `R4-001` corregido. Evidencia de producción: 4 clientes vivos, 0 sin CNPJ, 4 claves distintas, 0 grupos duplicados.
  - Antes del despliegue o de imponer el índice, ejecutar desde `packages/backend` `npm run check:cnpj -- /ruta/a/base.db` (alternativamente, definir `RMA_DB` y ejecutar `npm run check:cnpj`). Abre la base existente solo para lectura, sin migrarla ni modificarla. Cada línea JSON identifica un CNPJ normalizado y los nombres e IDs de sus clientes activos; salida 0: sin conflictos, 2: conflictos, 1: error de uso o lectura.
  - Si hay conflictos, detener el despliegue: revisar cada grupo con la persona responsable y acordar explícitamente qué registros conservar o corregir y cómo preservar sus relaciones e historial. Preparar y verificar una copia de seguridad y obtener aprobación explícita del plan concreto antes de cualquier cambio en producción; no resolver automáticamente ni borrar datos por defecto. Aplicar únicamente el plan aprobado, volver a ejecutar el informe y proceder con el índice solo cuando la salida sea 0. Si no hay aprobación, no modificar datos ni imponer el índice.
- **T6 [S3] Grupo F — Feriado 08/12. HECHO en código y en producción.** Corregir el nombre a "Nossa Senhora da Conceição" (o desactivarlo si se decide que no es feriado de la operación), y hacer que el formulario de visita avise "este dia é feriado" leyendo el calendario. Test: fecha de feriado activo → aviso visible.
- **T7 [S3] Grupo G — Traducciones y contexto. HECHO.** Etiquetas `part.*` en la auditoría y contrato en el texto de la notificación de cierre faltante. Test de render.
- **T8 [S3] Grupo H — Semántica de métricas. HECHO.** Etiquetar "Horas cobradas (líquidas)" vs "Horas registradas (brutas)" y contar "Com cobrança / Sem cobrança" por tipo de visita. Test.
- **T9 [S3] Grupo I — Bloqueos tempranos. HECHO.** Deshabilitar edición y borrado de la visita cuando el mes no está en borrador, con el mensaje que ya usan las piezas. Test.
- **T10 [S3] Grupo J — Interfaz. HECHO en código; QA visual pendiente.** Visor ampliado de fotos (lightbox con Escape y clic fuera), botones táctiles de 44 px, modalidad por defecto del nuevo contrato según el seleccionado, desglose que recuerda abierto, confirmación al borrar foto/pieza, campo CNPJ más ancho.
- **T11 [S4] Verificación. PARCIAL: suite y navegador en verde; falta revisión nativa de E.** Suite completa, QA en navegador a 1440 y 390, y contraste de lo reparado contra el informe.

## Log

- L1: Informe recibido: `/home/wilkin/adjuntos/Informe-QA-Central-Noturna.pdf`, 29 páginas, 51 hallazgos (7 altos, 18 medios, 26 bajos).
- L2: Verificación propia: 7 altos reproducidos, con causa raíz distinta en H15 (2 MB global, no 5 MB) y H30 (el snapshot guarda `state: 'DRAFT'`). Dos hallazgos descartados: el correo alternativo de H51 no existe en la base y la sesión está configurada en 8 h, no 30 min.
- L3: Grupo A: `summarizeMonth` ahora devuelve `state` desde la fila del cierre, no desde el snapshot; el snapshot conserva solo los números. Prueba nueva con los tres estados congelados (SENT, BILLED, PAID); 224/224 pruebas de backend en verde.
- L4: Grupo B: el desglose recibe `partsTotalCents`, `fixedFeeCents` y `state`, y rende riza una sección "Fechamento das linhas" con mensualidad/abono, visitas, piezas y el total de las líneas, más un aviso cuando la suma no coincide con el total. La modalidad del contrato fijo ahora dice "Mensal fixo". Verificado contra producción: suma de líneas = total en el abono del Mercado (164000), en el abono de QA2 (277800) y en el mensal fixo de QA1 (112500). Dos pruebas nuevas; 205/205 pruebas web en verde.
- L6: Grupo C reabierto: nginx limitaba el body a 2 MB antes de `/api/`; se subió a 12 MB. Las nuevas comprobaciones de despliegue y coherencia fallaron con 2 MB (3/4 y 5/6) y pasaron con 12 MB (4/4 y 6/6). No se verificó la prueba de 3 MB contra el padre de `cf92d7c`: la ejecución aislada exige escribir fuera de las superficies autorizadas. Por tanto, la afirmación histórica de L5 «antes fallaba» no está demostrada aquí; no se reclama RED para esa prueba.
- L5: Grupo C: la causa era `bodyLimit` y el límite global de multipart en 2 MB, que tapaban el límite real de la ruta. Ahora el body limit es 12 MB (10 MB + envoltorio multipart), multipart acepta 10 MB y la ruta responde `413 file_too_large` con mensaje legible. Pruebas: una foto de 3 MB se acepta (antes fallaba), una de 11 MB se rechaza con mensaje; y una prueba de coherencia que falla si algún texto visible o el código dejan de decir 10 MB. Suite 475/475.
- L6: Grupo C, verificación histórica (2026-12-05): contra `git archive cf92d7c^` en un directorio temporal aislado, con solo el archivo de pruebas actual copiado, la prueba de 3 MB terminó en `not ok 6` (`# pass 5`, `# fail 1`) con `bodyLimit: 2 * 1024 * 1024` en `app.js:17`. El RED original de T3 era real: el límite global de 2 MB sí bloqueaba la subida multipart en `inject`, contrariamente a la hipótesis de que el límite por ruta lo sobrescribía. Se sumó la segunda capa: `docker/nginx.conf` limitaba a 2M y ahora usa 12M, con aserciones en `packages/site/test/deploy.test.mjs` y en la prueba de coherencia de `packages/web/test/parts-ui.test.mjs` para que ninguna capa vuelva a bajar de 10 MB.
- L7: Grupo B, reapertura: el desglose recibe y muestra el estado actual con las etiquetas existentes; «Lançamentos › Peças» es un botón que abre Lançamentos conservando el alcance seleccionado. Se añadieron pruebas para el contrato por hora desde la primera visita y para la presencia y ausencia del aviso de divergencia. Corrección de la afirmación anterior: antes no se pasaba `state` y la reconciliación probada cubría dos tipos de contrato, no tres. Pruebas web: 213/213; no se observó RED para el contrato por hora ni para el aviso de divergencia porque esos comportamientos ya funcionaban. Sin QA adicional en navegador.
- L8: Grupo F: el formulario de lançamento consulta el calendario existente y anuncia el nombre del feriado cuando la fecha elegida está activa; un feriado inactivo no avisa y un fallo de consulta se informa al operador. La casilla manual no se altera sola. El registro de producción se creó a mano: no estaba en el seeding, así que no se inventó ni borró ninguna entrada de seed, solo se añadió una prueba que impide que esa fecha o ese nombre aparezcan en un calendario recién creado. Pruebas: web 214/214 (RED real: falló por no consultar `/api/holidays`), feriados 5/5, edición de feriados 16/16. **Pendiente como operación puntual aprobada aparte:** `PATCH /api/holidays/2026-12-08` con `{"enabled":false,"version":1}` y luego `PUT` con `{"name":"Nossa Senhora da Conceição","scope":"municipal","version":<la devuelta>}`; ante conflicto de versión, detenerse sin sobrescribir.
- L9: Grupo D: una sola etiqueta corta de tipo de contrato en Scope, pie del rail, Equipamentos, Histórico y desglose, conservando intactas las etiquetas detalladas de Parâmetros. `/api/history` devuelve ahora `billingMode` de forma aditiva, así que Histórico etiqueta cada fila aunque el contrato ya no esté en la lista activa. RED observado (fijo como «Por hora», abono como «Variável», y fila histórica sin modalidad); GREEN 6/6 web focalizada, 3/3 historial, suite web 222/222 y OpenAPI sin cambios.
- L10: Grupo G: traducidas las acciones de auditoría de piezas y fotos (`part.created`, `part.updated`, `part.deleted`, `part.photo_added`, `part.photo_deleted`) con RED observado; y la notificación de cierre faltante nombra el contrato (``cliente · contrato <id> (tipo)``), con RED observado (falló `the missing-closing text names the contract`) y GREEN 4/4 en notificaciones y 244/244 en backend.
- L11: Grupo H: las horas por faixa (líquidas, sin comidas) se distinguen de las horas registradas (brutas) con etiqueta y explicación propias junto al KPI y al desglose, sin tocar la aritmética ni datos guardados; y los contadores «Com cobrança / Sem cobrança» clasifican por `attendance` en vez de por importe, así que una visita incluida con importe cero cuenta como cobrada. RED 0/2 (el conteo daba 1/3 en vez de 2/2 y faltaban las etiquetas); GREEN 2/2; suite web 224/224. Cubiertos `BILLED`, `UNBILLED_SERVICE` y `ABSENCE`.
- L12: Grupo I: editar o borrar una visita consulta el cierre antes de abrir el formulario o pedir confirmación; si el mes no está en borrador se muestra el mensaje de reapertura que ya usan las piezas, y si la consulta falla la acción se bloquea (falla cerrado) en vez de dejar llenar un formulario que no se podrá guardar. El servidor sigue siendo la autoridad. RED observado en ambos bloqueos (1/3); GREEN 3/3. La suite web quedó en 226/227 porque una prueba anterior simulaba `/api/closings` devolviendo `{}` en vez de una lista; se corrigió el mock (no la prueba) y quedó 227/227.
- L13: Grupo J: visor ampliado de fotos con Escape, clic fuera y retorno de foco (RED observado: 0/1 por falta del botón de apertura); campo CNPJ con `min-width: 11rem` vía `.cnpj-field`; botones de icono con área táctil de 44 x 44 px sin cambiar la densidad de las filas; y el desglose queda deliberadamente **no controlado**, de modo que React nunca reescribe `open` y el navegador conserva el panel abierto entre refrescos (se descartó un estado propio porque los tests existentes invocan el componente fuera de un render y los hooks lo rompían). El contrato nuevo arranca con la modalidad y el tipo del contrato ya seleccionado. Pruebas: `ui-details` 4/4 y suite web 233/233. **Sin cubrir por pruebas:** activación real con Enter/Espacio, disposición a 390 px y clic sobre la imagen; requiere QA en navegador.
- L14: Verificación: suite completa 521/521 con `npm run build`, `npm run check:openapi` y `npm test` bajo Node 22.23.4. QA real de navegador con Playwright/Chromium sobre una base sintética sembrada por API, a 1440x1000 y 390x844: **20/20 comprobaciones**. Verificado en pantalla: el desglose reconcilia (800 + 0 + 120 = 920) y muestra «Enviado» con el total; «Peças do mês» presente; el desglose permanece abierto tras refrescar; el selector de contrato etiqueta «Abono · …» y «Mensal fixo · …» para los dos tipos; «Horas de faixas (líquidas)» y «Horas registradas (brutas)» se distinguen; campo CNPJ de 176 px en escritorio y 324 px en móvil con el marcador completo; botones de icono de 44 x 44 px; sin desborde horizontal en ninguno de los dos anchos. Dos correcciones de la propia verificación: el script pedía `equipmentId: null` (la API exige cadena) y una comprobación leía el desglose colapsado, que el navegador no incluye en `innerText`.
- L15: Revisión nativa `review-a87e70dc5a48de32` (candidato `647bfa2..HEAD`, 49 archivos, tier medio): aprobada y autoridad quemada. Encontró un defecto real introducido por T5: con un CNPJ duplicado preexistente, renombrar el cliente fallaba porque el formulario reenvía el CNPJ sin cambios. Corregido en `155e010`: un CNPJ sin cambios no se revalida como nueva reclamación, y un cambio real que colisione sigue devolviendo 409. RED limpio verificado revirtiendo solo `resources.js`.
- L16: Hallazgos informativos de la misma revisión, ambos remediados. **R3-001** era real: el efecto de siembra del contrato nuevo reescribía **todos** los campos, no solo modalidad y tipo, así que cambiar de contrato borraba tarifas, visitas y plazo ya escritos; ahora el formulario registra si el operador lo tocó y, si lo tocó, no se resiembra. **R3-002** resultó desactualizado: describía el defecto de CNPJ ya corregido en `155e010`; se comprobó con una prueba que envía el CNPJ tanto formateado como en dígitos, que pasa con el arreglo y falla 2 de 7 contra `8d34da3`. Suite 524/524.
- L17: Feriado 08/12 corregido en producción el 2026-12-05, con decisión explícita del usuario: **se mantiene activo** porque es una festividad real. `PUT /api/holidays/2026-12-08` con `{"name":"Nossa Senhora da Conceição","scope":"municipal","version":1}` devolvió 200 y dejó la fila con `enabled: true` y `version: 5`. No hubo conflicto de versión y no se tocó ninguna otra fila: siguen 17 feriados y cero con el nombre de prueba. Verificado después: sitio 200, app 200 y `/api/health` 200. No había ninguna visita el 08/12, así que el cambio no altera importes ya calculados.
- L18: Grupo E cerrado. Cierre respaldado en: (1) revisión nativa `review-a87e70dc5a48de32` aprobada con autoridad quemada, que incluía la corrección de `R4-001`; (2) suite completa 524/524; (3) respaldo de producción con `integrity_check` ok y `npm run check:cnpj` con exit 0, sin grupos duplicados entre los 4 clientes vivos. (4) La autoridad colgada de la revisión anterior de E (`review-38d9e63ac867110e`) se liberó con el procedimiento de disposición nativo, sin aprobar aquel candidato ni alterar su veredicto. Lo que resta de este grupo no es código: es la ejecución del despliegue, que pertenece a la tarea de publicación.
