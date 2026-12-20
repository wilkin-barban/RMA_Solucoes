# Central Noturna — app Android planificada

> **Estado al 18/12/2026: planificado y decidido, sin código.** Esta ficha no describe una app existente. Nadie debe dar por implementada ninguna pantalla, endpoint nuevo o comportamiento Android hasta que exista su PR, su verificación y su despliegue autorizados.

## Specs

- **S1 — Espejo funcional:** la app Android reproducirá el flujo completo de `/app` con patrones nativos: Dashboard, Clientes, Lançamentos, Peças y fotos, Equipamentos, Fechamento, Histórico, Parâmetros, Lixeira y Minha Conta.
- **S2 — Exclusiones permanentes decididas:** Suporte y la mascota quedan solo en la web. No se multiplica desde el móvil la superficie del chat con IA ni su coste.
- **S3 — Una sola verdad:** el backend actual seguirá calculando dinero, cuota, vigencias y estados. Android pedirá la previa y los totales al servidor; nunca calculará importes por su cuenta.
- **S4 — Diseño elegido:** B «Clara»: interfaz moderna y espaciosa, tarjetas grandes redondeadas, degradado índigo y mucho aire. Las maquetas están fuera del repo, en el espacio de documentos de Wilkin (`diseno-android-rma/`), con Dashboard, Lançamentos y Fechamento para las tres direcciones exploradas.
- **S5 — Stack elegido:** Kotlin + Jetpack Compose (Material 3), MVVM y repositories, Retrofit/OkHttp, Room solo como caché de lectura, DataStore, WorkManager, CameraX + Photo Picker e Hilt. Es el mismo stack general de Trindade para no mantener dos tecnologías Android.
- **S6 — Fotos nativas:** cámara dentro de la app con revisión antes de aceptar, o selector de fotos del sistema para galería; compresión razonable, subida multipart con progreso/reintento y cola local de fotos cuando no haya red. La visita de negocio debe existir en el servidor; la foto es la única escritura diferida.
- **S7 — Mensajes acotados:** cinco piezas solamente: snackbar con acción, hoja inferior, diálogo de confirmación para decisiones con consecuencia, mensaje junto al campo y pantalla de error con reintento. Los códigos de negocio del servidor se traducen a mensajes accionables, nunca se muestran crudos.
- **S8 — Logging separado:** el backend registrará origen `web | android`, versión de app e id de correlación por operación; Android conservará un registro local rotado y pequeño. El operador podrá compartirlo solo al pulsar «Enviar registro de suporte». No habrá telemetría silenciosa de terceros.

## Decisiones cerradas por Wilkin el 18/12/2026

| # | Decisión | Elección |
|---|---|---|
| Diseño | Dirección visual | **B «Clara»** |
| 1 | Alcance | **Por fases:** Fase 0 cimientos, Fase 1 MVP, Fase 2 espejo completo, Fase 3 pulido |
| 2 | Conectividad | **Online con caché de lectura**; sin escritura de negocio sin conexión |
| 3 | Distribución | **APK propio servido desde el servidor**, como Trindade; no Play Store |
| 4 | Silencio de notificaciones | **Sin ventana de silencio**; solo suenan los urgentes y el resto va al centro |
| 5 | Sesión | **Sesión larga con desbloqueo biométrico**; contraseña/2FA solo al caducar o revocarse |
| 6 | Nombre e icono | **«Central Noturna»**, con el icono/logotipo del panel |
| 7 | Centro de avisos | **Recoge también eventos generados desde la web** |

## Notificaciones previstas

El diseño adapta el buzón probado en Trindade a un solo operador:

- Tabla de avisos por usuario con `source_key` único e idempotente, estado leído/no leído y endpoint paginado por cursor.
- Canal con sonido solo para factura externa por debajo del total y sesión nueva.
- Recordatorios sin sonido para contrato sin fechamento y fechamento enviado envejecido, con límite por contrato.
- Centro de avisos para todo el catálogo, venga el evento de la web o de Android.
- Sondeo WorkManager aproximado cada 15 minutos, además de consulta al abrir la app y tras login. Sin FCM en la primera versión.
- Tocar un aviso debe abrir el registro exacto, no solo el Dashboard.

## Actualización no bloqueante — requisito expreso de Wilkin

- El backend publicará en `GET /api/app/latest-release` la versión, `versionCode`, URL del APK, tamaño, SHA-256, fecha y **notas de la versión en pt-BR**.
- Las notas se redactan en el mismo acto de desplegar cada versión, a partir de sus cambios reales. Sin notas, la versión no se anuncia.
- La app comprueba al abrir y en segundo plano. Si hay una versión nueva, solo crea un aviso silencioso en el centro y una tarjeta no modal descartable en el Dashboard.
- La descarga ocurre en segundo plano con progreso discreto. La app sigue plenamente operativa con la versión instalada.
- Instalar exige un toque expreso en «Instalar agora» y pasa por el instalador del sistema. Si se ignora, el recordatorio vuelve como máximo una vez por semana.
- El campo `minSupportedVersionCode` existirá vacío/inactivo por defecto. Solo podría activarlo una decisión expresa futura de Wilkin ante una incompatibilidad real de backend, comunicada antes en notas; mientras tanto no hay circunstancia en la que una actualización pendiente bloquee el trabajo.

## Fases aprobadas como plan

### Fase 0 — cimientos del backend, sin Android

1. **OpenAPI completo** para las rutas que la app consumirá; hoy el contrato documenta solo una parte pequeña de la API.
2. **Origen de sesión e id de correlación** para separar web y Android en registros y sesiones.
3. **Buzón de notificaciones** con lectura, sin tocar el radar web calculado actual.
4. **`latest-release` con notas** para el sistema de actualización no bloqueante.

Cada cambio irá en su propio PR, con CI verde, merge y despliegue autorizados por separado y verificación en producción. La web de Ronaldo no admite regresiones.

La Fase 0 solo se considera terminada si el OpenAPI cubre el alcance, una sesión web y una de prueba se distinguen por origen, un error se sigue por su id de correlación, un evento genera exactamente un aviso legible por el endpoint y `latest-release` responde con su estructura completa.

### Fase 1 — MVP Android

Incluye login/2FA/biometría, Dashboard con radar, consulta de clientes/contratos/vigencias, Lançamentos completo con previa del servidor, Peças con cámara/galería y cola de fotos, Fechamento completo hasta Pago con PDF compartible, centro de avisos y actualización no bloqueante.

Quedan fuera del MVP el alta/edición de clientes, la creación/edición de contratos y vigencias, Histórico completo, Lixeira, Parâmetros completos y Minha Conta avanzada. Todo eso es Fase 2.

El APK se prueba primero en emulador. La aceptación real exige repetir el ciclo completo en un teléfono real con un cliente real y comprobar que el resultado en el servidor es indistinguible de haberlo hecho en la web, salvo el origen `android` en los registros.

### Fases 2 y 3

- **Fase 2:** espejo completo según el mapa aprobado.
- **Fase 3:** solo pulido que el uso real pida; no prometer widget, enlaces profundos exhaustivos ni cambios de avisos antes de observar la Fase 1.

## Fuentes

- Planificación completa fuera del repo: `~/workspace/user/files/Planificacion-App-Android-RMA.md`.
- Plan de ejecución: `~/workspace/user/files/Plan-Fases-0-1-App-Android-RMA.md`.
- Maquetas: `~/workspace/user/files/diseno-android-rma/`.
- Especificación durable en este repo: `openspec/specs/central-noturna-android-client/spec.md`.

## Tasks

- **T1 | S1–S8 | hecho como planificación** — Cerrar idea, stack, diseño, cuestionario y requisito de actualización no bloqueante.
- **T2 | Fase 0 | no iniciado** — No escribir código hasta que Wilkin apruebe expresamente el arranque de cada PR de la Fase 0.
- **T3 | Fase 1 | bloqueado por Fase 0** — No construir el MVP contra un OpenAPI incompleto ni contra endpoints de avisos/latest-release inexistentes.
- **T4 | S3 | permanente** — Si durante el desarrollo aparece una necesidad de endpoint agregado de lectura, documentarla y autorizarla; no mover reglas de negocio al teléfono.

## Log

- **L1:** Wilkin pidió primero desarrollar la idea y ver diseños, sin tirar código. Se exploraron tres direcciones completas y eligió B «Clara».
- **L2:** Wilkin aceptó las siete recomendaciones del cuestionario y añadió el requisito de actualización no bloqueante con notas visibles.
- **L3:** El plan de Fases 0–1 ya existe como documento separado; esta ficha lo resume y lo enlaza, pero no autoriza por sí sola su ejecución.
- **L4:** Fase 1 (MVP Android) cerrada el 19/12/2026: los siete incrementos quedaron mergeados en los PR #61–#67, cada uno verificado en emulador. Queda la puerta del MVP en teléfono real (primera release publicada con notas, login real y biometría con sensor); en producción no hay ninguna release publicada.
- **L5:** Remediación de la auditoría completa de la app (19/12/2026, informe Informe-Auditoria-App-Android-RMA-2026-12-19): los 12 hallazgos (H-01…H-12) corregidos en un solo PR, sin merge a la espera de Wilkin. Núcleo: un único camino de refresco de sesión para toda la red (autenticador OkHttp de refresco-y-reintento + doble comprobación dentro del mutex de SessionManager), que cierra H-01/H-02/H-05; la versión instalada se lee siempre del paquete real (H-03/H-10) y el intento de instalación queda persistido para que la tarjeta diga la verdad al volver del instalador; máscaras de fecha/hora dueñas de su cursor (H-04), filas de pausa/feriado conmutables por la etiqueta (H-07), mensaje de visita larga correcto con inicio = fin (H-08), secretos del login olvidados al cerrar la sesión (H-09), notas de la versión decodificadas (H-06), fechas del cierre con la misma máscara (H-11) y pista de dónde está el botón + en las secciones de fotos vacías (H-12a; la restauración de pila de pestañas de H-12b es el comportamiento estándar de Android y queda documentada como no aplicable). Re-verificado en emulador contra backend desechable: estallido de 401 provocado (secreto JWT cambiado) con UNA sola rotación y cero marcas de reutilización, foto en error reenviada de verdad, ciclo completo de un cliente hasta Pago e instalación real 0.1.0 → 0.2.0. Suite JVM: 166 pruebas en verde. Sin tocar el backend; producción intacta y sin release publicada.
- **L6:** Re-auditoría completa APTA para la release 1.0 (19/12/2026, informe Informe-Reauditoria-App-Android-RMA-2026-12-19): los 12 hallazgos cerrados y un único hallazgo nuevo, N-01 (bajo): la etiqueta de la casilla de confirmación del repago no conmutaba al tocarla. Corregido extendiendo el patrón de fila completa de H-07 (toggleable con rol checkbox y casilla sin clic propio) a las dos confirmaciones del formulario de pago —la del histórico de pagos anteriores y la del pago legado pendiente, que compartía el defecto—, con test JVM del vaivén de ambas confirmaciones y verificación en emulador (tocar el texto marca y desmarca). Sin tocar el backend.
- **L7:** Clave de release propia de Central Noturna creada el 19/12/2026 en la PC Ubuntu (la de Trindade no se usa para esta app): keystore en `~/.android-keystores/central-noturna-release.jks`, frase en `~/.android-keystores/central-noturna-release.passphrase.txt` (0600) y propiedades sin secretos en `~/.android-keystores/central-noturna-signing.properties`; el repo no contiene ni el keystore ni la frase: `app/build.gradle.kts` lee esas rutas solo si el fichero de propiedades existe en la máquina de compilación y, si no existe, el release queda sin firmar como antes. Sin esa clave no hay futuras actualizaciones firmadas compatibles: conservarla y respaldarla con el mismo cuidado que la de Trindade.
- **L8:** Release **1.0.0 (versionCode 3) PUBLICADA** el 19/12/2026 con la autorización expresa de Wilkin, tras el merge del PR #70 (N-01) y del PR #71 (versión y firma): APK firmado con la clave de la L7 (certificado SHA-256 cf8e4e52f62ac0629475c663624b612851c17fc48aaed5803fd2f0da00dcae35), verificado en el emulador (instalación limpia, login contra el backend desechable y versión leída del paquete real: «versión 1.0.0 (3)» en Minha Conta; el build de release es HTTPS-only por diseño, así que el login en el emulador se ejerció con el build debug del mismo commit contra el desechable) y publicado en el backend de producción con publish-app-release: GET /api/app/latest-release anuncia 1.0.0 con las notas aprobadas por Wilkin, 14.977.530 bytes y SHA-256 b0999bb0a85a893cd89092fda2ba165fa4a0d330bd78e0eccf3f80d9d969dd76; download-apk sirve bytes con la misma huella y minSupportedVersionCode sigue null. La tarjeta de Suporte ofrece la descarga desde ese momento sin tocar código. Datos reales intactos. Pendiente solo la puerta del teléfono real de Wilkin (instalar desde Suporte, login del operador y biometría con sensor).

- **L9:** Fase 2 (paridad funcional completa con la web) autorizada por Wilkin el 19/12/2026; plan en `~/workspace/user/files/Plan-Fase-2-App-Android-RMA.md` (fuera del repo, como los planes de las fases 0–1). Decisión registrada el mismo día: la mascota flotante y el chat de Suporte con IA quedan FUERA de la app; de Suporte, como mucho la guía consultable. Incremento 1 (Clientes completo: lista con búsqueda, alta, edición y envío a la Lixeira contra los endpoints reales, con el CNPJ alfanumérico validado en el campo con el mensaje del asistente web, el 409 de CNPJ duplicado como error de campo con la frase del servidor, las negativas de papelera con sus códigos y la caché del Dashboard refrescada tras cada escritura) desarrollado y compilado EN LA VPS (regla de Wilkin del 19/12/2026: la PC Ubuntu solo para el emulador), verificado en el emulador Trindade_UX_v030 contra backend desechable sembrado en la VPS: alta con CNPJ enmascarado, edición reflejada en lista y Dashboard, duplicado e inválido rechazados en el campo, negativa por contratos y papelera con éxito. Suite JVM: 199 pruebas en verde. Sin tocar el backend (todos los endpoints ya existían); producción intacta; sin merge a la espera de Wilkin.- **L10:** Fase 2, incremento 2 (Contratos, vigencias y equipos completos) desarrollado en la rama `feat/fase2-android-contratos` desde el repositorio principal (worktree `~/worktrees/RMA_fase2-contratos`; la compilación Android ya vive en el monorepo y el clon auxiliar `~/proyectos/RMA_Solucoes-android-vps` quedó solo con la rama pusheada y su worktree retirado). Pantalla nueva «Contratos e equipamentos» en Mais: lista de contratos por cliente con sus etiquetas y términos (puertos de `contractLabel.js`), asistente de alta por modalidad equivalente al de la web —por hora, abono con incluidas, abono sin incluidas y mensal fixo— con el fijo enviado siempre con la forma por hora del esquema compartido (billingMode HOURLY, includedVisits 0, retainerFeeCents 0 y monthlyFeeCents), sin heredar el modo oculto; edición con la modalidad bloqueada como en la web; envío a la Lixeira con las negativas del servidor (contrato con lanzamientos/fechamentos) explicadas en la AppAlertCard única. Vigencias por contrato: alta y edición con «Válida até» opcional, catálogo de errores 409 con los textos exactos de la web (solape, mismo inicio, hueco, mes cerrado, única vigencia, vigencia con lanzamientos), y el encadenamiento lo decide solo el servidor. Equipos por cliente con uso real (visitas y última visita desde el endpoint con uso), alta/edición y borrado definitivo confirmado (el servidor no tiene papelera de equipos; con lanzamientos responde 409). Máscaras de dinero pt-BR dueñas del cursor (H-04) en abono/mensalidad/tarifas. Sin caché propia de contratos: cada escritura refresca Clientes, Dashboard y Lançamentos por el patrón de la casa. Suite JVM: 241 pruebas en verde (42 nuevas de contratos) y assembleDebug en verde, todo compilado en la VPS. Verificado en el emulador Trindade_UX_v030 contra backend desechable en la VPS (semilla Casa Croissant): alta del abono con incluidas (4 visitas, R$ 212,50) y del mensal fixo (R$ 888,88) desde la app con la forma correcta en el servidor; vigencia 1 desde 01/12/2026 y segunda vigencia desde 16/12/2026 con tarifa distinta (Normal R$ 99,90) que cerró la primera el 15/12/2026 automáticamente; lanzamientos por API a ambos lados calculados cada uno con su vigencia (10/12: 2 h normales a R$ 200 = R$ 400,00; 20/12, domingo: 2 h especiales a R$ 330 = R$ 660,00 con la tabla de la segunda); solape (desde 10/12) rechazado con el 409 y su texto de la web sin persistir nada; equipo editado (Forno Ramalhos → Forno Ramalhos pro) y equipo sin uso creado y borrado desde la app; papelera del contrato con lanzamientos negada y explicada. Sin tocar el backend; producción intacta; sin merge a la espera de Wilkin. Nota de método: la inyección sintética de teclas en este emulador repite y deforma caracteres (ya visto en la Fase 1), por lo que algunos importes tecleados difieren de los intentados; los valores exactos quedaron verificados contra la base del desechable y la lógica de máscaras/payloads está cubierta por los tests JVM.
- **L11:** Fase 2, incremento 3 (Histórico completo) desarrollado en la rama `feat/fase2-android-historico` (worktree `~/worktrees/RMA_fase2-historico`, compilación en la VPS). Aclaración de alcance contra el código real: el «Histórico» de la web NO es un registro de eventos de auditoría, sino el archivo de fechamentos no-DRAFT servido por `GET /api/history` (sin paginar, filtros server-side); la app lo reproduce fiel: pantalla «Histórico» en Mais con los filtros de la web (cliente por texto nombre/CNPJ sin acentos, cliente oculto por «Histórico do cliente», contrato, año con el error exacto «Informe um ano com quatro dígitos.» sin llamar a la API, mes, tipo VARIABLE/FIXED_MONTHLY y pago pending/paid), el orden de la web (pagados primero por paidAt descendente; pendientes detrás en el orden del servidor), filas con el detalle completo y las cuatro acciones de la web («Abrir mês» a Fechamento, «Baixar PDF interno» compartido por FileProvider, «Resumo para WhatsApp» con el texto exacto de la web e «Histórico do cliente», que resetea los demás filtros), caché de lectura 2A por conjunto de filtros (una snapshot nunca se sirve para otros filtros) y errores con la AppAlertCard única; al fallar una recarga la lista se vacía, como en la web, para no vestir la respuesta anterior con los filtros nuevos. Dos correcciones cazadas en la verificación viva: la pantalla recarga al volver a entrar (un pago hecho en Fechamento no se reflejaba hasta reabrir la app) y el CNPJ de la fila se muestra con la máscara de la web. Suite JVM: 265 pruebas en verde (24 nuevas del Histórico) y assembleDebug en verde. Verificado en el emulador Trindade_UX_v030 contra backend desechable en la VPS (semilla más escenario por API: Casa Croissant con septiembre PAGADO y octubre facturado, Padaria Aurora con octubre mensal fixo enviado y un DRAFT de noviembre que no aparece): 3 filas en el orden de la web; pago de octubre hecho DESDE la app y reflejado al volver (el servidor lo dejó PAID con la referencia tecleada); reapertura de septiembre desde Fechamento y su fila desaparece al volver; filtros Pago=2, Mensal fixo=1, texto «padaria»=1, mes 09=1, contrato Casa=2 y «Limpar filtros» restaura los 3; año inválido con su mensaje y sin llamada; vacío «zzz» con «0 resultados» y su texto; PDF interno compartido (fechamento-2026-10.pdf) y resumen de WhatsApp con el texto exacto de la web; sin conexión: el conjunto cacheado se sirve con el aviso «Sem conexão» y su hora, y el conjunto sin cachear muestra solo la tarjeta de error. Sin tocar el backend; producción intacta; sin merge a la espera de Wilkin.
