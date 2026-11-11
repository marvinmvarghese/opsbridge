import argon2 from "argon2";
import type { RequestHandler } from "express";
import { z } from "zod";
import { AgentStatus } from "../generated/prisma/client.js";
import { prisma } from "../database/client.js";
import { AppError } from "./error-handler.js";

declare global {
  namespace Express {
    interface Request {
      agent?: { agentId: string; resourceId: string };
    }
  }
}

/** Authenticates the opaque `agentId.secret` value sent in X-OpsBridge-Agent-Token. */
export const requireAgentAuth: RequestHandler = async (request, _response, next) => {
  const credential = request.header("x-opsbridge-agent-token");
  const separator = credential?.indexOf(".") ?? -1;
  if (separator <= 0 || separator === credential!.length - 1) return next(new AppError(401, "Valid agent credentials are required."));
  const agentId = credential!.slice(0, separator);
  const secret = credential!.slice(separator + 1);
  // Validate before querying PostgreSQL: JWT fragments and malformed input must not reach DB logs.
  if (!z.string().uuid().safeParse(agentId).success) return next(new AppError(401, "Valid agent credentials are required."));
  try {
    const agent = await prisma.agent.findFirst({
      where: { id: agentId, status: AgentStatus.ACTIVE, resource: { archivedAt: null } },
      select: { id: true, resourceId: true, tokenHash: true },
    });
    if (!agent || !(await argon2.verify(agent.tokenHash, secret))) return next(new AppError(401, "Valid agent credentials are required."));
    request.agent = { agentId: agent.id, resourceId: agent.resourceId };
    next();
  } catch (error) { next(error); }
};
