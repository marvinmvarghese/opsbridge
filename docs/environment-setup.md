# Environment setup

The backend uses environment variables for machine-specific runtime configuration. Copy the committed template before local development:

```bash
cd backend
cp .env.example .env
```

`.env` is ignored by Git, so credentials cannot be committed accidentally. The configuration module loads it at process startup and validates values before the HTTP server listens.

| Variable | Required now | Default | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | Runtime mode: `development`, `test`, or `production`. |
| `PORT` | No | `3000` | HTTP port, constrained to 1–65535. |
| `TELEMETRY_STALE_AFTER_SECONDS` | No | `300` | 30–86,400 seconds before an ACTIVE agent is dashboard-unhealthy. |
| `MISSING_TELEMETRY_EVALUATION_INTERVAL_SECONDS` | No | `60` | 30–86,400 seconds between stale-telemetry scheduler scans. |
| `DATABASE_URL` | For database work | — | PostgreSQL connection string. |
| `SHADOW_DATABASE_URL` | For `prisma migrate dev` | — | Dedicated Prisma shadow database. |
| `TEST_DATABASE_URL` | For schema tests | — | Isolated test database; never point this at development data. |
| `JWT_SECRET` | For authentication | — | At least 32 random characters for signing one-hour access tokens. |
| `CORS_ALLOWED_ORIGINS` | No | `http://localhost:8080` | Comma-separated list of allowed frontend origins for CORS. |

Replace the placeholder password in `.env.example`; never commit the resulting `.env` file.

Agent provisioning has no additional environment secret. The API creates a unique random credential per agent and stores only its Argon2id hash in PostgreSQL. Protect the one-time credential returned by `POST /api/agents` as a secret in the future monitoring agent’s local configuration; never place it in source control, URLs, or logs.
