# Producto

<!-- impeccable:product-schema 1 -->

## Plataforma

web

## Stack

Astro (sitio web público estático en `pt-BR` en `packages/site`), parte del monorepo confirmado de la Opción A junto con Node 24 + Fastify 5 + SQLite WAL (`packages/backend`), React 19 + Vite 6 + Tailwind CSS (`packages/web`) y Kotlin + Jetpack Compose + Room (`packages/android`).

## Usuarios

- **Visitantes del sitio web público (persuadir):** gerentes de planta, supervisores de mantenimiento y propietarios de plantas de alimentos/panaderías (como las operaciones estilo *Casa Croissant*) y pymes industriales en general de Curitiba y la Região Metropolitana (Fazendinha, CIC, Araucária, São José dos Pinhais) que enfrentan paradas de máquinas, necesitan contratos preventivos o buscan piezas industriales.
- **Consola de operaciones y aplicación Android (operar):** un único operador, **Ronaldo Mendes de Andrade** (propietario y técnico de RMA Soluções), que registra visitas de campo, horas, intervenciones en equipos y la facturación mensual de contratos.

## Propósito del producto

Dar a **RMA Solução e Prestação de Serviços Ltda.** (`CNPJ 22.248.823/0001-73`) una presencia pública creíble y moderna para captar clientes industriales B2B y pymes locales, y preparar a la vez la base operativa para reemplazar su planilla manual de facturación en Excel por software sincronizado Web y Android.

## Posicionamiento

Más de 11 años de experiencia activa de campo en Curitiba (`2015–2026`, `Simples Nacional` activo e `IE 9096270876` de Paraná) combinando mantenimiento mecánico, eléctrico, neumático y de refrigeración industrial con suministro ágil de piezas y herrajes industriales, bajo un único socio técnico responsable.

## Contexto operativo

- Los clientes sufren con frecuencia paradas urgentes de producción (hornos, cámaras frigoríficas, compresores, cintas transportadoras, flowpacks, laminadoras) y necesitan acceso inmediato por WhatsApp o teléfono, no formularios corporativos lentos.
- La base de operaciones está en **Fazendinha, Curitiba - PR**, y atiende Curitiba y los corredores industriales cercanos.
- El registro operativo de campo suele ocurrir dentro de salas de máquinas y cámaras frigoríficas con mala conectividad móvil, lo que motiva el requisito offline-first de Android documentado en `docs/architecture.md`.

## Capacidades y restricciones

- **Sitio web público v1:** presentar el catálogo completo de servicios (4 pilares centrales en los CNAE `33.14-7/99`, `46.63-0/00`, `47.44-0/01`), los tipos de equipo atendidos, las opciones de servicio suelto frente a contrato mensual, las credenciales registrales verificadas y el contacto directo multicanal (WhatsApp, teléfono, correo, mapa de Fazendinha).
- **Espacio futuro para chat con IA:** diseñar el botón flotante/lanzador de chat de modo que la v1 derive limpiamente a WhatsApp con contexto estructurado, previsualizando y reservando a la vez el espacio de UI/componente para un futuro asistente de IA (`v2`).
- **Restricciones:** nada de testimonios no verificados, logotipos de clientes fabricados ni tarifas públicas por hora fijas en el código, y cero código de aplicación o fotos de marketing generadas hasta la aprobación de la vista previa de diseño.
- **Higiene del repositorio:** las planillas de clientes `.xlsx`/`.xlsm`/`.xls` están en gitignore y permanecen solo en local porque el repositorio de GitHub (`wilkin-barban/RMA_Solucoes`) es público.

## Compromisos de marca

- **Nombre comercial visible:** **RMA Soluções Industriais** (o **RMA Soluções — Manutenção e Peças**) para distinguirse con claridad de negocios de TI/rendimiento de Curitiba sin relación.
- **Nombre legal en el pie:** `RMA Solução e Prestação de Serviços Ltda.` — `CNPJ 22.248.823/0001-73`.
- **Activos visuales y paleta:** conceptos de logotipo confirmados en `branding/logo-concept-primary.png` y `branding/logo-concept-icon.png`; Steel Navy (`#0F2942`), Safety Amber (`#E86F1A`), Slate Charcoal (`#1E293B`), Cool Steel (`#4A5D70`), Workshop White (`#F8FAFC`).

## Evidencia disponible

- Registros verificados de Receita Federal, CNAE del IBGE y SINTEGRA/IE (`docs/company-dossier.md`).
- Auditoría verificada de dominio/RDAP y colisión de marca, más el DNS de staging activo `rmasolucoes.duckdns.org` (`docs/digital-presence-audit.md`).
- Reglas auditadas de la planilla operativa 2026 y categorías de máquinas (`docs/spreadsheet-analysis.md`, `docs/domain-specification.md`).
- **Activos reales faltantes (por generar o aportar):** imágenes a medida de servicios/maquinaria para la página pública; fotografías reales del taller (reemplazo futuro opcional).

## Principios del producto

1. **Claridad inmediata antes que saturación:** el visitante debe entender qué repara RMA, dónde opera y cómo contactar a Ronaldo dentro de la primera pantalla.
2. **Solo confianza verificable:** liderar con datos registrales reales (desde 2015, CNPJ/IE activos, base en Fazendinha, categorías concretas de maquinaria) en lugar de prueba social sintética.
3. **Primero contacto humano directo, listo para IA después:** nunca atrapar una llamada urgente de fábrica detrás de un bot roto; derivar directo a WhatsApp hoy y dejar espacio limpio para la clasificación con IA en la v2.
4. **Una única fuente de verdad en todas las superficies:** el alcance del negocio, la información de contacto y la marca visual se mantienen coherentes en el sitio público, los informes PDF, la consola Web y la aplicación Android.
