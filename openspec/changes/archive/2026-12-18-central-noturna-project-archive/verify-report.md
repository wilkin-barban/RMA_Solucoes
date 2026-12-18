# Informe de verificación — Archivo ODD de Central Noturna

## Verificación de fuentes (18/12/2026)

| Afirmación documentada | Cómo se verificó | Resultado |
|---|---|---|
| Despliegue vigente `main 192ee9e`, etiquetas `20261218T140741Z` | Contenedores en producción e historial de despliegues del PR #55 | API y web healthy con esa etiqueta; rollback `20261218T004314Z` disponible |
| Salud pública | Peticiones a `/api/health` y `/app/` | `{"status":"ok"}` y 200 |
| Estado final de datos | Conteo directo sobre la base de producción tras las limpiezas | 2 clientes (Mercado Bom Dia, Padaria Aurora), 2 contratos, 2 vigencias, 4 equipos, 7 lanzamientos, 3 fechamentos, 1 pago, 17 feriados, 1 usuario; integridad `ok`, 0 violaciones FK |
| PR #48–#55 mergeados | Consulta de cada PR en GitHub | Merges `f3a7d10`, `2675f9a`, `04e3a3d`, `998225f`, `dc58e6c`, `f12b081`, `17994de`, `192ee9e` |
| Cifras de las limpiezas | `cleanup-result.json` y `manifest.json` leídos de los paquetes reales en `/app/data/backups/` | Coinciden con lo escrito en la ficha de limpiezas |
| Arquitectura y despliegue | Lectura del repo: paquetes, `scripts/deploy.sh`, documentos de despliegue y retención | Monorepo npm `packages/{contracts, backend, web, site}`; despliegue sin rollback automático ni restauración automática de base |
| Formato ODD/OpenSpec | Lectura de `~/proyectos/Trindade/odd/` y `openspec/` en la VPS | Estructura de fichas y de paquete replicada |
| Videos y planificación Android | Documentos de Wilkin y resultados ya verificados en su día | Rutas, duraciones, totales, diseño B y 7 decisiones tal como constan en las fichas |

## Verificación del propio cambio

- **Alcance del diff:** solo archivos Markdown nuevos bajo `odd/tasks/`, `openspec/specs/` y `openspec/changes/archive/2026-12-18-central-noturna-project-archive/`. Sin cambios en código, interfaz, guía ni configuración.
- **Pull request:** PR #56 — https://github.com/wilkin-barban/RMA_Solucoes/pull/56 — rama `docs/odd-central-noturna-archive`, head inicial `7f248b6c2245601395d0e1560f52d9a5add761a7`. Estado: abierto, **sin merge y sin despliegue**, como se pidió.
- **CI:** la documentación sí disparó la CI completa del repo y se siguió hasta estado terminal: `verify` SUCCESS, `e2e` SUCCESS y `api-upstream` SUCCESS sobre el head inicial. Esta actualización de informes se empuja como segundo commit documental y su CI se anota en `archive-report.md`.

## No verificado

- Nada de lo afirmado en las fichas depende de evidencia que no se haya obtenido; los únicos «no verificados» del proyecto (fundido de la mascota en vivo, confirmación visual de Wilkin en su teléfono real, pasada viva específica del importe post-#55) están documentados como abiertos en `odd/tasks/central-noturna-open-decisions.md`, no como hechos.
