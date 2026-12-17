<div align="center">

<img src="branding/logo-concept-primary.png" alt="RMA Soluções" width="340" />

# Central Noturna — RMA Soluções

**Panel operativo para registrar visitas técnicas, calcular horas por franjas y cerrar la facturación mensual sin planillas.**

[![CI](https://github.com/wilkin-barban/RMA_Solucoes/actions/workflows/ci.yml/badge.svg)](https://github.com/wilkin-barban/RMA_Solucoes/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/Node.js-22.23.4-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)](https://fastify.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![En producción](https://img.shields.io/badge/producción-en%20línea-2ea44f)](https://rmasolucoes.duckdns.org/app/)

[Sitio público](https://rmasolucoes.duckdns.org/) · [Panel Central Noturna](https://rmasolucoes.duckdns.org/app/) · [Documentación](docs/README.md) · [Video de demostración](docs/assets/demo-central-noturna.mp4)

</div>

![Visión general de Central Noturna con datos ficticios](docs/assets/02-vision-general.png)

> Todas las capturas y el video de este README usan **datos 100 % ficticios**
> (clientes «(demo)») generados en una instancia local desechable. La interfaz
> del panel y del sitio es **pt-BR**; esta documentación está en español.

## ¿Qué es Central Noturna?

**RMA Solução e Prestação de Serviços Ltda.** (Curitiba, Paraná) presta
mantenimiento industrial —mecánico, eléctrico, neumático y de refrigeración—
a plantas de alimentos y pymes industriales. Durante años, las visitas, las
horas y la facturación mensual se llevaban en una planilla de Excel frágil.

**Central Noturna** reemplaza esa planilla por un sistema web completo para un
único operador:

- registra cada **visita técnica** con horario, equipos intervenidos,
  materiales, piezas y fotos de antes/después;
- calcula el importe por **franjas horarias** (normal, extra y especial),
  con vigencias de tarifas, feriados, pausas de comida y modos de contrato
  (por hora desde la primera visita, abono con visitas incluidas o mensualidad
  fija);
- produce el **fechamento mensual** con estados controlados, factura externa,
  registro de pago, PDF A4 con logo y resumen listo para WhatsApp;
- y conserva **histórico, papelera con restauración, notificaciones y
  auditoría**, para que ningún total dependa de la memoria de nadie.

El repositorio incluye además el **sitio público** de la empresa (Astro,
estático) que se sirve en la raíz del mismo dominio.

## Demostración

![Recorrido por los módulos de Central Noturna (datos ficticios)](docs/assets/demo-central-noturna.gif)

Recorrido corto por Visión general, Lanzamientos, Equipamientos, Fechamento e
Histórico. Versión en video: [demo-central-noturna.mp4](docs/assets/demo-central-noturna.mp4).

## Módulos del panel

| Módulo | Para qué sirve |
|---|---|
| **Visão geral** (Visión general) | Resumen del mes por cliente/contrato: horas por franja, total, participación por categoría y accesos asistidos (nuevo cliente, nuevo lanzamiento, fechamento). |
| **Lançamentos** (Lanzamientos) | Alta y edición de visitas con vista previa del cálculo, equipos vinculados, materiales, piezas con fotos antes/después y adjuntos. |
| **Equipamentos** (Equipamientos) | Flota de máquinas por cliente (línea/flow, refrigeración, otros), con historial de visitas y piezas por equipo. |
| **Parâmetros** (Parámetros) | Clientes, contratos y modos de facturación, vigencias de tarifas por franja, feriados y papelera de contratos. |
| **Fechamento** (Cierre mensual) | Totales del mes con desglose «cómo se calculó», envío a conferencia, factura externa, pago validado, PDF A4 y resumen para WhatsApp. |
| **Histórico** | Meses cerrados de todos los clientes: estados, facturas, pagos y eventos de cada fechamento. |
| **Lixeira** (Papelera) | Borrado lógico con restauración de clientes, contratos y registros; purga controlada. |
| **Minha conta** (Mi cuenta) | Datos de acceso, cambio de contraseña, sesiones abiertas y verificación en dos pasos (TOTP + códigos de recuperación). |
| **Suporte** (Soporte) | Guía PDF de primeros pasos, contacto técnico y **mascota asistente** flotante con tutorial, radar de pendientes y chat de ayuda opcional (DeepSeek, configurable y cifrado). |

## Capturas

| Lanzamientos | Equipamientos |
|---|---|
| ![Lanzamientos con datos ficticios](docs/assets/03-lanzamientos.png) | ![Equipamientos con datos ficticios](docs/assets/04-equipamientos.png) |

| Fechamento mensual | Histórico |
|---|---|
| ![Fechamento con datos ficticios](docs/assets/05-fechamento.png) | ![Histórico con datos ficticios](docs/assets/06-historico.png) |

| Soporte y mascota | Inicio de sesión |
|---|---|
| ![Soporte con datos ficticios](docs/assets/07-soporte.png) | ![Inicio de sesión](docs/assets/01-login.png) |

<div align="center">

<img src="docs/assets/08-movil.png" alt="Central Noturna en móvil (390×844) con datos ficticios" width="300" />

*El panel es responsive: la misma operación diaria funciona en el teléfono.*

</div>

## Flujo de trabajo

```mermaid
flowchart TD
    A["Cliente y contrato<br/>(modo de facturación)"] --> B["Vigencia de tarifas<br/>normal · extra · especial"]
    B --> C["Lanzamiento de visita<br/>horario, equipos, pausas, feriado"]
    C --> D["Piezas, materiales y fotos<br/>antes / después"]
    D --> E["Cálculo automático por franjas<br/>con vista previa explicada"]
    E --> F["Fechamento del mes<br/>en borrador (DRAFT)"]
    F --> G["Envío a conferencia (SENT)<br/>snapshot congelado"]
    G --> H["Factura externa registrada<br/>número, total y emisión"]
    H --> I["Facturado (BILLED)"]
    I --> J["Pago validado (PAID)<br/>importe, pagador y referencia Pix"]
    J --> K["Histórico, PDF A4<br/>y resumen para WhatsApp"]
```

### Estados del fechamento

El cierre mensual es una máquina de estados estricta: no se salta pasos, el
snapshot se congela al salir del borrador y el pago solo se registra por el
endpoint validado. Una factura externa **menor** que el total calculado
bloquea la facturación y el pago (queda como evidencia); una mayor pasa a ser
el documento oficial. Reabrir devuelve el mes a borrador con motivo registrado.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: crear fechamento
    DRAFT --> SENT: enviar a conferencia (congela el snapshot)
    SENT --> BILLED: registrar factura externa (total >= calculado)
    BILLED --> PAID: registrar pago validado
    SENT --> DRAFT: reabrir con motivo
    BILLED --> DRAFT: reabrir con motivo
    PAID --> DRAFT: reabrir con motivo
    PAID --> [*]
```

## Arquitectura

Monorepo npm con cuatro paquetes y despliegue en dos contenedores. La API no
publica ningún puerto en el host: solo se alcanza a través del contenedor web.

```mermaid
flowchart LR
    subgraph Cliente["Navegador / teléfono"]
        U["Operador"]
        V["Visitante"]
    end
    subgraph VPS["VPS · Docker Compose"]
        EDGE["Proxy de borde<br/>TLS"]
        WEB["web · Nginx<br/>/ sitio Astro<br/>/app/ panel React<br/>/api/ proxy"]
        API["api · Fastify 5<br/>puerto 3000 interno<br/>sin puerto en el host"]
        DB[("SQLite WAL<br/>volumen rma-data")]
        PHOTOS[("Fotos de piezas<br/>volumen rma-data")]
        AUDIT[("Auditoría acotada<br/>volúmenes dedicados")]
    end
    DS["DeepSeek (opcional)<br/>chat de soporte"]

    V --> EDGE
    U --> EDGE
    EDGE --> WEB
    WEB --> API
    API --> DB
    API --> PHOTOS
    WEB --> AUDIT
    API --> AUDIT
    API -. "config cifrada,<br/>solo si se activa" .-> DS
```

| Paquete | Contenido | Tecnología |
|---|---|---|
| `packages/site` | Sitio público pt-BR (estático) | Astro 7 |
| `packages/web` | Panel Central Noturna (`/app/`) | React 19 · Vite 6 · Tailwind CSS 4 |
| `packages/backend` | API REST, cálculo, PDF, soporte | Fastify 5 · better-sqlite3 · PDFKit |
| `packages/contracts` | Esquemas compartidos y OpenAPI generado | Zod 4 · TypeScript |

Los contratos Zod son la única fuente de verdad: validan en la API, tipan el
panel y generan `packages/contracts/openapi.json`. Las invariantes que JSON
Schema no expresa (orden de franjas, vigencias, minutos de pausa, modos de
facturación) viven en esos esquemas y se documentan en el OpenAPI.

## Desarrollo local

Requisitos: **Node.js 22.23.4** (el de CI; `engines` admite `>=22.23.4 <23`
o `>=24 <25`) y npm.

```sh
npm ci
npm run build --workspace @rma/contracts   # el backend importa los contratos compilados
```

Crear la cuenta operadora en una base local (sin valores por defecto en el
código; usa tus propias credenciales de desarrollo):

```sh
SEED_EMAIL=operador@example.invalid SEED_PASSWORD='una-clave-local' \
  DATABASE_PATH=data/rma.db npm run seed --workspace @rma/backend
```

Levantar API y panel en dos terminales:

```sh
# Terminal 1 — API en http://127.0.0.1:3000
HOST=127.0.0.1 PORT=3000 DATABASE_PATH=data/rma.db PHOTOS_DIR=data/photos \
  npm run start --workspace @rma/backend

# Terminal 2 — panel en http://127.0.0.1:5299/app/
API_ORIGIN=http://127.0.0.1:3000 \
  npm run dev --workspace @rma/web -- --host 127.0.0.1 --port 5299 --strictPort
```

El sitio público se compila con `npm run build --workspace @rma/site` y queda
en `packages/site/dist/`.

### Tests y verificaciones

```sh
npm run build          # contratos + sitio + panel (antes que los tests)
npm run check:openapi  # OpenAPI generado al día con los contratos
npm test               # unitarios: contratos, backend, panel, sitio, prototipos
npm run check          # todo lo anterior en orden
npm run test:e2e       # Playwright: mascota, soporte y flujos del panel
npx playwright test --config playwright.support.config.mjs  # rehearsal de soporte
```

Los e2e levantan su propio backend desechable con base temporal y cuenta de
prueba (puertos 3201/5299 y 3211/5298); nunca tocan producción. CI además
rechaza planillas de clientes versionadas, audita dependencias de producción y
valida los archivos Compose.

### Regenerar las capturas de este README

```sh
npx playwright install chromium   # una vez
node scripts/capture-readme-assets.mjs
```

El script levanta una instancia local desechable, siembra clientes «(demo)»
por la API, fotografía los módulos reales y graba el video (MP4 + GIF con
`ffmpeg` si está disponible). Borra su base temporal al terminar.

## Despliegue

Dos servicios (`web` Nginx + `api` Fastify) definidos en
[`docker-compose.yml`](docker-compose.yml). La API exige `JWT_SECRET` de al
menos 32 caracteres en producción y **falla cerrado** sin él: el secreto vive
fuera del repositorio, en un archivo privado (p. ej.
`~/.config/rma-solucoes/api.env`, modo `600`), y el despliegue pasa por el
script, que une la red compartida de borde, verifica `/api/health` a través
del web y solo entonces etiqueta las imágenes desplegadas.

```sh
scripts/deploy.sh                    # forma de producción (red de borde)
RMA_EDGE=0 scripts/deploy.sh         # pila solo local, sin red compartida
RMA_DRY_RUN=1 scripts/deploy.sh      # muestra los comandos sin ejecutarlos
```

- El web se enlaza por defecto a `127.0.0.1:8088` (`WEB_BIND`/`WEB_PORT`); el
  TLS termina en el proxy de borde de la VPS, no en el contenedor.
- La base SQLite y las fotos viven en el volumen `rma-data`; la auditoría, en
  volúmenes dedicados separados (`rma-audit`, `rma-audit-web`).
- Detalle operativo: [red de borde](docs/deploy-edge-network.md),
  [despliegue solo-API](docs/deploy-api-only.md) y
  [retención de disco](docs/docker-retention.md).

## Seguridad y auditoría

- **Autenticación**: JWT de acceso corto (15 min) con refresh rotativo de un
  solo uso, sesiones revocables, límite de sesión y **TOTP** con códigos de
  recuperación.
- **Superficie mínima**: la API no publica puerto en el host ni se une a la
  red de borde; solo el web la alcanza por la red interna de Compose.
- **Secretos fuera del repo**: `JWT_SECRET`, clave maestra de soporte y
  credenciales del proveedor de IA (cifradas en reposo) nunca se versionan.
  Las planillas de clientes (`.xlsx`) están en `.gitignore` y CI rechaza que
  se versionen.
- **Auditoría acotada y redactada**: Nginx registra JSON estructurado sin
  query strings, cookies, `Authorization` ni cuerpos; la API registra solo
  metadatos seguros de respuestas 5xx. Cada registro rota a 1 MiB con copia
  única, en volúmenes `0700` aislados y con controles anti-symlink.
- **Integridad del dinero**: snapshots congelados al cerrar, transiciones
  validadas con errores accionables (409) e historial de eventos por
  fechamento; un cliente facturado no se borra por la UI (preservación
  histórica).

## Estructura del repositorio

```text
RMA_Solucoes/
├── README.md                  # este documento (español)
├── PRODUCT.md                 # verdad de producto y compromisos de marca
├── DESIGN.md                  # sistema de diseño
├── branding/                  # logo y guías de identidad
├── docs/                      # documentación y assets de este README
│   └── assets/                # capturas, GIF y MP4 con datos ficticios
├── packages/
│   ├── site/                  # sitio público Astro (pt-BR)
│   ├── web/                   # panel Central Noturna (React + Vite)
│   ├── backend/               # API Fastify + SQLite
│   └── contracts/             # esquemas Zod + OpenAPI generado
├── docker/                    # Dockerfiles y Nginx
├── docker-compose.yml         # pila web + api
├── docker-compose.edge.yml    # unión a la red de borde compartida
├── playwright.config.mjs      # e2e del panel y la mascota
├── playwright.support.config.mjs
└── scripts/                   # despliegue, retención, capturas del README
```

## Documentación

| Documento | Contenido |
|---|---|
| [Índice de documentación](docs/README.md) | Mapa completo de `docs/` |
| [Arquitectura del sistema](docs/architecture.md) | Stack confirmado, modelo de datos y portabilidad en VPS |
| [Arquitectura de facturación v2](docs/architecture-v2.md) | Contratos, piezas/fotos, cobro/pago e histórico |
| [Especificación de dominio](docs/domain-specification.md) | Reglas de cálculo y casos de paridad con la planilla |
| [Módulo de soporte y mascota](docs/support-module.md) | Configuración del operador, herramientas de solo lectura y límites de IA |
| [Guía de primeros pasos (PDF)](docs/central-noturna-guia-primeiros-passos.pdf) | Guía del operador que descarga el módulo Suporte |
| [Despliegue: red de borde](docs/deploy-edge-network.md) | Contrato de la red compartida con el proxy |
| [Despliegue solo-API](docs/deploy-api-only.md) | Bloqueos y criterios antes de habilitarlo |
| [Retención de Docker](docs/docker-retention.md) | Limpieza acotada de imágenes y volúmenes |
| [Identidad de marca](branding/README.md) | Nombre, paleta, tipografía y logo |

## Estado

Central Noturna y el sitio público están **en producción** en
[rmasolucoes.duckdns.org](https://rmasolucoes.duckdns.org/) (panel en
`/app/`, API en `/api/`). El chat del sitio deriva hoy a WhatsApp; el
asistente de IA del panel es opcional y se configura desde Suporte. No hay
app Android en este repositorio: la operación diaria es web responsive.

---

<div align="center">

**RMA Solução e Prestação de Serviços Ltda.** · Curitiba, Paraná, Brasil<br/>
Desarrollado por [Wilkin Barban Rosabal](https://github.com/wilkin-barban)

</div>
