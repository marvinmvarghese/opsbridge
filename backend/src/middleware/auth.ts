import jwt from "jsonwebtoken";
import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { UserRole } from "../generated/prisma/client.js";
import { AppError } from "./error-handler.js";
declare global { namespace Express { interface Request { auth?: { userId: string; role: UserRole; email: string } } } }
export const requireAuth: RequestHandler = (req, _res, next) => { const raw = req.header("authorization"); if (!raw?.startsWith("Bearer ") || !env.jwtSecret) return next(new AppError(401, "Authentication is required.")); try { const p = jwt.verify(raw.slice(7), env.jwtSecret, { issuer: "opsbridge-api", audience: "opsbridge-dashboard" }) as jwt.JwtPayload; if (!p.sub || !p.email || !p.role) throw new Error(); req.auth = { userId: p.sub, email: String(p.email), role: p.role as UserRole }; next(); } catch { next(new AppError(401, "Invalid or expired access token.")); } };
export const requireRole = (...roles: UserRole[]): RequestHandler => (req, _res, next) => !req.auth ? next(new AppError(401, "Authentication is required.")) : roles.includes(req.auth.role) ? next() : next(new AppError(403, "Insufficient permissions."));
