# Scalability and Performance Architecture

## 1. Current Architecture and Limitations

OpsBridge is architected as a modular, stateless monolith:
- **API Tier**: Node.js / Express running TypeScript with asynchronous I/O and JWT/Bearer authentication.
- **Database Tier**: Single primary PostgreSQL instance managed via Prisma ORM and raw connection pooling.
- **Agent Telemetry Tier**: Lightweight Python agents transmitting batched, validated metrics over HTTPS using fixed per-resource credentials (`X-OpsBridge-Agent-Token`).
- **Alert Evaluation**: In-process alert evaluation executed asynchronously immediately following batch ingestion (`evaluateResource(resourceId)`).

### Limitations
- **Synchronous Telemetry Processing**: Each metric batch undergoes validation, database transaction insertion (`createMany` with `skipDuplicates`), agent `lastSeenAt` update, and immediate alert rule query evaluation.
- **Single Primary Database**: All reads and writes target the same PostgreSQL database instance. As metrics volume increases, index maintenance and write contention on the `Metric` table will degrade write throughput.
- **State in Memory**: The background missing-telemetry scheduler runs inside the Node.js API process using a local timer (`setInterval`). While the deduplication relies on database transactions and partial unique indexes (making multiple instances safe from duplicate incidents), scheduler executions are not distributed or coordinated across instances.

---

## 2. Potential Bottlenecks

1. **`Metric` Table Write Volume & Index Maintenance**:
   Every 30 seconds, each active agent submits 3 metrics. For 10,000 resources, this yields 1,000 metrics/sec. The `(resourceId, metricType, recordedAt)` compound B-tree index must be updated for each row, causing write amplification and WAL pressure.
2. **Alert Evaluation Overhead**:
   Querying active alert rules and recent metrics for a resource after every batch submission causes CPU and I/O overhead proportional to the ingestion rate.
3. **Dashboard Aggregation Scans**:
   Querying `/api/dashboard/summary` or `/api/metrics/summary` scans recent metric and incident records. Without caching, concurrent dashboard operators can compete with ingestion transactions for database lock and buffer pool capacity.
4. **Database Connection Pool Exhaustion**:
   Prisma creates connection pools per container instance. If horizontal API replicas scale up without connection pooling proxies (e.g., AWS RDS Proxy or PgBouncer), PostgreSQL will exceed `max_connections`, leading to connection rejection (HTTP 500).

---

## 3. Measured Benchmark Results

Automated performance benchmarks were executed on the local test environment using `backend/tests/performance.test.ts` against PostgreSQL:

| Benchmark Scenario | Metric Volume / Count | Total Duration | Throughput | Latency Percentiles |
| :--- | :--- | :--- | :--- | :--- |
| **Sequential Ingestion** | 50 batches (150 metrics) | 1,833.9 ms | **27.3 batches/s** (81.8 metrics/s) | **p50**: 36.0 ms<br>**p95**: 46.6 ms<br>**p99**: 49.6 ms |
| **Concurrent Ingestion** | 20 concurrent batches | 483.7 ms | **41.3 req/s** | Average: ~24.2 ms / req |
| **Concurrent Replay (Idempotency)** | 20 duplicate batches | 392.1 ms | **51.0 req/s** | 100% duplicate metrics detected; 0 duplicate writes |
| **Metric History Pagination (Page 1)** | 20 items / 90 total | 11.0 ms | — | Immediate index lookup |
| **Metric History Pagination (Page 3)** | 20 items / 90 total | 3.0 ms | — | Fast offset/seek via compound index |
| **Dashboard Summary Aggregation** | Multi-table count + group-by | 7.4 ms | — | Sub-10ms response time |
| **Metric Summary Group-By Query** | 24-hour window aggregations | 3.7 – 4.7 ms | — | Efficient group-by aggregation |
| **Process Liveness (`/health/live`)** | 100 concurrent requests | 102.8 ms | **972.7 req/s** | Pure Node.js event-loop throughput |

*Note: These benchmarks reflect single-node local execution against a dedicated PostgreSQL test instance. Production throughput will scale with allocated vCPU, database IOPS, and network bandwidth.*

---

## 4. How Horizontal Scaling Would Work

1. **Stateless API Replicas**:
   The backend API maintains no sticky sessions and stores no secrets in memory. It can scale horizontally behind an AWS Application Load Balancer (ALB).
2. **Health-Check Driven Scaling**:
   Target groups use `/health/ready` (which tests database connectivity) and `/health/live` to automatically replace degraded containers.
3. **Cross-Availability Zone Distribution**:
   ECS Fargate tasks or EC2 instances can be deployed across multiple AZs (`ap-south-1a`, `ap-south-1b`) for high availability.

---

## 5. Managing Database Connections

When running $N$ API container replicas, each with a Prisma pool size of $M$ connections:
$$\text{Total Connections} = N \times M$$

- **Prisma Connection Limit**: Configure `connection_limit` in the database URL (e.g. `postgresql://...?connection_limit=10`).
- **RDS Proxy / PgBouncer**:
  To support dozens of stateless API instances without overwhelming PostgreSQL:
  - Deploy **AWS RDS Proxy** between ECS Fargate tasks and Amazon RDS PostgreSQL.
  - RDS Proxy shares and reuses database connections, preventing connection thrashing and reducing failover time by up to 66%.

---

## 6. How Telemetry Ingestion Can Scale

1. **Agent-Side Batching**:
   Agents batch 3 metrics per request. If scaling to tens of thousands of resources, increase the collection interval from 30s to 60s or batch multiple consecutive intervals if the monitored node experiences network jitter.
2. **Bulk Ingestion via Postgres `COPY` or Batched Multi-row Inserts**:
   Prisma's `createMany` emits multi-row `INSERT INTO ... VALUES (...) ON CONFLICT DO NOTHING`, which batches writes efficiently within a single round-trip.
3. **Decoupled Alert Evaluation**:
   Move `evaluateResource(resourceId)` out of the HTTP request lifecycle. Telemetry ingestion should only persist raw metrics and acknowledge HTTP 201; an asynchronous queue worker evaluates thresholds out-of-band.

---

## 7. When Redis or Message Queues Become Justified

Do **NOT** introduce Redis or Kafka prematurely. They become justified when:
- **Ingestion Decoupling**: When ingestion throughput exceeds PostgreSQL write IOPS (e.g. > 5,000 metrics/sec), an Amazon SQS queue, Redis Stream, or Apache Kafka cluster acts as a durable write buffer.
- **Dashboard Response Caching**: When thousands of users actively view dashboards, caching `/api/dashboard/summary` in Redis with a 5-to-15-second TTL eliminates repeated database table counts.
- **Distributed Scheduler**: If multiple API replicas run the missing-telemetry evaluator, a Redis distributed lock (`Redlock`) or job scheduler (BullMQ) ensures only one replica triggers the evaluation per interval.

---

## 8. When PostgreSQL Partitioning Becomes Justified

PostgreSQL declarative table partitioning (by range on `recordedAt`) becomes justified when:
1. **Table Size Exceeds Memory**: When the `Metric` table exceeds available RAM (typically > 50–100 million rows or > 20 GB).
2. **Data Retention / Purging**: Dropping an old partition (e.g., `DROP TABLE metric_y2026m10;`) is instantaneous ($O(1)$) and generates zero WAL overhead, unlike `DELETE FROM "Metric" WHERE "recordedAt" < NOW() - INTERVAL '30 days'` which causes intense vacuum churn and row bloat.
3. **Partition Pruning**: Queries filtering by `start` and `end` timestamps automatically prune partitions, scanning only relevant time slices.

---

## 9. When Kubernetes Becomes Appropriate

OpsBridge uses AWS ECS Fargate and Docker Compose for production and local development. Kubernetes (EKS) is **NOT** recommended initially due to:
- Excessive operational overhead (control plane management, CNI, CSI, ingress controllers, cluster upgrades).
- Cost minimums ($73/month per EKS control plane plus node groups).

Kubernetes becomes appropriate only when:
- Multi-cloud or on-premise operational parity is required.
- The organization has a dedicated platform/SRE team managing unified GitOps tooling (ArgoCD, Helm, cert-manager).
- Complex microservice topologies, service mesh (mTLS via Istio/Linkerd), and fine-grained autoscaling (KEDA based on SQS queue depth) become necessary.

---

## 10. Load Testing Strategy and Required Measurements

### Load Testing Methodology
- **Tooling**: Use `k6` or `Locust` to simulate realistic agent and operator behaviors.
- **Environment**: Always execute load tests against an isolated staging environment with an identical RDS instance size; never against development or production.
- **Scenarios**:
  1. *Sustained Agent Ingestion*: 500 concurrent agents pushing metrics every 30s for 1 hour.
  2. *Spike Test*: 2,000 agents reporting simultaneously after network restoration.
  3. *Operator Burst*: 50 concurrent operators loading dashboard and history pages during an active incident.

### Mandatory Measurements Before Making Architectural Changes
Before adding queues, caches, or partitioning, verify through concrete metrics:
- **p50, p95, p99 Ingestion Latency** (target: p95 < 100 ms).
- **PostgreSQL Write Latency & IOPS** (via CloudWatch `WriteIOPS`, `DiskQueueDepth`).
- **CPU Utilization of API containers & RDS instance** (target: < 70% sustained).
- **Prisma Connection Wait Time** (time spent waiting for an available connection from the pool).
- **Deadlock and Lock Wait Counts** in PostgreSQL `pg_stat_database`.
- **Cache Hit Ratio** in PostgreSQL buffer cache (`pg_stat_database.blks_hit / (blks_hit + blks_read)` > 99%).
