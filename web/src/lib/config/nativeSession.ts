// Native Capacitor Android WebView blocks cross-origin third-party cookies by default.
// On web / Netlify this module is a strict no-op (pure HttpOnly first-party cookies are used).
const NATIVE_SESSION_KEY = "mylog_native_session_token";

export function isCapacitorNative(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const cap = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function getNativeAuthHeaders(): Record<string, string> {
  if (!isCapacitorNative()) {
    return {};
  }
  const headers: Record<string, string> = {
    "X-Mylog-Client": "capacitor",
  };
  try {
    const token = window.localStorage.getItem(NATIVE_SESSION_KEY);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Non-fatal
  }
  return headers;
}

export function saveNativeSessionToken(token: string | undefined): void {
  if (!isCapacitorNative() || !token) {
    return;
  }
  try {
    window.localStorage.setItem(NATIVE_SESSION_KEY, token);
  } catch {
    // Non-fatal
  }
}

export function clearNativeSessionToken(): void {
  if (!isCapacitorNative()) {
    return;
  }
  try {
    window.localStorage.removeItem(NATIVE_SESSION_KEY);
  } catch {
    // Non-fatal
  }
}
