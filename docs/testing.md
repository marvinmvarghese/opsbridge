# Testing guide

The backend uses Vitest and Supertest. From `backend/`, run:

```bash
npm test
npm run typecheck
npm run build
```

The current tests verify the HTTP status and full JSON response for `GET /health`, configuration defaults and invalid configuration rejection, safe database failures, and the initial schema's custom constraints. Schema tests connect only to `opsbridge_test`, which is cleaned before each test; they never clean `opsbridge_dev`.

Authentication integration tests also use `opsbridge_test`. They cover registration, forced `VIEWER` role assignment, password hashing/non-disclosure, duplicate emails, login failure, missing/invalid/expired JWTs, and `VIEWER`/`OPERATOR`/`ADMIN` authorization behavior. Pagination utility tests cover defaults, maximum page size, invalid values, and metadata.

The catalog integration suite uses the same isolated `opsbridge_test` database and truncates only that database between cases. It covers application/resource validation, filters, pagination metadata, uniqueness conflicts, soft archival, all three authorization roles, many-to-many application-resource linking/unlinking, archived association rejection, agent token-hash non-disclosure, and preservation of an agent record after resource archival. Never point `TEST_DATABASE_URL` at `opsbridge_dev`.

Monitoring integration tests also use `opsbridge_test`. They cover cryptographically provisioned one-time agent credentials, the database-backed one-active-agent rule, dashboard authorization, invalid/revoked/cross-resource agent authentication, atomic validation failures, retry-safe batch ingestion, last-seen heartbeats, bounded chronological chart data, filters, and aggregates. The tests assert that token hashes never appear in responses.

Alert-rule and missing-telemetry tests verify scoped target validation, role boundaries, lifecycle archival, concurrent stale-incident deduplication, and automatic recovery history. Run them through `npm test` in `backend/`; the test database migration must be current.

The Python agent has mocked-HTTP pytest tests for collector ranges, schema-compatible payloads, headers, retries, invalid responses, graceful shutdown, and configuration. Run `PYTHONPATH=. pytest -q` from `monitoring-agent/`.

The frontend uses Vitest for the API client and builds/types/lints through its npm scripts. Browser-level end-to-end automation is not yet configured; backend integration tests remain the automated cross-module workflow coverage.
