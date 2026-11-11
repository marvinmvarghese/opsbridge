import { Router } from "express";
import { z } from "zod";
import { Environment, Prisma, UserRole } from "../../generated/prisma/client.js";
import { prisma } from "../../database/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/error-handler.js";
import { pageMeta, parsePagination } from "../../utils/pagination.js";

const id = z.string().uuid();
const applicationInput = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  environment: z.nativeEnum(Environment),
  baseUrl: z.url().max(2048),
  healthCheckPath: z.string().trim().startsWith("/").max(512).optional(),
}).strict();
const applicationUpdate = applicationInput.partial().refine((value) => Object.keys(value).length > 0, { message: "At least one field must be provided." });
const applicationQuery = z.object({
  search: z.string().trim().min(1).max(120).optional(),
  environment: z.nativeEnum(Environment).optional(),
  includeArchived: z.enum(["true", "false"]).optional(),
}).passthrough();

function parse<T>(schema: z.ZodType<T>, value: unknown, message: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError(400, message, result.error.flatten());
  return result.data;
}
function isUnique(error: unknown) { return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"; }

export const applicationsRouter = Router();
applicationsRouter.use(requireAuth);

applicationsRouter.post("/", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => {
  try {
    const input = parse(applicationInput, request.body, "Invalid application input.");
    const created = await prisma.application.create({ data: input });
    response.status(201).json({ data: created });
  } catch (error) { next(isUnique(error) ? new AppError(409, "An application with this name already exists in that environment.") : error); }
});

applicationsRouter.get("/", async (request, response, next) => {
  try {
    const query = parse(applicationQuery, request.query, "Invalid application query parameters.");
    const pagination = parsePagination(request.query);
    const where = {
      ...(query.includeArchived === "true" ? {} : { archivedAt: null }),
      ...(query.environment ? { environment: query.environment } : {}),
      ...(query.search ? { name: { contains: query.search, mode: "insensitive" as const } } : {}),
    };
    const [data, total] = await prisma.$transaction([
      prisma.application.findMany({ where, skip: pagination.skip, take: pagination.take, orderBy: { name: "asc" } }),
      prisma.application.count({ where }),
    ]);
    response.json({ data, meta: pageMeta(total, pagination) });
  } catch (error) { next(error); }
});

applicationsRouter.get("/:id", async (request, response, next) => {
  try {
    const applicationId = parse(id, request.params.id, "Invalid application ID.");
    const data = await prisma.application.findFirst({ where: { id: applicationId, archivedAt: null } });
    if (!data) throw new AppError(404, "Application not found.");
    response.json({ data });
  } catch (error) { next(error); }
});

applicationsRouter.patch("/:id", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => {
  try {
    const applicationId = parse(id, request.params.id, "Invalid application ID.");
    const input = parse(applicationUpdate, request.body, "Invalid application update.");
    const existing = await prisma.application.findFirst({ where: { id: applicationId, archivedAt: null } });
    if (!existing) throw new AppError(404, "Application not found.");
    const data = await prisma.application.update({ where: { id: applicationId }, data: input });
    response.json({ data });
  } catch (error) { next(isUnique(error) ? new AppError(409, "An application with this name already exists in that environment.") : error); }
});

applicationsRouter.delete("/:id", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => {
  try {
    const applicationId = parse(id, request.params.id, "Invalid application ID.");
    const existing = await prisma.application.findFirst({ where: { id: applicationId, archivedAt: null } });
    if (!existing) throw new AppError(404, "Application not found.");
    const data = await prisma.application.update({ where: { id: applicationId }, data: { archivedAt: new Date() } });
    response.json({ data });
  } catch (error) { next(error); }
});
