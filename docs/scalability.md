# Scalability and performance

The current architecture is a modular monolith: stateless HTTP API instances, PostgreSQL, in-process alert evaluation, and direct agent HTTP batches. It is appropriate for local and early-stage use, not a demonstrated million-user system.

The main limits are synchronous alert evaluation after ingestion, a single PostgreSQL write path, growing metric-table indexes, dashboard aggregation load, and database connection limits. Existing mitigation includes three-metric batches, idempotency keys, bounded query pages (100), a `(resourceId, metricType, recordedAt)` metric index, and Prisma/`pg` pooling.

To scale safely: add API replicas behind a load balancer; cap total pool connections below RDS capacity; benchmark ingestion and dashboard latency; retain/downsample old metrics; consider time partitioning only after query plans and retention volume justify it. Redis or a queue becomes useful when ingestion needs asynchronous durable buffering or alert work cannot fit request latency. Kubernetes becomes appropriate only when operational needs exceed managed-container deployment, not as a default.

Suggested measurements: accepted metrics/sec, p50/p95/p99 ingestion latency, active database connections, slow-query plans, dashboard p95, retry/error rate, queue delay if added, storage/index growth, and agent recovery time. Run repeatable load tests against a disposable database; never against `opsbridge_dev`. No throughput claim is made until such a test is run.

## Local baseline

On 2026-11-11, a local development API process served 100 concurrent unauthenticated `GET /health/live` requests in 102.8 ms (approximately 972.7 requests/sec). This only measures the process-only health endpoint on the developer workstation; it is not a metrics-ingestion, database, dashboard, production, or capacity benchmark.
