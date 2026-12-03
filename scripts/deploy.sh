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
DRY_RUN="${RMA_DRY_RUN:-0}"

if [[ "${RMA_EDGE:-0}" == "1" ]]; then
  COMPOSE_FILES+=(-f "$ROOT/docker-compose.edge.yml")
fi

fail() { printf 'deploy: %s\n' "$*" >&2; exit 1; }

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

cd "$ROOT"
run docker compose --env-file "$ENV_FILE" "${COMPOSE_FILES[@]}" build
run docker compose --env-file "$ENV_FILE" "${COMPOSE_FILES[@]}" up -d

if [[ "$DRY_RUN" == "1" ]]; then
  printf 'deploy: dry run complete\n'
  exit 0
fi

# The API applies additive migrations on startup, so a healthy API is the first
# signal that the new schema loaded. The web container is healthy only after it
# can reach the API through the compose network.
for attempt in $(seq 1 60); do
  api_health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' rma-solucoes-api 2>/dev/null || echo missing)"
  web_health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' rma-solucoes-web 2>/dev/null || echo missing)"
  if [[ "$api_health" == "healthy" && "$web_health" == "healthy" ]]; then
    printf 'deploy: api and web are healthy\n'
    exit 0
  fi
  sleep 2
done

fail "services did not become healthy (api=$api_health web=$web_health); previous database backup must be restored before retrying"
