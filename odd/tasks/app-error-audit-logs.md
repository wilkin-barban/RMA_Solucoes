# App error audit logs
Objective: diagnose the reported `/app` error and provide safe persistent `.log` auditing.
Risk: items 2 (sensitive information in logs), 4 (concurrent writes), 5 (production configuration).

## Specs
- S1: "tengo un Internal Server Error en la /app, crea un sistema de .log en el proyecto para auditarlo".
- S2: Preserve application behavior and prevent credentials, tokens, request bodies and personal data from entering audit logs; bound disk usage and cover behavior with isolated tests.
- S3: Diagnose the reported error using observable evidence; do not claim resolution without reproducing it. Preserve production data and existing public-site work.

## Tasks
- T1 [S1-S3] in_progress — implement and test secure persistent error logging; worker; commit pending.
- T2 [S1-S3] pending — independently verify, test and report incident findings; verifier/parent; commit pending.

## Log
L1: tengo un Internal Server Error en la /app, crea un sistema de .log en el proyecto para auditarlo
L2: Live /app returned 301, /app/ 200, /api/health 200, both RMA containers healthy. The reported failure could not be reproduced from these checks. User was asked for the failing action and approximate time without secrets. Read-only exploration identified Fastify production logging to stdout and no explicit persistent Nginx/API log files; hypotheses are not evidence of cause.
