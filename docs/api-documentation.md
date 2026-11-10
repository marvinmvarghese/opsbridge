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
