# Manual payment and holiday controls
Objective: implement manual payment validation and holiday controls without deployment.
Risk: items 1 (payment records), 3 (existing API/UI contracts) and 4 (concurrency). Strict RED → GREEN → refactor; synthetic isolated tests.

## Specs
- S1: «si, avanza con ella y con los controles de feriados».
- S2: «Rechazar hasta corregir (recomendado)»; «Total de factura externa (recomendado)»; «Completar CNPJ primero (recomendado)».
- S3: «Conservar historial y exigir nueva confirmación».
- S4: «Obligatoria y única (recomendado)»; «Solo facturado y con factura registrada».
- S5: «el calendario de feriados esta bien por el momento, el administrador puede agregar mas si asi lo desea o editar los que ya estan en la BD».

## Tasks
- T1 [S1,S2,S3,S4] — Implement payment API, durable audit/history and concurrent validation; route worker + verifier; commit pending.
- T2 [S1,S2,S3,S4] — Implement payment UI for closing and wizard; route parent/worker + verifier; commit pending.
- T3 [S1,S5] — Implement holiday editing and enabled controls; route parent/worker + verifier; commit pending.
- T4 [S1-S5] — Integrated verification and native reviews; route parent + verifier; commit pending.

## Log
- L1: «si, avanza con ella y con los controles de feriados».
- L2: User chose «Rechazar hasta corregir (recomendado)», «Total de factura externa (recomendado)», «Completar CNPJ primero (recomendado)», «Conservar historial y exigir nueva confirmación», «Obligatoria y única (recomendado)» and «Solo facturado y con factura registrada».
- L3: Existing clients may have null CNPJ; user chose to require completion before payment. Existing legacy closing states and frozen snapshots must remain compatible; retain evidence of payments across reopening. No production access, push, or deploy.
- L4: T1 initial RED 9/10 then focused GREEN; verifier found legacy payment evidence loss and PAID invoice mutability. Second iteration addressed covered cases, but full suite failed 4/259: three partial legacy schemas lacked monthly_closings; one concurrency test hit SQLITE_BUSY without a stack. Re-verifier found four further blockers: PAID legacy with all payment fields null, collision of synthesized ID, unproven non-PAID legacy provenance, and ordering by legacy timestamps. Subsequent suite 265/265 passed, but a further independent review identified non-additive interim table reconstruction, possible arbitrary ID collisions, migration ordering and a concurrent new-DB initialization race. Corrections are in progress; no delivery.
