# Central Noturna Operations and Data Lifecycle Specification

## Purpose

Definir cómo se protegen, limpian y verifican los datos de producción de Central Noturna, y cómo se documentan producciones externas como los videos tutoriales sin contaminar el repositorio.

## Requirements

### Requirement: Borrado solo con inventario y autorización de alcance

Ningún dato de producción MUST borrarse sin un inventario exacto de clientes y tablas afectadas, una lista explícita de preservados y una autorización que nombre ese alcance.

#### Scenario: Un registro parecido no pertenece a la serie QA

- GIVEN un cliente que no forma parte del alcance autorizado
- WHEN se prepara una limpieza QA
- THEN ese cliente se preserva
- AND se pide una decisión separada antes de borrarlo

### Requirement: Backup con restauración probada

Antes de borrar, el operador MUST crear un paquete con base consistente, fotos del alcance, manifiesto, sumas SHA-256 y resultado. El paquete MUST probarse en una restauración aislada con integridad y conteos antes de ejecutar el borrado.

#### Scenario: Backup recién creado

- GIVEN un paquete `pre-qa-cleanup-*`
- WHEN se restaura en un contenedor desechable
- THEN `integrity_check` es correcto
- AND no hay violaciones de claves foráneas
- AND los conteos coinciden con el manifiesto

### Requirement: Preservación demostrable

Los registros preservados MUST compararse por huella antes y después de la operación. El borrado MUST ejecutarse en una transacción, con claves foráneas activas y en orden de dependencias, e incluir los archivos de fotos del alcance.

#### Scenario: Limpieza de series QA

- GIVEN un alcance QA y dos clientes de ejemplo preservados
- WHEN termina la limpieza
- THEN las huellas de los preservados no cambian
- AND la base final contiene exactamente los clientes esperados
- AND producción permanece saludable

### Requirement: Backups antiguos fuera de alcance

Una limpieza de datos MUST NOT podar snapshots ni backups antiguos. Su retención MUST decidirse en una operación separada con inventario propio.

#### Scenario: Aparecen backups antiguos durante una limpieza

- GIVEN directorios o snapshots anteriores al alcance
- WHEN se ejecuta la limpieza autorizada
- THEN esos backups permanecen intactos
- AND se registran como decisión separada si procede

### Requirement: Producciones externas fuera del repositorio

Los videos tutoriales y sus intermedios MUST permanecer fuera del repositorio cuando Wilkin así lo decida. La ficha ODD MUST registrar su ubicación externa, formato, verificación y entorno desechable sin copiar los archivos al repo.

#### Scenario: Consulta futura sobre los videos

- GIVEN un agente que busca los tutoriales
- WHEN lee `odd/tasks/central-noturna-tutorial-videos.md`
- THEN conoce los cuatro archivos, su carpeta en la PC Ubuntu y la incidencia del zoom
- AND no intenta buscarlos ni subirlos al repositorio
