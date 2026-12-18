# Central Noturna Android Client Specification

## Purpose

Definir la futura aplicación Android de Central Noturna como un espejo funcional nativo de `/app`, todavía no implementado al 18/12/2026, con el mismo backend y las mismas reglas.

## Requirements

### Requirement: Estado de planificación

La app Android MUST considerarse planificada y no existente hasta que sus fases sean implementadas, verificadas y publicadas mediante las puertas de aprobación del proyecto.

#### Scenario: Un agente consulta si la app ya existe

- GIVEN la planificación cerrada del 18/12/2026
- WHEN no hay PR de implementación aceptado
- THEN la respuesta es que no hay código Android de RMA
- AND el siguiente paso es la Fase 0, no una publicación

### Requirement: Espejo sin Suporte ni mascota

La app MUST reproducir el flujo operativo completo de la web con patrones Android. Suporte y la mascota MUST permanecer exclusivamente en la web.

#### Scenario: Mapa de módulos

- GIVEN el alcance de la Fase 2
- WHEN se compara con `/app`
- THEN están Dashboard, Clientes, Lançamentos, Peças, Equipamentos, Fechamento, Histórico, Parâmetros, Lixeira y Minha Conta
- AND no están Suporte ni la mascota

### Requirement: Diseño y stack cerrados

La app MUST construirse con Kotlin y Jetpack Compose siguiendo el diseño B «Clara». El backend MUST seguir siendo la autoridad de cálculo y estados.

#### Scenario: Previa de un lanzamiento en Android

- GIVEN una visita que se está tecleando en el teléfono
- WHEN la app necesita su importe
- THEN solicita la previa al servidor
- AND muestra la respuesta sin calcular una alternativa local

### Requirement: Conectividad y fotos

La app MUST funcionar online con caché local de solo lectura. MUST NOT permitir escritura de negocio sin conexión. Las fotos MUST poder tomarse con la cámara o elegirse de la galería y MUST poder esperar en una cola local de subida asociada a un registro ya existente en el servidor.

#### Scenario: Foto tomada sin red

- GIVEN una visita ya guardada en el servidor y una foto tomada sin conexión
- WHEN vuelve la red
- THEN la foto se sube una sola vez
- AND mientras espera se muestra como pendiente de envío

### Requirement: Notificaciones y centro de avisos

El sistema MUST mantener un buzón por usuario con avisos idempotentes y estado de lectura. Solo los eventos urgentes definidos MUST sonar; el centro MUST recoger también eventos generados desde la web y MUST NOT imponer una ventana de silencio.

#### Scenario: Factura menor registrada en la web

- GIVEN una factura externa por debajo del total en un fechamento
- WHEN el evento entra en el buzón
- THEN Android puede mostrarlo en el centro de avisos
- AND el evento pertenece a la categoría urgente definida

### Requirement: Sesión y seguridad

La app MUST usar sesión larga con refresh rotativo protegido por el almacenamiento seguro del sistema y desbloqueo biométrico para reentrar. La contraseña MUST NOT guardarse. El 2FA MUST exigirse cuando la sesión caduca o se revoca.

#### Scenario: Reentrada diaria

- GIVEN una sesión móvil viva
- WHEN el operador abre la app al día siguiente
- THEN puede desbloquear con biometría
- AND no necesita teclear la contraseña salvo caducidad o revocación

### Requirement: Actualización no bloqueante

La app MUST comprobar versiones sin bloquear el trabajo, MUST mostrar las notas de la versión antes de instalar y MUST instalar solo por acción expresa del usuario. Un mecanismo de versión mínima MUST permanecer desactivado salvo decisión expresa futura.

#### Scenario: Hay una actualización pendiente

- GIVEN `latest-release` anuncia una versión mayor con notas
- WHEN el operador sigue trabajando
- THEN ve como máximo un aviso silencioso y una tarjeta no modal descartable
- AND puede seguir usando todas las funciones con la versión instalada
- AND la descarga ocurre en segundo plano
- AND la instalación solo comienza cuando pulsa «Instalar agora»

### Requirement: Logging separado por aplicación

El backend MUST registrar el origen `web` o `android`, la versión de la app y un id de correlación por operación. Android MUST conservar solo un registro local acotado y MUST NOT enviarlo sin acción expresa del operador.

#### Scenario: Un guardado falla en Android

- GIVEN un error al guardar una visita desde el teléfono
- WHEN se investiga con el id de correlación local
- THEN el registro del servidor identifica la petición, su origen Android y su resultado
- AND se puede distinguir de un fallo equivalente en la web
