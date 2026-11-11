import { randomBytes } from "node:crypto";
import argon2 from "argon2";
import { Router } from "express";
import { z } from "zod";
import { AgentStatus, Prisma, UserRole } from "../../generated/prisma/client.js";
import { prisma } from "../../database/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/error-handler.js";
import { pageMeta, parsePagination } from "../../utils/pagination.js";

const id = z.string().uuid();
const provisionSchema = z.object({ resourceId: id }).strict();
const agentQuery = z.object({ resourceId: id.optional(), status: z.nativeEnum(AgentStatus).optional() }).passthrough();
const publicSelect = { id: true, resourceId: true, status: true, lastSeenAt: true, createdAt: true, updatedAt: true } as const;
function parse<T>(schema: z.ZodType<T>, value: unknown, message: string): T { const result = schema.safeParse(value); if (!result.success) throw new AppError(400, message, result.error.flatten()); return result.data; }
function isActiveConflict(error: unknown) { return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"; }

export const agentsRouter = Router();
agentsRouter.use(requireAuth);
agentsRouter.post("/", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => {
  try {
    const { resourceId } = parse(provisionSchema, request.body, "Invalid agent provisioning input.");
    const resource = await prisma.infrastructureResource.findFirst({ where: { id: resourceId, archivedAt: null }, select: { id: true } });
    if (!resource) throw new AppError(404, "Resource not found.");
    const secret = randomBytes(32).toString("base64url");
    const tokenHash = await argon2.hash(secret, { type: argon2.argon2id });
    const agent = await prisma.agent.create({ data: { resourceId, tokenHash }, select: publicSelect });
    // The opaque credential is deliberately the only response field that contains its secret.
    response.status(201).json({ data: { ...agent, token: `${agent.id}.${secret}` } });
  } catch (error) { next(isActiveConflict(error) ? new AppError(409, "This resource already has an active agent.") : error); }
});
agentsRouter.get("/", async (request, response, next) => {
  try {
    const query = parse(agentQuery, request.query, "Invalid agent query parameters."); const pagination = parsePagination(request.query);
    const where = { ...(query.resourceId ? { resourceId: query.resourceId } : {}), ...(query.status ? { status: query.status } : {}) };
    const [data, total] = await prisma.$transaction([prisma.agent.findMany({ where, select: publicSelect, skip: pagination.skip, take: pagination.take, orderBy: { createdAt: "desc" } }), prisma.agent.count({ where })]);
    response.json({ data, meta: pageMeta(total, pagination) });
  } catch (error) { next(error); }
});
agentsRouter.get("/:id", async (request, response, next) => { try { const agentId = parse(id, request.params.id, "Invalid agent ID."); const data = await prisma.agent.findUnique({ where: { id: agentId }, select: publicSelect }); if (!data) throw new AppError(404, "Agent not found."); response.json({ data }); } catch (error) { next(error); } });
agentsRouter.post("/:id/revoke", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => {
  try {
    const agentId = parse(id, request.params.id, "Invalid agent ID.");
    const existing = await prisma.agent.findUnique({ where: { id: agentId }, select: { id: true, status: true } });
    if (!existing) throw new AppError(404, "Agent not found.");
    if (existing.status === AgentStatus.REVOKED) throw new AppError(409, "Agent is already revoked.");
    const data = await prisma.agent.update({ where: { id: agentId }, data: { status: AgentStatus.REVOKED }, select: publicSelect });
    response.json({ data });
  } catch (error) { next(error); }
});
