# Existing design systems — baseline

This records existing source values before the public-site Obsidian implementation. The public site and Central Noturna are distinct; the requested new `DESIGN.md` supersedes the public-site baseline, not the app.

## Public site colors and motion

| Token | Value | Source |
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

## Central Noturna colors and type

| Token | Value | Source |
| --- | --- | --- |
| `--color-night` | `#0C1821` | `packages/web/src/styles.css` |
| `--color-card` | `#17323E` | `packages/web/src/styles.css` |
| `--color-rail` | `#10232E` | `packages/web/src/styles.css` |
| `--color-header` | `#0F2942` | `packages/web/src/styles.css` |
| `--color-accent` | `#E86F1A` | `packages/web/src/styles.css` |
| `--color-ink` | `#08141F` | `packages/web/src/styles.css` |
| `--color-muted` | `#9FB3BF` | `packages/web/src/styles.css` |
| `--font-sans` | `'IBM Plex Sans', ui-sans-serif, system-ui, sans-serif` | `packages/web/src/styles.css` |

## Prototypes

| Token | Value | Source |
| --- | --- | --- |
| `--dash-ease` | `cubic-bezier(.16,1,.3,1)` | `prototypes/app-dashboards.css` |
| `--ease` | `cubic-bezier(.16,1,.3,1)` | `prototypes/site-variants.css` |

## Existing component rules

Public site: button min-height 46px, cards radius 8px, machine pills radius 999px, header and hero use shadows. Source: `packages/site/src/styles/global.css`. These are baseline, not the requested new design.

Central Noturna: panels radius 12px; fields and buttons radius 9px; status pills radius 999px. Source: `packages/web/src/styles.css`. This app is outside the requested redesign.
