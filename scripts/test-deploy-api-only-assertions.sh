#!/usr/bin/env bash
# Guard the two assertion defects fixed in test-deploy-api-only.sh (R3-1, R3-2).
# A synthetic plan that prints a full-stack operation and a synthetic deploy that
# evaluates the environment file must both fail the subject script, while the real
# subject script still passes. Every fixture lives under the system temp directory:
# no Docker daemon, network or deployment is used.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
subject="$root/scripts/test-deploy-api-only.sh"
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
status_before="$(git -C "$root" status --porcelain 2>/dev/null || true)"

make_shim() { # $1 target script, $2 variant: a prints a full-stack operation, b evaluates the env file
  cat >"$1" <<SHIM
#!/usr/bin/env bash
set -eu
real="$root"
variant="$2"
if [[ "\${RMA_DRY_RUN:-}" == "1" && "\${1:-}" == "--api-only" ]]; then
  if [[ "\$variant" == "b" && -n "\${RMA_ENV_FILE:-}" && -f "\$RMA_ENV_FILE" ]]; then
    . "\$RMA_ENV_FILE" || true
  fi
  cat <<'PLAN'
deploy: api only (plan; live execution disabled)
  Preconditions: synthetic variant
  Proposed, not executed: docker compose --project-name rma_solucoes build api
  Proposed, not executed: docker compose --project-name rma_solucoes up -d --no-deps --no-build --pull never api
PLAN
  if [[ "\$variant" == "a" ]]; then printf 'docker compose --project-name rma_solucoes up -d\n'; fi
  exit 0
fi
exec "\$real/scripts/deploy.sh" "\$@"
SHIM
  chmod +x "$1"
}

run_variant() { # $1 variant
  local fix="$tmp/fixture-$1"
  mkdir -p "$fix/scripts" "$fix/tmp" "$fix/home"
  cp "$subject" "$fix/scripts/test-deploy-api-only.sh"
  chmod +x "$fix/scripts/test-deploy-api-only.sh"
  make_shim "$fix/scripts/deploy.sh" "$1"
  ( cd "$fix" && env -u DOCKER_TEST_LOG -u DOCKER_TEST_UPSTREAM \
      TMPDIR="$fix/tmp" HOME="$fix/home" bash "$fix/scripts/test-deploy-api-only.sh" 2>&1 )
}

for variant in a b; do
  set +e
  out="$(run_variant "$variant")"
  code=$?
  set -e
  printf '%s\n' "$out"
  if [[ "$code" -eq 0 ]]; then
    printf 'RED: synthetic variant %s passed; the assertion is not strict\n' "$variant" >&2
    exit 1
  fi
  case "$variant" in
    a)
      grep -Fq 'includes a full-stack operation' <<<"$out" ||
        { printf 'RED: variant a failed for an unexpected reason\n' >&2; exit 1; }
      ;;
    b)
      grep -Fq 'evaluated the environment file' <<<"$out" ||
        { printf 'RED: variant b failed for an unexpected reason\n' >&2; exit 1; }
      ;;
  esac
done

mkdir -p "$tmp/real-tmp" "$tmp/real-home"
set +e
out="$(TMPDIR="$tmp/real-tmp" HOME="$tmp/real-home" bash "$subject" 2>&1)"
code=$?
set -e
printf '%s\n' "$out"
if [[ "$code" -ne 0 ]]; then
  printf 'RED: the real test script failed with exit=%s\n' "$code" >&2
  exit 1
fi
grep -Fq 'PASS: API-only dry run' <<<"$out"
grep -Fq 'PASS: plan does not require, evaluate or source an env file' <<<"$out"

status_after="$(git -C "$root" status --porcelain 2>/dev/null || true)"
if [[ "$status_before" != "$status_after" ]]; then
  printf 'RED: the fixtures changed the repository worktree\n' >&2
  exit 1
fi
printf 'PASS: full-stack plan and env evaluation are refused; the real script still passes\n'
