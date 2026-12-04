# Billing v2 — phase 6 (fresh start)

Objective: reset production operational data to start the project from zero, keeping the administrator account and the holiday calendar. Branch `main`.

## Specs

- S1: «vamos con la fase 6, quiero que los clientes y los contratos qu estan hoy en el proyecto los elimines, estos son de prueba y ya no estan acorde con los cambios que estamos teniendo en el proyecto, deja solamente los feriados que estan, vamos arrancar de 0 el proyecto».
- S2: The reset removes every operational record: clients, contracts, equipment, rate schedules, service entries and their materials/equipment/attachments, monthly closings, closing events, closing payments and payment ids, parts, part photos (rows and files), notifications, and audit events.
- S3: The reset preserves the administrator user, refresh sessions, MFA material, holidays (all 16 current rows, seeded and custom), the holiday revision counter and rate-limit bookkeeping. No holiday row may change.
- S4: The reset is irreversible and runs only with an explicit `--confirm`; without it the script reports what it would delete and exits without mutating anything. Before mutating it prints the database path and per-table counts, runs inside one transaction with foreign keys enforced, removes photo files, and checks `PRAGMA integrity_check` afterwards.
- S5: Existing behavior is preserved: the API still starts against the emptied database, the panel shows no clients or contracts, holidays remain listed, and the schema is unchanged.

## Tasks

- T1 [S2,S3,S4] — Reset script with dry-run and confirm, plus synthetic-database tests; worker; commit pending.
- T2 [S1] — Production reset: fresh backup, dry run on the live database, confirmed run, verification; parent; commit pending.
- T3 [S1,S5] — Suite, panel verification and close; parent; commit pending.

## Log

- L1: User request quoted verbatim in S1.
- L2: Scope confirmed interactively: delete all operational data **and** the 4 audit events; keep users, sessions, MFA material, holidays, revision counter.
