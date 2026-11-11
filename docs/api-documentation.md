# API documentation

API endpoint contracts are documented alongside their implementation. The current unauthenticated operational endpoint is:

`GET /health` returns HTTP 200 without accessing protected data:

```json
{
  "status": "healthy",
  "service": "opsbridge-api"
}
```

This endpoint describes the HTTP API process only. PostgreSQL connectivity is checked separately at startup and with `npm run db:check`; a database outage must not be represented as a healthy database merely because the API process is responding.

## Authentication

`POST /api/auth/register` is public. Supply `email`, a 12–128 character `password`, and `name`; new accounts are always `VIEWER`, regardless of additional request fields. It returns `201` with a public user profile and a one-hour access token.

`POST /api/auth/login` is public. Supply `email` and `password`; it returns the same public profile/token shape. Invalid credentials return `401`; an existing email during registration returns `409`.

`GET /api/auth/me` requires `Authorization: Bearer <access-token>`. `GET /api/auth/admin-check` is an administrative capability check and requires `ADMIN`. Tokens use the `opsbridge-api` issuer, `opsbridge-dashboard` audience, and one-hour expiry. Password hashes and signing secrets are never returned.

Authentication routes are rate-limited to 10 requests per 15 minutes per client outside the test environment. Future frontend requests should send the access token in the Authorization header, not local URLs or logs.
