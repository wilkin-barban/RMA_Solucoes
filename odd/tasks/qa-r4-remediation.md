# QA round 4 remediation — Central Noturna

Ten findings from `Informe-QA-Central-Noturna-R4.pdf` (production pass at `main@564d7d5`), fixed on
`fix/qa-r4-remediation`. Two of them (R3-H06, H47) were closed in round 3 and are re-opened here
because the audit measured them on the build from before the redeploy or with approximate pixels.

## Specs

- S1. "Esvaziar contratos" removes every contract in the trash and records a definitive deletion;
  "Esvaziar clientes" no longer blocks with "Não é possível esvaziar clientes que ainda possuem
  contratos. Esvazie os contratos primeiro." when those contracts are already in the trash, and
  "Esvaziar toda a lixeira" does both. A failure names the action ("Não foi possível esvaziar a
  lixeira. Nada foi removido; tente novamente."), never "Não foi possível concluir a operação.
  Verifique os dados e tente novamente."
- S2. "Valor recebido (R$)" reads the pt-BR comma: typing "5525,17" shows R$ 5.525,17 and sends
  integer cents, never "552517" and never the artifact "5525.169921875". Verified on a BILLED
  closing of R$ 5.526,17; the paid closings of QA10/QA11 are never reopened.
- S3. The 8,76 MB photo renders its thumbnail in Peças and in the equipment history without waiting
  for the full image; the viewer keeps the full photo.
- S4. The 11/2026 "Contrato sem fechamento" notice reaches QA1 `6770cc0b` and QA4 `3f462ebb`, and the
  reason they had none is stated.
- S5. The received date in the Fechamento payment history (and in step 3 of the guided closing)
  shows the typed date — 07/12/2026, not "06/12/2026, 22:32:18".
- S6. The Histórico client filter matches the client: "Cliente Teste QA 1" returns 2, not 5.
- S7. The "Contrato selecionado" footer reflects the module in view instead of staying on an old
  contract.
- S8. A vigência row never shows an end earlier than its start: with 01/12/2026 and 13/01/2026, the
  13/01 row shows its own end, not "Até 30/11/2026".
- S9. After reactivating a holiday, the Valor column keeps the last amount visible during the
  recalculation instead of showing "…".
- S10. The entry delete "✕" measures at least 44×44 px.
- S11. Nothing in this round touches calculations or totals (R$ 5.526,17 / R$ 1.125,00 /
  R$ 2.778,00), the real clients, QA1/QA2/QA4/QA5/QA7/QA8/QA10/QA11, the trash contents (QA12 and
  its two contracts stay as evidence), or the already-fixed R3-H01, R3-H02, R3-H03, R3-H05, R3-H08,
  the comma in the contract fields, H32, H33, H30, H31 and H37.

## Tasks

- T1 | S1 | Purge the trash: trashed client with its contracts, clear message on failure | inline | commit: `05c125a`
- T2 | S2 | Pin the pt-BR comma of the payment amount on a BILLED closing | inline | commit: `05c125a`
- T3 | S3 | Thumbnail of a large photo | delegated writer (gentle-ai-worker) | commit: `82e950e`
- T4 | S4 | The two fixed contracts without the unclosed notice | inline | verified: both notices exist and were dismissed, not omitted (no code change)
- T5 | S5 | Received date one day earlier | inline | commit: `82e950e`
- T6 | S6 | Client filter by substring | inline | commit: `82e950e`
- T7 | S7 | Stale "Contrato selecionado" footer | inline | commit: `82e950e`
- T8 | S8 | Vigência end before its start | inline | verified: impossible range, the schema already refuses it; invariant pinned (no code change)
- T9 | S9 | "…" during the holiday recalculation | inline | commit: `82e950e`
- T10 | S10 | Entry delete "✕" at 44×44 | inline | verified live at 44×44 on 1920×1000, 1440×900 and 390×844 (no code change)
- T11 | S11 | Full build, OpenAPI, suite and the R4 evidence | inline | verified — 821/821, build (Astro included) and `check:openapi` pass | commit: `82e950e`, `f4a1c9b`

## Log

- L1: the owner's request, verbatim:

  "Olá! Segue o relatório da quarta rodada de QA da Central Noturna (Informe-QA-Central-Noturna-R4.pdf,
  em espanhol; os textos do painel estão em pt-BR). O painel já roda o build de remediação
  (main@564d7d5). Por favor, corrija os itens abaixo, nesta ordem:

  1. R4-H04 (Médio) — O purge da Lixeira falha (regressão: na v3 o mesmo caminho funcionou).
  "Esvaziar contratos" devolve "Não foi possível concluir a operação. Verifique os dados e tente
  novamente." e não registra nada; "Esvaziar clientes" bloqueia com "Não é possível esvaziar
  clientes que ainda possuem contratos. Esvazie os contratos primeiro." mesmo com o contrato já na
  lixeira. QA12 e 2 contratos ficaram presos na lixeira.
  2. R3-H06 (Médio, parcial) — A vírgula pt-BR já funciona nos campos de valor do contrato, mas o
  campo "Valor recebido (R$)" do pagamento (number input) ainda convertia "5525,17" em "552517" com
  o artefato interno "5525.169921875". Aplique o mesmo tratamento dos campos de texto a esse campo.
  Para verificar, use um fechamento em BILLED no seu ambiente — não reabra os fechamentos pagos de
  QA (QA10/QA11).
  3. R3-H04 (Baixo) — A miniatura da foto grande (8,76 MB) nunca renderiza a prévia, nem após o
  redespliegue: após ~20–25 s o texto "Carregando foto…" some do DOM e surge o botão "Ampliar Foto
  depois" com um <img>, mas a imagem nunca pinta. O arquivo está salvo (Depois 3/5). Investigue a
  geração de miniaturas para arquivos grandes.
  4. R3-H07 (Baixo) — Faltam os avisos "Contrato sem fechamento" de 11/2026 dos fixos de v1/v2
  (QA1 6770cc0b e QA4 3f462ebb). O fixo de QA10 (R4) TEM aviso, então o job não exclui fixos em
  geral — verifique por que esses dois não geram aviso.
  5. R4-H03 (Baixo) — A data de recebimento do pagamento aparece com um dia a menos no histórico de
  pagamentos do Fechamento (07/12 digitado → "06/12/2026, 22:32:18"). O valor salvo está correto (o
  PDF A4 e o Histórico mostram a data certa); provavelmente conversão de meia-noite UTC para −03.
  6. R4-H05 (Baixo) — O filtro por cliente no Histórico casa por substring: "Cliente Teste QA 1"
  retorna 5 resultados (QA1, QA10 e QA11).
  7. R4-H06 (Baixo) — O rodapé "Contrato selecionado" ficou desatualizado em "Por hora" após
  separar os alcances por módulo; não acompanha nenhuma seleção atual.
  8. R4-H01 (Baixo) — Com duas vigências, a linha 13/01/2026 mostra "Até 30/11/2026" (fim anterior
  ao início, impossível).
  9. R4-H02 (Baixo) — Após reativar um feriado, a coluna Valor mostra "…" por alguns segundos durante
  o recálculo; o último valor deve permanecer visível.
  10. H47 (Baixo) — O "✕" de excluir lançamento mede ~38×40 px; suba para 44×44 px no mínimo.

  Regras:
  - Não mexer em cálculos nem totais (todos exatos: R$ 5.526,17 / R$ 1.125,00 / R$ 2.778,00).
  - Não tocar nos clientes reais (Mercado Bom Dia, Padaria Aurora) nem em
  QA1/QA2/QA4/QA5/QA7/QA8/QA10/QA11.
  - Não quebrar os itens já corrigidos: R3-H01, R3-H02, R3-H03, R3-H05, R3-H08, a vírgula nos campos
  de contrato, H32, H33, H30, H31 e H37.
  - Não purgar nem mexer na Lixeira (QA12 e os 2 contratos ficam como evidência); teste o purge com
  dados próprios descartáveis.
  - Não reabrir fechamentos pagos.
  - Ao terminar, relate o que mudou em cada item e como foi verificado (testes, suite)."

- L2: T1 `05c125a`. The purge did not fail on the backup (five `trash-*.sqlite` snapshots exist from
  the audit's attempts) and did not fail on the contract rule: production holds `0b4e816e` with 1
  rate schedule **and 1 notifications row**, plus the clean `218906d7`. The route deleted the rate
  schedules but not the notice, so `SQLITE_CONSTRAINT_FOREIGNKEY` aborted the single transaction —
  which is why the clean contract was not purged either and no audit event was written. Now every
  row pointing at the contract goes first (notifications, entries, closings, rates), a trashed
  client takes its trashed contracts (a contract cannot outlive its client), and "Esvaziar
  clientes" blocks only on a contract that is still live. The generic message became
  `purge_failed`: "Não foi possível esvaziar a lixeira. Nada foi removido; tente novamente."
- L3: T2 `05c125a`. The payment amount field was already a pt-BR text field since `651ab2f`; the
  audit tested the pre-redeploy build. The pin now uses a BILLED closing of R$ 5.526,17: "5525,17"
  stays grouped as 5.525,17 and travels as 552517 cents, "5526,17" as 552617 cents, never the float
  artifact.

- L4: T3 `82e950e`. The stored file is intact: it ends with the JPEG EOI marker and decodes as
  3360×2520 (8,5 Mpx), well inside Chromium's limits, so neither the upload nor the decode budget was
  the cause. The defect was the grid's own order of operations: it pointed `<img>` at the full-size
  blob and only then built the small bitmap, so when that step failed or hung the tile kept an image
  that never paints — after "Carregando foto…" had already left. `photoPreview.js` now builds the
  preview first (bitmap with `resizeWidth`/`resizeHeight`, then an `Image`-decoder fallback, both
  bounded by a timeout) and only then renders the tile; the grid never points at the full image, and
  a failure states itself with "Tentar novamente". The equipment history had no preview path at all
  and now uses the same helper. Live proof: a 3,9 MB 3360×2520 upload shows a 240×180 `data:` preview
  in Peças while the viewer decodes the original (3360×2520, `blob:` source).
- L5: T4, no code change. Production holds the 11/2026 `missing_closing` row for both contracts —
  `6770cc0b` dismissed at 2026-12-05T04:11Z and `3f462ebb` at 2026-12-08T15:24Z — with
  `resolved_at` null. The job never skipped them: an operator dismissed them, and a dismissal is a
  decision the panel already honours across reloads (H40). The rule also never filtered by contract
  type (pinned in `billing-v2-notifications.test.mjs`).
- L6: T10, no code change. The ✕ measures exactly 44×44 CSS pixels in Chromium at 1920×1000 (the
  audit's viewport), 1440×900 and 390×844, with `44px×44px` in computed style and `devicePixelRatio`
  1. The ~38×40 in the report is an approximation from a screenshot, as the report itself says.
- L7: T8, no code change. The reported range is coherent: `13/01/2026` is January and
  `30/11/2026` is November, later than the start, and it is the day before the December vigência
  begins. Production has no `effective_to < effective_from` row, and the shared contract schema
  already refuses an inverted explicit range (`Effective end must not precede start`). Pinned in
  `resources.test.mjs` with the exact pair from the report.
- L8: T5 `82e950e`. The payment keeps the typed day plus a UTC timestamp, so reading the instant in
  −03 turned 07/12 into 06/12 22:32. The panel now reads the stored day (`dateBR` slices it) in the
  payment history and in the "Pagamento registrado em …" sentence.
- L9: T6 `82e950e`. The history filter matched any substring, so "Cliente Teste QA 1" also returned
  QA10 and QA11. It now matches names word by word; a trailing partial still completes a word
  ("Padar" finds "Padaria"), but a numeric token must match a whole word, because numbers identify.
- L10: T7 `82e950e`. The sidebar footer read the shared scope, which after R3-H02 no longer matches
  any module. It now names the module in view and shows that module's contract; confirmed live in
  Histórico and Equipamentos.
- L11: T9 `82e950e`. A refreshed row mounted fresh and showed "…" while its amount was recalculated.
  The last amount each entry showed survives the remount and stays visible marked as "atualizando",
  and `dataRevision` re-prices the visible rows when a holiday or a part changes the month. RED was
  observed by removing the cache seed (the test failed on "never dots while the value is known").
- L12: suite 821/821 with `npm run build` (Astro included) and `check:openapi` on Node v22.23.5.
  The equipment-history pin needed the decoder stubs its new preview requires (`f4a1c9b`).

## Delivery

- The whole round is one review unit of 695 authored lines in 5 commits on `fix/qa-r4-remediation`:
  `05c125a` (trash purge + payment amount pin), `9f4f695` (tracking), `82e950e` (photo preview, dates,
  filter, footer, recalculated amounts), `f4a1c9b` (equipment-history test), `724a615` (evidence).
  The slice is over the ~400-line guidance because the ten findings were requested and verified
  together; the commits keep the backend purge separable from the panel work for review.
