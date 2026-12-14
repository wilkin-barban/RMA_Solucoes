#!/usr/bin/env bash
# Regresión del contrato de red del despliegue web.
# No recrea contenedores: solo renderiza Compose y ejercita el preflight del script.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
pass=0; fail=0
ok(){ printf 'ok   %s\n' "$1"; pass=$((pass+1)); }
no(){ printf 'FAIL %s\n' "$1"; fail=$((fail+1)); }

# 1. El despliegue por defecto debe declarar la red externa y el alias solo para web.
rendered="$(JWT_SECRET=test-not-a-secret RMA_EDGE=1 docker compose -p rma_test -f docker-compose.yml -f docker-compose.edge.yml config 2>/dev/null)"
if printf '%s' "$rendered" | grep -q 'portafolio_default'; then ok 'el compose renderizado incluye portafolio_default'; else no 'el compose renderizado NO incluye portafolio_default'; fi
if printf '%s' "$rendered" | grep -A4 'rma-web' | grep -q 'rma-web'; then ok 'el alias rma-web está declarado'; else no 'el alias rma-web NO está declarado'; fi

# 2. web con la red compartida; api sin ella. Se consulta el JSON del render, no texto.
json="$(JWT_SECRET=test-not-a-secret RMA_EDGE=1 docker compose -p rma_test -f docker-compose.yml -f docker-compose.edge.yml config --format json 2>/dev/null)"
if printf '%s' "$json" | python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if "shared-edge" in (d["services"]["web"].get("networks") or {}) else 1)'; then ok 'web unido a shared-edge'; else no 'web NO unido a shared-edge'; fi
if printf '%s' "$json" | python3 -c 'import json,sys; d=json.load(sys.stdin); n=d["services"]["web"].get("networks") or {}; sys.exit(0 if "default" in n else 1)'; then ok 'web conserva la red interna'; else no 'web perdió la red interna'; fi
if printf '%s' "$json" | python3 -c 'import json,sys; d=json.load(sys.stdin); n=d["services"]["api"].get("networks") or {}; sys.exit(1 if "shared-edge" in n else 0)'; then ok 'api fuera de la red compartida'; else no 'api NO debe estar en la red compartida'; fi
if printf '%s' "$json" | python3 -c 'import json,sys; d=json.load(sys.stdin); a=(d["services"]["web"].get("networks") or {}).get("shared-edge") or {}; sys.exit(0 if "rma-web" in (a.get("aliases") or []) else 1)'; then ok 'alias rma-web solo en web'; else no 'alias rma-web ausente en web'; fi

# 3. DRY_RUN sin prefijo no debe ejecutar ni simular silenciosamente: debe fallar.
out="$(DRY_RUN=1 bash scripts/deploy.sh 2>&1)"; rc=$?
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -qi 'RMA_DRY_RUN'; then ok 'DRY_RUN=1 se rechaza con mensaje explícito'; else no "DRY_RUN=1 no se rechaza (rc=$rc)"; fi

# 4. Si la red externa no existe, el despliegue debe abortar antes de recrear.
out2="$(RMA_DRY_RUN=1 RMA_EDGE=1 RMA_EDGE_NETWORK=red-inexistente-para-test bash scripts/deploy.sh 2>&1)"; rc2=$?
if [ "$rc2" -ne 0 ] && printf '%s' "$out2" | grep -qi 'red-inexistente-para-test'; then ok 'aborta si falta la red externa, con su nombre'; else no "no aborta si falta la red externa (rc=$rc2)"; fi
if printf '%s' "$out2" | grep -qE 'docker compose.*(build|up)'; then no 'ejecutó build/up antes de validar la red'; else ok 'no ejecutó build/up antes de validar la red'; fi

printf '\n%d ok · %d fail\n' "$pass" "$fail"
if [ "$fail" -ne 0 ]; then exit 1; fi
exit 0
