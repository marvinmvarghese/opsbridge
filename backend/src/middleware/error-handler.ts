import type { ErrorRequestHandler, RequestHandler } from "express";

export class AppError extends Error {
  constructor(public readonly statusCode: number, message: string, public readonly details?: unknown) { super(message); }
}

export const notFoundHandler: RequestHandler = (_request, response) => {
  response.status(404).json({ error: { code: "NOT_FOUND", message: "Not found" } });
};

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (response.headersSent) {
    return;
  }
  if (error instanceof AppError) {
    response.status(error.statusCode).json({ error: { code: "REQUEST_ERROR", message: error.message, ...(error.details ? { details: error.details } : {}) } });
    return;
  }
  console.error("Unhandled request error", error);
  response.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
};
