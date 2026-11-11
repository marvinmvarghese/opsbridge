# OpsBridge

OpsBridge is a local-first cloud operations and infrastructure monitoring MVP. It will pair a Python monitoring agent with a Node.js API, PostgreSQL persistence, alert-driven incident management, and a React dashboard.

## Current status

The backend MVP is complete: PostgreSQL/Prisma persistence, JWT/RBAC, catalog APIs, agent provisioning, idempotent metrics, alert evaluation, incident workflow, and operational dashboard/health endpoints are tested. The Python monitoring agent and React frontend remain intentionally out of scope.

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

## Run the API

```bash
cd backend
npm install
npm run dev
```

The API listens on `http://localhost:3000` unless `PORT` is set. Check it with:

```bash
curl http://localhost:3000/health
```

Run `npm test` for the endpoint test. Use `npm run build && npm start` to run the compiled production build.

Copy `backend/.env.example` to `backend/.env` to set local runtime values. See [docs/environment-setup.md](docs/environment-setup.md) for the supported variables.

For the local PostgreSQL service and Prisma connectivity commands, see [docs/database-setup.md](docs/database-setup.md).

Run `npx prisma migrate deploy` to apply tracked migrations to a configured fresh database, or `npm run db:seed` for clearly labelled local development data.
