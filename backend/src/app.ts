import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { env } from "./config/env.js";

import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { authRouter } from "./modules/auth/auth.js";
import { applicationsRouter } from "./modules/applications/applications.js";
import { resourcesRouter } from "./modules/resources/resources.js";
import { agentsRouter } from "./modules/agents/agents.js";
import { metricsRouter, resourceMetricsRouter } from "./modules/metrics/metrics.js";
import { incidentsRouter } from "./modules/incidents/incidents.js";
import { dashboardRouter } from "./modules/dashboard/dashboard.js";
import { alertRulesRouter } from "./modules/alert-rules/alert-rules.js";
import { checkDatabaseConnection } from "./database/connection.js";

const allowedOrigins = new Set(env.corsAllowedOrigins);

export const app = express();

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }
      if (allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-OpsBridge-Agent-Token"],
    credentials: true,
  })
);
app.use(express.json({ limit: "100kb" }));

app.get("/health", (_request, response) => {
  response.status(200).json({
    status: "healthy",
    service: "opsbridge-api",
  });
});
app.get("/health/live", (_request, response) => response.json({ status: "live", service: "opsbridge-api" }));
app.get("/health/ready", async (_request, response) => { const status = await checkDatabaseConnection(); response.status(status.connected ? 200 : 503).json(status.connected ? { status: "ready", service: "opsbridge-api" } : { status: "not_ready", service: "opsbridge-api" }); });

app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false, skip: () => env.nodeEnv === "test" }), authRouter);
app.use("/api/applications", applicationsRouter);
app.use("/api/resources", resourcesRouter);
app.use("/api/resources/:resourceId/metrics", resourceMetricsRouter);
app.use("/api/agents", agentsRouter);
app.use("/api/metrics", metricsRouter);
app.use("/api/incidents", incidentsRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/alert-rules", alertRulesRouter);

app.use(notFoundHandler);
app.use(errorHandler);
