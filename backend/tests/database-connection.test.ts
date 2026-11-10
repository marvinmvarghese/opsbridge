import { describe, expect, it } from "vitest";

import { checkDatabaseConnection, type DatabaseQueryClient } from "../src/database/connection.js";

describe("database connectivity check", () => {
  it("reports a successful lightweight database query", async () => {
    const client: DatabaseQueryClient = {
      $queryRaw: async <T>() => [{ "?column?": 1 }] as T,
    };

    await expect(checkDatabaseConnection(client)).resolves.toEqual({ connected: true });
  });

  it("does not expose connection details when a query fails", async () => {
    const client: DatabaseQueryClient = {
      $queryRaw: async () => {
        throw new Error("postgresql://opsbridge_app:secret@localhost:5432/opsbridge_dev");
      },
    };

    await expect(checkDatabaseConnection(client)).resolves.toEqual({
      connected: false,
      message: "Database connection unavailable",
    });
  });
});
