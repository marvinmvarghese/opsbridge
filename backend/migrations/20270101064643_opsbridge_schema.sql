-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'OPERATOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "Environment" AS ENUM ('DEVELOPMENT', 'STAGING', 'PRODUCTION');

-- CreateEnum
CREATE TYPE "AgentStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "MetricType" AS ENUM ('CPU_USAGE', 'MEMORY_USAGE', 'DISK_USAGE');

-- CreateEnum
CREATE TYPE "AlertRuleScope" AS ENUM ('GLOBAL', 'RESOURCE', 'APPLICATION', 'APPLICATION_RESOURCE');

-- CreateEnum
CREATE TYPE "AlertOperator" AS ENUM ('GREATER_THAN', 'GREATER_THAN_OR_EQUAL', 'LESS_THAN', 'LESS_THAN_OR_EQUAL');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "IncidentStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'INVESTIGATING', 'RESOLVED');

-- CreateEnum
CREATE TYPE "IncidentEventType" AS ENUM ('CREATED', 'ACKNOWLEDGED', 'INVESTIGATING', 'RESOLVED', 'RECOVERED', 'NOTE');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'VIEWER',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "environment" "Environment" NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "healthCheckPath" TEXT NOT NULL DEFAULT '/health',
    "archivedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InfrastructureResource" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "hostname" TEXT NOT NULL,
    "operatingSystem" TEXT NOT NULL,
    "environment" "Environment" NOT NULL,
    "location" TEXT,
    "archivedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "InfrastructureResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationResource" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "linkedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unlinkedAt" TIMESTAMPTZ(6),

    CONSTRAINT "ApplicationResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Agent" (
    "id" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "AgentStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastSeenAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Agent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Metric" (
    "id" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "metricType" "MetricType" NOT NULL,
    "value" DECIMAL(7,3) NOT NULL,
    "unit" TEXT NOT NULL,
    "recordedAt" TIMESTAMPTZ(6) NOT NULL,
    "receivedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotencyKey" TEXT NOT NULL,

    CONSTRAINT "Metric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertRule" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "scope" "AlertRuleScope" NOT NULL,
    "metricType" "MetricType" NOT NULL,
    "operator" "AlertOperator" NOT NULL,
    "threshold" DECIMAL(7,3) NOT NULL,
    "durationSeconds" INTEGER NOT NULL,
    "severity" "Severity" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "resourceId" UUID,
    "applicationId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AlertRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Incident" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "severity" "Severity" NOT NULL,
    "status" "IncidentStatus" NOT NULL DEFAULT 'OPEN',
    "resourceId" UUID,
    "applicationId" UUID,
    "alertRuleId" UUID,
    "deduplicationKey" TEXT,
    "startedAt" TIMESTAMPTZ(6) NOT NULL,
    "acknowledgedAt" TIMESTAMPTZ(6),
    "resolvedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncidentEvent" (
    "id" UUID NOT NULL,
    "incidentId" UUID NOT NULL,
    "eventType" "IncidentEventType" NOT NULL,
    "message" TEXT NOT NULL,
    "actorUserId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IncidentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Application_environment_archivedAt_idx" ON "Application"("environment", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Application_name_environment_key" ON "Application"("name", "environment");

-- CreateIndex
CREATE INDEX "InfrastructureResource_environment_operatingSystem_archived_idx" ON "InfrastructureResource"("environment", "operatingSystem", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "InfrastructureResource_hostname_environment_key" ON "InfrastructureResource"("hostname", "environment");

-- CreateIndex
CREATE INDEX "ApplicationResource_resourceId_unlinkedAt_idx" ON "ApplicationResource"("resourceId", "unlinkedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationResource_applicationId_resourceId_key" ON "ApplicationResource"("applicationId", "resourceId");

-- CreateIndex
CREATE INDEX "Agent_resourceId_status_idx" ON "Agent"("resourceId", "status");

-- CreateIndex
CREATE INDEX "Metric_resourceId_metricType_recordedAt_idx" ON "Metric"("resourceId", "metricType", "recordedAt");

-- CreateIndex
CREATE INDEX "Metric_agentId_recordedAt_idx" ON "Metric"("agentId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Metric_agentId_idempotencyKey_metricType_key" ON "Metric"("agentId", "idempotencyKey", "metricType");

-- CreateIndex
CREATE INDEX "AlertRule_scope_enabled_metricType_idx" ON "AlertRule"("scope", "enabled", "metricType");

-- CreateIndex
CREATE INDEX "AlertRule_resourceId_idx" ON "AlertRule"("resourceId");

-- CreateIndex
CREATE INDEX "AlertRule_applicationId_idx" ON "AlertRule"("applicationId");

-- CreateIndex
CREATE INDEX "Incident_status_createdAt_idx" ON "Incident"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Incident_resourceId_status_idx" ON "Incident"("resourceId", "status");

-- CreateIndex
CREATE INDEX "Incident_applicationId_status_idx" ON "Incident"("applicationId", "status");

-- CreateIndex
CREATE INDEX "Incident_severity_status_idx" ON "Incident"("severity", "status");

-- CreateIndex
CREATE INDEX "IncidentEvent_incidentId_createdAt_idx" ON "IncidentEvent"("incidentId", "createdAt");

-- AddForeignKey
ALTER TABLE "ApplicationResource" ADD CONSTRAINT "ApplicationResource_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationResource" ADD CONSTRAINT "ApplicationResource_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "InfrastructureResource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agent" ADD CONSTRAINT "Agent_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "InfrastructureResource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Metric" ADD CONSTRAINT "Metric_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "InfrastructureResource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Metric" ADD CONSTRAINT "Metric_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertRule" ADD CONSTRAINT "AlertRule_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "InfrastructureResource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertRule" ADD CONSTRAINT "AlertRule_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "InfrastructureResource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_alertRuleId_fkey" FOREIGN KEY ("alertRuleId") REFERENCES "AlertRule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentEvent" ADD CONSTRAINT "IncidentEvent_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentEvent" ADD CONSTRAINT "IncidentEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Custom PostgreSQL constraints not expressible in Prisma schema syntax.
-- Only one ACTIVE agent may collect telemetry from one resource at a time.
CREATE UNIQUE INDEX "Agent_one_active_per_resource"
  ON "Agent" ("resourceId")
  WHERE "status" = 'ACTIVE';

-- Only one unresolved automated incident may exist for one rule and concrete target.
CREATE UNIQUE INDEX "Incident_one_active_alert_per_target"
  ON "Incident" ("alertRuleId", "deduplicationKey")
  WHERE "alertRuleId" IS NOT NULL
    AND "deduplicationKey" IS NOT NULL
    AND "status" IN ('OPEN', 'ACKNOWLEDGED', 'INVESTIGATING');

-- Stored rule targets must agree with the declared evaluation scope.
ALTER TABLE "AlertRule" ADD CONSTRAINT "AlertRule_scope_targets"
  CHECK (
    ("scope" = 'GLOBAL' AND "resourceId" IS NULL AND "applicationId" IS NULL)
    OR ("scope" = 'RESOURCE' AND "resourceId" IS NOT NULL AND "applicationId" IS NULL)
    OR ("scope" = 'APPLICATION' AND "resourceId" IS NULL AND "applicationId" IS NOT NULL)
    OR ("scope" = 'APPLICATION_RESOURCE' AND "resourceId" IS NOT NULL AND "applicationId" IS NOT NULL)
  );

-- Rule deletion is archival so historical incidents remain linked to their source rule.
ALTER TABLE "AlertRule" ADD COLUMN "archivedAt" TIMESTAMPTZ(6);
DROP INDEX "AlertRule_scope_enabled_metricType_idx";
CREATE INDEX "AlertRule_scope_enabled_archivedAt_metricType_idx"
  ON "AlertRule" ("scope", "enabled", "archivedAt", "metricType");

-- Missing-telemetry incidents have no rule, so they use this separate active-key constraint.
CREATE UNIQUE INDEX "Incident_one_active_system_incident_per_target"
  ON "Incident" ("deduplicationKey")
  WHERE "alertRuleId" IS NULL
    AND "deduplicationKey" IS NOT NULL
    AND "status" IN ('OPEN', 'ACKNOWLEDGED', 'INVESTIGATING');

-- Only the server-side Prisma connector accesses these tables.
ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."User" FROM PUBLIC, anon, authenticated;
ALTER TABLE public."Application" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."Application" FROM PUBLIC, anon, authenticated;
ALTER TABLE public."InfrastructureResource" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."InfrastructureResource" FROM PUBLIC, anon, authenticated;
ALTER TABLE public."ApplicationResource" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."ApplicationResource" FROM PUBLIC, anon, authenticated;
ALTER TABLE public."Agent" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."Agent" FROM PUBLIC, anon, authenticated;
ALTER TABLE public."Metric" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."Metric" FROM PUBLIC, anon, authenticated;
ALTER TABLE public."AlertRule" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."AlertRule" FROM PUBLIC, anon, authenticated;
ALTER TABLE public."Incident" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."Incident" FROM PUBLIC, anon, authenticated;
ALTER TABLE public."IncidentEvent" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."IncidentEvent" FROM PUBLIC, anon, authenticated;
