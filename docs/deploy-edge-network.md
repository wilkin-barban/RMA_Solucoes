# Red del despliegue web

## Alcance

El proxy público (`portfolio-nginx`) alcanza el contenedor web por el nombre
`rma-web` en la red `portafolio_default`, con `resolver 127.0.0.11 valid=10s`
y `proxy_pass http://rma-web:80`.

El `docker-compose.yml` base no declara esa red: solo la interna del proyecto.
`docker-compose.edge.yml` la añade, únicamente al servicio `web`:

```yaml
services:
  web:
    networks:
      default: {}
      shared-edge:
        aliases: [rma-web]
networks:
  shared-edge:
    name: portafolio_default
    external: true
```

La API **nunca** se une a la red compartida: no la necesita y ampliaría su
superficie de red.

## Por qué el despliegue falló con 502

`deploy.sh` añadía el override solo con `RMA_EDGE=1`. Un despliegue sin esa
variable recreaba el contenedor sin la red compartida; el proxy no tenía a
quién resolver y el sitio devolvía 502 hasta reconectar a mano:

```
docker network connect --alias rma-web portafolio_default rma-solucoes-web
```

## Contrato actual

- `RMA_EDGE` vale **1** por defecto: el despliegue une la web a la red compartida.
- Si la red externa no existe, el script **aborta antes de construir o recrear**
  y nombra la red que falta.
- `RMA_EDGE=0` es la salida explícita para trabajo local, con aviso de que el
  proxy público no alcanzará ese contenedor.
- `RMA_EDGE_NETWORK` permite apuntar a otro nombre de red (pruebas).
- `DRY_RUN` sin el prefijo `RMA_` se rechaza: no lo lee nadie y antes producía
  un despliegue real silencioso. El simulacro es `RMA_DRY_RUN=1`.
- `RMA_EDGE` y `RMA_DRY_RUN` solo aceptan `0` o `1`. Cualquier otro valor
  (`true`, `yes`, un typo, vacío) aborta antes de Docker: no se adivina si el
  operador quiso desactivar el edge o hacer un simulacro.
- Tras el `up` y con ambos contenedores sanos, el despliegue verifica el
  camino completo antes de etiquetar: desde la web,
  `http://127.0.0.1/api/health` debe responder, y con `RMA_EDGE=1` el alias
  `rma-web` debe estar presente en la red compartida. Si algo de eso falla, el
  despliegue termina en error, sin etiquetas de rollback y sin rollback
  automático.

El rollback usa los **mismos** archivos Compose que el despliegue, de modo que
la web recuperada vuelve a unirse a la red compartida con su alias.

## Comprobaciones desde fuera

Tras cualquier despliegue o rollback, desde el host o fuera de él:

```
curl -s -o /dev/null -w '%{http_code}\n' https://rmasolucoes.duckdns.org/api/health   # 200
curl -s -o /dev/null -w '%{http_code}\n' https://rmasolucoes.duckdns.org/app/         # 200
docker exec portfolio-nginx getent hosts rma-web                                      # resuelve
```

El código 502 en `/app/` con el web sano y `127.0.0.1:8088` respondiendo 200 señala
que la web perdió la red compartida, no que la aplicación esté caída.

## Rollback solo de la web

Sin tocar API, datos ni volúmenes:

```
docker image tag rma_solucoes-web:<tag-anterior> rma_solucoes-web:latest
docker compose -p rma_solucoes --env-file ~/.config/rma-solucoes/api.env \
  -f docker-compose.yml -f docker-compose.edge.yml up -d --no-deps web
curl -s -o /dev/null -w '%{http_code}\n' https://rmasolucoes.duckdns.org/app/
```

`--no-deps` evita recrear la API. El flag `-f docker-compose.edge.yml` es
obligatorio: sin él la web vuelve sin el alias y el 502 regresa.

## Verificación

`scripts/test-deploy-edge.sh` cubre el contrato: el render incluye la red y el
alias solo en web, la web conserva la red interna y la API queda fuera (con su
healthcheck declarado en Compose); `DRY_RUN` y los valores inválidos de
`RMA_EDGE`/`RMA_DRY_RUN` se rechazan antes de Docker; con una red inexistente el
despliegue aborta sin ejecutar `build`/`up`; y un despliegue simulado completo
verifica web→API y el alias antes de etiquetar, fallando sin etiquetas si
cualquiera de los dos no responde.
