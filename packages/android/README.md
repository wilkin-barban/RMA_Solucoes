# Central Noturna — app Android

Aplicación Android nativa de Central Noturna (RMA Soluções): el mismo panel
operativo de `/app` en el teléfono del operador, con el mismo backend y las
mismas reglas. La interfaz de la app es íntegramente pt-BR; esta
documentación del repositorio va en español, como el resto del proyecto.

- **Diseño:** B «Clara» (tarjetas grandes redondeadas, fondo claro aireado,
  degradado índigo→violeta como acento único).
- **Stack:** Kotlin + Jetpack Compose (Material 3), MVVM, Hilt,
  Retrofit/OkHttp con kotlinx.serialization, DataStore, sesión cifrada con
  clave en el Android Keystore y desbloqueo biométrico.
- **Paquete:** `com.rmasolucoes.app` · **versionCode 12 · versionName 1.2.6**
  (el `versionCode` es el número que compara `GET /api/app/latest-release`).

## Estado

**Versión vigente: 1.2.6 (versionCode 12)**, publicada el 26/12/2026 y
servida por `GET /api/app/latest-release`. La app alcanzó la **paridad
completa con el panel web** (la Fase 2 sumó Contratos, Histórico, Lixeira,
Parâmetros y Minha Conta a los módulos de la Fase 1), salvo la mascota
flotante y el chat de IA de Suporte, que quedan solo en la web por decisión
expresa de Wilkin. La secuencia completa de versiones —qué trajo cada
una— vive en el comentario de `app/build.gradle.kts`, junto a
`versionCode`/`versionName`, que son la fuente de verdad.

La **CI** (job `android` de `.github/workflows/ci.yml`) compila la app en
cada push y cada PR: corre los tests JVM (`testDebugUnitTest`: 59
ficheros, 400 tests), el lint de Android y la verificación de que la
versión del APK construido coincide con la declarada; un set acotado de
tests instrumentados (la puerta de login, el bloqueo de la app y el botón
universal de crear) corre en un emulador dentro del mismo job.

Lo que sigue es el **registro histórico de desarrollo** de la Fase 1
(incrementos 1–7, de la 0.1.0 a la 1.0.0), conservado como constancia del
proyecto; las fases y releases posteriores viven en el ODD y en el
historial de PR.

### Fase 1 completa — incremento 7, actualización con descarga

Incluye el proyecto completo y navegable (Início, Lançamentos, Fechamento y
Mais en el grafo final) y el **login real contra el backend**:

- correo y contraseña, con los pasos de 2FA del servidor
  (`login`, `login/mfa` y `login/recovery` con código de recuperación);
- el login declara el origen de sesión de la Fase 0.2
  (`client: "android"` y `deviceName` con fabricante y modelo);
- cada petición lleva `x-correlation-id` (Fase 0.2);
- el refresh token se guarda **cifrado** (AES-GCM, clave en el Keystore) y la
  contraseña no se guarda nunca; la reentrada es por **biometría** sobre la
  sesión guardada (decisión 5A), con renovación automática por rotación;
- cierre de sesión real (revoca en el servidor y borra el dispositivo);
- errores en pt-BR desde un catálogo acotado: los códigos del servidor nunca
  se muestran crudos.

Tras el login, Início confirma la sesión viva leyendo `GET /api/auth/me`.

### Incremento 2 — el Dashboard (Início)

El Início ya es el Dashboard del diseño B «Clara», con cada dato leído del
servidor (la app nunca calcula dinero):

- **Total del mes**: suma de los `totals.amountCents` de
  `GET /api/contracts/:id/months/:month/summary` de los contratos activos,
  con el número de visitas y, por cliente, su total y su modalidad
  (Por hora / Abono —con la cuota usada— / Mensal fixo).
- **Radar de pendencias**: `GET /api/support/radar` (las mismas del panel
  web, máximo 3) con su `total` («+N mais pendências»); los títulos usan la
  misma redacción pt-BR de la web. Tocar una pendencia lleva a Fechamento.
- **Campana con contador**: `unreadCount` de `GET /api/inbox` (Fase 0.3), que
  abre el **centro de avisos**: lista del buzón con marcar leído al tocar y
  «Marcar todos como lidos» (`POST /api/inbox/:id/read`, `/read-all`).
- **Tarjeta de actualización no bloqueante** (§12): al abrir el Dashboard se
  consulta `GET /api/app/latest-release`; si hay una versión mayor, una
  tarjeta —nunca un diálogo— muestra la versión y sus notas («Ver
  novidades») y se descarta con «Agora não», sin reofrecerse en una semana.
  `minSupportedVersionCode` se lee pero no bloquea nada. La descarga e
  instalación llegan en el incremento del sistema de actualización.
- **Caché de lectura** (decisión 2A): el último Dashboard bueno se guarda en
  DataStore y, sin conexión, se muestra con el aviso «Sem conexão — mostrando
  os dados de [hora]»; un 401 nunca se enmascara con la caché.
- En builds de depuración, `app/src/debug/` permite HTTP solo hacia
  `10.0.2.2`/`localhost` para probar contra un backend local desechable en el
  emulador; la build de release sigue siendo HTTPS-only.

### Incremento 3 — Lançamentos (el módulo central, completo)

La pestaña Lançamentos ya es el módulo real, contra los mismos endpoints
que usa el panel web (`/api/entries`, `/entries/preview`,
`/entries/:id/calculation`, `/equipments`):

- **Contexto y mes**: selector de cliente y contrato y navegación por mes;
  el total del mes es el del resumen del servidor
  (`/contracts/:id/months/:month/summary`), nunca una suma local.
- **Lista**: cada fila muestra fecha y ventana, máquinas vinculadas, la
  faixa del cálculo del servidor (Normal/Extra/Especial, «incluída») y su
  importe — que la lista no trae: se lee del cálculo por fila del servidor,
  como hace la web. Si el servidor rechaza el cálculo de una fila, la fila
  muestra «Erro · recalcular» con el motivo y el reintento, sin ocultar las
  demás.
- **Alta y edición** con el formulario equivalente al de la web (fecha,
  tipo Cobrado/Sem cobrança/Ausência, tratamiento en contratos de
  mensalidade fixa, inicio/fin, pausas con minutos explícitos opcionales,
  feriado, equipos y observación; los materiales guardados se devuelven
  intactos al editar, como en la web — Peças es su propio módulo), con
  **previa en vivo del servidor** («Como este total foi calculado») y la
  **puerta de vigencia anticipada**: la previa de un Cobrado sin vigencia
  muestra el aviso del servidor y que no se guardará, y el guardado recibe
  el mismo 409 sin persistir nada (E4). El guardado lleva la clave de
  idempotencia del borrador y siembra la fila con el `amountCents` que el
  servidor calculó dentro de la escritura (PR #55).
- **Alertas cortas y con un solo panel** (pedido de Wilkin tras el
  incremento 3): todo mensaje de error o atención de la app pasa por una
  única tarjeta (`AppAlertCard`) con icono, título corto en negrita y un
  cuerpo de unas dos líneas con lo esencial y la acción que corresponde;
  el texto completo del servidor queda detrás de «Ver detalhes», sin
  perderse. Cuando la previa y el guardado rechazado comparten causa, se
  muestra una sola alerta —la del guardado sustituye a la de la previa— y
  la tarjeta de la previa queda en neutro. El componente también cubre la
  fila «Erro · recalcular», los errores del formulario y de carga de
  Lançamentos, el login, el desbloqueo, Início y el centro de avisos.
- **Confirmación de visita larga**: una ventana bruta de más de 12 h pide
  la confirmación con el texto de la web antes de enviar nada; al editar,
  no se vuelve a pedir si la ventana no cambió.
- **Borrado** con confirmación y las reglas del servidor (mes cerrado,
  piezas vinculadas) explicadas con su propio mensaje; un mes con
  fechamento fuera de DRAFT se muestra cerrado y sin acciones de escritura.
- **Caché de lectura** (decisión 2A) por contrato y mes: sin conexión se
  muestra el último mes bueno con su hora y las escrituras quedan
  deshabilitadas; un 401 nunca se enmascara con la caché.

### Incremento 4 — Peças con fotos nativas y cola de subida

- **Peças de un lanzamiento** (botón «Peças» en cada visita de
  Lançamentos): alta, edición y borrado con los campos reales del contrato
  —máquina, nombre, coste y observación— contra `GET/POST /api/parts`,
  `PUT /api/parts/:id` (con la `version` optimista: un 409 de conflicto se
  explica y se recarga) y `DELETE /api/parts/:id`. El contrato no tiene
  cantidad: la web tampoco la pide. Sin cálculo local: la app muestra el
  coste guardado y los totales siguen viniendo del cálculo del servidor.
  Mes cerrado = solo lectura, con el mensaje del servidor.
- **Fotos Antes/Depois por pieza**, como en la web: `GET/POST
  /api/parts/:id/photos` (multipart con `kind` BEFORE|AFTER; máximo 5 por
  lado, JPEG/PNG de hasta 10 MB) y `GET/DELETE
  /api/parts/:id/photos/:photoId` (los bytes se leen en el hilo de IO: el
  endpoint es `@Streaming`). Captura con **CameraX** dentro de la app
  (permiso CAMERA pedido en contexto, con revisión «Usar foto / Tirar
  outra») y galería con el **Photo Picker** del sistema (sin permiso de
  almacenamiento). Toda foto se comprime antes de subir (lado mayor
  2048 px, JPEG 85, rotación EXIF aplicada). Miniaturas, visor a pantalla
  completa y borrado con confirmación.
- **Vista de fotos en una columna y galería** (diseño de Wilkin,
  19/12/2026): las fotos de una pieza van juntas en una sola columna
  —primero la sección «Antes · N de 5» y debajo «Depois · N de 5»— con
  rejilla uniforme de miniaturas cuadradas a lo ancho de la tarjeta. (El
  19/12/2026 se probó una vista de los dos lados en paralelo y Wilkin la
  revirtió a esta columna única; la casilla «Adicionar» que vivía en cada
  rejilla se retiró ese mismo día: añadir fotos es ahora una acción del
  botón universal de crear, ver la sección siguiente.) Al tocar una foto
  se abre la **galería a pantalla completa** con todas las fotos de la
  pieza —las guardadas en el servidor y las que están por enviar—, en el
  orden que fija `PhotoGalleryLogic` (Antes antes que Depois; el
  servidor antes que la cola dentro de cada lado), con indicador
  «N de total», etiqueta del lado y borrado con la confirmación de
  siempre. Una foto en cola lleva su sello —«Aguardando envio»,
  «Enviando…» o «Erro no envio»— sobre la miniatura y dentro de la
  galería, para que nunca se confunda con una ya guardada; la aparcada
  por error ofrece «Tentar de novo» y «Descartar» desde la galería.
- **Cola de subida persistente**: la foto queda primero en local
  (fichero + registro en DataStore) con su sello visible —«Aguardando
  envio», «Enviando…», «Erro no envio» con «Tentar de novo» y
  «Descartar»— y un **WorkManager** con restricción de red la sube al
  volver la conexión; también se drena al abrir la app y al encolar.
  Idempotencia: deduplicación local por SHA-256 del fichero comprimido y,
  ante una subida incierta, el servidor deduplica por contenido dentro de
  cada lado (`409 photo_duplicate`), que la cola acepta como «ya estaba»
  —nunca duplica—. Límite: la deduplicación del servidor es por pieza y
  lado, igual que en la web; dos fotos idénticas deliberadas en el mismo
  lado cuentan como una, también en la web.
- **Caché de lectura 2A** de las piezas por lanzamiento, coherente con el
  resto de la app, y catálogo de errores pt-BR del módulo sobre
  `AppAlertCard`.


### Incremento 5 — Fechamento completo hasta el pago

- **Pantalla completa del mes** por cliente/contrato y mes, con el
  contexto y la navegación de meses de Lançamentos. Todo el dinero sale
  del servidor: el total apurado y el resumen del mes de
  `GET /api/contracts/:id/months/:month/summary` (la previa viva en
  DRAFT; el snapshot congelado después), y el estado, la factura y el
  pago de `GET /api/closings?contractId&month` y `GET /api/closings/:id`.
  La app nunca suma dinero.
- **Flujo completo, el mismo de la web**: generar el rascunho
  (`POST /api/closings`, desde el botón universal de crear), enviar para
  conferência, registrar o corregir la factura externa
  (`PUT /api/closings/:id/invoice`), marcar como faturado, registrar el
  pago (`POST /api/closings/:id/payment`) y reabrir con motivo
  (`POST /api/closings/:id/reopen`), cada paso con su confirmación y los
  mensajes del servidor. El pago nunca va por la transición genérica: el
  servidor exige su endpoint propio (`payment_validation_required`).
- **La regla de la factura, explicada como en la web**: el panel único
  de diferencia lee `differenceCents` del servidor —0: «confere»;
  menor: «Faltam R$ X … enquanto faltar valor, o fechamento não pode
  ser marcado como faturado nem pago»; mayor: la factura externa es el
  documento oficial—. Intentar facturar con factura menor devuelve el
  409 `invoice_below_calculated_total` del servidor y se presenta con
  el `AppAlertCard` único (título corto, «Ver detalhes» con el mensaje
  completo del servidor); nada cambia en el servidor.
- **Pago defensivo, como la web**: el formulario guía con la factura
  registrada y el CNPJ del cliente; el servidor valida importe exacto
  de la factura, CNPJ del pagador igual al del cliente y referencia PIX
  no reutilizada, y cada 409 se explica en pt-BR. Si el envío del pago
  termina en resultado incierto (red o 5xx), la app **no reintenta ni
  permite un segundo pago**: guarda el payload exacto, bloquea el
  formulario y exige «Verificar no servidor» —una lectura nueva del
  detalle— que confirma el pago si la referencia/importe/pagador
  coinciden, declara conflicto si la referencia aparece con otros
  datos, o permite reenviar solo el mismo payload si no aparece.
  Historial de pagos con su origen (Manual/legado) y los estados
  `paymentHistoryStatus` del detalle; con historial previo se exige la
  confirmación de revisión, como en la web.
- **Historial de eventos** del fechamento (`closing_events` del
  detalle) legible en pt-BR: acción, cambio de estado, actor, motivo de
  reapertura y origen («pelo app Android» / «pela web», del
  `clientOrigin` de la Fase 0.2).
- **PDF compartible**: `GET /api/closings/:id/pdf` con la magia `%PDF-`
  verificada antes de guardar; el fichero va a la caché de la app
  (`fechamento-<mes>.pdf`) y se comparte con el share sheet de Android
  vía FileProvider. Sin fotos de piezas, como el PDF de la web.
- **Caché de lectura 2A** del mes (resumen + fechamento + detalle) en
  DataStore: sin conexión se ve lo último bueno marcado y las
  transiciones se deshabilitan con explicación; las escrituras siempre
  son online y un 401 nunca se enmascara con la caché.
- **Corrección del origen de sesión (defecto del incremento 1)**:
  `client: "android"` era el valor por defecto de los modelos de login
  y kotlinx.serialization no serializa los valores iguales al defecto
  (`encodeDefaults=false`), así que el servidor sellaba las sesiones
  de la app como «web». Ahora `client` es un campo obligatorio que el
  gateway pasa explícitamente en login, MFA y recuperación, con test
  de regresión de la serialización (`AuthSerializationTest`). El
  historial de eventos de este incremento lo hizo visible y lo
  verifica: los eventos creados desde la app quedan sellados
  `client_origin='android'`.
- Verificado en el emulador contra el backend desechable con la
  semilla: ciclo completo de un cliente por hora (total R$ 400,00) —
  gerar → enviar → factura menor registrada → facturar bloqueado con
  su alerta → factura corregida → faturado → pago registrado → Pago,
  con el PDF descargado y la hoja de compartir abierta— y 120 tests
  JVM en verde (23 nuevos del módulo y de la regresión de origen).

### Patrón universal de crear: el botón redondo desplegable

Decisión de Wilkin (19/12/2026): **todo** lo que cree o agregue algo en
la app se hace desde el mismo botón flotante redondo desplegable
(`ui/components/CreateFab.kt`), adaptado a cada pantalla. El botón
—índigo del diseño B, «+» que rota a «×»— atenúa el fondo al abrirse y
despliega hacia arriba las acciones de la pantalla, cada una con su
botón redondo pequeño con icono y su etiqueta en píldora blanca; tocar
fuera o la «×» cierra. Con una sola acción también se despliega
(patrón único). Inventario vigente:

- **Dashboard**: «Novo lançamento» (lleva a Lançamentos). Sustituye al
  FAB «+» plano de los incrementos 1–2.
- **Lançamentos**: «Novo lançamento» (abre el formulario). Sustituye al
  FAB plano y retira el botón de texto «+ Nova visita» del final de la
  lista (duplicado). En mes cerrado no se muestra (solo lectura).
- **Peças**: «Nova peça», «Foto de antes» y «Foto de depois» (abren la
  cámara directamente para ese lado) y «Foto da galeria» (pide el lado
  con un diálogo y abre el Photo Picker). Las acciones de foto solo
  aparecen si algún lado tiene hueco (5 por lado); actúan sobre la
  pieza en contexto —con una sola pieza, esa; con varias, un diálogo
  «Qual peça?» con el contador de cada lado elige la pieza— (la
  resolución vive en `PartsFabLogic`, testeada). Retira el botón ancho
  «Nova peça» del final de la lista y la casilla «Adicionar» de las
  rejillas de fotos, cubiertos por el desplegable. En mes cerrado no se
  muestra.
- **Fechamento**: «Gerar fechamento» (crea el rascunho del mes con
  `POST /api/closings`), solo cuando el mes aún no tiene fechamento; con
  fechamento ya creado no se muestra (nada más que crear ahí: el resto
  son transiciones de la propia pantalla).
- **Sin botón** (nada que crear): centro de avisos, login, desbloqueo
  y Mais (rutas «em breve»).

Del MVP solo queda el sistema de descarga/instalación de
actualizaciones (punto 10 del plan), en el siguiente incremento de la
Fase 1. Suporte y la mascota quedan solo en la web.

### Incremento 6 — centro de avisos completo y Minha Conta

**Centro de avisos** (sustituye al básico del incremento 2), todo contra
el buzón de la Fase 0.3 (`GET /api/inbox` con `afterId`/`beforeId`/`limit`,
`POST /api/inbox/:id/read`, `POST /api/inbox/read-all`):

- lista completa con **paginación por cursor** al hacer scroll, agrupada
  por día («Hoje», «Ontem», fecha), con distinción visual por nivel
  (alert/reminder/info), punto de no leído y «Marcar todos como lidos»;
  el contador de la campana del Dashboard sale del mismo `unreadCount`
  del servidor, así que centro y campana nunca discrepan;
- **enlaces profundos**: tocar un aviso lo marca leído y navega a su
  destino real — el fechamento (`closingId` + contrato + mes), los
  lanzamientos del contrato/mes, o Minha Conta en el aviso de sesión
  nueva — aplicando cliente y mes como si el operador tocara los chips;
- caché de lectura 2A: sin conexión el centro muestra la última página
  buena marcada como tal; marcar leído es siempre online;
- **notificaciones del sistema**: sondeo con WorkManager (~15 min, con
  red) y al abrir la app / tras el login, contra el mismo buzón. Canales
  según la decisión 4A, **sin ventana de silencio**: «Avisos
  importantes» (suena y vibra; solo nivel alert) y «Lembretes»
  (silencioso); el nivel info nunca sale del centro. Como máximo una
  notificación por alerta nueva (si llegan varias, una agrupada), con
  **deduplicación persistente por id** de aviso: un aviso se notifica
  una vez en su vida, y solo cuenta como notificado si la notificación
  se publicó de verdad (si el permiso aún no estaba concedido, el
  siguiente sondeo lo entrega). El permiso `POST_NOTIFICATIONS` se pide
  una sola vez, en contexto, tras el login; al concederlo se repite el
  sondeo. Tocar una notificación abre el centro (enfocando el aviso si
  es individual). El aviso de «nueva actualización disponible» del §12
  vive también en el centro como tarjeta silenciosa, una por versión.

**Minha Conta** (pestaña «Mais» → «Minha Conta»), solo con lo que el
contrato real expone:

- datos del operador de `GET /api/auth/me`;
- **sesiones activas** de `GET /api/auth/sessions`, cada una con su
  origen sellado en la Fase 0.2 (web/Android) y su nombre de
  dispositivo, con la sesión de este aparelho marcada; **cerrar una
  sesión** con `DELETE /api/auth/sessions/:id` (confirmación previa;
  cerrar la propia equivale a salir de la cuenta; el 409
  `session_revocation_partial` se muestra con el mensaje del servidor,
  sin fingir un corte limpio);
- **cambio de contraseña** con `PUT /api/auth/me/password`: el servidor
  revoca TODAS las sesiones al cambiarla, así que la app avisa antes,
  y al terminar cierra la sesión local y vuelve al login con el aviso;
- **desbloqueo por biometría** activable/desactivable (preferencia
  local; con la puerta desactivada la sesión guardada abre directa,
  con el mismo refresco y la misma red de seguridad ante fallos);
- versión instalada y estado de actualización (§12), y «Sair da conta».

Sin botón de crear en estas pantallas (nada que crear) y con las
alertas en el componente único `AppAlertCard`, como el resto de la app.
140 tests JVM (20 nuevos: lógica de notificaciones y su deduplicación,
agrupación y enlaces del centro, sondeo con fakes, presentación de
sesiones y reglas de contraseña, y la puerta biométrica en el arranque).

### Incremento 7 — actualización con descarga (cierre de la Fase 1)

El sistema de actualización no bloqueante del §12 de la planificación,
completo: la app **nunca** se detiene por una actualización y **nunca**
instala nada sola.

- **Un solo estado compartido** (`AppUpdateManager` sobre
  `UpdateStatus`): el Dashboard, Minha Conta y el aviso del centro leen la
  misma máquina de estados, así las tres superficies cuentan lo mismo.
  Estados: sin actualización (nada se muestra), disponible (tarjeta con
  «Ver novidades» —el diálogo con las notas— y «Agora não»), descargando
  («Baixando atualização… N%», con barra), lista para instalar («Instalar»
  persistente en la tarjeta y en Minha Conta), error de descarga
  («Tentar baixar de novo») y descartada por integridad
  («Verificar novamente»).
- **Descarga en segundo plano con WorkManager** (trabajo único
  `app-update-download`): cuando `GET /api/app/latest-release` anuncia una
  versión superior a la instalada, la descarga empieza sola —la decisión
  del usuario es instalar, no descargar—; la app sigue usable en todo
  momento, y el sondeo periódico del centro (cada ~15 min) repite la
  comprobación. Si la descarga se corta, el parcial se descarta y el
  reintento es limpio, sin reanudar a medias.
- **Integridad antes que nada:** el APK descargado solo se ofrece a
  instalar si su **SHA-256 coincide con el anunciado** por latest-release;
  si no coincide, se borra, se registra en el log y la tarjeta lo dice con
  un `AppAlertCard` («Atualização descartada… Nada foi instalado»), sin
  botón de instalar.
- **Instalación solo por toque expreso:** «Instalar» abre el instalador
  del sistema con el APK verificado (FileProvider, `content://`); si falta
  el permiso de instalar apps desconocidas, Android abre su pantalla de
  ajuste en contexto y el toque se repite después. La sesión sobrevive a
  la actualización (la reentrada pide la biometría, como siempre).
- **Recordatorio semanal:** descartar la tarjeta («Agora não») la oculta
  7 días para esa versión; pasado el plazo vuelve a aparecer. El aviso
  silencioso del centro refleja el estado (disponible / descargando /
  lista / necesita atención) **una vez por versión**.
- **`minSupportedVersionCode` solo se lee y se guarda**: en este
  incremento nada bloquea por versión; el campo del servidor va vacío.

Verificado en el emulador contra el backend desechable con una release de
ejemplo 0.2.0 publicada solo ahí con la herramienta de la Fase 0.4: la
tarjeta apareció, la descarga progresó (66 % capturado) y terminó, el hash
verificó, «Instalar» pidió el permiso en contexto y abrió el instalador
del sistema, la instalación se completó (0.1.0 → 0.2.0) y la tarjeta
desapareció; con el hash anunciado manipulado en el desechable, la
descarga terminó en «Atualização descartada», sin ofrecer instalar y con
el archivo borrado. **Ninguna release real se publicó en producción.**
150 tests JVM (10 nuevos: máquina de estados y recordatorio semanal,
verificación de hash real, decisión de descarga automática y mapeo del
aviso del centro).

Con este incremento la **Fase 1 queda completa**. Lo que sigue es la
puerta del MVP en teléfono real, con su propia autorización: publicar la
primera release real (1.0) con sus notas mediante `publish-app-release`,
instalarla en el teléfono de Wilkin y verificar ahí el login real del
operador y la biometría con sensor.

## Compilar y probar

Requiere JDK 17 y el Android SDK (plataforma 34, build-tools 34).

```bash
cd packages/android
./gradlew testDebugUnitTest   # lógica de sesión y login en JVM
./gradlew assembleDebug       # APK de depuración en app/build/outputs/apk/debug/
./gradlew assembleRelease     # APK de release (firmado si la clave local existe)
./gradlew lintDebug           # lint de Android (informe en app/build/reports/)
./gradlew connectedDebugAndroidTest  # instrumentados (login, bloqueo, FAB) en el emulador conectado
```

El job `android` de CI corre en cada push y PR `testDebugUnitTest`,
`assembleDebug`, `lintDebug` y los instrumentados
(`connectedDebugAndroidTest`, sobre un emulador API 34 del runner),
además de la verificación de versión del APK.

### Firma de release

La clave de release de Central Noturna vive **fuera del repo**, en la máquina
de compilación: keystore `~/.android-keystores/central-noturna-release.jks`,
frase en `~/.android-keystores/central-noturna-release.passphrase.txt`
(0600) y propiedades sin secretos en
`~/.android-keystores/central-noturna-signing.properties` (rutas y alias).
`app/build.gradle.kts` lee ese fichero si existe y firma el build type
`release` con él; sin ese fichero, el release queda sin firmar, como antes.
Sin esa clave no se pueden firmar actualizaciones compatibles de la app:
hay que conservarla y respaldarla como la de Trindade.

## URL de la API

La URL base es configuración de compilación, no una constante en el código:

- por defecto, producción: `https://rmasolucoes.duckdns.org/`;
- se cambia con `-PapiBaseUrl=<url>` o la variable `RMA_API_BASE_URL`
  (debe ser una URL http(s) absoluta con barra final; desde el emulador, el
  backend local se alcanza en `http://10.0.2.2:<puerto>/`).

## Icono

El lanzador usa el emblema del panel (`branding/logo-concept-icon.png`, el
icono que la guía de marca reserva para la app Android), generado en las
densidades `mipmap-*` y como primer plano adaptativo; la pantalla de login
muestra el mismo emblema (`res/drawable-nodpi/app_logo.png`, derivado del
favicon de 192 px del panel).

## Publicación

La publicación del APK es un acto con su propia puerta: el APK firmado se
prueba primero en el emulador y después se publica en el servidor con la
herramienta de la Fase 0.4 (`publish-app-release`), con sus notas de versión
en pt-BR — sin notas, la versión no se anuncia. La primera release publicada
es la **1.0.0 (versionCode 3)**, del 19/12/2026, con la autorización expresa
de Wilkin tras la re-auditoría APTA. La última publicada es la **1.2.6
(versionCode 12)**, del 26/12/2026.
