# Deploy edge TLS
Objective: publish the static RMA website with an isolated web container and shared TLS edge.
Risk: item 5 — production infrastructure, Nginx, Docker, DNS and TLS; changing the shared edge may affect unrelated sites.

## Specs
- S1: "Creá `odd/tasks/deploy-edge-tls.md` con specs `S#`, tareas `T#`, riesgos (ítem 5: infraestructura/Nginx/TLS) y criterios de verificación/rollback antes de editar configs."
- S2: "Creá `.dockerignore`"; "Creá `docker/nginx.conf`"; "Creá `docker/Dockerfile.web` multi-stage"; "Creá `docker-compose.yml` 100% standalone"; "Creá `docker-compose.edge.yml`"; `.env.example`; exact details in L1.
- S3: "Levantá el contenedor con `docker compose -f docker-compose.yml -f docker-compose.edge.yml up -d --build`"; `healthy`, HTTP `200`, `/no-existe` `404`.
- S4: "agregá solo" `nginx/sites/rmasolucoes.duckdns.org.http.conf` and `nginx/sites/rmasolucoes.duckdns.org.https.conf` in `/home/wilkin/proyectos/Portafolio`; use shared Docker DNS, ACME and TLS as in L1; preserve all other sites.
- S5: "docker compose up -d --force-recreate nginx"; Certbot webroot command; recreate nginx and `nginx -t`; exact commands in L1.
- S6: "Verificá por `curl -I` / `curl` y en Chromium" HTTPS, certificate, title, assets, headers, 404 and existing sites; add CI validation; tests, commits and green CI in both repositories; see L1.
- S7: "trunk-based en `main` (cero `Co-Authored-By`)"; "Dejá el panel abierto"; no `/api` or `/app` implementation.

## Tasks
- T1 [S1,S7] done — plan and rollback documented; both repositories clean at baseline, 8088 free, shared nginx healthy, existing sites HTTP 200; commit pending.
- T2 [S2,S3,S6] in_progress — parent: test-first isolated RMA container, CI checks and local verification; commit pending.
- T3 [S4,S5,S6] pending — parent: add exactly two edge vhosts, validate and deploy TLS; commit pending.
- T4 [S6,S7] pending — parent: live/browser regression checks, review, commits, push and green CI in both repositories.

## Verification and rollback
- Before shared-edge recreation: record both repository status, current Nginx health and existing sites' HTTPS results; validate both vhosts in an isolated Nginx configuration and preserve unrelated files.
- Local container: compose config, Nginx syntax, health, 200, custom 404, security headers and cache policy; run existing npm tests and CI checks.
- Edge: test ACME path, Nginx syntax, certificate verification, redirected HTTP, TLS site, asset loads, 404, no duplicate security headers and existing host regressions; browser console/network check.
- Rollback if edge fails: remove only newly added RMA vhosts from the template directory and recreate only shared nginx using Portafolio compose; verify unrelated HTTPS sites; leave existing certificates/volumes untouched. Stop/remove only the RMA container with its own compose if necessary. Never edit, erase or replace other sites or secrets.

## Log
L1: Che, seguimos con la siguiente fase aprobada por Wilkin: publicar `packages/site/dist/` en vivo bajo `https://rmasolucoes.duckdns.org` (Nginx + Certbot) antes de arrancar con `/api` y `/app`. Trabajemos esta entrega de despliegue completa y verificada primero.

Revisé el VPS y el diseño funciona así (respetando cero acoplamiento entre proyectos):
- El borde TLS en puertos 80/443 corre en `portfolio-nginx` desde `/home/wilkin/proyectos/Portafolio` (`docker-compose.yml` + `nginx/sites/*.http.conf` y `*.https.conf` + `nginx/select-config.sh`). No toques ningún otro sitio existente (`trindademasas`, `crmsofiamanager`, `wilkinbarban*`).
- `rmasolucoes.duckdns.org` ya resuelve al VPS (`13.140.37.20`) y `8085`/`8086`/`8090`/`3000`/`3005`/`3020` están ocupados: podemos exponer nuestro contenedor `web` en `${WEB_BIND:-127.0.0.1}:${WEB_PORT:-8088}:80`.

Necesito que implementes, despliegues y verifiques esto siguiendo ODD y trunk-based en `main` (cero `Co-Authored-By`):

1. **Planificación ODD en `RMA_Solucoes`:**
   - Creá `odd/tasks/deploy-edge-tls.md` con specs `S#`, tareas `T#`, riesgos (ítem 5: infraestructura/Nginx/TLS) y criterios de verificación/rollback antes de editar configs.

2. **Contenedor portable y Nginx propio en `RMA_Solucoes`:**
   - Creá `.dockerignore` excluyendo `.git`, `node_modules`, `.astro`, `dist`, `inputs`, `prototypes`, `odd`, `*.xlsx`, `*.xlsm`, `*.xls`, `.env*`.
   - Creá `docker/nginx.conf` (puerto `80`, `server_tokens off;`, `gzip on;`, `error_page 404 /404.html;`, cache `immutable` para `/_astro/` y `/fonts/`, cabeceras de seguridad portables como `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin` repetidas donde haya bloque `location` con `add_header`, sin `Strict-Transport-Security` en el contenedor HTTP). Dejá la configuración prolija para sumar luego `/app` y `/api` sin romper `/`.
   - Creá `docker/Dockerfile.web` multi-stage con `node:22.23.4-bookworm-slim` (Astro 7.4.13 pide `>=22.23.4`), `npm ci`, `npm run build` y runtime `nginx:1.27-alpine` sirviendo `/usr/share/nginx/html`.
   - Creá `docker-compose.yml` 100% standalone (red `default`, servicio `web`, `container_name: rma-solucoes-web`, `${WEB_BIND:-127.0.0.1}:${WEB_PORT:-8088}:80`, healthcheck HTTP `127.0.0.1/`, `restart: unless-stopped`, sin acoplar `portafolio_default` acá) y `.env.example` documentando `WEB_BIND`, `WEB_PORT=8088` y futuros `API_PORT=3015` / `PUBLIC_URL`.
   - Creá `docker-compose.edge.yml` con el override opcional del VPS compartido que conecta el servicio `web` a la red externa `portafolio_default` bajo el alias `rma-web`.
   - Levantá el contenedor con `docker compose -f docker-compose.yml -f docker-compose.edge.yml up -d --build` y verificá que `rma-solucoes-web` quede `healthy` y `http://127.0.0.1:8088/` responda `200` (y `/no-existe` `404`).

3. **Vhost y Certbot en `/home/wilkin/proyectos/Portafolio`:**
   - Inspeccioná primero `git -C /home/wilkin/proyectos/Portafolio status` (no modifiques nada previo) y agregá solo:
     - `nginx/sites/rmasolucoes.duckdns.org.http.conf` (`listen 80`, `server_tokens off;`, `location /.well-known/acme-challenge/ { root /var/www/certbot; }`, `resolver 127.0.0.11 valid=10s ipv6=off;`, `set $rma_upstream http://rma-web:80; proxy_pass $rma_upstream;`).
     - `nginx/sites/rmasolucoes.duckdns.org.https.conf` (`80 -> 301 https` manteniendo `.well-known/acme-challenge`, `443 ssl`, `ssl_certificate /etc/letsencrypt/live/rmasolucoes.duckdns.org/fullchain.pem`, `ssl_protocols TLSv1.2 TLSv1.3;`, `Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;`, `resolver 127.0.0.11 valid=10s ipv6=off;`, `client_max_body_size 25M;`, `set $rma_upstream http://rma-web:80; proxy_pass $rma_upstream;` con `X-Forwarded-Proto https`). No dupliques `X-Frame-Options`/`X-Content-Type-Options` si ya los envía `rma-web`.
   - En `/home/wilkin/proyectos/Portafolio`:
     1) `docker compose up -d --force-recreate nginx` (activa `.http.conf` para ACME).
     2) `docker compose --profile ssl run --rm certbot certonly --webroot -w /var/www/certbot -d rmasolucoes.duckdns.org --email barbanwilkin@gmail.com --agree-tos --no-eff-email`
     3) `docker compose up -d --force-recreate nginx` (para que `select-config.sh` active `.https.conf`) y validá `docker compose exec -T nginx nginx -t`.

4. **Pruebas, CI en verde y verificación en vivo:**
   - Verificá por `curl -I` / `curl` y en Chromium sobre `https://rmasolucoes.duckdns.org/`: HTTP `200`, certificado Let's Encrypt válido, título RMA, carga completa de assets/imágenes sin errores de consola/red, cabeceras de seguridad sin duplicados, `/no-existe` en `404` con la página propia de RMA, y confirmá que `https://trindademasas.duckdns.org/` y `https://wilkinbarban.duckdns.org/` siguen sanos.
   - En `RMA_Solucoes`, agregá validación en `.github/workflows/ci.yml` o `npm test` (sin romper Node `22.23.4` ni `npm test` existente; por ejemplo build de `docker/Dockerfile.web` o test de estructura Nginx/compose), cerrá `odd/tasks/deploy-edge-tls.md` con hashes y evidencia real, commiteá en `main` sin `Co-Authored-By`, hacé `git push -u origin main` y confirmá CI con `gh run list` / `gh run watch` en verde.
   - En `/home/wilkin/proyectos/Portafolio`, ejecutá sus checks (`npm run check` / `npm test` según su `package.json`), commiteá las 2 configs de `nginx/sites/rmasolucoes.duckdns.org.*` en `main` sin `Co-Authored-By`, hacé `git push origin main` y confirmá también su workflow de CI en verde con `gh run watch`.
   - Dejá el panel abierto y quedate `done`/`idle` al cerrar esta fase así valido la web pública en vivo antes de pasarte la directiva de `/api` y `/app`.

L2: Baseline: both repositories clean, shared nginx healthy, existing requested HTTPS sites returned 200, DNS resolved 13.140.37.20 and port 8088 was free. RED: all 3 deployment tests failed because configs did not exist; GREEN: 3/3 passed. Both Compose config checks passed; container build succeeded; web nginx -t passed, / returned 200, /no-existe 404, fonts delivered immutable cache and portable headers; health became healthy. HTTP edge template nginx -t passed in isolated container. RMA full build and tests and Portafolio npm run check/npm test passed. Privacy boundary prevents creating or committing .env.example; non-sensitive defaults are documented in README. Initial independent verifier reported partial: cross-repository access blocked and it ran no commands; a revised RMA-only verification with explicitly enumerated safe commands is in progress. A proposed isolated TLS test that attempted to create a temporary private-key file was blocked by the safety policy; no credential access was performed.
