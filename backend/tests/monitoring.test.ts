import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/database/client.js";
import { Environment, MetricType, UserRole } from "../src/generated/prisma/client.js";

const password = "secure-password-123";
async function cleanDatabase() { await prisma.$executeRawUnsafe('TRUNCATE TABLE "IncidentEvent", "Metric", "Agent", "ApplicationResource", "AlertRule", "Incident", "Application", "InfrastructureResource", "User" CASCADE'); }
async function dashboardToken(role: UserRole, email = `${role.toLowerCase()}@monitoring.test`) {
  await request(app).post("/api/auth/register").send({ email, password, name: role });
  const user = await prisma.user.findUniqueOrThrow({ where: { email } }); await prisma.user.update({ where: { id: user.id }, data: { role } });
  return (await request(app).post("/api/auth/login").send({ email, password })).body.data.accessToken as string;
}
function bearer(token: string) { return { Authorization: `Bearer ${token}` }; }
async function resource(token: string, hostname = "monitor-01.internal") {
  const created = await request(app).post("/api/resources").set(bearer(token)).send({ name: hostname, hostname, operatingSystem: "Ubuntu 24.04", environment: Environment.PRODUCTION });
  return created.body.data.id as string;
}
async function provision(token: string, resourceId: string) { return request(app).post("/api/agents").set(bearer(token)).send({ resourceId }); }
const sample = (resourceId: string, key = "11111111-1111-4111-8111-111111111111") => ({ resourceId, idempotencyKey: key, metrics: [
  { metricType: MetricType.CPU_USAGE, value: 24.5, unit: "%", recordedAt: "2026-11-11T00:00:00.000Z" },
  { metricType: MetricType.MEMORY_USAGE, value: 50, unit: "%", recordedAt: "2026-11-11T00:01:00.000Z" },
] });

beforeEach(cleanDatabase);

describe("agent provisioning and authentication", () => {
  it("provisions a single active agent without exposing its hash, and supports listing/retrieval", async () => {
    const admin = await dashboardToken(UserRole.ADMIN); const resourceId = await resource(admin);
    const created = await provision(admin, resourceId);
    expect(created.status).toBe(201); expect(created.body.data.token).toMatch(/^[0-9a-f-]+\.[A-Za-z0-9_-]+$/); expect(JSON.stringify(created.body)).not.toContain("tokenHash");
    const stored = await prisma.agent.findUniqueOrThrow({ where: { id: created.body.data.id } }); expect(stored.tokenHash).not.toContain(created.body.data.token);
    expect((await provision(admin, resourceId)).status).toBe(409);
    const list = await request(app).get(`/api/agents?resourceId=${resourceId}&pageSize=1`).set(bearer(admin)); expect(list.status).toBe(200); expect(list.body.meta.total).toBe(1); expect(JSON.stringify(list.body)).not.toContain("tokenHash");
    const detail = await request(app).get(`/api/agents/${created.body.data.id}`).set(bearer(admin)); expect(detail.status).toBe(200); expect(JSON.stringify(detail.body)).not.toContain("tokenHash"); expect(detail.body.data.token).toBeUndefined();
  });

  it("enforces dashboard authorization and rejects invalid, cross-resource, and revoked agent credentials", async () => {
    const admin = await dashboardToken(UserRole.ADMIN); const operator = await dashboardToken(UserRole.OPERATOR); const viewer = await dashboardToken(UserRole.VIEWER);
    const resourceId = await resource(admin); const otherResourceId = await resource(admin, "monitor-02.internal");
    expect((await provision(viewer, resourceId)).status).toBe(403);
    const created = await provision(operator, resourceId); const token = created.body.data.token;
    expect((await request(app).post("/api/metrics/ingest").send(sample(resourceId)).set("X-OpsBridge-Agent-Token", "invalid")).status).toBe(401);
    expect((await request(app).post("/api/metrics/ingest").send(sample(resourceId)).set("X-OpsBridge-Agent-Token", admin)).status).toBe(401);
    expect((await request(app).post("/api/metrics/ingest").send(sample(otherResourceId)).set("X-OpsBridge-Agent-Token", token)).status).toBe(403);
    expect((await request(app).post(`/api/agents/${created.body.data.id}/revoke`).set(bearer(viewer))).status).toBe(403);
    expect((await request(app).post("/api/metrics/ingest").send(sample(resourceId)).set("X-OpsBridge-Agent-Token", token)).status).toBe(201);
    expect((await request(app).post(`/api/agents/${created.body.data.id}/revoke`).set(bearer(admin))).status).toBe(200);
    expect((await request(app).post("/api/metrics/ingest").send(sample(resourceId)).set("X-OpsBridge-Agent-Token", token)).status).toBe(401);
    expect(await prisma.metric.count({ where: { resourceId } })).toBe(2);
  });
});

describe("metric ingestion and history", () => {
  it("atomically accepts a valid batch, handles idempotent retries, and updates last seen", async () => {
    const admin = await dashboardToken(UserRole.ADMIN); const resourceId = await resource(admin); const agent = await provision(admin, resourceId); const body = sample(resourceId);
    const first = await request(app).post("/api/metrics/ingest").set("X-OpsBridge-Agent-Token", agent.body.data.token).send(body);
    expect(first.status).toBe(201); expect(first.body.data).toEqual({ accepted: 2, duplicates: 0 });
    const retry = await request(app).post("/api/metrics/ingest").set("X-OpsBridge-Agent-Token", agent.body.data.token).send(body);
    expect(retry.status).toBe(201); expect(retry.body.data).toEqual({ accepted: 0, duplicates: 2 });
    const stored = await prisma.agent.findUniqueOrThrow({ where: { id: agent.body.data.id } }); expect(stored.lastSeenAt).not.toBeNull(); expect(await prisma.metric.count({ where: { resourceId } })).toBe(2);
  });

  it("rejects invalid batches before persisting and returns bounded chronological chart points and summaries", async () => {
    const admin = await dashboardToken(UserRole.ADMIN); const resourceId = await resource(admin); const agent = await provision(admin, resourceId);
    const invalidValue = sample(resourceId); invalidValue.metrics[0].value = 101;
    expect((await request(app).post("/api/metrics/ingest").set("X-OpsBridge-Agent-Token", agent.body.data.token).send(invalidValue)).status).toBe(400);
    const invalidTime = sample(resourceId, "22222222-2222-4222-8222-222222222222"); invalidTime.metrics[0].recordedAt = "not-a-date";
    expect((await request(app).post("/api/metrics/ingest").set("X-OpsBridge-Agent-Token", agent.body.data.token).send(invalidTime)).status).toBe(400);
    const oversized = { ...sample(resourceId, "33333333-3333-4333-8333-333333333333"), metrics: [...sample(resourceId).metrics, { metricType: MetricType.DISK_USAGE, value: 30, unit: "%", recordedAt: "2026-11-11T00:02:00.000Z" }, { metricType: MetricType.CPU_USAGE, value: 25, unit: "%", recordedAt: "2026-11-11T00:03:00.000Z" }] };
    expect((await request(app).post("/api/metrics/ingest").set("X-OpsBridge-Agent-Token", agent.body.data.token).send(oversized)).status).toBe(400);
    expect(await prisma.metric.count({ where: { resourceId } })).toBe(0);
    await request(app).post("/api/metrics/ingest").set("X-OpsBridge-Agent-Token", agent.body.data.token).send(sample(resourceId));
    const history = await request(app).get(`/api/resources/${resourceId}/metrics?metricType=CPU_USAGE&start=2026-11-10T00:00:00.000Z&end=2026-11-12T00:00:00.000Z&page=1&pageSize=1`).set(bearer(admin));
    expect(history.status).toBe(200); expect(history.body.data).toHaveLength(1); expect(history.body.data[0]).toMatchObject({ metricType: "CPU_USAGE", value: 24.5, unit: "%" }); expect(history.body.meta).toEqual({ page: 1, pageSize: 1, total: 1, totalPages: 1 });
    const summary = await request(app).get(`/api/metrics/summary?resourceId=${resourceId}&metricType=CPU_USAGE&start=2026-11-10T00:00:00.000Z&end=2026-11-12T00:00:00.000Z`).set(bearer(admin));
    expect(summary.status).toBe(200); expect(summary.body.data[0]).toMatchObject({ metricType: "CPU_USAGE", count: 1, average: 24.5, minimum: 24.5, maximum: 24.5 });
    expect((await request(app).get(`/api/resources/${resourceId}/metrics?pageSize=101`).set(bearer(admin))).status).toBe(400);
  });
});
