import { prisma } from "./client.js";

export interface DatabaseQueryClient {
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}

export type DatabaseConnectionStatus =
  | { connected: true }
  | { connected: false; message: "Database connection unavailable" };

export async function checkDatabaseConnection(
  client: DatabaseQueryClient = prisma,
): Promise<DatabaseConnectionStatus> {
  try {
    await client.$queryRaw`SELECT 1`;
    return { connected: true };
  } catch {
    return {
      connected: false,
      message: "Database connection unavailable",
    };
  }
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}
