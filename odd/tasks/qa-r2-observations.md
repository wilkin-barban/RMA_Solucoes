# QA reaudit R2 — observations and the holiday date

Deliver what the second audit still lists outside the five findings: the seven V2 observations, the
holiday date field the owner asked for, and the two live checks that its round could not run.

## Specs

- S1: «vamos a remediar el problema de frcha de feriados y todo lo que quede pendiente que este descrito en el informe /home/wilkin/adjuntos/Informe-QA-Central-Noturna-R2.pdf»
- S2 (R2 §3 OBS-01): «El pie de Visão geral muestra "Abono+ visitas" sin espacio antes de `+`, mientras en Parámetros aparece "Abono + visitas". Cosmético.»
- S3 (R2 §3 OBS-02): «Guardar QA5 tardó ~10 s con el botón en "Salvando…". Completá bien, pero el guardado de cliente fue lento. Anotar si se repite.» R2 §6: «Investigar por qué guardar un cliente tardó ~10 s una vez; si se repite, mostrar progreso y evitar doble clic.»
- S4 (R2 §3 OBS-03): «El aviso de "fecha de otro mes" habla de falta de vigência, no de otro mes. Al poner 30/11/2026 la previa dice "O cálculo não foi concluído. Não há vigência de tarifas para 2026-11-30; cadastre uma vigência que cubra a data da visita e tente novamente."; no menciona que la fecha pertenece a otro mes.»
- S5 (R2 §3 OBS-04): «La previa de edición dice "visitas cobradas: 5" incluyendo la propia visita. El valor no se duplica, pero el conteo del contexto incluye la visita que se está editando.»
- S6 (R2 §3 OBS-05): «El formulario de fatura no tiene campo de vencimiento y el de pago no tiene campo de fecha. El vencimiento se deriva (emisión + 30 días del plazo del contrato) y la fecha de pago es la del día de ejecución. No hay forma de registrar un vencimiento o una fecha de pago distintos.»
- S7 (R2 §3 OBS-06): «El formulario "Novo atendimento" sigue visible en Lançamentos con el mes en SENT. No se intentó guardar nada por esa vía; el bloqueo H31 se verificó en el botón Editar y en el panel Peças. Queda sin probar si el formulario lateral permite guardar con el mes cerrado.»
- S8 (R2 §3 OBS-07): «La descarga directa del PDF A4 (blob) no se disparó en dos intentos; el artefacto se guardó imprimiendo la página del visor. El "Baixar PDF interno" de Histórico sí descargó en los tres meses. No se pudo distinguir si es limitación de la herramienta o del panel; no se registra como defecto del panel.»
- S9 (R2 §3, no verificados): H26 «la columna Valor de Lançamentos mostraba "…" tras subir fotos» y H36 «texto de ayuda del pago manual cortado en pantalla» no se pudieron re-verificar en vivo porque los tres cierres quedaron PAID.

## Tasks

- T1 | S1 | Holiday date reads DD/MM/YYYY, from a shared field | inline | verified | commit: `893df92`.
- T2 | S2 | "Abono + visitas" with its space in Visão geral | inline | verified — the tree already rendered the space; pinned | commit: `e541126`.
- T3 | S3 | Client save: cause of the ~10 s wait, progress and no duplicate submit | inline | not a defect — button disabled, in-flight guard, index lookup; no O(n), no backup | no commit.
- T4 | S4 | Preview notice names the other month | inline | verified | commit: `b10ce97`.
- T5 | S5 | Edit preview does not count the edited visit | inline | verified | commit: `b10ce97`.
- T6 | S6 | Due date on the invoice form and date on the payment form | inline | verified | commit: `70777f5`.
- T7 | S7 | Closed month blocks the side "Novo atendimento" form too | inline | verified | commit: `da13788`.
- T8 | S8 | A4 download path proven or explained | inline | explained: the button opens a viewer (its label) and the download lives in Histórico; object URL now released | commit: `e533ce8`.
- T9 | S9 | H26 and H36 re-verified against a non-paid closing | inline | H26 re-verified by its focused test; H36 not reproducible from the source | no commit.
- T10 | Full build, OpenAPI and suite | inline | verified — 790/790, `check:openapi` exit 0.

## Slice boundary

Two reviewable slices are stacked on this branch. Slice 1 (`d2fd4c3`..`28ee6c7`) delivers the five
findings the R2 table still listed. Slice 2 (`893df92`..this commit) delivers the observations, the
holiday date and the re-verifications. Publishing may split them into two PRs at that point; nothing
here is pushed.

## Log

- L1: The request above, verbatim.
- L2: R2 §3 read in full: the table still lists H05, H32, H33, H02 and V2-H08 (delivered in `fix/qa-r2-remaining`), the seven V2-OBS rows, and H26/H36 as not verifiable live that round. §6 prioritises OBS-06, OBS-05, OBS-03, OBS-04, OBS-01, OBS-02, OBS-07 and H26/H36 in that order.

- L3: T1 in `893df92`: the holiday date shares `components/BrDateField.jsx` with the vigência form. RED: the new holiday test failed against `type="date"`. GREEN: 21/21 `holidays-interactions`, 23/23 with the vigência and render pins. The shared field is the one the invoice and payment dates use in T6.
- L4: T2 in `e541126`: `App.jsx:428` already renders `Abono + visitas`; no other concatenation exists in the tree, so the audited build was behind. The pin now fails if the space disappears.
- L5: T4/T5 in `b10ce97`: the preview context takes the edited row out using the API's own definitions, and a refused preview for another month names the month. RED: 2 new cases failed; one existing fixed-contract case caught a first attempt that derived counts from the visits list instead of subtracting the edited one. GREEN: 12/12 `visit-preview`, 32/32 with the adjacent entries suites.
- L6: T7 in `da13788`: the side form reads the selected month's closing once and disables its fields with the sentence the Editar button uses. RED: the new case failed with the field enabled. GREEN: 5/5 `entries-closed-month`. Limit: the guard is a client read of the closing; the API refusal stays as the last line.
- L7: T8 in `e533ce8`: the A4 button opens a blob in a viewer (its label), the download lives in Histórico; the object URL was never released and is now revoked after a viewer could read it. The new test pins the viewer path; the delayed revocation is not timed in a test.
- L8: T6 in `70777f5`: `dueDate` optional on the invoice (empty keeps the contract term) and `paidAt` optional on the payment (empty keeps the moment of registration). The payment contract in `packages/contracts` publishes `paidAt`; the OpenAPI was regenerated, not hand-edited. RED: the invoice case and the payment case failed. GREEN: 2/2 invoice, 36/36 payment, 50/50 with the PDF flow, 24/24 contracts, `check:openapi` exit 0. Two payload pins were updated because an invoice correction now keeps its registered due date and a payment carries the received day.
- L9: T3 measured instead of assumed: six `POST /api/clients` against the test database took 8.7, 3.2, 2.7, 2.6, 3.4 and 1.8 ms. The panel already disables the button, keeps an in-flight guard and the backend looks up a functional unique index without O(n) work or a backup copy. The ~10 s the audit saw is not reproducible here; it belongs to the deployed environment, not the handler.
- L10: T9: H26 re-verified by `entry-amount.test.mjs` (4/4: a recalculation keeps the amount on screen marked as updating, a failure keeps it with the reason, a first failure never shows an ellipsis). H36 is not reproducible from the source: the sentence is complete in the paragraph and nothing clamps it; only a real browser pass can close it.

- L11: T10: `@rma/contracts` and `@rma/web` build, `check:openapi` and `npm test` give 790/790 with exit 0. One earlier run failed `session-expiry.test.mjs:809` (the shell was not mounted yet after the helper's eight fixed ticks) while the same file passes alone 60/60 and the whole suite passes on rerun; that is a load-dependent wait in the test, not a regression from this slice. `npm run build` as a whole still fails before this work because `packages/site` needs Node >= 22.23.4 and the box runs v22.23.2.

## Second request

- S10: «endurece la corrida en session-expiry.test.mjs:809, remedia la fecha de visita y sube a Node ≥ 22.23.4 para Astro y asi verificar el R2, el viewport móvil y el re-chequeo de H38».
- T11 | S10 | Harden the shell mount wait in `session-expiry` | inline | verified | commit: `e6b12ea`.
- T12 | S10 | Visit date read as DD/MM/YYYY in the form and the wizard | inline | verified | commit: `791f39d`.
- T13 | S10 | Node ≥ 22.23.4 so the Astro build runs | inline | verified — Node v22.23.5 installed under `~/.local/node` (tarball, checksum matched), whole `npm run build` passes.
- T14 | S10 | Live verification of the mobile viewport and H38 | inline | verified in Chromium at 390×844 and en-US.
- L12: T11: `renderShell` waited eight fixed ticks, so a loaded suite could assert before the shell mounted. It now waits until the rendered output stops changing, bounded at 3 s, which also covers the login and profile-retry screens. 60/60 alone, twice.
- L13: T12: the visit date and the wizard date use `BrDateField`. The segment damage H12 defended against cannot happen without segments; the 2000–2100 window and its wording are kept, now fed by the typed text. Updated pins: `date-input` (assertions follow the pt-BR text), `field-reading-visibility` (the date reads itself; only times keep a labelled reading), `holiday-warning`, `overnight-visit`, `visit-preview`, `entries-closed-month`. GREEN: 790/790.
- L14: T13: Node v22.23.5 installed in `~/.local/node` from the official tarball (sha256 verified against SHASUMS256.txt); `PATH` prefixed for builds. `npm run build` now completes, Astro included.
- L15: T14 mobile, Chromium 390×844, real API with a seeded local database: no document-level horizontal overflow in any module (390/390), the sidebar becomes a horizontal row 390 wide, the overview KPI grid resolves to two columns (173px+173px), cards stack full width, the entries table keeps its own scroll region. Screenshot `/tmp/qa-web/overview-390.png`. No console or page errors.
- L16: T14 H38: with the API on a 6 s access-token TTL, a real browser stayed signed in across two token lifetimes and then navigated to Histórico with the shell open and no login screen or notice, so the transparent renewal works; the login response reports `sessionExpiresAt` 8.0 hours ahead, not 30 minutes. The original ~30-minute event is not reproduced; the session-length mechanism is verified live.
- L17: T14 date: with the browser in **en-US**, typing `01/12/2026` into the visit date kept that reading on screen and the preview request carried `date: "2026-12-01"` — 1 December. The locale defect is gone at the live level for the visit, which was the last field reading dates by browser locale in this flow.
- L18: Observation, not fixed: the month selector is still a native `input[type=month]` and renders its reading in the browser's language ("December 2026" under an English Chromium). It parses nothing, so it cannot store a wrong month, but its reading is not pt-BR.

## Month scope

- S11: «si, conviertelo a pt-BR».
- T15 | S11 | Month scope read and typed as MM/AAAA | inline | verified | commit: `bfb13d8`.
- L19: T15: the scope month is a native `input[type=month]`, which prints in the browser language. It now uses `BrDateField` in month mode with `monthInputBR`/`maskMonthBR`/`parseMonthBR`, so the reading is `10/2026` and the API receives `2026-10`. RED: the new scope test failed on the missing exports, then on the notice. GREEN: 2/2 new.
- L20: T15 also fixed a real defect the pins caught: when the caller ignores a change (a locked scope during a pending payment), the field kept text the panel never accepted, so retyping the same month did nothing. The field now follows the caller's value on every render.
- L21: T15 live, Chromium en-US: the field is `type="text"`, typing `102026` leaves `10/2026`, and the summary requests move from `months/2026-12` to `months/2026-10`. Screenshot `/tmp/qa-web/month-pt-br.png`.
- L22: T15 the mount wait needed one more guard: stability alone stopped at "Restaurando sessão…" because that screen pauses while a promise resolves. It now requires the original eight ticks and then two quiet snapshots. 66/66 across `session-expiry` and `history-module`.

## Delivery

- L23: The owner asked to merge, publish and deploy everything to main. `fix/qa-r2-observations` (which contains `fix/qa-r2-remaining`) was fast-forwarded into `main` at `35e3c9f` after `npm run check` on main passed with Node v22.23.5: build (Astro included), `check:openapi` and 792/792. Native assessment of the whole range `fd3dc40..35e3c9f` returned medium risk with review not due, so the pre-delivery guard was satisfied.
- L24: Published: `git push origin main` moved `fd3dc40..35e3c9f`.
- L25: Deployed with `scripts/deploy.sh` and the host environment file; the first run without `RMA_EDGE=1` left the web container only on `rma_solucoes_default`, so nginx could not resolve `rma-web` and the public URL answered 502. Re-run as `RMA_EDGE=1 scripts/deploy.sh` (the documented overlay): both services healthy, image tag `20261208T231715Z` recorded for rollback.
- L26: Production verified: `https://rmasolucoes.duckdns.org/app/` and `/api/health` answer 200, and the served bundle (`/app/assets/index-9f4NmpEB.js`) contains `DD/MM/AAAA`, `MM/AAAA`, `não é um mês do calendário`, `Mensal fixo` and `Abrir PDF A4`, so the deployed build carries this work.
- L27: The retention report (dry run by design) suggested deleting two old image tags; nothing was applied. `docker system df` failed with a missing snapshot inside the daemon, reported by the script and not propagated.
