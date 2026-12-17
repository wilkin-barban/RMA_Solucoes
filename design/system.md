# Sistemas de diseño existentes — línea base

Esto registra los valores de origen existentes antes de la implementación Obsidian del sitio público. El sitio público y Central Noturna son distintos; el nuevo `DESIGN.md` solicitado sustituye la línea base del sitio público, no la aplicación.

## Colores y movimiento del sitio público

| Token | Valor | Fuente |
| --- | --- | --- |
| `--ink` | `#08141f` | `packages/site/src/styles/global.css` |
| `--navy` | `#0b1b26` | `packages/site/src/styles/global.css` |
| `--steel` | `#122b3a` | `packages/site/src/styles/global.css` |
| `--steel-2` | `#17323e` | `packages/site/src/styles/global.css` |
| `--amber` | `#e86f1a` | `packages/site/src/styles/global.css` |
| `--amber-light` | `#ff9b4d` | `packages/site/src/styles/global.css` |
| `--paper` | `#f4f7f8` | `packages/site/src/styles/global.css` |
| `--paper-2` | `#e9eff1` | `packages/site/src/styles/global.css` |
| `--line` | `#c9d6db` | `packages/site/src/styles/global.css` |
| `--line-dark` | `#274552` | `packages/site/src/styles/global.css` |
| `--muted` | `#556d7b` | `packages/site/src/styles/global.css` |
| `--on-dark` | `#dbe7ec` | `packages/site/src/styles/global.css` |
| `--ease` | `cubic-bezier(.16, 1, .3, 1)` | `packages/site/src/styles/global.css` |
| `--radius` | `8px` | `packages/site/src/styles/global.css` |

## Colores y tipografía de Central Noturna

| Token | Valor | Fuente |
| --- | --- | --- |
| `--color-night` | `#0C1821` | `packages/web/src/styles.css` |
| `--color-card` | `#17323E` | `packages/web/src/styles.css` |
| `--color-rail` | `#10232E` | `packages/web/src/styles.css` |
| `--color-header` | `#0F2942` | `packages/web/src/styles.css` |
| `--color-accent` | `#E86F1A` | `packages/web/src/styles.css` |
| `--color-ink` | `#08141F` | `packages/web/src/styles.css` |
| `--color-muted` | `#9FB3BF` | `packages/web/src/styles.css` |
| `--font-sans` | `'IBM Plex Sans', ui-sans-serif, system-ui, sans-serif` | `packages/web/src/styles.css` |

## Prototipos

| Token | Valor | Fuente |
| --- | --- | --- |
| `--dash-ease` | `cubic-bezier(.16,1,.3,1)` | `prototypes/app-dashboards.css` |
| `--ease` | `cubic-bezier(.16,1,.3,1)` | `prototypes/site-variants.css` |

## Reglas de componentes existentes

Sitio público: altura mínima de botón 46px, radio de tarjetas 8px, radio de píldoras de máquina 999px, la cabecera y el hero usan sombras. Fuente: `packages/site/src/styles/global.css`. Esto es la línea base, no el nuevo diseño solicitado.

Central Noturna: radio de paneles 12px; radio de campos y botones 9px; radio de píldoras de estado 999px. Fuente: `packages/web/src/styles.css`. Esta aplicación queda fuera del rediseño solicitado.
