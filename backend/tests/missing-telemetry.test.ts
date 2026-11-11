import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/database/client.js";
import { AgentStatus, Environment, IncidentStatus } from "../src/generated/prisma/client.js";
import { evaluateMissingTelemetry } from "../src/modules/monitoring/missing-telemetry.js";

async function clean() { await prisma.$executeRawUnsafe('TRUNCATE TABLE "IncidentEvent", "Metric", "Agent", "ApplicationResource", "AlertRule", "Incident", "Application", "InfrastructureResource", "User" CASCADE'); }
beforeEach(clean);

describe("missing telemetry evaluation", () => {
  it("deduplicates stale incidents and records automatic recovery", async () => {
    const resource = await prisma.infrastructureResource.create({ data: { name: "Stale host", hostname: "stale-host", operatingSystem: "Linux", environment: Environment.DEVELOPMENT } });
    const agent = await prisma.agent.create({ data: { resourceId: resource.id, tokenHash: "hash", status: AgentStatus.ACTIVE, lastSeenAt: new Date(Date.now() - 600_000) } });
    await Promise.all([evaluateMissingTelemetry(60), evaluateMissingTelemetry(60)]);
    expect(await prisma.incident.count({ where: { resourceId: resource.id, status: IncidentStatus.OPEN } })).toBe(1);
    await prisma.agent.update({ where: { id: agent.id }, data: { lastSeenAt: new Date() } });
    await evaluateMissingTelemetry(60);
    const incident = await prisma.incident.findFirstOrThrow({ where: { resourceId: resource.id }, include: { events: true } });
    expect(incident.status).toBe(IncidentStatus.RESOLVED);
    expect(incident.events.map((event) => event.eventType).sort()).toEqual(["CREATED", "RECOVERED"]);
  });
});
