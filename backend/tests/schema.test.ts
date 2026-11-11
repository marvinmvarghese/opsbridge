import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { env } from "../src/config/env.js";
import {
  AgentStatus,
  AlertOperator,
  AlertRuleScope,
  Environment,
  IncidentStatus,
  MetricType,
  PrismaClient,
  Severity,
} from "../src/generated/prisma/client.js";

if (!env.testDatabaseUrl) {
  throw new Error("TEST_DATABASE_URL is required for isolated schema tests.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.testDatabaseUrl }),
});

beforeEach(async () => {
  await prisma.incidentEvent.deleteMany();
  await prisma.incident.deleteMany();
  await prisma.metric.deleteMany();
  await prisma.alertRule.deleteMany();
  await prisma.agent.deleteMany();
  await prisma.applicationResource.deleteMany();
  await prisma.infrastructureResource.deleteMany();
  await prisma.application.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createResource() {
  return prisma.infrastructureResource.create({
    data: { name: "Test Resource", hostname: "test-host", operatingSystem: "Linux", environment: Environment.DEVELOPMENT },
  });
}

describe("initial OpsBridge schema", () => {
  it("persists an explicit unique application/resource association", async () => {
    const application = await prisma.application.create({ data: { name: "Test Application", environment: Environment.DEVELOPMENT, baseUrl: "http://test.example" } });
    const resource = await createResource();

    await prisma.applicationResource.create({ data: { applicationId: application.id, resourceId: resource.id } });
    await expect(prisma.applicationResource.create({ data: { applicationId: application.id, resourceId: resource.id } })).rejects.toThrow();
  });

  it("enforces one active agent and retry-safe metrics per resource", async () => {
    const resource = await createResource();
    const agent = await prisma.agent.create({ data: { resourceId: resource.id, tokenHash: "test-hash", status: AgentStatus.ACTIVE } });

    await expect(prisma.agent.create({ data: { resourceId: resource.id, tokenHash: "another-hash", status: AgentStatus.ACTIVE } })).rejects.toThrow();
    await prisma.agent.create({ data: { resourceId: resource.id, tokenHash: "inactive-hash", status: AgentStatus.INACTIVE } });

    const metric = { resourceId: resource.id, agentId: agent.id, metricType: MetricType.CPU_USAGE, value: 42.5, unit: "%", recordedAt: new Date(), idempotencyKey: "test-batch-1" };
    await prisma.metric.create({ data: metric });
    await expect(prisma.metric.create({ data: metric })).rejects.toThrow();
  });

  it("enforces alert scope and active incident deduplication", async () => {
    const resource = await createResource();
    await expect(prisma.alertRule.create({ data: { name: "Invalid global", scope: AlertRuleScope.GLOBAL, resourceId: resource.id, metricType: MetricType.CPU_USAGE, operator: AlertOperator.GREATER_THAN, threshold: 90, durationSeconds: 60, severity: Severity.HIGH } })).rejects.toThrow();

    const rule = await prisma.alertRule.create({ data: { name: "Valid resource rule", scope: AlertRuleScope.RESOURCE, resourceId: resource.id, metricType: MetricType.CPU_USAGE, operator: AlertOperator.GREATER_THAN, threshold: 90, durationSeconds: 60, severity: Severity.HIGH } });
    const incident = await prisma.incident.create({ data: { title: "CPU high", severity: Severity.HIGH, resourceId: resource.id, alertRuleId: rule.id, deduplicationKey: `resource:${resource.id}`, startedAt: new Date() } });

    const duplicate = { title: "CPU high again", severity: Severity.HIGH, resourceId: resource.id, alertRuleId: rule.id, deduplicationKey: `resource:${resource.id}`, startedAt: new Date() };
    await expect(prisma.incident.create({ data: duplicate })).rejects.toThrow();
    await prisma.incident.update({ where: { id: incident.id }, data: { status: IncidentStatus.RESOLVED, resolvedAt: new Date() } });
    await expect(prisma.incident.create({ data: duplicate })).resolves.toMatchObject({ status: IncidentStatus.OPEN });
  });
});
