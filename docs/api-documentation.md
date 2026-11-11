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

## Monitoring agents

Agent-management endpoints require dashboard JWT authentication. `ADMIN` and `OPERATOR` may provision and revoke; any authenticated dashboard role may list or view an agent. Agent responses never contain `tokenHash`.

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| POST | `/api/agents` | ADMIN, OPERATOR | Provision an active agent for an active resource |
| GET | `/api/agents` | Any authenticated role | List agents |
| GET | `/api/agents/:id` | Any authenticated role | Retrieve an agent |
| POST | `/api/agents/:id/revoke` | ADMIN, OPERATOR | Permanently revoke an agent credential |

Provision with an active resource UUID:

```json
POST /api/agents
{ "resourceId": "resource-uuid" }
```

The `201` response contains a cryptographically random, opaque `token` exactly once. Store it in the monitoring agent’s protected local configuration; it cannot be retrieved later.

```json
{
  "data": {
    "id": "agent-uuid",
    "resourceId": "resource-uuid",
    "status": "ACTIVE",
    "lastSeenAt": null,
    "token": "agent-uuid.random-base64url-secret"
  }
}
```

There can be only one `ACTIVE` agent per resource. A second provisioning attempt returns `409`. Revocation changes status to `REVOKED`; it preserves the agent and all collected metrics but prevents future telemetry. `GET /api/agents` accepts bounded `page`/`pageSize`, plus optional `resourceId` and `status` filters.

### Future Python-agent protocol

The Python agent must send its provisioning `token` in this dedicated header, never a dashboard JWT:

```http
X-OpsBridge-Agent-Token: agent-uuid.random-base64url-secret
Content-Type: application/json
```

The server splits the opaque credential to locate the agent, verifies the Argon2id hash of its secret, requires `ACTIVE` status, and rejects archived resources. Credentials must be sent only over HTTPS outside local development and must never be printed in agent logs. Dashboard `Authorization: Bearer` tokens are not accepted for ingestion.

## Metrics ingestion and history

`POST /api/metrics/ingest` uses agent authentication only. It accepts a maximum of three points per batch—one each of `CPU_USAGE`, `MEMORY_USAGE`, and `DISK_USAGE`. Every point currently uses percentage units (`"%"`) and a value from 0 through 100 with at most three decimal places. `recordedAt` must be an ISO-8601 UTC timestamp; the server assigns the separate `receivedAt` timestamp.

```json
POST /api/metrics/ingest
{
  "resourceId": "resource-uuid",
  "idempotencyKey": "batch-uuid",
  "metrics": [
    { "metricType": "CPU_USAGE", "value": 24.5, "unit": "%", "recordedAt": "2026-11-11T00:00:00.000Z" },
    { "metricType": "MEMORY_USAGE", "value": 50, "unit": "%", "recordedAt": "2026-11-11T00:01:00.000Z" }
  ]
}
```

The supplied `resourceId` must equal the authenticated agent’s resource; cross-resource submission returns `403`. After fully valid ingestion, the agent’s `lastSeenAt` is updated. A batch is atomic: any malformed point, timestamp, duplicate metric type within the batch, or other validation failure returns `400` and writes no metrics or heartbeat. Retry the same complete batch with the same UUID: the per-agent `(idempotencyKey, metricType)` constraint skips existing points safely.

```json
{ "data": { "accepted": 2, "duplicates": 0 } }
```

An exact retry can return `{ "accepted": 0, "duplicates": 2 }`; it is still a successful authenticated heartbeat. No credential or token hash is included in any response.

Dashboard JWT authentication is required for historical reads:

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| GET | `/api/resources/:resourceId/metrics` | Any authenticated role | Chronological chart points |
| GET | `/api/metrics/summary` | Any authenticated role | Per-type aggregate overview |

History accepts optional `metricType`, `start`, and `end` ISO UTC timestamps plus bounded `page`/`pageSize` (1–100). It returns ascending `recordedAt` order and normal pagination metadata, suitable for chart series:

```json
{
  "data": [{ "id": "metric-uuid", "metricType": "CPU_USAGE", "value": 24.5, "unit": "%", "recordedAt": "2026-11-11T00:00:00.000Z", "receivedAt": "2026-11-11T00:00:02.000Z" }],
  "meta": { "page": 1, "pageSize": 100, "total": 1, "totalPages": 1 }
}
```

`GET /api/metrics/summary` requires `resourceId` and accepts the same type/date filters. It returns count, average, minimum, maximum, and first/last collection timestamps grouped by metric type. Omitting a date boundary uses a bounded 24-hour window ending now; `start` after `end` returns `400`.

## Alerts, incidents, and operations

After each committed metric batch, the in-process evaluator loads enabled rules that apply to the resource. It supports all stored scopes (`GLOBAL`, `RESOURCE`, `APPLICATION`, `APPLICATION_RESOURCE`), comparison operators, severity, and `durationSeconds`. Samples are evaluated by `recordedAt`, not arrival time, so out-of-order telemetry cannot reset or trigger a threshold incorrectly. A violation must remain continuous for the rule duration. The existing partial unique index permits only one active incident per rule/target, including under concurrent evaluation.

An active incident recovers only after two consecutive healthy samples after its start; recovery sets it to `RESOLVED` and records a `RECOVERED` event. Missing/stale telemetry is reported as an unhealthy resource in the dashboard. The stale interval is `TELEMETRY_STALE_AFTER_SECONDS`, defaulting to 300 seconds.

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| GET | `/api/incidents` | Any authenticated role | List incidents with `status`, `severity`, `applicationId`, `resourceId`, pagination filters |
| GET | `/api/incidents/:id` | Any authenticated role | Get one incident and ordered event history |
| PATCH | `/api/incidents/:id` | ADMIN, OPERATOR | Set `ACKNOWLEDGED`, `INVESTIGATING`, or `RESOLVED` |
| GET | `/api/dashboard/summary` | Any authenticated role | Operational counts, recent incidents, and resource health |
| GET | `/health/live` | Public | API process liveness |
| GET | `/health/ready` | Public | PostgreSQL readiness |

Incident updates are transaction-safe and create an `IncidentEvent` with the acting user. Valid manual transitions are `OPEN → ACKNOWLEDGED/INVESTIGATING/RESOLVED`, `ACKNOWLEDGED → INVESTIGATING/RESOLVED`, and `INVESTIGATING → RESOLVED`; all others return `409`.

`GET /api/dashboard/summary` returns `totalApplications`, `totalResources`, `healthyResources`, `unhealthyResources`, `activeIncidents`, severity counts, ten `recentIncidents`, and the applied stale threshold. A resource is healthy only when it has an `ACTIVE` agent with `lastSeenAt` inside that threshold. `/health/live` does not use the database; `/health/ready` returns `503` if PostgreSQL cannot be queried.

## Alert-rule and missing-telemetry operations

All alert-rule endpoints require dashboard JWT authentication. `ADMIN` and `OPERATOR` can mutate rules; `VIEWER` is read-only. Rules validate their scope target exactly and are archived/disabled by `DELETE`, so historical incidents continue to reference their original rule.

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| POST | `/api/alert-rules` | ADMIN, OPERATOR | Create a scoped threshold rule |
| GET | `/api/alert-rules` | Any authenticated role | List rules; accepts `scope`, `enabled`, `includeArchived`, pagination |
| GET | `/api/alert-rules/:id` | Any authenticated role | Fetch active rule |
| PATCH | `/api/alert-rules/:id` | ADMIN, OPERATOR | Change threshold, scope, targets, state, or severity |
| DELETE | `/api/alert-rules/:id` | ADMIN, OPERATOR | Archive and disable the rule |

```json
{
  "name": "Production CPU high",
  "scope": "APPLICATION_RESOURCE",
  "applicationId": "application-uuid",
  "resourceId": "resource-uuid",
  "metricType": "CPU_USAGE",
  "operator": "GREATER_THAN",
  "threshold": 85,
  "durationSeconds": 120,
  "severity": "HIGH"
}
```

For `GLOBAL`, omit both target IDs; for `RESOURCE`, include only `resourceId`; for `APPLICATION`, include only `applicationId`; and for `APPLICATION_RESOURCE`, include an active association for both. A lightweight in-process scheduled check creates one `HIGH` "Monitoring telemetry is stale" incident per active resource if no heartbeat arrives within `TELEMETRY_STALE_AFTER_SECONDS`. It records automatic recovery when telemetry resumes and excludes archived resources.
