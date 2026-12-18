# Informe de archivo — Archivo ODD de Central Noturna

## Qué se archiva

El conocimiento completo del proyecto Central Noturna a 18/12/2026, en el propio repositorio:

- 8 fichas ODD en `odd/tasks/central-noturna-*.md`.
- 5 especificaciones canónicas en `openspec/specs/central-noturna-*/spec.md`.
- Este paquete en `openspec/changes/archive/2026-12-18-central-noturna-project-archive/`, con copia de las 5 specs.

## Entrega

- **Rama:** `docs/odd-central-noturna-archive`, desde `origin/main` = `192ee9e`, en el worktree `~/worktrees/RMA_odd-archive` de la VPS.
- **Pull request:** se anota al crearlo (número, head, CI). Por decisión de la tarea, el PR queda **sin merge y sin despliegue**, como el PR #47.
- **Producción:** no tocada por este cambio. El checkout principal de la VPS conserva intactas las modificaciones ajenas en `design/system.html` y `design/system.md`.

## Cómo debe mantenerse

- Cada remediación futura que cambie una regla debe actualizar la ficha temática y, si cambia un requisito, la spec de su capacidad, en el mismo PR.
- Al cerrarse una decisión de `central-noturna-open-decisions.md`, se mueve su contenido a la ficha temática correspondiente.
- Las cifras de producción de estas fichas son una foto del 18/12/2026; quien las cite después debe re-verificarlas contra producción.
