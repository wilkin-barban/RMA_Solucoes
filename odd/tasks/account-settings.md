# Account settings
Objective: let the operator update full name, access email and password from the /app panel.
Risk: items 1 (credentials and access) and 3 (authentication contract).

## Specs
- S1: A "Minha conta" module lets the operator edit full name and access email, confirming the change with the current password when the email changes.
- S2: A password form requires the current password, validates the new password and confirmation, and revokes every refresh session after a successful change.
- S3: Emails are unique and normalized; the save buttons explain errors and the UI signs out after a password change.
- S4: Existing login, refresh, logout, private routes and panel modules keep working.

## Tasks
- T1 [S1-S3] done — backend profile and password endpoints with validation and tests.
- T2 [S1-S4] done — Account module, navigation, API client, styles and help.
- T3 [S1-S4] done — full checks, visual QA, native review and deployment.

## Log
L1: crea tambien un modulo conde Ronaldo pueda actualizar sus datos, nombre completo, correo de acceso y senha

L2: Implemented PUT /api/auth/me (name/email; current password required only when the email changes; normalized unique email) and PUT /api/auth/me/password (current password, different password, revokes all refresh tokens). Added the Minha conta module with profile and password forms, header shortcut, help and error messages. Verified UI with a temporary DB: name/email update, current-password confirmation, password change and forced sign-out. 180/180 tests.

L3: Verified the module in a temporary DB at 1440 and 390: name and email updates, current-password confirmation, password change, forced sign-out and old/new login checks. Native review approved lineage review-6fd1fcd938c505c7. Advisories left as later test work: interaction-level UI tests and multiple concurrent refresh sessions after a password change. 181/181 tests.

L4: Closed both review advisories: happy-dom interaction tests now cover email-change confirmation, API errors, successful profile update, password mismatch and forced sign-out; the auth test now opens two independent sessions and proves both refresh tokens are rejected after a password change. 185/185 tests.
