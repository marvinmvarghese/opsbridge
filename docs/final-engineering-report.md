# OpsBridge final engineering report

## Architecture and technology choices

OpsBridge is a modular monolith: Express/TypeScript API, Prisma/PostgreSQL 17, independent Python `psutil` agent, and React/Vite dashboard. This keeps the project easy to run and debug while preserving domain boundaries. TypeScript/Zod provide API safety; Prisma gives typed persistence and migrations; Argon2id/JWT support dashboard authentication; React Router/TanStack Query/Recharts provide the operational UI. A queue, Redis, microservices, or Kubernetes would add operational cost before measured need.

## Implemented functionality

- JWT login/registration, Argon2id passwords, RBAC, pagination, applications, resources, and historical soft retention.
- One-time agent provisioning, token hashing, revoked-agent rejection, idempotent CPU/memory/disk batch ingestion, and chart history.
- Scoped threshold alert rules, chronological sustained evaluation, incident deduplication and recovery confirmation.
- Scheduled missing-telemetry detection/recovery, incident lifecycle events, health/readiness, and dashboard summaries.
- Python agent with bounded retry/backoff, timeout handling, payload validation, and graceful shutdown.
- React workflows for authentication, dashboard, applications, resources/charts, incidents, alert rules, and agent provisioning/revocation.

## API and data design

The API exposes `/api/auth`, `/api/applications`, `/api/resources`, `/api/agents`, `/api/metrics`, `/api/alert-rules`, `/api/incidents`, `/api/dashboard`, and `/health/*`; endpoint-specific details are in `docs/api-documentation.md`. PostgreSQL preserves historical Metrics, Agents, AlertRules, Incidents, and IncidentEvents. Soft archive is used for applications/resources/rules. Partial unique indexes enforce one active agent per resource, one active rule incident per target, and one active missing-telemetry incident per resource.

## Delivery design

Compose defines PostgreSQL, migration, API, frontend, and optional agent services. CI runs isolated PostgreSQL-backed backend tests, Python tests, and frontend checks. Terraform prepares ALB, ECS Fargate, RDS, ECR, CloudWatch, IAM, and Secrets Manager. AWS deployment is intentionally unexecuted: no credentials or explicit paid-resource authorization were provided.

## Actual verification

On 2026-11-11: backend typecheck/build passed; 27 backend tests passed; backend production audit found 0 vulnerabilities; frontend lint had 0 errors (one Fast Refresh warning), typecheck/build passed, and 2 tests passed; Python agent had 7 pytest tests pass and `pip check` passed. Both `opsbridge_test` and `opsbridge_dev` received the tracked migration; database connectivity verified. A local process-only `/health/live` run handled 100 concurrent requests in 102.8 ms (~972.7 requests/sec); it is not a production throughput benchmark.

## Security and limitations

Secrets are environment-only; agent raw tokens are returned once and never logged; API inputs are Zod-validated; database remains private in Compose/RDS design; containers use non-root users. Frontend bearer tokens are memory-only but remain exposed to in-page XSS, so an HttpOnly-cookie/session design is a future hardening option. The missing-telemetry scheduler is in-process rather than distributed. Browser E2E automation, Docker execution, Terraform validation, container scanning, and AWS deployment were not run here because browser automation/tooling, Docker daemon/Compose/buildx, Terraform, and AWS credentials were unavailable.

## Recommended commit history and interview topics

Logical commits are `feat(operations): add monitoring agent and rule management`, `feat(frontend): add OpsBridge operational dashboard`, `chore(docker): containerize local OpsBridge services`, `ci: add backend agent and frontend verification workflow`, and `docs(infra): add deployment and operations guidance`.

Be ready to explain idempotency keys, Argon2id vs JWT roles, PostgreSQL partial indexes, soft deletion, transaction boundaries, readiness vs liveness, connection pools, batch telemetry, React Query cache invalidation, Compose networking, OIDC, ECS/RDS trade-offs, and what measurements justify queues, partitioning, or Kubernetes.
