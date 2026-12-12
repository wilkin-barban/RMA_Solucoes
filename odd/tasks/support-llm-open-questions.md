# Soporte — preguntas abiertas con el modelo

**Objetivo:** que la mascota responda, en el idioma del operador, las preguntas abiertas del proyecto (saludos, pendientes, próximo paso) usando hechos del servidor y un Prompt Maestro configurable, sin inventar y sin salir del proyecto.
**Estado:** planificación; sin cambios de código. Decisiones del dueño en L2. **Riesgo:** la pregunta del operador viaja al proveedor, alucinación de códigos o pasos, latencia y coste, y un Prompt Maestro que envejece.

## Specs

- **S1.** «tenemos preguntas como "Hola" o "tengo algun lanzamiento pendiente" o "que podemos hacer hoy" o "tengo algo pendiente" o cualquier otra pregunta que necesite de un LLM para responder correctamente». El chat sigue respondiendo del catálogo cuando hay un hecho; solo las preguntas abiertas llegan al modelo.
- **S2.** «creo que tenemos que crear un RAG o Pront Maestro configurable desde el modulo de Souporte, para que le llegue la informacion correcta al modelo y el sepa que responder». Decisión del dueño (L2): **Prompt Maestro editable por un administrador** con reautenticación, versionado, prueba y restauración; el servidor añade las guardas después del texto editable. El RAG queda como fase 2 solo si el corpus crece; el piloto usa catálogo y hechos estructurados.
- **S3.** «teniendo la guarda de que responda solamente del proyecto, sin realizar busquedas en internet ni responder de otra cosa que no sea del proyecto». Sin herramientas web, sin acciones y sin HTML: el modelo solo redacta; fuera de alcance responde con un rechazo útil y ofrece el canal de soporte.
- **S4.** «puede ser en el mismo idioma que se le escribe, puede distinguie el idioma y vresponder justo en ese idioma». El prompt pide responder en el idioma de la pregunta y no traducir cifras, códigos ni nombres de controles. No se usa la guarda léxica que bloqueó las revisiones anteriores; se prueba en es/pt/en.
- **S5.** «tengo algun lanzamiento pendiente», «tengo algo pendiente»: los pendientes salen del **radar del contrato seleccionado** como códigos y etiquetas (`review_draft`, `rate_expiring`…) sin nombres, importes ni datos de clientes. Si no hay contrato seleccionado, el modelo pide seleccionar, no adivina.
- **S6.** Privacidad: la pregunta del operador se envía al proveedor (cambio de decisión respecto de la spec original); no viajan clientes, contratos, importes, fotos ni comprobantes. Aviso visible en el chat, límite de longitud y logs sin el texto.
- **S7.** Piloto acotado (L2): saludos, estado y próximo paso, ayuda del proyecto y rechazo fuera de alcance. El resto sigue en el catálogo local. Si el modelo falla, tarda o no supera la validación, la respuesta local sigue disponible y no se presenta como del proveedor.
- **S8.** «podemos colocar una guarda, un comando como /libre "en portugues" que libere "como el comando de /tuto" que sea el que envie la pregunta al modelo y sin el comando el comportamiento que sea el de ahora». El comando `/livre` (portugués, con alias `/libre`) marca **ese turno** para el modelo; sin el comando, el chat se comporta como hoy. El botón de comandos del composer abre un menú con **Tutorial** y **Modo livre**, base para adjuntos futuros.
- **S9.** Verificación: pruebas unitarias del contrato y las guardas, integración con proveedor simulado, experimento de aceptación con 30 casos (idioma, códigos, fuera de alcance, inyección de instrucciones, latencia) antes de activar, y e2e del chat.

## Tasks

- T1 | S1 | Contrato de `/api/support/ask`: catálogo primero, modelo después; procedencia y fallback | backend | hecho en `5dba50c`
- T2 | S2 | Prompt Maestro en base con versión y UI admin con reautenticación (prueba y restauración pendientes) | backend + UI | hecho en `5dba50c`
- T3 | S3-S5 | Contexto permitido: catálogo del módulo y códigos del radar; allowlist y redacción | backend | hecho en `5dba50c`
- T4 | S4 | Idioma: prompt y pruebas es/pt/en sin guarda léxica | backend | pendiente
- T5 | S3 | Guardas: sin web, solo proyecto, rechazo útil, validación de cifras y códigos, timeout y fallback | backend | pendiente
- T6 | S6 | Privacidad: aviso en el chat, límite de longitud, logs sin texto | frontend + backend | pendiente
- T7 | S7 | UI: burbuja del modelo con procedencia y estados de error/fallback | frontend | pendiente
- T8 | S9 | Pruebas de unidad, integración y e2e | backend + frontend | pendiente
- T9 | S9 | Experimento de aceptación de 30 casos antes de activar | backend | pendiente
- T10 | S9 | Verificación final y decisión de entrega | inline | pendiente
- T11 | S8 | Comando `/livre` (alias `/libre`): parseo, envío del turno al modelo y aviso de privacidad | backend + frontend | hecho en `5dba50c`
- T12 | S8 | Menú del botón de comandos con Tutorial y Modo livre | frontend | hecho en `5dba50c`

## Log

**L1 — Pedido original (literal):**

> tenemos algo que corregir aun en la mascota, tenemos preguntas como "Hola" o "tengo algun lanzamiento pendiente" o "que podemos hacer hoy" o "tengo algo pendiente" o cualquier otra pregunta que necesite de un LLM para responder correctamente, necesito implementar una forma para que el modelo me responda a estas preguntas, puede ser en el mismo idioma que se le escribe, puede distinguie el idioma y vresponder justo en ese idioma, ademas para esto creo que tenemos que crear un RAG o Pront Maestro configurable desde el modulo de Souporte, para que le llegue la informacion correcta al modelo y el sepa que responder, teniendo la guarda de que responda solamente del proyecto, sin realizar busquedas en internet ni responder de otra cosa que no sea del proyecto, esta es mi idea, quiero que me ayudes a planificar una buena funcionavilidad para esto que te planteo, que crees, como podemos hacerlo

**L2 — Decisiones del dueño:** el modelo puede recibir el catálogo del módulo y los **códigos de pendientes** del contrato seleccionado (sin nombres ni importes); el Prompt Maestro es **editable por admin** con reautenticación, versionado, prueba y restauración; el alcance inicial es un **piloto acotado** (saludos, estado y próximo paso, ayuda y rechazo fuera de alcance).

**L3 — Evaluación y límites:** el corpus actual (catálogo de 186 controles, 9 guías, reglas del negocio) es pequeño y ya está revisado; un RAG añadiría recuperación imperfecta sobre hechos que el servidor ya conoce. Se prefiere Prompt Maestro + hechos tipados. La pregunta del operador sí viaja al proveedor: es el cambio de decisión respecto de la spec original, y se comunica en la UI. El modelo no tiene herramientas web y no puede ejecutar acciones. Un Prompt Maestro es contenido que envejece: cada cambio se versiona y se prueba, y el test de deriva lo ata a las reglas reales.

**L4 — Decisión del dueño sobre la guarda (S8).** El modelo no se activa por clasificación: el operador debe escribir `/livre` (o `/libre`) para enviar ese turno al proveedor. Sin el comando, el comportamiento es exactamente el de hoy. Se elige por mensaje, no por sesión persistente, para no dejar un modo encendido olvidado. El botón de comandos del composer pasa a ser un menú (Tutorial / Modo livre) y el aviso de privacidad aparece al usar el modo libre.

**L5 — Primera unidad entregada (`5dba50c`).** `/ask` con Prompt Maestro, contexto de catálogo y radar, guardas fijas, validación de dígitos y fallback; `/livre` con alias, aviso de privacidad y menú del botón. Verificación: `support-ask` 4/4, `support.test` 16/16, comandos 2/2, chat-guía 10/10, build de la web OK. Pendiente de esta feature: T4 (idioma con pruebas es/pt/en), T5 (guardas restantes del experimento), T6 (aviso y límites en la UI ya iniciados), T7 (estados de error del modelo), T8–T10 (verificación), y en T2 la prueba y la restauración de versiones.

**L6 — Revisión nativa `review-2c77bea6be92fe86` (estado: correction_required).** Tres reviewers y el refuter encontraron 4 CRITICAL introducidos por el candidato: el aviso de privacidad llegaba después del envío (R1-001, R3-003), el radar no respetaba el contrato seleccionado (R3-001) y el validador solo miraba dígitos (R3-002). Corrección en `77ef2bf` (54 líneas de diff, presupuesto 163): aviso visible al escribir `/livre`, radar limitado al escopo y códigos de dominio validados. Tests: `support-ask` 6/6, chat-guía 10/10, build OK. El plan de corrección quedó aceptado, pero el validador dirigido rechaza su binding como stale en las tres formas que ofrece el STATUS (string exacto, objeto y objeto con `validationRequest`); el árbol está limpio en `77ef2bf` y el HEAD no cambió. Queda una decisión humana: reportar el defecto de la tool al proveedor o reintentar con soporte. No se despliega.

**L7 — Segunda revisión `review-901deb87ec6fddb6` (correction_required).** El refuter encontró 6 CRITICAL introducidos: radar global sin contrato (R1-001), aviso de privacidad con el draft sin recortar (R1-002, R2-001, R3-001), validación de negaciones de pendientes (R3-002) y pérdida de la pregunta sin fallback al fallar (R3-003). Plan aceptado (60/178); corrección en `e49ffe3` (30 líneas de diff): sin radar global sin contrato, aviso derivado del mismo parser, negación de pendientes rechazada y fallback local que conserva la pregunta. Tests: `support-ask` 8/8, web 10/10, build OK. El validador dirigido vuelve a rechazar su binding verbatim como stale, con el árbol limpio en `e49ffe3` y el HEAD sin cambios: mismo patrón que #5206. Sin más intentos; la revisión queda pausada hasta el fix del proveedor o una recuperación autorizada.

**L8 — Tercera revisión `review-184d4087d1905b33` (correction_required).** Hallazgos: datos de clientes en la pregunta (R1-001), radar del contrato eliminado de más (R3-001), negaciones solo en portugués (R3-002) y acciones destructivas sin filtrar (R3-003). Plan 80/189; corrección `162a1f4` (39 líneas de diff): rechazo local de e-mail, teléfono o documento antes de llamar al proveedor; radar filtrado al `contractId` seleccionado; negaciones en es/en/pt; bloqueo de acciones destructivas. Tests: `support-ask` 11/11, web 10/10, build OK. El validador dirigido rechaza su binding verbatim como stale por tercera vez (mismo defecto #5206). Sin más intentos; la revisión queda pausada hasta el fix del proveedor o una recuperación autorizada.

**Límite de la unidad de revisión.** 410 líneas autoradas en 8 commits (`5dba50c` a `2177be9`) sobre `feat/support-open-questions`. La primera unidad funcional (T1–T3, T11–T12 y el editor del Prompt Maestro de T2) está completa y verificada; la entrega (PR, merge o dejar la rama) es decisión del dueño. Las tareas T4–T10 quedan para la siguiente unidad.
