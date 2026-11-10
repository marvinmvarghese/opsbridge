# API documentation

API endpoint contracts are documented alongside their implementation. The current unauthenticated operational endpoint is:

`GET /health` returns HTTP 200 without accessing protected data:

```json
{
  "status": "healthy",
  "service": "opsbridge-api"
}
```
