import { app } from "./app.js";
import { env } from "./config/env.js";
import { checkDatabaseConnection, disconnectDatabase } from "./database/connection.js";

const server = app.listen(env.port, () => {
  console.info(`OpsBridge API listening on http://localhost:${env.port}`);

  void checkDatabaseConnection().then((status) => {
    if (status.connected) {
      console.info("Database connectivity verified.");
    } else {
      console.warn(status.message);
    }
  });
});

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  console.info(`${signal} received; shutting down OpsBridge API.`);

  server.close(async (error) => {
    if (error) {
      console.error("Failed to close HTTP server cleanly", error);
      process.exitCode = 1;
    }

    try {
      await disconnectDatabase();
    } catch {
      console.error("Failed to disconnect from the database cleanly");
      process.exitCode = 1;
    }

    process.exit();
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
