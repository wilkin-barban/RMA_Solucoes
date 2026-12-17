# Despliegue solo de la API: planificación y verificación previa

```sh
RMA_DRY_RUN=1 scripts/deploy.sh --api-only
```

El comando anterior no ejecuta Docker, no lee el archivo de entorno y no altera
nada. Muestra el flujo propuesto para un futuro despliegue. Sin
`RMA_DRY_RUN=1`, la opción inspecciona la configuración de Nginx y termina con error,
sin aplicar cambios. No retires la opción para sortear el bloqueo: sin
`--api-only`, el script mantiene el comportamiento de despliegue del stack entero.

## Lo que aún debe comprobarse

1. **La web debe resolver la IP nueva de la API.** En la versión anterior, `proxy_pass http://api:3000`
   mantiene la dirección resuelta al arrancar Nginx. Si Compose asigna otra
   IP, la página puede seguir cargando y aun así devolver 502 en
   `/api/`. El ajuste de DNS en la web de este PR es una preparación separada y no
   forma parte de la ejecución de `--api-only`. Nginx consulta el DNS interno de
   Docker con caché de 5 s y espera hasta 2 s la resolución, sin permitir que
   el cliente elija el destino. La URI, la query, las cabeceras reenviadas
   y el timeout de lectura permanecen iguales. Ver
   [Nginx: proxy_pass](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass),
   [Nginx: resolver](https://nginx.org/en/docs/http/ngx_http_core_module.html#resolver)
   y [DNS de Docker](https://docs.docker.com/engine/network/#dns-services).
2. **El arranque no puede ejecutar migraciones ni alterar el estado existente como
   efecto del despliegue.** Hoy `openDatabase` llama a `migrate`, y el servidor
   actualiza notificaciones al iniciar. El camino futuro debe comprobar el
   comportamiento de arranque y la compatibilidad de la versión anterior con el
   esquema y los datos ya existentes. La imagen antigua, por sí sola, no prueba eso.
3. **Identificar el objetivo y preservar la reversión antes de recrear.** Verificar
   proyecto, servicio, configuración efectiva y volúmenes correctos, sin imprimir
   variables sensibles. Retener la imagen anterior por su ID inmutable y garantizar
   una forma de recrear solo la API con la configuración anterior, sin
   depender de `:latest`, de un prune ni de cambios en la red. Ninguna
   restauración automática de base de datos.
4. **Probar la reversión en el Compose real.** En un entorno desechable, verificar
   imagen B y después A, salud por `/api/health` vía web, mismos datos
   sintéticos y mismos volúmenes, red, identidad y alias de web/edge. Si una
   precondición no puede evaluarse, el modo debe seguir bloqueado.

## Adopción en dos etapas

1. En una ventana de mantenimiento autorizada aparte, desplegar la imagen **web**
   con el DNS dinámico, preservando la configuración de red y el alias del edge.
   Verificar la identidad de la API antes y después (no debe recrearse),
   la salud por el borde y `/app/`. Revertir solo la web si la verificación
   falla. No realizar esta etapa con `--api-only`.
2. Solo habilitar el despliegue solo de la API tras las demás precondiciones,
   la prueba de Compose real y una nueva autorización. Una recreación de la API aún
   puede interrumpir conexiones y generar 502 mientras la API inicia o mientras
   la caché conserva la IP anterior; el DNS dinámico permite la reconexión, no
   promete ausencia de interrupción.

## Pruebas y límites

La prueba del script usa un Docker simulado para verificar que no hay comandos
de escritura, incluso cuando la configuración aparenta usar DNS dinámico.
La prueba Docker de CI usa dos direcciones y compara el upstream estático con el
dinámico, ejercitando A → B → A por la misma web. Esa prueba valida solo la
dependencia de DNS usando los archivos reales de Nginx (versión anterior y candidata); no es una prueba del despliegue ni del rollback de la aplicación.
