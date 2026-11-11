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

## Applications

All application endpoints require `Authorization: Bearer <access-token>`. `ADMIN`, `OPERATOR`, and `VIEWER` may read; only `ADMIN` and `OPERATOR` may create, update, or archive. Each successful response has a `data` member. List responses also have a `meta` member.

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| POST | `/api/applications` | ADMIN, OPERATOR | Create an application |
| GET | `/api/applications` | Any authenticated role | List applications |
| GET | `/api/applications/:id` | Any authenticated role | Get one active application |
| PATCH | `/api/applications/:id` | ADMIN, OPERATOR | Update an active application |
| DELETE | `/api/applications/:id` | ADMIN, OPERATOR | Archive an application |

Create and update bodies are validated with Zod. Creation requires `name`, `environment` (`DEVELOPMENT`, `STAGING`, or `PRODUCTION`) and a valid `baseUrl`; `description` (nullable) and an absolute `healthCheckPath` are optional. An application name is unique within its environment.

```json
POST /api/applications
{
  "name": "Payments",
  "description": "Card processing",
  "environment": "PRODUCTION",
  "baseUrl": "https://payments.example.test",
  "healthCheckPath": "/ready"
}
```

```json
{
  "data": {
    "id": "uuid",
    "name": "Payments",
    "environment": "PRODUCTION",
    "baseUrl": "https://payments.example.test",
    "healthCheckPath": "/ready",
    "archivedAt": null
  }
}
```

`GET /api/applications` accepts `page` (minimum 1), `pageSize` (1–100, default 20), `search` (case-insensitive name search), and `environment`. Archived applications are excluded unless `includeArchived=true` is supplied. Example list metadata:

```json
{ "meta": { "page": 1, "pageSize": 20, "total": 1, "totalPages": 1 } }
```

`DELETE` sets `archivedAt`; it does not delete links, incidents, or other historical records. Unknown, archived, or malformed identifiers receive `404` or `400` as applicable. Duplicate name/environment conflicts receive `409`.

## Infrastructure resources

All resource endpoints use the same authentication and authorization rules as applications.

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| POST | `/api/resources` | ADMIN, OPERATOR | Create a resource and optional associations |
| GET | `/api/resources` | Any authenticated role | List resources |
| GET | `/api/resources/:id` | Any authenticated role | Get one active resource |
| PATCH | `/api/resources/:id` | ADMIN, OPERATOR | Update a resource and/or its associations |
| DELETE | `/api/resources/:id` | ADMIN, OPERATOR | Archive a resource |

Creation requires `name`, `hostname`, `operatingSystem`, and `environment`. `location` is nullable. `hostname` is unique within its environment. `applicationIds` is an optional array of active application UUIDs, allowing many applications per resource and many resources per application.

```json
POST /api/resources
{
  "name": "Payments host",
  "hostname": "payments-01.internal",
  "operatingSystem": "Ubuntu 24.04",
  "environment": "PRODUCTION",
  "location": "Mumbai",
  "applicationIds": ["application-uuid"]
}
```

Resource responses include public association data and each agent's `id`, `status`, and `lastSeenAt`; token hashes are never selected or returned.

```json
{
  "data": {
    "id": "resource-uuid",
    "hostname": "payments-01.internal",
    "agents": [{ "id": "agent-uuid", "status": "ACTIVE", "lastSeenAt": "2026-11-11T00:00:00.000Z" }],
    "applications": [{ "id": "application-uuid", "name": "Payments", "environment": "PRODUCTION", "linkedAt": "2026-11-11T00:00:00.000Z" }]
  }
}
```

`PATCH /api/resources/:id` accepts any resource fields and an optional full replacement `applicationIds` list. Associations omitted from that list are soft-unlinked (`unlinkedAt`); included prior associations are restored, and new ones are created. The relationship change and resource update are one database transaction. Duplicate IDs in `applicationIds` return `409`; archived or missing target applications return `404`.

`GET /api/resources` supports `page`, `pageSize`, case-insensitive `search` across resource name and hostname, exact `environment`, exact `operatingSystem`, and `includeArchived=true`. It has the same metadata format and limits as application listings. `DELETE` only sets `archivedAt`; agents, metrics, incident relationships, and link history remain intact. Normal reads never return archived resources or archived application associations.

For protected endpoint failures, the API uses `{ "error": { "code", "message", "details"? } }`. Validation failures return `400`, missing resources `404`, permission failures `403`, missing/invalid credentials `401`, and uniqueness conflicts `409`.
