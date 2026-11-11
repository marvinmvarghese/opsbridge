import { Router } from "express";
import { z } from "zod";
import { MetricType, Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../database/client.js";
import { requireAgentAuth } from "../../middleware/agent-auth.js";
import { requireAuth } from "../../middleware/auth.js";
import { AppError } from "../../middleware/error-handler.js";
import { pageMeta, parsePagination } from "../../utils/pagination.js";
import { evaluateResource } from "../alerts/evaluator.js";

const id = z.string().uuid();
const timestamp = z.string().datetime({ offset: true }).transform((value, context) => { const date = new Date(value); if (Number.isNaN(date.valueOf())) { context.addIssue({ code: "custom", message: "Invalid timestamp." }); return z.NEVER; } return date; });
const percentage = z.number().finite().min(0).max(100).refine((value) => Math.round(value * 1_000) === value * 1_000, { message: "Metric values support at most three decimal places." });
const metricInput = z.discriminatedUnion("metricType", [
  z.object({ metricType: z.literal(MetricType.CPU_USAGE), value: percentage, unit: z.literal("%"), recordedAt: timestamp }),
  z.object({ metricType: z.literal(MetricType.MEMORY_USAGE), value: percentage, unit: z.literal("%"), recordedAt: timestamp }),
  z.object({ metricType: z.literal(MetricType.DISK_USAGE), value: percentage, unit: z.literal("%"), recordedAt: timestamp }),
]);
const ingestSchema = z.object({ resourceId: id, idempotencyKey: id, metrics: z.array(metricInput).min(1).max(3) }).strict()
  .refine((value) => new Set(value.metrics.map((metric) => metric.metricType)).size === value.metrics.length, { message: "A batch may contain each metric type once." });
const historyQuery = z.object({ metricType: z.nativeEnum(MetricType).optional(), start: timestamp.optional(), end: timestamp.optional() }).passthrough()
  .refine((value) => !value.start || !value.end || value.start <= value.end, { message: "start must not be after end." });
const summaryQuery = historyQuery.extend({ resourceId: id });
function parse<T>(schema: z.ZodType<T>, value: unknown, message: string): T { const result = schema.safeParse(value); if (!result.success) throw new AppError(400, message, result.error.flatten()); return result.data; }
function metricResponse(metric: { id: string; metricType: MetricType; value: Prisma.Decimal; unit: string; recordedAt: Date; receivedAt: Date }) { return { ...metric, value: Number(metric.value) }; }
function historyWhere(resourceId: string, query: { metricType?: MetricType; start?: Date; end?: Date }) { return { resourceId, ...(query.metricType ? { metricType: query.metricType } : {}), ...((query.start || query.end) ? { recordedAt: { ...(query.start ? { gte: query.start } : {}), ...(query.end ? { lte: query.end } : {}) } } : {}) }; }

export const metricsRouter = Router();
metricsRouter.post("/ingest", requireAgentAuth, async (request, response, next) => {
  try {
    const input = parse(ingestSchema, request.body, "Invalid metric ingestion input.");
    if (input.resourceId !== request.agent!.resourceId) throw new AppError(403, "Agent may submit telemetry only for its assigned resource.");
    const result = await prisma.$transaction(async (tx) => {
      const active = await tx.agent.findFirst({ where: { id: request.agent!.agentId, resourceId: input.resourceId, status: "ACTIVE", resource: { archivedAt: null } }, select: { id: true } });
      if (!active) throw new AppError(401, "Valid agent credentials are required.");
      const created = await tx.metric.createMany({ data: input.metrics.map((metric) => ({ ...metric, resourceId: input.resourceId, agentId: active.id, idempotencyKey: input.idempotencyKey })), skipDuplicates: true });
      await tx.agent.update({ where: { id: active.id }, data: { lastSeenAt: new Date() } });
      return { accepted: created.count, duplicates: input.metrics.length - created.count };
    });
    await evaluateResource(input.resourceId);
    response.status(201).json({ data: result });
  } catch (error) { next(error); }
});
metricsRouter.get("/summary", requireAuth, async (request, response, next) => {
  try {
    const query = parse(summaryQuery, request.query, "Invalid metric summary query parameters.");
    const resource = await prisma.infrastructureResource.findFirst({ where: { id: query.resourceId, archivedAt: null }, select: { id: true } }); if (!resource) throw new AppError(404, "Resource not found.");
    // Aggregate queries have an explicit default 24-hour window so they cannot scan all retained history.
    const end = query.end ?? new Date();
    const start = query.start ?? new Date(end.valueOf() - 24 * 60 * 60 * 1000);
    const where = historyWhere(query.resourceId, { ...query, start, end });
    const data = await prisma.metric.groupBy({ by: ["metricType"], where, _count: { _all: true }, _avg: { value: true }, _min: { value: true, recordedAt: true }, _max: { value: true, recordedAt: true } });
    response.json({ data: data.map((row) => ({ metricType: row.metricType, count: row._count._all, average: row._avg.value ? Number(row._avg.value) : null, minimum: row._min.value ? Number(row._min.value) : null, maximum: row._max.value ? Number(row._max.value) : null, firstRecordedAt: row._min.recordedAt, lastRecordedAt: row._max.recordedAt })) });
  } catch (error) { next(error); }
});
export const resourceMetricsRouter = Router({ mergeParams: true });
resourceMetricsRouter.get("/", requireAuth, async (request, response, next) => {
  try {
    const resourceId = parse(id, request.params.resourceId, "Invalid resource ID."); const query = parse(historyQuery, request.query, "Invalid metric history query parameters."); const pagination = parsePagination(request.query);
    const resource = await prisma.infrastructureResource.findFirst({ where: { id: resourceId, archivedAt: null }, select: { id: true } }); if (!resource) throw new AppError(404, "Resource not found.");
    const where = historyWhere(resourceId, query);
    const [data, total] = await prisma.$transaction([prisma.metric.findMany({ where, skip: pagination.skip, take: pagination.take, orderBy: { recordedAt: "asc" }, select: { id: true, metricType: true, value: true, unit: true, recordedAt: true, receivedAt: true } }), prisma.metric.count({ where })]);
    response.json({ data: data.map(metricResponse), meta: pageMeta(total, pagination) });
  } catch (error) { next(error); }
});
