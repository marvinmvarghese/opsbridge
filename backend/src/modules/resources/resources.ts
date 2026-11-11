import { Router } from "express";
import { z } from "zod";
import { Environment, Prisma, UserRole } from "../../generated/prisma/client.js";
import { prisma } from "../../database/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/error-handler.js";
import { pageMeta, parsePagination } from "../../utils/pagination.js";

const id = z.string().uuid();
const resourceFields = z.object({
  name: z.string().trim().min(1).max(120), hostname: z.string().trim().min(1).max(255),
  operatingSystem: z.string().trim().min(1).max(120), environment: z.nativeEnum(Environment),
  location: z.string().trim().max(255).nullable().optional(),
}).strict();
const resourceInput = resourceFields.extend({ applicationIds: z.array(id).max(100).optional().default([]) });
const resourceUpdate = resourceFields.partial().extend({ applicationIds: z.array(id).max(100).optional() })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field must be provided." });
const resourceQuery = z.object({
  search: z.string().trim().min(1).max(255).optional(), environment: z.nativeEnum(Environment).optional(),
  operatingSystem: z.string().trim().min(1).max(120).optional(), includeArchived: z.enum(["true", "false"]).optional(),
}).passthrough();
function parse<T>(schema: z.ZodType<T>, value: unknown, message: string): T { const result = schema.safeParse(value); if (!result.success) throw new AppError(400, message, result.error.flatten()); return result.data; }
function isUnique(error: unknown) { return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"; }
const publicInclude = { applicationLinks: { where: { unlinkedAt: null, application: { archivedAt: null } }, include: { application: true } }, agents: { select: { id: true, status: true, lastSeenAt: true } } } as const;
function resourceResponse(resource: any) {
  const { applicationLinks, ...value } = resource;
  return { ...value, applications: applicationLinks.map((link: any) => ({ id: link.application.id, name: link.application.name, environment: link.application.environment, linkedAt: link.linkedAt })) };
}
async function assertActiveApplications(applicationIds: string[]) {
  if (new Set(applicationIds).size !== applicationIds.length) throw new AppError(409, "Duplicate application associations are not allowed.");
  if (!applicationIds.length) return;
  const found = await prisma.application.findMany({ where: { id: { in: applicationIds }, archivedAt: null }, select: { id: true } });
  if (found.length !== applicationIds.length) throw new AppError(404, "One or more applications were not found or are archived.");
}

export const resourcesRouter = Router();
resourcesRouter.use(requireAuth);
resourcesRouter.post("/", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => {
  try {
    const { applicationIds, ...input } = parse(resourceInput, request.body, "Invalid resource input.");
    await assertActiveApplications(applicationIds);
    const data = await prisma.$transaction(async (tx) => {
      const resource = await tx.infrastructureResource.create({ data: input });
      if (applicationIds.length) await tx.applicationResource.createMany({ data: applicationIds.map((applicationId) => ({ applicationId, resourceId: resource.id })) });
      return tx.infrastructureResource.findUniqueOrThrow({ where: { id: resource.id }, include: publicInclude });
    });
    response.status(201).json({ data: resourceResponse(data) });
  } catch (error) { next(isUnique(error) ? new AppError(409, "A resource with this hostname already exists in that environment.") : error); }
});
resourcesRouter.get("/", async (request, response, next) => {
  try {
    const query = parse(resourceQuery, request.query, "Invalid resource query parameters."); const pagination = parsePagination(request.query);
    const where = { ...(query.includeArchived === "true" ? {} : { archivedAt: null }), ...(query.environment ? { environment: query.environment } : {}), ...(query.operatingSystem ? { operatingSystem: query.operatingSystem } : {}), ...(query.search ? { OR: [{ name: { contains: query.search, mode: "insensitive" as const } }, { hostname: { contains: query.search, mode: "insensitive" as const } }] } : {}) };
    const [rows, total] = await prisma.$transaction([prisma.infrastructureResource.findMany({ where, skip: pagination.skip, take: pagination.take, orderBy: { name: "asc" }, include: publicInclude }), prisma.infrastructureResource.count({ where })]);
    response.json({ data: rows.map(resourceResponse), meta: pageMeta(total, pagination) });
  } catch (error) { next(error); }
});
resourcesRouter.get("/:id", async (request, response, next) => { try { const resourceId = parse(id, request.params.id, "Invalid resource ID."); const data = await prisma.infrastructureResource.findFirst({ where: { id: resourceId, archivedAt: null }, include: publicInclude }); if (!data) throw new AppError(404, "Resource not found."); response.json({ data: resourceResponse(data) }); } catch (error) { next(error); } });
resourcesRouter.patch("/:id", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => {
  try {
    const resourceId = parse(id, request.params.id, "Invalid resource ID."); const { applicationIds, ...input } = parse(resourceUpdate, request.body, "Invalid resource update.");
    const existing = await prisma.infrastructureResource.findFirst({ where: { id: resourceId, archivedAt: null } }); if (!existing) throw new AppError(404, "Resource not found.");
    if (applicationIds) await assertActiveApplications(applicationIds);
    const data = await prisma.$transaction(async (tx) => {
      await tx.infrastructureResource.update({ where: { id: resourceId }, data: input });
      if (applicationIds) {
        const links = await tx.applicationResource.findMany({ where: { resourceId }, select: { applicationId: true } });
        await tx.applicationResource.updateMany({ where: { resourceId, applicationId: { notIn: applicationIds }, unlinkedAt: null }, data: { unlinkedAt: new Date() } });
        for (const applicationId of applicationIds) {
          if (links.some((link) => link.applicationId === applicationId)) await tx.applicationResource.update({ where: { applicationId_resourceId: { applicationId, resourceId } }, data: { unlinkedAt: null } });
          else await tx.applicationResource.create({ data: { applicationId, resourceId } });
        }
      }
      return tx.infrastructureResource.findUniqueOrThrow({ where: { id: resourceId }, include: publicInclude });
    });
    response.json({ data: resourceResponse(data) });
  } catch (error) { next(isUnique(error) ? new AppError(409, "A resource with this hostname already exists in that environment.") : error); }
});
resourcesRouter.delete("/:id", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => { try { const resourceId = parse(id, request.params.id, "Invalid resource ID."); const existing = await prisma.infrastructureResource.findFirst({ where: { id: resourceId, archivedAt: null } }); if (!existing) throw new AppError(404, "Resource not found."); const data = await prisma.infrastructureResource.update({ where: { id: resourceId }, data: { archivedAt: new Date() } }); response.json({ data }); } catch (error) { next(error); } });
