import type { Request, Response } from "express";
import type { AppConfig } from "../config/env.js";
import type { AuthService } from "../services/authService.js";
import type { LoginRateLimiter } from "../services/loginRateLimiter.js";
import { loginSchema } from "../validators/authValidator.js";
import { ApiError } from "../utils/apiError.js";
import { extractSessionToken } from "../utils/authToken.js";
import { sendSuccess } from "../utils/response.js";

function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0]?.trim() || req.ip || "unknown";
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

export function createAuthController(
  config: AppConfig,
  authService: AuthService,
  rateLimiter: LoginRateLimiter
) {
  return {
    async login(req: Request, res: Response): Promise<void> {
      authService.ensureConfigured();

      const clientIp = getClientIp(req);
      const limitCheck = await rateLimiter.check(clientIp);
      if (!limitCheck.allowed) {
        res.setHeader("Retry-After", String(limitCheck.retryAfterSeconds));
        throw new ApiError(
          429,
          "TOO_MANY_ATTEMPTS",
          `Too many failed login attempts. Try again in ${limitCheck.retryAfterSeconds} seconds.`
        );
      }

      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message ?? "Invalid login payload."
        );
      }

      const { email, password } = parsed.data;
      const valid = await authService.verifyOwnerCredentials(email, password);
      if (!valid) {
        await rateLimiter.recordFailure(clientIp);
        throw new ApiError(401, "INVALID_CREDENTIALS", "You are not my master.");
      }

      await rateLimiter.resetIp(clientIp);
      const { rawToken, session } = await authService.createSession();

      res.cookie(
        config.sessionCookieName,
        rawToken,
        authService.buildSessionCookieOptions()
      );

      const isNativeClient = req.get("x-mylog-client") === "capacitor";

      sendSuccess(res, {
        authenticated: true,
        email: session.ownerEmail,
        expiresAt: session.expiresAt.toISOString(),
        ...(isNativeClient ? { sessionToken: rawToken } : {}),
      });
    },

    async logout(req: Request, res: Response): Promise<void> {
      const { rawToken } = extractSessionToken(req, config.sessionCookieName);
      if (rawToken) {
        await authService.revokeSession(rawToken);
      }
      res.clearCookie(config.sessionCookieName, authService.buildClearCookieOptions());
      sendSuccess(res, { authenticated: false });
    },

    async getSession(req: Request, res: Response): Promise<void> {
      if (!config.isOwnerAuthConfigured) {
        sendSuccess(res, {
          authenticated: false,
          configured: false,
        });
        return;
      }

      const { rawToken, fromCookie } = extractSessionToken(req, config.sessionCookieName);
      const resolved = await authService.resolveSession(rawToken);
      if (!resolved) {
        if (fromCookie && rawToken) {
          res.clearCookie(config.sessionCookieName, authService.buildClearCookieOptions());
        }
        sendSuccess(res, {
          authenticated: false,
          configured: true,
        });
        return;
      }

      if (fromCookie && resolved.shouldRefreshCookie && rawToken) {
        res.cookie(
          config.sessionCookieName,
          rawToken,
          authService.buildSessionCookieOptions()
        );
      }

      sendSuccess(res, {
        authenticated: true,
        configured: true,
        email: resolved.session.ownerEmail,
        expiresAt: resolved.session.expiresAt.toISOString(),
      });
    },
  };
}
