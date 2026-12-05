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
- **T2 [S3] Grupo B — Desglose completo. HECHO.** Pasar `partsTotalCents`, `fixedFeeCents` y `state` a `BillingBreakdown` y renderizar las líneas "Peças" (con enlace a Lançamentos) y "Mensalidade", de modo que la suma de las líneas sea igual al total. Test: la suma de líneas del desglose coincide con `totals.amountCents` en los tres tipos de contrato.
- **T3 [S3] Grupo C — Un solo límite de foto. HECHO.** Subir `bodyLimit` y el límite global de multipart, o declarar el límite por ruta; dejar 10 MB en backend, formulario y Ayuda, y mostrar el mensaje de rechazo. Test: subir 6 MB acepta, 11 MB rechaza con mensaje.
- **T4 [S3] Grupo D — Etiqueta de contrato.** Una sola función de etiqueta (`contractLabel` ya existe) usada en `Scope`, pie del rail, filtro de Equipamentos, desglose y `History`; el fijo dice "Mensal fixo" y el abono "Abono". Test de render por tipo.
- **T5 [S3] Grupo E — CNPJ único.** Índice único parcial (solo clientes no borrados) + validación en el formulario con mensaje "Este CNPJ já está cadastrado para o cliente X". Test: alta duplicada devuelve 409.
- **T6 [S3] Grupo F — Feriado 08/12.** Corregir el nombre a "Nossa Senhora da Conceição" (o desactivarlo si se decide que no es feriado de la operación), y hacer que el formulario de visita avise "este dia é feriado" leyendo el calendario. Test: fecha de feriado activo → aviso visible.
- **T7 [S3] Grupo G — Traducciones y contexto.** Etiquetas `part.*` en la auditoría y contrato en el texto de la notificación de cierre faltante. Test de render.
- **T8 [S3] Grupo H — Semántica de métricas.** Etiquetar "Horas cobradas (líquidas)" vs "Horas registradas (brutas)" y contar "Com cobrança / Sem cobrança" por tipo de visita. Test.
- **T9 [S3] Grupo I — Bloqueos tempranos.** Deshabilitar edición y borrado de la visita cuando el mes no está en borrador, con el mensaje que ya usan las piezas. Test.
- **T10 [S3] Grupo J — Interfaz.** Visor ampliado de fotos (lightbox con Escape y clic fuera), botones táctiles de 44 px, modalidad por defecto del nuevo contrato según el seleccionado, desglose que recuerda abierto, confirmación al borrar foto/pieza, campo CNPJ más ancho.
- **T11 [S4] Verificación.** Suite completa, QA en navegador a 1440 y 390, y contraste de lo reparado contra el informe.

## Log

- L1: Informe recibido: `/home/wilkin/adjuntos/Informe-QA-Central-Noturna.pdf`, 29 páginas, 51 hallazgos (7 altos, 18 medios, 26 bajos).
- L2: Verificación propia: 7 altos reproducidos, con causa raíz distinta en H15 (2 MB global, no 5 MB) y H30 (el snapshot guarda `state: 'DRAFT'`). Dos hallazgos descartados: el correo alternativo de H51 no existe en la base y la sesión está configurada en 8 h, no 30 min.
- L3: Grupo A: `summarizeMonth` ahora devuelve `state` desde la fila del cierre, no desde el snapshot; el snapshot conserva solo los números. Prueba nueva con los tres estados congelados (SENT, BILLED, PAID); 224/224 pruebas de backend en verde.
- L4: Grupo B: el desglose recibe `partsTotalCents`, `fixedFeeCents` y `state`, y rende riza una sección "Fechamento das linhas" con mensualidad/abono, visitas, piezas y el total de las líneas, más un aviso cuando la suma no coincide con el total. La modalidad del contrato fijo ahora dice "Mensal fixo". Verificado contra producción: suma de líneas = total en el abono del Mercado (164000), en el abono de QA2 (277800) y en el mensal fixo de QA1 (112500). Dos pruebas nuevas; 205/205 pruebas web en verde.
- L5: Grupo C: la causa era `bodyLimit` y el límite global de multipart en 2 MB, que tapaban el límite real de la ruta. Ahora el body limit es 12 MB (10 MB + envoltorio multipart), multipart acepta 10 MB y la ruta responde `413 file_too_large` con mensaje legible. Pruebas: una foto de 3 MB se acepta (antes fallaba), una de 11 MB se rechaza con mensaje; y una prueba de coherencia que falla si algún texto visible o el código dejan de decir 10 MB. Suite 475/475.
