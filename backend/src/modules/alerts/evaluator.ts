import { AlertOperator, AlertRuleScope, IncidentStatus, MetricType, Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../database/client.js";

const activeStatuses = [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED, IncidentStatus.INVESTIGATING];
const recoverySamples = 2;

function violates(value: Prisma.Decimal, operator: AlertOperator, threshold: Prisma.Decimal) {
  const left = value.comparedTo(threshold);
  return operator === AlertOperator.GREATER_THAN ? left > 0 : operator === AlertOperator.GREATER_THAN_OR_EQUAL ? left >= 0 : operator === AlertOperator.LESS_THAN ? left < 0 : left <= 0;
}
function targetKey(scope: AlertRuleScope, applicationId: string | null, resourceId: string) {
  return scope === AlertRuleScope.GLOBAL || scope === AlertRuleScope.RESOURCE ? `resource:${resourceId}` : `application:${applicationId}:resource:${resourceId}`;
}

/** Evaluates rules applicable to one resource after a committed metric batch. Metric order is recordedAt, never arrival order. */
export async function evaluateResource(resourceId: string): Promise<void> {
  const resource = await prisma.infrastructureResource.findFirst({ where: { id: resourceId, archivedAt: null }, include: { applicationLinks: { where: { unlinkedAt: null, application: { archivedAt: null } }, select: { applicationId: true } } } });
  if (!resource) return;
  const applicationIds = new Set(resource.applicationLinks.map((link) => link.applicationId));
  const rules = await prisma.alertRule.findMany({ where: { enabled: true, archivedAt: null } });
  for (const rule of rules) {
    const applies = rule.scope === AlertRuleScope.GLOBAL || (rule.scope === AlertRuleScope.RESOURCE && rule.resourceId === resourceId) || (rule.scope === AlertRuleScope.APPLICATION && !!rule.applicationId && applicationIds.has(rule.applicationId)) || (rule.scope === AlertRuleScope.APPLICATION_RESOURCE && rule.resourceId === resourceId && !!rule.applicationId && applicationIds.has(rule.applicationId));
    if (!applies) continue;
    const applicationId = rule.scope === AlertRuleScope.APPLICATION || rule.scope === AlertRuleScope.APPLICATION_RESOURCE ? rule.applicationId : null;
    await evaluateRule(rule, resourceId, applicationId);
  }
}

async function evaluateRule(rule: { id: string; name: string; scope: AlertRuleScope; metricType: MetricType; operator: AlertOperator; threshold: Prisma.Decimal; durationSeconds: number; severity: any }, resourceId: string, applicationId: string | null) {
  const samples = (await prisma.metric.findMany({ where: { resourceId, metricType: rule.metricType, recordedAt: { lte: new Date() } }, select: { value: true, recordedAt: true }, orderBy: { recordedAt: "desc" }, take: 500 })).reverse();
  if (!samples.length) return;
  const key = targetKey(rule.scope, applicationId, resourceId);
  const latest = samples[samples.length - 1];
  let violationStart: Date | null = null;
  for (const sample of samples) {
    if (violates(sample.value, rule.operator, rule.threshold)) violationStart ??= sample.recordedAt;
    else violationStart = null;
  }
  const active = await prisma.incident.findFirst({ where: { alertRuleId: rule.id, deduplicationKey: key, status: { in: activeStatuses } }, orderBy: { createdAt: "desc" } });
  if (violationStart && latest.recordedAt.valueOf() - violationStart.valueOf() >= rule.durationSeconds * 1000) {
    if (active) return;
    try {
      await prisma.$transaction(async (tx) => {
        const incident = await tx.incident.create({ data: { title: `${rule.name}: threshold violation`, severity: rule.severity, resourceId, applicationId, alertRuleId: rule.id, deduplicationKey: key, startedAt: violationStart! } });
        await tx.incidentEvent.create({ data: { incidentId: incident.id, eventType: "CREATED", message: "Created automatically after a sustained threshold violation." } });
      });
    } catch (error) {
      // The partial unique index makes concurrent evaluators idempotent; only ignore that expected race.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    }
    return;
  }
  if (!active) return;
  const recent = samples.filter((sample) => sample.recordedAt >= active.startedAt).slice(-recoverySamples);
  if (recent.length === recoverySamples && recent.every((sample) => !violates(sample.value, rule.operator, rule.threshold))) {
    await prisma.$transaction(async (tx) => {
      const current = await tx.incident.findFirst({ where: { id: active.id, status: { in: activeStatuses } } });
      if (!current) return;
      await tx.incident.update({ where: { id: active.id }, data: { status: IncidentStatus.RESOLVED, resolvedAt: new Date() } });
      await tx.incidentEvent.create({ data: { incidentId: active.id, eventType: "RECOVERED", message: `Recovered after ${recoverySamples} consecutive healthy samples.` } });
    });
  }
}
