# Troubleshooting

- `503 /health/ready`: check `DATABASE_URL`, PostgreSQL service state, and `backend npm run db:check`.
- Agent `401`: provision a new agent or check it has not been revoked; use its original `agentId.secret`, not a dashboard JWT.
- Agent `403`: the payload resource UUID does not match the provisioned agent resource.
- No chart data: ensure agent batches have accepted metrics and use a bounded time window/page.
- No threshold incident: confirm a non-archived, enabled rule has correct scope/targets and enough chronological violation duration.
- Missing-telemetry incident: verify the agent is active, resource is not archived, and `lastSeenAt` exceeds the configured stale threshold.
- Compose unavailable: install Docker Compose v2 (`docker compose version`).
- Terraform: run `terraform fmt -recursive` and `terraform validate`; never commit `terraform.tfstate` or secrets.
