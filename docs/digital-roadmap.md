# Hoja de ruta de transformación digital

Plan de extremo a extremo para establecer en línea a **RMA Solução e Prestação de Serviços Ltda.** y reemplazar su planilla manual de Excel por aplicaciones operativas sincronizadas **Web** y **Android**.

## Resumen de fases

| Fase | Objetivo | Entregables clave | Dependencia |
|-------|-----------|------------------|------------|
| **1. Base de marca** | Establecer la identidad visual y un nombre coherente | Archivos finales de logotipo, paleta de colores, tipografía, nombre comercial visible | Confirmación del cliente del concepto de logotipo |
| **2. Visibilidad en línea** | Hacer que la empresa sea localizable y creíble para clientes B2B/B2C de Curitiba | Dominio `.com.br`, correo corporativo, Perfil de Empresa de Google, página de destino (`docs/public-website-design.md`), WhatsApp Business, Instagram/LinkedIn | Plano de diseño listo; en espera de luz verde para imágenes/código |
| **3. Descubrimiento de la planilla** | Ingeniería inversa del libro Excel hasta reglas de negocio exactas | Diccionario de datos, especificación de paridad de fórmulas, roles de usuario, catálogo de casos límite | **Completada** (`docs/spreadsheet-analysis.md` y `docs/domain-specification.md`) |
| **4. Aplicaciones Web y Android** | Reemplazar los cálculos y la contabilidad de la planilla por software confiable | Backend/API compartido, aplicación Web responsive de administración/operaciones, aplicación Android nativa de campo/taller | Arquitectura confirmada (`docs/architecture.md`); en espera de autorización de implementación |

---

## Fase 1 — Base de marca

1. Confirmar si el nombre comercial público será **RMA Soluções Industriais**, **RMA Soluções Técnicas** o **RMA Soluções Curitiba** (evitando la confusión con *RMA Soluções em TI* en Batel y *RMA Soluções em Aço* en SP).
2. Elegir y refinar el logotipo de [branding/](../branding/README.md) y exportar tamaños SVG/PNG para web, icono adaptativo Android, uniformes, presupuestos/PDF y WhatsApp.
3. Ejecutar una verificación formal de marca registrada en **INPI BuscaWeb** (`22.248.823/0001-73` y `"RMA"`) antes de invertir en señalización o impresión.

## Fase 2 — Visibilidad en internet y redes sociales

- **Dominio y correo:** el DNS inicial del proyecto `rmasolucoes.duckdns.org` ya está activo (`13.140.37.20`, verificado el `2026-11-27`) para staging, API y acceso a la aplicación. Para credibilidad B2B pública y correo (`contato@<domain>.com.br`), registrar un dominio `.com.br` bajo el CNPJ de la empresa cuando esté listo.
- **Perfil de Empresa de Google:** prioridad alta para búsquedas industriales locales en Curitiba (`manutenção de máquinas industriais Curitiba`, `peças industriais Fazendinha`); añadir categorías alineadas con los CNAE `33.14-7/99`, `46.63-0/00` y `47.44-0/01`.
- **Página institucional de destino (portugués `pt-BR`):** sitio rápido estático/SSR que destaque el alcance del servicio (reparación preventiva/correctiva, venta mayorista de piezas, herrajes/herramientas), mapa de ubicación en Fazendinha, insignia de confianza con CNPJ y CTA directo a WhatsApp.
- **Canales sociales:**
  - **WhatsApp Business:** catálogo de servicios de mantenimiento, horario comercial, saludo automatizado y recepción rápida de presupuestos.
  - **Instagram y LinkedIn:** muestras de reparaciones antes/después (respetando la privacidad del cliente), tipos de equipo atendidos y credibilidad B2B para los polos industriales de Curitiba/CIC/Araucária.

## Fase 3 — Descubrimiento del libro Excel (línea base completada)

Se auditó [`PLANILHA DE HORAS MÉS 09.2026 CROASSANT ATENDIMENTO CONTRATO.xlsx`](../inputs/spreadsheets/PLANILHA%20DE%20HORAS%20M%C3%89S%2009.2026%20CROASSANT%20ATENDIMENTO%20CONTRATO.xlsx): ver los hallazgos completos en [Análisis de la planilla](spreadsheet-analysis.md) y las reglas en [Especificación de dominio](domain-specification.md):
- **Alcance de un único operador confirmado:** Ronaldo gestiona directamente todas las entradas, clientes y contratos; los clientes reciben informes externos en PDF/WhatsApp.
- **Reglas de cálculo confirmadas:** `08:00–18:00` Normal, `18:00–22:00` + sábados Extra, `22:00–08:00` + domingos + feriados Especial.
- **Defectos de la planilla identificados:** fórmula de almuerzo ausente (`Col H` filas `7:357`), franjas horarias fijas en el código que ignoran `PARÂMETROS!C3:D5`, ediciones globales retroactivas de tarifas, riesgo de época de fecha `1904` y notas no estructuradas de piezas/desplazamiento dentro de `OBSERVAÇÕES`.
- **Preguntas restantes al propietario:** significado de las entradas de abril `AUSÊNCIA` (`1–4`), si las piezas de repuesto/desplazamientos se facturan por línea y si la duración del almuerzo es fija o variable.

## Fase 4 — Arquitectura de las aplicaciones Web y Android (siguiente paso de diseño)

Principios centrales basados en el libro auditado y en el flujo confirmado de un único operador:
- **Una única fuente de verdad:** un backend/base de datos y un motor de cálculo compartido para que Web y Android produzcan resultados idénticos y auditados, sin fórmulas frágiles de Excel.
- **Parámetros versionados y contratos multicliente:** cronogramas de tarifas y franjas horarias con fecha de vigencia por cliente/contrato, para que las renovaciones de tarifas nunca alteren meses históricos.
- **Localización brasileña (UI en `pt-BR`):** moneda (`BRL` / `R$`), validación de CPF/CNPJ, calendario de feriados brasileños, formato DDD `(41)` de Curitiba, informes PDF de medición con la marca RMA y resúmenes listos para WhatsApp.
- **Confiabilidad de campo Android:** check-in/check-out rápido o entrada manual con cola local offline para plantas de fábrica y cámaras frigoríficas, selección estructurada de equipos, adjuntos fotográficos y seguimiento opcional de piezas/materiales.
