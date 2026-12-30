# Central Noturna · RMA — Sistema de diseño

Documento gobernante del panel `/app/` (R9-H01). Sustituye al documento anterior, que describía otro producto. Si el código
y este documento difieren, uno de los dos está mal: corrige el que corresponda
en el mismo cambio.

## Identidad

Panel operacional oscuro azul petróleo con naranja de acción. IBM Plex Sans.
El naranja significa **acción principal o foco**, nada más: no es decoración,
ni aviso, ni estado. Verde = pagado/confirmado, ámbar = atención,
rojo = destructivo o error, gris azulado = texto de apoyo.

## Tokens (fuente única)

Los tokens viven en `@theme` de `packages/web/src/styles.css`. **Ningún hex
fuera de ese bloque**: ni en CSS ni en clases arbitrarias de Tailwind
(`text-[#…]` está prohibido; usa `text-muted`, `bg-card`, `border-line`…).

| Token | Valor | Uso |
|---|---|---|
| `night` / `rail` / `header` | `#0C1821` / `#10232E` / `#0F2942` | fondo, menú, cabecera |
| `card` / `card-deep` / `card-hover` | `#17323E` / `#102B37` / `#1C3B49` | tarjetas y su jerarquía |
| `field` / `field-deep` | `#0F2632` / `#0A1A24` | inputs |
| `line` / `line-soft` / `line-strong` | `#274755` / `#1E3D4B` / `#33586A` | bordes |
| `text` / `soft` / `muted` | `#E6EEF3` / `#CFE0E9` / `#9FB3BF` | texto (muted ≥ 4.5:1 sobre card) |
| `accent` / `accent-hover` / `accent-soft` | `#E86F1A` / `#F0832F` / `#FFB86E` | primario y foco; `accent-soft` para texto de acento pequeño con contraste AA |
| `success` / `warn` / `danger-text` | `#8ED9B6` / `#E6B78B` / `#FCA5A5` | estados semánticos |
| `disabled-bg` / `disabled-text` | `#1A2A33` / `#7E939F` | deshabilitado, siempre gris |

Escalas: radio de tarjeta 12px (`--radius-card`), de control 8px
(`--radius-control`); sombra de tarjeta `--shadow-card`, de popover
`--shadow-pop`; padding de tarjeta 1rem. Tipografía: `text-xs` = 13px es el
piso (etiquetas y notas), `text-sm` = 14px cuerpo, `text-base` = 15px. Nada de
microtipografía de 10–12px ni tamaños ad hoc en CSS.

## Controles: una altura por contexto

- Botón y campo: **40px** (`--control-h`), alineados en la misma fila.
- Filas de tabla y acciones compactas: **36px** (`--control-h-compact`).
- Iconos solos: **44px** (`--control-h-icon`), objetivo táctil.

## Botones

| Variante | Clase | Cuándo |
|---|---|---|
| Primario | `btn btn-primary` | la acción principal de la pantalla o formulario; una por contexto |
| Secundario | `btn` | acciones normales |
| Destructivo | `btn btn-danger` | excluir, remover, esvaziar, desativar: **siempre rojo** |
| Fantasma | `btn btn-ghost` | acciones terciarias sin peso visual |
| WhatsApp | `btn btn-whatsapp` | abrir WhatsApp, reconocible en verde |

Deshabilitado: gris plano (`disabled-bg`/`disabled-text`) en **todas** las
variantes. Un primario deshabilitado nunca se ve naranja apagado: si parece
activo, está mal. Foco visible: outline naranja único de 2px; el campo
enfocado además tiñe su borde de acento. Checkboxes de 18px con
`accent-color` del sistema.

## Tarjetas y campos

Toda tarjeta es `.panel` (fondo `card`, borde `line`, radio y sombra de
token). La jerarquía se marca con `card-deep`/`card-hover` y elevación, no
con colores nuevos. Filas de tarjetas con `align-items: stretch` y altura
completa: nada de 150/200/350px en la misma fila ni vacío estructural; el
contenido manda el ancho (campos con tope, p. ej. búsqueda ≤ 34rem,
contraseñas y motivos ≤ 28–34rem, nunca 680–1080px).

Formularios y filtros comparten grid: `.scope-grid` para
Cliente/Contrato/Mês, `.form-grid` para el resto. Etiquetas sobre el campo,
`text-xs text-muted`, una sola medida. Fechas y horas se escriben en pt-BR
con campo propio (`BrDateField` DD/MM/AAAA, `BrTimeField` HH:MM): una sola
lectura, sin control nativo en otro idioma ni lectura duplicada debajo.

## Mensajes dentro de la aplicación

Todo mensaje que se dibuja dentro de un módulo —error, aviso, estado o
texto explicativo— es un panel legible, nunca texto de color suelto sobre
la tarjeta. Sistema único `.inline-message` con variantes
`--danger`/`--warn`/`--success`/`--info`: fondo y borde semánticos de
token, 14px, interlineado 1.5 y contraste ≥ 8:1. Errores de campo,
duplicados y validaciones usan el mismo panel. Las notas explicativas
viven en 13px como mínimo con texto `soft`; los párrafos de explicación
en 14px. Diálogos (`.dialog-message`) y notas al pie de la mascota siguen
la misma regla.

## Datos: una sola forma

- Estado del fechamento: píldora `.status` con etiqueta pt-BR
  (Rascunho/Enviado/Faturado/Pago), nunca el código crudo (`PAID`).
- Mes: `MM/AAAA` en pantalla; `AAAA-MM` solo en datos/payloads.
- CNPJ siempre con máscara `00.000.000/0000-00`.
- Sin jerga técnica con peso de operador: hashes fuera de las etiquetas,
  modelo de IA como nota pequeña, «Instruções da mascote» (no «Prompt
  Mestre» como título).
- Ayuda: el mismo botón «Ajuda» en todos los módulos; cabecera de módulo
  `.module-head` con h1 de 1.35rem en todos, incluido Suporte.
- Orden de clientes natural (`pt-BR`, numérico): QA 1, QA 2, QA 10.

## Mascota y popovers

La mascota ayuda, no compite: su popover es compacto (≤ 17rem), se
autocierra, la invitación al tutorial se ofrece **una vez por sesión** (no
por módulo) y «Agora não» se recuerda entre módulos. Ningún aviso tapa la
acción principal de forma persistente.

## Densidad

Una densidad objetivo: listas consultables compactas (tarjetas de histórico
con hechos en grid, sin frase repetida por tarjeta), sin desiertos de
500px junto a columnas saturadas. Si una pantalla necesita scroll interno
y otra está mitad vacía, el layout está mal repartido.

La barra de desplazamiento es parte visible del panel, no un overlay que
aparece al pasar el ratón: el shell ocupa el viewport, el área de módulo
(`.app-main`) desplaza en vertical con barra permanente y contraste
suficiente cuando el contenido excede, y la misma barra se usa en menú,
tablas, listas, diálogos, tutorial y chat de la mascota.
