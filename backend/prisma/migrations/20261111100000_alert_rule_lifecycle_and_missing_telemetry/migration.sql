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
