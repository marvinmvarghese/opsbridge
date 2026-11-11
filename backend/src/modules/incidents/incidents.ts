import { Router } from "express";
import { z } from "zod";
import { IncidentEventType, IncidentStatus, Severity, UserRole } from "../../generated/prisma/client.js";
import { prisma } from "../../database/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/error-handler.js";
import { pageMeta, parsePagination } from "../../utils/pagination.js";

const id = z.string().uuid();
const querySchema = z.object({ status: z.nativeEnum(IncidentStatus).optional(), severity: z.nativeEnum(Severity).optional(), applicationId: id.optional(), resourceId: id.optional() }).passthrough();
const updateSchema = z.object({ status: z.enum([IncidentStatus.ACKNOWLEDGED, IncidentStatus.INVESTIGATING, IncidentStatus.RESOLVED]) }).strict();
const transitions: Record<string, IncidentStatus[]> = { OPEN: [IncidentStatus.ACKNOWLEDGED, IncidentStatus.INVESTIGATING, IncidentStatus.RESOLVED], ACKNOWLEDGED: [IncidentStatus.INVESTIGATING, IncidentStatus.RESOLVED], INVESTIGATING: [IncidentStatus.RESOLVED] };
function parse<T>(schema: z.ZodType<T>, value: unknown, message: string): T { const result = schema.safeParse(value); if (!result.success) throw new AppError(400, message, result.error.flatten()); return result.data; }
const include = { events: { orderBy: { createdAt: "asc" as const }, select: { id: true, eventType: true, message: true, actorUserId: true, createdAt: true } } };

export const incidentsRouter = Router();
incidentsRouter.use(requireAuth);
incidentsRouter.get("/", async (request, response, next) => { try { const query = parse(querySchema, request.query, "Invalid incident query parameters."); const page = parsePagination(request.query); const where = { ...(query.status ? { status: query.status } : {}), ...(query.severity ? { severity: query.severity } : {}), ...(query.applicationId ? { applicationId: query.applicationId } : {}), ...(query.resourceId ? { resourceId: query.resourceId } : {}) }; const [data, total] = await prisma.$transaction([prisma.incident.findMany({ where, include, orderBy: { createdAt: "desc" }, skip: page.skip, take: page.take }), prisma.incident.count({ where })]); response.json({ data, meta: pageMeta(total, page) }); } catch (error) { next(error); } });
incidentsRouter.get("/:id", async (request, response, next) => { try { const incidentId = parse(id, request.params.id, "Invalid incident ID."); const data = await prisma.incident.findUnique({ where: { id: incidentId }, include }); if (!data) throw new AppError(404, "Incident not found."); response.json({ data }); } catch (error) { next(error); } });
incidentsRouter.patch("/:id", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => {
  try {
    const incidentId = parse(id, request.params.id, "Invalid incident ID."); const input = parse(updateSchema, request.body, "Invalid incident update.");
    const data = await prisma.$transaction(async (tx) => {
      const incident = await tx.incident.findUnique({ where: { id: incidentId } }); if (!incident) throw new AppError(404, "Incident not found.");
      if (!transitions[incident.status]?.includes(input.status)) throw new AppError(409, "Invalid incident status transition.");
      const updated = await tx.incident.update({ where: { id: incidentId }, data: { status: input.status, ...(input.status === IncidentStatus.ACKNOWLEDGED ? { acknowledgedAt: new Date() } : {}), ...(input.status === IncidentStatus.RESOLVED ? { resolvedAt: new Date() } : {}) } });
      const eventType = input.status === IncidentStatus.ACKNOWLEDGED ? IncidentEventType.ACKNOWLEDGED : input.status === IncidentStatus.INVESTIGATING ? IncidentEventType.INVESTIGATING : IncidentEventType.RESOLVED;
      await tx.incidentEvent.create({ data: { incidentId, eventType, message: `Status changed to ${input.status}.`, actorUserId: request.auth!.userId } });
      return updated;
    });
    response.json({ data });
  } catch (error) { next(error); }
});
