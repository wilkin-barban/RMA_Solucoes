# Central Noturna — archivo vivo del proyecto

Este artefacto es la puerta de entrada para cualquier persona o agente que llegue a **RMA_Solucoes / Central Noturna** sin contexto previo. Resume el estado verdadero al **18/12/2026**, enlaza las fichas detalladas y separa con claridad lo desplegado, lo verificado, lo externo al repositorio, lo planificado y lo pendiente.

> **Regla de lectura:** si una afirmación de esta carpeta contradice el código, una prueba viva posterior o un informe fechado más reciente, manda la evidencia más reciente. Actualiza la ficha afectada en el mismo trabajo que produzca esa evidencia; no dejes el conocimiento solo en una conversación.

## Specs

- **S1 — Punto de partida:** antes de tocar código o producción, leer esta ficha y la ficha temática correspondiente. El índice canónico de la documentación general sigue en `docs/README.md`; esta carpeta `odd/` conserva la historia operativa, las decisiones y la evidencia de cómo se llegó al estado actual.
- **S2 — Formato heredado del proyecto:** las fichas de `odd/tasks/` usan `# título`, `## Specs`, `## Tasks` y `## Log`, con identificadores `S#`, `T#` y `L#`. Las capacidades durables se expresan también en `openspec/specs/<capacidad>/spec.md`, con `## Purpose`, `## Requirements` y escenarios `GIVEN/WHEN/THEN`, siguiendo el patrón ya usado por Wilkin en Trindade.
- **S3 — Idiomas:** la documentación del repositorio se escribe en español. La interfaz del panel y la guía del cliente se mantienen en pt-BR. No se traduce una superficie al cambiar la otra.
- **S4 — Puertas de Wilkin:** informe o plan → rama y PR → CI verde → merge solo con aprobación expresa → despliegue solo con aprobación expresa → verificación en producción. Una aprobación no cubre la puerta siguiente.
- **S5 — Evidencia antes que memoria:** cada hecho importante debe decir dónde se comprobó: código, suite, CI, pasada viva, backup, manifiesto o informe. Lo no comprobado se escribe como **no verificado**, nunca como éxito.

## Estado verdadero al 18/12/2026

| Superficie | Estado verificado |
|---|---|
| Repositorio | `wilkin-barban/RMA_Solucoes`, `main` en `192ee9ea11fca7d4d243bebef8b7f1fa72e664cf` (merge del PR #55). |
| Producción | `https://rmasolucoes.duckdns.org/app/`; contenedores API y web `healthy`; `/api/health` responde `{"status":"ok"}` y `/app/` responde 200. |
| Imágenes desplegadas | API y web con etiqueta `20261218T140741Z`; rollback inmediato identificado en las imágenes `20261218T004314Z` del PR #54. |
| Datos del panel | Exactamente dos clientes: **Mercado Bom Dia** y **Padaria Aurora**. Conteos finales tras la última limpieza: 2 contratos, 2 vigencias, 4 equipos, 7 lanzamientos, 3 fechamentos y 1 pago; integridad SQLite `ok` y 0 violaciones de claves foráneas. |
| Guía del cliente | Guía 2.0 de 26 páginas A4; SHA-256 `d3fcad4cc77daf1062fddfe3ef8d1b6192b553699859814f17c731c1e821793f`, idéntico en el repo, en el contenedor y en el archivo descargado durante la auditoría 1712J. |
| Calidad | La auditoría viva 1712J dio **APTO PARA ENTREGA**. El PR #55 corrigió después el único hallazgo restante de esa pasada y quedó desplegado; su confirmación visual instantánea en el panel sigue anotada como no verificada. |
| Videos tutoriales | Cuatro MP4 terminados y verificados fuera del repo, en la PC Ubuntu de Wilkin. Ver `central-noturna-tutorial-videos.md`. |
| App Android | Planificación y plan de Fases 0–1 aprobados en decisiones, **sin código**. Diseño B «Clara». Ver `central-noturna-android-app-plan.md`. |
| Este archivo ODD | Se entrega en PR de solo documentación, sin merge ni despliegue autorizados en la misma orden. |

## Mapa de fichas

| Ficha | Qué responde |
|---|---|
| `central-noturna-history-architecture-operations.md` | Qué es el producto, cómo está construido, cómo evolucionó, cómo se despliega y cómo se revierte. |
| `central-noturna-business-rules.md` | Qué reglas de dinero, vigencias, fechamento, mascota y radar son hoy verdad y de qué PR o verificación salió cada una. |
| `central-noturna-audit-method-history.md` | Cómo se audita este proyecto y qué ocurrió en el ciclo v5–v9, 1612, 1712 y 1712F–1712J, incluidos los PR #48–#55. |
| `central-noturna-data-cleanups-backups.md` | Cómo se limpiaron los datos QA el 16/12 y el 18/12, qué backups existen y qué estándar debe seguir cualquier borrado futuro. |
| `central-noturna-tutorial-videos.md` | Qué videos existen, dónde están, cómo se grabaron y qué incidencia del zoom y la mascota se corrigió. |
| `central-noturna-android-app-plan.md` | Qué se decidió para la futura app Android, qué falta y en qué orden debe construirse. |
| `central-noturna-open-decisions.md` | Qué sigue abierto, quién debe decidirlo y qué no debe darse por verificado. |

Las mismas verdades en formato de requisitos viven en:

- `openspec/specs/central-noturna-foundation/spec.md`
- `openspec/specs/central-noturna-business-rules/spec.md`
- `openspec/specs/central-noturna-quality-audit/spec.md`
- `openspec/specs/central-noturna-operations-data-lifecycle/spec.md`
- `openspec/specs/central-noturna-android-client/spec.md`

El paquete que introdujo este archivo está archivado en `openspec/changes/archive/2026-12-18-central-noturna-project-archive/`.

## Tasks

- **T1 | S1–S5 | hecho** — Crear el archivo ODD/OpenSpec consolidado sin tocar código de producto, interfaz ni producción.
- **T2 | S4 | puerta cerrada** — No mergear ni desplegar este PR de documentación sin una orden posterior y expresa de Wilkin.
- **T3 | S5 | permanente** — En cada auditoría, remediación, limpieza, despliegue o decisión nueva, actualizar la ficha temática y, si cambia una capacidad durable, su `spec.md`.
- **T4 | S5 | permanente** — Mantener el punto permanente de vigencias múltiples en toda auditoría futura, tal como exige `central-noturna-audit-method-history.md`.

## Log

- **L1:** El repositorio ya tenía una carpeta `odd/tasks/` con 55 fichas históricas al partir de `main 192ee9e`; este trabajo se integra en esa estructura y no crea un sistema paralelo.
- **L2:** La estructura de Trindade revisada el 18/12/2026 combina fichas `odd/tasks/*.md` y `odd/pr/*.md` con especificaciones OpenSpec en `openspec/specs/` y paquetes archivados en `openspec/changes/archive/`; este archivo replica esa organización.
- **L3:** La verificación de producción para esta ficha fue de solo lectura: salud de contenedores, rutas públicas, etiquetas de imagen y conteos/integridad de la base. No se desplegó ni se modificó ningún dato al documentar.
