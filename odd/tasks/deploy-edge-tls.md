# Deploy edge TLS
Objective: publish the static RMA website with an isolated web container and shared TLS edge.
Risk: item 5 — production infrastructure, Nginx, Docker, DNS and TLS; changing the shared edge may affect unrelated sites.

## Specs
- S1: "Creá `odd/tasks/deploy-edge-tls.md` con specs `S#`, tareas `T#`, riesgos (ítem 5: infraestructura/Nginx/TLS) y criterios de verificación/rollback antes de editar configs."
- S2: "Creá `.dockerignore`"; "Creá `docker/nginx.conf`"; "Creá `docker/Dockerfile.web` multi-stage"; "Creá `docker-compose.yml` 100% standalone"; "Creá `docker-compose.edge.yml`"; "no hace falta crear `.env.example` porque ya dejaste los defaults documentados en `README.md`"; exact details in L1 and L5.
- S3: "Levantá el contenedor con `docker compose -f docker-compose.yml -f docker-compose.edge.yml up -d --build`"; `healthy`, HTTP `200`, `/no-existe` `404`.
- S4: "agregá solo" `nginx/sites/rmasolucoes.duckdns.org.http.conf` and `nginx/sites/rmasolucoes.duckdns.org.https.conf` in `/home/wilkin/proyectos/Portafolio`; use shared Docker DNS, ACME and TLS as in L1; preserve all other sites.
- S5: "docker compose up -d --force-recreate nginx"; Certbot webroot command; recreate nginx and `nginx -t`; exact commands in L1.
- S6: "Verificá por `curl -I` / `curl` y en Chromium" HTTPS, certificate, title, assets, headers, 404 and existing sites; add CI validation; tests, commits and green CI in both repositories; see L1.
- S7: "trunk-based en `main` (cero `Co-Authored-By`)"; "Dejá el panel abierto"; no `/api` or `/app` implementation.

## Tasks
- T1 [S1,S7] done — plan and rollback documented in 1dc2138; both repositories clean at baseline, 8088 free, shared nginx healthy, existing sites HTTP 200.
- T2 [S2,S3,S6] done — commit 1dc2138; container healthy and checks passed; user waived `.env.example` in L5.
- T3 [S4,S5,S6] done — Portafolio 06e601a; TLS active, nginx -t passed, independent and native reviews recorded in L3-L4.
- T4 [S6,S7] done — live/browser and six-domain checks passed; both repositories pushed with green CI, evidence in L7.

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

L3: RMA image and web container passed build, nginx -t, 200/404, security headers, immutable font caching and healthy state; independent verifier confirmed local checks. RMA tests: 16/16. Portafolio commit 06e601a contains only two vhosts; check and 29/29 tests passed. Both HTTP and HTTPS template syntax checks passed in isolated nginx (HTTPS with existing certificate loaded by nginx, without inspecting credential contents). Native high-risk reviews review-f77816e58e812c78 (RMA) and review-9fb4adaa2fe309c8 (Portafolio) approved and acknowledged; latter reported informational risks concerning mutual exclusion of templates and bootstrapping certificates. Independent Portafolio verifier confirmed selector exclusivity and HTTP syntax, but did not validate commit identity, HTTPS syntax, effective routing or rollback; parent observed commit identity and HTTPS syntax separately. Shared edge HTTP activation launched.

L4: Edge HTTP recreation succeeded; nginx -t passed and RMA HTTP plus Trindade and portfolio HTTPS returned 200. Certbot reported successful issuance, expiry 2027-02-26. Its automatic deploy-hook unexpectedly printed patched for six pre-existing domains; the underlying changes are unknown, and private certificate material was not inspected. HTTPS recreation and regression checks follow.

L5: User request verbatim: Che, ya debería haberse restablecido la cuota de OpenAI; retomemos desde donde quedó la Fase 1:

- Verificá que `https://rmasolucoes.duckdns.org/` responda 200 (y 404 en `/no-existe`) y corré la comprobación en Chromium sobre el sitio en vivo (`/tmp/rma-live-browser.cjs`), además de confirmar que los 6 dominios previos en `Portafolio` siguen respondiendo (`200`/`302`/`307`) y `git -C /home/wilkin/proyectos/Portafolio status` está limpio (no hace falta crear `.env.example` porque ya dejaste los defaults documentados en `README.md`).
- Cerrá `odd/tasks/deploy-edge-tls.md` con la evidencia final, commitealo en `main` sin `Co-Authored-By`, hacé `git push origin main` en `/home/wilkin/proyectos/Portafolio` y `git push -u origin main` en `/home/wilkin/proyectos/RMA_Solucoes`.
- Seguí ambos workflows en GitHub Actions con `gh run list` / `gh run watch` hasta confirmar `completed` / `success` en verde (si alguno falla, mirá `--log-failed`, corregí y volvé a pushear).
- Cuando ambos CI queden en verde y ambos repos limpios, quedate idle sin cerrar el panel para arrancar la Fase 2 (`/api` + `/app`).

L6: After Certbot, shared nginx was recreated and nginx -t passed. RMA HTTP redirected 301 to HTTPS; HTTPS returned 200, /no-existe 404, curl TLS verification 0, issuer Let's Encrypt YE2, expiry 2027-02-26, and one each of HSTS, X-Content-Type-Options, X-Frame-Options and Referrer-Policy. Live Chromium 1440×900 and 390×844: HTTP 200, title RMA, four images loaded, zero overflow and console/network errors; custom 404 passed. Existing HTTPS sites: crmsofiamanager 307, trindademasas 200, wilkinbarban-engram 302, wilkinbarban-music 302, wilkinbarban-omniroute 307, wilkinbarban 200. Portafolio working tree clean (ahead of remote). Certbot's unexpected deploy-hook reported patched six existing domains; underlying changes remain unverified, though all six returned the expected codes.

L7: Portafolio 06e601aea073069659d087fce796da5750c1aeb0 pushed; CI run 46166883841 completed/success (Lint & Tests and Docker Build Check). RMA a9c95585f506ea77bac903e2561cbf44c5365cf6 pushed; CI run 46166969023 completed/success (npm ci, build, tests). GitHub warned about Node 20 action deprecation in both workflows, without failing CI. This final documentation update must itself be pushed and its CI watched.
