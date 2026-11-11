import { PrismaPg } from "@prisma/adapter-pg";

import { env } from "../src/config/env.js";
import { AlertOperator, AlertRuleScope, Environment, MetricType, PrismaClient, Severity } from "../src/generated/prisma/client.js";

if (!env.databaseUrl) {
  throw new Error("DATABASE_URL is required to seed development data.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.databaseUrl }),
});

async function main(): Promise<void> {
  const [portal, billing, inventory] = await Promise.all([
    prisma.application.upsert({
      where: { name_environment: { name: "Demo Client Portal", environment: Environment.DEVELOPMENT } },
      update: {},
      create: { name: "Demo Client Portal", description: "Clearly labelled local development seed data.", environment: Environment.DEVELOPMENT, baseUrl: "http://localhost:4101" },
    }),
    prisma.application.upsert({
      where: { name_environment: { name: "Demo Billing API", environment: Environment.STAGING } },
      update: {},
      create: { name: "Demo Billing API", description: "Clearly labelled local development seed data.", environment: Environment.STAGING, baseUrl: "http://localhost:4102" },
    }),
    prisma.application.upsert({
      where: { name_environment: { name: "Demo Inventory Worker", environment: Environment.DEVELOPMENT } },
      update: {},
      create: { name: "Demo Inventory Worker", description: "Clearly labelled local development seed data.", environment: Environment.DEVELOPMENT, baseUrl: "http://localhost:4103" },
    }),
  ]);

  const [apiHost, databaseHost, workerHost] = await Promise.all([
    prisma.infrastructureResource.upsert({ where: { hostname_environment: { hostname: "demo-api-01", environment: Environment.DEVELOPMENT } }, update: {}, create: { name: "Demo API Host", hostname: "demo-api-01", operatingSystem: "macOS", environment: Environment.DEVELOPMENT, location: "Local development" } }),
    prisma.infrastructureResource.upsert({ where: { hostname_environment: { hostname: "demo-db-01", environment: Environment.STAGING } }, update: {}, create: { name: "Demo Database Host", hostname: "demo-db-01", operatingSystem: "Linux", environment: Environment.STAGING, location: "Local development" } }),
    prisma.infrastructureResource.upsert({ where: { hostname_environment: { hostname: "demo-worker-01", environment: Environment.DEVELOPMENT } }, update: {}, create: { name: "Demo Worker Host", hostname: "demo-worker-01", operatingSystem: "Linux", environment: Environment.DEVELOPMENT, location: "Local development" } }),
  ]);

  await Promise.all([
    prisma.applicationResource.upsert({ where: { applicationId_resourceId: { applicationId: portal.id, resourceId: apiHost.id } }, update: { unlinkedAt: null }, create: { applicationId: portal.id, resourceId: apiHost.id } }),
    prisma.applicationResource.upsert({ where: { applicationId_resourceId: { applicationId: billing.id, resourceId: databaseHost.id } }, update: { unlinkedAt: null }, create: { applicationId: billing.id, resourceId: databaseHost.id } }),
    prisma.applicationResource.upsert({ where: { applicationId_resourceId: { applicationId: inventory.id, resourceId: workerHost.id } }, update: { unlinkedAt: null }, create: { applicationId: inventory.id, resourceId: workerHost.id } }),
  ]);

  await prisma.alertRule.upsert({
    where: { id: "00000000-0000-4000-8000-000000000001" },
    update: {},
    create: { id: "00000000-0000-4000-8000-000000000001", name: "Demo API CPU warning", description: "Clearly labelled seed rule.", scope: AlertRuleScope.RESOURCE, resourceId: apiHost.id, metricType: MetricType.CPU_USAGE, operator: AlertOperator.GREATER_THAN, threshold: 85, durationSeconds: 120, severity: Severity.HIGH },
  });

  console.info("Seeded clearly labelled development applications, resources, associations, and alert rule.");
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
