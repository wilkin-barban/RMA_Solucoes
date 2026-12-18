# Exploración — Archivo ODD de Central Noturna

## Qué se revisó antes de escribir

### Formato de referencia (Trindade, en la VPS)

- `~/proyectos/Trindade/odd/tasks/*.md` y `odd/pr/*.md`: fichas con `# título`, `## Specs`, `## Tasks`, `## Log` e identificadores `S#`/`T#`/`L#`.
- `~/proyectos/Trindade/openspec/specs/<capacidad>/spec.md`: `## Purpose`, `## Requirements`, escenarios `GIVEN/WHEN/THEN`.
- `~/proyectos/Trindade/openspec/changes/archive/<fecha>-<nombre>/`: `proposal.md`, `design.md`, `exploration.md`, `tasks.md`, `verify-report.md`, `archive-report.md` y `specs/<capacidad>/spec.md`.

### Estado previo de RMA

- `odd/tasks/` ya existía con 55 fichas al partir de `main 192ee9e`; no existía `openspec/`. Conclusión: integrarse, no duplicar.
- El checkout principal `~/proyectos/RMA_Solucoes` estaba atrasado (detrás de `origin/main`) y con modificaciones ajenas en `design/system.html` y `design/system.md`. Conclusión: trabajar desde un worktree limpio nuevo (`~/worktrees/RMA_odd-archive`, rama `docs/odd-central-noturna-archive` desde `origin/main` = `192ee9e`) y no tocar ese checkout.

### Fuentes de contenido

- Memoria temática del proyecto: `~/memory/topics/rma-central-noturna.md` y `~/memory/topics/rma-qa-history.md`.
- Informes en `~/workspace/user/files/`: auditoría 1712, reauditoría tras PR #51, Post52, Post53 y Post54 (APTO PARA ENTREGA), con sus fuentes Markdown.
- Guion de videos `Guion-Video-Tutorial-RMA.md`, planificación `Planificacion-App-Android-RMA.md`, plan `Plan-Fases-0-1-App-Android-RMA.md` y maquetas `diseno-android-rma/`.
- El propio repositorio: arquitectura de paquetes, `scripts/deploy.sh`, documentos de despliegue/retención y guía.

### Verificación contra producción (18/12/2026)

- Contenedores `rma-solucoes-api` y `rma-solucoes-web` healthy con imágenes `20261218T140741Z`; rollback disponible `20261218T004314Z`; `/api/health` correcto y `/app/` 200.
- Base tras las limpiezas: 2 clientes (Mercado Bom Dia, Padaria Aurora), 2 contratos, 2 vigencias, 4 equipos, 7 lanzamientos, 3 fechamentos, 1 pago, 17 feriados, 1 usuario; integridad `ok`, 0 violaciones FK.
- PR #48–#55 comprobados como MERGED con sus merges: #48 `f3a7d10`, #49 `2675f9a`, #50 `04e3a3d`, #51 `998225f`, #52 `dc58e6c`, #53 `f12b081`, #54 `17994de`, #55 `192ee9e`.
- Manifiestos `cleanup-result.json`/`manifest.json` leídos directamente de los paquetes `pre-qa-cleanup-*` en `/app/data/backups/`.

## Alternativas descartadas

- **Un único documento largo:** ilegible como archivo de proyecto y contrario al formato por fichas de Trindade.
- **Copiar los informes PDF dentro del repo:** duplicaría fuentes que ya viven en el espacio de documentos y envejecerían sin actualizarse; se enlazan.
- **Documentar solo el estado final sin historia:** un agente nuevo repetiría errores ya pagados (p. ej. la regresión de la factura mayor o la puerta E4); la historia QA es parte del conocimiento.
