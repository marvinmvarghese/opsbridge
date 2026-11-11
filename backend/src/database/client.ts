import { PrismaPg } from "@prisma/adapter-pg";

import { env } from "../config/env.js";
import { PrismaClient } from "../generated/prisma/client.js";

function requireDatabaseUrl(): string {
  const databaseUrl = env.nodeEnv === "test" ? env.testDatabaseUrl : env.databaseUrl;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required for database operations.");
  }
  return databaseUrl;
}

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
};

const adapter = new PrismaPg({ connectionString: requireDatabaseUrl() });

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
  });

if (env.nodeEnv !== "production") {
  globalForPrisma.prisma = prisma;
}
