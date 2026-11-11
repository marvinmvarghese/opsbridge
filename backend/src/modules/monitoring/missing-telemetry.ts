import { IncidentStatus, Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../database/client.js";

const activeStatuses = [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED, IncidentStatus.INVESTIGATING];

/** Creates or recovers one system incident per active agent/resource without retaining agent credentials. */
export async function evaluateMissingTelemetry(staleAfterSeconds: number): Promise<void> {
  const threshold = new Date(Date.now() - staleAfterSeconds * 1_000);
  const agents = await prisma.agent.findMany({
    where: { status: "ACTIVE", resource: { archivedAt: null } },
    select: { id: true, resourceId: true, createdAt: true, lastSeenAt: true },
  });
  for (const agent of agents) {
    const key = `missing-telemetry:${agent.resourceId}`;
    const stale = (agent.lastSeenAt ?? agent.createdAt) < threshold;
    const active = await prisma.incident.findFirst({ where: { deduplicationKey: key, alertRuleId: null, status: { in: activeStatuses } }, orderBy: { createdAt: "desc" } });
    if (stale && !active) {
      try {
        await prisma.$transaction(async (tx) => {
          const incident = await tx.incident.create({ data: { title: "Monitoring telemetry is stale", description: `No telemetry has been received for at least ${staleAfterSeconds} seconds.`, severity: "HIGH", resourceId: agent.resourceId, deduplicationKey: key, startedAt: agent.lastSeenAt ?? agent.createdAt } });
          await tx.incidentEvent.create({ data: { incidentId: incident.id, eventType: "CREATED", message: "Created automatically because monitoring telemetry became stale." } });
        });
      } catch (error) {
        // Custom partial unique index makes repeated scheduler runs/restarts safe.
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      }
    } else if (!stale && active) {
      await prisma.$transaction(async (tx) => {
        const current = await tx.incident.findFirst({ where: { id: active.id, status: { in: activeStatuses } } });
        if (!current) return;
        await tx.incident.update({ where: { id: active.id }, data: { status: IncidentStatus.RESOLVED, resolvedAt: new Date() } });
        await tx.incidentEvent.create({ data: { incidentId: active.id, eventType: "RECOVERED", message: "Recovered automatically after telemetry resumed." } });
      });
    }
  }
}

export function startMissingTelemetryScheduler(staleAfterSeconds: number, intervalSeconds: number): () => void {
  const execute = () => void evaluateMissingTelemetry(staleAfterSeconds).catch(() => console.error("Missing telemetry evaluation failed."));
  execute();
  const timer = setInterval(execute, intervalSeconds * 1_000);
  timer.unref();
  return () => clearInterval(timer);
}
