import { z } from "zod";
import { AppError } from "../middleware/error-handler.js";

const querySchema = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
export type Pagination = { page: number; pageSize: number; skip: number; take: number };
export function parsePagination(value: unknown): Pagination { const result = querySchema.safeParse(value); if (!result.success) throw new AppError(400, "Invalid pagination parameters.", result.error.flatten()); return { ...result.data, skip: (result.data.page - 1) * result.data.pageSize, take: result.data.pageSize }; }
export function pageMeta(total: number, pagination: Pagination) { return { page: pagination.page, pageSize: pagination.pageSize, total, totalPages: Math.ceil(total / pagination.pageSize) }; }
