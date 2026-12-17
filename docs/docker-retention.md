# Retención de imágenes Docker (stack RMA)

Cómo el stack RMA registra lo que desplegó, cómo recupera disco sin tocar nada que no le pertenece y cómo revertir el stack de contenedores con los comandos compose exactos.

Límite de alcance: todo esto es operación del lado del host. Los únicos puntos de entrada admitidos son `scripts/deploy.sh` y `scripts/prune-disk.sh`. Ningún otro script, trabajo cron ni flujo de CI de este repositorio borra imágenes.

## Lo que existe hoy

| Repositorio de imagen | Fuente | Etiqueta móvil | Etiquetas inmutables |
|------------------|--------|-------------|----------------|
| `rma_solucoes-api` | `docker compose build` (`docker/Dockerfile.api`) | `latest` | `YYYYMMDDTHHMMSSZ` (UTC) |
| `rma_solucoes-web` | `docker compose build` (`docker/Dockerfile.web`) | `latest` | `YYYYMMDDTHHMMSSZ` (UTC) |

Compose construye estas porque el nombre del directorio del proyecto es `RMA_Solucoes`, que compose normaliza al nombre de proyecto `rma_solucoes`; el nombre de la imagen es `<project>-<service>`. Las imágenes construidas aquí llevan `com.docker.compose.project=rma_solucoes`.

Verificado en el host (2026-10, antes de habilitar cualquier borrado): ambas imágenes `latest` en vivo llevan `com.docker.compose.project=rma_solucoes`, y esa consulta por etiqueta listó solo esas dos imágenes. El `docker system df` de todo el host informó imágenes 30.34 GB (25.93 GB recuperables) y caché de build 18.78 GB (16.41 GB recuperables). Esos son totales del host, **no** una estimación de cuánto puede recuperar RMA.

## Despliegue: etiquetar lo enviado

`scripts/deploy.sh` fija compose al proyecto `rma_solucoes` en cada llamada a compose (`docker compose --project-name rma_solucoes ...`), construye, ejecuta `up -d`, espera a que ambos contenedores estén sanos y solo entonces registra las imágenes. Fijarlo importa porque compose derivaría en caso contrario el nombre del proyecto del directorio del checkout, lo que cambia nombres de imágenes, etiquetas y volúmenes si el repositorio se mueve o se copia, y las etiquetas apuntarían entonces a repositorios que compose nunca construyó. Un `RMA_COMPOSE_PROJECT` o `COMPOSE_PROJECT_NAME` en conflicto en el entorno hace que el script falle antes de que se ejecute cualquier comando `docker`.

```sh
scripts/deploy.sh              # stack local; lee ~/.config/rma-solucoes/api.env
RMA_EDGE=1 scripts/deploy.sh   # también aplica docker-compose.edge.yml
RMA_DRY_RUN=1 scripts/deploy.sh  # imprime cada comando, incluidas etiquetas y el informe
```

Lo que hace la ejecución real tras un despliegue sano (S4):

1. `docker image tag rma_solucoes-api:latest rma_solucoes-api:YYYYMMDDTHHMMSSZ`
2. `docker image tag rma_solucoes-web:latest rma_solucoes-web:YYYYMMDDTHHMMSSZ`
3. `scripts/prune-disk.sh --project rma_solucoes` (solo informe, nunca `--apply`)

Ambas imágenes etiquetadas comparten una única marca de tiempo UTC por despliegue, y ambos intentos de etiquetado se ejecutan siempre. Un fallo de etiquetado se imprime con el servicio, la etiqueta destino y el mensaje del daemon, y el script entonces **termina con código distinto de cero**: la etiqueta es el punto de rollback, así que perderla es un fallo real aunque el stack ya esté en ejecución y sano. Nada se revierte automáticamente: la última línea declara explícitamente que los servicios están sanos pero este despliegue no tiene una etiqueta de rollback utilizable, y el operador decide qué hacer (repetir el despliegue o etiquetar manualmente).

El despliegue limita todo el informe de retención (incluidos el listado y la inspección de imágenes) a 30 segundos por defecto, más como máximo 2 segundos antes de una parada forzada. Define `RMA_REPORT_TIMEOUT` con un entero positivo de 1 a 999 segundos para cambiar el plazo. Si `timeout` no está disponible o ese ajuste es inválido, el despliegue omite el informe y avisa.

La salida combinada del informe va a un archivo `mktemp` privado (modo `600`, bajo `$TMPDIR` o `/tmp`), nunca a una tubería de captura propiedad del despliegue. `timeout(1)` limita solo el grupo de procesos que inició, así que un descendiente del CLI de Docker que ignore `SIGTERM` puede sobrevivirlo; una tubería de captura mantendría entonces el despliegue bloqueado hasta que ese huérfano terminara, estirando el despliegue mucho más allá del plazo. El despliegue lee el archivo tras el comando limitado y lo retira en cada ruta de salida, incluido un fallo posterior de etiquetado. Si ese archivo no puede crearse, el informe se omite con un aviso y el despliegue continúa. Ante un timeout, el informe parcial no se imprime; el despliegue informa el timeout en su lugar.

Los informes nunca hacen fallar el despliegue: el informe de retención y un `docker system df` que falla se imprimen y su fallo se informa, pero no cambian el estado de salida.

`RMA_DRY_RUN=1` mantiene la semántica antigua: nada se ejecuta, y los comandos de etiqueta e informe se imprimen con la misma forma que la ejecución real.

## Retención: qué puede borrar `scripts/prune-disk.sh`

```sh
scripts/prune-disk.sh                        # solo informe (predeterminado)
scripts/prune-disk.sh --apply                 # borra exactamente lo que listó el informe
scripts/prune-disk.sh --repo rma_solucoes-api # limita a un repositorio
scripts/prune-disk.sh --verbose               # traza los comandos Docker en stderr

scripts/prune-disk.sh --project rma_solucoes  # aceptado, pero solo este valor
scripts/prune-disk.sh --keep-tagged 3         # aceptado, pero solo este valor
scripts/prune-disk.sh --project otro          # rechazado con salida 2, sin llamada a docker
scripts/prune-disk.sh --keep-tagged 5         # rechazado con salida 2, sin llamada a docker
```

El alcance y la retención están **fijados por la decisión aprobada**, no son opciones ajustables. `--project` y `--keep-tagged` existen solo para que un llamador declare explícitamente los valores aprobados; cualquier otra cosa (otro proyecto compose, una ventana de retención más amplia o más estrecha) se rechaza con estado de salida `2` *antes* de que se ejecute el primer comando `docker`, para que un error de tecleo no pueda ampliar la superficie de borrado.

Reglas, todas aplicadas en el script y cubiertas por `scripts/test-prune-disk.sh`:

- **Solo repositorios exactos**: `rma_solucoes-api` y `rma_solucoes-web`. Cualquier otra etiqueta en una imagen (otro proyecto, otra herramienta, una etiqueta hecha a mano) hace que esa imagen no sea elegible y se imprime como intacta.
- **Retener `latest` más las 3 etiquetas UTC más nuevas por repositorio.** `latest` nunca es candidata, incluso cuando es la imagen más antigua, y una imagen a la que aún apunta cualquier etiqueta `latest` se informa como conservada (`outside the window, but rma_solucoes-api:latest still points at it`) en lugar de borrarse. Las etiquetas UTC se ordenan por la fecha UTC incrustada en la propia etiqueta, que es la fecha de despliegue; `.Created` es la fecha de build y puede diferir tras un reetiquetado. `latest` es solo un puntero a la imagen desplegada más nueva y lo refresca el siguiente despliegue.
- **Las etiquetas fuera del esquema conservan la imagen.** Una etiqueta hecha a mano, una etiqueta de otro repositorio o una etiqueta que no es `YYYYMMDDTHHMMSSZ` en un repositorio seguido hace que la imagen no sea elegible y se imprime como intacta. Es una protección a nivel de imagen: mientras la imagen conserve esa etiqueta, **ninguna** de sus etiquetas es candidata a borrado, incluida una etiqueta fechada obsoleta que en caso contrario caería fuera de la ventana. Lo mismo aplica a una imagen a la que apunta un `latest` seguido. Ampliar la retención reetiquetando es, por tanto, siempre seguro.
- **Una imagen puede conservar varias etiquetas fechadas seguidas.** Cuando una imagen lleva solo etiquetas fechadas de un repositorio seguido (dos despliegues pueden reutilizar el mismo build, p. ej., un reetiquetado más `up -d`), sigue en alcance: cada etiqueta fechada obsoleta se retira por su propia etiqueta exacta mientras las etiquetas fechadas hermanas retenidas sobreviven intactas. Antes de esta regla, la revalidación rechazaba cada candidata así y el plan nunca podía aplicarse.
- **Las imágenes colgantes necesitan atribución explícita.** Una imagen sin ninguna etiqueta es elegible solo cuando lleva `com.docker.compose.project=rma_solucoes` *y* `com.docker.compose.service=api|web`. Una imagen colgante sin esa etiqueta de servicio no puede atribuirse a un repositorio, así que se deja intacta y se informa.
- **Las decisiones de borrado usan la etiqueta exacta**, nunca una coincidencia de prefijo o sufijo: solo se reconocen `<repo>:latest` y `<repo>:YYYYMMDDTHHMMSSZ`, así que `rma_solucoes-apix:...`, `rma_solucoes-api:...-extra`, una marca de tiempo desnuda o una fecha malformada nunca se convierten en candidatas.
- **Enumerar, imprimir, revalidar y después borrar una a una.** Cada candidata se imprime con su nombre (`rma_solucoes-api:20260102T000000Z`, o `rma_solucoes-api:dangling`), ID de imagen y fecha de creación. Las imágenes se inspeccionan de una en una, para que una imagen ilegible se nombre y se cuente en lugar de ocultar el resto.
- **La referencia de borrado coincide con el tipo de candidata.** Una candidata fechada se borra con `docker image rm rma_solucoes-api:20260102T000000Z`, su **etiqueta exacta**, nunca su ID de imagen, de modo que si esa imagen se reetiquetó entre el plan y el borrado, solo desaparece la única etiqueta obsoleta y la imagen conserva sus etiquetas más nuevas. Una candidata colgante no tiene etiqueta, así que se borra por su **propio ID de imagen**, recién revalidada primero.
- **La revalidación refleja la referencia de borrado.** Una candidata etiquetada se reinspeciona mediante su etiqueta exacta inmediatamente antes del borrado: si la etiqueta ahora resuelve a otra imagen se informa como `tag re-pointed to …` y se omite, y si la etiqueta ya no está se informa como `tag disappeared before deletion`. Como solo se retira esa etiqueta exacta, otra etiqueta fechada seguida que aparezca en la misma imagen entre el plan y el borrado no la bloquea (su propia etiqueta no se ve afectada), pero cada referencia que el plan declara no elegible sí lo hace: un `latest` seguido que ahora apunta a la imagen se informa como `<repo>:latest now points at it`, y una etiqueta hecha a mano o ajena como `image also carries <tag>`: ambas se omiten. Una candidata colgante se reinspeciona por ID y se omite si ganó **cualquier** etiqueta (la retirada dirigida por ID se las llevaría todas) o perdió la atribución de proyecto/`service`. La deriva legítima es una omisión (salida `0`). Si la propia revalidación no puede ejecutarse (error del daemon, timeout), la candidata **se cuenta como fallida** y el estado de salida pasa a ser `1`: una decisión no verificada nunca se trata como una omisión inofensiva.
- **No atómico: nunca ejecutar un apply junto a cualquier otra operación de imágenes.** Docker no tiene transacción de inspeccionar y borrar, así que siempre queda una brecha entre la última inspección y el `rm`. El borrado por etiqueta exacta estrecha esa brecha para imágenes etiquetadas, pero no puede cerrarla. Un operador nunca debe ejecutar `--apply` mientras un despliegue, otro apply o cualquier reetiquetado manual/`docker image rm` esté ocurriendo en el mismo host: ver «Sin concurrencia» más abajo.
- **Sin borrado entre proyectos.** Las candidatas vienen de la etiqueta exacta del proyecto, y la etiqueta se relee de los metadatos de cada imagen antes de planificarla y de nuevo antes de borrarla. Una imagen de otro proyecto compose nunca se borra, incluso cuando lleva un repositorio/etiqueta de nombre idéntico, y las imágenes a las que apunta cualquier etiqueta `latest` de un repositorio seguido nunca son candidatas (en caso contrario quedarían «colgantes» después de retirar su etiqueta).
- **Sin fuerza, sin alcance de todo el daemon, sin caché del builder.** Solo se usa `docker image rm <exact tag>` (candidata fechada) o `docker image rm <id>` (candidata colgante) sin `--force`, de modo que el daemon sigue rechazando una imagen en uso por un contenedor en ejecución. `docker system prune`, `docker builder prune`, `docker image prune`, `docker volume prune` y `docker container prune` nunca se invocan, y la caché de build compartida queda fuera del alcance de este proyecto (es estado compartido del host, no estado de RMA).
- **Las listas de argumentos vacías se rechazan.** El script nunca llama a `docker image inspect`/`docker image rm` con cero ID de imagen.
- **Estado de salida**: `0` cuando nada falló (un plan vacío y las omisiones por deriva son éxitos), `1` cuando la enumeración, la **ejecución** de la revalidación o el borrado falló para al menos una imagen, `2` ante uso incorrecto o una anulación rechazada.

Orden recomendado en el host: ejecutar el informe, leer la lista impresa y después repetir con `--apply` en la misma sesión. Mantener el host tranquilo mientras se ejecuta: sin despliegue y sin reetiquetado manual hasta que el apply termine.

## Sin concurrencia: la ejecución apply es exclusiva por disciplina del operador

**Docker no tiene «inspeccionar y borrar» atómico.** `prune-disk.sh --apply` reinspeciona cada candidata inmediatamente antes de borrarla, pero siempre queda una brecha entre esa última inspección y el `docker image rm`. Nada en estos scripts la cierra:

- `scripts/deploy.sh` ejecuta `compose build`, `compose up -d`, comprobaciones de salud y el etiquetado UTC; un despliegue que empiece a mitad del apply puede, por tanto, reetiquetar o reemplazar las mismas imágenes que se están considerando;
- un `docker image rm`, `docker tag` o `docker compose up` manual en otra shell es igualmente invisible para la ejecución apply.

Deliberadamente **no hay bloqueo**. Un bloqueo compartido alrededor de solo una parte de un lado (el *informe* de retención, no build/up/tag) parecería coordinación sin proporcionarla, y una ruta fija escribible bajo `/tmp` añade un artefacto a nivel de host sin garantía real. En su lugar, la regla es explícita y absoluta:

> Nunca ejecutar `scripts/prune-disk.sh --apply` mientras un despliegue, otro apply o cualquier reetiquetado manual/`docker image rm` esté en curso en el mismo host. Ejecutarlo en una ventana tranquila: primero el informe, leer la lista y después aplicar, sin que nada más toque las imágenes RMA.

El script aun así falla de forma segura ante la deriva: una candidata cuya etiqueta exacta se movió a otra imagen, cuya etiqueta desapareció, cuya imagen ganó una referencia protegida (un puntero `latest` o una etiqueta hecha a mano/ajena), o que es una candidata colgante que ganó cualquier etiqueta en la revalidación, se omite y se informa, y para las candidatas fechadas solo se retira la etiqueta exacta (nunca el ID de imagen). Eso estrecha el daño de un reetiquetado concurrente accidental; no hace segura la concurrencia.

## Verificación antes de habilitar el borrado

```sh
# 1. ¿Qué imágenes selecciona la etiqueta exacta del proyecto? Esperar solo imágenes RMA.
docker image ls --filter label=com.docker.compose.project=rma_solucoes

# 2. Simular: imprime decisiones de conservar/borrar y no toca nada.
scripts/prune-disk.sh

# 3. Solo después de revisar el paso 2.
scripts/prune-disk.sh --apply
```

`scripts/test-prune-disk.sh` ejecuta toda la suite de comportamiento contra un CLI `docker` falso en `PATH` (necesita `bash` y `jq`, nunca toca el daemon):

```sh
bash scripts/test-prune-disk.sh
```

## Rollback con compose

El rollback del *registro* de imagen es un reetiquetado más una recreación; el rollback de los *contenedores* es una operación compose. El stack no tiene claves `image:`, así que `docker compose up -d <svc>` reconstruye desde el árbol de trabajo actual: revertir el código (git) y dejar que compose reconstruya.

Elegir las etiquetas inmutables anteriores (la más nueva primero, excluyendo la que falló):

```sh
docker image ls rma_solucoes-api --format '{{.Tag}}\t{{.CreatedAt}}' | sort -r | head
docker image ls rma_solucoes-web --format '{{.Tag}}\t{{.CreatedAt}}' | sort -r | head
```

Reetiquetar y recrear (la forma documentada de S4), para cada servicio que se revierta:

```sh
# Promover la imagen anterior conocida como buena de vuelta a latest y recrear ese servicio.
docker tag rma_solucoes-api:20260102T000000Z rma_solucoes-api:latest
docker tag rma_solucoes-web:20260102T000000Z rma_solucoes-web:latest
docker compose --project-name rma_solucoes --env-file ~/.config/rma-solucoes/api.env -f docker-compose.yml up -d api web
```

**Importante**: `docker compose up -d` sin `--no-build` reconstruye la imagen desde la fuente local cuando el contexto de build cambió, lo que descartaría el reetiquetado. Si el árbol de trabajo aún contiene el cambio malo, revertir primero el código (`git checkout <good-commit> -- .` en la rama del checkout, o hacer checkout del commit bueno) y después recrear. Para recrear contenedores desde la imagen *reetiquetada* sin reconstruir, usar:

```sh
docker compose --project-name rma_solucoes --env-file ~/.config/rma-solucoes/api.env -f docker-compose.yml up -d --no-build api web
docker image ls rma_solucoes-api --format '{{.Tag}}\t{{.ID}}' | head -3   # confirmar latest -> id anterior
```

Rollback específico de servicio (solo un contenedor):

```sh
docker compose --project-name rma_solucoes --env-file ~/.config/rma-solucoes/api.env -f docker-compose.yml up -d --no-build api
docker compose --project-name rma_solucoes --env-file ~/.config/rma-solucoes/api.env -f docker-compose.yml up -d --no-build web
```

### Interruptores de configuración que cambian un comando de rollback

| Interruptor | Efecto en el comando de rollback |
|--------|--------------------------------|
| `RMA_EDGE=1` | El despliegue usó dos archivos compose. Repetir cada comando anterior con `-f docker-compose.yml -f docker-compose.edge.yml`; en caso contrario, el contenedor `web` recreado pierde el alias `rma-web` de la red `portafolio_default` y el edge TLS compartido devuelve 502. |
| `RMA_ENV_FILE=<path>` | El despliegue leyó `JWT_SECRET` de otro archivo. Pasar el mismo `--env-file <path>`; sin él, compose falla en `${JWT_SECRET:?...}`. |
| `RMA_COMPOSE_PROJECT` / `COMPOSE_PROJECT_NAME` | El despliegue se niega a ejecutarse cuando cualquiera de los dos está definido con algo distinto de `rma_solucoes`, así que un rollback nunca tiene que tratar con un nombre de proyecto diferente. Desactivarlos (o definir ambos exactamente como `rma_solucoes`) antes de revertir. |
| `WEB_BIND` / `WEB_PORT` | Solo cambia la vinculación del puerto del host; no se necesita ninguna bandera extra para el propio comando de rollback, pero las exportaciones usadas en `~/.config/rma-solucoes/api.env` o en la shell deben repetirse o el puerto cambia al recrear. |
| Directorio de checkout diferente | Los comandos de rollback derivan el proyecto del nombre del directorio, mientras el despliegue fija `--project-name rma_solucoes`. Añadir siempre `--project-name rma_solucoes` a los comandos de rollback (o ejecutarlos desde el directorio original) para que contenedores, volúmenes y etiquetas de imagen permanezcan alineados. |
| Ediciones de `docker-compose.yml` (p. ej., un puerto o volumen cambiado) | Un rollback de código revierte también el archivo; si solo se revierte la fuente, el archivo compose sigue describiendo el cableado nuevo. Revertir ambos, o recrear con `--no-build` para mantener los contenedores como están. |

Verificar el rollback del mismo modo que el despliegue:

```sh
docker inspect --format '{{.State.Health.Status}}' rma-solucoes-api rma-solucoes-web
RMA_DRY_RUN=1 scripts/deploy.sh     # muestra los comandos que ejecutaría el siguiente despliegue
```

## Entradas rechazadas

Ambos scripts fallan cerrados; nada de lo siguiente llega nunca a `docker`:

| Entrada | Resultado |
|-------|--------|
| `scripts/prune-disk.sh --project <anything but rma_solucoes>` | salida `2`, uso impreso |
| `scripts/prune-disk.sh --keep-tagged <anything but 3>` | salida `2`, uso impreso |
| `scripts/prune-disk.sh --repo <any other name>` | salida `2`, uso impreso (solo se aceptan `rma_solucoes-api` y `rma_solucoes-web`) |
| `RMA_COMPOSE_PROJECT=<not rma_solucoes> scripts/deploy.sh` | salida `1` antes de build/up |
| `COMPOSE_PROJECT_NAME=<not rma_solucoes> scripts/deploy.sh` | salida `1` antes de build/up |

## Límites

- La base de datos SQLite y las fotos viven en el volumen `rma-data`; ningún paso de retención toca volúmenes. Un despliegue fallido sigue requiriendo restaurar la copia de seguridad anterior de la base de datos, como declara `scripts/deploy.sh` ante un fallo de salud.
- La retención nunca retira `latest`, así que el stack en ejecución nunca queda sin una imagen etiquetada desde la que arrancar.
- Las cifras de `docker system df` de todo el host son solo informativas; la recuperación de RMA es lo que contenga la lista de borrado impresa.
- El alcance y la ventana de retención forman parte de la decisión aprobada: se aplican como constantes en `scripts/prune-disk.sh`, no como opciones configurables.

## Piloto de inventario emparejado (solo informe)

Ejecutar el informe emparejado de solo lectura en la VPS como el usuario normal de despliegue:

    python3 -B scripts/report-retention-pairs.py

El informe lee los ID de imagen de los contenedores en ejecución, verifica que ambos servicios están sanos y pertenecen al proyecto esperado, y comprueba que coinciden en los archivos Compose. Imprime el par en ejecución por separado de las etiquetas históricas. Las etiquetas fechadas API/web cuentan como un par observado solo cuando ambos lados existen y el par de ID de imagen es distinto. Como máximo tres pares distintos anteriores se marcan para retención; todo lo más antiguo se lista solo para revisión. Los pares incompletos y las etiquetas no reconocidas no son candidatos a borrado. Las etiquetas históricas por sí solas no prueban una recuperación exitosa ni siquiera un despliegue. Los datos ausentes, la salud o los cambios durante el inventario impiden que se publique un informe completo.

En el **siguiente despliegue normal autorizado**, definir `RMA_PAIRED_REPORT=1` habilita informes antes y después del despliegue y un bloqueo exclusivo para toda la invocación. Los informes son JSON en el log de despliegue. No añade automáticamente etiquetas de línea base nuevas ni borra nada. Por defecto, el bloqueo vive en `~/.local/state/rma-solucoes-retention/deploy.lock`, fuera del checkout; todos los despliegues piloto deben usar la misma cuenta de operador y el mismo bloqueo. Otros scripts que no usan este bloqueo, incluido el apply manual heredado, no se serializan. No ejecutar apply manual durante este piloto. El fallo del informe sigue siendo no fatal para un despliegue sano. `RMA_DRY_RUN=1` imprime los ganchos propuestos sin acceder a Docker.

Antes de habilitar el borrado como un cambio separado: ensayar la restauración del par exacto API/web bajo un proyecto Compose aislado con las superposiciones efectivas de producción y una copia coordinada de SQLite/fotos. Validar una visita histórica, su foto vinculada y un total de PDF mensual cerrado. Nunca restaurar automáticamente una base de datos de producción más antigua como parte del rollback de imágenes.

### Ensayo sintético de imagen exacta

Desde el worktree piloto aislado en la VPS:

    bash scripts/rehearse-rma-rollback.sh "$HOME/worktrees/RMA_Solucoes-retention-baseline.json"

El ejecutor usa el par anterior registrado, el par actual y después el par anterior de nuevo. Resuelve la configuración base y edge con un JWT sintético, conserva las rutas de almacenamiento de la API y reemplaza la topología de producción por una red interna nueva, puertos no expuestos y volúmenes recién creados con alcance de proyecto. En el ensayo no se monta ninguna base de datos, fotos, secretos, red edge compartida ni socket Docker de producción. Cada arranque usa ID de imagen exactos locales comprobados antes y después de que Compose se ejecute sin builds ni pulls.

El fixture crea un PDF mensual cerrado sintético, una visita histórica y una foto, y después escribe otra visita y foto tras la promoción. Las imágenes anteriores deben leer ambas generaciones de registros en el mismo volumen sintético después del rollback, sin restauración de base de datos. El ejecutor compara la integridad de SQLite, las claves foráneas, los bytes de las fotos y el total del PDF cerrado, y retira solo sus propios recursos de laboratorio. Pasar es evidencia para ese par exacto y ese fixture, no aprobación para restaurar automáticamente datos en vivo ni borrar imágenes.

El ensayo en la VPS del 2026-12-08 UTC pasó para la secuencia 20261208T143250Z → 20261208T143419Z → 20261208T143250Z. Ambas visitas y los resúmenes de las fotos descargadas sobrevivieron en el mismo volumen, la integridad de SQLite y las claves foráneas se comprobaron limpias, y el PDF cerrado preservó su total sintético de BRL 1435.00. Una subida repetida en la misma columna fue rechazada en el par actual. Las identidades de los contenedores de producción, los ID de imagen, las marcas de tiempo de arranque y la salud coincidieron antes y después; no se leyó ni se usó ningún dato real de RMA. El laboratorio se retiró. El borrado automatizado sigue deshabilitado.
