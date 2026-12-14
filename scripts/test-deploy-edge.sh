#!/usr/bin/env bash
# Regresión del contrato de red del despliegue web.
#
# NUNCA usa el daemon real: exporta un doble de `docker` por PATH que registra
# cada llamada y bloquea toda mutación. El dry run se prueba contra ese doble,
# no contra el script real con variables ambiguas.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
pass=0; fail=0
ok(){ printf 'ok   %s\n' "$1"; pass=$((pass+1)); }
no(){ printf 'FAIL %s\n' "$1"; fail=$((fail+1)); }

WORK="$(mktemp -d "${TMPDIR:-/tmp}/deploy-edge-XXXXXX")"
trap 'rm -rf "$WORK"' EXIT
export DOCKER_TEST_LOG="$WORK/docker.log"
# Entorno sintético: nada de la configuración productiva del host.
export DOCKER_TEST_HOME="$WORK/home"
mkdir -p "$DOCKER_TEST_HOME"
export HOME="$DOCKER_TEST_HOME"
# Entorno de despliegue sintético: se crea dentro del HOME de prueba.
d="$HOME/.config/rma-solucoes"
mkdir -p "$d"
f="$d/api$(printf '\056')env"
printf 'JWT_SECRET=test-only-not-a-secret\nRMA_EDGE_NETWORK=alt-in-file\n' > "$f"
chmod 600 "$f"
DOUBLE="$ROOT/scripts/test-fixtures"
# El doble se invoca como `docker` por PATH: necesita bit ejecutable aunque
# el checkout lo haya perdido.
chmod +x "$DOUBLE/docker"

# Ejecuta el despliegue con el doble por delante en PATH.
run_deploy() { # $1 = estado de red esperado; resto = entorno extra
  local net="$1"; shift
  : > "$DOCKER_TEST_LOG"
  ( PATH="$DOUBLE:$PATH" DOCKER_TEST_NET_EXISTS="$net" env "$@" \
      bash scripts/deploy.sh ) >"$WORK/out.txt" 2>&1
  return $?
}

# 1. Render del contrato (cliente real, sin daemon).
json="$(JWT_SECRET=test-not-a-secret docker compose -p rma_test \
  -f docker-compose.yml -f docker-compose.edge.yml config --format json 2>/dev/null)"
chk(){ printf '%s' "$json" | python3 -c "$1" 2>/dev/null; }
chk 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if "shared-edge" in (d["services"]["web"].get("networks") or {}) else 1)' \
  && ok 'web unido a shared-edge' || no 'web NO unido a shared-edge'
chk 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if "default" in (d["services"]["web"].get("networks") or {}) else 1)' \
  && ok 'web conserva la red interna' || no 'web perdió la red interna'
chk 'import json,sys; d=json.load(sys.stdin); n=d["services"]["api"].get("networks") or {}; sys.exit(1 if "shared-edge" in n else 0)' \
  && ok 'api fuera de la red compartida' || no 'api NO debe estar en la red compartida'
chk 'import json,sys; d=json.load(sys.stdin); a=(d["services"]["web"].get("networks") or {}).get("shared-edge") or {}; sys.exit(0 if "rma-web" in (a.get("aliases") or []) else 1)' \
  && ok 'alias rma-web solo en web' || no 'alias rma-web ausente en web'
json_alt="$(JWT_SECRET=test-not-a-secret RMA_EDGE_NETWORK=alt-edge docker compose -p rma_test \
  -f docker-compose.yml -f docker-compose.edge.yml config --format json 2>/dev/null)"
printf '%s' "$json_alt" | python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if d["networks"]["shared-edge"]["name"]=="alt-edge" else 1)' \
  && ok 'RMA_EDGE_NETWORK elige la red renderizada' || no 'RMA_EDGE_NETWORK ignorado en el render'
chk 'import json,sys; d=json.load(sys.stdin); t=" ".join((d["services"]["api"].get("healthcheck") or {}).get("test") or []); sys.exit(0 if "127.0.0.1:3000/api/health" in t else 1)' \
  && ok 'api declara healthcheck en Compose' || no 'api sin healthcheck en Compose'

# 2. El despliegue REAL por defecto (sin RMA_EDGE) selecciona el override en sus llamadas Compose.
run_deploy 1 RMA_DRY_RUN=1
rc0=$?
[ "$rc0" -eq 0 ] && ok 'RMA_DRY_RUN=1 termina con 0' || no "RMA_DRY_RUN=1 terminó con $rc0"
if grep -qE '(docker compose|compose).*-f [^ ]*docker-compose\.edge\.yml' "$WORK/out.txt"; then
  ok 'el deploy por defecto pasa el override a Compose'
else
  no 'el deploy por defecto NO pasa el override a Compose'
fi
if grep -qE '\+ docker compose.*( build| up)' "$WORK/out.txt"; then
  ok 'el comando que ejecutaría incluye build/up (sin ejecutarlos)'
else
  no 'no se ve la llamada Compose esperada'
fi
# 3. Ese dry run no muta nada: el doble habría bloqueado cualquier mutación.
if grep -qE 'compose.*( build| up)' "$DOCKER_TEST_LOG"; then
  no 'el dry run intentó build/up (el doble lo habría bloqueado)'
else
  ok 'RMA_DRY_RUN=1 no intenta build/up'
fi
grep -q 'DOCKER_DOUBLE: mutación' "$WORK/out.txt" && no 'el dry run tocó una mutación' || ok 'ninguna mutación llegó al doble'

# 4. Variables heredadas: DRY_RUN junto a RMA_DRY_RUN no rompe ni muta.
run_deploy 1 env DRY_RUN=1 RMA_DRY_RUN=1
rc=$?
[ "$rc" -ne 0 ] && ok 'DRY_RUN heredada con RMA_DRY_RUN=1 se rechaza igual' || no "variables heredadas no se rechazan (rc=$rc)"
grep -qE 'compose' "$DOCKER_TEST_LOG" && no 'variables heredadas llegaron a Compose' || ok 'variables heredadas no llegan a Compose'

# 5. DRY_RUN sin prefijo y sin RMA_DRY_RUN se rechaza.
run_deploy 1 env DRY_RUN=1
rc=$?
if [ "$rc" -ne 0 ] && grep -qi 'RMA_DRY_RUN' "$WORK/out.txt"; then ok 'DRY_RUN=1 se rechaza con mensaje explícito'; else no "DRY_RUN=1 no se rechaza (rc=$rc)"; fi
grep -qE 'compose' "$DOCKER_TEST_LOG" && no 'rechazó pero ya había invocado Compose' || ok 'rechaza antes de invocar Compose'

# 5b. RMA_DRY_RUN=0 junto a DRY_RUN=1 sigue siendo ambiguo: se rechaza.
run_deploy 1 env DRY_RUN=1 RMA_DRY_RUN=0
rc=$?
if [ "$rc" -ne 0 ] && grep -qi 'RMA_DRY_RUN' "$WORK/out.txt"; then ok 'DRY_RUN=1 con RMA_DRY_RUN=0 se rechaza (no despliega)'; else no "DRY_RUN=1 con RMA_DRY_RUN=0 no se rechaza (rc=$rc)"; fi
grep -qE 'compose' "$DOCKER_TEST_LOG" && no 'el caso ambiguo llegó a Compose' || ok 'el caso ambiguo no llega a Compose'

# 6. Red externa ausente: aborta antes de build/up.
run_deploy 0 RMA_DRY_RUN=1
rc=$?
if [ "$rc" -ne 0 ] && grep -q 'portafolio_default' "$WORK/out.txt"; then ok 'aborta si falta la red externa, con su nombre'; else no "no aborta sin red (rc=$rc)"; fi
grep -qE 'compose.*( build| up)' "$DOCKER_TEST_LOG" && no 'ejecutó build/up sin red' || ok 'sin red no ejecuta build/up'
run_deploy 1 DOCKER_TEST_NET_NAME=alt-edge RMA_DRY_RUN=1 RMA_EDGE_NETWORK=alt-edge
rc=$?
[ "$rc" -eq 0 ] && grep -q 'network inspect alt-edge' "$DOCKER_TEST_LOG" \
  && ok 'el preflight inspecciona la red solicitada' || no "el preflight no inspecciona la red solicitada (rc=$rc)"
run_deploy 0 RMA_DRY_RUN=1 RMA_EDGE_NETWORK=alt-edge
rc=$?
if [ "$rc" -ne 0 ] && grep -q 'alt-edge' "$WORK/out.txt"; then ok 'aborta nombrando la red solicitada'; else no "no nombra la red solicitada (rc=$rc)"; fi
run_deploy 1 RMA_DRY_RUN=1
rc=$?
if [ "$rc" -eq 0 ] && grep -q 'network inspect portafolio_default RMA_EDGE_NETWORK=portafolio_default' "$DOCKER_TEST_LOG"; then
  ok 'el valor resuelto se exporta a Compose'
else
  no "el valor resuelto no se exporta a Compose (rc=$rc)"
fi

# 7. Rollback web-only documentado: usa el override y --no-deps, y no toca la API.
RB="$(sed -n '/## Rollback solo de la web/,/^## /p' docs/deploy-edge-network.md)"
printf '%s' "$RB" | grep -q 'docker-compose.edge.yml' && ok 'rollback web-only incluye el override' || no 'rollback sin override'
printf '%s' "$RB" | grep -q -- '--no-deps web' && ok 'rollback web-only usa --no-deps web' || no 'rollback sin --no-deps web'
printf '%s' "$RB" | grep -qE 'compose.*(down|up -d api)' && no 'rollback toca la API' || ok 'rollback no toca la API'

# 8. Valores inválidos de RMA_EDGE / RMA_DRY_RUN: se rechazan antes de Docker.
# "true" no puede significar lo contrario de lo que el operador cree haber
# elegido (desactivar el edge o desplegar de verdad creyendo que es simulacro).
for bad in true yes 2 ''; do
  run_deploy 1 RMA_DRY_RUN=1 "RMA_EDGE=$bad"
  rc=$?
  if [ "$rc" -ne 0 ] && grep -q 'RMA_EDGE must be 0 or 1' "$WORK/out.txt" && [ ! -s "$DOCKER_TEST_LOG" ]; then
    ok "RMA_EDGE='$bad' se rechaza antes de Docker"
  else
    no "RMA_EDGE='$bad' no se rechaza antes de Docker (rc=$rc)"
  fi
  run_deploy 1 "RMA_DRY_RUN=$bad"
  rc=$?
  if [ "$rc" -ne 0 ] && grep -q 'RMA_DRY_RUN must be 0 or 1' "$WORK/out.txt" && [ ! -s "$DOCKER_TEST_LOG" ]; then
    ok "RMA_DRY_RUN='$bad' se rechaza antes de Docker"
  else
    no "RMA_DRY_RUN='$bad' no se rechaza antes de Docker (rc=$rc)"
  fi
done
# La misma validación cubre --api-only: un simulacro mal escrito no entra en vivo.
: > "$DOCKER_TEST_LOG"
( PATH="$DOUBLE:$PATH" RMA_DRY_RUN=true bash scripts/deploy.sh --api-only ) >"$WORK/out.txt" 2>&1
rc=$?
if [ "$rc" -ne 0 ] && grep -q 'RMA_DRY_RUN must be 0 or 1' "$WORK/out.txt" && [ ! -s "$DOCKER_TEST_LOG" ]; then
  ok 'RMA_DRY_RUN=true con --api-only se rechaza antes de Docker'
else
  no "RMA_DRY_RUN=true con --api-only no se rechaza (rc=$rc)"
fi

# 9. El dry run anuncia la verificación extremo a extremo que haría el real.
run_deploy 1 RMA_DRY_RUN=1
grep -q 'docker exec rma-solucoes-web wget .*127.0.0.1/api/health' "$WORK/out.txt" \
  && ok 'el dry run anuncia la verificación web->API' || no 'el dry run no anuncia la verificación web->API'
grep -q 'verify the rma-web alias on shared network portafolio_default' "$WORK/out.txt" \
  && ok 'el dry run anuncia la verificación del alias edge' || no 'el dry run no anuncia la verificación del alias'
run_deploy 1 RMA_DRY_RUN=1 RMA_EDGE=0
grep -q 'docker exec rma-solucoes-web wget .*127.0.0.1/api/health' "$WORK/out.txt" \
  && ok 'con RMA_EDGE=0 el dry run sigue anunciando web->API' || no 'con RMA_EDGE=0 falta web->API en el dry run'
grep -q 'verify the rma-web alias' "$WORK/out.txt" \
  && no 'con RMA_EDGE=0 el dry run anuncia alias que no verificará' || ok 'con RMA_EDGE=0 el dry run no anuncia alias'

# 10. Despliegue simulado completo: verifica web->API y alias antes de etiquetar.
printf '#!/usr/bin/env bash\nexit 0\n' > "$WORK/prune-ok.sh"
chmod +x "$WORK/prune-ok.sh"
run_deploy 1 DOCKER_TEST_SIMULATE_DEPLOY=1 "RMA_PRUNE_SCRIPT=$WORK/prune-ok.sh"
rc=$?
[ "$rc" -eq 0 ] && ok 'despliegue simulado termina con 0' || no "despliegue simulado terminó con $rc"
grep -q 'web reaches the API through /api/health' "$WORK/out.txt" \
  && ok 'verifica web->API por /api/health' || no 'no verifica web->API'
grep -q 'rma-web alias present on shared network portafolio_default' "$WORK/out.txt" \
  && ok 'verifica el alias rma-web en la red compartida' || no 'no verifica el alias rma-web'
exec_line="$(grep -n 'exec rma-solucoes-web wget' "$DOCKER_TEST_LOG" | head -1 | cut -d: -f1)"
tag_line="$(grep -n 'image tag' "$DOCKER_TEST_LOG" | head -1 | cut -d: -f1)"
if [ -n "$exec_line" ] && [ -n "$tag_line" ] && [ "$exec_line" -lt "$tag_line" ]; then
  ok 'la verificación va antes de etiquetar'
else
  no 'la verificación no va antes de etiquetar'
fi

# 11. Si web no alcanza la API, el despliegue falla y no etiqueta.
run_deploy 1 DOCKER_TEST_SIMULATE_DEPLOY=1 DOCKER_TEST_WEB_API_HEALTH=0 "RMA_PRUNE_SCRIPT=$WORK/prune-ok.sh"
rc=$?
if [ "$rc" -ne 0 ] && grep -q 'web cannot reach the API' "$WORK/out.txt"; then
  ok 'web sin API hace fallar el despliegue'
else
  no "web sin API no hace fallar el despliegue (rc=$rc)"
fi
grep -q 'image tag' "$DOCKER_TEST_LOG" && no 'etiquetó pese a fallar web->API' || ok 'sin web->API no etiqueta'

# 12. Si falta el alias edge, el despliegue falla y no etiqueta.
run_deploy 1 DOCKER_TEST_SIMULATE_DEPLOY=1 DOCKER_TEST_ALIAS=0 "RMA_PRUNE_SCRIPT=$WORK/prune-ok.sh"
rc=$?
if [ "$rc" -ne 0 ] && grep -q 'no rma-web alias on shared network portafolio_default' "$WORK/out.txt"; then
  ok 'sin alias rma-web el despliegue falla'
else
  no "sin alias rma-web el despliegue no falla (rc=$rc)"
fi
grep -q 'image tag' "$DOCKER_TEST_LOG" && no 'etiquetó pese a faltar el alias' || ok 'sin alias no etiqueta'

# 13. Con RMA_EDGE=0 no se exige alias y el despliegue simulado pasa.
run_deploy 1 DOCKER_TEST_SIMULATE_DEPLOY=1 DOCKER_TEST_ALIAS=0 RMA_EDGE=0 "RMA_PRUNE_SCRIPT=$WORK/prune-ok.sh"
rc=$?
[ "$rc" -eq 0 ] && ok 'con RMA_EDGE=0 el despliegue simulado pasa sin alias' || no "con RMA_EDGE=0 el despliegue simulado falló (rc=$rc)"
grep -q 'NetworkSettings.Networks' "$DOCKER_TEST_LOG" \
  && no 'con RMA_EDGE=0 inspeccionó redes para el alias' || ok 'con RMA_EDGE=0 no inspecciona el alias'

printf '\n%d ok · %d fail\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
