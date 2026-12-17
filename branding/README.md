# Identidad de marca y guía de nombres

Base de marca de **RMA Solução e Prestação de Serviços Ltda.** (`CNPJ 22.248.823/0001-73`, Curitiba - PR).

## Nombre del proyecto y de la marca

| Contexto | Nombre recomendado | Fundamento |
|---------|------------------|-----------|
| Repositorio y carpeta | `RMA_Solucoes` | Identificador ASCII limpio, sin acentos ni espacios; coincide con el prefijo propio de la empresa (`rmasolucoes@outlook.com.br`) y se traslada limpiamente a GitHub, Docker y los ID de paquete Android (`com.rmasolucoes.app`) |
| Nombre comercial visible (principal) | **RMA Soluções Industriais** | Señala con claridad el CNAE central (`33.14-7/99` + `46.63-0/00`) y distingue a la firma de *RMA Soluções em TI* (Curitiba/Batel) |
| Nombre comercial visible (alternativo) | **RMA Soluções — Manutenção e Peças** | Destaca directamente tanto los servicios de reparación como la venta de piezas y herramientas industriales |
| Nombre legal en el pie | `RMA Solução e Prestação de Serviços Ltda.` | Razão Social exacta para facturas, presupuestos, contratos y avisos de privacidad LGPD |

## Conceptos de logotipo

En esta carpeta se guardan dos conceptos iniciales:

| Archivo | Variante | Uso previsto |
|------|---------|--------------|
| [logo-concept-primary.png](logo-concept-primary.png) | Composición horizontal/cuadrada sobre fondo blanco | Cabecera del sitio web, presupuestos/facturas PDF, firma de correo, señalización |
| [logo-concept-icon.png](logo-concept-icon.png) | Emblema compacto sobre fondo azul marino profundo | Icono de la aplicación Android, avatar de WhatsApp Business, foto de perfil de Instagram/LinkedIn, favicon |

> **Siguiente paso de diseño:** una vez aprobada la dirección de un concepto, vectorizar la marca elegida en archivos fuente `.svg` limpios (`logo-color.svg`, `logo-mono-dark.svg`, `logo-mono-light.svg` y las capas del icono adaptativo de Android).

## Paleta de colores

| Rol | Nombre | Hex | Uso |
|------|------|-----|-------|
| Primario | Steel Navy | `#0F2942` | Cabeceras, botones primarios, composición de marca, tono de confianza e ingeniería industrial |
| Acento | Safety Amber | `#E86F1A` | Botones de llamada a la acción, alertas, detalle de acento mecánico, insignias de destacado |
| Neutro oscuro | Slate Charcoal | `#1E293B` | Texto del cuerpo y números de alto contraste en calculadoras/tablas |
| Neutro medio | Cool Steel | `#4A5D70` | Etiquetas secundarias, pies, bordes de tabla |
| Superficie | Workshop White | `#F8FAFC` | Fondos de la aplicación y superficies de tarjeta |

## Dirección tipográfica

- **Titulares y marcas:** sans-serif geométrica/grotesca en negrita (p. ej., *Space Grotesk*, *Plus Jakarta Sans* o *Barlow Condensed*) para una sensación técnica y mecánica.
- **UI, tablas y números financieros:** *Inter* o *IBM Plex Sans* con `tabular-nums` activado para que las columnas financieras, los presupuestos y las cantidades de piezas se alineen limpiamente en Web y Android.

## Lista de verificación de marca previa al lanzamiento

- [ ] Confirmar el nombre comercial visible preferido con Ronaldo Mendes de Andrade.
- [ ] Verificar la disponibilidad de la marca registrada en INPI BuscaWeb (`https://busca.inpi.gov.br/pePI/`) bajo el CNPJ titular `22.248.823/0001-73` y la marca denominativa `RMA`.
- [ ] Aprobar o iterar los conceptos de logotipo en `branding/`.
- [ ] Registrar el dominio `.com.br` correspondiente y reservar los identificadores (`@rmasolucoescuritiba` o `@rmasolucoes.pr`) en Instagram y LinkedIn.
