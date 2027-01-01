import { PrismaPg } from "@prisma/adapter-pg";
import { createDatabaseConnector } from "@aws-amplifygen3/db-js";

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

// Amplify supplies a rotating Postgres token through the connector.
const adapter = new PrismaPg(
  process.env.AMPLIFY_BACKEND_BRANCH_ARN && env.nodeEnv !== "test"
    ? { ...await createDatabaseConnector().pgConfig(), max: 4 }
    : { connectionString: requireDatabaseUrl() },
);

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
  });

if (env.nodeEnv !== "production") {
  globalForPrisma.prisma = prisma;
}
