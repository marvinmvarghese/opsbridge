# OpsBridge

OpsBridge is a local-first cloud operations and infrastructure monitoring MVP. It will pair a Python monitoring agent with a Node.js API, PostgreSQL persistence, alert-driven incident management, and a React dashboard.

## Current status

Phase 1 and Phase 2 are complete: the development environment has been inspected and the monorepo foundation is in place. The first functional milestone, `GET /health`, is intentionally deferred to Phase 3.

## Planned structure

```text
backend/             Node.js + TypeScript + Express API
frontend/            React + TypeScript dashboard
monitoring-agent/    Independent Python telemetry agent
simulation/          Explicitly labelled local demo scenarios
docs/                Architecture, API, data, setup, and testing docs
```

## Prerequisites (to be completed in later phases)

- Node.js and npm
- Python 3.11+
- A local PostgreSQL installation

See [docs/requirements.md](docs/requirements.md) and [docs/architecture.md](docs/architecture.md) for the initial design.
