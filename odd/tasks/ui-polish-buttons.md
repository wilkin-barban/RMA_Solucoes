# Interface polish: button rows, photo manager and general spacing

Objective: audit every screen for crowded, wrapping or misaligned button rows, fix the worst ones, and refresh the tutorial images. Branch `main`.

## Specs

- S1: «Verifica todas las foros de lá interfaz y mejora un poco el ordenamento y la disposicion de los botones, trata que no se pisen unos con otros, que queden aliniados, principalmente en vistas donde aparecen muchos de ellos, como el la vista del manejos de las imágenes».
- S2: Action cells in dense tables never wrap or collide: buttons keep their label on one line, align to a consistent edge, and the row height stays uniform.
- S3: The parts and photos manager is a real gallery: a grid of thumbnails with the action under each photo, and a clear, aligned upload target per side, instead of a button squeezed under a thumbnail.
- S4: Repeated action groups across modules share one visual rhythm: same gap, same height, no button shrinking below its label.
- S5: Narrow screens keep every action reachable without horizontal collisions; the table scrolls instead of crushing the buttons.
- S6: No behavior changes: same handlers, same labels, same permissions and disabled states.
- S7: Existing tests keep passing and the layout rules are pinned where a regression is cheap to catch.

## Tasks

- T1 [S2,S4,S5] — Table action cells and shared button-row rules; done.
- T2 [S3] — Photo gallery layout with aligned thumbnails and upload controls; done.
- T3 [S1] — Audit the remaining screens for collisions; done.
- T4 [S1] — Recapture affected screens and update the tutorial PDF; in progress.

## Log

- L1: «Verifica todas las foros de lá interfaz y mejora un poco el ordenamento y la disposicion de los botones».
- L2: The audit script walked all eight modules at 1440 and 390 looking for buttons that wrap, shrink below their label, overflow their parent or overlap a sibling. It found real problems only in the entry list (three buttons wrapping inside a narrow table cell) and in the parts panel (a delete button squeezed under a 96 px thumbnail, upload inputs of different widths).
- L3: `Lançamentos` now uses a compact table: date and machine share one cell, the time window is one column, and the actions are one non-wrapping row whose delete action is an icon with an accessible name. The month column got the wider side of the grid, so the table and the parts panel have room.
- L4: The parts panel is a card with its own header and action row; the photo manager is two labelled columns with a thumbnail grid, one full-width action per photo and a uniform upload target that states the remaining slots.
- L5: Shared rules (`.actions-row`, `.actions-row-start`, `.icon-btn`, `.photo-*`) replace ad-hoc `flex gap-2` rows in contracts, rates, holidays and history, so the same spacing and height applies everywhere.
- L6: Suite 468/468 and all web tests 202/202 green; measured at 1440 and 390 with zero overlaps and zero horizontal overflow.
