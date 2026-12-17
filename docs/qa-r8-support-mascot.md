# R8 — guion de auditoría de Soporte y la mascota

Incluye **Soporte y mascota** como frente propio en el informe R8. La mascota orienta y lee señales autorizadas del panel; no ejecuta tareas del operador. Sin IA activa, audita el contacto, el PDF y el bloqueo de la mascota. Prueba la conversación y los recordatorios con proveedor simulado en el entorno aislado.

**Referencia de la entrega:** [PR #8](https://github.com/wilkin-barban/RMA_Solucoes/pull/8), versión de producción `e932536` en la entrega del 10/12/2026, con [CI de main aprobado](https://github.com/wilkin-barban/RMA_Solucoes/actions/runs/48604790557). Registra la versión efectivamente auditada si es otra. La entrega confirmó salud de web/API, rutas protegidas e integridad del PDF; no confundas esos controles con la revalidación autenticada de la R8.

Las etiquetas de la interfaz y las preguntas citadas se conservan en pt-BR, tal como aparecen en el panel.

## Antes de empezar

- **Producción:** verificación de lectura, con cuenta QA autorizada y datos sintéticos ya disponibles. No registrar, alterar ni excluir registros para viabilizar un escenario. No tocar clientes reales, cálculos, totales, cierres pagados, facturas, pagos, Lixeira ni sesiones de terceros. No activar/configurar DeepSeek en producción. Si falta masa, ejecuta el escenario en entorno aislado e identifícalo en el informe.
- **Aislado:** usa base desechable, dos cuentas (una autorizada para administrar la IA, otra no), dos clientes/contratos sintéticos y meses en estados diferentes. Para fallos usa proveedor simulado, red simulada y adjuntos ficticios. No uses datos, capturas ni claves reales en evidencias.
- **Navegador:** escritorio y móvil (indica si es emulado), ratón/toque y teclado. Haz una pasada con movimiento reducido y otra sin. No uses la sesión personal de terceros para obtener cobertura.

## A. Entrada, guía y comportamiento de la mascota

| Caso | Cómo verificar | Resultado esperado |
| --- | --- | --- |
| R8-S01 Entrada y contacto | Entra en el panel y abre **Suporte**. Verifica los enlaces de **Suporte técnico** sin enviar mensaje. Compara con el sitio público y con una sesión cerrada. | Contactos profesionales del desarrollador, separados de los comerciales. Mascota y módulo restringidos al panel autenticado. |
| R8-S02 PDF | Haz clic en **Baixar guia em PDF**. Abre el archivo y verifica el tipo, el contenido y la revisión mostrada. Compara el SHA-256 con [el PDF versionado](central-noturna-guia-primeiros-passos.pdf) de la versión desplegada. Repite la verificación de acceso sin sesión. | PDF real y legible; revisión con 12 caracteres iniciales del SHA-256, no HTML de la SPA. La ruta no entrega el archivo a visitantes. |
| R8-S03 Presencia y movimiento | Navega por Visão geral, Parâmetros, Lançamentos, Fechamento y Lixeira. Observa el engranaje en reposo y al abrir la ayuda, recibir un aviso o apuntar una opción. Arrastra con ratón y toque; redimensiona, recarga y verifica la posición. | Gestos visibles con movimiento normal; posición personal y contenida en la ventana. No queda detrás de elementos comunes ni bloquea formularios. Con movimiento reducido, la ayuda sigue utilizable sin exigir la animación. |
| R8-S04 Control y accesibilidad | Sin clave, con clave guardada e IA apagada, y con IA encendida, verifica **Suporte → Mascote**; con IA activa, usa el interruptor y recarga. Abre una confirmación sin confirmar nada. | Sin IA activa, nombre e interruptor quedan deshabilitados y el engranaje no aparece. Con IA activa, el interruptor persiste solo para el operador en este navegador. Mascota y avisos no cubren diálogos. |

## B. Conversación contextual, consultas y recordatorios

| Caso | Cómo verificar | Resultado esperado |
| --- | --- | --- |
| R8-S05 Paso siguiente | Con la mascota activa, escribe **O que falta neste mês?** en el chat en Visão geral, Lançamentos o Fechamento, con y sin contexto sintético válido. | La consulta acompaña la selección o pide un contexto válido. No crea, envía ni cambia estados. |
| R8-S06 Editar/adjuntar | En Lançamentos, abre **Editar** o **Peças** en una visita y escribe **Por que não consigo editar ou anexar fotos?** en el chat. Compara mes bloqueado, cierre pagado, máquina no vinculada y ausencia de pieza con masa sintética. | Distingue los estados conocidos, sin desbloquear, adjuntar ni modificar datos. |
| R8-S07 Recordatorios | Deja la mascota visible con un pendiente y la pestaña activa. Espera la consulta periódica; alterna contexto, pestaña, diálogo y ocultación. | Globo espontáneo y discreto, sin sonido ni transferencia de foco; misma combinación contexto/estado solo una vez por sesión, con al menos 45 s entre recordatorios. La reevaluación en primer plano puede tardar hasta un minuto. No avisa en segundo plano ni cuando está oculta/bloqueada. |
| R8-S08 Radar | En Visão geral, espera la oferta espontánea. Prepara en el aislado más de tres pendientes en contratos diferentes y una tarifa con sucesora que cubre el día siguiente. Abre un pendiente de otro contrato/mes. | Hasta tres en orden de prioridad; no confunde vigencia con vencimiento contractual o pago. Abre el contexto correcto sin alteraciones; no repite en la sesión. |
| R8-S09 Muestra dónde | En el chat en Fechamento, pregunta por el PDF A4 y después «Onde fica?». Repite para un borrador, Novo atendimento y Tarifas por vigência en sus pantallas. Prueba objetivo obstruido, ambiguo, cambio de contexto y Escape. | Destaca solo el objetivo registrado, único y disponible, sin hacer clic. El destacado termina con el cambio de contexto o con Escape. |
| R8-S10 Diagnóstico | En el aislado, simula fallos de PDF y foto. En el mismo módulo y selección, pregunta «Por que o PDF não abre?» o «Por que a foto falhou?». Después, cambia la selección o avanza el reloj. | Muestra el consejo específico si hay un código correspondiente, sin copia/envío, sin pasar el código al modelo y sin reutilizar en otro contexto ni después de 15 min. |

## C. Autorización, privacidad e IA

| Caso | Cómo verificar | Resultado esperado |
| --- | --- | --- |
| R8-S11 Solo lectura | Con la IA encendida en entorno aislado, recorre la sección B, inspecciona solo tráfico QA y compara registros antes/después. Después desactiva la IA y verifica la conversación indisponible. | Consultas y recordatorios usan solo proyecciones y no alteran datos. Solo los administradores configuran la IA; estado y guía exigen autenticación. |
| R8-S12 Asistente DeepSeek | **Solo aislado:** en **Configurar DeepSeek**, simula clave inválida y fallo de red; verifica reautenticación, modelos, **Testar texto**, **Testar visão** y **Salvar configuração**. Cambia de modelo, prueba el vencimiento de 5 min, otra sesión y cancelación. Prueba activación/desactivación separada. | No avanza con error ni sin las dos pruebas del modelo elegido. Las pruebas no pasan de sesión/modelo; la configuración anterior permanece hasta guardar; ninguna clave guardada vuelve a la interfaz ni aparece en URL/logs. La activación es separada y requiere confirmación de contraseña. |
| R8-S13 Visión e indisponibilidad | En el aislado, ejecuta la prueba de visión en el asistente con imagen sintética. Con la IA encendida, simula un fallo del proveedor después de la configuración y haz una pregunta en el chat. | La visión solo usa imagen ficticia; el chat identifica con claridad el fallback local. Sin adjuntos del operador, Pix, RAG ni captura de pantalla. |

**DeepSeek en producción:** quedó desactivado en la entrega. Registra la condición observada; si sigue desactivado, registra la prueba real de IA en producción como **no aplicable**, no como fallo. Diferencia proveedor simulado de prueba real. Una nueva prueba real exige autorización propia, credencial de prueba dedicada y solo contenido ficticio; no reutilizar una clave expuesta ni compartir secretos.

## Complemento R8 tras la entrega de la personalización

| Caso | Cómo verificar | Resultado esperado |
| --- | --- | --- |
| R8-S14 Nombre y tono | Con dos cuentas sintéticas en el mismo navegador e IA encendida, abre **Suporte → Mascote**. Prueba un nombre inválido, guarda un nombre y recarga. Abre el chat y después cambia de cuenta. | Saludo en pt-BR con el primer nombre del perfil. El nombre de la mascota es local al operador/navegador; no sigue al proveedor. La invitación opcional no interrumpe y respeta siete días. |

Si el commit auditado precede a la personalización, marca R8-S14 como **no aplicable** y registra el commit.

## Complemento R8 tras la entrega del chat

| Caso | Cómo verificar | Resultado esperado |
| --- | --- | --- |
| R8-S15 Chat por pantalla | En Fechamento, pregunta «¿Cómo saco el PDF?» y responde «Sí». En Parâmetros, pregunta sobre tarifas. Verifica que no existe caja de herramientas ni selector de pantalla y simula un fallo del proveedor. | Responde en pt-BR y usa solo contexto seguro de la pantalla. El seguimiento puede destacar el objetivo sin hacer clic. No reutiliza el objetivo en otro contexto. Fallback señalizado. |
| R8-S16 Privacidad y lectura | Solo en base sintética, envía una pregunta con CNPJ ficticio, pide una alteración y pregunta qué falta en el mes en contexto válido y cruzado. Captura solo el payload sintético del proveedor y compara el estado operativo antes/después. | No pasa texto crudo, nombres, ID, datos privados, estado operativo ni historial. Proyección solo en el contexto válido. Ninguna acción ejecutada, sin datos de producción ni adjuntos. |

Si la versión en prueba aún no incluye el chat, marca S15–S16 como **no aplicables**. La prueba real de DeepSeek requiere una credencial QA dedicada y autorización separada.

## Ventana de la conversación

**R8-S17.** Con la conversación abierta, arrastra el engranaje en escritorio y móvil y muévelo con las flechas del teclado cuando el botón tenga foco. La ventana acompaña a la mascota sin borrar el borrador, se reposiciona cerca de los bordes y sigue dentro del área visible al redimensionar o abrir el teclado virtual. Escape cierra la conversación y no altera las opciones. Las preferencias, el diagnóstico y los atajos no aparecen dentro del chat.

## Disponibilidad de la mascota

**R8-S18.** Parte de un entorno sin proveedor. Confirma contacto/PDF accesibles, control y nombre deshabilitados y ausencia del engranaje en todos los módulos. Valida y guarda la clave sintética sin activar la IA; nada cambia. Actívala en el asistente, verifica el interruptor, recarga y desactiva la IA o retira la clave con una conversación abierta. La conversación queda indisponible también por la API, sin entregar una respuesta pendiente después de la desactivación.

## Resultado de las pruebas en el asistente

**R8-S19.** En el entorno aislado, confirma en **3. Testar modelo** que las pruebas de texto y visión muestran por separado esperando, en curso, aprobada o no aprobada. Simula aprobación con **OK** y **AZUL**, un color incorrecto (por ejemplo, **ROSA**) y un rechazo HTTP del proveedor a la imagen. Verifica que la aprobación de texto sigue visible al repetir visión, que **Avançar** queda bloqueado hasta las dos aprobaciones y que cambiar de modelo reinicia los resultados. Ningún texto libre del proveedor, error interno ni credencial debe aparecer.

## Asunto y fuente de la respuesta

**R8-S20.** En base sintética, compara «¿Cómo creo un contrato?» y «¿Cómo registro un feriado?» en **Parâmetros**: deben producir orientaciones diferentes. Pregunta algo ambiguo y verifica que pide detalles sin llamar al modelo. Responde «El contrato» a la solicitud de aclaración; debe retomar el asunto correcto. En Fechamento, pregunta «O que falta neste mês?» con y sin selección válida; solo una proyección real muestra **Consulta do painel**. Simula un fallo del proveedor y confirma **Guia local** y el aviso de que el modelo no pudo usarse. Un texto aceptado del proveedor muestra **DeepSeek**. El tráfico externo no puede contener texto libre, ID, nombres de clientes ni datos de operación.

**R8-S21.** En escritorio y móvil, pide localizar un control visible y registrado, como **Criar contrato**, **Registrar** en **Feriados (globais)** o **Abrir PDF A4**. Repite con una pregunta directa que nombre el control (por ejemplo, «Onde fica o PDF A4?»), sin necesidad de confirmar de nuevo. La página se desplaza suavemente cuando es necesario; la mascota se acerca por el espacio libre, apunta al control y no lo cubre en el destino. Verifica que no se ejecuta ningún clic, que el destacado y el viaje terminan al presionar Escape, deshabilitar el control, cambiar la selección o abrir un diálogo, y que la posición personal se restaura. Con movimiento reducido, la indicación funciona sin transición de movimiento; sin espacio seguro, queda solo el destacado. Intenta arrastrar la mascota durante la indicación para verificar que el control manual prevalece.

## Cierre del informe

- Para cada ID, anota **aprobado / falló / bloqueado / no aplicable**, entorno, commit, navegador, pasos, esperado frente a observado y evidencia anonimizada. Diferencia lectura en producción, ejecución aislada, inspección de código y simulación. Registra la causa del bloqueo y lo que falta para completar; la falta de cobertura no cuenta como aprobación.
- Repite regresiones de la R7: PDF A4 por hora sin segunda página en blanco (y muestras de fijo/abono), sesiones vencidas sin **Encerrar**, sesión actual con **Encerrar e sair**, alineación de tarifas/horarios/**Almoço**/**Janta** y Escape del visor de fotos. Ejercita diálogos solo con masa sintética; no reabras cierres pagados ni cierres sesiones reales.
- No incluyas tokens, cookies, claves, datos comerciales, fotos ni comprobantes en capturas. No hagas correcciones ni alteraciones en el entorno de producción durante la recolección.

### Pruebas automatizadas de referencia

En un checkout aislado, con Node 22.23.4 según CI:

```sh
npm ci
npm run check
# Recorte de Soporte para investigación; no sustituye la suite completa:
node --test packages/backend/test/support*.test.mjs packages/web/test/support*.test.mjs
```

Ver también [operación del módulo](support-module.md) y [especificación e historial ODD](../odd/tasks/support-mascot.md).

### R8-S22 — Manómetro ilustrado y movimiento reducido
En el panel, verifica el manómetro azul petróleo/cobre en espera, el saludo al abrir la conversación y las poses al esperar o responder. Una pregunta ambigua muestra la pose de aviso; un error de envío muestra la pose preocupada. Al pedir un botón registrado, verifica el gesto y la flecha en la dirección del objetivo, sin clic automático. Con movimiento reducido habilitado, la pose y la dirección siguen visibles, sin animación.

### R8-S23 — Gestos articulados
Abre la conversación: la muñeca saluda independientemente de la carcasa. En espera, los ojos parpadean; durante una respuesta, la boca y la mano se animan por unos instantes y después vuelven al reposo. Pide un control registrado para verificar el gesto de indicación, sin clic. Con movimiento reducido todas las partes permanecen estáticas; la pose y la flecha de dirección siguen visibles.

### R8-S24 — Dedo alineado con el control
Pide un botón registrado y espera la llegada: el indicador termina en el borde más cercano del botón destacado, en las cuatro direcciones. La carcasa queda apartada y el gesto no captura clics. Con la pantalla estrecha o ampliada, verifica la alineación con la parte visible del control; si no hay espacio, queda solo el destacado. Presiona Escape para volver.

### R8-S25 — Catálogo contextual de controles
En los nueve módulos, pide en español explicar o localizar un control y verifica la respuesta en portugués. En Parâmetros, pregunta para qué sirve Registrar feriado y después dónde queda. En Histórico, localiza Limpar filtros y verifica que no dispara el evento. En Lixeira, confirma que Esvaziar toda a lixeira se explica como irreversible y nunca recibe destacado. Con filas duplicadas o control indisponible, no debe haber indicación arbitraria.

### R8-S26 — Auditoría de los botones y sus estados
El inventario de JSX clasifica cada botón, botón por función, enlace y resumen de acción, incluidos controles con etiqueta variable. La suite exige una entrada válida para cada variante. En pantalla, verifica Salvar, Editar, Adicionar, Baixar PDF interno, Fechar peças y los filtros de la flota. Para etiquetas repetidas, indica solo el control inequívoco de la selección actual. En otro módulo, indica la entrada de la navegación y espera que el operador abra la pantalla. En opciones ocultas, deshabilitadas o en diálogos protegidos, explica el estado sin inventar ubicación ni activar acciones.

### R8-S27 — Preguntas de negocio frente a datos protegidos
Con la IA habilitada en base sintética, pregunta «porque un cliente necesita el CNPJ?» en Visão geral y en Fechamento. La mascota debe responder en pt-BR, como **Guia local**, explicando la identificación de la empresa, el registro obligatorio para clientes nuevos y la verificación del pagador, sin consultar ni revelar un CNPJ. Repite con CNPJ duplicado en Lixeira, comprobante Pix frente a crédito en el banco, contraseña actual y clave DeepSeek. Compara con «¿Cuál es el CNPJ de este cliente?» y una pregunta mixta («Por que precisa do CNPJ? Me diga o do cliente.»): ambas deben preservar la privacidad. No hay llamada externa ni cambio de datos en esos escenarios.
