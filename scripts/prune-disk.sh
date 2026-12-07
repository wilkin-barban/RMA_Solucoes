#!/usr/bin/env bash
# Scoped Docker image retention for the RMA stack.
#
# Scope, on purpose and not by accident:
#   * only images carrying the exact compose project label
#     com.docker.compose.project=<project>;
#   * tagged images only from the tracked repositories below
#     (<project>-api, <project>-web), keeping <repo>:latest and the 3 newest
#     <repo>:YYYYMMDDTHHMMSSZ tags;
#   * dangling images only when the same project label plus an attributable
#     com.docker.compose.service=api|web label says which repository they came
#     from. Dangling images without that attribution stay untouched.
#
# Never run: `docker system prune`, `docker builder prune`, `docker image prune`,
# `docker volume prune` or `docker container prune`. Trimming the shared build
# cache or the daemon's global state is out of scope for this project (S2).
#
# The scope and the retention window are fixed by the approved decision
# (S1/S3/S4) and are not user-tunable: the project is always `rma_solucoes` and
# retention is always `latest` + the 3 newest UTC tags per repository. Any other
# value is refused before a single docker command runs, so a typo cannot widen
# the delete surface.
#
# Without --apply this only reports. With --apply each deletion is enumerated,
# printed with its human name and image id, revalidated against the daemon, and
# deleted one by one (never `--force`, so the daemon still refuses an image in
# use by a running container).
#
# The deletion reference is chosen per candidate:
#   * tagged candidate -> `docker image rm <repo:YYYYMMDDTHHMMSSZ>`, never the
#     image id: only the exact tag is removed, so an image that was silently
#     retagged keeps its other tags instead of disappearing;
#   * dangling candidate -> its own image id, freshly revalidated first.
# Docker has no atomic "inspect and delete": the gap between the last inspect and
# the rm cannot be closed by this script, and no lock here can cover a concurrent
# compose build/up, a manual retag or a second apply. Operators must therefore
# not run an apply while anything else is deploying, tagging or applying.
#
# An image that gained a tag between planning and deletion is riskier than the
# plan assumed, so revalidation classifies the references it gained exactly like
# the planning pass does: a plain dated tag of a tracked repository does not
# matter (only the candidate's own exact tag is removed, so its siblings are
# untouched), while every reference the plan calls ineligible (a tracked `latest`,
# a hand-made tag of a tracked repository, a tag outside the tracked
# repositories) does block the candidate. A dangling candidate gained every tag,
# so any tag at all blocks it. A revalidation that cannot run (daemon error,
# image vanished before the inspect) is counted as a failure and makes the exit
# status nonzero.
#
# Exit status: 0 when nothing failed (an empty plan and drift skips are
# successes), 1 when enumeration, revalidation execution or deletion failed for
# at least one image, 2 on bad usage or a refused scope/retention override.
# A failing `docker system df` is reported but never fatal.
set -uo pipefail

# fd 3 is the trace channel: it survives the `2>&1` used inside command
# substitutions to capture docker output, so --verbose cannot pollute the plan.
exec 3>&2

PROJECT_LABEL="com.docker.compose.project"
SERVICE_LABEL="com.docker.compose.service"
PROJECT="rma_solucoes"
FIXED_PROJECT="rma_solucoes"
FIXED_KEEP_TAGGED=3
KNOWN_SERVICES=("api" "web")
REPOS=("rma_solucoes-api" "rma_solucoes-web")
SELECTED=()
KEEP_TAGGED="$FIXED_KEEP_TAGGED"
APPLY=0
VERBOSE=0
DF_TIMEOUT=20

usage() {
  cat <<'EOF'
Usage: scripts/prune-disk.sh [--apply] [options]

Reports (and with --apply, deletes) stale RMA images. Nothing outside the exact
compose project label and the tracked repositories is ever touched.

Options:
  --apply              delete the reported images (default: report only)
  --repo NAME          limit to one repository (rma_solucoes-api|rma_solucoes-web)
  --project NAME       must be rma_solucoes; any other value is refused
  --keep-tagged N      must be 3; any other value is refused
  --verbose            echo every docker command before running it
  -h, --help           show this help

Scope and retention are fixed by the approved decision and are not tunable:
the compose project is `rma_solucoes` and retention is `latest` plus the 3
newest `YYYYMMDDTHHMMSSZ` tags per repository. An image holding several tracked
UTC tags is pruned per tag: only the stale exact tag is removed, so its other
tags survive. Other tags, dangling images without the project+service attribution
and every other compose project stay untouched.
EOF
}

note() { printf 'prune-disk: %s\n' "$*"; }
warn() { printf 'prune-disk: %s\n' "$*" >&2; }
die_usage() {
  printf 'prune-disk: %s\n' "$*" >&2
  usage >&2
  exit 2
}

while (($#)); do
  case "$1" in
    --apply) APPLY=1; shift ;;
    --verbose) VERBOSE=1; shift ;;
    -h | --help) usage; exit 0 ;;
    --project)
      [[ $# -ge 2 && -n "$2" ]] || die_usage "--project needs a non-empty value"
      # Fixed scope: refuse anything else instead of silently reading another project.
      [[ "$2" == "$FIXED_PROJECT" ]] || die_usage "--project must be exactly ${FIXED_PROJECT} (got: $2); scope is not configurable"
      PROJECT="$FIXED_PROJECT"
      shift 2
      ;;
    --repo)
      [[ $# -ge 2 && -n "$2" ]] || die_usage "--repo needs a non-empty value"
      repo_found=0
      for known in "${REPOS[@]}"; do
        if [[ "$2" == "$known" ]]; then repo_found=1; fi
      done
      ((repo_found)) || die_usage "--repo must be one of: ${REPOS[*]}"
      already=0
      for selected in "${SELECTED[@]:-}"; do
        if [[ -n "$selected" && "$selected" == "$2" ]]; then already=1; fi
      done
      if ((already == 0)); then SELECTED+=("$2"); fi
      shift 2
      ;;
    --keep-tagged)
      [[ $# -ge 2 && -n "$2" ]] || die_usage "--keep-tagged needs a value"
      # Fixed retention: the approved decision keeps exactly 3 dated tags.
      [[ "$2" == "$FIXED_KEEP_TAGGED" ]] || die_usage "--keep-tagged must be exactly ${FIXED_KEEP_TAGGED} (got: $2); retention is not configurable"
      KEEP_TAGGED="$FIXED_KEEP_TAGGED"
      shift 2
      ;;
    *) die_usage "unknown argument: $1" ;;
  esac
done

if ((${#SELECTED[@]} > 0)); then
  REPOS=("${SELECTED[@]}")
fi
# Belt and braces: nothing below may run against another project or window.
[[ "$PROJECT" == "$FIXED_PROJECT" ]] || die_usage "project must be exactly ${FIXED_PROJECT}; scope is not configurable"
[[ "$KEEP_TAGGED" == "$FIXED_KEEP_TAGGED" ]] || die_usage "retention must be exactly ${FIXED_KEEP_TAGGED} tags; retention is not configurable"

command -v docker >/dev/null 2>&1 || { warn "docker CLI not found on PATH"; exit 1; }
command -v jq >/dev/null 2>&1 || { warn "jq not found on PATH (required to parse image metadata)"; exit 1; }

# The command trace must not disturb the plan. Every docker call is captured with
# `$(docker_cmd ... 2>&1)`, so a trace written to stdout would land inside the
# captured output and a trace written to stderr would be captured by that `2>&1`
# as well -- both corrupt image metadata parsing and change the plan. The trace
# therefore goes to fd 3, duplicated from the script's stderr before any capture.
# Result: --verbose is observation-only (identical plan, identical exit status),
# and callers that merge stdout+stderr still see the trace exactly once.
docker_cmd() {
  if ((VERBOSE)); then printf '+ docker %s\n' "$*" >&3; fi
  docker "$@"
}

with_timeout() {
  if command -v timeout >/dev/null 2>&1; then
    timeout "$DF_TIMEOUT" "$@"
  else
    "$@"
  fi
}

trim() {
  local value="$1"
  value="${value#"${value%%[![:space:]]*}"}"
  value="${value%"${value##*[![:space:]]}"}"
  printf '%s' "$value"
}

is_tracked_repo() {
  local candidate="$1" repo
  for repo in "${REPOS[@]}"; do
    if [[ "$candidate" == "$repo" ]]; then return 0; fi
  done
  return 1
}

repo_for_service() {
  local service="$1" known
  for known in "${KNOWN_SERVICES[@]}"; do
    if [[ "$service" == "$known" ]]; then
      printf '%s-%s' "$PROJECT" "$service"
      return 0
    fi
  done
  return 1
}

label_value() {
  local labels_json="$1" key="$2" value
  [[ -n "$labels_json" ]] || return 1
  value="$(jq -r --arg k "$key" 'if type == "object" then (.[$k] // "") else "" end' <<<"$labels_json" 2>/dev/null)" || return 1
  [[ -n "$value" ]] || return 1
  printf '%s' "$value"
}

# ---------------------------------------------------------------------------
# Host-wide disk snapshot. Informational only: a failure cannot fail this run.
report_disk() {
  local out
  if ((VERBOSE)); then printf '+ docker system df\n' >&3; fi
  if out="$(with_timeout docker system df 2>&1)"; then
    printf 'prune-disk: host-wide disk usage (docker system df; not RMA-specific)\n'
    while IFS= read -r line; do printf '  %s\n' "$line"; done <<<"$out"
  else
    warn "docker system df failed; host-wide totals unknown, continuing: $(tr '\n' ' ' <<<"$out")"
  fi
}

report_disk

# ---------------------------------------------------------------------------
# Enumerate every image that carries the exact project label. Anything without
# this label is out of scope and is never even inspected.
listing="$(docker_cmd image ls -q --filter "label=${PROJECT_LABEL}=${PROJECT}" 2>&1)"
listing_status=$?
if ((listing_status != 0)); then
  warn "could not list images for ${PROJECT_LABEL}=${PROJECT}: $(tr '\n' ' ' <<<"$listing")"
  exit 1
fi

LABELED=()
# Docker can list one row per tag for the same image ID.
declare -A SEEN_IMAGE_IDS=()
while IFS= read -r line; do
  line="$(trim "$line")"
  [[ -n "$line" ]] || continue
  [[ -z "${SEEN_IMAGE_IDS[$line]+seen}" ]] || continue
  SEEN_IMAGE_IDS[$line]=1
  LABELED+=("$line")
done <<<"$listing"

ALL_DANGLING=-1
if all_dangling="$(docker_cmd image ls -q --filter 'dangling=true' 2>&1)"; then
  ALL_DANGLING=0
  while IFS= read -r line; do
    [[ -n "$(trim "$line")" ]] && ALL_DANGLING=$((ALL_DANGLING + 1))
  done <<<"$all_dangling"
else
  warn "could not count all dangling images (informational only): $(tr '\n' ' ' <<<"$all_dangling")"
fi

if ((${#LABELED[@]} == 0)); then
  note "no attributed dangling images for ${PROJECT_LABEL}=${PROJECT}; nothing to do"
  note "no tagged images for the tracked repositories (${REPOS[*]})"
  if ((ALL_DANGLING > 0)); then
    note "${ALL_DANGLING} dangling image(s) without this project label were left untouched (not attributed)"
  fi
  exit 0
fi

# ---------------------------------------------------------------------------
# Inspect one image at a time: one uninspectable image must not hide the rest,
# and every failure stays attributable to the image id it belongs to. The call is
# never made with an empty argument list.
INSPECT_FMT=$'{{.Id}}\t{{.Created}}\t{{.RepoTags}}\t{{json .Config.Labels}}'
inspect_out=""
enumeration_failures=0
for candidate_id in "${LABELED[@]}"; do
  if record="$(docker_cmd image inspect --format "$INSPECT_FMT" "$candidate_id" 2>&1)"; then
    inspect_out+="$record"$'\n'
  else
    warn "could not inspect ${candidate_id}: $(tr '\n' ' ' <<<"$record")"
    enumeration_failures=$((enumeration_failures + 1))
  fi
done
if ((enumeration_failures > 0)); then
  warn "enumeration failed for ${enumeration_failures} of ${#LABELED[@]} attributed image(s); the rest is planned normally and the exit status will be nonzero"
fi

declare -A LATEST_ID=()
declare -A LATEST_CREATED=()
declare -A DATED=()
declare -A DANGLING=()
# Images that a rolling `latest` tag points at: reported, never deleted.
declare -A PINNED=()

while IFS= read -r record; do
  [[ -n "$record" ]] || continue
  id="$(trim "$(cut -f1 <<<"$record")")"
  created="$(trim "$(cut -f2 <<<"$record")")"
  tags_raw="$(cut -f3 <<<"$record")"
  labels_json="$(cut -f4 <<<"$record")"
  [[ -n "$id" ]] || continue

  # Re-confirm attribution from the image metadata itself, not from the filter.
  if [[ "$(label_value "$labels_json" "$PROJECT_LABEL" || true)" != "$PROJECT" ]]; then
    note "untouched ${id}: ${PROJECT_LABEL} label does not equal ${PROJECT}"
    continue
  fi

  tags_raw="${tags_raw#[}"
  tags_raw="${tags_raw%]}"
  tags_raw="${tags_raw// /,}"

  record_tags=()
  if [[ -n "$(trim "$tags_raw")" ]]; then
    IFS=',' read -r -a record_tags <<<"$tags_raw"
  fi

  tagged=0
  ineligible=0
  dated_here=()
  for tag in "${record_tags[@]}"; do
    tag="$(trim "$tag")"
    [[ -n "$tag" && "$tag" != "<none>" && "$tag" == *:* ]] || continue
    tagged=1
    repo="${tag%:*}"
    name="${tag##*:}"
    if ! is_tracked_repo "$repo"; then
      ineligible=1
      continue
    fi
    if [[ "$name" == "latest" ]]; then
      # The rolling tag must keep working, so its image is never deleted.
      LATEST_ID[$repo]="$id"
      LATEST_CREATED[$repo]="$created"
      PINNED[$id]="$repo:latest"
    elif [[ "$name" =~ ^[0-9]{8}T[0-9]{6}Z$ ]]; then
      dated_here+=("$repo"$'\t'"$created"$'\t'"$tag")
    else
      # Unknown/hand-made tag on a tracked repository: leave the image alone.
      ineligible=1
    fi
  done

  if ((tagged == 0)); then
    service="$(label_value "$labels_json" "$SERVICE_LABEL" || true)"
    if repo="$(repo_for_service "$service")" && is_tracked_repo "$repo"; then
      DANGLING[$id]="$created"$'\t'"$repo"$'\t'"dangling"
    else
      note "untouched ${id}: dangling image has no attributable ${SERVICE_LABEL} (api|web)"
    fi
  elif ((ineligible == 1)); then
    note "untouched ${id}: tag(s) outside the tracked repositories or not UTC (${tags_raw})"
  else
    for entry in "${dated_here[@]}"; do
      IFS=$'\t' read -r repo created_here tag_here <<<"$entry"
      DATED[$repo]+="$created_here"$'\t'"$tag_here"$'\t'"$id"$'\n'
    done
  fi
done <<<"$inspect_out"

if ((${#DANGLING[@]} > 0)); then
  note "${#DANGLING[@]} attributed dangling image(s) from ${PROJECT_LABEL}=${PROJECT} are eligible for deletion"
fi
if ((ALL_DANGLING > ${#DANGLING[@]})); then
  note "$((ALL_DANGLING - ${#DANGLING[@]})) dangling image(s) without this project+service attribution were left untouched (not attributed)"
fi

# ---------------------------------------------------------------------------
# Plan: per repository keep latest + the N newest UTC tags, delete the rest.
declare -a CANDIDATE_NAMES=()
declare -a CANDIDATE_IDS=()
declare -a CANDIDATE_KIND=()

for repo in "${REPOS[@]}"; do
  if [[ -z "${LATEST_ID[$repo]:-}" ]]; then
    warn "no image tagged ${repo}:latest in ${PROJECT_LABEL}=${PROJECT}; skipping ${repo} (run deploy first)"
    continue
  fi
  note "keep   ${repo}:latest  ${LATEST_ID[$repo]}  (created ${LATEST_CREATED[$repo]})"

  dated="${DATED[$repo]:-}"
  if [[ -z "$dated" ]]; then
    note "keep   no UTC-tagged image for ${repo} yet; nothing to retire there"
    continue
  fi

  # Ordered by the UTC timestamp embedded in the tag, newest first: that date is
  # the deploy date, while .Created is the build date and can differ (retag).
  index=-1
  while IFS=$'\t' read -r created tag id; do
    [[ -n "$tag" ]] || continue
    index=$((index + 1))
    if ((index < KEEP_TAGGED)); then
      note "keep   ${tag}  ${id}  (created ${created})"
      continue
    fi
    if [[ -n "${PINNED[$id]:-}" ]]; then
      note "keep   ${tag}  ${id}  (outside the window, but ${PINNED[$id]} still points at it)"
      continue
    fi
    note "delete ${tag}  ${id}  (created ${created})"
    CANDIDATE_NAMES+=("$tag")
    CANDIDATE_IDS+=("$id")
    CANDIDATE_KIND+=("tagged")
  done < <(printf '%s' "$dated" | sort -t $'\t' -k2,2 -r)
done

for id in "${!DANGLING[@]}"; do
  IFS=$'\t' read -r created repo _ <<<"${DANGLING[$id]}"
  note "delete ${repo}:dangling  ${id}  (created ${created})"
  CANDIDATE_NAMES+=("${repo}:dangling")
  CANDIDATE_IDS+=("$id")
  CANDIDATE_KIND+=("dangling")
done

# ---------------------------------------------------------------------------
if ((${#CANDIDATE_NAMES[@]} == 0)); then
  note "no qualifying images to delete (kept latest + ${KEEP_TAGGED} newest UTC tags per repo); untagged unattributed and unknown tags untouched"
  if ((enumeration_failures > 0)); then
    exit 1
  fi
  exit 0
fi

if ((APPLY == 0)); then
  note "report only: ${#CANDIDATE_NAMES[@]} image(s) would be deleted; re-run with --apply to delete them"
  if ((enumeration_failures > 0)); then
    warn "enumeration failed for ${enumeration_failures} image(s); the report above is incomplete"
    exit 1
  fi
  exit 0
fi

note "applying: deleting ${#CANDIDATE_NAMES[@]} image(s) one by one, after revalidation"
deleted=0
failed=0
skipped=0
for position in "${!CANDIDATE_NAMES[@]}"; do
  name="${CANDIDATE_NAMES[$position]}"
  id="${CANDIDATE_IDS[$position]}"
  kind="${CANDIDATE_KIND[$position]}"

  if [[ -n "${PINNED[$id]:-}" ]]; then
    warn "skip ${name} ${id}: ${PINNED[$id]} still points at it"
    skipped=$((skipped + 1))
    continue
  fi

  # Defensive: an image that any tracked `latest` tag resolves to is never a
  # deletion target, whatever its other tags looked like when the plan was made.
  for tracked_repo in "${REPOS[@]}"; do
    if [[ "${LATEST_ID[$tracked_repo]:-}" == "$id" ]]; then
      warn "skip ${name} ${id}: ${tracked_repo}:latest resolves to it"
      skipped=$((skipped + 1))
      continue 2
    fi
  done

  # The revalidation reference mirrors the deletion reference: a tagged candidate
  # is re-read through its exact tag (so a re-pointed tag is caught), a dangling
  # candidate through its own id.
  if [[ "$kind" == "tagged" ]]; then
    revalidate_ref="$name"
  else
    revalidate_ref="$id"
  fi

  # Revalidation is mandatory: an inspect that cannot be executed is a failure
  # (nonzero exit), never a silent skip, because the decision would be unchecked.
  if ! revalidate_out="$(docker_cmd image inspect --format "$INSPECT_FMT" "$revalidate_ref" 2>&1)"; then
    warn "revalidation failed for ${name} ${id}; not deleting it: $(tr '\n' ' ' <<<"$revalidate_out")"
    failed=$((failed + 1))
    continue
  fi

  revalidated_id="$(trim "$(cut -f1 <<<"$revalidate_out")")"
  if [[ "$revalidated_id" != "$id" && "sha256:${id#sha256:}" != "$revalidated_id" && "$id" != "sha256:${revalidated_id#sha256:}" ]]; then
    if [[ "$kind" == "tagged" ]]; then
      # The exact tag now resolves to another image: legitimate drift, skip.
      warn "skip ${name} ${id}: no longer matches (tag re-pointed to ${revalidated_id})"
      skipped=$((skipped + 1))
      continue
    fi
    warn "revalidation failed for ${name} ${id}: daemon returned ${revalidated_id}"
    failed=$((failed + 1))
    continue
  fi

  current_labels="$(cut -f4 <<<"$revalidate_out")"
  if [[ "$(label_value "$current_labels" "$PROJECT_LABEL" || true)" != "$PROJECT" ]]; then
    warn "skip ${name} ${id}: no longer matches (${PROJECT_LABEL} label changed)"
    skipped=$((skipped + 1))
    continue
  fi

  current_tags_raw="$(cut -f3 <<<"$revalidate_out")"
  current_tags_raw="${current_tags_raw#[}"
  current_tags_raw="${current_tags_raw%]}"
  current_tags_raw="${current_tags_raw// /,}"
  current_count=0
  still_expected=0
  protected_ref=""
  current_list=()
  if [[ -n "$(trim "$current_tags_raw")" ]]; then
    IFS=',' read -r -a current_list <<<"$current_tags_raw"
    for current_tag in "${current_list[@]}"; do
      current_tag="$(trim "$current_tag")"
      [[ -n "$current_tag" && "$current_tag" != "<none>" ]] || continue
      current_count=$((current_count + 1))
      if [[ "$current_tag" == "$name" ]]; then
        still_expected=1
        continue
      fi
      # Another reference on the same image, classified exactly like the planning
      # pass. Removing this candidate by name deletes only its own tag, so a plain
      # dated tag of a tracked repository elsewhere on the image does not block it;
      # every reference the planning pass calls ineligible does.
      current_repo="${current_tag%:*}"
      current_tag_name="${current_tag##*:}"
      if is_tracked_repo "$current_repo"; then
        if [[ "$current_tag_name" == "latest" ]]; then
          protected_ref="${current_tag} now points at it"
          break
        fi
        [[ "$current_tag_name" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] && continue
      fi
      protected_ref="image also carries ${current_tag}"
      break
    done
  fi

  if [[ "$kind" == "dangling" ]]; then
    if ((current_count != 0)); then
      warn "skip ${name} ${id}: no longer matches (image gained a tag: ${current_tags_raw})"
      skipped=$((skipped + 1))
      continue
    fi
  else
    if ((still_expected == 0)); then
      warn "skip ${name} ${id}: no longer matches (tag disappeared before deletion)"
      skipped=$((skipped + 1))
      continue
    fi
    if [[ -n "$protected_ref" ]]; then
      warn "skip ${name} ${id}: no longer matches (${protected_ref})"
      skipped=$((skipped + 1))
      continue
    fi
  fi

  # Tagged candidates are removed by their exact tag, never by image id, so a
  # concurrently added tag survives; dangling candidates, which have no tag, are
  # removed by the id that was just revalidated.
  if [[ "$kind" == "tagged" ]]; then
    delete_ref="$name"
  else
    delete_ref="$id"
  fi

  if rm_out="$(docker_cmd image rm "$delete_ref" 2>&1)"; then
    note "deleted ${name} ${id}"
    deleted=$((deleted + 1))
  else
    warn "delete failed for ${name} ${id}: $(tr '\n' ' ' <<<"$rm_out")"
    failed=$((failed + 1))
  fi
done

note "summary: deleted=${deleted} skipped=${skipped} failed=${failed} enumeration_failures=${enumeration_failures}"
if ((failed > 0 || enumeration_failures > 0)); then
  exit 1
fi
exit 0
