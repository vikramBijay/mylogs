import type { Request } from "express";

export function extractSessionToken(
  req: Request,
  cookieName: string
): { rawToken: string | undefined; fromCookie: boolean } {
  const cookieToken = req.cookies?.[cookieName] as string | undefined;
  if (cookieToken && cookieToken.length > 0) {
    return { rawToken: cookieToken, fromCookie: true };
  }

  const authHeader = req.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) {
      return { rawToken: token, fromCookie: false };
    }
  }

  return { rawToken: undefined, fromCookie: false };
}
