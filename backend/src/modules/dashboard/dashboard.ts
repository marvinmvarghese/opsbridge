import { Router } from "express";
import { IncidentStatus } from "../../generated/prisma/client.js";
import { env } from "../../config/env.js";
import { prisma } from "../../database/client.js";
import { requireAuth } from "../../middleware/auth.js";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);
dashboardRouter.get("/summary", async (_request, response, next) => {
  try {
    const staleAt = new Date(Date.now() - env.telemetryStaleAfterSeconds * 1_000);
    const activeStatuses = [IncidentStatus.OPEN, IncidentStatus.ACKNOWLEDGED, IncidentStatus.INVESTIGATING];
    const [applications, resources, healthyResources, activeIncidents, recentIncidents] = await prisma.$transaction([
      prisma.application.count({ where: { archivedAt: null } }), prisma.infrastructureResource.count({ where: { archivedAt: null } }),
      prisma.infrastructureResource.count({ where: { archivedAt: null, agents: { some: { status: "ACTIVE", lastSeenAt: { gte: staleAt } } } } }),
      prisma.incident.count({ where: { status: { in: activeStatuses } } }),
      prisma.incident.findMany({ orderBy: { createdAt: "desc" }, take: 10, select: { id: true, title: true, severity: true, status: true, resourceId: true, applicationId: true, createdAt: true } }),
    ]);
    const bySeverity = await prisma.incident.groupBy({ by: ["severity"], orderBy: { severity: "asc" }, where: { status: { in: activeStatuses } }, _count: { _all: true } });
    response.json({ data: { totalApplications: applications, totalResources: resources, healthyResources, unhealthyResources: resources - healthyResources, activeIncidents, incidentCountsBySeverity: Object.fromEntries(bySeverity.map((row) => [row.severity, row._count._all])), recentIncidents, telemetryStaleAfterSeconds: env.telemetryStaleAfterSeconds } });
  } catch (error) { next(error); }
});
