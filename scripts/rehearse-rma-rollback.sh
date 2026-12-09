#!/usr/bin/env bash
# Explicitly isolated, synthetic-only rollback rehearsal. Never deploys production.
set -euo pipefail
umask 077
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
fixture="$ROOT/scripts/rehearsal-rma-fixture.mjs"
baseline="${1:?usage: $0 <paired-baseline-report.json>}"
python3 - "$baseline" <<'PY'
import sys,json
d=json.load(open(sys.argv[1])); assert d["mode"]=="report-only" and d["project"]=="rma_solucoes" and d["deletion_enabled"] is False
assert d["current_pair_dated_tags"] and d["previous_observed_pairs"]
PY
stage="$(mktemp -d)"
project="rma-rehearsal-$(date -u +%Y%m%d%H%M%S)-$$"
compose=(docker compose --env-file "$stage/rehearsal.env" -p "$project" -f "$stage/compose.yml")
test -z "$(docker ps -a --filter "label=com.docker.compose.project=$project" --format '{{.ID}}')"
test -z "$(docker volume ls --filter "label=com.docker.compose.project=$project" -q)"
test -z "$(docker network ls --filter "label=com.docker.compose.project=$project" -q)"
before="$(docker inspect --format '{{.Id}} {{.Image}} {{.State.StartedAt}} {{.State.Health.Status}}' rma-solucoes-api rma-solucoes-web)"
cleanup() {
  local result=$?
  trap - EXIT
  if [[ -f "$stage/compose.yml" ]]; then
    if ! "${compose[@]}" down --volumes --timeout 10 >&2; then result=1; fi
  fi
  after="$(docker inspect --format '{{.Id}} {{.Image}} {{.State.StartedAt}} {{.State.Health.Status}}' rma-solucoes-api rma-solucoes-web)" || result=1
  if [[ "$before" != "$after" ]]; then printf '%s\n' 'Production identity/health changed during the rehearsal; verify separately.' >&2; result=1
  else printf '%s\n' 'Production identity, image IDs, start times and health remained the same.'; fi
  rm -rf -- "$stage"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
export REHEARSAL_PASSWORD="$(openssl rand -hex 24)"
export REHEARSAL_JWT="$(openssl rand -hex 32)"
export BASE_COMPOSE="$ROOT/docker-compose.yml" EDGE_COMPOSE="$ROOT/docker-compose.edge.yml"
export JWT_SECRET="$REHEARSAL_JWT" WEB_BIND=127.0.0.1 WEB_PORT=18088
touch "$stage/rehearsal.env"
# Resolve base + edge with a synthetic env, never using the production project's env.
docker compose --env-file "$stage/rehearsal.env" -p "$project" -f "$BASE_COMPOSE" -f "$EDGE_COMPOSE" config --format json > "$stage/resolved.json"
render() {
  python3 - "$baseline" "$stage" "$1" <<'PY'
import json,os,re,sys
from pathlib import Path
b,work,stage=sys.argv[1:]
p=Path(work)
d=json.load(open(b))
source=json.loads((p/"resolved.json").read_text())
tag=d["current_pair_dated_tags"][0] if stage=="promote" else d["previous_observed_pairs"][0]["utc_tag"]
assert re.fullmatch(r"\d{8}T\d{6}Z",tag)
images={s:(d["current_healthy_pair"][s]["image_id"] if stage=="promote" else d["previous_observed_pairs"][0]["images"][s]) for s in ("api","web")}
api=source["services"]["api"]["environment"]
env={k:api[k] for k in ("NODE_ENV","PORT","DATABASE_PATH","PHOTOS_DIR","AUDIT_DIR")}
assert env["NODE_ENV"]=="production" and str(env["PORT"])=="3000"
assert env["DATABASE_PATH"]=="/app/data/rma.db" and env["PHOTOS_DIR"]=="/app/data/photos" and env["AUDIT_DIR"]=="/app/audit"
env.update(JWT_SECRET=os.environ["REHEARSAL_JWT"],REHEARSAL_PASSWORD=os.environ["REHEARSAL_PASSWORD"])
health=dict(interval="2s",timeout="4s",retries=12,start_period="3s")
c={"services":{
   "api":{"image":f"rma_solucoes-api:{tag}","pull_policy":"never","networks":["isolated"],
          "environment":env,"volumes":["synthetic:/app/data","synthetic-audit:/app/audit"],
          "healthcheck":health},
   "web":{"image":f"rma_solucoes-web:{tag}","pull_policy":"never","networks":["isolated"],
          "depends_on":{"api":{"condition":"service_healthy"}},
          "volumes":["synthetic-web-audit:/var/log/nginx/audit"],
          "healthcheck":dict(health,test=["CMD","wget","-q","-O","/dev/null","http://127.0.0.1/"])}},
   "networks":{"isolated":{"internal":True}},
   "volumes":{n:{} for n in ("synthetic","synthetic-audit","synthetic-web-audit")}}
assert all(re.fullmatch(r"sha256:[0-9a-f]{64}",v) for v in images.values())
(p/"images").write_text("".join(f"{s} {c['services'][s]['image']} {images[s]}\n" for s in ("api","web")))
(p/"compose.yml").write_text(json.dumps(c,indent=2))
PY
}
run_phase() {
  local phase="$1"; render "$phase"
  while read -r svc ref expected; do
    test "$(docker image inspect -f '{{.Id}}' "$ref")" = "$expected" || { echo "Wrong image for $svc" >&2; return 21; }
  done < "$stage/images"
  "${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 55
  while read -r svc ref expected; do
    local cid seen
    cid="$("${compose[@]}" ps -q "$svc")"
    seen="$(docker inspect --format '{{.Image}} {{index .Config.Labels "com.docker.compose.project"}}' "$cid")"
    test "$seen" = "$expected $project"
    docker inspect --format '{{json .HostConfig.PortBindings}} {{json .NetworkSettings.Networks}} {{range .Mounts}}{{.Type}} {{.Name}} {{end}}' "$cid" |
      python3 -c 'import json,sys; s=sys.stdin.read().strip(); dec=json.JSONDecoder(); ports,i=dec.raw_decode(s); s=s[i:].lstrip(); nets,i=dec.raw_decode(s); mounts=s[i:].split(); p=sys.argv[1]; assert not ports and set(nets)=={p+"_isolated"}; assert len(mounts) in (2,4) and all(mounts[i]=="volume" and mounts[i+1].startswith(p+"_synthetic") for i in range(0,len(mounts),2))' "$project"
    printf '%s %s exact image: %s\n' "$phase" "$svc" "$expected"
  done < "$stage/images"
  "${compose[@]}" exec -T web wget -q -O /dev/null http://127.0.0.1/
  "${compose[@]}" exec -T web wget -q -O /dev/null http://127.0.0.1/api/health
  "${compose[@]}" exec -T api node --input-type=module - "$phase" < "$fixture"
}
run_phase seed
run_phase promote
run_phase rollback
printf '%s\n' 'Isolated rollback rehearsal passed.'
