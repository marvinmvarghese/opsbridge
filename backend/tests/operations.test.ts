import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/database/client.js";
import { evaluateResource } from "../src/modules/alerts/evaluator.js";
import { AlertOperator, AlertRuleScope, Environment, IncidentStatus, MetricType, Severity, UserRole } from "../src/generated/prisma/client.js";

const password = "secure-password-123";
async function clean() { await prisma.$executeRawUnsafe('TRUNCATE TABLE "IncidentEvent", "Metric", "Agent", "ApplicationResource", "AlertRule", "Incident", "Application", "InfrastructureResource", "User" CASCADE'); }
async function adminToken() { const email = "operator@operations.test"; await request(app).post("/api/auth/register").send({ email, password, name: "Operator" }); const user = await prisma.user.findUniqueOrThrow({ where: { email } }); await prisma.user.update({ where: { id: user.id }, data: { role: UserRole.ADMIN } }); return (await request(app).post("/api/auth/login").send({ email, password })).body.data.accessToken as string; }
async function viewerToken() { return (await request(app).post("/api/auth/register").send({ email: "viewer@operations.test", password, name: "Viewer" })).body.data.accessToken as string; }
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const point = (resourceId: string, value: number, key: string, recordedAt: string) => ({ resourceId, idempotencyKey: key, metrics: [{ metricType: MetricType.CPU_USAGE, value, unit: "%", recordedAt }] });
beforeEach(clean);

describe("operational workflow", () => {
  it("creates, transitions, deduplicates, and recovers a sustained threshold incident", async () => {
    const token = await adminToken();
    const application = await request(app).post("/api/applications").set(auth(token)).send({ name: "Operations app", environment: Environment.PRODUCTION, baseUrl: "https://operations.example.test" });
    const resource = await request(app).post("/api/resources").set(auth(token)).send({ name: "Operations node", hostname: "operations-01", operatingSystem: "Linux", environment: Environment.PRODUCTION, applicationIds: [application.body.data.id] });
    const resourceId = resource.body.data.id as string;
    const agent = await request(app).post("/api/agents").set(auth(token)).send({ resourceId });
    await prisma.alertRule.create({ data: { name: "CPU too high", scope: AlertRuleScope.APPLICATION_RESOURCE, applicationId: application.body.data.id, resourceId, metricType: MetricType.CPU_USAGE, operator: AlertOperator.GREATER_THAN, threshold: 80, durationSeconds: 0, severity: Severity.HIGH } });
    expect((await request(app).post("/api/metrics/ingest").set("X-OpsBridge-Agent-Token", agent.body.data.token).send(point(resourceId, 30, "11111111-1111-4111-8111-111111111111", "2026-11-11T00:00:00.000Z"))).status).toBe(201);
    expect(await prisma.incident.count()).toBe(0);
    expect((await request(app).post("/api/metrics/ingest").set("X-OpsBridge-Agent-Token", agent.body.data.token).send(point(resourceId, 95, "22222222-2222-4222-8222-222222222222", "2026-11-11T00:01:00.000Z"))).status).toBe(201);
    await prisma.incidentEvent.deleteMany(); await prisma.incident.deleteMany();
    await Promise.all([evaluateResource(resourceId), evaluateResource(resourceId)]);
    expect(await prisma.incident.count({ where: { status: IncidentStatus.OPEN } })).toBe(1);
    const listed = await request(app).get(`/api/incidents?resourceId=${resourceId}&severity=HIGH&pageSize=10`).set(auth(token));
    expect(listed.status).toBe(200); expect(listed.body.meta.total).toBe(1);
    const incidentId = listed.body.data[0].id;
    const viewer = await viewerToken();
    expect((await request(app).patch(`/api/incidents/${incidentId}`).set(auth(viewer)).send({ status: "ACKNOWLEDGED" })).status).toBe(403);
    expect((await request(app).patch(`/api/incidents/${incidentId}`).set(auth(token)).send({ status: "ACKNOWLEDGED" })).status).toBe(200);
    expect((await request(app).patch(`/api/incidents/${incidentId}`).set(auth(token)).send({ status: "INVESTIGATING" })).status).toBe(200);
    expect((await request(app).patch(`/api/incidents/${incidentId}`).set(auth(token)).send({ status: "ACKNOWLEDGED" })).status).toBe(409);
    await request(app).post("/api/metrics/ingest").set("X-OpsBridge-Agent-Token", agent.body.data.token).send(point(resourceId, 40, "33333333-3333-4333-8333-333333333333", "2026-11-11T00:02:00.000Z"));
    await request(app).post("/api/metrics/ingest").set("X-OpsBridge-Agent-Token", agent.body.data.token).send(point(resourceId, 35, "44444444-4444-4444-8444-444444444444", "2026-11-11T00:03:00.000Z"));
    const detail = await request(app).get(`/api/incidents/${incidentId}`).set(auth(token));
    expect(detail.body.data.status).toBe("RESOLVED"); expect(detail.body.data.events.map((event: { eventType: string }) => event.eventType)).toEqual(["CREATED", "ACKNOWLEDGED", "INVESTIGATING", "RECOVERED"]);
    const summary = await request(app).get("/api/dashboard/summary").set(auth(token));
    expect(summary.status).toBe(200); expect(summary.body.data).toMatchObject({ totalApplications: 1, totalResources: 1, healthyResources: 1, activeIncidents: 0, telemetryStaleAfterSeconds: 300 });
  });

  it("exposes process liveness and database readiness", async () => {
    expect((await request(app).get("/health/live")).body).toEqual({ status: "live", service: "opsbridge-api" });
    expect((await request(app).get("/health/ready")).status).toBe(200);
  });
});
