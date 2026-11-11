# Architecture

OpsBridge will use a modular monolith: one Node.js/Express API organized by domain modules, one PostgreSQL database accessed via Prisma, an independent Python agent, and a React dashboard.

```text
Python monitoring agent -> HTTP API -> validation/authentication
                                      -> PostgreSQL
                                      -> alert evaluation -> incidents
React dashboard ---------> HTTP API -> PostgreSQL
```

The modular-monolith approach keeps local setup and debugging approachable while preserving clear boundaries for applications, resources, agents, metrics, alerts, incidents, and authentication.

## Current database foundation

The API has a reusable Prisma Client configured with PostgreSQL. It validates connectivity with a `SELECT 1` check at startup and closes the client during graceful shutdown. This operational database check is intentionally separate from the HTTP `/health` endpoint, which reports only whether the API process can handle requests.

## Authentication foundation

Stage 2 uses Argon2id password hashes and signed JWT access tokens. The authentication middleware validates signature, issuer, audience, and expiry before attaching the authenticated user role. Authorization is explicit middleware, so future domain routes can declare their allowed roles without duplicating token logic.

## Monitoring data path

Stage 4 adds a separate agent credential path. Provisioning is performed by an authenticated `ADMIN` or `OPERATOR`; the API creates a random secret, persists only its Argon2id hash, and returns the opaque `agentId.secret` credential once. The monitoring agent sends it in `X-OpsBridge-Agent-Token`, not the dashboard JWT header. The API verifies an active agent and its non-archived assigned resource before accepting telemetry.

```text
Dashboard JWT -> POST /api/agents -> Argon2id token hash + one-time credential
Python agent -> X-OpsBridge-Agent-Token -> agent authentication -> atomic metric batch
Dashboard JWT -> historical metric endpoints -> indexed PostgreSQL time-series reads
```

Metric batches validate before the transaction. In the transaction, `createMany(skipDuplicates)` applies the per-agent batch-key/type idempotency rule and updates `lastSeenAt`; therefore a malformed batch writes nothing, while a retry reports duplicates without duplicating chart points. Historical chart reads use the `(resourceId, metricType, recordedAt)` index, chronological ordering, and a maximum page size of 100.

## Alert and incident path

The API invokes a small in-process evaluator after each committed ingestion batch. It selects enabled rules applicable to the resource, orders stored samples by `recordedAt`, detects sustained threshold violations, and creates a deduplicated incident plus event in one transaction. The PostgreSQL partial unique incident index is the final concurrency guard. Two consecutive healthy samples resolve an active threshold incident automatically; manual status updates use their own transaction and append immutable history events.

Dashboard resource health is separate from threshold incidents: an active agent whose `lastSeenAt` is older than `TELEMETRY_STALE_AFTER_SECONDS` (300 seconds by default) is unhealthy. `/health/live` is process-only, while `/health/ready` performs the reusable PostgreSQL check.

## Operational completion

Alert rules are now managed at `/api/alert-rules`. Rules are archived and disabled instead of removed, preserving incident references. A lightweight in-process scheduled evaluator checks active, non-archived resources with active agents for stale telemetry every 60 seconds by default. It creates a deduplicated system incident and records automatic recovery after telemetry returns. This scheduler is intentionally simple: it is safe across process restarts through PostgreSQL unique constraints, but it is not a distributed scheduler.

The React dashboard is a separate Vite application using React Router and TanStack Query. It uses memory-only bearer-token state. That avoids persistent storage but does not replace an HttpOnly-cookie/session design for stronger XSS resistance.
