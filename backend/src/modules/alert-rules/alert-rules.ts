import { Router } from "express";
import { z } from "zod";
import { AlertOperator, AlertRuleScope, MetricType, Prisma, Severity, UserRole } from "../../generated/prisma/client.js";
import { prisma } from "../../database/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { AppError } from "../../middleware/error-handler.js";
import { pageMeta, parsePagination } from "../../utils/pagination.js";

const id = z.string().uuid();
const fields = z.object({
  name: z.string().trim().min(1).max(160), description: z.string().trim().max(2000).nullable().optional(),
  scope: z.nativeEnum(AlertRuleScope), metricType: z.nativeEnum(MetricType), operator: z.nativeEnum(AlertOperator),
  threshold: z.number().finite().min(0).max(100).multipleOf(0.001), durationSeconds: z.number().int().min(0).max(86_400), severity: z.nativeEnum(Severity), enabled: z.boolean().optional(), resourceId: id.nullable().optional(), applicationId: id.nullable().optional(),
}).strict();
const update = fields.partial().refine((value) => Object.keys(value).length > 0, "At least one field must be provided.");
const query = z.object({ scope: z.nativeEnum(AlertRuleScope).optional(), enabled: z.enum(["true", "false"]).optional(), includeArchived: z.enum(["true", "false"]).optional() }).passthrough();
function parse<T>(schema: z.ZodType<T>, value: unknown, message: string): T { const result = schema.safeParse(value); if (!result.success) throw new AppError(400, message, result.error.flatten()); return result.data; }
function targetError(input: { scope: AlertRuleScope; resourceId?: string | null; applicationId?: string | null }) {
  const hasResource = !!input.resourceId; const hasApplication = !!input.applicationId;
  return (input.scope === AlertRuleScope.GLOBAL && (hasResource || hasApplication)) || (input.scope === AlertRuleScope.RESOURCE && (!hasResource || hasApplication)) || (input.scope === AlertRuleScope.APPLICATION && (hasResource || !hasApplication)) || (input.scope === AlertRuleScope.APPLICATION_RESOURCE && (!hasResource || !hasApplication));
}
async function assertTargets(input: { scope: AlertRuleScope; resourceId?: string | null; applicationId?: string | null }) {
  if (targetError(input)) throw new AppError(400, "Alert rule targets do not match its scope.");
  if (input.resourceId && !await prisma.infrastructureResource.findFirst({ where: { id: input.resourceId, archivedAt: null }, select: { id: true } })) throw new AppError(404, "Resource not found.");
  if (input.applicationId && !await prisma.application.findFirst({ where: { id: input.applicationId, archivedAt: null }, select: { id: true } })) throw new AppError(404, "Application not found.");
  if (input.scope === AlertRuleScope.APPLICATION_RESOURCE) {
    const link = await prisma.applicationResource.findFirst({ where: { applicationId: input.applicationId!, resourceId: input.resourceId!, unlinkedAt: null } });
    if (!link) throw new AppError(400, "Application and resource must have an active association.");
  }
}

export const alertRulesRouter = Router();
alertRulesRouter.use(requireAuth);
alertRulesRouter.post("/", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => { try { const input = parse(fields, request.body, "Invalid alert rule input."); await assertTargets(input); const data = await prisma.alertRule.create({ data: input }); response.status(201).json({ data }); } catch (error) { next(error); } });
alertRulesRouter.get("/", async (request, response, next) => { try { const input = parse(query, request.query, "Invalid alert rule query parameters."); const page = parsePagination(request.query); const where = { ...(input.includeArchived === "true" ? {} : { archivedAt: null }), ...(input.scope ? { scope: input.scope } : {}), ...(input.enabled ? { enabled: input.enabled === "true" } : {}) }; const [data, total] = await prisma.$transaction([prisma.alertRule.findMany({ where, orderBy: { name: "asc" }, skip: page.skip, take: page.take }), prisma.alertRule.count({ where })]); response.json({ data, meta: pageMeta(total, page) }); } catch (error) { next(error); } });
alertRulesRouter.get("/:id", async (request, response, next) => { try { const ruleId = parse(id, request.params.id, "Invalid alert rule ID."); const data = await prisma.alertRule.findFirst({ where: { id: ruleId, archivedAt: null } }); if (!data) throw new AppError(404, "Alert rule not found."); response.json({ data }); } catch (error) { next(error); } });
alertRulesRouter.patch("/:id", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => { try { const ruleId = parse(id, request.params.id, "Invalid alert rule ID."); const input = parse(update, request.body, "Invalid alert rule update."); const existing = await prisma.alertRule.findFirst({ where: { id: ruleId, archivedAt: null } }); if (!existing) throw new AppError(404, "Alert rule not found."); const merged = { ...existing, ...input }; await assertTargets(merged); const data = await prisma.alertRule.update({ where: { id: ruleId }, data: input }); response.json({ data }); } catch (error) { next(error); } });
alertRulesRouter.delete("/:id", requireRole(UserRole.ADMIN, UserRole.OPERATOR), async (request, response, next) => { try { const ruleId = parse(id, request.params.id, "Invalid alert rule ID."); const existing = await prisma.alertRule.findFirst({ where: { id: ruleId, archivedAt: null } }); if (!existing) throw new AppError(404, "Alert rule not found."); const data = await prisma.alertRule.update({ where: { id: ruleId }, data: { archivedAt: new Date(), enabled: false } }); response.json({ data }); } catch (error) { next(error); } });
