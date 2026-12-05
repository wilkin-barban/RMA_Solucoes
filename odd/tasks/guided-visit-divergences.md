# Guided visit divergences — 04/12/2026

Objective: verify the seven divergences reported after the guided visit as Ronaldo (Mercado Bom Dia, 12/2026) and correct what is real. No invented data: every diagnosis below was checked against the production database and the live panel.

## Findings against production

| # | Report | Verified state | Verdict |
|---|---|---|---|
| D1 | No photo viewer in Lançamentos or Equipamentos | The viewer exists in Lançamentos (per part, Antes/Despues 5+5, JPEG/PNG ≤10 MB, magic-bytes check, delete per photo). It was hidden by a condition: the three Mercado entries of 12/2026 were saved **without a machine**, so the part form said "Associe uma máquina ao lançamento" and stayed disabled. The four `part.photo_added` audit events belong to the Padaria Aurora parts, both with photos (two of them 1×1 stubs from the first capture). Equipamentos listed part names but no photos. | Real gap in two places: the empty state was a dead end, and the equipment history did not carry photos |
| D2 | Parámetros 01/10/2026 vs Lançamentos 01/01/2026 | `rate_schedules.effective_from` is `2026-01-01` for both contracts; Parámetros renders 01/01/2026 and Lançamentos says "Vigência desde 01/01/2026". | Not reproducible. The 01/10 reading is the native date input showing `mm/dd` — the field is a *new* vigência form, not the stored row |
| D3 | Mi cuenta only offers "Definir uma senha" / "Excluir conta" | The panel has Nome completo, E-mail de acesso, Senha atual, Alterar senha, and Verificação em duas etapas (TOTP setup, recovery codes, disable). Neither "Definir uma senha" nor "Excluir conta definitivamente" exists in the codebase. | Not reproducible |
| D5 | Carnaval on 03/02 | No holiday on 2027-02-03. The seeded calendar excludes Carnival by design (optional day); 2027 Carnival is 09/02 and Easter Sunday is 28/03. | Not a defect; the date shown in a visit note is wrong |
| D6 | No fixed monthly contract | Contract type selector offers "Variável" and "Mensal fixo"; the fixed branch asks for the monthly fee. No fixed contract exists because none was created. | Option exists; nothing to fix |
| D7 | Only Ronaldo; "Edinaldo" | One user: `rmasolucoes@outlook.com.br` / Ronaldo, MFA off. | Correct; the docs still carried the old name |

## Specs

- S1: «Verifica y corrige las divergencias de la Central Noturna encontradas en la visita guiada del 04/12/2026 como Ronaldo, cliente Mercado Bom Dia, 12/2026».
- S2: The parts panel must never be a dead end: when the visit has no machine, it explains why and offers a direct action that opens the visit for editing.
- S3: The equipment history shows the photos of every part, not only its name, so a photo can be found from the machine too.
- S4: The architecture document names Ronaldo as the single administrator, with no second operator.
- S5: No data is invented and production example data is not rewritten to hide a diagnosis.

## Tasks

- T1 [S2] — Actionable empty state in the parts panel, with a test; done.
- T2 [S3] — Photos in the equipment history (API + thumbnails), with tests; done.
- T3 [S4] — Remove "Edinaldo" from the architecture document; done.
- T4 [S1] — Reproduce the full flow on 02/12 and capture it; done.

## Log

- L1: «Verifica y corrige las divergencias de la Central Noturna encontradas en la visita guiada del 04/12/2026».
- L2: Full flow reproduced on the Mercado Bom Dia visit of 02/12/2026: the visit had no machine, so the panel showed the new actionable empty state; the machine was associated through "Editar lançamento e associar máquina"; the part was created; both JPEGs were uploaded and both rendered at 1200 px. The same two thumbnails then appeared in the equipment history of Câmara Fria 1.
- L3: Freeze verified: after sending the month to SENT, the panel shows "O mês não está em rascunho", both file inputs are disabled, every delete button is disabled, and the two photos stay visible.
- L4: Captures in `/tmp/rma-diverge/`: `d1-01-sem-maquina.png`, `d1-06-fotos-carregadas.png`, `d1-07-equipamento-historico.png`, `d1-09-congelado.png`, plus `d3-conta.png`, `d2-parametros.png`, `d5-feriados.png`.
