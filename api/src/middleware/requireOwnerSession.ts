import type { NextFunction, Request, Response } from "express";
import type { AppConfig } from "../config/env.js";
import type { AuthService, SessionRecord } from "../services/authService.js";
import { extractSessionToken } from "../utils/authToken.js";
import { ApiError } from "../utils/apiError.js";

export interface AuthenticatedRequest extends Request {
  ownerSession?: SessionRecord;
}

export function createRequireOwnerSession(config: AppConfig, authService: AuthService) {
  return async function requireOwnerSession(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    if (!config.isOwnerAuthConfigured) {
      next(
        new ApiError(
          503,
          "AUTH_NOT_CONFIGURED",
          "Cloud sign-in is not configured on the server yet."
        )
      );
      return;
    }

    const { rawToken, fromCookie } = extractSessionToken(req, config.sessionCookieName);
    const resolved = await authService.resolveSession(rawToken);
    if (!resolved) {
      if (fromCookie && rawToken) {
        res.clearCookie(config.sessionCookieName, authService.buildClearCookieOptions());
      }
      next(
        new ApiError(
          401,
          "UNAUTHORIZED",
          "Cloud sign-in is required to access this resource."
        )
      );
      return;
    }

    if (fromCookie && resolved.shouldRefreshCookie && rawToken) {
      res.cookie(
        config.sessionCookieName,
        rawToken,
        authService.buildSessionCookieOptions()
      );
    }

    req.ownerSession = resolved.session;
    next();
  };
}
