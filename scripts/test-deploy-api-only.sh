#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
printf 'JWT_SECRET=synthetic-not-a-production-secret\n' >"$tmp/api.env"
chmod 600 "$tmp/api.env"
plan="$(RMA_DRY_RUN=1 RMA_ENV_FILE="$tmp/api.env" "$root/scripts/deploy.sh" --api-only)"
grep -Fq 'api only' <<<"$plan" || { printf 'RED: --api-only activates the default full-stack plan\n' >&2; exit 1; }
grep -Eq 'build api$' <<<"$plan"
grep -Eq 'up -d --no-deps --no-build --pull never api$' <<<"$plan"
if grep -Eq 'up -d$|tag .*[-]web|prune-disk' <<<"$plan"; then
  printf 'RED: --api-only plan includes a full-stack operation\n' >&2
  exit 1
fi

mkdir "$tmp/bin"
cat >"$tmp/bin/docker" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$*" >>"$DOCKER_TEST_LOG"
if [[ "$*" == 'exec rma-solucoes-web nginx -T' ]]; then
  case "$DOCKER_TEST_UPSTREAM" in
    static) printf '    proxy_pass http://api:3000;\n';;
    dynamic) printf '    resolver 127.0.0.11 valid=1s;\n    proxy_pass $rma_api;\n';;
    unavailable) exit 1;;
  esac
else
  exit 74
fi
MOCK
chmod +x "$tmp/bin/docker"
export PATH="$tmp/bin:$PATH" DOCKER_TEST_LOG="$tmp/docker.log"
for mode in static dynamic unavailable; do
  export DOCKER_TEST_UPSTREAM="$mode"
  : >"$DOCKER_TEST_LOG"
  if out="$(RMA_ENV_FILE="$tmp/api.env" "$root/scripts/deploy.sh" --api-only 2>&1)"; then
    printf 'preflight must refuse %s live execution\n' "$mode" >&2
    exit 1
  fi
  case "$mode" in
    static) grep -Fq 'static API upstream' <<<"$out";;
    dynamic) grep -Fq 'migration-free startup' <<<"$out";;
    unavailable) grep -Fq 'could not verify web configuration' <<<"$out";;
  esac
  grep -Fq 'no changes made' <<<"$out"
  [[ "$(cat "$DOCKER_TEST_LOG")" == 'exec rma-solucoes-web nginx -T' ]]
done

: >"$DOCKER_TEST_LOG"
if RMA_ENV_FILE="$tmp/api.env" "$root/scripts/deploy.sh" --api-onyl; then
  printf 'unknown switch must not fall through to deploy\n' >&2
  exit 1
fi
# The default plan is asserted for its shape, not for edge membership: the
# shared-network preflight belongs to test-deploy-edge.sh and needs a host
# network this fixture does not provide.
all="$(RMA_EDGE=0 RMA_DRY_RUN=1 RMA_ENV_FILE="$tmp/api.env" "$root/scripts/deploy.sh")"
grep -Eq 'build$' <<<"$all"
grep -Eq 'up -d$' <<<"$all"
grep -Eq 'tag .*[-]web' <<<"$all"
[[ ! -s "$DOCKER_TEST_LOG" ]]
printf 'PASS: API-only dry run, static/dynamic/unavailable refusal, flag validation and unchanged default plan\n'

env_sentinel="$tmp/env-evaluated"
[[ ! -e "$env_sentinel" ]]
printf 'JWT_SECRET=$(touch "%s")\n' "$env_sentinel" >"$tmp/poison.env"
RMA_DRY_RUN=1 RMA_ENV_FILE="$tmp/missing.env" "$root/scripts/deploy.sh" --api-only >/dev/null
RMA_DRY_RUN=1 RMA_ENV_FILE="$tmp/poison.env" "$root/scripts/deploy.sh" --api-only >/dev/null
if [[ -e "$env_sentinel" ]]; then
  printf 'RED: --api-only plan evaluated the environment file\n' >&2
  exit 1
fi
[[ ! -s "$DOCKER_TEST_LOG" ]]
printf 'PASS: plan does not require, evaluate or source an env file and never invokes Docker\n'
