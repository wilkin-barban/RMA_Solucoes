# Central Noturna — limpiezas de datos, backups y estado final

## Specs

- **S1 — Ningún borrado de producción sin inventario exacto:** antes de borrar se enumeran clientes, qué se preserva y conteos por tabla. La autorización debe nombrar ese alcance.
- **S2 — Backup antes de borrar:** copia consistente de la base, fotos asociadas, `manifest.json`, `SHA256SUMS` y resultado. El backup no se considera válido hasta probar una restauración aislada con integridad y conteos.
- **S3 — Preservados con huella:** los registros que quedan se comparan por huella antes y después. No basta con contar clientes.
- **S4 — Borrado transaccional y ordenado:** una sola transacción, claves foráneas activas y orden de dependencias, incluidos los archivos de fotos que pertenecen al alcance.
- **S5 — Verificación posterior:** conteos finales, `integrity_check`, 0 violaciones FK, salud de producción y rutas públicas. El resultado queda en `cleanup-result.json` dentro del propio backup.
- **S6 — Backups antiguos no se podan de paso:** snapshots y backups previos se conservan hasta una decisión separada. Nunca usar una poda amplia de Docker o de datos como atajo.

## Limpieza del 16/12/2026

- **Autorización y alcance:** Wilkin pidió eliminar los 15 clientes QA antiguos y preservar Mercado Bom Dia y Padaria Aurora.
- **Backup:** `/app/data/backups/pre-qa-cleanup-20261216T223408Z/` en el volumen `rma-data`, con `rma.db`, `photos.tar.gz`, `manifest.json`, `SHA256SUMS` y `cleanup-result.json`. Restauración aislada probada antes de borrar.
- **Borrado:** 15 clientes, 22 contratos, 22 vigencias, 22 equipos, 105 lanzamientos, 91 vínculos, 28 piezas, 56 registros de fotos y 56 archivos de foto (56.190.554 bytes), 22 fechamentos, 21 pagos, 140 eventos de fechamento, 29 notificaciones y 280 eventos de auditoría del alcance.
- **Preservación verificada:** los dos ejemplos quedaron con 2 contratos, 2 vigencias, 4 equipos, 7 lanzamientos, 3 piezas, 6 fotos, 3 fechamentos, 1 pago y sus eventos; también 17 feriados, el usuario y la configuración de Suporte/mascota.
- **Cierre:** integridad SQLite correcta y 0 violaciones FK.

Nota histórica: esa misma noche Wilkin creó probando un cliente propio nuevo. No era una serie QA y por eso sobrevivió a esta limpieza; se resolvió el 18/12 con una operación separada, descrita abajo.

## Limpieza del 18/12/2026 — series QA completas

- **Autorización y alcance:** tras el despliegue del PR #55, Wilkin ordenó borrar todos los datos usados para tests y auditorías y dejar solo los dos clientes documentados en la guía como ejemplos.
- **Backup:** `/app/data/backups/pre-qa-cleanup-20261218T141306Z/`, con el mismo estándar del 16/12 y restauración aislada probada antes de borrar.
- **Alcance borrado:** 35 clientes QA de 1612, 1712, RETESTE, 1712F, 1712G, 1712H, 1712I y 1712J A–F.
- **Conteos borrados:** 35 contratos, 37 vigencias, 36 equipos, 79 lanzamientos, 72 vínculos, 11 piezas, 11 registros de fotos, 14 fechamentos, 37 eventos de fechamento, 5 notificaciones y 25 eventos de auditoría.
- **Fotos:** 11 archivos QA eliminados y 2 archivos huérfanos de una baja anterior retirados; ambos grupos están dentro del `photos.tar.gz` del backup, por lo que la operación es reversible. Quedaron exactamente las 6 fotos de los preservados.
- **Preservados en esta primera pasada:** Mercado Bom Dia, Padaria Aurora y, temporalmente, el cliente propio de Wilkin del 16/12, porque no formaba parte de las series QA y se le pidió decisión separada.
- **Cierre:** integridad `ok`, 0 violaciones FK, producción `healthy` y huellas de preservados sin cambios.

## Borrado separado del cliente propio del 16/12/2026

- **Autorización:** Wilkin eligió expresamente «Borra también mi cliente del 16/12» después de ver el resultado de la limpieza principal.
- **Identidad verificada antes de borrar:** cliente `WILKIN BARBAN ROSABAL`, contrato variable/abono con visitas incluidas, 1 vigencia, 1 equipo, 1 lanzamiento, 1 vínculo, 1 pieza sin fotos y 1 fechamento DRAFT de 2026-12 con sus eventos.
- **Backup:** `/app/data/backups/pre-qa-cleanup-20261218T142229Z/`, con restauración aislada probada, integridad correcta y conteos idénticos al manifiesto.
- **Borrado:** 1 cliente y todo lo ligado: 1 contrato, 1 vigencia, 1 equipo, 1 lanzamiento, 1 vínculo, 1 pieza, 1 fechamento, 4 eventos de fechamento, 2 notificaciones y 1 evento de auditoría.
- **Cierre:** 0 filas residuales del cliente en ninguna tabla.

## Estado final verificado

| Tabla o superficie | Estado final |
|---|---:|
| Clientes | 2 — Mercado Bom Dia y Padaria Aurora |
| Contratos | 2 |
| Vigencias | 2 |
| Equipos | 4 |
| Lanzamientos | 7 |
| Vínculos lanzamiento–equipo | 3 |
| Piezas | 3 |
| Fotos registradas | 6 |
| Fechamentos | 3 |
| Pagos | 1 |
| Feriados | 17 |
| Usuarios | 1 |
| Integridad / FK | `ok` / 0 violaciones |

La comprobación independiente posterior al último borrado repitió clientes, integridad y claves foráneas en la base real. Producción quedó con API y web `healthy`, `/api/health` correcto y `/app/` 200.

## Respaldo automático, cifrado y offsite (desde el 26/12/2026)

- **Job:** `scripts/backup-rma.sh` (instalado en `~/.local/share/rma-backup/`, lanzador `~/.local/bin/rma-backup.sh`), cron diario de wilkin a las **03:37 -03**. Cada corrida crea un snapshot en línea del volumen `rma-data` con `scripts/backup-snapshot.cjs` (API de backup de SQLite, sin detener la API; integridad y FK verificados dentro del propio snapshot), copia completa de `data/photos` y de los snapshots de papelera, y `manifiesto.json` con conteos y SHA-256 (esquema `rma.volume-backup/v1`, con conciliación de referencias `stored_path`).
- **Cifrado:** el conjunto se empaqueta y se cifra con GPG para una clave pública dedicada («RMA Solucoes respaldo automatico», RSA 3072, solo cifrado, sin caducidad ni frase de paso). La VPS guarda **solo la clave pública** (keyring propio del job): no puede descifrar. La clave privada vive únicamente en la PC Ubuntu (keyring de wilkin, con copia exportada en `~/archivo-seguro/rma-backup-key.asc`, permisos 600).
- **Destinos:** local, `~/archivo-seguro/rma-backups-auto/` en la VPS, y **offsite**, `~/archivo-seguro/rma-backups-auto/` en la PC Ubuntu, por el enlace SSH/WireGuard ya autorizado. La corrida verifica que el tamaño remoto coincide con el local.
- **Retención (ambos destinos):** todo conjunto de ≤7 días y, entre los de 8–35 días, el más reciente de cada semana ISO (≈7 diarios + 4 semanales); el conjunto más nuevo nunca se borra. Probada el 26/12/2026 con ficheros señuelo fechados: borró exactamente los que debían caer, en ambos destinos.
- **Fallo visible:** cada corrida escribe `ESTADO.txt` en el directorio local de respaldos (`resultado: OK|FALLO`, conjunto y detalle); el log queda en `~/.local/share/rma-backup/backup.log`. La primera corrida del job ejercitó el camino de fallo (permiso del staging) y el marcador lo registró antes de corregirse el job.
- **Ensayo de restauración (26/12/2026, ejecutado):** se tomó la copia **offsite** del conjunto `rma-20261226T180330Z`, se descifró en la Ubuntu y se verificó con `scripts/verify-restore.py`: integridad `ok`, 0 violaciones FK, 28 tablas y 891 filas idénticas al manifiesto, 6/6 fotos con SHA-256 correcto y apertura como imagen, y 6 referencias sin ningún archivo ausente. Contra producción viva en ese momento, la única diferencia fue `equipments` +3 (actividad posterior al instante del respaldo). El conjunto en claro se eliminó de la Ubuntu al terminar; quedan solo los conjuntos cifrados. Procedimiento repetible: descifrar en la Ubuntu → extraer → `verify-restore.py <dir>` → comparar conteos → borrar el claro.

## Dónde viven los backups

- **Respaldos automáticos:** conjuntos `rma-*.tar.gpg` en `~/archivo-seguro/rma-backups-auto/` (VPS) y en la PC Ubuntu (offsite), con su `ESTADO.txt`; ver la sección anterior.
- **Backups de limpieza:** directorios `pre-qa-cleanup-*` dentro de `/app/data/backups/` en el volumen Docker `rma-data`.
- **Backups previos a despliegues recientes:** archivos `pre-deploy-*.db` en el mismo directorio; para el ciclo final constan `20261217T232836Z`, `20261218T004143Z` y `20261218T140545Z`.
- **Snapshots antiguos:** no forman parte de ninguna limpieza ejecutada y siguen sujetos a decisión separada.
- **Regla para el futuro:** una ruta escrita en un informe no sustituye la verificación del directorio real y de su `SHA256SUMS` antes de confiar en él.

## Tasks

- **T1 | S1–S6 | hecho** — Consolidar las tres operaciones y el estado final.
- **T2 | S2 | permanente** — Ningún borrado futuro sin restauración aislada probada antes de ejecutar.
- **T3 | S6 | pendiente de decisión** — No podar snapshots/backups antiguos sin inventario y autorización separada.

- **T4 | S2 | hecho** — Respaldo automático diario cifrado y offsite con ensayo de restauración ejecutado y documentado (26/12/2026); el ensayo se repite cuando cambie el mecanismo.

## Log

- **L1:** La limpieza del 18/12 demuestra por qué el alcance debe leerse literalmente: el cliente propio de Wilkin no era QA y no se borró hasta que él lo nombró en una segunda decisión.
- **L2:** Los manifiestos de los tres paquetes contienen inventario, huellas de preservados y resultado; son la evidencia primaria de estas operaciones.
- **L3:** El panel final no es una base vacía: conserva íntegros los dos ejemplos reales/documentados que la guía usa para enseñar el sistema.
- **L4:** El respaldo automático cierra el hueco A2 de la auditoría 2026-12 (T1 de `audit-remediation-2026-12.md`): hasta el 26/12/2026 solo había respaldos manuales previos a despliegues y limpiezas, sin programación ni copia fuera de la VPS. La primera corrida del job falló por permisos del staging y `ESTADO.txt` lo registró como FALLO antes de que nadie mirara el log: el mecanismo de fallo visible quedó probado por el propio tropiezo.
