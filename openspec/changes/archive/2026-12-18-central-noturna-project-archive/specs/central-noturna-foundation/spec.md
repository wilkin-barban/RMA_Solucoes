# Central Noturna Foundation Specification

## Purpose

Establecer la base durable de Central Noturna: un panel web para registrar visitas técnicas, calcular importes en el servidor y cerrar la facturación mensual, desplegado como monorepo con API, panel y sitio público separados.

## Requirements

### Requirement: Superficies del producto

El repositorio MUST mantener tres superficies distinguibles: el panel operativo en `/app/`, la API que contiene las reglas de negocio y el sitio público en la raíz del dominio. La guía del cliente MUST permanecer en pt-BR y la documentación del repositorio en español.

#### Scenario: Un agente nuevo identifica el producto

- GIVEN que abre el repositorio sin contexto previo
- WHEN lee `odd/tasks/central-noturna-project-archive.md`
- THEN puede identificar el estado desplegado, los módulos, la arquitectura y las fichas detalladas
- AND no confunde el sitio público con el panel operativo

### Requirement: Arquitectura del monorepo

El sistema MUST organizarse en paquetes npm para contratos, backend, web y sitio. El backend MUST usar Fastify y SQLite; el panel MUST usar React y Vite; el sitio MUST generarse con Astro.

#### Scenario: Revisión de una regla de cálculo

- GIVEN una discrepancia de importes entre pantallas
- WHEN se busca la fuente de verdad
- THEN el cálculo se localiza en el backend y sus contratos
- AND ninguna pantalla se acepta como autoridad independiente del total

### Requirement: Despliegue gobernado

Todo cambio de producción MUST seguir rama, pull request, CI terminal verde, aprobación expresa de merge, aprobación expresa de despliegue y verificación posterior. El despliegue MUST hacerse desde un checkout limpio y MUST etiquetar API y web con la misma marca UTC al completar las comprobaciones.

#### Scenario: Despliegue normal

- GIVEN un PR mergeado con autorización expresa
- WHEN se ejecuta `scripts/deploy.sh` desde el worktree limpio
- THEN API y web quedan saludables
- AND la web alcanza `/api/health`
- AND el alias `rma-web` está presente cuando se usa la red de borde
- AND ambas imágenes reciben la etiqueta fechada del despliegue

### Requirement: Rollback explícito

El sistema MUST NOT realizar rollback automático de imágenes ni restauración automática de la base de datos. La vuelta a una imagen anterior MUST ser una operación explícita que promueva una etiqueta fechada conocida como buena y recree el servicio sin reconstruirlo.

#### Scenario: Rollback de la web en el borde

- GIVEN una etiqueta web anterior conocida como buena
- WHEN se promueve a `latest`
- THEN la recreación usa los archivos Compose normal y de borde
- AND usa `--no-deps web` si la API no debe recrearse
- AND se verifica `/app/` desde fuera

### Requirement: Secretos y auditoría

Los secretos MUST permanecer fuera del repositorio. Los registros de auditoría MUST estar acotados, rotados y redactados para no incluir credenciales, cuerpos de petición ni datos personales innecesarios.

#### Scenario: Revisión de un error 5xx

- GIVEN un error registrado por la API o por Nginx
- WHEN un operador consulta la auditoría
- THEN encuentra metadatos seguros suficientes para correlacionar el fallo
- AND no encuentra tokens, cookies, cabeceras de autorización ni cuerpos completos
