import type { NextFunction, Request, Response } from "express";
import type { AppConfig } from "../config/env.js";
import { ApiError } from "../utils/apiError.js";
import { sendError } from "../utils/response.js";

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(new ApiError(404, "NOT_FOUND", "The requested endpoint does not exist."));
}

export function createErrorHandler(config: AppConfig) {
  return function errorHandler(
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction
  ): void {
    if (res.headersSent) {
      return;
    }

    if (err instanceof ApiError) {
      sendError(res, err.statusCode, err.code, err.message, err.details);
      return;
    }

    if (
      err instanceof SyntaxError &&
      typeof (err as { status?: number }).status === "number" &&
      (err as { status?: number }).status === 400
    ) {
      sendError(res, 400, "INVALID_JSON", "Request body must be valid JSON.");
      return;
    }

    if (!config.isProduction) {
      console.error("[MYLOG API Error]", err);
    }

    sendError(res, 500, "INTERNAL_ERROR", "An unexpected server error occurred.");
  };
}
