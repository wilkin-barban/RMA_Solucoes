# RMA Docker retention
Keep this separate from the QA changes. Verify on a fake Docker CLI before running a real dry run; do not deploy or delete host images in this work unit.

## Specs
- S1: «confirmo» — approval of the immediately preceding scoped proposal: «primero verificaría en el host que `com.docker.compose.project=rma_solucoes` identifica solo las imágenes esperadas y correría la simulación antes de habilitar cualquier borrado. Las imágenes sin atribución quedarían intactas.»
- S2: «El caché del builder es distinto: la poda por antigüedad afecta al builder compartido, no solo a RMA. La dejaría fuera de la poda del proyecto.»
- S3: «conservar `latest` (nunca se toca) y las 3 etiquetas más nuevas por servicio por fecha»; «`--apply` para borrar; sin él sólo informa»; «un fallo de `docker system df` o del prune no puede abortar el deploy»; «cada borrado se imprime con nombre».
- S4: «después de `up -d` y del health check: `docker tag rma_solucoes-<svc>:latest rma_solucoes-<svc>:<fecha UTC>`»; «`docker tag <repo>:<fecha> <repo>:latest` + `docker compose up -d <svc>`».

## Tasks
- T1 | S1–S4 | Implement deploy tags and scoped disk maintenance with tests/docs | published in `f35c74f` / `afef668`; no deploy or apply.
- T2 | S1–S3 | Remediate the two informational findings about stale UTC aliases on multi-tag images | `afef668`, 299/299 local and independent, review `review-6387519acce4314c` approved, CI `47862626482` passed.

## Log

- Follow-up request: «Vamos a remediar los Hallazgos no bloqueantes del proveedor» (review `review-58b1c93257270c4b`, informational R3-002 and R4-001; refuted findings are excluded).
- L1: «confirmo».
- L2: Both live `latest` images carry `com.docker.compose.project=rma_solucoes`; the label query listed only those two images. Host-wide `docker system df`: images 30.34 GB (25.93 GB reclaimable), build cache 18.78 GB (16.41 GB reclaimable). These are not estimates of RMA reclamation. No deletion executed.
- L3: Final `bash -n` checks and fake Docker suite passed (181 checks). `scripts/prune-disk.sh` without `--apply` exited 0 on the actual host; both `latest` images were retained, neither repository had dated tags, and no image qualified for removal. No rollback or real deployment was exercised.
- L4: Independent review found dated tags were initially removed by image ID. The follow-up now removes by exact dated tag, using ID only for attributed dangling candidates. Final shell syntax, 220 fake Docker checks, and live report-only simulation passed (zero deletion candidates, exit 0). The operator must serialize apply with deploy, retagging, and other apply runs because Docker inspection and removal are not atomic.
- L5: Native review `review-eda88d753715a440` approved the duplicate-ID fix (`bf76ed8`). The separate verbose/timeout follow-up (`1d7a5fe`, `b013831`) passed 259 fake-Docker checks and native review `review-fa63f18ee8ec7923`. Explicitly empty timeout skips the report with a warning; unset defaults to 30 seconds. No push, deploy, real rollback, or apply.
