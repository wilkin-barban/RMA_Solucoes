#!/usr/bin/env bash
# Run only against the isolated Docker daemon of the hosted test runner.
set -euo pipefail
[[ "$#" == 1 && "$1" == "--isolated-test-daemon" ]] || { echo 'Requires an isolated test Docker daemon'; exit 2; }
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
legacy_blob=c2e2beba65ca42ff31cb8393809a6d4d113f0772
tmp="$(mktemp -d)"
name="rma-dns-test-$(basename "$tmp" | tr -cd 'a-zA-Z0-9')"
net="$name-net"
edge_net="$name-edge-net"
web="$name-web"
legacy="$name-legacy"
api="$name-api"
retired="$name-retired-address"
edge="$name-edge"
image=nginx:1.27-alpine
cleanup() {
  docker rm -f "$edge" "$web" "$legacy" "$api" "$retired" >/dev/null 2>&1 || true
  docker network rm "$edge_net" "$net" >/dev/null 2>&1 || true
  rm -rf -- "$tmp"
}
trap cleanup EXIT
cd "$root"
git cat-file blob "$legacy_blob" >"$tmp/legacy.conf"
cp docker/nginx.conf "$tmp/current.conf"
mkdir "$tmp/logs-current" "$tmp/logs-legacy"

cat >"$tmp/edge.conf" <<'NGINX'
server {
  listen 80;
  location /api/ {
    proxy_pass http://rma-web;
    proxy_set_header Host test.example;
    proxy_set_header X-Forwarded-For 192.0.2.5;
    proxy_set_header X-Forwarded-Proto https;
  }
}
server {
  listen 81;
  location /api/ {
    proxy_pass http://rma-legacy-web;
    proxy_set_header Host test.example;
    proxy_set_header X-Forwarded-For 192.0.2.5;
    proxy_set_header X-Forwarded-Proto https;
  }
}
NGINX
for marker in A B; do
  cat >"$tmp/$marker.conf" <<'NGINX'
server {
  listen 3000;
  location = /api/health {
    return 200 "MARKER|$request_uri|$http_host|$http_x_forwarded_proto|$http_x_forwarded_for|$http_x_real_ip";
  }
  location = /api/not-found { return 404 "synthetic 404"; }
  location = /api/redirect { return 302 http://api:3000/api/health; }
}
NGINX
  sed -i "s/MARKER/$marker/" "$tmp/$marker.conf"
done

docker network create --internal --subnet 172.29.241.0/24 "$net" >/dev/null
docker network create --internal "$edge_net" >/dev/null
boot_api() {
  local marker="$1" ip="$2"
  docker run -d --name "$api" --network "$net" --network-alias api --ip "$ip" \
    -v "$tmp/$marker.conf:/etc/nginx/conf.d/default.conf:ro" "$image" >/dev/null
  [[ "$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$api")" == "$ip" ]]
  for _ in {1..20}; do
    if body="$(docker exec "$api" wget -q -T 2 -O - http://127.0.0.1:3000/api/health)" &&
      [[ "$body" == "$marker|"* ]]; then
      printf 'Direct health at %s returned %s\n' "$ip" "$marker"
      return 0
    fi
    sleep 1
  done
  echo "Synthetic API is not reachable at $ip" >&2
  return 1
}
boot_web() {
  local container="$1" fixture="$2" alias="$3"
  docker run -d --name "$container" --network "$net" \
    -v "$tmp/$fixture.conf:/etc/nginx/conf.d/default.conf:ro" \
    -v "$tmp/logs-$fixture:/var/log/nginx/audit" "$image" >/dev/null
  docker network connect --alias "$alias" "$edge_net" "$container"
  docker exec "$container" nginx -t
}
read_through_edge() {
  local port="$1"
  docker exec "$edge" wget -q -T 2 -O - "http://127.0.0.1:$port/api/health?probe=A%2FB&probe=C%20D" 2>/dev/null
}
wait_marker() {
  local marker="$1" port="$2" body
  for _ in {1..20}; do
    if body="$(read_through_edge "$port")" &&
      [[ "$body" == "$marker|/api/health?probe=A%2FB&probe=C%20D|test.example|https|192.0.2.5, $edge_ip|$edge_ip" ]]; then
      printf 'HTTP edge:%s, raw URI and forwarding headers returned %s\n' "$port" "$marker"
      return 0
    fi
    sleep 1
  done
  echo "Expected marker $marker, the raw URI and forwarded headers through edge:$port" >&2
  return 1
}
inspect_web() {
  docker inspect -f '{{.Id}} {{.State.StartedAt}} {{json .NetworkSettings.Networks}}' "$1"
}

boot_api A 172.29.241.11
boot_web "$legacy" legacy rma-legacy-web
boot_web "$web" current rma-web
docker run -d --name "$edge" --network "$edge_net" \
  -v "$tmp/edge.conf:/etc/nginx/conf.d/default.conf:ro" "$image" >/dev/null
edge_ip="$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$edge")"
web_before="$(inspect_web "$web")"
edge_before="$(inspect_web "$edge")"
[[ "$web_before" == *'"rma-web"'* ]]
wait_marker A 80
wait_marker A 81

docker rm -f "$api" >/dev/null
boot_api B 172.29.241.12
# Keep the old address routable but make connections to API port 3000 fail
# immediately. Without a live endpoint at this address, Docker's unresolved
# ARP may outlast wget and give no HTTP result. This holder has no API alias
# and runs the stock nginx listener on port 80 only.
docker run -d --name "$retired" --network "$net" --ip 172.29.241.11 "$image" >/dev/null
for _ in {1..20}; do
  if docker exec "$retired" wget -q -T 2 -O /dev/null http://127.0.0.1/; then break; fi
  sleep 1
done
docker exec "$retired" wget -q -T 2 -O /dev/null http://127.0.0.1/
# The RED control needs a healthy replacement API and an actual 502, not a
# missing test container, DNS fixture failure or generic timeout.
if static_resp="$(docker exec "$edge" wget -S -T 8 -O - http://127.0.0.1:81/api/health 2>&1)"; then
  echo 'Expected legacy proxy to fail after the address switch' >&2
  exit 1
fi
if ! grep -E 'HTTP/1\.[01] 502' <<<"$static_resp"; then
  printf 'Legacy upstream failed without the required HTTP 502:\n%s\n' "$static_resp" >&2
  exit 1
fi
printf 'Expected RED control: legacy Nginx still used the old IP\n'
wait_marker B 80

if not_found="$(docker exec "$edge" wget -S -q -T 3 -O - http://127.0.0.1:80/api/not-found 2>&1)"; then
  echo 'Unexpected success on API 404 path' >&2
  exit 1
fi
grep -E 'HTTP/1\.[01] 404' <<<"$not_found"
redirect_resp="$(docker exec "$edge" wget -S -q -T 3 -O - http://127.0.0.1:80/api/redirect 2>&1)" ||
  [[ "$redirect_resp" == *"HTTP/1.1 302"* ]]
grep -Ei 'Location: https?://test\.example(:80)?/api/health' <<<"$redirect_resp"

docker rm -f "$api" "$retired" >/dev/null
boot_api A 172.29.241.11
wait_marker A 80
[[ "$(inspect_web "$web")" == "$web_before" && "$(inspect_web "$edge")" == "$edge_before" ]]
printf 'Same web/edge containers, start times, networks and rma-web alias across A → B → A\n'
