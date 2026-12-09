# Docker image retention (RMA stack)

How the RMA stack records what it deployed, how it reclaims disk without touching
anything it does not own, and how to roll back the container stack with the exact
compose commands.

Scope boundary: everything here is host-side operation. The only supported entry
points are `scripts/deploy.sh` and `scripts/prune-disk.sh`. No other script,
cron job or CI workflow in this repository deletes images.

## What exists today

| Image repository | Source | Rolling tag | Immutable tags |
|------------------|--------|-------------|----------------|
| `rma_solucoes-api` | `docker compose build` (`docker/Dockerfile.api`) | `latest` | `YYYYMMDDTHHMMSSZ` (UTC) |
| `rma_solucoes-web` | `docker compose build` (`docker/Dockerfile.web`) | `latest` | `YYYYMMDDTHHMMSSZ` (UTC) |

Compose builds these because the project directory name is `RMA_Solucoes`, which
compose normalises to the project name `rma_solucoes`; the image name is
`<project>-<service>`. Images built here carry
`com.docker.compose.project=rma_solucoes`.

Verified on the host (2026-10, before any deletion was enabled): both live
`latest` images carry `com.docker.compose.project=rma_solucoes`, and that label
query listed only those two images. Host-wide `docker system df` reported images
30.34 GB (25.93 GB reclaimable) and build cache 18.78 GB (16.41 GB reclaimable).
Those are host totals, **not** an estimate of how much RMA can reclaim.

## Deploy: tag what was shipped

`scripts/deploy.sh` pins compose to the project `rma_solucoes` on every compose
call (`docker compose --project-name rma_solucoes ...`), builds, runs `up -d`,
waits for both containers to become healthy, and only then records the images.
Pinning matters because compose would otherwise derive the project name from the
checkout directory, which changes image names, labels and volume names if the
repository is moved or copied — and the tags would then point at repositories
compose never built. A conflicting `RMA_COMPOSE_PROJECT` or
`COMPOSE_PROJECT_NAME` in the environment makes the script fail before any
`docker` command runs.

```sh
scripts/deploy.sh              # local stack; reads ~/.config/rma-solucoes/api.env
RMA_EDGE=1 scripts/deploy.sh   # also applies docker-compose.edge.yml
RMA_DRY_RUN=1 scripts/deploy.sh  # print every command, including tags and the report
```

What the real run does after a healthy deploy (S4):

1. `docker image tag rma_solucoes-api:latest rma_solucoes-api:YYYYMMDDTHHMMSSZ`
2. `docker image tag rma_solucoes-web:latest rma_solucoes-web:YYYYMMDDTHHMMSSZ`
3. `scripts/prune-disk.sh --project rma_solucoes` (report only, never `--apply`)

Both tagged images share a single UTC timestamp per deploy, and both tag
attempts always run. A tag failure is printed with the service, the target tag
and the daemon message, and the script then **exits nonzero**: the tag is the
rollback point, so losing it is a real failure even though the stack is already
running and healthy. Nothing is rolled back automatically — the last line states
explicitly that the services are healthy but this deploy has no usable rollback
tag, and the operator decides what to do (re-run the deploy, or tag manually).

The deploy bounds the entire retention report (including image listing and
inspection) to 30 seconds by default, plus at most 2 seconds before a forced
stop. Set `RMA_REPORT_TIMEOUT` to a positive integer from 1 to 999 seconds to
change the deadline. If `timeout` is unavailable or that setting is invalid,
the deploy skips the report and warns.

The report's combined output goes to a private `mktemp` file (mode `600`, under
`$TMPDIR` or `/tmp`), never to a capture pipe owned by the deploy. `timeout(1)`
bounds only the process group it started, so a descendant of the Docker CLI that
ignores `SIGTERM` can outlive it; a capture pipe would then keep the deploy
blocked until that orphan exited, stretching the deploy far past the deadline.
The deploy reads the file after the bounded command and removes it on every exit
path, including a later tag failure. If that file cannot be created, the report
is skipped with a warning and the deploy continues. On a timeout the partial
report is not printed; the deploy reports the timeout instead.

Reports never fail the deploy: the retention report and a failing
`docker system df` are printed and their failure is reported, but they do not
change the exit status.

`RMA_DRY_RUN=1` keeps the old semantics: nothing is executed, and the tag and
report commands are printed with the same shape as the real run.

## Retention: what `scripts/prune-disk.sh` may delete

```sh
scripts/prune-disk.sh                        # report only (default)
scripts/prune-disk.sh --apply                 # delete exactly what the report listed
scripts/prune-disk.sh --repo rma_solucoes-api # limit to one repository
scripts/prune-disk.sh --verbose               # trace Docker commands on stderr

scripts/prune-disk.sh --project rma_solucoes  # accepted, but only this value
scripts/prune-disk.sh --keep-tagged 3         # accepted, but only this value
scripts/prune-disk.sh --project otro          # refused with exit 2, no docker call
scripts/prune-disk.sh --keep-tagged 5         # refused with exit 2, no docker call
```

Scope and retention are **fixed by the approved decision**, not tunable options.
`--project` and `--keep-tagged` exist only so a caller can state the approved
values explicitly; anything else (another compose project, a wider or narrower
retention window) is refused with exit status `2` *before* the first `docker`
command runs, so a typo cannot widen the delete surface.

Rules, all enforced in the script and covered by `scripts/test-prune-disk.sh`:

- **Exact repositories only**: `rma_solucoes-api` and `rma_solucoes-web`. Any other
  tag on an image (other project, other tool, a hand-made tag) makes that image
  ineligible and it is printed as untouched.
- **Retain `latest` plus the 3 newest UTC tags per repository.** `latest` is never a
  candidate, even when it is the oldest image, and an image any `latest` tag still
  points at is reported as kept (`outside the window, but rma_solucoes-api:latest
  still points at it`) instead of deleted. The UTC tags are ordered by the UTC
  date embedded in the tag itself, which is the deploy date; `.Created` is the
  build date and can differ after a retag. `latest` is only a pointer to the newest
  deployed image and is refreshed by the next deploy.
- **Tags outside the scheme keep the image.** A hand-made tag, a tag from another
  repository or a tag that is not `YYYYMMDDTHHMMSSZ` on a tracked repository makes
  the image ineligible and it is printed as untouched. That is an image-level
  protection: while the image holds such a tag, **none** of its tags is a
  deletion candidate, including a stale dated tag that would otherwise fall
  outside the window. The same applies to an image a tracked `latest` points at.
  Widening retention by retagging is therefore always safe.
- **One image may hold several tracked dated tags.** When an image carries only
  dated tags of a tracked repository (two deploys can reuse the same build, e.g.
  a retag plus `up -d`), it stays in scope: each stale dated tag is removed by its
  own exact tag while the retained sibling dated tags survive untouched. Before
  this rule, revalidation refused every such candidate and the plan could never
  be applied.
- **Dangling images need explicit attribution.** An image with no tag at all is
  eligible only when it carries `com.docker.compose.project=rma_solucoes` *and*
  `com.docker.compose.service=api|web`. A dangling image without that service label
  cannot be attributed to a repository, so it is left untouched and reported.
- **Deletion decisions use the exact tag**, never a prefix or suffix match: only
  `<repo>:latest` and `<repo>:YYYYMMDDTHHMMSSZ` are recognised, so
  `rma_solucoes-apix:...`, `rma_solucoes-api:...-extra`, a bare timestamp or a
  malformed date never become candidates.
- **Enumerate, print, revalidate, then delete one by one.** Every candidate is
  printed with its name (`rma_solucoes-api:20260102T000000Z`, or
  `rma_solucoes-api:dangling`), image id and creation date. Images are inspected
  one at a time, so one unreadable image is named and counted instead of hiding
  the rest.
- **The deletion reference matches the candidate kind.** A dated candidate is
  deleted with `docker image rm rma_solucoes-api:20260102T000000Z` — its **exact
  tag**, never its image id — so if that image was retagged between plan and
  delete, only the one stale tag disappears and the image keeps its newer tags.
  A dangling candidate has no tag, so it is deleted by its **own image id**,
  freshly revalidated first.
- **Revalidation mirrors the deletion reference.** A tagged candidate is
  re-inspected through its exact tag immediately before deletion: if the tag now
  resolves to another image it is reported as `tag re-pointed to …` and skipped,
  and if the tag is gone it is reported as `tag disappeared before deletion`.
  Because only that exact tag is removed, another tracked dated tag appearing on
  the same image between plan and delete does not block it (its own tag is
  unaffected), but every reference the plan calls ineligible still does: a
  tracked `latest` that now points at the image is reported as `<repo>:latest now
  points at it`, and a hand-made or foreign tag as `image also carries <tag>` —
  both skipped. A dangling candidate is re-inspected by id and skipped if it
  gained **any** tag (the id-addressed removal would take all of them) or lost
  the project/`service` attribution. Legitimate drift is a skip (exit `0`).
  If the revalidation itself cannot be executed (daemon error, timeout), the
  candidate is **counted as failed** and the exit status becomes `1` — an
  unverified decision is never treated as a harmless skip.
- **Not atomic: never run an apply alongside any other image operation.** Docker
  has no inspect-and-delete transaction, so a gap always remains between the last
  inspect and the `rm`. Deletion by exact tag narrows that gap for tagged images
  but cannot close it. An operator must never run `--apply` while a deploy,
  another apply, or any manual retagging/`docker image rm` is happening on the
  same host — see "No concurrency" below.
- **No cross-project deletion.** Candidates come from the exact project label,
  and the label is re-read from each image's metadata before it is planned and
  again before it is deleted. An image of another compose project is never
  deleted, even when it carries an identically named repository/tag, and images
  pointed at by any `latest` tag of a tracked repository are never candidates
  (they would otherwise be "dangling" after their tag was removed).
- **No force, no daemon-wide, no builder cache.** Only `docker image rm <exact tag>`
  (dated candidate) or `docker image rm <id>` (dangling candidate) without
  `--force` is used, so the daemon still refuses an image in use by a running
  container. `docker system prune`, `docker builder prune`, `docker image prune`,
  `docker volume prune` and `docker container prune` are never invoked, and the
  shared build cache is out of scope for this project (it is shared host state, not
  RMA state).
- **Empty argument lists are refused.** The script never calls `docker image
  inspect`/`docker image rm` with zero image ids.
- **Exit status**: `0` when nothing failed (an empty plan and drift skips are
  successes), `1` when enumeration, revalidation **execution** or deletion failed
  for at least one image, `2` on bad usage or a refused override.

Recommended order on the host: run the report, read the printed list, then re-run
with `--apply` in the same session. Keep the host quiet while it runs: no deploy
and no manual retagging until the apply finishes.

## No concurrency: the apply run is exclusive by operator discipline

**Docker has no atomic "inspect and delete".** `prune-disk.sh --apply` re-inspects
each candidate immediately before deleting it, but a gap always remains between
that last inspect and the `docker image rm`. Nothing in these scripts closes it:

- `scripts/deploy.sh` runs `compose build`, `compose up -d`, health checks and the
  UTC tagging; a deploy that starts mid-apply can therefore retag or replace the
  very images being considered;
- a manual `docker image rm`, `docker tag` or `docker compose up` in another
  shell is equally invisible to the apply run.

There is deliberately **no lock**. A shared lock around only part of one side
(the retention *report*, not build/up/tag) would look like coordination without
providing it, and a fixed writable path under `/tmp` adds a host-level artifact
for no real guarantee. Instead the rule is explicit and absolute:

> Never run `scripts/prune-disk.sh --apply` while a deploy, another apply, or any
> manual retagging/`docker image rm` is in progress on the same host. Run it in a
> quiet window: report first, read the list, then apply, with nothing else
> touching the RMA images.

The script still fails safe under drift: a candidate whose exact tag moved to
another image, whose tag disappeared, whose image gained a protected reference (a
`latest` pointer or a hand-made/foreign tag), or that is a dangling candidate that
gained any tag at revalidation is skipped and reported, and only the exact tag
(never the image id) is removed for dated candidates. That narrows the damage of
an accidental concurrent retag; it does not make concurrency safe.

## Verification before enabling deletion

```sh
# 1. Which images does the exact project label select? Expect only RMA images.
docker image ls --filter label=com.docker.compose.project=rma_solucoes

# 2. Simulate: prints keep/delete decisions and touches nothing.
scripts/prune-disk.sh

# 3. Only after reviewing step 2.
scripts/prune-disk.sh --apply
```

`scripts/test-prune-disk.sh` runs the whole behaviour suite against a fake
`docker` CLI on `PATH` (it needs `bash` and `jq`, never touches the daemon):

```sh
bash scripts/test-prune-disk.sh
```

## Rollback with compose

Rollback of the image *record* is a retag plus a recreate; rollback of the
*containers* is a compose operation. The stack has no `image:` keys, so
`docker compose up -d <svc>` rebuilds from the current working tree — roll back
the code (git) and let compose rebuild.

Pick the previous immutable tags (newest first, excluding the one that failed):

```sh
docker image ls rma_solucoes-api --format '{{.Tag}}\t{{.CreatedAt}}' | sort -r | head
docker image ls rma_solucoes-web --format '{{.Tag}}\t{{.CreatedAt}}' | sort -r | head
```

Retag and recreate (S4's documented form), for each service being rolled back:

```sh
# Promote the previous known-good image back to latest, then recreate that service.
docker tag rma_solucoes-api:20260102T000000Z rma_solucoes-api:latest
docker tag rma_solucoes-web:20260102T000000Z rma_solucoes-web:latest
docker compose --project-name rma_solucoes --env-file ~/.config/rma-solucoes/api.env -f docker-compose.yml up -d api web
```

**Important**: `docker compose up -d` without `--no-build` rebuilds the image from
the local source when the build context changed, which would discard the retag.
If the working tree still contains the bad change, roll back the code first
(`git checkout <good-commit> -- .` on the checked-out branch, or check out the
good commit) and then recreate. To recreate containers from the *retagged* image
without rebuilding, use:

```sh
docker compose --project-name rma_solucoes --env-file ~/.config/rma-solucoes/api.env -f docker-compose.yml up -d --no-build api web
docker image ls rma_solucoes-api --format '{{.Tag}}\t{{.ID}}' | head -3   # confirm latest -> previous id
```

Service-specific rollback (only one container):

```sh
docker compose --project-name rma_solucoes --env-file ~/.config/rma-solucoes/api.env -f docker-compose.yml up -d --no-build api
docker compose --project-name rma_solucoes --env-file ~/.config/rma-solucoes/api.env -f docker-compose.yml up -d --no-build web
```

### Config switches that change a rollback command

| Switch | Effect on the rollback command |
|--------|--------------------------------|
| `RMA_EDGE=1` | Deploy used two compose files. Repeat every command above with `-f docker-compose.yml -f docker-compose.edge.yml`, otherwise the recreated `web` container loses the `portafolio_default` network alias `rma-web` and the shared TLS edge returns 502. |
| `RMA_ENV_FILE=<path>` | Deploy read `JWT_SECRET` from another file. Pass the same `--env-file <path>`; without it compose fails on `${JWT_SECRET:?...}`. |
| `RMA_COMPOSE_PROJECT` / `COMPOSE_PROJECT_NAME` | Deploy refuses to run when either is set to anything other than `rma_solucoes`, so a rollback never has to deal with a different project name. Unset them (or set both to exactly `rma_solucoes`) before rolling back. |
| `WEB_BIND` / `WEB_PORT` | Only the host port binding changes; no extra flag needed for the rollback command itself, but exports used in `~/.config/rma-solucoes/api.env` or the shell must be repeated or the port changes on recreate. |
| Different checkout directory | Rollback commands derive the project from the directory name whereas the deploy pins `--project-name rma_solucoes`. Always add `--project-name rma_solucoes` to the rollback commands (or run them from the original directory) so containers, volumes and image labels stay aligned. |
| `docker-compose.yml` edits (e.g. a changed port or volume) | A code rollback reverts the file too; if only the source is reverted, the compose file still describes the new wiring. Revert both, or recreate with `--no-build` to keep the containers as they are. |

Verify the rollback the same way the deploy does:

```sh
docker inspect --format '{{.State.Health.Status}}' rma-solucoes-api rma-solucoes-web
RMA_DRY_RUN=1 scripts/deploy.sh     # shows the commands that the next deploy would run
```

## Refused inputs

Both scripts fail closed; nothing below ever reaches `docker`:

| Input | Result |
|-------|--------|
| `scripts/prune-disk.sh --project <anything but rma_solucoes>` | exit `2`, usage printed |
| `scripts/prune-disk.sh --keep-tagged <anything but 3>` | exit `2`, usage printed |
| `scripts/prune-disk.sh --repo <any other name>` | exit `2`, usage printed (only `rma_solucoes-api` and `rma_solucoes-web` are accepted) |
| `RMA_COMPOSE_PROJECT=<not rma_solucoes> scripts/deploy.sh` | exit `1` before build/up |
| `COMPOSE_PROJECT_NAME=<not rma_solucoes> scripts/deploy.sh` | exit `1` before build/up |

## Boundaries

- The SQLite database and photos live in the `rma-data` volume; no retention step
  touches volumes. A failed deploy still requires restoring the previous database
  backup, as `scripts/deploy.sh` states on health failure.
- Retention never removes `latest`, so the running stack is never left without a
  tagged image to start from.
- Host-wide `docker system df` numbers are informative only; RMA reclamation is
  whatever the printed deletion list contains.
- The scope and the retention window are part of the approved decision: they are
  enforced as constants in `scripts/prune-disk.sh`, not as configurable options.

## Paired inventory pilot (report only)

Run the read-only paired report on the VPS as the normal deployment user:

    python3 -B scripts/report-retention-pairs.py

The report reads the running containers' image IDs, verifies both services are
healthy and belong to the expected project, and checks that they agree on the
Compose files. It prints the running pair separately from historical tags.
Dated API/web tags count as one observed pair only when both sides exist and the
pair of image IDs is distinct. At most three previous distinct pairs are marked
for retention; anything older is listed for review only. Incomplete pairs and
unrecognized tags are not deletion candidates. Historical tags alone do not
prove a successful recovery or even a deployment. Missing data, health, or
changes during the inventory prevent a complete report from being published.

On the **next authorized normal deployment**, setting
`RMA_PAIRED_REPORT=1` enables reports before and after the deployment and an
exclusive lock for the full invocation. The reports are JSON in the deployment
log. It does not automatically add new baseline tags or delete anything. By
default the lock lives at
`~/.local/state/rma-solucoes-retention/deploy.lock`, outside the checkout; all
pilot deployments must use the same operator account and lock. Other scripts
not using this lock, including legacy manual apply, are not serialized. Do not
run manual apply during this pilot. Report failure remains nonfatal to a healthy
deployment. `RMA_DRY_RUN=1` prints the proposed hooks without accessing Docker.

Before enabling deletion as a separate change: rehearse restoring the exact
API/web pair under an isolated Compose project with the effective production
overlays and a coordinated SQLite/photos copy. Validate a historical visit,
its linked photo, and a closed monthly PDF total. Never restore an older
production database automatically as part of image rollback.

### Synthetic exact-image rehearsal

From the isolated pilot worktree on the VPS:

    bash scripts/rehearse-rma-rollback.sh "$HOME/worktrees/RMA_Solucoes-retention-baseline.json"

The runner uses the recorded previous pair, current pair, then previous pair
again. It resolves the base and edge configuration with a synthetic JWT,
retains the API storage paths, and replaces the production topology with a
new internal network, unexposed ports and newly created project-scoped volumes.
No production database, photos, secrets, shared edge network, or Docker socket
is mounted in the rehearsal. Each startup uses local exact image IDs checked
before and after Compose runs with neither builds nor pulls.

The fixture creates a synthetic closed monthly PDF, historical visit and photo,
then writes another visit and photo after promotion. The previous images must
read both generations of records on the same synthetic volume after the
rollback, without a database restore. The runner compares SQLite integrity,
foreign keys, photo bytes and the closed PDF total, and removes only its own
lab resources. Passing is evidence for that exact pair and fixture, not
approval to auto-restore live data or delete images.

The VPS rehearsal on 2026-12-08 UTC passed for the sequence
20261208T143250Z → 20261208T143419Z → 20261208T143250Z.
Both visits and downloaded photo digests survived on the same volume,
SQLite integrity and foreign keys checked clean, and the closed PDF
preserved its synthetic total of BRL 1435.00. A same-column repeat upload
was rejected on the current pair. Production container identities, image IDs,
startup timestamps and health matched before and after; no real RMA data was
read or used. The lab was removed. Automated deletion remains disabled.
