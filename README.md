# OpsBridge

OpsBridge is an [MIT-licensed](LICENSE) monitoring dashboard. Check an HTTP endpoint, follow a public GitHub Actions workflow, and review failures and recoveries in your browser. The personal workspace runs without an account, cloud subscription, database or API key.

## Try it locally

With Node.js 24 and npm installed, run these commands from the repository root.

```sh
cd frontend
npm ci
npm run dev
```

Open the local address printed by Vite. The homepage checks itself automatically.

1. Click **Try a simulated outage**. The local demo endpoint returns HTTP 503.
2. Click the circular arrow on the example row. The endpoint returns 200. Open **Activity** to see both events. This demo is only available in development.
3. Choose **Watch GitHub Actions** and save the prefilled public repository or enter your own. Click a run result to open it on GitHub.
4. Choose **Check an API** for a public, browser-readable HTTPS URL. Use endpoints you control or have permission to check. Never put secrets in a URL.

### What the readings mean

- The browser sends a GET without credentials once per minute per HTTP monitor. A final 2xx response passes. Latency measures time to response headers. A timeout or CORS block is unverified.
- GitHub checks sample the latest completed run across all workflows and branches every five minutes. Runs between checks can be missed. [GitHub rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) apply.
- Checks run only with a visible monitor page. The latest 60 samples per monitor are stored in local storage, shared by anyone using this browser profile on this origin. Removing a monitor clears its history. Keep one tab open to avoid duplicate checks.
- The personal workspace sends requests directly to the configured service. No OpsBridge backend receives the results. Hosted services may have separate costs.

See [Contributing](CONTRIBUTING.md) to help with development.

## Team dashboard

Select **Team sign in** to use the existing authenticated dashboard at `/overview`. This requires the API and database described below. OpsBridge monitors CPU, memory, and disk usage across hosts. A Python agent sends readings to a TypeScript/Express API backed by PostgreSQL. Operators use the React dashboard to investigate incidents when usage exceeds a threshold or a host stops reporting.

## Watch the demo

In this 21-second walkthrough, simulated CPU usage on the Demo API Host stays above 85% for more than two minutes. An operator acknowledges the incident and starts investigating. OpsBridge resolves it automatically after two healthy readings.

![OpsBridge dashboard showing a CPU spike, incident acknowledgement, investigation, and automatic recovery](docs/media/opsbridge.gif)

[Open or download the captioned MP4](docs/media/opsbridge.mp4)

## Current status

The MVP includes agent collection, JWT/RBAC, catalog APIs, agent provisioning, idempotent metrics, managed alert rules, threshold and missing-telemetry incidents, and dashboard workflows.

## Amplify preview

The React dashboard and Express API run as separate Amplify Gen 3 apps in `ap-south-1`. The API uses managed PostgreSQL. Public registration grants VIEWER access to the shared dashboard. Use synthetic telemetry until registration is restricted. The in-process stale telemetry timer runs only while the API process is active.

Run `aws amplifygen3 deploy --env preview` from `backend/` for the API or `frontend/` for the dashboard. Deploy API changes first and check that `/health/ready` returns HTTP 200. The API preview uses a secret `JWT_SECRET` and `CORS_ALLOWED_ORIGINS` set to the dashboard origin. The dashboard preview uses `VITE_API_URL` set to the API origin at build time. Redeploy the affected app after changing these settings.

Local development still uses Prisma migrations and a local database URL. For each schema change, also create a new SQL migration under `backend/migrations/` with `aws amplifygen3 local migration create --description "describe the change"` from `backend/`. Keep tables private to Express and enable row-level security. Amplify applies these migrations on deploy.

## Project structure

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
