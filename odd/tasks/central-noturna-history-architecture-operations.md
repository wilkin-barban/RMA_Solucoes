# Central Noturna — historia, arquitectura y operación

## Specs

- **S1 — Qué es:** Central Noturna es el panel operativo de **RMA Solução e Prestação de Serviços Ltda.** Sustituye la planilla con la que se registraban visitas técnicas nocturnas, horas por franjas, piezas, fotos y facturación mensual de clientes industriales.
- **S2 — Usuario y alcance:** está pensado para un operador principal. Registra clientes, contratos, equipos, visitas, piezas y fotos; calcula importes en el servidor; produce el fechamento mensual, su PDF y su pago; conserva histórico, papelera, notificaciones, auditoría y un módulo de Suporte con mascota.
- **S3 — Superficies:** el mismo dominio sirve el sitio público en la raíz y el panel en `/app/`. La guía del cliente se descarga desde Suporte. La futura app Android será otra superficie del mismo backend, no una lógica paralela.
- **S4 — Despliegue gobernado:** producción solo cambia desde el worktree limpio de despliegue, con backup previo cuando el cambio lo exige, script de despliegue, verificación de salud y de rutas, y etiquetas fechadas de imagen como punto de rollback. No hay rollback automático ni restauración automática de base de datos.

## Producto y módulos

| Módulo | Función actual |
|---|---|
| Visão geral | Resumen mensual por cliente/contrato, horas por franja, totales, radar de pendencias y accesos al flujo. |
| Lançamentos | Alta/edición de visitas, previa de cálculo, equipos, materiales, piezas, fotos Antes/Depois y adjuntos. |
| Equipamentos | Flota por cliente e historial de visitas y piezas por máquina. |
| Parâmetros | Clientes, contratos, modalidades, vigencias de tarifas, feriados y papelera de contratos. |
| Fechamento | Ciclo mensual DRAFT → SENT → BILLED → PAID, factura externa, pago, PDF A4 y resumen. |
| Histórico | Meses no DRAFT, con totales e instantáneas preservadas, acciones permitidas y trazabilidad. |
| Lixeira | Restauración y purga gobernadas de clientes/contratos, con preservación histórica de lo facturado. |
| Minha Conta | Datos del operador, sesiones, MFA/TOTP y códigos de recuperación. |
| Suporte | Guía vigente, herramientas de soporte y mascota flotante con tutorial, recordatorios y radar. Solo existe en la web. |
| Sitio público | Superficie institucional separada del panel, generada con Astro. |

## Arquitectura y stack verificados en el repo

- **Monorepo npm** con workspaces en `packages/*`.
- **`packages/contracts`:** contratos y OpenAPI compartidos.
- **`packages/backend`:** API Fastify 5, SQLite en modo WAL mediante `better-sqlite3`, PDFKit para documentos, JWT y MFA. El cálculo vive en el backend; la web no inventa totales.
- **`packages/web`:** panel React 19 + Vite servido por Nginx. La interfaz visible es pt-BR.
- **`packages/site`:** sitio público Astro 7.
- **Docker Compose:** servicios `api` y `web`. La API no publica puerto al host; la web la alcanza por la red interna y el borde TLS compartido resuelve el alias `rma-web`.
- **Volúmenes:** `rma-data` para SQLite y fotos; `rma-audit` y `rma-audit-web` para registros de auditoría acotados y redactados.
- **Seguridad:** JWT de acceso corto, refresh rotativo de un solo uso, sesiones revocables, TOTP, secretos fuera del repo y registros sin credenciales, cuerpos ni datos personales innecesarios.

## Cómo evolucionó hasta el estado actual

1. **Sustitución de la planilla y facturación v2:** se construyeron dominio, cálculo por franjas, contratos, piezas/fotos, fechamento, histórico y notificaciones. Las fichas históricas de `odd/tasks/` conservan cada unidad y sus revisiones.
2. **Endurecimiento y Suporte:** autenticación, auditoría, despliegue por borde, Suporte y mascota pasaron por auditorías v8 y de diseño v9; los PR #33–#46 corrigieron proxy/API, mascota, diseño, barra de desplazamiento, mensajes, Minha Conta, guía, factura, PDF y avisos.
3. **Documentación pública del repo:** el PR #47 reescribió README y documentación técnica en español con capturas y demo de datos ficticios, sin tocar la interfaz pt-BR ni la guía.
4. **Ciclo de entrega de diciembre:** las auditorías 1612, 1712 y las pasadas F–J encontraron diferencias entre lo que la UI insinuaba y lo que el backend garantizaba. Los PR #48–#55 las cerraron una a una hasta el veredicto **APTO PARA ENTREGA** y el pulido posterior del importe al guardar.
5. **Cierre operativo del 18/12/2026:** se retiraron todos los datos QA, quedaron solo los dos clientes de ejemplo de la guía, se produjeron los videos tutoriales externos y se cerró la planificación Android.

## Despliegue y rollback

### Forma normal de despliegue

1. Trabajar en rama y PR desde un checkout limpio; no desplegar desde el checkout principal si contiene cambios ajenos.
2. Seguir CI hasta estado terminal verde.
3. Mergear solo con aprobación expresa de Wilkin.
4. Antes de desplegar cambios con datos o migraciones, crear y verificar el backup correspondiente.
5. Ejecutar `scripts/deploy.sh` desde `~/worktrees/RMA_deploy-main` o el worktree limpio equivalente.
6. El script construye y levanta API/web, exige salud de ambos, comprueba que la web alcanza `/api/health`, verifica el alias `rma-web` y etiqueta ambas imágenes con la misma marca UTC.
7. Verificar desde fuera: `/api/health`, `/app/`, salud de contenedores y el comportamiento concreto del cambio, no solo el health.

### Estado desplegado de referencia

- `main`: `192ee9e`.
- Etiquetas actuales: `20261218T140741Z`.
- Rollback inmediato de imágenes: `20261218T004314Z`.
- Backups previos recientes en el volumen: `pre-deploy-20261217T232836Z.db`, `pre-deploy-20261218T004143Z.db` y `pre-deploy-20261218T140545Z.db`, además de los paquetes de limpieza descritos en la ficha de datos.

### Rollback

- **No es automático.** Un fallo de salud o de etiquetado no revierte imágenes ni restaura la base por sí solo.
- Para volver una imagen: promover la etiqueta fechada anterior conocida como buena a `latest` y recrear el servicio con `--no-build`, usando los mismos archivos Compose del despliegue. En producción de borde deben repetirse `docker-compose.yml` y `docker-compose.edge.yml`; omitir el segundo hace que la web pierda el alias `rma-web` y el borde devuelva 502.
- El rollback solo de web usa `--no-deps web` para no recrear la API.
- Restaurar una base de datos es una operación separada, nunca parte automática del rollback de imágenes. Exige backup verificado, restauración aislada probada y autorización expresa.
- El detalle operativo gobernante está en `docs/deploy-edge-network.md` y `docs/docker-retention.md`.

## Tasks

- **T1 | S1–S4 | hecho** — Consolidar historia, arquitectura y operación en esta ficha.
- **T2 | S4 | permanente** — Repetir el procedimiento de despliegue y la verificación posterior en cada cambio; registrar commit, etiquetas, backup y rollback en la ficha o PR correspondiente.
- **T3 | S4 | prohibido sin puerta** — No usar el checkout principal con modificaciones ajenas como fuente de despliegue.

## Log

- **L1:** El README y `docs/architecture.md`, `docs/domain-specification.md` y `docs/architecture-v2.md` son la base técnica previa; esta ficha no los sustituye, resume el estado y enlaza la historia ODD.
- **L2:** El 18/12/2026 se comprobó en producción que API y web están `healthy`, que las imágenes en ejecución llevan la etiqueta `20261218T140741Z` y que las rutas públicas responden 200.
- **L3:** El checkout principal de la VPS conserva modificaciones ajenas en `design/system.html` y `design/system.md`; los despliegues recientes se hicieron desde `~/worktrees/RMA_deploy-main`. Preservar esa separación.
