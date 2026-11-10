import express from "express";

import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";

export const app = express();

app.use(express.json());

app.get("/health", (_request, response) => {
  response.status(200).json({
    status: "healthy",
    service: "opsbridge-api",
  });
});

app.use(notFoundHandler);
app.use(errorHandler);
