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
| `DATABASE_URL` | For database work | — | PostgreSQL connection string. |

Replace the placeholder password in `.env.example`; never commit the resulting `.env` file.
