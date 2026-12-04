# Parameters master-detail

Objective: restructure `Parâmetros & clientes` into a master-detail layout where the selected contract owns its rates, so a vigência can no longer be read as a global setting. Branch `main`.

## Specs

- S1: «vamos con B2 maestro-detalle».
- S2: The module renders two columns on wide screens: left a client list, right everything that belongs to the selected contract. On narrow screens the same content stacks with the client list first.
- S3: The rates block lives inside the selected contract's detail area, below the contract summary, and its heading names the client and the contract, so the scope is visible without reading copy.
- S4: With no client or no contract selected, the detail area shows an actionable empty state that names the missing step and offers the action (create a contract), instead of a rates table and a creation form with defaults.
- S5: Holidays stay in the module but are labelled as global and visually separated from the contract detail, so they never look like part of the selected contract.
- S6: Existing behavior is preserved: CNPJ validation, contract create/edit/trash, rate create/edit/delete, retainer rate warnings, holiday locking and conflict handling, creation disabled when the contract does not belong to the client, and all current accessibility labels the tests rely on (the rate scroll region label stays "Histórico de tarifas por vigência").

## Tasks

- T1 [S2,S3,S6] — Master-detail structure and contract-scoped rates heading; done; render tests.
- T2 [S4,S5] — Empty detail state and global-holidays separation; done; render tests.
- T3 [S1] — Suite, browser QA desktop and mobile, close; done.

## Log

- L1: «vamos con B2 maestro-detalle».
- L2: Options A, C, D, E and F from the delivered report are folded into this layout: explicit scope in the rates heading (A), a single numbering/breadcrumb (C), readable contract labels (D), actionable empty state (E), and separated consult/create blocks (F).
- L3: Layout is now `MasterDetail`: clients on the left (sticky on wide screens), the selected contract plus its rates on the right. `Parameters.jsx` renders `ContractPanel` then `ContractDetail` around `RatesPanel`, and holidays moved to a `parameters-global` block with its own copy stating they do not belong to the selected contract.
- L4: `contractLabel` gives every contract a readable name from data: modality plus the earliest vigência, or the creation month when no vigência exists yet, so two hourly contracts of one client never look identical. `GET /api/contracts` now includes the existing `created_at` as `createdAt`; no new column and no behavior change.
- L5: Numbering removed from the panel titles; the chain banner is the only progress indicator and now says "Tarifas" instead of "3. Vigências".
- L6: Without a client, or without a contract for the client, the detail shows an actionable empty state and never renders a rates table or a creation form with defaults.
- L7: Suite 465/465; browser QA 11/11 at 1440 and 390 (heading names the scope, copy states the scope, rates follow the selected contract, holidays marked global, no horizontal overflow).
