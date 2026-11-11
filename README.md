# OpsBridge

OpsBridge is a local-first infrastructure monitoring MVP with a Python telemetry agent, TypeScript/Express API, PostgreSQL persistence, alert-driven incidents, and React dashboard.

## Current status

The local MVP is implemented: agent collection, JWT/RBAC, catalog APIs, agent provisioning, idempotent metrics, managed alert rules, threshold and missing-telemetry incidents, and dashboard workflows. Docker, CI, and AWS Terraform are prepared; no AWS resources have been created.

## Planned structure

```text
backend/             Node.js + TypeScript + Express API
frontend/            React + TypeScript dashboard
monitoring-agent/    Independent Python telemetry agent
simulation/          Explicitly labelled local demo scenarios
docs/                Architecture, API, data, setup, and testing docs
```

## Prerequisites

- Node.js and npm
- Python 3.14+ (3.11+ should work)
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

## Run the complete local system

```bash
cp .env.compose.example .env
# Replace the placeholder password and JWT secret.
docker compose up --build
```

The dashboard is at `http://localhost:8080`; the API is at `http://localhost:3000`. The database has no host port mapping. The optional agent container requires a provisioned `OPSBRIDGE_AGENT_TOKEN` and `OPSBRIDGE_RESOURCE_ID`:

```bash
docker compose --profile agent up --build
```

If the Docker Compose plugin is unavailable, install Docker Desktop/Compose v2 or run the API, frontend, and agent individually. See [docs/docker.md](docs/docker.md), [docs/monitoring-agent.md](docs/monitoring-agent.md), and [docs/deployment.md](docs/deployment.md).
