# Testing guide

The backend uses Vitest and Supertest. From `backend/`, run:

```bash
npm test
npm run typecheck
npm run build
```

The current tests verify the HTTP status and full JSON response for `GET /health`, configuration defaults and invalid configuration rejection, safe database failures, and the initial schema's custom constraints. Schema tests connect only to `opsbridge_test`, which is cleaned before each test; they never clean `opsbridge_dev`.

Authentication integration tests also use `opsbridge_test`. They cover registration, forced `VIEWER` role assignment, password hashing/non-disclosure, duplicate emails, login failure, missing/invalid/expired JWTs, and `VIEWER`/`OPERATOR`/`ADMIN` authorization behavior. Pagination utility tests cover defaults, maximum page size, invalid values, and metadata.
