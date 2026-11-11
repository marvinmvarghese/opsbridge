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

export const app = express();

app.use(cors({ origin: false }));
app.use(express.json({ limit: "100kb" }));

app.get("/health", (_request, response) => {
  response.status(200).json({
    status: "healthy",
    service: "opsbridge-api",
  });
});

app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false, skip: () => env.nodeEnv === "test" }), authRouter);
app.use("/api/applications", applicationsRouter);
app.use("/api/resources", resourcesRouter);
app.use("/api/resources/:resourceId/metrics", resourceMetricsRouter);
app.use("/api/agents", agentsRouter);
app.use("/api/metrics", metricsRouter);

app.use(notFoundHandler);
app.use(errorHandler);
