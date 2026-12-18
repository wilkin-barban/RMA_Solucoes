# Informe de archivo — Archivo ODD de Central Noturna

## Qué se archiva

El conocimiento completo del proyecto Central Noturna a 18/12/2026, en el propio repositorio:

- 8 fichas ODD en `odd/tasks/central-noturna-*.md`.
- 5 especificaciones canónicas en `openspec/specs/central-noturna-*/spec.md`.
- Este paquete en `openspec/changes/archive/2026-12-18-central-noturna-project-archive/`, con copia de las 5 specs.

## Entrega

- **Rama:** `docs/odd-central-noturna-archive`, desde `origin/main` = `192ee9e`, en el worktree `~/worktrees/RMA_odd-archive` de la VPS.
- **Pull request:** PR #56 — https://github.com/wilkin-barban/RMA_Solucoes/pull/56 — head inicial `7f248b6c2245601395d0e1560f52d9a5add761a7`, CI terminal verde (`verify`, `e2e` y `api-upstream` en SUCCESS). Por decisión de la tarea, el PR queda **sin merge y sin despliegue**, como el PR #47. El head final tras anotar este informe es el que muestre el propio PR.
- **Producción:** no tocada por este cambio. El checkout principal de la VPS conserva intactas las modificaciones ajenas en `design/system.html` y `design/system.md`.

## Cómo debe mantenerse

- Cada remediación futura que cambie una regla debe actualizar la ficha temática y, si cambia un requisito, la spec de su capacidad, en el mismo PR.
- Al cerrarse una decisión de `central-noturna-open-decisions.md`, se mueve su contenido a la ficha temática correspondiente.
- Las cifras de producción de estas fichas son una foto del 18/12/2026; quien las cite después debe re-verificarlas contra producción.
