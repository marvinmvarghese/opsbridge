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
