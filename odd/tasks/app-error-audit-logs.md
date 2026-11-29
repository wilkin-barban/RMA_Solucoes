# App error audit logs
Objective: diagnose the reported `/app` error and provide safe persistent `.log` auditing.
Risk: items 2 (sensitive information in logs), 4 (concurrent writes), 5 (production configuration).

## Specs
- S1: "tengo un Internal Server Error en la /app, crea un sistema de .log en el proyecto para auditarlo".
- S2: Preserve application behavior and prevent credentials, tokens, request bodies and personal data from entering audit logs; bound disk usage and cover behavior with isolated tests.
- S3: Diagnose the reported error using observable evidence; do not claim resolution without reproducing it. Preserve production data and existing public-site work.

## Tasks
- T1 [S1-S3] done — API and Nginx audit logging, rotation and privacy tests in 9f56744 and 54b9f9d.
- T2 [S1-S3] done — independent verification passed; native review only partially completed, see L3.

## Log
L1: tengo un Internal Server Error en la /app, crea un sistema de .log en el proyecto para auditarlo
L2: Live /app returned 301, /app/ 200, /api/health 200, both RMA containers healthy. The reported failure could not be reproduced from these checks. User was asked for the failing action and approximate time without secrets. Read-only exploration identified Fastify production logging to stdout and no explicit persistent Nginx/API log files; hypotheses are not evidence of cause.

L3: Backend tests 35/35 and deploy tests 4/4; independent verifier found no credentials, tokens, query strings, bodies, IP addresses or stack traces in either audit format, confirmed 1 MiB rotation, 0700/0600 permissions, symlink defenses and separate volumes. Native review lineage review-9411d37317a580ef captured the risk lens but the resilience and reliability lenses exceeded the 120000ms first-output provider bound twice; no approval is claimed. Incident still unreproduced: live /app 301, /app/ 200, /api/health 200. Audit logs will capture future 500s; deployment pending user decision.

L4: The new Nginx audit log captured the reported failure: repeated 500 on GET /api/contracts/<id>/months/2026-11/summary and GET /api/entries/<id>/calculation. Reproduction against the production database, read-only, found an ABSENCE row with NULL start/end. The service entry schema allows that, but calculateVisit required time strings, so Zod threw and Fastify answered 500. Fix: optional times in the visit schema, explicit error for billable rows without times (also guarded by a DB CHECK), and absence entries skip schedule resolution with a zero-time stub. Verified the exact production month now summarizes 6 entries without error; full check 96/96 and production audit 0; commit 8e5392c deployed with healthy containers and updated OpenAPI. No stored data was modified or deleted.
