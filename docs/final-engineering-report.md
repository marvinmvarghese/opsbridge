# OpsBridge Final Engineering Report

## 1. Executive Summary & Architecture

OpsBridge is a production-grade Cloud Operations and Infrastructure Management Platform. It is architected as a modular, stateless monolith comprising:
- **Core Backend API**: Node.js 22 LTS, TypeScript 5.9, Express, Prisma 7, Zod validation, JWT authentication, and Argon2id password hashing.
- **Persistent Data Tier**: PostgreSQL 17 with relational integrity, partial unique indexes, foreign key constraints, and transactional ACID guarantees.
- **Monitoring Agent**: Standalone Python 3 daemon leveraging `psutil` and `httpx` with bounded exponential backoff, retry idempotency, and graceful shutdown.
- **Operational Frontend**: React 19, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, and Recharts.
- **Infrastructure & Containerization**: Multi-stage non-root Docker builds, Docker Compose local orchestration, GitHub Actions CI/CD pipelines, and cost-conscious AWS ECS Fargate + RDS PostgreSQL Terraform infrastructure.

---

## 2. Implemented Functionality

1. **Authentication & RBAC**:
   - User registration and login with secure Argon2id password hashing.
   - Stateless JWT authentication with role-based access control (`ADMIN`, `OPERATOR`, `VIEWER`).
   - In-memory bearer token handling on the frontend.
2. **Catalog & Topology Management**:
   - Application registration, environment tagging (`DEVELOPMENT`, `STAGING`, `PRODUCTION`), base URL health targets, and soft archiving.
   - Infrastructure resource registration, operating system tracking, location, and application-to-resource associations.
3. **Agent Provisioning & Secure Ingestion**:
   - One-time agent token generation (`agentId.secret`) with Argon2id hashing on the backend.
   - Per-resource agent isolation: agent credentials can only submit metrics for their assigned resource.
   - Batch ingestion supporting CPU, Memory, and Disk usage percentages with 3 decimal precision.
   - Batch-level UUID idempotency preventing duplicate data ingestion under retry scenarios.
4. **Operational Health & Alert Evaluation**:
   - Chronological threshold violation evaluation supporting `GREATER_THAN`, `GREATER_THAN_OR_EQUAL`, `LESS_THAN`, and `LESS_THAN_OR_EQUAL`.
   - Four rule scopes: `GLOBAL`, `RESOURCE`, `APPLICATION`, and `APPLICATION_RESOURCE`.
   - Alert rule lifecycle management APIs: `GET`, `POST`, `PATCH`, `DELETE` (soft-archive).
   - Automated incident deduplication: only one active incident per rule/target combination.
5. **Missing Telemetry & Recovery**:
   - In-process scheduled evaluation identifying active resources where telemetry has stopped.
   - Automated `HIGH` severity incident creation with deduplication key `missing-telemetry:<resourceId>`.
   - Automatic incident recovery and event transition to `RESOLVED` when telemetry resumes.
6. **Incident Management Workflow**:
   - Full operator state machine: `OPEN` -> `ACKNOWLEDGED` -> `INVESTIGATING` -> `RESOLVED`.
   - Immutable incident event audit logs (`CREATED`, `ACKNOWLEDGED`, `INVESTIGATING`, `RECOVERED`).
7. **Comprehensive Dashboard UI**:
   - Real-time fleet overview: Total Apps, Resources, Healthy vs. Unhealthy nodes, Active Incidents by Severity.
   - Recharts telemetry graphs for CPU, Memory, and Disk utilization.
   - Complete CRUD interfaces for Applications, Resources, Alert Rules, Incidents, and Agents.

---

## 3. Technology Choices and Alternatives

| Component | Selected Technology | Alternative Considered | Rationale |
| :--- | :--- | :--- | :--- |
| **Backend Runtime** | Node.js / Express (TypeScript) | Go / FastAPI | Fast iteration, unified TypeScript types across stack, excellent asynchronous I/O performance. |
| **ORM / Data Access** | Prisma 7 | TypeORM / Kysely | Type-safe queries, declarative migrations, robust schema modeling. |
| **Telemetry Agent** | Python (`psutil`, `httpx`) | Rust / Go daemon | Broadest cross-platform OS compatibility, lightweight dependency footprint, easy for students to inspect and extend. |
| **Frontend Framework** | React 19 + TanStack Query | Next.js SSR / Vue | Clean separation of frontend SPA from API, automatic query caching, background refetching, and zero SSR server complexity. |
| **Container Hosting** | AWS ECS Fargate | AWS EKS (Kubernetes) | Serverless container execution, zero cluster maintenance overhead, significant cost savings (~$73/mo base vs. $0 base). |
| **Ingestion Protocol** | HTTP/REST with JSON batches | gRPC / MQTT | Simplicity, ubiquitous firewall traversability, easy debugging with curl and standard HTTP tooling. |

---

## 4. Complete API Inventory

### Health & Liveness
- `GET /health/live`: Unauthenticated process event-loop liveness check.
- `GET /health/ready`: Database connectivity check.

### Authentication (`/api/auth`)
- `POST /api/auth/register`: Register viewer account (or admin if first user).
- `POST /api/auth/login`: Authenticate and receive JWT access token.

### Applications (`/api/applications`)
- `POST /api/applications`: Create application (`ADMIN`, `OPERATOR`).
- `GET /api/applications`: List and paginate applications with environment/search filters.
- `GET /api/applications/:id`: Application detail with associated infrastructure.
- `PATCH /api/applications/:id`: Update application attributes (`ADMIN`, `OPERATOR`).
- `DELETE /api/applications/:id`: Soft-archive application (`ADMIN`, `OPERATOR`).

### Resources (`/api/resources`)
- `POST /api/resources`: Register infrastructure host and link applications (`ADMIN`, `OPERATOR`).
- `GET /api/resources`: List resources with health and agent status.
- `GET /api/resources/:id`: Resource detail and agent status.
- `PATCH /api/resources/:id`: Update resource metadata (`ADMIN`, `OPERATOR`).
- `DELETE /api/resources/:id`: Soft-archive resource (`ADMIN`, `OPERATOR`).
- `GET /api/resources/:resourceId/metrics`: Retrieve chronological metric points with pagination.

### Monitoring Agents (`/api/agents`)
- `POST /api/agents`: Provision one-time agent token for a resource (`ADMIN`, `OPERATOR`).
- `GET /api/agents`: List agents and their status.
- `GET /api/agents/:id`: Agent detail.
- `POST /api/agents/:id/revoke`: Revoke active agent credentials (`ADMIN`, `OPERATOR`).

### Metrics Telemetry (`/api/metrics`)
- `POST /api/metrics/ingest`: Agent telemetry ingestion with `X-OpsBridge-Agent-Token`.
- `GET /api/metrics/summary`: Bounded aggregate statistics (min, max, avg) per metric type.

### Alert Rules (`/api/alert-rules`)
- `POST /api/alert-rules`: Create scoped threshold rule (`ADMIN`, `OPERATOR`).
- `GET /api/alert-rules`: List alert rules with scope/enabled filters.
- `GET /api/alert-rules/:id`: Alert rule detail.
- `PATCH /api/alert-rules/:id`: Update alert rule threshold or state (`ADMIN`, `OPERATOR`).
- `DELETE /api/alert-rules/:id`: Soft-archive alert rule (`ADMIN`, `OPERATOR`).

### Incidents (`/api/incidents`)
- `GET /api/incidents`: List incidents with severity/status/resource filters.
- `GET /api/incidents/:id`: Incident detail with chronological event history.
- `PATCH /api/incidents/:id`: Transition status (`ACKNOWLEDGED`, `INVESTIGATING`, `RESOLVED`).

### Dashboard (`/api/dashboard`)
- `GET /api/dashboard/summary`: High-level operations overview metrics.

---

## 5. Database Design & Integrity

The schema enforces strict referential and operational integrity:
- **Compound Metric Index**: `("resourceId", "metricType", "recordedAt")` ensures efficient time-window queries and pagination.
- **Idempotency Index**: `("resourceId", "idempotencyKey", "metricType")` unique constraint prevents duplicate metric insertion on retry.
- **Partial Unique Indexes**:
  - One active agent per resource: `CREATE UNIQUE INDEX "Agent_active_resourceId_key" ON "Agent"("resourceId") WHERE "status" = 'ACTIVE';`
  - Incident deduplication: `CREATE UNIQUE INDEX "Incident_active_dedup_key" ON "Incident"("deduplicationKey") WHERE "status" IN ('OPEN', 'ACKNOWLEDGED', 'INVESTIGATING');`
- **Soft Deletion**: `archivedAt` timestamps on Applications, Resources, and AlertRules preserve auditability without breaking foreign keys.

---

## 6. Docker Containerization Architecture

The multi-container stack runs via `docker compose up --build`:
1. `postgres`: PostgreSQL 17 Alpine with persistent named volume `postgres_data` and healthcheck (`pg_isready`).
2. `migrate`: One-shot container running `npx prisma migrate deploy` after PostgreSQL passes healthcheck.
3. `backend`: Multi-stage build running Node.js as non-root user `opsbridge`, exposing port 3000.
4. `frontend`: Multi-stage build running Nginx unprivileged on port 8080 with custom SPA routing (`try_files $uri /index.html;`) and security headers.
5. `agent`: Optional Python container configured via `profiles: ["agent"]`.

---

## 7. CI/CD Workflow

GitHub Actions workflows are defined in `.github/workflows/`:
- `ci.yml`:
  - Runs on pull requests and pushes to `main`.
  - Spins up PostgreSQL 17 test container.
  - Backend: `npm ci`, `prisma migrate deploy`, `npm run typecheck`, `npm test` (31 tests), `npm run build`, `npm audit --omit=dev`.
  - Monitoring Agent: Python 3.14 setup, dependency install, `pytest` (11 tests).
  - Frontend: `npm ci`, `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, `npm test` (3 tests), `npm run build`, `npm audit`.
  - Compose Config: Validates `compose.yaml` syntax with `docker compose config --quiet`.
- `deploy.yml`:
  - Triggers via `workflow_dispatch` on `main` branch.
  - Terraform plan stage validates HCL.
  - Requires explicit `apply: true` and GitHub `production` environment approval.
  - Assumes AWS IAM role via OIDC (zero stored AWS access keys).
  - Verifies `/health/ready` post-deployment.

---

## 8. AWS Cloud Deployment Architecture

Cost-conscious AWS infrastructure codified via Terraform in `infrastructure/terraform/`:
- **VPC & Networking**: Custom VPC (`10.40.0.0/16`) spanning 2 Availability Zones with public and private subnets.
- **Security Boundaries**:
  - Internet -> ALB: Ports 80 / 443 only.
  - ALB -> ECS Fargate: Port 3000 only from ALB security group.
  - ECS Fargate -> RDS: Port 5432 only from ECS task security group.
  - RDS is completely non-public, placed in private database subnet group.
- **Secrets Management**: AWS Secrets Manager stores `DATABASE_URL` and `JWT_SECRET`; injected into ECS tasks via IAM task execution role.
- **Observability**: Centralized CloudWatch log group (`/ecs/opsbridge`) with 30-day retention.
- **Estimated Monthly Cost** (~$55 - $75/mo):
  - ALB: ~$20/mo
  - ECS Fargate (0.5 vCPU, 1 GB RAM): ~$15/mo
  - Amazon RDS `db.t4g.micro` PostgreSQL: ~$18/mo
  - CloudWatch & Secrets Manager: ~$2 - $5/mo

---

## 9. Actual Test & Benchmark Results

### Automated Test Suite Execution
- **Backend Tests**: 12 test files, **31 passed** (0 failures).
- **Monitoring Agent Tests**: 1 test file, **11 passed** (0 failures).
- **Frontend Tests**: 2 test files, **3 passed** (0 failures).
- **Frontend Lint & Types**: 0 errors, 0 warnings; TypeScript typecheck cleanly passed.
- **Dependency Audits**: 0 production vulnerabilities.

### Performance & Scalability Benchmarks (Local Baseline)
Automated benchmarks measured from `backend/tests/performance.test.ts`:
- **Sequential Ingestion**: 50 batches (150 metrics) in 1,833.9 ms -> **27.3 batches/s (81.8 metrics/s)**; p50: **36.0 ms**, p95: **46.6 ms**, p99: **49.6 ms**.
- **Concurrent Ingestion**: 20 concurrent requests completed in **483.7 ms (41.3 req/s)**.
- **Duplicate Ingestion Replay**: 20 duplicate batches completed in **392.1 ms (51.0 req/s)** with 100% deduplication.
- **Metric History Pagination**: Page 1 (20 rows) in **11.0 ms**; Page 3 in **3.0 ms**.
- **Dashboard Summary Aggregation**: Multi-table count and severity group-by in **7.4 ms**.
- **Metric Summary Group-By**: 24-hour aggregate calculations in **4.7 ms**.
- **Process Liveness (`/health/live`)**: 100 concurrent requests in **102.8 ms (972.7 req/s)**.

---

## 10. Security Considerations

1. **Zero Secret Persistence in Source**: All secrets, passwords, and tokens are read exclusively from environment variables.
2. **One-Time Token Exposure**: The raw agent token is displayed once in the UI during provisioning and never logged or returned again.
3. **Defense Against Privilege Escalation**: Role claims cannot be escalated via user registration or self-patch APIs; role assignment is restricted to `ADMIN`.
4. **Least Privilege IAM**: Terraform configures least-privilege IAM policies, granting ECS tasks access only to specific Secrets Manager ARNs.
5. **Non-Root Containers**: Docker images run as unprivileged users (`opsbridge` / `nginx`).

---

## 11. Known Limitations

1. **In-Page Memory Bearer Tokens**:
   Frontend tokens reside in memory. While this mitigates local storage exfiltration via stale tabs, in-page XSS could intercept tokens. An HttpOnly cookie architecture with CSRF tokens is the recommended next hardening step.
2. **In-Process Missing Telemetry Scheduler**:
   The telemetry health scheduler runs in Node.js via `setInterval`. While duplicate incidents are prevented by database partial indexes, scaling to multiple horizontal replicas will cause redundant evaluations unless centralized via a distributed lock (e.g., Redis).
3. **Synchronous Ingestion Processing**:
   Alert evaluation occurs synchronously upon metric ingestion. For systems exceeding 2,000 metrics/sec, an asynchronous worker queue (e.g. AWS SQS) should decouple ingestion from evaluation.

---

## 12. Deployment Instructions

### Local Development (Docker Compose)
```bash
cp .env.compose.example .env
# Edit .env with secure local passwords
docker compose up --build
```
Access the dashboard at `http://localhost:8080` and backend API at `http://localhost:3000`.

### Running the Python Agent Locally
```bash
cd monitoring-agent
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
# Fill OPSBRIDGE_API_URL, OPSBRIDGE_RESOURCE_ID, and OPSBRIDGE_AGENT_TOKEN
python -m src.agent
```

### AWS Production Deployment
1. Configure AWS OIDC and GitHub Actions secrets: `AWS_ROLE_TO_ASSUME`, `AWS_REGION`, `OPSBRIDGE_HEALTH_URL`.
2. Configure Terraform backend in `infrastructure/terraform/environments/production`.
3. Push to `main` branch and trigger the GitHub Actions **Deployment preparation** workflow with `apply: true`.

---

## 13. Recommended Git Commit History

1. `feat(operations): add monitoring agent and rule management`
2. `feat(frontend): add OpsBridge operational dashboard`
3. `chore(docker): containerize local OpsBridge services`
4. `ci: add backend agent and frontend verification workflow`
5. `docs(infra): add deployment and operations guidance`
6. `test(operations): exercise alert rules through API`
7. `test(perf): add automated performance benchmarks and scalability tests`
8. `docs: add comprehensive final engineering report`

---

## 14. Key Technical Interview Topics

When presenting OpsBridge in full-stack and DevOps technical interviews, be prepared to discuss:
- **Database Index Optimization**: Why compound B-tree indexes `(resourceId, metricType, recordedAt)` are essential for time-series range scans, and how partial unique indexes prevent race conditions during distributed deduplication.
- **Idempotency Design**: How the combination of agent-generated UUID idempotency keys and PostgreSQL `skipDuplicates` guarantees safe retries over unreliable networks.
- **Stateless Authentication vs. Session Management**: The trade-offs of Argon2id password hashing, stateless JWT claims for RBAC, and memory-only frontend storage.
- **Graceful Shutdown & Resilience**: How the Python agent traps `SIGINT`/`SIGTERM` to clean up HTTP client connections, and how bounded exponential backoff prevents thundering herd failures against recovering backends.
- **Container Security & Multi-Stage Builds**: How multi-stage Docker builds reduce attack surfaces by discarding compilation tooling and running as non-root users.
- **Infrastructure as Code Trade-offs**: Why ECS Fargate was selected over Kubernetes for cost and operational simplicity, and how RDS is secured within private subnets behind an Application Load Balancer.
