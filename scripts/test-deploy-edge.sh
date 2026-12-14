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
DOUBLE="$ROOT/scripts/test-fixtures"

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

# 2. El despliegue REAL por defecto (sin RMA_EDGE) selecciona el override en sus llamadas Compose.
run_deploy 1 RMA_DRY_RUN=1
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
grep -qE 'compose.*( build| up)' "$DOCKER_TEST_LOG" && no 'con variables heredadas sí intentó mutar' || ok 'variables heredadas: sigue sin mutar'

# 5. DRY_RUN sin prefijo y sin RMA_DRY_RUN se rechaza.
run_deploy 1 env DRY_RUN=1
rc=$?
if [ "$rc" -ne 0 ] && grep -qi 'RMA_DRY_RUN' "$WORK/out.txt"; then ok 'DRY_RUN=1 se rechaza con mensaje explícito'; else no "DRY_RUN=1 no se rechaza (rc=$rc)"; fi
grep -qE 'compose' "$DOCKER_TEST_LOG" && no 'rechazó pero ya había invocado Compose' || ok 'rechaza antes de invocar Compose'

# 6. Red externa ausente: aborta antes de build/up.
run_deploy 0 RMA_DRY_RUN=1
rc=$?
if [ "$rc" -ne 0 ] && grep -q 'portafolio_default' "$WORK/out.txt"; then ok 'aborta si falta la red externa, con su nombre'; else no "no aborta sin red (rc=$rc)"; fi
grep -qE 'compose.*( build| up)' "$DOCKER_TEST_LOG" && no 'ejecutó build/up sin red' || ok 'sin red no ejecuta build/up'

# 7. Rollback web-only documentado: usa el override y --no-deps, y no toca la API.
RB="$(sed -n '/## Rollback solo de la web/,/^## /p' docs/deploy-edge-network.md)"
printf '%s' "$RB" | grep -q 'docker-compose.edge.yml' && ok 'rollback web-only incluye el override' || no 'rollback sin override'
printf '%s' "$RB" | grep -q -- '--no-deps web' && ok 'rollback web-only usa --no-deps web' || no 'rollback sin --no-deps web'
printf '%s' "$RB" | grep -qE 'compose.*(down|up -d api)' && no 'rollback toca la API' || ok 'rollback no toca la API'

printf '\n%d ok · %d fail\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
