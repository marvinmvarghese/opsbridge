import { checkDatabaseConnection, disconnectDatabase } from "../database/connection.js";

try {
  const status = await checkDatabaseConnection();

  if (!status.connected) {
    console.error(status.message);
    process.exitCode = 1;
  } else {
    console.info("Database connection verified.");
  }
} finally {
  await disconnectDatabase();
}
