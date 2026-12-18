# Tareas — Archivo ODD de Central Noturna

- **T1 — Revisar el formato ODD/OpenSpec de Trindade y el estado previo de RMA.** Hecho: formato confirmado en la VPS; RMA tenía `odd/tasks/` (55 fichas) y no tenía `openspec/`.
- **T2 — Crear un worktree limpio desde `origin/main` (`192ee9e`) sin tocar el checkout principal ni sus modificaciones ajenas.** Hecho: `~/worktrees/RMA_odd-archive`, rama `docs/odd-central-noturna-archive`.
- **T3 — Verificar contra el repo y producción todo lo que se iba a afirmar** (despliegue, etiquetas, conteos, integridad, merges de PR #48–#55, manifiestos de limpieza). Hecho el 18/12/2026; detalle en `verify-report.md`.
- **T4 — Escribir las ocho fichas ODD** en `odd/tasks/central-noturna-*.md`. Hecho.
- **T5 — Escribir las cinco especificaciones canónicas** en `openspec/specs/`. Hecho.
- **T6 — Escribir este paquete de cambio archivado** con copia de las specs. Hecho.
- **T7 — Subir el trabajo al worktree, revisar que el diff es solo documentación, commit y push de la rama.** Pendiente al redactar este paquete; se completa antes de cerrar el PR.
- **T8 — Crear el PR contra `main` sin merge ni despliegue y seguir su CI hasta estado terminal.** Pendiente al redactar este paquete; el resultado se anota en `verify-report.md` y `archive-report.md`.
- **T9 — Informe final a Wilkin** con árbol de archivos, PR/head/CI y confirmación de que no se tocó código de producto ni producción. Pendiente; es la entrega de esta tarea.
