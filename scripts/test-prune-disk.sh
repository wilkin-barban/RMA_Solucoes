#!/usr/bin/env bash
# Behaviour tests for the scoped Docker image retention tooling:
#   scripts/prune-disk.sh  (report / --apply retention)
#   scripts/deploy.sh      (UTC tagging after a healthy deploy, never fatal)
#
# Every Docker interaction goes through a fake CLI installed on PATH, so these
# tests never contact the host daemon and never delete a real image. The fake is
# strict on purpose: an unexpected docker invocation fails that check loudly.
#
# Requirements: bash and jq. Run with: bash scripts/test-prune-disk.sh
# Set PRUNE_TEST_VERBOSE=1 to print each script invocation's output.
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PRUNE="$REPO_ROOT/scripts/prune-disk.sh"
DEPLOY="$REPO_ROOT/scripts/deploy.sh"

if ! command -v jq >/dev/null 2>&1; then
  printf 'SKIP: jq is required to drive the fake docker CLI\n'
  exit 0
fi

TMP="$(mktemp -d "${TMPDIR:-/tmp}/rma-prune-test.XXXXXX")"
cleanup() {
  # Only ever removes the mktemp sandbox created above.
  if [[ -n "${TMP:-}" && -d "$TMP" && "$TMP" == "${TMPDIR:-/tmp}"/rma-prune-test.* ]]; then
    rm -rf -- "$TMP"
  fi
}
trap cleanup EXIT

mkdir -p "$TMP/bin"

cat >"$TMP/bin/docker" <<'FAKE_DOCKER'
#!/usr/bin/env bash
# Fake Docker CLI for scripts/test-prune-disk.sh. Never talks to a daemon.
set -uo pipefail
printf '%s\n' "$*" >>"${FAKE_LOG:?}"
state="${FAKE_STATE:?}"

fail() { printf 'fake docker: unsupported invocation: %s\n' "$*" >&2; exit 99; }

case "${1:-}" in
  version) exit 0 ;;
  compose) exit 0 ;;
  inspect)
    # Health polling from deploy.sh: pretend both containers are healthy.
    printf 'healthy\n'
    exit 0
    ;;
  system)
    case "${2:-}" in
      df)
        if [[ -f "$state/df.fail" ]]; then
          printf 'Cannot connect to the Docker daemon at unix:///var/run/docker.sock\n' >&2
          exit 1
        fi
        printf 'TYPE            TOTAL     ACTIVE    SIZE      RECLAIMABLE\n'
        printf 'Images          12        4         30.34GB   25.93GB (85%%)\n'
        printf 'Build Cache     100       0         18.78GB   16.41GB (87%%)\n'
        exit 0
        ;;
      *) fail "$@" ;;
    esac
    ;;
  image)
    case "${2:-}" in
      ls)
        shift 2
        dangling=0
        wants='[]'
        while (($#)); do
          case "$1" in
            -q | --quiet) ;;
            --filter)
              shift
              case "${1:-}" in
                dangling=true) dangling=1 ;;
                label=*)
                  pair="${1#label=}"
                  [[ "$pair" == *=* ]] || fail "label filter without value: $1"
                  wants="$(jq -c --arg p "$pair" '. + [$p]' <<<"$wants")"
                  ;;
                *) fail "filter ${1:-}" ;;
              esac
              ;;
            *) fail "image ls arg $1" ;;
          esac
          shift
        done
        if [[ -f "$state/ls.fail" ]]; then
          printf 'Cannot connect to the Docker daemon at unix:///var/run/docker.sock\n' >&2
          exit 1
        fi
        if [[ -f "$state/ls.hang" ]]; then
          # A daemon that accepts the call and never answers.
          sleep 600
        fi
        if [[ -f "$state/ls.stubborn" ]]; then
          # A daemon that never answers and leaves behind a descendant that
          # ignores SIGTERM and holds every output channel it inherited. It
          # exits on its own after $state/ls.stubborn seconds, so a regression
          # fails the suite instead of hanging it forever (the suite also runs an
          # external watchdog). The descendant stays in this process group, so
          # timeout(1) never escalates: its direct child dies on SIGTERM first.
          ( trap '' TERM; exec sleep "$(cat "$state/ls.stubborn")" ) &
          printf '%s\n' "$!" >>"$state/stubborn.pids"
          sleep 600
        fi
        # The real CLI prints one ID per (image, tag) row, so an image with N tags
        # appears N times; a fully untagged image appears once. Reproduce that,
        # because scripts must dedupe ids before inspecting or ranking tags.
        jq -r --argjson dangling "$dangling" --argjson wants "$wants" '
          .[]
          | . as $img
          | select(if $dangling == 1 then (($img.tags | length) == 0) else true end)
          | select(all($wants[]; (split("=")) as $kv | $img.labels[$kv[0]] == $kv[1]))
          | (if ($img.tags | length) == 0 then [null] else $img.tags end)
          | .[] as $tag
          | $img.id' "$state/images.json"
        exit 0
        ;;
      inspect)
        shift 2
        ids=()
        while (($#)); do
          case "$1" in
            --format)
              shift
              fmt="${1:-}"
              [[ -n "$fmt" ]] || fail "empty --format"
              [[ "$fmt" == *'{{.Id}}'* ]] || fail "format without {{.Id}}: $fmt"
              [[ "$fmt" == *'{{.Created}}'* ]] || fail "format without {{.Created}}: $fmt"
              [[ "$fmt" == *RepoTags* ]] || fail "format without RepoTags: $fmt"
              [[ "$fmt" == *Config.Labels* ]] || fail "format without Config.Labels: $fmt"
              ;;
            -*) fail "image inspect flag $1" ;;
            *) ids+=("$1") ;;
          esac
          shift
        done
        ((${#ids[@]})) || fail "image inspect without image ids"
        if [[ -f "$state/inspect.hang" ]]; then
          sleep 600
        fi
        if [[ -f "$state/inspect.fail" ]]; then
          printf 'Error response from daemon: No such image\n' >&2
          exit 1
        fi
        for raw in "${ids[@]}"; do
          # A reference may be an image id (sha256:.../short) or an exact repo:tag.
          hex="$(jq -r --arg ref "$raw" --arg bare "${raw#sha256:}" '
            [.[] | select(.id == $bare or (.tags | index($ref)) != null)][0].id // empty' "$state/images.json")"
          if [[ -z "$hex" ]]; then
            printf 'Error response from daemon: No such image: %s\n' "$raw" >&2
            exit 1
          fi
          if [[ -f "$state/inspect.fail.$hex" ]]; then
            printf 'Error response from daemon: No such image: %s\n' "$raw" >&2
            exit 1
          fi
          entry="$(jq -c --arg hex "$hex" '[.[] | select(.id == $hex)][0] // empty' "$state/images.json")"
          # A tag can be re-pointed or removed between plan and revalidation.
          if [[ -f "$state/retarget/$raw" ]]; then
            new_id="$(cat "$state/retarget/$raw")"
            hex="$new_id"
            entry="$(jq -c --arg hex "$new_id" '[.[] | select(.id == $hex)][0] // empty' "$state/images.json")"
          fi
          if [[ -f "$state/detag/$raw" ]]; then
            tags_override="[]"
          else
            tags_override=""
          fi
          created="$(jq -r '.created' <<<"$entry")"
          labels="$(jq -c '.labels' <<<"$entry")"
          if [[ -n "$tags_override" ]]; then
            tags="$tags_override"
          else
            tags="$(jq -r '.tags | "[" + (join(" ")) + "]"' <<<"$entry")"
          fi
          # Mutations are applied from the second inspection of the same image on,
          # i.e. at revalidation time, to prove the script re-checks its plan.
          mkdir -p "$state/inspections"
          seen=0
          if [[ -f "$state/inspections/$hex" ]]; then seen="$(cat "$state/inspections/$hex")"; fi
          seen=$((seen + 1))
          printf '%s\n' "$seen" >"$state/inspections/$hex"
          if ((seen >= 2)) && [[ -f "$state/revalidate.fail.$hex" ]]; then
            printf 'Error response from daemon: i/o timeout while revalidating %s\n' "$raw" >&2
            exit 1
          fi
          if ((seen >= 2)) && [[ -f "$state/mutate/$hex" ]]; then
            extra="$(cat "$state/mutate/$hex")"
            if [[ "$tags" == "[]" ]]; then
              tags="[$extra]"
            else
              tags="${tags%] } $extra]"
            fi
          fi
          # From the second inspection of this image on, its whole tag list can be
          # replaced: an image can also LOSE a tag, or be shared by several tags
          # (e.g. a dated tag plus a hand-made foreign one), which append-only
          # mutation cannot express.
          if ((seen >= 2)) && [[ -f "$state/tags/$raw" ]]; then
            tags="$(cat "$state/tags/$raw")"
          fi
          printf 'sha256:%s\t%s\t%s\t%s\n' "$hex" "$created" "$tags" "$labels"
        done
        exit 0
        ;;
      tag)
        shift 2
        if [[ -f "$state/tag.fail" ]]; then
          printf 'Error response from daemon: No such image: %s\n' "${1:-}" >&2
          exit 1
        fi
        printf '%s\n' "$*" >>"$state/tagged.txt"
        exit 0
        ;;
      rm)
        shift 2
        targets=()
        for arg in "$@"; do
          case "$arg" in
            --) ;;
            -*) fail "image rm flag $arg (never force-delete)" ;;
            *) targets+=("$arg") ;;
          esac
        done
        ((${#targets[@]})) || {
          printf 'fake docker: refusing image rm with no image id\n' >&2
          exit 64
        }
        : >"$state/rm.called"
        if [[ -f "$state/rm.fail" ]]; then
          printf 'Error response from daemon: conflict: unable to delete image (must be forced)\n' >&2
          exit 1
        fi
        for target in "${targets[@]}"; do
          # Record the reference verbatim: a tag must stay a tag, an id must stay
          # an id, so tests can tell the two deletion strategies apart.
          printf '%s\n' "$target" >>"$state/removed.txt"
        done
        exit 0
        ;;
      *) fail "$@" ;;
    esac
    ;;
  *) fail "$@" ;;
esac
FAKE_DOCKER
chmod +x "$TMP/bin/docker"
export PATH="$TMP/bin:$PATH"

PASS=0
FAILS=0
CASE="setup"
CASE_N=0
PRUNE_OUT=""
PRUNE_ERR=""
PRUNE_STATUS=0
DEPLOY_OUT=""
DEPLOY_ERR=""
DEPLOY_STATUS=0

ok() { PASS=$((PASS + 1)); }
bad() {
  FAILS=$((FAILS + 1))
  printf 'FAIL [%s] %s\n' "$CASE" "$*" >&2
}

case_start() {
  CASE="$1"
  CASE_N=$((CASE_N + 1))
  export FAKE_STATE="$TMP/state-$CASE_N"
  export FAKE_LOG="$TMP/state-$CASE_N/docker.log"
  mkdir -p "$FAKE_STATE"
  printf '[]\n' >"$FAKE_STATE/images.json"
  : >"$FAKE_LOG"
  IMG_N=0
}

# img <created> <labels-json> [tag ...] -> appends one image to the fake daemon.
img() {
  local created="$1" labels="$2"
  shift 2
  IMG_N=$((IMG_N + 1))
  local id entry tags_json='[]' tag
  id="$(printf '%012x' "$IMG_N")"
  for tag in "$@"; do
    tags_json="$(jq -c --arg t "$tag" '. + [$t]' <<<"$tags_json")"
  done
  entry="$(jq -cn --arg id "$id" --arg created "$created" --argjson labels "$labels" \
    --argjson tags "$tags_json" '{id: $id, created: $created, labels: $labels, tags: $tags}')"
  jq -c --argjson e "$entry" '. + [$e]' "$FAKE_STATE/images.json" >"$FAKE_STATE/images.next"
  mv "$FAKE_STATE/images.next" "$FAKE_STATE/images.json"
}

proj() { printf '{"com.docker.compose.project":"%s"}' "${1:-rma_solucoes}"; }
proj_svc() { printf '{"com.docker.compose.project":"%s","com.docker.compose.service":"%s"}' "${1:-rma_solucoes}" "$2"; }

# seed_repo <repo> <dated-images> : latest lives on the newest image, as after a
# successful deploy that ran `docker image tag <repo>:latest <repo>:<utc>`.
seed_repo() {
  local repo="$1" n="$2" i created tag
  for i in $(seq 1 "$n"); do
    created="$(printf '2026-01-%02dT00:00:00.000000000Z' "$i")"
    tag="$(printf '%s:202601%02dT000000Z' "$repo" "$i")"
    if [[ "$i" == "$n" ]]; then
      img "$created" "$(proj)" "$tag" "$repo:latest"
    else
      img "$created" "$(proj)" "$tag"
    fi
  done
}

id_of_tag() {
  jq -r --arg t "$1" '.[] | select(.tags | index($t)) | .id' "$FAKE_STATE/images.json"
}

run_prune() {
  set +e
  # stdout and stderr are captured separately so the machine-readable plan and the
  # verbose command trace can be asserted independently.
  PRUNE_OUT="$("$PRUNE" "$@" 2>"$FAKE_STATE/prune.stderr")"
  PRUNE_STATUS=$?
  PRUNE_ERR="$(cat "$FAKE_STATE/prune.stderr")"
  set -e
  if [[ "${PRUNE_TEST_VERBOSE:-0}" == "1" ]]; then
    printf '\n--- %s: prune exit=%s ---\n%s\n' "$CASE" "$PRUNE_STATUS" "$PRUNE_OUT"
  fi
}

run_deploy() {
  local env_file="$1"
  shift
  set +e
  DEPLOY_OUT="$(env "$@" RMA_ENV_FILE="$env_file" "$DEPLOY" 2>"$FAKE_STATE/deploy.stderr")"
  DEPLOY_STATUS=$?
  DEPLOY_ERR="$(cat "$FAKE_STATE/deploy.stderr")"
  set -e
  if [[ "${PRUNE_TEST_VERBOSE:-0}" == "1" ]]; then
    printf '\n--- %s: deploy exit=%s ---\n%s\n' "$CASE" "$DEPLOY_STATUS" "$DEPLOY_OUT"
  fi
}

expect_status() {
  local want="$1"
  if [[ "$PRUNE_STATUS" == "$want" ]]; then ok; else bad "prune exit $PRUNE_STATUS, want $want; output: $PRUNE_OUT"; fi
}

expect_deploy_status() {
  local want="$1"
  if [[ "$DEPLOY_STATUS" == "$want" ]]; then ok; else bad "deploy exit $DEPLOY_STATUS, want $want; output: $DEPLOY_OUT"; fi
}

expect_out() {
  if grep -qF -- "$1" <<<"$PRUNE_OUT"; then ok; else bad "prune output lacks: $1"; fi
}

expect_no_out() {
  if grep -qF -- "$1" <<<"$PRUNE_OUT"; then bad "prune output must not contain: $1"; else ok; fi
}

expect_deploy_out() {
  if grep -qF -- "$1" <<<"$DEPLOY_OUT"; then ok; else bad "deploy output lacks: $1"; fi
}

removed() { [[ -f "$FAKE_STATE/removed.txt" ]] && sort "$FAKE_STATE/removed.txt" || true; }

expect_err() {
  if grep -qF -- "$1" <<<"$PRUNE_ERR"; then ok; else bad "prune stderr lacks: $1 (stderr: $PRUNE_ERR)"; fi
}

expect_no_err() {
  if grep -qF -- "$1" <<<"$PRUNE_ERR"; then bad "prune stderr must not contain: $1"; else ok; fi
}

# Plan lines are exactly the "prune-disk:" decisions; the verbose trace is
# "+ docker ..." and must never leak into the plan stream.
plan_lines() { grep -E '^prune-disk: (keep|delete|report only|applying|deleted|skip|summary)' <<<"$PRUNE_OUT" || true; }

expect_deploy_err() {
  if grep -qF -- "$1" <<<"$DEPLOY_ERR"; then ok; else bad "deploy stderr lacks: $1 (stderr: $DEPLOY_ERR)"; fi
}

expect_removed_id() {
  if removed | grep -qx "$1"; then ok; else bad "expected image $1 to be deleted (removed: $(removed | tr '\n' ' '))"; fi
}

# Tags of a fixture image, as recorded in the fake daemon.
tags_of_id() {
  jq -r --arg id "$1" '.[] | select(.id == $id) | .tags[]' "$FAKE_STATE/images.json"
}

# A tagged candidate must be deleted by its exact repo:tag, never by image id.
expect_deleted_tag() {
  if removed | grep -qx "$1"; then ok; else bad "expected tag $1 to be deleted (removed: $(removed | tr '\n' ' '))"; fi
  local id
  id="$(id_of_tag "$1")"
  if [[ -n "$id" ]] && grep -qE "^image rm (sha256:)?${id}$" "$FAKE_LOG"; then
    bad "tagged candidate $1 must be deleted by its exact tag, never by image id $id"
  else
    ok
  fi
}

# No reference at all (tag or id) of this image may appear as deleted.
expect_not_removed_id() {
  local id="$1" leaked=0 tag
  if removed | grep -qE "^sha256:${id}$|^${id}$"; then leaked=1; fi
  while IFS= read -r tag; do
    [[ -n "$tag" ]] || continue
    if removed | grep -qx "$tag"; then leaked=1; fi
  done < <(tags_of_id "$id")
  if ((leaked)); then bad "image $id must never be deleted (removed: $(removed | tr '\n' ' '))"; else ok; fi
}

expect_no_id_rm_for_tag() {
  local tag="$1" id
  id="$(id_of_tag "$tag")"
  if [[ -n "$id" ]] && grep -qE "^image rm (sha256:)?${id}$" "$FAKE_LOG"; then
    bad "docker image rm must not be called with the image id for tagged candidate $tag"
  else
    ok
  fi
}

# A reference (tag or id) must never appear as an `image rm` argument.
expect_not_in_rm_log() {
  if grep -qxF "image rm $1" "$FAKE_LOG"; then
    bad "docker image rm must not be called with $1 (rm calls: $(grep '^image rm' "$FAKE_LOG" | tr '\n' ' '))"
  else
    ok
  fi
}

expect_no_rm_calls() {
  if grep -q '^image rm' "$FAKE_LOG"; then bad "no image must be deleted here (log: $(grep '^image rm' "$FAKE_LOG" | tr '\n' ' '))"; else ok; fi
}

expect_no_global_prune() {
  if grep -qE '^(system|builder|image|container|volume|network|buildx|context) prune' "$FAKE_LOG"; then
    bad "global prune invoked: $(grep 'prune' "$FAKE_LOG" | tr '\n' ' ')"
  else
    ok
  fi
}

expect_no_force() {
  if grep -q -- '--force' "$FAKE_LOG"; then bad "force deletion must never be used"; else ok; fi
}

expect_only_read_verbs() {
  local unexpected
  unexpected="$(grep -vE '^(system df|image ls|image inspect|version)( |$)' "$FAKE_LOG" || true)"
  if [[ -n "$unexpected" ]]; then bad "unexpected docker call: $(tr '\n' ' ' <<<"$unexpected")"; else ok; fi
}

# ---------------------------------------------------------------------------
case_start "report only keeps latest + 3 newest per repo"
seed_repo rma_solucoes-api 5
seed_repo rma_solucoes-web 5
run_prune --project rma_solucoes
expect_status 0
expect_out "keep   rma_solucoes-api:latest"
expect_out "keep   rma_solucoes-api:20260105T000000Z"
expect_out "keep   rma_solucoes-api:20260104T000000Z"
expect_out "keep   rma_solucoes-api:20260103T000000Z"
expect_out "delete rma_solucoes-api:20260102T000000Z"
expect_out "delete rma_solucoes-api:20260101T000000Z"
expect_out "report only"
expect_no_rm_calls
expect_only_read_verbs
if [[ -z "$(id_of_tag 'rma_solucoes-web:20260102T000000Z')" ]]; then bad "fixture missing web tags"; else ok; fi

# ---------------------------------------------------------------------------
case_start "apply deletes exactly the oldest dated images, by name"
seed_repo rma_solucoes-api 5
seed_repo rma_solucoes-web 5
run_prune --project rma_solucoes --apply
expect_status 0
expect_no_global_prune
expect_no_force
# Tagged candidates are removed by exact repo:tag, never by image id.
expect_deleted_tag 'rma_solucoes-api:20260101T000000Z'
expect_deleted_tag 'rma_solucoes-api:20260102T000000Z'
expect_deleted_tag 'rma_solucoes-web:20260101T000000Z'
expect_deleted_tag 'rma_solucoes-web:20260102T000000Z'
expect_no_id_rm_for_tag 'rma_solucoes-api:20260101T000000Z'
expect_no_id_rm_for_tag 'rma_solucoes-web:20260102T000000Z'
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260103T000000Z')"
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260104T000000Z')"
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260105T000000Z')"
expect_not_removed_id "$(id_of_tag rma_solucoes-api:latest)"
expect_out "deleted rma_solucoes-api:20260101T000000Z"
expect_out "deleted rma_solucoes-web:20260102T000000Z"
if [[ "$(removed | wc -l)" == "4" ]]; then ok; else bad "expected exactly 4 deletions, got $(removed | wc -l)"; fi

# ---------------------------------------------------------------------------
case_start "latest is never a candidate, even when it is the oldest image"
img "2025-01-01T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:latest
img "2026-01-02T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260102T000000Z
img "2026-01-03T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260103T000000Z
img "2026-01-04T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260104T000000Z
img "2026-01-05T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260105T000000Z
run_prune --project rma_solucoes --repo rma_solucoes-api --apply
expect_status 0
expect_not_removed_id "$(id_of_tag rma_solucoes-api:latest)"
expect_out "keep   rma_solucoes-api:latest"
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260105T000000Z')"
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260104T000000Z')"
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260103T000000Z')"
expect_deleted_tag 'rma_solucoes-api:20260102T000000Z'

# ---------------------------------------------------------------------------
case_start "retention is ordered by the tag UTC date, not by image creation time"
img "2026-01-09T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260101T000000Z
img "2026-01-02T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260102T000000Z
img "2026-01-03T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260103T000000Z
img "2026-01-04T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260104T000000Z rma_solucoes-api:latest
run_prune --project rma_solucoes --repo rma_solucoes-api --apply
expect_status 0
expect_deleted_tag 'rma_solucoes-api:20260101T000000Z'
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260102T000000Z')"
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260103T000000Z')"
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260104T000000Z')"

# ---------------------------------------------------------------------------
case_start "deletion decisions use the exact tag, never a prefix or suffix match"
img "2026-01-01T00:00:00.000000000Z" "$(proj)" rma_solucoes-apix:20260101T000000Z
img "2026-01-02T00:00:00.000000000Z" "$(proj)" rma_solucoes-api-x:20260102T000000Z
img "2026-01-03T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260103T000000Z-extra
img "2026-01-04T00:00:00.000000000Z" "$(proj)" 20260104T000000Z
img "2026-01-05T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:2026015T000000Z
seed_repo rma_solucoes-api 5
run_prune --repo rma_solucoes-api --apply
expect_status 0
expect_not_removed_id "$(jq -r '.[0].id' "$FAKE_STATE/images.json")"
expect_not_removed_id "$(jq -r '.[1].id' "$FAKE_STATE/images.json")"
expect_not_removed_id "$(jq -r '.[2].id' "$FAKE_STATE/images.json")"
expect_not_removed_id "$(jq -r '.[3].id' "$FAKE_STATE/images.json")"
expect_not_removed_id "$(jq -r '.[4].id' "$FAKE_STATE/images.json")"
expect_deleted_tag 'rma_solucoes-api:20260101T000000Z'
expect_deleted_tag 'rma_solucoes-api:20260102T000000Z'
if [[ "$(removed | wc -l)" == "2" ]]; then ok; else bad "expected exactly 2 deletions, got $(removed | wc -l)"; fi

# ---------------------------------------------------------------------------
case_start "cross-project images with identical repository tags are never deleted"
img "2025-01-01T00:00:00.000000000Z" "$(proj otro_proyecto)" rma_solucoes-api:20250101T000000Z rma_solucoes-api:latest
img "2025-01-02T00:00:00.000000000Z" "$(proj_svc otro_proyecto api)"
foreign_tagged="$(jq -r '.[0].id' "$FAKE_STATE/images.json")"
foreign_dangling="$(jq -r '.[1].id' "$FAKE_STATE/images.json")"
seed_repo rma_solucoes-api 5
run_prune --apply
expect_status 0
expect_not_removed_id "$foreign_tagged"
expect_not_removed_id "$foreign_dangling"
if [[ "$(removed | wc -l)" == "2" ]]; then ok; else bad "expected only the 2 RMA candidates deleted, got $(removed | wc -l)"; fi

# ---------------------------------------------------------------------------
case_start "a dangling candidate is revalidated by image id before deletion"
img "2020-01-01T00:00:00.000000000Z" "$(proj_svc rma_solucoes web)"
dangling_id="$(jq -r '.[0].id' "$FAKE_STATE/images.json")"
seed_repo rma_solucoes-web 4
mkdir -p "$FAKE_STATE/mutate"
printf 'rma_solucoes-web:20260109T000000Z\n' >"$FAKE_STATE/mutate/$dangling_id"
run_prune --repo rma_solucoes-web --apply
expect_status 0
expect_not_removed_id "$dangling_id"
expect_err "image gained a tag"

# ---------------------------------------------------------------------------
case_start "a revalidation execution failure counts as failed, not as drift"
seed_repo rma_solucoes-api 5
broken="$(id_of_tag 'rma_solucoes-api:20260101T000000Z')"
: >"$FAKE_STATE/revalidate.fail.$broken"
run_prune --repo rma_solucoes-api --apply
expect_status 1
expect_not_removed_id "$broken"
expect_err "revalidation failed"
expect_out "deleted=1 skipped=0 failed=1"
expect_deleted_tag 'rma_solucoes-api:20260102T000000Z'

# ---------------------------------------------------------------------------
case_start "an enumeration failure for one image is named and still exits nonzero"
seed_repo rma_solucoes-api 5
broken="$(id_of_tag 'rma_solucoes-api:20260102T000000Z')"
: >"$FAKE_STATE/inspect.fail.$broken"
run_prune --repo rma_solucoes-api
expect_status 1
expect_err "could not inspect $broken"
expect_err "enumeration failed for 1 image(s)"  # report mode names the count
expect_err "report above is incomplete"
expect_out "keep   rma_solucoes-api:latest"
expect_no_rm_calls

case_start "attributed dangling images are deleted by name, unattributed left alone"
img "2020-01-01T00:00:00.000000000Z" "$(proj_svc rma_solucoes api)"
img "2020-01-02T00:00:00.000000000Z" "$(proj_svc rma_solucoes web)"
img "2020-01-03T00:00:00.000000000Z" '{}'
img "2020-01-04T00:00:00.000000000Z" '{"com.docker.compose.service":"api"}'
img "2020-01-05T00:00:00.000000000Z" "$(proj otro_proyecto)"
img "2020-01-06T00:00:00.000000000Z" "$(proj_svc rma_solucoes worker)"
seed_repo rma_solucoes-api 4
run_prune --project rma_solucoes --apply
expect_status 0
expect_out "delete rma_solucoes-api:dangling"
expect_out "delete rma_solucoes-web:dangling"
expect_out "created"
if grep -qx "sha256:$(jq -r '.[0].id' "$FAKE_STATE/images.json")" "$FAKE_STATE/removed.txt"; then ok; else bad "first attributed dangling image must be deleted by its revalidated id (removed: $(removed | tr '\n' ' '))"; fi
if grep -qx "sha256:$(jq -r '.[1].id' "$FAKE_STATE/images.json")" "$FAKE_STATE/removed.txt"; then ok; else bad "second attributed dangling image must be deleted by its revalidated id (removed: $(removed | tr '\n' ' '))"; fi
expect_not_removed_id "$(jq -r '.[2].id' "$FAKE_STATE/images.json")"
expect_not_removed_id "$(jq -r '.[3].id' "$FAKE_STATE/images.json")"
expect_not_removed_id "$(jq -r '.[4].id' "$FAKE_STATE/images.json")"
expect_not_removed_id "$(jq -r '.[5].id' "$FAKE_STATE/images.json")"
expect_out "not attributed"

# ---------------------------------------------------------------------------
case_start "an image that latest still points at is never deleted"
img "2026-01-01T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260101T000000Z rma_solucoes-api:latest
img "2026-01-02T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260102T000000Z
img "2026-01-03T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260103T000000Z
img "2026-01-04T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260104T000000Z
img "2026-01-05T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260105T000000Z
run_prune --project rma_solucoes --repo rma_solucoes-api --apply
expect_status 0
expect_not_removed_id "$(id_of_tag rma_solucoes-api:latest)"
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260101T000000Z')"
expect_deleted_tag 'rma_solucoes-api:20260102T000000Z'
expect_out "keep   rma_solucoes-api:20260101T000000Z  sha256:$(id_of_tag rma_solucoes-api:latest)  (outside the window, but rma_solucoes-api:latest still points at it)"
expect_out "deleted=1 skipped=0"

# ---------------------------------------------------------------------------
case_start "dangling images without the project label are untouched"
img "2020-01-01T00:00:00.000000000Z" '{}'
img "2020-01-02T00:00:00.000000000Z" '{"com.docker.compose.service":"api"}'
seed_repo rma_solucoes-api 4
run_prune --project rma_solucoes --apply
expect_status 0
expect_out "not attributed"
if [[ "$(removed | wc -l)" == "1" ]]; then ok; else bad "expected only the attributed tagged candidate to be deleted, got $(removed | wc -l)"; fi

# ---------------------------------------------------------------------------
case_start "images of another compose project are untouched"
img "2020-01-01T00:00:00.000000000Z" "$(proj otro_proyecto)" rma_solucoes-api:20200101T000000Z
img "2020-01-02T00:00:00.000000000Z" "$(proj portafolio)" rma_solucoes-web:20200102T000000Z
img "2020-01-03T00:00:00.000000000Z" "$(proj_svc portafolio api)"
run_prune --project rma_solucoes --apply
expect_status 0
expect_no_rm_calls
expect_out "no attributed dangling images"

# ---------------------------------------------------------------------------
case_start "tagged images of other repositories are untouched"
img "2020-01-01T00:00:00.000000000Z" "$(proj)" rma_solucoes-cache:20200101T000000Z
img "2020-01-02T00:00:00.000000000Z" "$(proj)" 'rma_solucoes-api:20200102T000000Z,otro-api:latest'
img "2020-01-03T00:00:00.000000000Z" "$(proj)" otro-api:latest
run_prune --project rma_solucoes --apply
expect_status 0
expect_no_rm_calls
expect_out "outside the tracked repositories"

# ---------------------------------------------------------------------------
case_start "untagged dangling images have no repo attribution and are untouched"
img "2020-01-01T00:00:00.000000000Z" "$(proj)"
run_prune --project rma_solucoes --apply
expect_status 0
expect_no_rm_calls
expect_out "no attributable"
expect_out "no qualifying images"

# ---------------------------------------------------------------------------
case_start "retention window is fixed: exactly 3 dated tags are kept, never fewer"
seed_repo rma_solucoes-api 6
run_prune --project rma_solucoes --keep-tagged 3 --repo rma_solucoes-api --apply
expect_status 0
expect_deleted_tag 'rma_solucoes-api:20260101T000000Z'
expect_deleted_tag 'rma_solucoes-api:20260102T000000Z'
expect_deleted_tag 'rma_solucoes-api:20260103T000000Z'
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260104T000000Z')"
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260105T000000Z')"
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260106T000000Z')"
expect_not_removed_id "$(id_of_tag rma_solucoes-api:latest)"

# ---------------------------------------------------------------------------
case_start "a repo without latest is skipped and reported"
img "2026-01-01T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260101T000000Z
img "2026-01-02T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260102T000000Z
img "2026-01-03T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260103T000000Z
img "2026-01-04T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260104T000000Z
seed_repo rma_solucoes-web 5
run_prune --project rma_solucoes --apply
expect_status 0
expect_err "no image tagged rma_solucoes-api:latest"
expect_not_removed_id "$(id_of_tag 'rma_solucoes-api:20260101T000000Z')"
expect_deleted_tag 'rma_solucoes-web:20260101T000000Z'

# ---------------------------------------------------------------------------
case_start "revalidation refuses an image that gained a tag mid-run"
seed_repo rma_solucoes-api 5
mkdir -p "$FAKE_STATE/mutate"
victim="$(id_of_tag 'rma_solucoes-api:20260101T000000Z')"
printf 'rma_solucoes-api:latest\n' >"$FAKE_STATE/mutate/$victim"
run_prune --project rma_solucoes --repo rma_solucoes-api --apply
expect_status 0
expect_not_removed_id "$victim"
expect_err "no longer matches"

# ---------------------------------------------------------------------------
case_start "a failed deletion is named, reported and does not stop the others"
seed_repo rma_solucoes-api 5
: >"$FAKE_STATE/rm.fail"
run_prune --project rma_solucoes --repo rma_solucoes-api --apply
expect_status 1
expect_out "rma_solucoes-api:20260101T000000Z"
expect_out "rma_solucoes-api:20260102T000000Z"
expect_err "delete failed"
if [[ "$(grep -c '^image rm' "$FAKE_LOG")" == "2" ]]; then ok; else bad "expected both candidates attempted, saw $(grep -c '^image rm' "$FAKE_LOG")"; fi

# ---------------------------------------------------------------------------
case_start "an image that any latest tag resolves to is never a deletion target"
img "2026-01-01T00:00:00.000000000Z" "$(proj)" rma_solucoes-web:latest rma_solucoes-web:20260101T000000Z rma_solucoes-api:20260101T000000Z
img "2026-01-02T00:00:00.000000000Z" "$(proj)" rma_solucoes-web:20260102T000000Z
img "2026-01-03T00:00:00.000000000Z" "$(proj)" rma_solucoes-web:20260103T000000Z
img "2026-01-04T00:00:00.000000000Z" "$(proj)" rma_solucoes-web:20260104T000000Z
img "2026-01-05T00:00:00.000000000Z" "$(proj)" rma_solucoes-web:20260105T000000Z
shared="$(id_of_tag rma_solucoes-web:latest)"
run_prune --apply
expect_status 0
# Kept even though its dated web tag fell outside the window and the api
# repository has no latest of its own.
expect_not_removed_id "$shared"
expect_out "keep   rma_solucoes-web:20260101T000000Z  sha256:$shared  (outside the window, but rma_solucoes-web:latest still points at it)"
expect_err "no image tagged rma_solucoes-api:latest"
expect_deleted_tag 'rma_solucoes-web:20260102T000000Z'

# ---------------------------------------------------------------------------
case_start "an image still used by a running container is refused, not force-deleted"
seed_repo rma_solucoes-api 5
: >"$FAKE_STATE/rm.fail"
run_prune --repo rma_solucoes-api --apply
expect_status 1
expect_no_force
expect_err "delete failed"
expect_err "must be forced"
if [[ -f "$FAKE_STATE/removed.txt" ]]; then bad "a refused deletion must not be reported as removed"; else ok; fi

# ---------------------------------------------------------------------------
case_start "revalidation still guards deletion when the tag vanished mid-run"
seed_repo rma_solucoes-api 5
mkdir -p "$FAKE_STATE/mutate"
victim="$(id_of_tag 'rma_solucoes-api:20260101T000000Z')"
printf 'rma_solucoes-api:20260101T000000Z\n' >"$FAKE_STATE/mutate/$victim"
run_prune --project rma_solucoes --repo rma_solucoes-api --apply
expect_status 0
expect_not_removed_id "$victim"
expect_out "skipped=1"

# ---------------------------------------------------------------------------
case_start "an enumeration failure is visible and deletes nothing"
seed_repo rma_solucoes-api 5
: >"$FAKE_STATE/ls.fail"
run_prune --project rma_solucoes --repo rma_solucoes-api --apply
expect_status 1
expect_err "could not list"
expect_no_rm_calls

# ---------------------------------------------------------------------------
case_start "a docker system df failure is not fatal"
seed_repo rma_solucoes-api 5
: >"$FAKE_STATE/df.fail"
run_prune --project rma_solucoes --repo rma_solucoes-api
expect_status 0
expect_err "docker system df failed"
expect_out "rma_solucoes-api:20260101T000000Z"

# ---------------------------------------------------------------------------
case_start "bad arguments touch no docker command"
run_prune --frobnicate
expect_status 2
if [[ -s "$FAKE_LOG" ]]; then bad "docker must not be called on bad arguments: $(tr '\n' ' ' <"$FAKE_LOG")"; else ok; fi
run_prune --repo otro-api --apply
expect_status 2

# ---------------------------------------------------------------------------
case_start "a project override other than the fixed scope is refused before any docker call"
run_prune --project otro_proyecto --apply
expect_status 2
expect_err "--project"
run_prune --project rma_solucoes-other --apply
expect_status 2
if [[ -s "$FAKE_LOG" ]]; then bad "docker must not be called for a foreign project: $(tr '\n' ' ' <"$FAKE_LOG")"; else ok; fi

# ---------------------------------------------------------------------------
case_start "a retention override other than exactly 3 is refused before any docker call"
run_prune --keep-tagged 5 --apply
expect_status 2
expect_err "--keep-tagged"
run_prune --keep-tagged 2 --apply
expect_status 2
run_prune --keep-tagged 0 --apply
expect_status 2
if [[ -s "$FAKE_LOG" ]]; then bad "docker must not be called for a foreign retention: $(tr '\n' ' ' <"$FAKE_LOG")"; else ok; fi

# ---------------------------------------------------------------------------
case_start "the approved scope values are accepted"
seed_repo rma_solucoes-api 5
run_prune --project rma_solucoes --keep-tagged 3
expect_status 0
expect_out "delete rma_solucoes-api:20260101T000000Z"
expect_no_rm_calls

# ---------------------------------------------------------------------------
case_start "tagged candidates are removed by exact tag; dangling by revalidated id"
img "2020-01-01T00:00:00.000000000Z" "$(proj_svc rma_solucoes api)"
dangling_id="$(jq -r '.[0].id' "$FAKE_STATE/images.json")"
seed_repo rma_solucoes-api 5
run_prune --repo rma_solucoes-api --apply
expect_status 0
expect_deleted_tag 'rma_solucoes-api:20260101T000000Z'
expect_deleted_tag 'rma_solucoes-api:20260102T000000Z'
if grep -qx "sha256:$dangling_id" "$FAKE_STATE/removed.txt"; then ok; else bad "dangling candidate must be deleted by its revalidated image id (removed: $(removed | tr '\n' ' '))"; fi
expect_no_force
expect_out "deleted rma_solucoes-api:20260101T000000Z"
expect_out "deleted rma_solucoes-api:dangling"

# ---------------------------------------------------------------------------
case_start "a tagged candidate is inspected by its exact tag right before deletion"
img "2026-01-01T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260101T000000Z
img "2026-01-02T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260102T000000Z
img "2026-01-03T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260103T000000Z
img "2026-01-04T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260104T000000Z rma_solucoes-api:latest
img "2026-01-05T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260105T000000Z
run_prune --repo rma_solucoes-api --apply
expect_status 0
if grep -qE '^image inspect .*rma_solucoes-api:20260101T000000Z$' "$FAKE_LOG"; then ok; else bad "tagged candidate must be revalidated by its exact tag: $(grep '^image inspect' "$FAKE_LOG" | tr '\n' ' ')"; fi
if grep -qE '^image rm rma_solucoes-api:20260101T000000Z$' "$FAKE_LOG"; then ok; else bad "tagged candidate must be deleted by its exact tag"; fi
if grep -qE '^image rm rma_solucoes-api:20260102T000000Z$' "$FAKE_LOG"; then ok; else bad "second tagged candidate must be deleted by its exact tag"; fi

# ---------------------------------------------------------------------------
case_start "tag re-pointed to another image at revalidation is skipped, not deleted"
img "2026-01-01T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260101T000000Z
img "2026-01-02T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260102T000000Z
img "2026-01-03T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260103T000000Z
img "2026-01-04T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260104T000000Z
img "2026-01-05T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260105T000000Z rma_solucoes-api:latest
target="$(id_of_tag 'rma_solucoes-api:20260101T000000Z')"
other="$(id_of_tag 'rma_solucoes-api:20260105T000000Z')"
mkdir -p "$FAKE_STATE/retarget"
printf '%s\n' "$other" >"$FAKE_STATE/retarget/rma_solucoes-api:20260101T000000Z"
run_prune --repo rma_solucoes-api --apply
expect_status 0
expect_not_removed_id "$target"
expect_err "no longer matches"
expect_err "re-pointed"
if [[ -f "$FAKE_STATE/tag_deleted.txt" ]]; then bad "a re-pointed tag must not be removed"; else ok; fi

# ---------------------------------------------------------------------------
case_start "at revalidation a tagged candidate that lost its tag is skipped"
img "2026-01-01T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260101T000000Z
img "2026-01-02T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260102T000000Z
img "2026-01-03T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260103T000000Z
img "2026-01-04T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260104T000000Z
img "2026-01-05T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260105T000000Z rma_solucoes-api:latest
target="$(id_of_tag 'rma_solucoes-api:20260102T000000Z')"
mkdir -p "$FAKE_STATE/detag"
: >"$FAKE_STATE/detag/rma_solucoes-api:20260102T000000Z"
run_prune --repo rma_solucoes-api --apply
expect_status 0
expect_not_removed_id "$target"
expect_err "no longer matches"
expect_err "tag disappeared"

# ---------------------------------------------------------------------------
# Multi-tag images: a stale dated tag is retired by its exact tag while every
# other tag on the image survives. Revalidation must not require the image to
# hold that single tag, or the stale exact tag could never be pruned.
case_start "a stale dated tag whose image gained a foreign tag is skipped, and that tag survives"
seed_repo rma_solucoes-api 5
stale_id="$(id_of_tag 'rma_solucoes-api:20260101T000000Z')"
mkdir -p "$FAKE_STATE/tags"
printf '[rma_solucoes-api:20260101T000000Z otro-api:manual]\n' >"$FAKE_STATE/tags/rma_solucoes-api:20260101T000000Z"
run_prune --repo rma_solucoes-api --apply
expect_status 0
# The documented image-level protection is not narrowed by this fix: a foreign
# tag still makes the image ineligible, so the candidate is skipped as drift and
# neither reference is removed.
expect_not_removed_id "$stale_id"
expect_not_in_rm_log 'otro-api:manual'
expect_err "image also carries otro-api:manual"
expect_deleted_tag 'rma_solucoes-api:20260102T000000Z'

# ---------------------------------------------------------------------------
case_start "another tracked dated tag on the same image does not block removal"
seed_repo rma_solucoes-api 5
mkdir -p "$FAKE_STATE/tags"
printf '[rma_solucoes-api:20260101T000000Z rma_solucoes-api:20250101T000000Z]\n' >"$FAKE_STATE/tags/rma_solucoes-api:20260101T000000Z"
run_prune --repo rma_solucoes-api --apply
expect_status 0
expect_deleted_tag 'rma_solucoes-api:20260101T000000Z'
expect_not_in_rm_log 'rma_solucoes-api:20250101T000000Z'

# ---------------------------------------------------------------------------
# Image-level protections stay as documented: they are not narrowed by the fix.
case_start "a multi-tag image holding a retained dated tag is never deleted"
img "2026-01-01T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260101T000000Z
img "2026-01-02T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260102T000000Z
img "2026-01-03T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260103T000000Z
img "2026-01-04T00:00:00.000000000Z" "$(proj)" 'rma_solucoes-api:20260104T000000Z,otro-api:manual'
img "2026-01-05T00:00:00.000000000Z" "$(proj)" rma_solucoes-api:20260105T000000Z rma_solucoes-api:latest
multi_id="$(id_of_tag 'rma_solucoes-api:20260104T000000Z')"
run_prune --repo rma_solucoes-api --apply
expect_status 0
# The multi-tag image stays ineligible (documented image-level protection): it
# is reported untouched and no reference of it is ever removed.
expect_out "untouched sha256:${multi_id}"
expect_not_removed_id "$multi_id"
expect_not_in_rm_log 'rma_solucoes-api:20260104T000000Z'
expect_not_in_rm_log 'otro-api:manual'
expect_deleted_tag 'rma_solucoes-api:20260101T000000Z'
if [[ "$(removed | wc -l)" == "1" ]]; then ok; else bad "expected only the single stale dated tag deleted, got $(removed | tr '\n' ' ')"; fi

# ---------------------------------------------------------------------------
case_start "a stale dated tag whose image just gained latest is skipped"
seed_repo rma_solucoes-api 5
mkdir -p "$FAKE_STATE/tags"
pinned_id="$(id_of_tag 'rma_solucoes-api:20260101T000000Z')"
printf '[rma_solucoes-api:20260101T000000Z rma_solucoes-api:latest]\n' >"$FAKE_STATE/tags/rma_solucoes-api:20260101T000000Z"
run_prune --repo rma_solucoes-api --apply
expect_status 0
expect_not_removed_id "$pinned_id"
expect_err "now points at it"
expect_deleted_tag 'rma_solucoes-api:20260102T000000Z'

# ---------------------------------------------------------------------------
case_start "a stale dated tag whose image gained an unknown tag of its own repository is skipped"
seed_repo rma_solucoes-api 5
mkdir -p "$FAKE_STATE/tags"
manual_id="$(id_of_tag 'rma_solucoes-api:20260101T000000Z')"
printf '[rma_solucoes-api:20260101T000000Z rma_solucoes-api:manual]\n' >"$FAKE_STATE/tags/rma_solucoes-api:20260101T000000Z"
run_prune --repo rma_solucoes-api --apply
expect_status 0
expect_not_removed_id "$manual_id"
expect_no_id_rm_for_tag 'rma_solucoes-api:20260101T000000Z'
expect_err "also carries rma_solucoes-api:manual"

# ---------------------------------------------------------------------------
# Triangulation: only the protected references block a tagged candidate. A dated
# tag of a tracked repository appearing mid-run is NOT one of them, because the
# removal is addressed by the candidate's own exact tag.
case_start "a stale dated tag is still removed when a dated sibling appears mid-run"
seed_repo rma_solucoes-api 5
stale_id="$(id_of_tag 'rma_solucoes-api:20260101T000000Z')"
mkdir -p "$FAKE_STATE/tags"
printf '[rma_solucoes-api:20260101T000000Z rma_solucoes-api:20260109T000000Z]\n' >"$FAKE_STATE/tags/rma_solucoes-api:20260101T000000Z"
run_prune --repo rma_solucoes-api --apply
expect_status 0
expect_deleted_tag 'rma_solucoes-api:20260101T000000Z'
expect_not_in_rm_log 'rma_solucoes-api:20260109T000000Z'
expect_not_in_rm_log "sha256:${stale_id}"
expect_out "deleted rma_solucoes-api:20260101T000000Z sha256:${stale_id}"
expect_out "deleted=2 skipped=0 failed=0"
expect_no_force
if grep -qE '^(system|builder|image|container|volume) prune' "$FAKE_LOG"; then bad "multi-tag removal must not widen the prune surface"; else ok; fi

# ---------------------------------------------------------------------------
# A foreign tag outside the tracked repositories survives on an image whose in-scope
# dated tag is still kept by the window: nothing else on that image may be removed.
case_start "a kept multi-tag image loses no tag at all"
seed_repo rma_solucoes-api 5
mkdir -p "$FAKE_STATE/tags"
kept_id="$(id_of_tag 'rma_solucoes-api:20260105T000000Z')"
printf '[rma_solucoes-api:20260105T000000Z otro-api:manual]\n' >"$FAKE_STATE/tags/rma_solucoes-api:20260105T000000Z"
run_prune --repo rma_solucoes-api --apply
expect_status 0
expect_not_in_rm_log 'otro-api:manual'
expect_not_in_rm_log "sha256:${kept_id}"
if [[ "$(removed | wc -l)" == "2" ]]; then ok; else bad "expected only the 2 stale dated tags deleted, got $(removed | tr '\n' ' ')"; fi

make_env_file() {
  local file="$1"
  printf 'JWT_SECRET=test-only-not-a-production-value\n' >"$file"
  chmod 600 "$file"
}

# ---------------------------------------------------------------------------
case_start "verbose keeps an identical plan and exit status, trace on stderr only"
seed_repo rma_solucoes-api 5
seed_repo rma_solucoes-web 5
run_prune --project rma_solucoes
quiet_status="$PRUNE_STATUS"
quiet_plan="$(plan_lines)"
quiet_out="$PRUNE_OUT"
run_prune --project rma_solucoes --verbose
expect_status "$quiet_status"
if [[ "$(plan_lines)" == "$quiet_plan" ]]; then ok; else bad "verbose changed the plan lines"; fi
if [[ "$PRUNE_OUT" == "$quiet_out" ]]; then ok; else bad "verbose must not add lines to stdout (callers merge streams)"; fi
expect_err "+ docker image ls"
expect_err "+ docker system df"
if grep -qF '+ docker' <<<"$PRUNE_OUT"; then bad "the command trace must never appear on stdout"; else ok; fi

# ---------------------------------------------------------------------------
case_start "verbose apply keeps the same deletions and exit status"
seed_repo rma_solucoes-api 5
run_prune --repo rma_solucoes-api --apply
quiet_status="$PRUNE_STATUS"
quiet_deleted="$(removed)"
: >"$FAKE_STATE/removed.txt"
run_prune --repo rma_solucoes-api --apply --verbose
expect_status "$quiet_status"
if [[ "$(removed)" == "$quiet_deleted" ]]; then ok; else bad "verbose apply changed the deletions"; fi
expect_err "+ docker image rm rma_solucoes-api:20260102T000000Z"
if grep -qE '^\+ docker' <<<"$PRUNE_OUT"; then bad "the rm trace must not appear on stdout"; else ok; fi

# ---------------------------------------------------------------------------
case_start "verbose decisions appear exactly once when a caller merges streams"
seed_repo rma_solucoes-api 5
set +e
merged="$(RMA_PRUNE_VERBOSE=1 "$PRUNE" --repo rma_solucoes-api --verbose 2>&1)"
merged_status=$?
set -e
if [[ "$merged_status" == "0" ]]; then ok; else bad "verbose report must still exit 0 (got $merged_status)"; fi
if [[ "$(grep -c 'delete rma_solucoes-api:20260101T000000Z' <<<"$merged")" == "1" ]]; then ok; else bad "a merged stream must contain each decision once (saw $(grep -c 'delete rma_solucoes-api:20260101T000000Z' <<<"$merged"))"; fi
if grep -qE '^\+ docker' <<<"$merged"; then ok; else bad "merged output must still carry the trace"; fi

# ---------------------------------------------------------------------------
case_start "a hung docker image ls during the deploy report is bounded, not fatal"
env_file="$TMP/env-hung-ls"
make_env_file "$env_file"
: >"$FAKE_STATE/ls.hang"
set +e
DEPLOY_OUT="$(env RMA_ENV_FILE="$env_file" RMA_REPORT_TIMEOUT=2 "$DEPLOY" 2>"$FAKE_STATE/deploy.stderr")"
DEPLOY_STATUS=$?
DEPLOY_ERR="$(cat "$FAKE_STATE/deploy.stderr")"
set -e
if [[ "$DEPLOY_STATUS" == "124" ]]; then bad "deploy must bound its own report, not hang"; else ok; fi
expect_deploy_status 0
expect_deploy_err "timed out"
expect_deploy_err "disk maintenance reported an error"
if [[ "$(grep -cE '^image tag ' "$FAKE_LOG")" == "2" ]]; then ok; else bad "a hung report must not stop the tagging"; fi

# ---------------------------------------------------------------------------
case_start "a hung docker image inspect during the deploy report is bounded, not fatal"
env_file="$TMP/env-hung-inspect"
make_env_file "$env_file"
seed_repo rma_solucoes-api 5
: >"$FAKE_STATE/inspect.hang"
set +e
DEPLOY_OUT="$(env RMA_ENV_FILE="$env_file" RMA_REPORT_TIMEOUT=2 "$DEPLOY" 2>"$FAKE_STATE/deploy.stderr")"
DEPLOY_STATUS=$?
DEPLOY_ERR="$(cat "$FAKE_STATE/deploy.stderr")"
set -e
if [[ "$DEPLOY_STATUS" == "124" ]]; then bad "a hung inspect must not hang the deploy"; else ok; fi
expect_deploy_status 0
expect_deploy_err "timed out"
if [[ -f "$FAKE_STATE/removed.txt" ]]; then bad "the deploy report must never delete"; else ok; fi

# ---------------------------------------------------------------------------
case_start "the bounded report stays nonfatal when Docker is both hung and failing"
env_file="$TMP/env-hung-all"
make_env_file "$env_file"
: >"$FAKE_STATE/ls.hang"
: >"$FAKE_STATE/df.fail"
set +e
DEPLOY_OUT="$(env RMA_ENV_FILE="$env_file" RMA_REPORT_TIMEOUT=1 "$DEPLOY" 2>"$FAKE_STATE/deploy.stderr")"
DEPLOY_STATUS=$?
DEPLOY_ERR="$(cat "$FAKE_STATE/deploy.stderr")"
set -e
expect_deploy_status 0
expect_deploy_err "disk maintenance reported an error"

# ---------------------------------------------------------------------------
case_start "a TERM-resistant report descendant cannot hold the deploy past its deadline"
env_file="$TMP/env-stubborn"
make_env_file "$env_file"
mkdir -p "$FAKE_STATE/tmp"
printf '8\n' >"$FAKE_STATE/ls.stubborn"
: >"$FAKE_STATE/stubborn.pids"
# External watchdog: the descendant self-exits after 8s, so this matters only if
# a regression (or an invalid sleep argument) makes it immortal. Its fds go to
# /dev/null so an orphaned watchdog child can never hold the caller's pipe open.
(
  for _ in $(seq 1 100); do
    if [[ -s "$FAKE_STATE/stubborn.pids" ]]; then break; fi
    sleep 0.1
  done
  sleep 15
  while IFS= read -r pid; do
    if [[ -n "$pid" ]]; then kill -KILL "$pid" 2>/dev/null || true; fi
  done <"$FAKE_STATE/stubborn.pids"
) >/dev/null 2>&1 &
watchdog_pid=$!
start_ns="$(date +%s%N)"
run_deploy "$env_file" TMPDIR="$FAKE_STATE/tmp" RMA_REPORT_TIMEOUT=2
elapsed_ms=$((($(date +%s%N) - start_ns) / 1000000))
kill -KILL "$watchdog_pid" 2>/dev/null || true
wait "$watchdog_pid" 2>/dev/null || true
expect_deploy_status 0
expect_deploy_err "disk maintenance reported an error"
expect_deploy_err "timed out"
if ((elapsed_ms < 5000)); then
  ok
else
  bad "the deploy waited ${elapsed_ms}ms for a TERM-resistant report descendant; its report deadline was 2s"
fi
if [[ "$(grep -cE '^image tag ' "$FAKE_LOG")" == "2" ]]; then ok; else bad "a stubborn report must still leave both images tagged: $(tr '\n' ' ' <"$FAKE_LOG")"; fi
stubborn_pid="$(head -n1 "$FAKE_STATE/stubborn.pids" 2>/dev/null || true)"
if [[ -n "$stubborn_pid" ]] && kill -0 "$stubborn_pid" 2>/dev/null; then
  ok
else
  bad "the TERM-resistant descendant was already gone when the deploy returned, so the deadline was not what bounded it"
fi
if [[ -n "$stubborn_pid" ]]; then kill -KILL "$stubborn_pid" 2>/dev/null || true; fi
leftovers="$(find "$FAKE_STATE/tmp" -mindepth 1 -print 2>/dev/null || true)"
if [[ -z "$leftovers" ]]; then ok; else bad "the retention report left a temporary file behind: $leftovers"; fi

# ---------------------------------------------------------------------------
case_start "an explicitly empty report timeout skips the report"
env_file="$TMP/env-empty-timeout"
make_env_file "$env_file"
set +e
DEPLOY_OUT="$(env RMA_ENV_FILE="$env_file" RMA_REPORT_TIMEOUT= "$DEPLOY" 2>"$FAKE_STATE/deploy.stderr")"
DEPLOY_STATUS=$?
DEPLOY_ERR="$(cat "$FAKE_STATE/deploy.stderr")"
set -e
expect_deploy_status 0
expect_deploy_err "invalid RMA_REPORT_TIMEOUT"
if grep -qE '^image ls|^system df' "$FAKE_LOG"; then bad "empty timeout must skip the report"; else ok; fi
if [[ "$(grep -cE '^image tag ' "$FAKE_LOG")" == "2" ]]; then ok; else bad "tagging must still happen with an empty report timeout"; fi

case_start "without timeout(1) the deploy report fails safe instead of hanging"
env_file="$TMP/env-no-timeout"
make_env_file "$env_file"
mkdir -p "$FAKE_STATE/nobin"
for tool in bash sh docker jq env cat tr cut sort grep sleep date stat dirname mkdir seq; do
  real="$(command -v "$tool" 2>/dev/null)" || continue
  ln -sf "$real" "$FAKE_STATE/nobin/$tool"
done
set +e
DEPLOY_OUT="$(env PATH="$FAKE_STATE/nobin" RMA_ENV_FILE="$env_file" "$DEPLOY" 2>"$FAKE_STATE/deploy.stderr")"
DEPLOY_STATUS=$?
DEPLOY_ERR="$(cat "$FAKE_STATE/deploy.stderr")"
set -e
if [[ "$DEPLOY_STATUS" == "124" ]]; then bad "the deploy hung without timeout(1)"; else ok; fi
expect_deploy_status 0
expect_deploy_err "timeout"
if [[ "$(grep -cE '^image tag ' "$FAKE_LOG")" == "2" ]]; then ok; else bad "tagging must still happen without timeout(1)"; fi

case_start "deploy refuses a conflicting compose project override before any docker call"
env_file="$TMP/env-conflict"
make_env_file "$env_file"
run_deploy "$env_file" RMA_DRY_RUN=0 RMA_COMPOSE_PROJECT=otro_proyecto
expect_deploy_status 1
expect_deploy_err "RMA_COMPOSE_PROJECT"
if [[ -s "$FAKE_LOG" ]]; then bad "docker must not be called when the project override conflicts: $(tr '\n' ' ' <"$FAKE_LOG")"; else ok; fi
run_deploy "$env_file" RMA_DRY_RUN=0 COMPOSE_PROJECT_NAME=otro_proyecto
expect_deploy_status 1
expect_deploy_err "COMPOSE_PROJECT_NAME"
if [[ -s "$FAKE_LOG" ]]; then bad "docker must not be called when COMPOSE_PROJECT_NAME conflicts"; else ok; fi

case_start "deploy dry run prints tags and retention without touching docker"
env_file="$TMP/env-dry-run"
make_env_file "$env_file"
run_deploy "$env_file" RMA_DRY_RUN=1
expect_deploy_status 0
expect_deploy_out "docker image tag rma_solucoes-api:latest rma_solucoes-api:"
expect_deploy_out "docker image tag rma_solucoes-web:latest rma_solucoes-web:"
expect_deploy_out "prune-disk.sh"
expect_deploy_out "docker compose --project-name rma_solucoes --env-file"
expect_deploy_out "dry run complete"
if [[ -s "$FAKE_LOG" ]]; then bad "dry run must not call docker: $(tr '\n' ' ' <"$FAKE_LOG")"; else ok; fi
if [[ -f "$FAKE_STATE/removed.txt" ]]; then bad "dry run deleted an image"; else ok; fi

# ---------------------------------------------------------------------------
case_start "deploy tags the deployed images with a UTC timestamp after health"
env_file="$TMP/env-tag"
make_env_file "$env_file"
run_deploy "$env_file" RMA_DRY_RUN=0
expect_deploy_status 0
expect_deploy_out "api and web are healthy"
if [[ "$(grep -c '^compose --project-name rma_solucoes ' "$FAKE_LOG")" == "2" ]]; then ok; else bad "both compose calls must pin --project-name rma_solucoes: $(tr '\n' ' ' <"$FAKE_LOG")"; fi
if [[ -f "$FAKE_STATE/tagged.txt" ]]; then
  expected_api='^rma_solucoes-api:latest rma_solucoes-api:[0-9]{8}T[0-9]{6}Z$'
  expected_web='^rma_solucoes-web:latest rma_solucoes-web:[0-9]{8}T[0-9]{6}Z$'
  if grep -qE "$expected_api" "$FAKE_STATE/tagged.txt"; then ok; else bad "api tag command missing/invalid: $(cat "$FAKE_STATE/tagged.txt")"; fi
  if grep -qE "$expected_web" "$FAKE_STATE/tagged.txt"; then ok; else bad "web tag command missing/invalid: $(cat "$FAKE_STATE/tagged.txt")"; fi
else
  bad "deploy did not tag any image"
fi
expect_no_global_prune
if grep -q '^image rm' "$FAKE_LOG"; then bad "deploy must not delete images by default"; else ok; fi
if grep -qE '^image ls .*label=com\.docker\.compose\.project=rma_solucoes' "$FAKE_LOG"; then ok; else bad "deploy did not run the scoped retention report"; fi

# ---------------------------------------------------------------------------
case_start "a failed rollback tag exits nonzero and never rolls back automatically"
env_file="$TMP/env-fail"
make_env_file "$env_file"
: >"$FAKE_STATE/tag.fail"
: >"$FAKE_STATE/ls.fail"
run_deploy "$env_file" RMA_DRY_RUN=0
expect_deploy_status 1
expect_deploy_out "api and web are healthy"
expect_deploy_err "could not tag"
expect_deploy_err "no automatic rollback"
expect_deploy_err "disk maintenance reported an error"
if [[ -f "$FAKE_STATE/tagged.txt" ]]; then bad "tag failure must not be reported as success"; else ok; fi
if grep -q '^compose .*up -d' "$FAKE_LOG" && [[ "$(grep -c '^compose .*up -d' "$FAKE_LOG")" == "1" ]]; then ok; else bad "deploy must not re-run up -d after a tag failure"; fi

# ---------------------------------------------------------------------------
case_start "a failing disk report alone stays nonfatal and exits zero"
env_file="$TMP/env-report-fail"
make_env_file "$env_file"
: >"$FAKE_STATE/ls.fail"
: >"$FAKE_STATE/df.fail"
run_deploy "$env_file" RMA_DRY_RUN=0
expect_deploy_status 0
expect_deploy_out "api and web are healthy"
expect_deploy_err "disk maintenance reported an error"
if [[ "$(grep -cE '^image tag ' "$FAKE_LOG")" == "2" ]]; then ok; else bad "both images must still be tagged: $(tr '\n' ' ' <"$FAKE_LOG")"; fi

# ---------------------------------------------------------------------------
printf '\n%s checks passed, %s failed\n' "$PASS" "$FAILS"
((FAILS == 0)) || exit 1
exit 0
