# Architecture

OpsBridge will use a modular monolith: one Node.js/Express API organized by domain modules, one PostgreSQL database accessed via Prisma, an independent Python agent, and a React dashboard.

```text
Python monitoring agent -> HTTP API -> validation/authentication
                                      -> PostgreSQL
                                      -> alert evaluation -> incidents
React dashboard ---------> HTTP API -> PostgreSQL
```

The modular-monolith approach keeps local setup and debugging approachable while preserving clear boundaries for applications, resources, agents, metrics, alerts, incidents, and authentication.
