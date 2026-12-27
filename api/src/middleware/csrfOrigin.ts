import type { NextFunction, Request, Response } from "express";
import type { AppConfig } from "../config/env.js";
import { ApiError } from "../utils/apiError.js";

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function normalizeOrigin(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.origin.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function createCsrfOriginGuard(config: AppConfig) {
  const allowed = new Set(
    config.allowedOrigins
      .map((origin) => normalizeOrigin(origin))
      .filter((origin): origin is string => origin !== null)
  );

  return function csrfOriginGuard(req: Request, _res: Response, next: NextFunction): void {
    if (!UNSAFE_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const originHeader = req.get("origin");
    const refererHeader = req.get("referer");
    const candidate = originHeader
      ? normalizeOrigin(originHeader)
      : refererHeader
        ? normalizeOrigin(refererHeader)
        : null;

    if (candidate) {
      if (!allowed.has(candidate)) {
        next(
          new ApiError(
            403,
            "INVALID_ORIGIN",
            "Request origin is not allowed for this API."
          )
        );
        return;
      }
      next();
      return;
    }

    // In production, require Origin/Referer on browser cookie mutation routes.
    if (config.isProduction) {
      next(
        new ApiError(
          403,
          "MISSING_ORIGIN",
          "Origin header is required for state-changing requests."
        )
      );
      return;
    }

    next();
  };
}
