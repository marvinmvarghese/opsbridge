import argon2 from "argon2";
import jwt from "jsonwebtoken";
import { Router } from "express";
import { z } from "zod";

import { env } from "../../config/env.js";
import { prisma } from "../../database/client.js";
import { AppError } from "../../middleware/error-handler.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { Prisma, UserRole } from "../../generated/prisma/client.js";

const credentials = z.object({ email: z.email().max(320), password: z.string().min(12).max(128), name: z.string().trim().min(1).max(120).optional() });
function secret(): string { if (!env.jwtSecret) throw new Error("JWT_SECRET is required for authentication."); return env.jwtSecret; }
function token(user: { id: string; email: string; role: UserRole }): string { return jwt.sign({ sub: user.id, email: user.email, role: user.role }, secret(), { expiresIn: "1h", issuer: "opsbridge-api", audience: "opsbridge-dashboard" }); }
function publicUser(user: { id: string; email: string; name: string; role: UserRole }) {
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

export const authRouter = Router();
authRouter.post("/register", async (request, response, next) => { try {
  const input = credentials.extend({ name: z.string().trim().min(1).max(120) }).parse(request.body);
  const exists = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (exists) throw new AppError(409, "Email is already registered.");
  const user = await prisma.user.create({ data: { email: input.email.toLowerCase(), name: input.name, passwordHash: await argon2.hash(input.password, { type: argon2.argon2id }), role: UserRole.VIEWER } });
  response.status(201).json({ data: { user: publicUser(user), accessToken: token(user) } });
} catch (error) { if (error instanceof z.ZodError) next(new AppError(400, "Invalid registration input.", error.flatten())); else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") next(new AppError(409, "Email is already registered.")); else next(error); } });
authRouter.post("/login", async (request, response, next) => { try {
  const input = credentials.pick({ email: true, password: true }).parse(request.body);
  const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (!user || !(await argon2.verify(user.passwordHash, input.password))) throw new AppError(401, "Invalid email or password.");
  response.json({ data: { user: publicUser(user), accessToken: token(user) } });
} catch (error) { if (error instanceof z.ZodError) next(new AppError(400, "Invalid login input.", error.flatten())); else next(error); } });
authRouter.get("/me", requireAuth, (request, response) => response.json({ data: request.auth }));
authRouter.get("/admin-check", requireAuth, requireRole(UserRole.ADMIN), (_request, response) => response.json({ data: { authorized: true } }));
