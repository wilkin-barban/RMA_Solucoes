# Equipment module improvements
Objective: make the fleet module show how equipment connects to contracts and visits, and improve day-to-day fleet management.
Risk: item 3 (panel/API contracts) and item 6 (visual regression coverage).

## Specs
- S1: Equipment belongs to a client; contract usage is shown through visits, not ownership.
- S2: Each equipment shows visit count, last visit, contracts used and an empty-history state.
- S3: A detail panel shows visit history and allows editing name/category without changing client when history exists.
- S4: Lançamentos shows the equipment names of each visit.
- S5: Users can filter by contract usage, search and sort the fleet.
- S6: Existing create/delete guards, categories and closed-month rules remain intact.

## Tasks
- T1 [S1-S3] done — usage aggregates and equipment history endpoint; tests.
- T2 [S1-S5] done — scope clarity, cards, detail, edit, filters/search/sort, visual polish.
- T3 [S4] done — equipment names in Lançamentos.
- T4 [S1-S6] done — 195/195 tests, visual QA and deployment.

## Log
L1: vamos a implementar las 8 mejoras que propones en el modulo

L2: Implemented all eight improvements: client-only fleet scope, usage/last visit/contracts on cards, detail with visits and editing, equipment column in Lançamentos, contract-usage filter, search/sort, empty states and visual polish. 195/195 tests; assessment reviewDue false.
