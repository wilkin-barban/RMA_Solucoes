# Arquitectura del sistema — RMA_Solucoes

> **Nota sobre el modelo de facturación:** este documento registra la arquitectura actualmente desplegada. Los cambios planificados de contratos, servicios extra, piezas/fotos, cobro/pago, historial y notificaciones están en [`architecture-v2.md`](architecture-v2.md). No implementar supuestos de facturación en conflicto a partir de este archivo una vez aceptada la v2.

Stack técnico confirmado, estructura del monorepo, arquitectura de datos y garantías de aislamiento para **RMA Solução e Prestação de Serviços Ltda.** (Opción A, confirmada el **2026-11-27**).

> **Garantía de acoplamiento cero:** aunque esta arquitectura reutiliza patrones de ingeniería probados (Fastify + SQLite + React/Vite + Kotlin/Compose), **RMA_Solucoes comparte cero código, cero bases de datos, cero contenedores Docker, cero secretos y cero dependencias de ejecución con cualquier otro proyecto** (como `Trindade`). Está construida para migrar limpiamente a una VPS dedicada en una única operación de copiar y arrancar.

---

## 1. Topología de alto nivel (enrutamiento de un único dominio)

```mermaid
flowchart LR
    PUB["Sitio web público (Astro)<br/>https://rmasolucoes.duckdns.org/"] --> NGX["Proxy inverso Nginx<br/>(un único certificado TLS)"]
    WEB["Aplicación web de administración (React + Vite)<br/>https://rmasolucoes.duckdns.org/app"] -->|HTTPS + JWT| NGX
    AND["Aplicación Android (Kotlin + Room)<br/>cola offline en campo"] -->|HTTPS /api| NGX
    NGX -->|"/ → estático"| SITE["packages/site"]
    NGX -->|"/app → SPA estática"| WEB_APP["packages/web (base: /app/)"]
    NGX -->|"/api → proxy"| API["API backend y motor de horas<br/>(Node 24 + Fastify 5 + Zod)"]
    API --> PDF["Generador PDF (pdfkit)"]
    API -->|SQLite WAL| DB[("rma_solucoes.db")]
    API --> VOL[("Volumen persistente<br/>fotos / PDF / APK")]
```

## 1.1 Enrutamiento confirmado e infraestructura verificada (2026-11-27)

**Elección de enrutamiento confirmada (Alternativa 1):** un único dominio principal (`rmasolucoes.duckdns.org`) con enrutamiento por rutas bajo un certificado TLS de Certbot. Cuando más adelante se registre un dominio `.com.br`, Nginx vincula los mismos tres bloques de ubicación al dominio personalizado sin reescrituras de la aplicación.

| Ruta / recurso | Destino | Notas |
|-----------------|--------|-------|
| `/` | `packages/site` (Astro estático) | Sitio B2B público (`pt-BR`), metadatos SEO, imágenes a medida, lanzador de chat inteligente |
| `/app` | `packages/web` (SPA React, `base: "/app/"`) | Consola privada de administración/operaciones de Ronaldo (fallback de historial a `/app/index.html`) |
| `/api` | `packages/backend` (API Fastify) | Autenticación, endpoints de dominio, exportación PDF de medición, `/api/health`, `/api/app/download-apk` |
| Repositorio GitHub | <https://github.com/wilkin-barban/RMA_Solucoes> | **Existe (`PUBLIC`, vacío)**: Git local inicializado en `main`; los archivos `.xlsx`/`.xlsm`/`.xls` están en gitignore. |
| DNS principal | `rmasolucoes.duckdns.org` | **Resuelve a `13.140.37.20`**: un único certificado TLS cubre `/`, `/app` y `/api` (vhost de Nginx y Certbot pendientes de despliegue). |
| Dominio personalizado futuro | p. ej., `rmasolucoescuritiba.com.br` | Sin registrar; se vincula directamente al mismo mapa de rutas de Nginx cuando se compre. |

---

## 2. Stack tecnológico (Opción A)

| Paquete | Stack | Responsabilidad |
|---------|-------|----------------|
| `packages/contracts` | **OpenAPI 3.1** (generado desde los esquemas Zod del backend) | Único contrato de API compartido por los clientes Web y Android |
| `packages/backend` | **Node 24, Fastify 5, TypeScript, Zod, `better-sqlite3`, `pdfkit`** | Autenticación, motor de cálculo de horas, migraciones SQLite WAL, generación ligera de PDF (sin sobrecarga de Chromium), metadatos de versiones APK |
| `packages/site` | **Astro** (HTML/CSS estático, SEO en `pt-BR`) | Sitio web público de marca en `/`, catálogo de servicios (alcance CNAE), mapa de Fazendinha, CTA de WhatsApp, Schema.org `LocalBusiness` |
| `packages/web` | **React 19, Vite 6, TypeScript, Tailwind CSS** | Consola privada de operaciones de Ronaldo en `/app` (clientes, contratos, tarifas versionadas, lanzamientos, cierres mensuales, analítica) |
| `packages/android` | **Kotlin, Jetpack Compose, Hilt, Retrofit, Room** | Aplicación de campo para Ronaldo con cola offline local (`Room`) y autoactualización con APK firmado |
| Infraestructura | **Docker Compose + Nginx** | Stack de contenedores aislado con volúmenes nombrados dedicados y `.env` |

---

## 3. Contrato de aislamiento y portabilidad de VPS

Si **RMA_Solucoes** comparte inicialmente un host con otros proyectos y después se traslada a su propia VPS dedicada (o directamente a infraestructura del cliente):

1. **Repositorio y toolchain dedicados:** repositorio Git independiente (<https://github.com/wilkin-barban/RMA_Solucoes>) con `package.json`, `docker-compose.yml`, Dockerfiles y flujos de CI independientes.
2. **Volúmenes de datos aislados:** archivo propio de base de datos SQLite (`rma_solucoes.db`), volumen propio de almacenamiento de fotos/PDF/APK y copias de seguridad automáticas diarias propias.
3. **Red y enrutamiento separados:** se ejecuta en su propia red Docker y puertos localhost configurables por `.env`, expuesto estrictamente a través de su propio host virtual de Nginx (`rmasolucoes.duckdns.org` sirviendo `/`, `/app`, `/api`, más cualquier dominio `.com.br` futuro).
4. **Credenciales y firma independientes:** secretos `.env` dedicados, claves JWT y keystore de versión Android independiente (`com.rmasolucoes.app`) apuntando a `https://rmasolucoes.duckdns.org/api/`.
5. **Ruta de migración en un paso:** trasladarse a una VPS nueva requiere solo:
   - `git clone https://github.com/wilkin-barban/RMA_Solucoes.git`
   - Copiar `.env` y el volumen de datos persistente (`rma_solucoes.db` + adjuntos + versiones APK)
   - Ejecutar `docker compose up -d` y actualizar la IP DNS de DuckDNS / `.com.br` a la IP del servidor nuevo

---

## 4. Modelo de datos central (reemplazo del libro Excel)

| Entidad | Propósito | Mejora clave de diseño frente a Excel |
|--------|---------|-------------------------------|
| `clients` | Empresas cliente (empezando por *Casa Croissant*) | Admite múltiples clientes en un sistema |
| `contracts` | Contratos de servicio por cliente (p. ej., *Atendimento 4 Contrato*) | Admite `HOURLY_FROM_FIRST_VISIT` (predeterminado) o modo abono opcional |
| `rate_schedules` | Franjas horarias con fecha de vigencia (`normal`, `extra`, `special`) y tarifas por hora en `BRL` | Cambiar tarifas futuras **nunca muta los meses históricos cerrados**; lee las franjas dinámicamente |
| `equipments` | Catálogo de maquinaria por cliente (*Flowpack*, *Laminadora*, *Pingadeira*, *Forno Ramalhos*, etc.) | Historial estructurado y métricas de fallos en lugar de errores de texto libre |
| `service_entries` | Visitas de servicio individuales (`BILLED`, `UNBILLED_SERVICE`, `ABSENCE`) | Permite múltiples visitas por día, aplica correctamente las deducciones de almuerzo/cena, guarda un `client_uuid` inmutable para la sincronización offline Android |
| `entry_attachments` / `entry_materials` | Fotos y costos opcionales de piezas de repuesto/desplazamiento por visita | Separa la mano de obra de los materiales y preserva la evidencia visual de la reparación |
| `monthly_closings` | Bloqueo de facturación mensual (`DRAFT → SENT → BILLED → PAID`) + instantánea PDF congelada | Informe al cliente en un clic con la marca RMA y seguimiento del estado de pago |
| `holidays` | Calendario de feriados nacionales + Paraná / Curitiba | Clasificación automática de `Hora especial` sin consulta manual |

---

## 5. Límites de API y seguridad

- **Autenticación de un único operador:** autenticación dedicada para Ronaldo (`POST /api/auth/login`, `/refresh`, `/logout`) inicializada desde las credenciales iniciales de `.env` (sin registro público), hash de contraseña con scrypt, JWT de acceso de vida corta + token de refresco rotativo. Cada sesión tiene una vida absoluta de **8 horas** (`SESSION_HOURS`), aplicada en el middleware del token de acceso, la rotación de refresco y el temporizador del cliente web; después el operador vuelve al inicio de sesión. La opción **Lembrar sessão** guarda solo el token de refresco y el correo en `localStorage`; la contraseña nunca se guarda (la gestiona el gestor de contraseñas del navegador).
- **Sincronización offline idempotente:** Android crea los registros localmente en `Room` con un `client_uuid` generado por el cliente, de modo que los reintentos tras mala señal dentro de cámaras frigoríficas o plantas de fábrica nunca duplican lanzamientos.
- **Meses cerrados inmutables:** una vez que un `monthly_closing` alcanza `SENT` / `BILLED` / `PAID`, las ediciones de lanzamientos o tarifas de ese período requieren una acción explícita de reapertura con registro de auditoría.
- **Salud y distribución de versiones:** `/api/health` para las comprobaciones de salud del contenedor y `/api/app/latest-release` + `/api/app/download-apk` para actualizaciones controladas del APK Android.

---

## 6. Estructura objetivo del monorepo (cuando comience la implementación)

```text
RMA_Solucoes/
├── branding/                  # Identidad de marca, paleta y logotipos
├── docs/                      # Expediente, auditorías, especificación de dominio y arquitectura
├── inputs/                    # Planillas de referencia
├── docker/                    # Dockerfiles y configuraciones de Nginx (futuro)
├── scripts/                   # CI, copias de seguridad y verificación OpenAPI (futuro)
└── packages/                  # Paquetes de la aplicación (futuro)
    ├── contracts/
    ├── backend/
    ├── site/
    ├── web/
    └── android/
```
