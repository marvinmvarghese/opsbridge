import "dotenv/config";
import { defineConfig } from "prisma/config";

// A harmless build-time fallback allows Prisma Client generation and TypeScript compilation
// to succeed during Docker image builds without requiring real database credentials.
// Real credentials must be supplied at runtime via environment variables.
const databaseUrl =
  process.env.DATABASE_URL ||
  "postgresql://placeholder:placeholder@localhost:5432/placeholder?schema=public";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: databaseUrl,
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL || undefined,
  },
});
