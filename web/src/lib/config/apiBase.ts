// Public API origin for static Capacitor APK builds (set via NEXT_PUBLIC_API_BASE_URL at build time).
// On web dev and Vercel web deployments, stays empty so same-origin /api/* rewrites keep cookies first-party.
const PUBLIC_API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "")
  .trim()
  .replace(/\/+$/, "");

export function getApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return PUBLIC_API_BASE ? `${PUBLIC_API_BASE}${normalizedPath}` : normalizedPath;
}
