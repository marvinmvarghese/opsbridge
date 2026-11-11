# Database design — Stage 1 implemented

The initial Prisma schema and reviewed PostgreSQL migration are implemented. API modules, authentication, alert evaluation, and incident workflows remain later stages.

## Entity relationship diagram

```text
User (1) ────────────────< IncidentEvent (0..1 actor)

Application (1) ─< ApplicationResource >─ (1) InfrastructureResource
     │                                             │
     ├──────────────< AlertRule (optional scope)   ├──< Agent
     ├──────────────< Incident (optional target)   ├──< Metric >── (1) Agent
     │                                             ├──< AlertRule (optional scope)
     └─────────────────────────────────────────────└──< Incident (optional target)

AlertRule (0..1) ───────────────────────────────────< Incident
Incident (1) ────────────────────────────────────────< IncidentEvent
```

`ApplicationResource` is retained rather than an implicit many-to-many relation. Its unique `(applicationId, resourceId)` pair makes linking idempotent; an unlinked pair is reactivated instead of duplicated.

## Prisma model proposal

The implemented schema follows this blueprint. IDs are UUID strings, timestamps are PostgreSQL `timestamptz`, and all relations use restrictive delete actions.

```prisma
enum UserRole { ADMIN OPERATOR VIEWER }
enum Environment { DEVELOPMENT STAGING PRODUCTION }
enum AgentStatus { ACTIVE INACTIVE REVOKED }
enum MetricType { CPU_USAGE MEMORY_USAGE DISK_USAGE }
enum AlertRuleScope { GLOBAL RESOURCE APPLICATION APPLICATION_RESOURCE }
enum AlertOperator { GREATER_THAN GREATER_THAN_OR_EQUAL LESS_THAN LESS_THAN_OR_EQUAL }
enum Severity { LOW MEDIUM HIGH CRITICAL }
enum IncidentStatus { OPEN ACKNOWLEDGED INVESTIGATING RESOLVED }
enum IncidentEventType { CREATED ACKNOWLEDGED INVESTIGATING RESOLVED RECOVERED NOTE }

model User {
  id String @id @default(uuid()) @db.Uuid
  email String @unique
  passwordHash String
  name String
  role UserRole @default(VIEWER)
  createdAt DateTime @default(now()) @db.Timestamptz(6)
  updatedAt DateTime @updatedAt @db.Timestamptz(6)
  incidentEvents IncidentEvent[]
}

model Application {
  id String @id @default(uuid()) @db.Uuid
  name String
  description String?
  environment Environment
  baseUrl String
  healthCheckPath String @default("/health")
  archivedAt DateTime? @db.Timestamptz(6)
  createdAt DateTime @default(now()) @db.Timestamptz(6)
  updatedAt DateTime @updatedAt @db.Timestamptz(6)
  resourceLinks ApplicationResource[]
  alertRules AlertRule[]
  incidents Incident[]
  @@unique([name, environment])
  @@index([environment, archivedAt])
}

model InfrastructureResource {
  id String @id @default(uuid()) @db.Uuid
  name String
  hostname String
  operatingSystem String
  environment Environment
  location String?
  archivedAt DateTime? @db.Timestamptz(6)
  createdAt DateTime @default(now()) @db.Timestamptz(6)
  updatedAt DateTime @updatedAt @db.Timestamptz(6)
  applicationLinks ApplicationResource[]
  agents Agent[]
  metrics Metric[]
  alertRules AlertRule[]
  incidents Incident[]
  @@unique([hostname, environment])
  @@index([environment, operatingSystem, archivedAt])
}

model ApplicationResource {
  id String @id @default(uuid()) @db.Uuid
  applicationId String @db.Uuid
  resourceId String @db.Uuid
  linkedAt DateTime @default(now()) @db.Timestamptz(6)
  unlinkedAt DateTime? @db.Timestamptz(6)
  application Application @relation(fields: [applicationId], references: [id], onDelete: Restrict)
  resource InfrastructureResource @relation(fields: [resourceId], references: [id], onDelete: Restrict)
  @@unique([applicationId, resourceId])
  @@index([resourceId, unlinkedAt])
}

model Agent {
  id String @id @default(uuid()) @db.Uuid
  resourceId String @db.Uuid
  tokenHash String
  status AgentStatus @default(ACTIVE)
  lastSeenAt DateTime? @db.Timestamptz(6)
  createdAt DateTime @default(now()) @db.Timestamptz(6)
  updatedAt DateTime @updatedAt @db.Timestamptz(6)
  resource InfrastructureResource @relation(fields: [resourceId], references: [id], onDelete: Restrict)
  metrics Metric[]
  @@index([resourceId, status])
}

model Metric {
  id String @id @default(uuid()) @db.Uuid
  resourceId String @db.Uuid
  agentId String @db.Uuid
  metricType MetricType
  value Decimal @db.Decimal(7, 3)
  unit String
  recordedAt DateTime @db.Timestamptz(6)
  receivedAt DateTime @default(now()) @db.Timestamptz(6)
  idempotencyKey String
  resource InfrastructureResource @relation(fields: [resourceId], references: [id], onDelete: Restrict)
  agent Agent @relation(fields: [agentId], references: [id], onDelete: Restrict)
  @@unique([agentId, idempotencyKey, metricType])
  @@index([resourceId, metricType, recordedAt])
  @@index([agentId, recordedAt])
}

model AlertRule {
  id String @id @default(uuid()) @db.Uuid
  name String
  description String?
  scope AlertRuleScope
  metricType MetricType
  operator AlertOperator
  threshold Decimal @db.Decimal(7, 3)
  durationSeconds Int
  severity Severity
  enabled Boolean @default(true)
  resourceId String? @db.Uuid
  applicationId String? @db.Uuid
  createdAt DateTime @default(now()) @db.Timestamptz(6)
  updatedAt DateTime @updatedAt @db.Timestamptz(6)
  resource InfrastructureResource? @relation(fields: [resourceId], references: [id], onDelete: Restrict)
  application Application? @relation(fields: [applicationId], references: [id], onDelete: Restrict)
  incidents Incident[]
  @@index([scope, enabled, metricType])
  @@index([resourceId])
  @@index([applicationId])
}

model Incident {
  id String @id @default(uuid()) @db.Uuid
  title String
  description String?
  severity Severity
  status IncidentStatus @default(OPEN)
  resourceId String? @db.Uuid
  applicationId String? @db.Uuid
  alertRuleId String? @db.Uuid
  deduplicationKey String?
  startedAt DateTime @db.Timestamptz(6)
  acknowledgedAt DateTime? @db.Timestamptz(6)
  resolvedAt DateTime? @db.Timestamptz(6)
  createdAt DateTime @default(now()) @db.Timestamptz(6)
  updatedAt DateTime @updatedAt @db.Timestamptz(6)
  resource InfrastructureResource? @relation(fields: [resourceId], references: [id], onDelete: Restrict)
  application Application? @relation(fields: [applicationId], references: [id], onDelete: Restrict)
  alertRule AlertRule? @relation(fields: [alertRuleId], references: [id], onDelete: Restrict)
  events IncidentEvent[]
  @@index([status, createdAt])
  @@index([resourceId, status])
  @@index([applicationId, status])
  @@index([severity, status])
}

model IncidentEvent {
  id String @id @default(uuid()) @db.Uuid
  incidentId String @db.Uuid
  eventType IncidentEventType
  message String
  actorUserId String? @db.Uuid
  createdAt DateTime @default(now()) @db.Timestamptz(6)
  incident Incident @relation(fields: [incidentId], references: [id], onDelete: Restrict)
  actorUser User? @relation(fields: [actorUserId], references: [id], onDelete: Restrict)
  @@index([incidentId, createdAt])
}
```

## Scope, idempotency, and retention rules

| Scope | Required targets | Evaluation target |
| --- | --- | --- |
| `GLOBAL` | Neither ID | Every non-archived resource reporting the rule metric. |
| `RESOURCE` | `resourceId` only | The named non-archived resource. |
| `APPLICATION` | `applicationId` only | Every active resource association for that application. |
| `APPLICATION_RESOURCE` | Both IDs | The named resource while actively associated with the named application. |

The authenticated agent must belong to the metric's resource. Agents generate a UUID `idempotencyKey` per collection batch and reuse it on retries. A Stage 4 batch contains at most one point per metric type, so the unique `(agentId, idempotencyKey, metricType)` constraint makes retries safe. `recordedAt` is supplied by the agent; PostgreSQL assigns `receivedAt`. The API keeps only the Argon2id token hash and never returns it.

For alert-driven incidents, the evaluator derives `deduplicationKey` from scope and concrete target: `resource:<resourceId>`, `application:<applicationId>:resource:<resourceId>`, or `application-resource:<applicationId>:<resourceId>`. Manual incidents have no rule/key.

- Application/resource deletion means setting `archivedAt`; default queries exclude archived rows.
- Unlinking an application/resource pair sets `unlinkedAt`; it never physically deletes the row.
- Agents are revoked/inactivated, never deleted; metrics, incidents, and events are retained indefinitely for this MVP.
- Every foreign key uses `RESTRICT`, preventing database deletes that would destroy historical monitoring data.

## Index and constraint inventory

| Entity | Constraint or index | Purpose |
| --- | --- | --- |
| User | unique `email` | One dashboard account per email. |
| Application | unique `(name, environment)` | Avoid duplicate logical applications. |
| Resource | unique `(hostname, environment)` | Avoid duplicate monitored hosts. |
| ApplicationResource | unique `(applicationId, resourceId)` | Explicit idempotent association. |
| Agent | partial unique active-agent index | At most one active agent per resource. |
| Metric | unique `(agentId, idempotencyKey, metricType)` | Retry-safe ingestion. |
| Metric | `(resourceId, metricType, recordedAt)` index | History/chart/alert lookup. |
| Incident | partial unique active-incident index | One active automated incident per rule/target. |
| IncidentEvent | `(incidentId, createdAt)` index | Ordered incident history. |

## Custom PostgreSQL migration SQL

Prisma cannot fully express partial indexes or the cross-column scope check. The initial migration appends these reviewed statements:

```sql
CREATE UNIQUE INDEX "Agent_one_active_per_resource"
  ON "Agent" ("resourceId")
  WHERE "status" = 'ACTIVE';

CREATE UNIQUE INDEX "Incident_one_active_alert_per_target"
  ON "Incident" ("alertRuleId", "deduplicationKey")
  WHERE "alertRuleId" IS NOT NULL
    AND "deduplicationKey" IS NOT NULL
    AND "status" IN ('OPEN', 'ACKNOWLEDGED', 'INVESTIGATING');

ALTER TABLE "AlertRule" ADD CONSTRAINT "AlertRule_scope_targets"
  CHECK (
    ("scope" = 'GLOBAL' AND "resourceId" IS NULL AND "applicationId" IS NULL)
    OR ("scope" = 'RESOURCE' AND "resourceId" IS NOT NULL AND "applicationId" IS NULL)
    OR ("scope" = 'APPLICATION' AND "resourceId" IS NULL AND "applicationId" IS NOT NULL)
    OR ("scope" = 'APPLICATION_RESOURCE' AND "resourceId" IS NOT NULL AND "applicationId" IS NOT NULL)
  );
```

The future evaluator will create an incident and its initial event in one transaction and treat a partial-unique conflict as an already-active incident.

## Migration record

`20261110044614_init_opsbridge_schema` is applied to `opsbridge_dev` and isolated `opsbridge_test`. It includes Prisma-generated tables, foreign keys, standard indexes, plus the reviewed custom PostgreSQL constraints above.

`npm run db:seed` creates clearly labelled development applications, resources, active associations, and an alert rule. It is idempotent and creates no credentials, agents, metrics, or incidents.
