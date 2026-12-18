# Propuesta — Archivo ODD de Central Noturna

## Problema

Central Noturna acumuló entre el 09 y el 18/12/2026 auditorías, remediaciones (PR #33–#55), limpiezas de datos, videos tutoriales y una planificación Android, pero ese conocimiento vivía fuera del repositorio: en informes PDF/Markdown del espacio de documentos de Wilkin, en la memoria de los agentes y en manifiestos de producción. Un agente nuevo que abriera el repo no podía saber qué se desarrolló, por qué, cómo se verificó ni qué quedó abierto.

## Propuesta

Crear en el propio repositorio, siguiendo el formato ODD/OpenSpec que Wilkin ya usa en Trindade:

1. **Ocho fichas ODD** en `odd/tasks/central-noturna-*.md`, autocontenidas, en español, con estructura `# título / ## Specs / ## Tasks / ## Log`:
   - `central-noturna-project-archive.md` — puerta de entrada: estado verdadero, mapa de fichas y reglas de lectura.
   - `central-noturna-history-architecture-operations.md` — producto, módulos, arquitectura, evolución, despliegue y rollback.
   - `central-noturna-business-rules.md` — reglas de negocio verificadas S1–S31 con su origen.
   - `central-noturna-audit-method-history.md` — método de auditoría, punto permanente de vigencias e historia QA 1612→1712J con el papel de cada PR #48–#55.
   - `central-noturna-data-cleanups-backups.md` — limpiezas del 16/12 y 18/12, estándar de backup con restauración probada y estado final del panel.
   - `central-noturna-tutorial-videos.md` — producción externa de videos, fuera del repo por decisión de Wilkin.
   - `central-noturna-android-app-plan.md` — planificación Android cerrada, sin código.
   - `central-noturna-open-decisions.md` — decisiones abiertas y no verificados, para que nadie los cierre en silencio.
2. **Cinco especificaciones canónicas** en `openspec/specs/<capacidad>/spec.md` (foundation, business-rules, quality-audit, operations-data-lifecycle, android-client), en formato Purpose/Requirements/escenarios GIVEN-WHEN-THEN.
3. **Este paquete de cambio archivado** con propuesta, diseño, exploración, tareas, informe de verificación e informe de archivo, incluyendo copia de las cinco specs.

## Alcance y exclusiones

- **Solo documentación.** No se toca código de producto, ni la interfaz pt-BR, ni la guía del cliente, ni producción.
- Entrega en rama y PR, **sin merge y sin despliegue**, como el PR #47 de documentación.
- No se copian al repo videos, audios, credenciales ni datos reales; los artefactos externos se enlazan por ruta y descripción.
- Las afirmaciones se verificaron contra el repositorio y contra producción (contenedores, etiquetas, salud, conteos e integridad) el 18/12/2026 antes de escribirlas.

## Resultado esperado

Cualquier agente que llegue al proyecto puede reconstruir desde el repo: qué es Central Noturna, en qué commit y etiquetas está desplegado, cuáles son sus reglas de dinero y cómo se probaron, cómo se limpia producción sin romperla, dónde están los videos, qué se planeó para Android y qué decisiones siguen siendo de Wilkin.
