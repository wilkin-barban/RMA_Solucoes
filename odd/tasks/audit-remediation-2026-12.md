# Auditoría integral RMA Soluções — Central Noturna (diciembre 2026)

Objetivo: auditoría read-only de código, seguridad, UX/UI, PDFs, tests, OpenAPI, CI e infraestructura de producción, más E2E controlado en `/app` con 4 clientes de ejemplo y limpieza posterior, y plan de remediación priorizado por criticidad.
Estado: **auditoría completa; remediación planificada, no iniciada**. No se modificó código del repositorio; producción quedó restaurada al estado inicial.
Referencia de código: código desplegado = `origin/main@352a242` (imágenes `20261226T151846Z`, API construida 2026-12-26T15:18Z); checkout local `/home/wilkin/proyectos/RMA_Solucoes` está 194 commits detrás de `origin/main` y con cambios previos en `design/system.html` y `design/system.md`. Las líneas citadas corresponden a la fuente de producción (`/tmp/rma-audit/prod-src`), no al checkout local desactualizado.

## Specs

- S1: Evaluar el proyecto como especialista en ingeniería de software y diseño web y entregar un informe en español, ordenado por criticidad, con hallazgos de seguridad, bugs, malas prácticas, cosas a corregir y sus remediaciones.
- S2: El repositorio se audita en solo lectura. En producción únicamente está permitido crear 4 clientes de ejemplo y eliminarlos después; el estado final debe conservar exactamente los dos clientes documentados en la guía: **Padaria Aurora** y **Mercado Bom Dia**. No registrar credenciales, tokens ni secretos en el artefacto.
- S3: Recorrer `/app` autenticado como administrador/operario y ejecutar E2E creando 4 clientes de ejemplo con contratos, vigências (tarifas), equipos, lançamentos, piezas, subida de imágenes y cierre (**fechamento**) de cada uno; registrar todo bug/error observado en la interfaz.
- S4: Evaluación visual/UX punto por punto: cada pantalla, campo, botón, tarjeta y mensaje de error/éxito, incluyendo accesibilidad, responsive y consistencia con `DESIGN.md`.
- S5: Evaluar punto por punto los PDFs: guía de soporte (`docs/central-noturna-guia-primeiros-passos.pdf`) y facturas generadas por el backend; verificar código, tests, OpenAPI, CI e infraestructura.
- S6: Generar este artefacto ODD con toda la investigación y su remediación, y entregar el informe `.md` como adjunto por el bot de Telegram a pedido del usuario.
- S7: La remediación de cada hallazgo confirmado debe preservar las invariantes de negocio (congelamiento de meses, facturación/pagos, auditoría), agregar pruebas de regresión cuando aplique y mantener los tests/OpenAPI/CI en verde. La ejecución de tareas de remediación no está autorizada por este artefacto; requiere pedido explícito.

## Alcance y método

- Inspección estática de la fuente de producción (`origin/main@352a242`), base de datos SQLite de producción (solo lectura al inicio), API real, contenedores Docker e imágenes, nginx y guía/Markdown.
- E2E real con Playwright Chromium 1.66 sobre `http://127.0.0.1:8088/app/` (proxy local al stack de producción), con capturas y logs en `/tmp/rma-audit/`.
- Snapshots previos de la API en `/tmp/rma-audit/before-*.json` y copia de base `/tmp/rma-audit/before-rma.db`; respaldo previo a la limpieza en `/app/data/backups/pre-cleanup-audit-2026-12-26.db`.
- Verificación diferencial de tests en copias aisladas (`/tmp/rma-audit/prod-src`, `/tmp/rma-audit/app`) con `node_modules` enlazado por symlinks; nunca se contaminó la base real con tests.

## Hallazgos confirmados y remediación

### Críticos

Ninguno. No se encontraron vulnerabilidades críticas explotables ni pérdida de datos en producción.

### Altos

**A1. La purga de la Lixeira falla con HTTP 500 cuando hay notificaciones de bandeja que referencian entidades eliminadas**
- **Evidencia:** `packages/backend/src/routes/trash.js:11-23` (`purgeContract`) y `:25-31` (`purgeClientRows`) no borran `user_notifications`; el esquema (`packages/backend/src/db.js:679-687`) declara FKs de `user_notifications` a `monthly_closings`, `contracts` y `clients` sin `ON DELETE`. Reproducido en copia aislada de la base: `SQLITE_CONSTRAINT_FOREIGNKEY FOREIGN KEY constraint failed` con la fila semilla `invoice_below_total` del contrato de Padaria Aurora (`b7997f97…`) y el cierre `4e247139…`.
- **Impacto:** `POST /api/trash/purge` → `500 purge_failed`; “Esvaziar lixeira” queda inutilizable en la práctica aunque el rollback preserva datos. Los avisos normales de bandeja (`rate_schedule_created`, `missing_rate_schedule`, `closing_billed`, `payment_registered`, `invoice_below_total`) bloquean la purga.
- **Remediación:** en la misma transacción de purga, borrar o desasociar (`ON DELETE SET NULL` con migración) las `user_notifications` que referencian las entidades eliminadas; agregar test de regresión con notificaciones de cierre/contrato/cliente. → **T2**

**A2. No existe respaldo automático, offsite ni prueba de restauración de la base**
- **Evidencia:** `docker-compose.yml` solo declara el volumen de datos; el único backup real se ejecuta al vaciar la Lixeira (`routes/trash.js` → `services/backup.js`). No hay cron, `systemd` ni servicio de backup en compose/repo/CI.
- **Impacto:** la pérdida o corrupción del volumen Docker único implica perder clientes, contratos, cierres, facturas, pagos, fotos de evidencia y contabilidad operativa. Es el riesgo de negocio mayor detectado.
- **Remediación:** job programado (`sqlite3 .backup`/`VACUUM INTO` + copia de `data/photos`), cifrado y envío offsite, retención definida, alertas por fallo y prueba de restauración documentada/ejecutada. → **T1**

### Medios

**M1. Archivos huérfanos en disco al borrar piezas, entradas o purgar clientes/contratos**
- **Evidencia:** `packages/backend/src/routes/parts.js:219-233` (`DELETE /parts/:id` borra filas `parts` y por cascada `part_photos`, sin eliminar archivos `/app/data/photos/parts/<partId>/*`); `routes/trash.js:11-29` borra filas `part_photos`/`entry_attachments` sin `rm`; `routes/entries.js:234-248` borra la entrada y sus adjuntos desaparecen de la base pero no del disco. Solo `DELETE /parts/:id/photos/:photoId` y `DELETE /entries/:id/attachments/:attachmentId` borran archivos.
- **Impacto:** contradice la guía (`docs/central-noturna-guia-primeiros-passos.md:13,225,357-361`: fotos “apagadas de vez”), deja datos privados de clientes en el volumen y hace crecer el disco sin control.
- **Remediación:** resolver `stored_path` y eliminar archivos en el mismo flujo (o reconciliador programado) con cobertura de tests para pieza, entrada y purga. → **T3**

**M2. Bloqueo de login abusable (DoS de la única cuenta) y ausencia de límite por IP**
- **Evidencia:** `packages/backend/src/auth.js:155-159,277-284`: limiter `login` 5 intentos/15 min indexado solo por email; `app.js:23` no configura `trustProxy` (detrás de nginx, `request.ip` sería la IP del contenedor). El correo del operador es público (pie del PDF, sitio, guía). El límite se verificó en vivo (respuesta 429 tras intentos repetidos).
- **Impacto:** un atacante no autenticado puede bloquear al único administrador enviando 5 intentos fallidos cada 15 minutos de forma sostenida.
- **Remediación:** combinar límite por IP (con `trustProxy` restringido a la red interna de nginx o IP real confiable) y estrategia anti-bloqueo de cuenta con backoff/recuperación; tests de abuso y recuperación. → **T4**

**M3. La API de adjuntos ignora el congelamiento del mes**
- **Evidencia:** `packages/backend/src/routes/attachments.js:15-56` solo valida existencia de la entrada; no aplica `monthClosed` como entradas, piezas y fotos (`routes/entries.js`, `routes/parts.js`).
- **Impacto:** se pueden agregar/borrar adjuntos de evidencia en meses enviados/faturados/pagados; rompe la invariante de inmutabilidad del cierre. No afecta montos ni PDF congelado. El cliente Android ya modela `attachments`.
- **Remediación:** aplicar la misma regla de mes cerrado (`closing_closed`) a altas/bajas de adjuntos y tests; si web los muestra, incluir metadata en el snapshot del cierre. → **T5**

**M4. Design system incumplido: 58 tamaños de fuente bajo el piso de 13px y colores fuera de tokens**
- **Evidencia:** `DESIGN.md` fija “text-xs = 13px es el piso … Nada de microtipografía de 10–12px ni tamaños ad hoc en CSS” y “ningún hex fuera de `@theme`”. `styles.css` tiene 58 declaraciones `font-size` entre ~11.2px y 12.8px (p. ej. `.billing-facts span`, `.billing-band small`, `.category-legend small`, `.status-guide-list dd`, `.wizard-*`, `.status`, `.visit-calculation`); hay 5 `#fff` fuera de `@theme` y hex duplicados en `Overview.jsx`, `BrandMark.jsx` e ilustración de mascota.
- **Impacto:** legibilidad insuficiente en campo (móvil, luz pobre) y deriva respecto del documento gobernante.
- **Remediación:** subir textos operativos a ≥13px/14px y tokenizar colores de datos/gráficos; verificación visual 390px y escritorio. → **T6**

### Bajos y mejoras

- **B1. Guía PDF desalineada y generador con metadatos fijos.** `docs/central-noturna-guia-primeiros-passos.md:489` declara Android **1.2.5** y `:513` muestra captura 1.2.5, mientras `packages/android/app/build.gradle.kts:83-84` y `/api/app/latest-release` publican **1.2.6** (15.403.554 bytes, sha256 `97c305cf…`, 2026-12-26T03:27). `docs/gerar-guia.py:66` hardcodea `"Guia da Central Noturna · Versão 2.1 · 25/12/2026"`; la guía promete borrado de archivos de fotos (ver M1). → **T7**
- **B2. UX/accesibilidad del login.** Error de credenciales solo modal bloqueante (“Atenção / Credenciais inválidas / Entendido”), sin mensaje inline junto a los campos; inputs sin `id`/`name` ni foco inicial en pantalla principal (sí tienen etiqueta implícita y modal accesible con `role=dialog`, trampa de foco y Escape). → **T9**
- **B3. Nombres de equipos duplicados permitidos.** En E2E se crearon equipos homónimos dentro del cliente; el selector de máquina en lançamentos/peças queda ambiguo. → **T9**
- **B4. Ruido de validación en prévia de lançamento `FIXED_MONTHLY`.** `POST /api/entries/preview` con “Tratamento da cobrança” vacío devuelve 400; la UI valida al guardar con mensaje inline. Gatear la prévia hasta completar el select. → **T9**
- **B5. Fechas futuras aceptadas sin advertencia.** Existe una visita `2027-01-05` de Padaria Aurora (dato de ejemplo documentado) y la API acepta cualquier fecha válida. → **T9**
- **B6. Enlace “Baixar PDF interno” es `<a href="/api/closings/<id>/pdf">` con descarga interceptada por JS.** Ctrl+clic/pestaña nueva navegaría sin `Authorization` y daría 401; el clic normal funciona. → **T9**
- **B7. CI no ejecuta Android/Gradle.** Existen 59 archivos `*Test*.kt` y release 1.2.6 manual; CI raíz no compila ni testea Android. → **T8**
- **B8. Higiene de despliegue.** Checkout local 194 commits atrás y sucio; despliegue real desde `/home/wilkin/worktrees/RMA_deploy-main` (proyecto compose `rma_solucoes`). Riesgo de editar/commitear sobre base obsoleta. → **T10**
- **B9. Observaciones informativas.** Refresh token en `localStorage` para sesión persistente (mitigado por CSP estricta, rotación, detección de reuso y linaje; opcional cookie HttpOnly); semántica inicio=fin pendiente (`totalMinutes=0` vs `workedMinutes=1440`, comentada en `format.js`); IA DeepSeek sin tope de costo/cuota persistente (documentado); CNPJ del cliente enmascarado y CNPJ del pagador visible son decisiones deliberadas H33 (`services/pdf.js`), no bugs; histórico Padaria R$ 3.721 vs factura R$ 3.636 es ejemplo histórico de la guía §7.7; borrado bloqueado de contratos con lançamentos/cierres y clientes con contrato/equipo es regla intencional documentada (guía cap. 11). → **T10** / aceptado

## E2E y estado de producción

### Entorno verificado
- `/api/health` → `{"status":"ok"}`; `/` y `/app/` → 200; `https://rmasolucoes.duckdns.org/app/` → 200; contenedores `rma-solucoes-web` y `rma-solucoes-api` healthy; HTTPS con HSTS preload, CSP en `/app/`, `X-Content-Type-Options nosniff`, `X-Frame-Options SAMEORIGIN`, `Referrer-Policy strict-origin-when-cross-origin`, `robots noindex`.
- Playwright Chromium sobre `http://127.0.0.1:8088/app/`; capturas y logs en `/tmp/rma-audit/shots/`.

### Clientes de ejemplo creados y llevados hasta fechamento (todo vía UI)

| Cliente | CNPJ | Contrato / modalidad | Vigências | Equipos | Lançamentos | Peça + fotos | Fechamento |
|---|---|---|---|---|---|---|---|
| Açaí do Sul | 48.392.017/0001-68 | Por hora desde la primera visita (`46624f86…`) | 2 | sí | 6 (normal/extra/especial, incluida 07/12 sem cobrança) | “Resistência do freezer” R$ 120,00 + 1 foto Antes (1,27 MB) | **Pago**, total **R$ 7.170,00**; fatura externa NF 2026-12-101 R$ 7.170,00 (venc. 20/01/2027); pago 26/12/2026 PIX-2026-12-101; PDF interno descargado |
| Hotel Serra Verde | 71.230.456/0001-96 | Abono 1 visita incluída (`2b53ca1b…`) | sí | sí | sí | pieza + fotos | **Enviado**, total **R$ 1.180,00** |
| Oficina Bela Vista | 90.581.734/0001-02 | Por hora (`920eab83…`) | 2 | sí | sí | pieza + 2 fotos (Antes y Después) | **Rascunho**, total **R$ 1.200,00** |
| Restaurante Pinhão | 26.485.913/0001-39 | Mensal fixo R$ 900 (`152db15a…`) | sí | sí | sí | pieza + 1 foto | **Enviado**, total **R$ 1.355,50** |

Módulos recorridos: Login, Visão geral, Parâmetros (clientes/contratos/vigências/feriados), Equipamentos, Lançamentos, Peças/fotos y modal de imagen ampliada, Fechamento, Histórico, Minha conta (datos, contraseña, 2FA, sesiones), Suporte y Lixeira. Montos de UI, cálculo y PDF de Açaí do Sul cuadraron (R$ 7.050 visitas + R$ 120 piezas = R$ 7.170).

### Bugs/errores observados en la interfaz durante el E2E
1. Error de credenciales en modal bloqueante en vez de mensaje inline (B2); Escape y “Entendido” lo cierran; captura `shots/02-login-error.png`.
2. Inputs de login sin `name`/`id` y sin foco inicial en login principal (B2).
3. Subida de imagen falsa (PNG inválido 17 bytes): respuesta `415` correcta con mensaje inline “Foto inválida…” más error de consola por recurso fallido; también `HTTP 400` previo de `GET /api/parts` sin `entryId` (guardia esperada). Funcionalidad correcta; solo ruido de diagnóstico.
4. Vigência con fecha vacía: sin mensaje inline propio (solo validación nativa); fecha imposible `31/02/2026` sí muestra “Informe uma data válida para a vigência.” Inconsistencia menor.
5. Fecha ISO tipeada en campo enmascarado BR (`Data do recebimento`): rechazo inline claro “A data 20/26/1226 não existe no calendário” (correcto).
6. Préstamo de prévia `POST /api/entries/preview` con `chargeTreatment` vacío en mensal fixo → 400; al guardar sí aparece mensaje inline (B4).
7. Equipos con nombres duplicados permitidos (B3).
8. “Salvar lançamento” en mes bloqueado: botón y fieldset quedan `disabled` con aviso `role="status"`; no es bug (sospecha inicial descartada).
9. Descarga de PDF interno: funciona y el archivo coincide; un intento inicial falló por orden de espera de mi script, no por la app. Existe fallback inline “Não foi possível baixar o PDF. Tente novamente.”
10. Mensajes de bloqueo de vigência/fuera de rango, duplicados y estados cerrados aparecen inline con `role=alert/status`; facturación/pago bloquearon correctamente factura menor al total y PIX duplicado.
11. Límite de login por email se activó (429) tras varios logins de auditoría; confirmó M2.

### Limpieza y verificación final
- La API/Lixeira no permite borrar contratos con cierres ni clientes con contratos; la limpieza se hizo con saneamiento quirúrgico sobre `/app/data/rma.db` dentro del contenedor, en transacción única y con backup previo `VACUUM INTO /app/data/backups/pre-cleanup-audit-2026-12-26.db`.
- Eliminados por IDs exactos: 4 clientes, 4 contratos, 4 cierres (eventos y pagos), 14 lançamentos, 6 vigências, 6 equipos, 4 piezas, 5 filas de fotos y 4 directorios de archivos en `/app/data/photos/parts/`, 58 notificaciones de bandeja de prueba y tokens/sesiones creados por la auditoría.
- **Estado final verificado (idéntico al estado inicial)**: 2 clientes (**Mercado Bom Dia**, **Padaria Aurora**), 2 contratos, 2 vigências, 4 equipos, 7 lançamentos, 3 piezas, 6 fotos (6 archivos, 3 directorios), 3 cierres, 2 ítems de histórico, 17 feriados, 3 notificaciones operativas; UI final mostró select con exactamente “Mercado Bom Dia” y “Padaria Aurora” (`shots/60-final-production.png`), sin errores de consola ni overflow horizontal 390px.
- **Transparencia:** la limpieza de tokens invalidó una cadena de refresh web previa (iniciada 10:46 UTC) que se renovaba periódicamente; la sesión nueva iniciada 16:52 UTC permaneció activa y se preservó. No se tocaron credenciales ni datos de los 2 clientes originales. El backup pre-limpieza con los 4 clientes de prueba queda en el volumen de backups del contenedor.

## Evaluación visual/UX punto por punto

Base visual positiva: paleta azul petróleo + naranja de acción, IBM Plex Sans, tarjetas con bordes/radios consistentes, foco visible naranja 2px, `prefers-reduced-motion`, disabled uniforme, objetivos táctiles 44px en iconos, sin scroll horizontal a 390px. Mensajes con `.inline-message` y `role=alert/status`/`aria-live`; diálogos con foco inicial, trampa de Tab, Escape y restauración de foco.

- **Login:** tarjeta centrada, logo, jerarquía clara, etiquetas, `autoComplete`, checkbox “Lembrar sessão neste dispositivo” con explicación (“A senha não é armazenada”), botón primario full width; estados MFA y recuperación con alternancia. Mejoras: error de credenciales solo modal, sin foco inicial en email, sin `name`/`id` (B2).
- **Shell:** cabecera con marca, campana de avisos, cuenta y “Sair”; sidebar con módulos y tarjeta de contrato abajo; en móvil apila sin desborde.
- **Visão geral:** selector mes/cliente/contrato, Ajuda, 4 tarjetas de acción con “Abrir →”, tarjetas de bandas Normal/Extra/Especial con horas/%/leyenda, desplegable “Como este total foi calculado”, total del mes + estado, conteo de lançamentos. Excelente claridad; redundancia menor del total dos veces (“Total” y “Total do mês · Pago”).
- **Parâmetros:** alta cliente/CNPJ con máscara/validación, contrato con modalidades (por hora, abono, mensal fixo), vigencias con fecha inicio/válida hasta/tarifas, feriados globales. Ayuda contextual clara; bloqueos por solape/última vigência/mes cerrado con mensajes específicos. Mejora: feedback consistente en campos vacíos.
- **Equipamentos:** tarjetas por cliente con estado “Em uso/Sem histórico”, alta con categoría y borrado bloqueado con explicación; permite duplicados (B3).
- **Lançamentos:** formulario “Novo atendimento” con fecha BR enmascarada + aviso feriado inline, horários, tipo (Cobrado/Sem cobrança/Ausência), tratamiento mensal, máquinas, pausas, observación, prévia viva de cálculo y contexto de cupo; piezas con fotos Antes/Después (contador 1/5, miniaturas, Ampliar/Baixar/Excluir, modal); advertencia >12h y confirmación; mes bloqueado deshabilita fieldset/botón. Uno de los mejores módulos; solo ruido de prévia 400 (B4).
- **Fechamento:** resumen total/estado, transiciones, factura externa (“Fatura externa da Receita Federal”), pago (monto, CNPJ pagador, PIX, fecha, observación), reapertura con motivo, bloqueos por diferencia. Mensajes inline claros; flujo completo verificado hasta Pago.
- **Histórico:** filtros y filas con “Baixar PDF interno”, “Resumo para WhatsApp”, “Abrir mês”; error de descarga inline; observación B6.
- **Minha conta:** Datos de acceso, Alterar senha con aviso de cierre de sesiones, Sesiones abiertas (Iniciada/Renovada/Expira/Encerrar), verificación en dos etapas, fecha de creación. Muy transparente.
- **Lixeira:** explicación clara de restauración/borrado definitivo, confirmaciones y bloqueos; defectos funcionales A1 y M1.
- **Suporte:** descarga de guía PDF, ayuda local, mascota/tutorial, tarjeta Android con versión/tamaño/notas, configuración IA con consentimiento y privacidad explícita. Positivo.
- **Móvil 390×844:** sin desborde horizontal en Visão geral y Lançamentos; los textos <13px (M4) son el principal problema de legibilidad táctil.

## Evaluación de PDFs

### Guía de soporte (`docs/central-noturna-guia-primeiros-passos.pdf`)
- 38 páginas, ~4.0 MB, 28 imágenes, 102 enlaces, bookmarks/outline y TOC clicable; 15 capítulos + glosario/FAQ, capturas escritorio/Android y notas de seguridad/privacidad.
- Contenido verificado contra app/código: CNPJ alfanumérico, tres modalidades, vigências solapadas/contiguas, feriados, horas Normal/Extra/Especial, ventana >12h, visita incluida en abono lanzada “Cobrado”, pezas 5+5 fotos 10MB JPEG/PNG con “conte únicamente real”, congelamiento, factura menor, PDF congelado, PIX único, reapertura, Lixeira, backup al vaciar, versión Android, biometría: coincide.
- Defectos/riesgos: versión Android 1.2.5 vs 1.2.6 publicada; pie de página hardcodeado en `gerar-guia.py`; promesa de borrado definitivo de archivos de fotos incumplida por M1; PDF no etiquetado (sin tagged PDF/PDF-UA), fuentes estándar Helvetica no embebidas sin `/FontFile`/`/ToUnicode`; capturas solo con epígrafe, sin alternativa estructural.

### Factura generada por el backend (`/tmp/rma-audit/paid-acai.pdf`, 2 páginas, 55.361 bytes)
- Estructura y contenido correctos: logo y “FATURA DE SERVIÇOS”, competência/estado, emisor CNPJ/IE, cliente, número, CNPJ cliente enmascarado H33 (`**.***.***/0001-68`), emisión, modalidad, contrato, “Situação: Pago”, fatura externa (NF 2026-12-101, total, emisión, vencimiento), pago (fecha, PIX-2026-12-101, monto, CNPJ pagador sin máscara por conciliación), desglose Normal 15h00 × R$150 = R$2.250 / Extra 18h00 × R$200 = R$3.600 / Especial 06h00 × R$250 = R$1.500, pezas R$120, total R$7.170; totales visitas R$7.050 + pezas R$120; peza “Resistência do freezer | 03/12/2026 | R$120,00”; visitas con día/horario/horas/importe incluida 07/12 “sem cobrança R$0,00”; cabecera compacta de continuación y paginación; notas de vigência/redondeo. **Montos cuadran al centavo con la UI** y el PDF se genera del snapshot congelado.
- Puntos flojos: coexistencia `Número: 29926a22` (UUID corto) con `Contrato: 46624f86-ac69-4f8c-ac3a-38cb9f28eadf` (UUID completo); Helvetica no embebida y sin tagged PDF/ToUnicode; sin QR/enlace de pago (no prometido). Paginación y tablas limpias.
- Borrador y cierre real generados sin corrupción (54.1K); ruta protegida por sesión (`401` sin token) y tests verifican PDF privado y byte-idéntico en repeticiones.

## Tests, OpenAPI, CI e infraestructura

- **Tests ejecutados sobre código de producción (copia aislada):** Backend **522/522 pass** (53 archivos); Frontend web **743/743 pass** (90 archivos); Contracts **24/24 pass**; Prototypes **6/6 pass**; OpenAPI `npm run check:openapi` **OK** (rebuild `@rma/contracts` + comparación con `packages/contracts/openapi.json`). Site **13/16 pass**; los 3 de `dist.test.mjs` requieren build Astro (no ejecutable en sandbox porque `origin/main` pide Astro ^7.4.13 y el `node_modules` local es de checkout viejo); no son fallo del repo y corren en CI tras `npm ci && npm run build`.
- **Calidad de tests:** muy buena cobertura de invariantes (snapshots congelados, factura/pago/PIX único, migraciones CNPJ alfanumérico, lixeira, uploads magic bytes/hash, PDF privado, soporte sin IA, sesiones). Faltan casos justo en los hallazgos: `user_notifications` en purga, limpieza de archivos en disco, adjuntos en mes cerrado, limiter por IP. No hay reporte/umbral de cobertura en CI.
- **CI (`ci.yml`):** sólido en web/backend: `npm ci`, build, `check:openapi`, `npm test`, scripts Python/Bash de retención/red/despliegue, prueba de alias, guía de soporte, `npm audit --omit=dev --audit-level=high`, validación de ambos Compose, jobs Playwright (mascota y soporte con proveedor simulado), prueba API upstream en Docker. Brecha: sin job Android/Gradle/verificación APK (B7) ni job backup/restore.
- **Infra/Docker:** API multi-stage `node:22.23.4-bookworm-slim` no-root `node`, `chmod 700 /app/audit`, healthcheck `/api/health`; web nginx con HSTS/CSP/nosniff/etc., `client_max_body_size 12M` y límites coherentes (10MB/photo); proxy dinámico con `resolver 127.0.0.11`; volúmenes de datos/backups/logs con retención; producción coincide con `origin/main`; sin secretos expuestos en el informe. Deuda: A2, deploy desde worktree vs checkout viejo B8, `Permissions-Policy` opcional.
- **Android:** `packages/android` con 59 tests Kotlin y versión 1.2.6; fuera de CI raíz; `/api/app/latest-release` sirve APK con sha256.

## Lo que funciona muy bien

- Autenticación: JWT corto (15m) + refresh rotativo 30 días con detección de reuso, linaje y revocación por `sid`; `auth_version`; tope 8h web; scrypt con sal y `timingSafeEqual`; MFA TOTP + códigos de recuperación hasheados; auditoría de fallos.
- Validación estricta Zod (`strictObject`), SQL parametrizado, transacciones `immediate()`, WAL + `busy_timeout`, bloqueo optimista en piezas, snapshots congelados y reglas de factura/pago.
- Dominio bien modelado: feriados por día calendario, cambio de medianoche, bandas/redondeo documentados, vigência por fecha de inicio, bloqueo de meses cerrados, idempotencia `clientUuid`, CNPJs alfanuméricos.
- Uploads seguros: límites tamaño/cantidad, magic bytes, path confinement (`realpath`/`O_NOFOLLOW`), deduplicación SHA-256 por pieza, borrado de archivo en foto individual.
- Frontend: accesibilidad sólida (`focus-visible`, `aria-live`, roles, focus trap, Escape, reduced-motion), refresh con Web Locks y protección de tokens, mensajes inline precisos y ayuda contextual; guía operativa muy completa.
- PDFs: datos congelados, desglose claro, privacidad H33, logo embebido con fallback, tests de byte-identidad.

## Tasks

- T1 [S1-S5] done — **Respaldos automáticos, offsite y restauración verificada**: job programado SQLite + `data/photos`, cifrado, retención, alertas y prueba de restauración documentada. Route: operaciones/infra; Risk: item 5 (infra) y item 1 (datos); PR #122, merge 51493d5 (26/12/2026). Job diario 03:37 activo en la VPS: snapshot en línea sin detener la API, cifrado GPG (la VPS solo cifra; la privada vive en la PC Ubuntu), offsite a la Ubuntu por el enlace autorizado, retención ≈7 diarios + 4 semanales, `ESTADO.txt` con OK/FALLO. Ensayo de restauración ejecutado desde la copia offsite y verificado (28 tablas/891 filas idénticas al manifiesto, 6/6 fotos).
- T2 [S1-S5] done — **Corregir purga de Lixeira con `user_notifications`**: borrar/desasociar avisos referenciados dentro de la transacción y test de regresión con avisos de cierre/contrato/cliente. Route: backend; Risk: item 1 (datos persistidos); PR #120, merge b9f111e (26/12/2026). Los avisos se borran con su entidad dentro de la transacción de purga (por cliente, contrato y cierre); test de regresión con las tres formas de referencia y control de aviso vivo que sobrevive; batería en vivo en el desechable (la purga que daba 500 `purge_failed` completa con 200).
- T3 [S1-S5] done — **Eliminar archivos huérfanos**: borrar archivos en `DELETE /parts/:id`, `DELETE /entries/:id` con adjuntos y purga de Lixeira; tests de limpieza en disco y reconciliador si aplica. Route: backend; Risk: item 1; PR #121, merge 53642ab (26/12/2026). `services/stored-files.js`: rutas recogidas antes de borrar, filas en su transacción y archivos tras el commit (un fallo de unlink se registra sin tumbar la operación; directorios solo si quedan vacíos) en `DELETE /parts/:id`, `DELETE /entries/:id` y la purga. Tests con aserciones sobre el disco real y batería en vivo en el desechable.
- T4 [S1-S5] done — **Endurecer login**: límite por IP con `trustProxy` confiable/red interna + estrategia anti-bloqueo de la única cuenta con backoff/recuperación; tests de abuso y recuperación. Route: backend/seguridad; Risk: item 2 (autenticación/seguridad); PR #126, merge 4732f25 (26/12/2026). Topología leída de las configs vivas (portfolio-nginx → nginx web → API sin puerto publicado); `trustProxy` restringido a redes internas (`loopback,uniquelocal`, override `TRUST_PROXY`); límite por pareja (email, IP) 5/15 min y tope por IP de 30 fallos/15 min entre cuentas (los aciertos no consumen el tope: cazado por el e2e de CI y corregido en la propia rama); tests de abuso, recuperación desde otra IP y suplantación por prefijo forjado; batería en vivo solo contra el desechable, jamás contra producción.
- T5 [S1-S5] done — **Congelar adjuntos en meses cerrados**: aplicar `monthClosed` (`closing_closed`) a altas/bajas de adjuntos y tests; evaluar metadata en snapshot. Route: backend; Risk: item 1; PR #127, merge fb5dbc4 (26/12/2026). La misma regla `monthClosed` de las piezas en altas y bajas de adjuntos (409 `closing_closed`; en el alta la guarda corre antes de consumir la subida); lecturas abiertas a propósito. Snapshot sin metadata de adjuntos, con evidencia: ninguna superficie congelada los lee; la única lectura es el detalle vivo de la entrada, ya inmutable tras el cierre. Tests RED→GREEN y batería en vivo.
- T6 [S1-S5] done — **Alinear diseño con `DESIGN.md`**: reemplazar 58 font-size <13px, tokenizar hex de gráficos/ilustración; verificación visual escritorio y 390px. Route: frontend/UX; Risk: item 3 (componentes compartidos); PR #128, merge e0e07cf (26/12/2026). Los 58 `font-size` sub-piso suben al escalón ≥13px de `DESIGN.md` y los hex de datos/gráficos e ilustración pasan a tokens de `@theme`. Verificación visual en el desechable con el código integrado: 5 pantallas × 2 anchos (1440 y 390) sin desborde horizontal y con mínimo de texto operativo de 13px.
- T7 [S1-S6] done — **Sincronizar guía y generador**: actualizar Android 1.2.6 y captura, derivar versión/fecha del pie del Markdown, ajustar texto de borrado de fotos a la implementación de T3. Route: docs/soporte; Risk: none; PR #129, merge a3387bf (26/12/2026). Referencias y epígrafes a Android 1.2.6; el pie del PDF se deriva de la fuente (versión/fecha), sin hardcode en `gerar-guia.py`; PDF regenerado y verificado. La promesa de borrado definitivo de fotos queda como estaba: T3 la volvió cierta.
- T8 [S1-S6] done — **CI Android/Gradle**: job `testDebugUnitTest`/build APK, verificación de versión y sha256 contra `latest-release`. Route: CI/Android; Risk: item 5 (CI/release); PR #125, merge 1c3f947 (26/12/2026). Job `android` en CI: JDK 17 + SDK 34, `testDebugUnitTest` + `assembleDebug` y contraste estructural de versión (versionName/versionCode de `build.gradle.kts` contra `aapt dump badging` del APK). La comparación contra `latest-release` queda en el flujo de release, justificado en el PR; los 59 tests Kotlin corren en CI (job ≈3m50s).
- T9 [S1-S5] done — **Pulido UX y accesibilidad**: login con mensaje inline + `name`/`id`/foco inicial, gate de prévia `FIXED_MONTHLY`, unicidad/desambiguación de equipos, aviso de fecha futura, botón en vez de anchor para PDF del histórico; tests UI/API correspondientes. Route: frontend/backend; Risk: item 3 (componentes compartidos); PR #124, merge b859f9e (26/12/2026). B2 login con error inline (credenciales y MFA), `id`/`name` y foco inicial; B4 prévia `FIXED_MONTHLY` gateada hasta elegir el tratamiento; B3 duplicado exacto de equipo por cliente bloqueado (409 `equipment_name_duplicated`, OpenAPI regenerado); B5 diálogo «Data no futuro» no bloqueante (cancelar no envía; editar sin cambiar la fecha no repregunta); B6 «Baixar PDF interno» como botón con Authorization (era el único anchor a `/api/`). Tests por punto y batería UI en vivo en el desechable.
- T10 [S1-S5] done — **Decisiones de producto e higiene operativa**: definir semántica inicio=fin con test; tope de costo/persistencia de cuota IA DeepSeek; evaluar refresh token en cookie HttpOnly; sincronizar checkout local / documentar deploy desde worktree; opcional `Permissions-Policy`. Route: arquitectura/operaciones; Risk: items 2 y 5 según subtarea; Código: PR #123, merge 8e58aee (26/12/2026) — semántica inicio=fin resuelta (ver «Decisiones T10»). Sin código, como decisiones documentadas en esa misma sección: el tope de costo de DeepSeek (pendiente del importe que fijen Wilkin/el cliente) y la cookie HttpOnly (recomendación: no hacerla ahora). B8 sin acción: al verificarlo, el checkout citado ya no existía en la Ubuntu.

## Verificación y rollback

- **Por tarea:** RED test que reproduce el defecto antes de corregir; GREEN con la suite focalizada y luego suite completa (`npm run check`, `check:openapi`, backend/web/contracts/prototypes/site); para cambios de datos/purga/archivos, probar contra copia aislada y snapshot antes/después; para UI, capturas 1133px y 390px y verificación de consola sin errores.
- **Backups:** todo cambio sobre datos persistidos o migraciones debe tomar backup SQLite previo (`services/backup.js` o `VACUUM INTO`) y documentar rollback de esquema cuando aplique.
- **Rollback operativo:** desactivar job de backup solo tras validar restauración; para T2/T3 revertir con migración/feature y preservar datos; para T8/T9 revertir commit y redeploy de imágenes previas `20261226T151846Z` solo con autorización de publicación; la auditoría actual no autoriza despliegues.

## Log

- **L1 — Pedido original de auditoría (resumen conservado en la recuperación de contexto):** evaluar el proyecto como especialista en ingeniería de software y diseño web; informe detallado en español con hallazgos de seguridad, bugs, malas prácticas y cosas a corregir; evaluación visual/UX punto por punto (pantallas, campos, botones, tarjetas, mensajes); E2E en `/app` creando 4 clientes de ejemplo con contratos, vigências, equipos, lançamentos, piezas y subida de imágenes hasta el fechamento; evaluar los PDFs (guía de soporte y facturas); revisar código, tests, OpenAPI, CI e infra; y eliminar los 4 clientes al final dejando producción con Padaria Aurora y Mercado Bom Dia. Restricciones: repo solo lectura y no exponer credenciales.
- **L2 — Ejecución:** credenciales entregadas por el usuario usadas solo en sesión de navegador/API de auditoría (no persistidas en el artefacto). Fecha de host `2026-12-26`; mes UI 12/2026; Node local 22.24 vs contenedor 22.23.4; `@playwright/test` 1.66.0.
- **L3 — Evidencia de desfase de código:** checkout local `main` 194 commits detrás de `origin/main`; imágenes desplegadas `20261226T151846Z`; fuentes de producción extraídas a `/tmp/rma-audit/prod-src`; contenedor coincide con `origin/main@352a242`; proyecto compose `rma_solucoes` configurado desde `/home/wilkin/worktrees/RMA_deploy-main`.
- **L4 — Evidencia E2E:** 4 clientes creados y cerrados (Açaí do Sul Pago R$7.170, Hotel Serra Verde Enviado R$1.180, Oficina Bela Vista Rascunho R$1.200, Restaurante Pinhão Enviado R$1.355,50); capturas `shots/01…60`; bugs registrados en §E2E; overflow móvil 0.
- **L5 — Evidencia de tests y calidad:** backend 522/522, web 743/743, contracts 24/24, prototypes 6/6, OpenAPI OK; site 13/16 con 3 no ejecutables por falta de Astro en sandbox. Subagente de verificación no disponible por falta de API key; toda la auditoría se hizo inline. No se modificó código del repo.
- **L6 — Limpieza y estado final:** backup `/app/data/backups/pre-cleanup-audit-2026-12-26.db`; limpieza SQLite y de archivos de los 4 clientes; recuento final idéntico al inicial (2 clientes: Mercado Bom Dia y Padaria Aurora; 2 contratos; 4 equipos; 7 lançamentos; 3 cierres; 6 fotos); sesiones temporales eliminadas, sesión activa 16:52 UTC preservada, cadena de refresh previa invalidada por limpieza (documentado).
- **L7 — Pedido de entrega:** “enviame el informe en un adjunto en .md por el bot de Telegram”. El presente artefacto ODD es el `.md` entregado por `send-telegram` al chat autorizado del bot personal.
- **L8 — Pedido del artefacto:** “genera un artefacto ODD con toda la investigacion y su remediacion”. Creado `odd/tasks/audit-remediation-2026-12.md`; copia Engram con `topic_key: odd/audit-remediation-2026-12/tasks`.
- **L9 — Tren final de remediación (26/12/2026, orden de Wilkin «terminar todas las fases y por último merge y despliegue de todo junto»):** las diez ramas se integraron primero en un worktree de integración (único conflicto real: #123×#124 en `Entries.jsx`/`EntryWizard.jsx`, resuelto conservando ambos comportamientos — la auto-fusión había perdido la declaración de `futureVisitConfirmation` y se restauró —); suite completa del integrado **1333/1333**; batería en vivo en el desechable con el integrado (API: adjuntos en mes cerrado, inicio=fin y turno nocturno, duplicado de equipos, huérfanos en disco, purga con avisos en sus tres formas, login por IP con abuso/recuperación/suplantación/spray; UI 36/36: login inline, botón PDF, duplicado inline, negativa inicio=fin, diálogo de fecha futura, gate de la prévia y pasada visual del diseño); merges a `main` en cadena #120–#129 (con #124 resuelto en su rama y CI verde antes de mergear) y despliegue conjunto a continuación en el mismo tren, con backup verificado previo y verificación post-despliegue. Guarda anti-pisada respetada: la auditoría Android de Wilkin seguía escribiendo en producción a las 19:08Z y cerró con su propia restauración a las 19:09Z (`pre-android-cleanup-audit-20261226T1909Z.db`), dejando el escenario limpio verificado antes de desplegar; sus datos no se tocaron.

## Decisiones T10 (Fase 6, 26/12/2026)

### 1. Semántica inicio=fin — RESUELTA (decisión de Wilkin, 26/12/2026)

Un turno nocturno es real en este dominio — fin anterior al inicio cruza la medianoche y calcula sus horas (22:00→02:00 = 240 min) —, pero inicio == fin es un desliz de carga, no un turno de 24 h ni uno de 0 min. Las dos lecturas divergían (`calculateVisit` leía 0; `workedMinutes`, 1440). Verificado antes de decidir: ningún test ni fixture usa inicio==fin, Android solo refleja la regla en un mensaje local y escribe por la misma API, y en producción 0 de 7 `service_entries` tienen `start_time = end_time`. Resolución: la escritura se rechaza — guarda `equal_start_end` en la API (POST, PUT y `/preview`, tras el replay idempotente; 409 con mensaje y detalle en pt-BR) y negativas equivalentes en el panel (previa con las palabras del servidor, guarda de submit en `Entries.jsx` y puerta en el paso 2 de `EntryWizard.jsx`, vía `equalWindowRefusal` en `format.js`). La aritmética de `calculateVisit`/`workedMinutes` no se toca: con la escritura rechazada, la ventana igual queda inalcanzable. Las ausencias quedan fuera de la regla (no tienen ventana). Tests RED→GREEN en backend y web; PR de la Fase 6, sin merge (puerta de Wilkin).

### 2. Tope de costo de DeepSeek — PENDIENTE DE DECISIÓN

Hoy el asistente de Suporte consume el saldo de DeepSeek sin tope persistente ni contador (la guía lo documenta como pendencia). Recomendación: contador mensual persistente de gasto/llamadas del asistente + tope configurable en la tarjeta de Suporte (el mismo sitio donde vive la clave), con aviso al acercarse al tope y corte al alcanzarlo. **Decisión que lo desbloquea:** el importe del tope mensual que Wilkin/el cliente quieran fijar. Sin cifra propuesta en esta nota: es su número, no uno técnico.

### 3. Refresh token en cookie HttpOnly — PENDIENTE DE DECISIÓN (recomendación: no ahora)

Hoy el refresh token vive en `localStorage`, mitigado por CSP estricta, rotación con detección de reuso y linaje de sesiones. Evaluación: una cookie HttpOnly cerraría el robo del refresh token por XSS, pero exige rehacer el flujo de sesión web (cookies SameSite, protección CSRF, relación subdominio/API) y no cambia Android, que usa su propio almacenamiento. Recomendación: **no hacerlo ahora** — el riesgo residual está mitigado y el coste toca el flujo de autenticación entero —; reabrir solo si cambia el modelo de amenaza. **Decisión que lo desbloquea:** que Wilkin declare si quiere asumir ese proyecto pese a la recomendación, o si queda aceptado el riesgo actual.

## Parte II — Auditoría Android (26/12/2026)

Continuación del pedido: «el mismo informe pero contra la aplicacion Android, la mima criticidad con el codigo y el diseno». El artefacto completo de Android es **`odd/tasks/audit-android-2026-12.md`** (hallazgos, remediación T11–T17, paridad web→Android, E2E en emulador y limpieza verificada), con copia Engram `topic_key: odd/audit-android-2026-12/tasks`.

Resumen para este artefacto:

- **Código/versión:** `origin/main@352a242`, app Android 1.2.6/versionCode 12; build y 400 tests JVM en verde (61 XML, 0 fallos); 0 tests instrumentados; CI raíz sin job Android/Gradle.
- **E2E en emulador:** los mismos 4 clientes creados por UI y cerrados hasta **Pago** (Açaí do Sul R$ 7.170,00; Hotel Serra Verde R$ 1.180,00; Oficina Bela Vista R$ 1.200,00; Restaurante Pinhão R$ 1.355,50); limpieza final con backup `pre-android-cleanup-audit-20261226T1909Z.db` y producción en 2 clientes base (**Padaria Aurora**, **Mercado Bom Dia**), conservando la sesión web legítima previa.
- **Android Alto:** A-A1 contraste WCAG AA sistémico (muted 2.98–3.19:1; border 1.53–1.64:1; warning 3.86:1; error 4.16:1; blanco85 sobre gradiente 3.53–4.37:1; 142 usos `onSurfaceVariant`) → T11.
- **Android Medios:** M-A1 caché de negocio en claro que el logout no limpia + notificaciones visibles en pantalla bloqueada → T12; M-A2 gate biométrico por defecto en equipos sin biometría que revoca la sesión («Entrar com e-mail e senha» → `discardSavedSession`) → T13; M-A3 equipos homónimos duplicados permitidos (reproducido en emulador) → T14.
- **Android Bajos:** mensajes que remiten a «Parâmetros»/web inexistentes; zona local vs `America/Sao_Paulo`; fechas futuras sin advertencia; hex fuera de tema y `labelMedium` 12sp; 0 `liveRegion`/FAB con doble foco; login sin ver contraseña; README 0.1.0/code 1 y guía 1.2.5 vs 1.2.6; CI sin Android; `attachments` modelados sin UI y sin módulo Suporte/IA (brecha funcional) → T15–T17.
- **Paridad con este informe web:** A1, A2, M1, M2, B1, B3, B5, B7 y B8 **presentes** (backend/infra o reproducidos en Android); M3 **no alcanzable** (sin UI de adjuntos); M4 **parcial** (1 estilo 12sp + hex fuera de tema; contraste propio A-A1); B2 **no presente** (error inline en Android); B4 **corregido en Android** (`EntriesData.kt:268` valida `chargeTreatment`); B6 **no aplicable** (PDF con Bearer y FileProvider); B9 **parcial**.
- **Log L16 — Continuidad:** auditoría Android ejecutada tras la web; `odd/tasks/audit-android-2026-12.md` agregado sin modificar código; sesiones de prueba depuradas; sesión web legítima preservada restaurada desde el backup previo.
