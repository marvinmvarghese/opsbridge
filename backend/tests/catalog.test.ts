import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/database/client.js";
import { AgentStatus, Environment, MetricType, Severity, UserRole } from "../src/generated/prisma/client.js";

const password = "secure-password-123";
async function cleanDatabase() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "IncidentEvent", "Metric", "Agent", "ApplicationResource", "AlertRule", "Incident", "Application", "InfrastructureResource", "User" CASCADE');
}
async function tokenFor(role: UserRole, email = `${role.toLowerCase()}@catalog.test`) {
  await request(app).post("/api/auth/register").send({ email, password, name: role });
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  await prisma.user.update({ where: { id: user.id }, data: { role } });
  const login = await request(app).post("/api/auth/login").send({ email, password });
  return login.body.data.accessToken as string;
}
function bearer(token: string) { return { Authorization: `Bearer ${token}` }; }

beforeEach(cleanDatabase);

describe("applications API", () => {
  it("creates, validates, lists, filters, paginates, updates and archives applications", async () => {
    const admin = await tokenFor(UserRole.ADMIN);
    const input = { name: "Payments", description: "Card processing", environment: Environment.PRODUCTION, baseUrl: "https://payments.example.test", healthCheckPath: "/ready" };
    const create = await request(app).post("/api/applications").set(bearer(admin)).send(input);
    expect(create.status).toBe(201); expect(create.body.data.name).toBe("Payments");
    expect((await request(app).post("/api/applications").set(bearer(admin)).send({ ...input, baseUrl: "https://other.example.test" })).status).toBe(409);
    expect((await request(app).post("/api/applications").set(bearer(admin)).send({ name: "bad" })).status).toBe(400);
    await request(app).post("/api/applications").set(bearer(admin)).send({ ...input, name: "Orders", environment: Environment.STAGING, baseUrl: "https://orders.example.test" });
    const list = await request(app).get("/api/applications?environment=PRODUCTION&search=pay&page=1&pageSize=1").set(bearer(admin));
    expect(list.status).toBe(200); expect(list.body.data).toHaveLength(1); expect(list.body.meta).toEqual({ page: 1, pageSize: 1, total: 1, totalPages: 1 });
    const update = await request(app).patch(`/api/applications/${create.body.data.id}`).set(bearer(admin)).send({ description: "Updated" });
    expect(update.status).toBe(200); expect(update.body.data.description).toBe("Updated");
    expect((await request(app).delete(`/api/applications/${create.body.data.id}`).set(bearer(admin))).status).toBe(200);
    expect((await request(app).get(`/api/applications/${create.body.data.id}`).set(bearer(admin))).status).toBe(404);
    expect((await request(app).get("/api/applications?includeArchived=true").set(bearer(admin))).body.data).toHaveLength(2);
  });

  it("allows all roles to read but only ADMIN and OPERATOR to change applications", async () => {
    const admin = await tokenFor(UserRole.ADMIN); const operator = await tokenFor(UserRole.OPERATOR); const viewer = await tokenFor(UserRole.VIEWER);
    const input = { name: "Catalog", environment: Environment.DEVELOPMENT, baseUrl: "https://catalog.example.test" };
    expect((await request(app).post("/api/applications").set(bearer(viewer)).send(input)).status).toBe(403);
    const created = await request(app).post("/api/applications").set(bearer(operator)).send(input);
    expect(created.status).toBe(201); expect((await request(app).get("/api/applications").set(bearer(viewer))).status).toBe(200);
    expect((await request(app).patch(`/api/applications/${created.body.data.id}`).set(bearer(viewer)).send({ name: "Nope" })).status).toBe(403);
  });
});

describe("resources API", () => {
  it("creates and manages resources and application associations without exposing agent token hashes", async () => {
    const admin = await tokenFor(UserRole.ADMIN);
    const application = await request(app).post("/api/applications").set(bearer(admin)).send({ name: "Portal", environment: Environment.PRODUCTION, baseUrl: "https://portal.example.test" });
    const appId = application.body.data.id;
    const input = { name: "Portal host", hostname: "portal-01.internal", operatingSystem: "Ubuntu 24.04", environment: Environment.PRODUCTION, location: "IN", applicationIds: [appId] };
    const created = await request(app).post("/api/resources").set(bearer(admin)).send(input);
    expect(created.status).toBe(201); expect(created.body.data.applications).toHaveLength(1);
    const resourceId = created.body.data.id;
    const agent = await prisma.agent.create({ data: { resourceId, tokenHash: "must-not-leak", status: AgentStatus.ACTIVE, lastSeenAt: new Date() } });
    await prisma.metric.create({ data: { resourceId, agentId: agent.id, metricType: MetricType.CPU_USAGE, value: "20", unit: "%", recordedAt: new Date(), idempotencyKey: "catalog-test-metric" } });
    await prisma.incident.create({ data: { title: "Historical incident", severity: Severity.LOW, resourceId, startedAt: new Date() } });
    const detail = await request(app).get(`/api/resources/${resourceId}`).set(bearer(admin));
    expect(detail.status).toBe(200); expect(detail.body.data.agents[0]).toMatchObject({ status: "ACTIVE" }); expect(JSON.stringify(detail.body)).not.toContain("must-not-leak");
    expect((await request(app).post("/api/resources").set(bearer(admin)).send({ ...input, name: "Duplicate", applicationIds: [] })).status).toBe(409);
    expect((await request(app).post("/api/resources").set(bearer(admin)).send({ name: "Invalid" })).status).toBe(400);
    const removed = await request(app).patch(`/api/resources/${resourceId}`).set(bearer(admin)).send({ applicationIds: [] });
    expect(removed.status).toBe(200); expect(removed.body.data.applications).toEqual([]);
    const restored = await request(app).patch(`/api/resources/${resourceId}`).set(bearer(admin)).send({ applicationIds: [appId], location: "Mumbai" });
    expect(restored.status).toBe(200); expect(restored.body.data.applications).toHaveLength(1);
    expect((await request(app).patch(`/api/resources/${resourceId}`).set(bearer(admin)).send({ applicationIds: [appId, appId] })).status).toBe(409);
    const list = await request(app).get("/api/resources?environment=PRODUCTION&operatingSystem=Ubuntu%2024.04&search=portal&pageSize=1").set(bearer(admin));
    expect(list.status).toBe(200); expect(list.body.data).toHaveLength(1); expect(list.body.meta.total).toBe(1);
    expect((await request(app).delete(`/api/resources/${resourceId}`).set(bearer(admin))).status).toBe(200);
    expect(await prisma.agent.count({ where: { resourceId } })).toBe(1);
    expect(await prisma.metric.count({ where: { resourceId } })).toBe(1);
    expect(await prisma.incident.count({ where: { resourceId } })).toBe(1);
    expect((await request(app).get("/api/resources").set(bearer(admin))).body.data).toHaveLength(0);
  });

  it("rejects archived association targets and applies authorization boundaries", async () => {
    const admin = await tokenFor(UserRole.ADMIN); const operator = await tokenFor(UserRole.OPERATOR); const viewer = await tokenFor(UserRole.VIEWER);
    const application = await request(app).post("/api/applications").set(bearer(admin)).send({ name: "Archived target", environment: Environment.STAGING, baseUrl: "https://archived.example.test" });
    await request(app).delete(`/api/applications/${application.body.data.id}`).set(bearer(admin));
    const body = { name: "Resource", hostname: "resource-01", operatingSystem: "Linux", environment: Environment.STAGING, applicationIds: [application.body.data.id] };
    expect((await request(app).post("/api/resources").set(bearer(admin)).send(body)).status).toBe(404);
    expect((await request(app).post("/api/resources").set(bearer(viewer)).send({ ...body, applicationIds: [] })).status).toBe(403);
    const created = await request(app).post("/api/resources").set(bearer(operator)).send({ ...body, applicationIds: [] });
    expect(created.status).toBe(201); expect((await request(app).get("/api/resources").set(bearer(viewer))).status).toBe(200);
    expect((await request(app).delete(`/api/resources/${created.body.data.id}`).set(bearer(viewer))).status).toBe(403);
  });
});
