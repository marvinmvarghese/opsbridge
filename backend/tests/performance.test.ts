import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/database/client.js";
import { Environment, MetricType, UserRole } from "../src/generated/prisma/client.js";

const password = "benchmark-secure-pass-123";

async function clean() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "IncidentEvent", "Metric", "Agent", "ApplicationResource", "AlertRule", "Incident", "Application", "InfrastructureResource", "User" CASCADE'
  );
}

async function setupBenchmarkEnvironment() {
  const email = "admin@perf.test";
  await request(app).post("/api/auth/register").send({ email, password, name: "Admin" });
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  await prisma.user.update({ where: { id: user.id }, data: { role: UserRole.ADMIN } });
  const token = (await request(app).post("/api/auth/login").send({ email, password })).body.data.accessToken as string;

  const appRes = await request(app)
    .post("/api/applications")
    .set({ Authorization: `Bearer ${token}` })
    .send({ name: "Benchmark App", environment: Environment.PRODUCTION, baseUrl: "https://benchmark.example.test" });
  const appId = appRes.body.data.id as string;

  const resourceRes = await request(app)
    .post("/api/resources")
    .set({ Authorization: `Bearer ${token}` })
    .send({
      name: "Perf Node 01",
      hostname: "node-perf-01",
      operatingSystem: "Linux",
      environment: Environment.PRODUCTION,
      applicationIds: [appId],
    });
  const resourceId = resourceRes.body.data.id as string;

  const agentRes = await request(app)
    .post("/api/agents")
    .set({ Authorization: `Bearer ${token}` })
    .send({ resourceId });
  const agentToken = agentRes.body.data.token as string;

  return { token, appId, resourceId, agentToken };
}

function generateBatch(resourceId: string, timestamp: Date, keySuffix: string | number) {
  const pad = String(keySuffix).padStart(12, "0");
  const idempotencyKey = `00000000-0000-4000-8000-${pad}`;
  const iso = timestamp.toISOString();
  return {
    resourceId,
    idempotencyKey,
    metrics: [
      { metricType: MetricType.CPU_USAGE, value: 45.2, unit: "%", recordedAt: iso },
      { metricType: MetricType.MEMORY_USAGE, value: 68.7, unit: "%", recordedAt: iso },
      { metricType: MetricType.DISK_USAGE, value: 34.1, unit: "%", recordedAt: iso },
    ],
  };
}

beforeEach(clean);
afterAll(clean);

describe("Performance and Scalability Benchmarks", () => {
  it("measures metric batch ingestion throughput and latency percentiles", async () => {
    const { resourceId, agentToken } = await setupBenchmarkEnvironment();
    const batchCount = 25;
    const latencies: number[] = [];

    const baseTime = Date.now() - batchCount * 1_000;
    const startTime = performance.now();

    for (let i = 0; i < batchCount; i++) {
      const recordedAt = new Date(baseTime + i * 1_000);
      const batch = generateBatch(resourceId, recordedAt, i + 1);

      const reqStart = performance.now();
      const res = await request(app)
        .post("/api/metrics/ingest")
        .set("X-OpsBridge-Agent-Token", agentToken)
        .send(batch);
      const reqDuration = performance.now() - reqStart;

      expect(res.status).toBe(201);
      expect(res.body.data.accepted).toBe(3);
      latencies.push(reqDuration);
    }

    const totalDuration = performance.now() - startTime;
    latencies.sort((a, b) => a - b);

    const p50 = latencies[Math.floor(latencies.length * 0.5)];
    const p95 = latencies[Math.floor(latencies.length * 0.95)];
    const p99 = latencies[Math.floor(latencies.length * 0.99)];
    const batchesPerSec = (batchCount / (totalDuration / 1000));
    const metricsPerSec = (batchCount * 3 / (totalDuration / 1000));

    expect(p50).toBeGreaterThan(0);
    expect(p95).toBeGreaterThanOrEqual(p50);
    expect(metricsPerSec).toBeGreaterThan(5);

    console.log(
      `[Benchmark: Sequential Ingestion] Batches: ${batchCount}, Total time: ${totalDuration.toFixed(
        1
      )}ms, Throughput: ${batchesPerSec.toFixed(1)} batches/sec (${metricsPerSec.toFixed(
        1
      )} metrics/sec), p50: ${p50.toFixed(1)}ms, p95: ${p95.toFixed(1)}ms, p99: ${p99.toFixed(1)}ms`
    );
  }, 30_000);

  it("measures concurrent metric ingestion performance and idempotency", async () => {
    const { resourceId, agentToken } = await setupBenchmarkEnvironment();
    const concurrency = 10;
    const baseTime = Date.now();

    const batches = Array.from({ length: concurrency }, (_, i) => {
      const recordedAt = new Date(baseTime + i * 1_000);
      return generateBatch(resourceId, recordedAt, 1000 + i);
    });

    const start = performance.now();
    const responses = await Promise.all(
      batches.map((batch) =>
        request(app)
          .post("/api/metrics/ingest")
          .set("X-OpsBridge-Agent-Token", agentToken)
          .send(batch)
      )
    );
    const duration = performance.now() - start;

    for (const res of responses) {
      expect(res.status).toBe(201);
      expect(res.body.data.accepted).toBe(3);
    }

    console.log(
      `[Benchmark: Concurrent Ingestion] ${concurrency} concurrent requests completed in ${duration.toFixed(
        1
      )}ms (${((concurrency / duration) * 1000).toFixed(1)} req/sec)`
    );

    // Test idempotent replay under concurrency
    const replayResponses = await Promise.all(
      batches.map((batch) =>
        request(app)
          .post("/api/metrics/ingest")
          .set("X-OpsBridge-Agent-Token", agentToken)
          .send(batch)
      )
    );

    for (const res of replayResponses) {
      expect(res.status).toBe(201);
      expect(res.body.data.accepted).toBe(0);
      expect(res.body.data.duplicates).toBe(3);
    }
  }, 30_000);

  it("measures database query and pagination latency with preloaded metrics", async () => {
    const { token, resourceId, agentToken } = await setupBenchmarkEnvironment();

    // Ingest 15 batches (45 metrics)
    const count = 15;
    const baseTime = Date.now() - count * 1_000;
    for (let i = 0; i < count; i++) {
      await request(app)
        .post("/api/metrics/ingest")
        .set("X-OpsBridge-Agent-Token", agentToken)
        .send(generateBatch(resourceId, new Date(baseTime + i * 1_000), 2000 + i));
    }

    // Benchmark pagination: page 1 vs page 2 vs page 3 (pageSize=20)
    const p1Start = performance.now();
    const page1Res = await request(app)
      .get(`/api/resources/${resourceId}/metrics?page=1&pageSize=20`)
      .set({ Authorization: `Bearer ${token}` });
    const p1Duration = performance.now() - p1Start;

    expect(page1Res.status).toBe(200);
    expect(page1Res.body.data.length).toBe(20);
    expect(page1Res.body.meta.total).toBe(45);

    const p3Start = performance.now();
    const page3Res = await request(app)
      .get(`/api/resources/${resourceId}/metrics?page=3&pageSize=20`)
      .set({ Authorization: `Bearer ${token}` });
    const p3Duration = performance.now() - p3Start;

    expect(page3Res.status).toBe(200);
    expect(page3Res.body.data.length).toBe(5);

    console.log(
      `[Benchmark: Metric Pagination] Page 1 latency: ${p1Duration.toFixed(1)}ms, Page 3 latency: ${p3Duration.toFixed(1)}ms`
    );

    // Benchmark dashboard summary aggregation query
    const dashStart = performance.now();
    const dashRes = await request(app)
      .get("/api/dashboard/summary")
      .set({ Authorization: `Bearer ${token}` });
    const dashDuration = performance.now() - dashStart;

    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.totalApplications).toBe(1);
    expect(dashRes.body.data.totalResources).toBe(1);

    console.log(`[Benchmark: Dashboard Summary] Aggregation latency: ${dashDuration.toFixed(1)}ms`);

    // Benchmark metric summary group-by query
    const summaryStart = performance.now();
    const summaryRes = await request(app)
      .get(`/api/metrics/summary?resourceId=${resourceId}`)
      .set({ Authorization: `Bearer ${token}` });
    const summaryDuration = performance.now() - summaryStart;

    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.length).toBe(3);

    console.log(`[Benchmark: Metrics Group-By Summary] Aggregation latency: ${summaryDuration.toFixed(1)}ms`);
  }, 30_000);

  it("verifies failure recovery and security boundaries under stress", async () => {
    const { resourceId, agentToken } = await setupBenchmarkEnvironment();

    // 1. Rejected malformed payloads do not corrupt state or crash server
    const malformed = await request(app)
      .post("/api/metrics/ingest")
      .set("X-OpsBridge-Agent-Token", agentToken)
      .send({ resourceId, metrics: [{ metricType: "INVALID_TYPE", value: 50, unit: "%" }] });
    expect(malformed.status).toBe(400);

    // 2. Cross-resource submission is rejected
    const fakeResourceId = "00000000-0000-0000-0000-000000000000";
    const crossResource = await request(app)
      .post("/api/metrics/ingest")
      .set("X-OpsBridge-Agent-Token", agentToken)
      .send(generateBatch(fakeResourceId, new Date(), 9999));
    expect(crossResource.status).toBe(403);

    // 3. System continues to accept valid metrics immediately after failures
    const valid = await request(app)
      .post("/api/metrics/ingest")
      .set("X-OpsBridge-Agent-Token", agentToken)
      .send(generateBatch(resourceId, new Date(), 9998));
    expect(valid.status).toBe(201);
    expect(valid.body.data.accepted).toBe(3);
  }, 30_000);
});
