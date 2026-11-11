# Docker

Copy `.env.compose.example` to `.env` and replace all placeholders before running `docker compose up --build`. Compose starts PostgreSQL, a one-shot migration task, the API, and the dashboard. PostgreSQL is only on the internal Compose network and has a persistent named volume. API and agent containers run as non-root users; no `.env` file is copied into an image.

Use `docker compose ps`, `docker compose logs -f backend`, and `docker compose down` for operation. `docker compose down -v` removes the local database volume and is intentionally destructive. The `agent` profile is disabled by default because it requires a real provisioned token.

Health checks use PostgreSQL readiness, API `/health/ready`, and the frontend HTTP root. This workstation has Docker Engine but not the Docker Compose plugin, so Compose could not be executed here.
