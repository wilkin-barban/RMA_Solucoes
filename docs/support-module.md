# Soporte y mascota

**Auditoría R8:** usa el [guion de pruebas de Soporte y la mascota](qa-r8-support-mascot.md) para validar el módulo sin alterar datos de producción.

El módulo está en el panel autenticado de Central Noturna. El sitio público no se alteró. El contacto técnico muestra el correo público y apunta a la [página inicial del portafolio profesional de Wilkin](https://wilkinbarban.duckdns.org/), separado del contacto comercial. La guía viene de `docs/central-noturna-guia-primeiros-passos.pdf`: la API responde con el archivo, no con la página de la SPA. Tras la transferencia, el panel muestra los primeros 12 caracteres del SHA-256 como revisión del archivo.

Las etiquetas de la interfaz citadas en negrita se conservan en pt-BR, tal como aparecen en el panel.

## Habilitación

1. Sin configuración adicional, el contacto y el PDF siguen disponibles. El engranaje no aparece y los controles de **Suporte → Mascote** quedan bloqueados mientras no haya clave/modelo validado e IA activada. No hay llamadas automáticas a DeepSeek.
2. El operador de la infraestructura define `SUPPORT_ADMIN_IDS` con ID reales de usuarios autorizados, separados por coma, y `SUPPORT_MASTER_KEY` con **32 bytes aleatorios codificados en Base64**, mantenidos fuera de la base, del repositorio y de los logs. No reutilizar el secreto JWT. La configuración queda invisible para los demás usuarios.
3. En una sesión nueva del administrador, en **Suporte → Configurar DeepSeek**, confirmar la contraseña actual y presentar la clave. El servidor valida el proveedor y lista modelos, prueba texto con una pregunta fija y visión con una imagen sintética. Después de guardar, **Ativar IA** es una acción separada, con confirmación de contraseña. Ninguna clave se lee de vuelta.
4. Para desactivar, usar **Desativar IA**. Para revocar el secreto local, **Remover chave** y revocar la clave en la cuenta DeepSeek cuando aplique. Un cambio de clave abortado no afecta la configuración anterior. Un cambio de la clave maestra requiere una configuración nueva antes de reactivar el acceso. No imprimir la configuración interpolada de Compose ni adjuntar archivos de secretos a diagnósticos.

Si el acceso administrativo aún no está aprovisionado o si la sesión no tiene permiso, la sección **DeepSeek** informa que la configuración no está disponible. Habilitar el asistente para un administrador no activa la IA ni instala una credencial de proveedor.

La prueba de configuración vence en 5 minutos y pertenece a la sesión que suministró la clave. Tras el vencimiento o el reinicio del proceso, hay que probar de nuevo. La clave del proveedor se cifra con AES-256-GCM; el servicio no necesita abrir ningún registro operativo para generar respuestas.

En **3. Testar modelo**, sigue el resultado en la tarjeta de cada prueba. La interfaz muestra si está en curso, si pasó y qué respuesta reconoció (**OK** o **AZUL**); en caso de fallo indica el motivo conocido. Un color incorrecto reconocido aparece como respuesta, pero no aprueba la prueba. La interfaz no muestra texto libre del proveedor ni detalles internos. Si la solicitud de imagen es rechazada, verifica la compatibilidad del modelo seleccionado. Las dos pruebas siguen siendo obligatorias.

## Límites del piloto

- Preguntas guiadas por pantalla, en portugués de Brasil, respondidas por el catálogo local del panel. El modelo se usa solo en la demostración administrativa de texto y visión. La demostración visual es una captura **ficticia**; no hay subida libre de archivos, captura de la pantalla del operador ni historial persistente. Esos controles evitan enviar datos privados al proveedor.
- Los recordatorios de la mascota usan proyecciones locales, sin reenviarlas a la IA. No actualiza ni descarta avisos, no consulta registros crudos y no tiene herramientas de escritura. Las consultas nuevas necesitan alcance y contrato propios.
- Pix queda fuera de la mascota. Leer un comprobante no prueba la liquidación y no cambia el estado del cierre.
- Para introducir la funcionalidad en producción, confirmar un responsable autorizado, revisar visualmente las capturas del PDF y ejecutar una prueba real de texto y visión con datos ficticios y credencial dedicada. No usar registros ni comprobantes reales para pruebas. No publicar ni activar la IA como parte de una prueba local.

## Validación

Las pruebas en navegador real se ejecutan en el job `e2e` de CI en cada push/PR a `main` y también pueden ejecutarse localmente; antes, instala Chromium con `npx playwright install chromium`. Son dos configuraciones, y las dos forman parte de la prueba: `npm run test:e2e` (mascota: movimiento, apuntamiento, tutorial y viewport móvil 390×844) y `npx playwright test --config playwright.support.config.mjs` (versiones del Prompt Mestre y chat con proveedor simulado, en puertos propios). Los servidores son sintéticos y locales; nada llega a DeepSeek. Esas pruebas son independientes de `npm run check`.

Usar el Node 22.23.4 de CI:

```sh
npm ci
npm run check
node --test packages/backend/test/support.test.mjs packages/web/test/support.test.mjs
```

En el navegador, con base sintética, confirmar la descarga y la ausencia de la mascota sin IA, la configuración administrativa, texto, visión, Escape, posición, interruptor personal y acceso móvil. Simular el proveedor para las pruebas administrativas repetibles; una respuesta simulada no valida las credenciales ni el comportamiento de DeepSeek real. El chat en sí no depende del proveedor.

## Consultas de la operación y recordatorios

- En **Visão geral**, **Lançamentos** o **Fechamento**, pregunta en el chat **O que falta neste mês?** para ver el paso siguiente del cliente, contrato y mes seleccionados. El atajo **Abrir Fechamento** de un recordatorio mantiene ese contexto; no envía a revisión y no altera el estado.
- En **Lançamentos**, abre **Peças** o haz clic en **Editar** en la visita y pregunta en el chat por qué no puedes editar o adjuntar fotos. La mascota diferencia mes bloqueado, cierre pagado, falta de máquina vinculada y falta de pieza para adjuntar la foto. Cuando esas causas no explican el impedimento, pide verificar el error del formulario.
- Los recordatorios aparecen en el panel como globos discretos, sin audio, sin robar el foco y sin alterar notificaciones. La misma combinación de contexto y estado se avisa una vez por sesión, con al menos 45 segundos entre avisos. El contexto se reevalúa al cambiar de selección y, mientras la pantalla está visible, hasta una vez por minuto. No aparecen con la mascota oculta, en segundo plano ni sobre diálogos de confirmación.
- Las consultas operativas y los avisos son locales; en la interfaz, están disponibles solo mientras la mascota está habilitada. El endpoint autenticado devuelve solo códigos operativos y valida el vínculo entre cliente, contrato, mes y lanzamiento; no devuelve nombres, valores, fotos ni otros registros crudos.

## Radar, guía visual y diagnóstico

- **Radar de pendientes:** en **Visão geral**, la mascota puede mostrar hasta tres pasos siguientes. El orden es cierre enviado a revisar, tarifa vigente que termina en hasta siete días (sin sucesora que cubra el día siguiente), facturado a revisar y borrador. El radar no avisa del vencimiento contractual ni prueba el crédito. Cada elemento abre el contrato/mes correspondiente, sin alterar registros. Un aviso no se repite en la misma sesión; los elementos resueltos salen en la próxima consulta, al cambiar de módulo o en hasta un minuto con la pestaña visible.
- **Muestra dónde:** pregunta en el módulo actual dónde queda el control, mencionando el nombre o la función. Si la mascota ofrece localizar después de explicar el asunto, responde «Onde fica?». En **Fechamento**, apunta a **Abrir PDF A4** o **Criar rascunho**; en **Lançamentos**, a **Novo atendimento**; en **Parâmetros**, a **Tarifas por vigência**. El destacado solo aparece para el control registrado, único, visible y disponible en ese contexto. La mascota se acerca por un lado libre y apunta, sin hacer clic ni guardar la posición de la orientación. Al cancelar o perder el objetivo, vuelve a la posición personal. Con movimiento reducido no hay animación de desplazamiento; si no hay espacio, el control solo se destaca. Si no está disponible, lo explica sin apuntar a otro control. Escape termina el destacado; no se ejecuta ninguna acción del formulario.
- **Diagnóstico de PDF y fotos:** pregunta en el chat en el módulo del fallo (por ejemplo, «Por que o PDF não abre?»). Si hay un código local correspondiente y reciente, la UI añade el consejo específico; nada se envía a ningún proveedor. El diagnóstico no se reutiliza fuera del contexto ni después de 15 minutos.
- **Componentes del cálculo:** pregunta en el chat de **Lançamentos**, con la visita abierta en **Editar** o **Peças**, algo como «Por que esta visita deu R$ 1.020,00?». La respuesta es local: minutos por franja, tarifa de la vigencia aplicada, minutos trabajados, si la visita está incluida en el abono, feriado y piezas de esa visita. Usa el cálculo congelado cuando el mes salió del borrador. Nada de eso va al proveedor y nada se altera.
- `GET /api/support/radar` usa la autorización existente del panel y devuelve solo códigos, identificadores internos para navegación, mes y fin de vigencia cuando aplica. El cliente no envía identificadores al consultar el radar; no hay consultas genéricas.
- `POST /api/support/conversation` también sirve proyecciones locales: el pendiente del mes, los impedimentos de una visita y los componentes del cálculo de la visita seleccionada. Esas respuestas se etiquetan **Consulta do painel** y traen solo el registro autorizado del alcance actual; el proveedor no participa en ellas.

## Cómo conversa la mascota y recibe un nombre

- El saludo usa solo el primer nombre del perfil autenticado. Si el perfil no informa un nombre utilizable, la mascota dice «Oi!» sin mostrar correo ni identificador. Usa portugués de Brasil, con tono cercano y orientaciones sobre la pantalla actual. Las respuestas de la IA tienen la misma instrucción de idioma y tono.
- En **Suporte → Mascote**, la invitación a darle un nombre aparece ocasionalmente solo si la mascota está activa, sin interrumpir tareas. El interruptor **Ativar mascote** y el campo **Nome da mascote** son las únicas preferencias.
- **Salvar nome** altera solo la preferencia de la mascota para ese operador en ese navegador. El nombre no se sincroniza entre dispositivos. Ni el nombre del operador ni el de la mascota va a DeepSeek. No hay alteración en clientes, contratos ni demás registros.

## Conversar con la mascota

Haz clic en el manómetro para abrir solo la conversación y escribe en **Sua pergunta**. La ventana acompaña a la mascota al arrastrarla o moverla con las flechas y cambia de lado cerca de los bordes. No hay caja de herramientas ni selector de pantalla: usa el chat en la pantalla donde surgió la duda. El radar espontáneo permanece cuando está activado. La configuración de DeepSeek sigue en Suporte. El clic derecho en el manómetro lleva a **Suporte**.

- Los asuntos reconocidos incluyen contratos, feriados y tarifas en **Parâmetros**; cliente nuevo en **Visão geral**; registro e historial de equipos; visitas y fotos; borrador, PDF, factura y revisión; filtros de **Histórico**; restauración y auditoría en **Lixeira**; sesiones en **Minha conta**; guía y contacto en **Suporte**. Una pregunta ambigua o fuera del catálogo recibe una solicitud de aclaración, sin enviar nada al modelo. Preguntar explícitamente qué se puede hacer en la pantalla sigue mostrando una orientación general.
- Cada respuesta identifica la fuente: **Consulta do painel** cuando el servidor leyó el contexto real de trabajo, o **Guia local** para orientación fija, aclaración, privacidad y respuestas del catálogo. El chat **no** usa texto del modelo: el proveedor queda detrás de **Suporte → Configurar DeepSeek** y de las pruebas de texto y visión del administrador. La opción destacada por la guía visual no la ejecuta la mascota.
- Ejemplo en **Fechamento**: escribe «Como tiro o PDF?». La respuesta es en portugués; una pregunta en español también se responde en portugués. Después, «Sim» u «Onde fica?» pide a la mascota que destaque **Abrir PDF A4**. El destacado usa el mismo objetivo registrado de **Muestra dónde**; no hace clic y solo aparece si el botón válido está presente. Cuando se pregunta qué falta en el mes, el servidor consulta directamente el estado autorizado de la selección, sin IA.
- Hasta seis interacciones quedan visibles en memoria en el navegador. Cerrar el panel, cambiar de pantalla, cliente, contrato, mes, visita o sesión descarta el contexto anterior. El servidor guarda temporalmente solo el asunto y el objetivo permitido, aislados por sesión/contexto; el encadenamiento vence tras cinco minutos sin interacción.
- Las conversaciones del panel no llegan al proveedor: la respuesta sale del catálogo revisado y del contexto autorizado. En la configuración administrativa, el proveedor recibe solo la pregunta fija de la prueba y la imagen sintética, nunca texto tecleado, nombres, historial crudo, ID ni estados privados. Las preguntas con datos sensibles reconocibles se rechazan sin mostrarlos en la conversación. Las consultas de datos siguen siendo locales y de lectura; la mascota no ejecuta cambios. Sin IA habilitada, la conversación queda indisponible. Un proveedor indisponible no altera el chat: la respuesta catalogada se sirve del mismo modo y no existe fallback de modelo que declarar. No envía archivos ni Pix.

### Catálogo de controles del panel

El catálogo en `packages/web/src/modules/support-controls.mjs` explica acciones de los nueve módulos autenticados y de la navegación. Cada entrada describe qué hace el control y cuándo usarlo, en portugués, con términos de búsqueda en español. Al incluir una acción, registra un identificador estable, su etapa y si es seguro destacarla. Prefiere `data-support-target` para textos dinámicos o repetidos. El selector, la etiqueta o el identificador solo se usan si constan en la lista revisada.

La guía no hace clic, envía, restaura, autentica ni cambia de módulo. Solo apunta a un control inequívoco, renderizado y habilitado. Si hay varias filas, la selección local explícita puede resolver acciones no destructivas; en caso contrario, pide al operador que seleccione o filtre. Las confirmaciones, las operaciones marcadas como irreversibles y algunos controles de seguridad reciben solo explicación, y los diálogos modales siguen sin superposición. La consulta local no envía preguntas, valores de campos ni texto de la página al proveedor. Para pendientes, sigue valiendo el estado autorizado del panel; verificar el crédito en el banco no puede sustituirlo la mascota.

Ejemplos: «¿Qué botones hay aquí?», «¿Para qué sirve Registrar feriado?» y «¿Dónde queda?». Al no reconocer un botón, pregunta por el flujo o sigue la ayuda del módulo; la mascota no debe inventar una ubicación.

La prueba de inventario verifica los elementos de acción de JSX, incluidas las variaciones condicionales. Usa un identificador de guía estable en cada botón que puede indicarse y un identificador de explicación en acciones de sesión antes del inicio de sesión, confirmaciones protegidas y controles internos de la conversación. La mascota no adivina entre etiquetas cortas iguales; prefiere el registro activo solo cuando la acción lo permite. Si el control está en otro módulo, responde con el nombre de la pantalla y ofrece destacar su entrada en el menú, sin navegar por sí sola.
