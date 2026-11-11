import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/database/client.js";
import { Environment, UserRole } from "../src/generated/prisma/client.js";

const password = "secure-password-123";
async function clean() { await prisma.$executeRawUnsafe('TRUNCATE TABLE "IncidentEvent", "Metric", "Agent", "ApplicationResource", "AlertRule", "Incident", "Application", "InfrastructureResource", "User" CASCADE'); }
async function token(role: UserRole) { const email = `${role.toLowerCase()}@rules.test`; await request(app).post("/api/auth/register").send({ email, password, name: role }); const user = await prisma.user.findUniqueOrThrow({ where: { email } }); await prisma.user.update({ where: { id: user.id }, data: { role } }); return (await request(app).post("/api/auth/login").send({ email, password })).body.data.accessToken as string; }
const auth = (value: string) => ({ Authorization: `Bearer ${value}` });
beforeEach(clean);

describe("alert rule management", () => {
  it("validates scoped targets, archives rules, and enforces RBAC", async () => {
    const admin = await token(UserRole.ADMIN);
    const viewer = await token(UserRole.VIEWER);
    const application = await request(app).post("/api/applications").set(auth(admin)).send({ name: "Rules app", environment: Environment.DEVELOPMENT, baseUrl: "https://rules.example.test" });
    const resource = await request(app).post("/api/resources").set(auth(admin)).send({ name: "Rules host", hostname: "rules-host", operatingSystem: "Linux", environment: Environment.DEVELOPMENT, applicationIds: [application.body.data.id] });
    const payload = { name: "CPU alert", scope: "APPLICATION_RESOURCE", applicationId: application.body.data.id, resourceId: resource.body.data.id, metricType: "CPU_USAGE", operator: "GREATER_THAN", threshold: 80, durationSeconds: 30, severity: "HIGH" };
    expect((await request(app).post("/api/alert-rules").set(auth(viewer)).send(payload)).status).toBe(403);
    const created = await request(app).post("/api/alert-rules").set(auth(admin)).send(payload);
    expect(created.status).toBe(201);
    expect((await request(app).post("/api/alert-rules").set(auth(admin)).send({ ...payload, name: "invalid", scope: "GLOBAL" })).status).toBe(400);
    expect((await request(app).get("/api/alert-rules?scope=APPLICATION_RESOURCE").set(auth(viewer))).body.meta.total).toBe(1);
    const archived = await request(app).delete(`/api/alert-rules/${created.body.data.id}`).set(auth(admin));
    expect(archived.status).toBe(200); expect(archived.body.data.enabled).toBe(false); expect(archived.body.data.archivedAt).toBeTruthy();
    expect((await request(app).get(`/api/alert-rules/${created.body.data.id}`).set(auth(admin))).status).toBe(404);
  });
});
