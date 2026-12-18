# Diseño — Archivo ODD de Central Noturna

## Formato adoptado

Se replica el formato que Wilkin usa en el repositorio de Trindade, verificado en la VPS el 18/12/2026:

- Fichas en `odd/tasks/*.md` con `# título`, `## Specs` (reglas numeradas `S#`), `## Tasks` (`T#`, con estado) y `## Log` (`L#`, lecciones y hechos).
- Especificaciones OpenSpec en `openspec/specs/<capacidad>/spec.md` con `## Purpose`, `## Requirements` y escenarios `GIVEN/WHEN/THEN`.
- Paquetes de cambio en `openspec/changes/archive/<fecha>-<nombre>/` con `proposal.md`, `design.md`, `exploration.md`, `tasks.md`, `verify-report.md`, `archive-report.md` y `specs/<capacidad>/spec.md`.

RMA ya tenía `odd/tasks/` con 55 fichas de trabajo previas y no tenía `openspec/` propio; el archivo se integra en lo existente y crea `openspec/` por primera vez, sin duplicar ni renombrar fichas previas.

## División en capacidades

| Capacidad | Qué gobierna | Fichas relacionadas |
|---|---|---|
| `central-noturna-foundation` | Superficies, arquitectura, despliegue gobernado, rollback explícito, secretos/auditoría | project-archive, history-architecture-operations |
| `central-noturna-business-rules` | Cálculo, cuota, vigencias/E4, fechamento/factura, radar/mascota, importe sembrado | business-rules |
| `central-noturna-quality-audit` | Pasada viva, series QA, punto permanente de vigencias, veredictos, guía sincronizada | audit-method-history |
| `central-noturna-operations-data-lifecycle` | Borrados con inventario, backup con restauración probada, preservación, producciones externas | data-cleanups-backups, tutorial-videos |
| `central-noturna-android-client` | Espejo Android planificado, conectividad, avisos, sesión, actualización no bloqueante, logging | android-app-plan |

Las specs canónicas formulan requisitos comprobables; las fichas ODD guardan la narrativa, las cifras y la evidencia. Ninguna de las dos capas sustituye a la otra.

## Decisiones de redacción

- **Español** en toda la documentación nueva, como el PR #47; la interfaz pt-BR y la guía del cliente no se tocan.
- **Cada regla con su origen:** las fichas citan el PR, la auditoría o la decisión de Wilkin que la fijó, y el código que la implementa cuando se conoce.
- **Verificado vs. no verificado:** lo no comprobado en vivo se etiqueta como tal (fundido de la mascota, confirmación en teléfono real); no se escribe como hecho.
- **Sin secretos:** la credencial desechable del entorno local de grabación de videos no se reproduce; solo se registra que existe y dónde se usa.
- **Datos externos enlazados, no copiados:** informes, guion, planificación Android, maquetas y videos se referencian por su ruta en el espacio de Wilkin.
- **Estado fechado:** todas las cifras de producción corresponden al 18/12/2026 y se verificaron ese día (ver `verify-report.md`).
