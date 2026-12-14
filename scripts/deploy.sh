#!/usr/bin/env bash
# Deploy the RMA stack with the documented host-only environment file.
#
# The compose file requires JWT_SECRET (docker-compose.yml uses ${JWT_SECRET:?...}),
# so running `docker compose build|up` without it fails before doing anything. Keeping
# the secret in ~/.config/rma-solucoes/api.env (mode 600) instead of the repository
# means deployments are reproducible without ever committing or exporting the secret
# in a shell history.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${RMA_ENV_FILE:-$HOME/.config/rma-solucoes/api.env}"
COMPOSE_FILES=(-f "$ROOT/docker-compose.yml")
# Se captura si DRY_RUN venía heredada ANTES de asignarla: la asignación de abajo
# la define siempre, así que comprobarla después no distingue herencia de default.
DRY_RUN_HEREDADA="${DRY_RUN+set}"
# Sin ":-": un valor vacío explícito no es un default, es un valor inválido
# que la validación de abajo rechaza en vez de adivinar qué quiso decir.
DRY_RUN="${RMA_DRY_RUN-0}"
# Compose derives the project name from the directory name, which would change
# image names, labels and volume names if this checkout were moved or copied.
# The project is therefore pinned explicitly, and the tagged repositories are
# derived from that same pinned value so compose and the tags can never diverge.
COMPOSE_PROJECT="rma_solucoes"
SERVICES=("$COMPOSE_PROJECT-api" "$COMPOSE_PROJECT-web")
PRUNE_SCRIPT="${RMA_PRUNE_SCRIPT:-$ROOT/scripts/prune-disk.sh}"
PAIRED_REPORT="${RMA_PAIRED_REPORT:-0}"
PAIR_SCRIPT="$ROOT/scripts/report-retention-pairs.py"

# DRY_RUN is not read by this script; a bare DRY_RUN=1 used to look like a dry run
# while the real deployment ran. Reject it explicitly instead of ignoring it.
if [[ "$DRY_RUN_HEREDADA" = "set" ]]; then
  printf 'deploy: DRY_RUN is not read by this script and would have run a real deployment. Use RMA_DRY_RUN=1 for a dry run; unset DRY_RUN.\n' >&2
  exit 1
fi

fail() { printf 'deploy: %s\n' "$*" >&2; exit 1; }

# Solo 0|1, antes de cualquier build/up o escritura. Un valor como "true",
# "yes" o un typo no puede caer en la rama contraria a la que el operador
# cree haber elegido: RMA_DRY_RUN=true ejecutaría un despliegue real y
# RMA_EDGE=true recrearía la web sin la red compartida (502 público).
[[ "$DRY_RUN" == "0" || "$DRY_RUN" == "1" ]] ||
  fail "RMA_DRY_RUN must be 0 or 1 (got '${DRY_RUN}'); refusing to guess whether this is a dry run"
RMA_EDGE="${RMA_EDGE-1}"
[[ "$RMA_EDGE" == "0" || "$RMA_EDGE" == "1" ]] ||
  fail "RMA_EDGE must be 0 or 1 (got '${RMA_EDGE}'); refusing to guess whether to join the shared network"

API_ONLY=0
if [[ "${1:-}" == "--api-only" ]]; then
  API_ONLY=1
  shift
fi
[[ $# == 0 ]] || fail "usage: scripts/deploy.sh [--api-only]"

# Fail before any build/up: a conflicting project override would deploy into a
# different compose project while the tags below still pointed at rma_solucoes.
for override in RMA_COMPOSE_PROJECT COMPOSE_PROJECT_NAME; do
  if [[ -n "${!override:-}" && "${!override}" != "$COMPOSE_PROJECT" ]]; then
    fail "${override}=${!override} conflicts with the fixed compose project ${COMPOSE_PROJECT}; unset it or set it to exactly ${COMPOSE_PROJECT}"
  fi
done

# Phase 1 of API-only delivery intentionally has no write path. Neither a
# healthy API nor the old image by itself proves that web can resolve a new IP
# or that startup and rollback are compatible with the existing data.
if [[ "$API_ONLY" == "1" ]]; then
  compose=(docker compose --project-name "$COMPOSE_PROJECT" --env-file "$ENV_FILE" "${COMPOSE_FILES[@]}")
  if [[ "$DRY_RUN" == "1" ]]; then
    printf 'deploy: api only (plan; live execution disabled)\n'
    printf '  Preconditions: dynamic upstream verified through web after an API IP change; no startup migration; previous image and matching configuration retained.\n'
    printf '  Proposed, not executed: %s\n' "${compose[*]} build api" "${compose[*]} up -d --no-deps --no-build --pull never api"
    printf '  Verification: new API image and health through web; unchanged web ID, edge alias, network and volumes.\n'
    printf '  Reversal: previous API image and configuration only; never restore a database implicitly.\n'
    exit 0
  fi
  # nginx -T is only the config on disk, not proof of the active workers'
  # routing. Suppress the raw output (it is not part of this operation's log).
  web="$(docker exec rma-solucoes-web nginx -T 2>/dev/null)" ||
    fail "api only: could not verify web configuration; no changes made"
  if grep -Eq '^[[:space:]]*proxy_pass[[:space:]]+http://api:3000[[:space:]]*;' <<<"$web"; then
    fail "api only: web uses a static API upstream and may retain the previous container IP; no changes made"
  fi
  fail "api only: live DNS, migration-free startup and compatible rollback are not proven; no changes made"
fi

# The public proxy reaches the web container by the name rma-web on the shared
# portafolio_default network. Recreating the web without that network leaves the
# proxy with nothing to resolve and the public site returns 502, so production
# joins it by default; RMA_EDGE=0 opts out explicitly for local work.
# (RMA_EDGE is defaulted and validated as 0|1 near the top of this script.)
# The preflight and the edge override read the same variable, so the network
# inspected here is the one Compose joins.
EDGE_NETWORK="${RMA_EDGE_NETWORK:-portafolio_default}"
# Compose interpolates its own --env-file, so export the value resolved here:
# the shell value wins there, keeping the preflight and Compose on one network.
export RMA_EDGE_NETWORK="$EDGE_NETWORK"
if [[ "$RMA_EDGE" == "1" ]]; then
  if ! docker network inspect "$EDGE_NETWORK" >/dev/null 2>&1; then
    printf 'deploy: shared network %s does not exist; the public proxy resolves rma-web there and would return 502. Create it or set RMA_EDGE=0 for a local-only stack.\n' "$EDGE_NETWORK" >&2
    exit 1
  fi
  COMPOSE_FILES+=(-f "$ROOT/docker-compose.edge.yml")
else
  printf 'deploy: warning: RMA_EDGE=0 disables the shared network; the public proxy will not reach this web container\n' >&2
fi


[[ -f "$ENV_FILE" ]] || fail "missing environment file: $ENV_FILE (create it with JWT_SECRET=... and chmod 600)"
[[ -r "$ENV_FILE" ]] || fail "environment file is not readable: $ENV_FILE"
grep -qE '^JWT_SECRET=' "$ENV_FILE" || fail "environment file has no JWT_SECRET: $ENV_FILE"
mode="$(stat -c '%a' "$ENV_FILE" 2>/dev/null || echo unknown)"
[[ "$mode" == "600" ]] || printf 'deploy: warning: %s has mode %s, expected 600\n' "$ENV_FILE" "$mode" >&2

run() {
  if [[ "$DRY_RUN" == "1" ]]; then
    printf '+ %s\n' "$*"
  else
    "$@"
  fi
}

[[ "$PAIRED_REPORT" == "0" || "$PAIRED_REPORT" == "1" ]] || fail "RMA_PAIRED_REPORT must be 0 or 1"

pair_report() {
  local phase="$1"
  [[ "$PAIRED_REPORT" == "1" ]] || return 0
  if [[ "$DRY_RUN" == "1" ]]; then
    printf '+ %s --phase %s (report only)\n' "$PAIR_SCRIPT" "$phase"
  else
    if ! timeout --kill-after=2s 30s "$PAIR_SCRIPT" --phase "$phase"; then
      printf 'deploy: paired retention report unavailable (%s); no cleanup attempted\n' "$phase" >&2
    fi
  fi
}

if [[ "$PAIRED_REPORT" == "1" && "$DRY_RUN" != "1" ]]; then
  command -v flock >/dev/null 2>&1 || fail "flock is required for the paired-report pilot"
  RETENTION_STATE_DIR="${RMA_RETENTION_STATE_DIR:-$HOME/.local/state/rma-solucoes-retention}"
  (umask 077; mkdir -p -- "$RETENTION_STATE_DIR") || fail "cannot create RMA retention state directory"
  [[ ! -L "$RETENTION_STATE_DIR" && -O "$RETENTION_STATE_DIR" && "$(stat -c %a "$RETENTION_STATE_DIR")" == "700" && ! -L "$RETENTION_STATE_DIR/deploy.lock" ]] || fail "unsafe RMA retention state directory"
  (umask 077; touch -- "$RETENTION_STATE_DIR/deploy.lock") || fail "cannot prepare RMA deployment lock"
  exec 9>>"$RETENTION_STATE_DIR/deploy.lock"
  flock -n 9 || fail "another RMA pilot deployment is active"
fi

cd "$ROOT"
pair_report before
run docker compose --project-name "$COMPOSE_PROJECT" --env-file "$ENV_FILE" "${COMPOSE_FILES[@]}" build
run docker compose --project-name "$COMPOSE_PROJECT" --env-file "$ENV_FILE" "${COMPOSE_FILES[@]}" up -d

if [[ "$DRY_RUN" == "1" ]]; then
  # Same shape as the real run, printed instead of executed: the end-to-end
  # verification, one immutable UTC tag per service, then the retention
  # report (never --apply from a deploy).
  printf '+ docker exec rma-solucoes-web wget -q -O /dev/null http://127.0.0.1/api/health\n'
  if [[ "$RMA_EDGE" == "1" ]]; then
    printf '+ docker inspect rma-solucoes-web  # verify the rma-web alias on shared network %s\n' "$EDGE_NETWORK"
  fi
  deploy_utc="$(date -u +%Y%m%dT%H%M%SZ)"
  for svc in "${SERVICES[@]}"; do
    printf '+ docker image tag %s:latest %s:%s\n' "$svc" "$svc" "$deploy_utc"
  done
  pair_report after
  printf '+ %s --project %s\n' "$PRUNE_SCRIPT" "$COMPOSE_PROJECT"
  printf 'deploy: dry run complete\n'
  exit 0
fi

# The API applies additive migrations on startup, so a healthy API is the first
# signal that the new schema loaded. The web container is healthy only after it
# can reach the API through the compose network.
healthy=0
for attempt in $(seq 1 60); do
  api_health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' rma-solucoes-api 2>/dev/null || echo missing)"
  web_health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' rma-solucoes-web 2>/dev/null || echo missing)"
  if [[ "$api_health" == "healthy" && "$web_health" == "healthy" ]]; then
    printf 'deploy: api and web are healthy\n'
    healthy=1
    break
  fi
  sleep 2
done

if [[ "$healthy" != "1" ]]; then
  fail "services did not become healthy (api=$api_health web=$web_health); no automatic rollback or database restore was attempted; check migration status and the verified recovery procedure before retrying"
fi

# Healthy containers are not the whole contract: the web healthcheck only
# asks for /, so the stack can be "healthy" while /api/ 502s through the web
# or while the public proxy cannot resolve rma-web. Verify both paths before
# tagging a rollback point for this deploy; a failure here fails the deploy
# without masking it, and no automatic rollback is attempted.
web_api_ok=0
for attempt in $(seq 1 5); do
  if docker exec rma-solucoes-web wget -q -O /dev/null http://127.0.0.1/api/health 2>/dev/null; then
    web_api_ok=1
    break
  fi
  [[ "$attempt" == "5" ]] || sleep 2
done
[[ "$web_api_ok" == "1" ]] ||
  fail "web cannot reach the API through http://127.0.0.1/api/health from inside rma-solucoes-web; the stack is running but /api/ would fail through the web, so no rollback tags were created and no automatic rollback was attempted"
printf 'deploy: web reaches the API through /api/health\n'

if [[ "$RMA_EDGE" == "1" ]]; then
  web_networks="$(docker inspect --format '{{range $name, $net := .NetworkSettings.Networks}}{{$name}}:{{range $net.Aliases}}{{.}} {{end}};{{end}}' rma-solucoes-web 2>/dev/null)" ||
    fail "could not inspect rma-solucoes-web networks to verify the rma-web alias on shared network $EDGE_NETWORK; no rollback tags were created and no automatic rollback was attempted"
  alias_ok=0
  IFS=';' read -ra network_segments <<<"$web_networks"
  for segment in "${network_segments[@]}"; do
    if [[ "$segment" == "$EDGE_NETWORK:"* ]]; then
      case " ${segment#*:} " in
        *" rma-web "*) alias_ok=1 ;;
      esac
    fi
  done
  [[ "$alias_ok" == "1" ]] ||
    fail "rma-solucoes-web has no rma-web alias on shared network $EDGE_NETWORK (networks: $web_networks); the public proxy would return 502, so no rollback tags were created and no automatic rollback was attempted"
  printf 'deploy: rma-web alias present on shared network %s\n' "$EDGE_NETWORK"
fi

# Record what is deployed: <repo>:latest becomes <repo>:<UTC timestamp> (S4).
# The rolling tag is retargeted together with the image, never moved away.
#
# Both tags are attempted, every failure is printed with the service, the target
# tag and the daemon message, and any failure makes this script exit nonzero:
# the tag is what a rollback depends on, so losing it is a real failure even
# though the stack itself is already healthy. There is no automatic rollback
# here; the operator decides, with the state stated explicitly below.
DEPLOY_UTC="$(date -u +%Y%m%dT%H%M%SZ)"
tag_failures=0
for svc in "${SERVICES[@]}"; do
  if tag_out="$(docker image tag "$svc:latest" "$svc:$DEPLOY_UTC" 2>&1)"; then
    printf 'deploy: tagged %s:latest as %s:%s\n' "$svc" "$svc" "$DEPLOY_UTC"
  else
    printf 'deploy: could not tag %s:latest as %s:%s: %s\n' \
      "$svc" "$svc" "$DEPLOY_UTC" "$(tr '\n' ' ' <<<"$tag_out")" >&2
    tag_failures=$((tag_failures + 1))
  fi
done

# The paired report is an observation, never a deletion plan.
pair_report after

# Disk maintenance reports before it ever deletes: no automatic prune here (S3).
# Neither the report nor a failing `docker system df` may fail an otherwise
# healthy deploy, so its output and exit status are reported, never propagated.
#
# The report writes to a private mktemp file instead of a capture pipe. timeout(1)
# only bounds the process group it started: a descendant of the report that
# ignores SIGTERM can outlive it (the Docker CLI is free to leave one behind), and
# then a pipe owned by this script would stay open until that orphan exited,
# stretching the deploy far past the deadline. Reading a file cannot block. The
# file is removed on every exit path; if it cannot be created the report is
# skipped and the deploy continues.
#
# The opt-in lock only coordinates other opt-in deploys by this user. The old
# manual apply does not take it. Do not run apply during any deploy.
if [[ -x "$PRUNE_SCRIPT" ]]; then
  report_timeout="${RMA_REPORT_TIMEOUT-30}"
  report_log=""
  cleanup_report_log() {
    if [[ -n "$report_log" && -e "$report_log" ]]; then
      rm -f -- "$report_log" 2>/dev/null || true
    fi
  }
  trap cleanup_report_log EXIT
  if ! command -v timeout >/dev/null 2>&1 || [[ ! "$report_timeout" =~ ^[1-9][0-9]{0,2}$ ]]; then
    printf 'deploy: missing timeout or invalid RMA_REPORT_TIMEOUT; skipping the retention report\n' >&2
  elif ! report_log="$(mktemp "${TMPDIR:-/tmp}/rma-deploy-report.XXXXXX" 2>/dev/null)"; then
    report_log=""
    printf 'deploy: could not create a private file for the retention report; skipping it (deploy stays healthy)\n' >&2
  else
    if timeout --kill-after=2s "${report_timeout}s" "$PRUNE_SCRIPT" --project "$COMPOSE_PROJECT" >"$report_log" 2>&1; then
      report_status=0
    else
      report_status=$?
    fi
    if ((report_status == 0)); then
      # `|| [[ -n $line ]]` keeps a last line that lacks a trailing newline, as the
      # previous capture did.
      while IFS= read -r line || [[ -n "$line" ]]; do printf '%s\n' "$line"; done <"$report_log"
    elif ((report_status == 124 || report_status == 137)); then
      printf 'deploy: disk maintenance reported an error: retention report timed out (deploy stays healthy)\n' >&2
    else
      printf 'deploy: disk maintenance reported an error (deploy stays healthy): %s\n' "$(tr '\n' ' ' <"$report_log")" >&2
    fi
    cleanup_report_log
    report_log=""
  fi
else
  printf 'deploy: %s is not executable; skipping the retention report\n' "$PRUNE_SCRIPT" >&2
fi

if ((tag_failures > 0)); then
  printf 'deploy: %s of %s rollback tag(s) for %s failed. The stack is running and healthy, but there is no usable tag for this deploy; no automatic rollback was performed. Re-run the deploy (or tag manually) before relying on a rollback point.\n' \
    "$tag_failures" "${#SERVICES[@]}" "$DEPLOY_UTC" >&2
  printf 'deploy: finished with tag failures; disk maintenance above is informational only\n' >&2
  exit 1
fi

printf 'deploy: done at %s; dry-run the retention first, then delete with %s --project %s --apply\n' \
  "$DEPLOY_UTC" "$PRUNE_SCRIPT" "$COMPOSE_PROJECT"
