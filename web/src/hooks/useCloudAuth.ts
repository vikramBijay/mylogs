"use client";

import { useCallback, useEffect, useState } from "react";
import { getApiUrl } from "@/lib/config/apiBase";
import {
  clearNativeSessionToken,
  getNativeAuthHeaders,
  saveNativeSessionToken,
} from "@/lib/config/nativeSession";
import type { ApiEnvelope, CloudAuthState } from "@/types/auth";

interface SessionPayload {
  authenticated: boolean;
  configured?: boolean;
  email?: string;
  expiresAt?: string;
  sessionToken?: string;
}

const INITIAL_STATE: CloudAuthState = {
  loading: true,
  authenticated: false,
  configured: true,
  apiReachable: true,
  email: null,
  expiresAt: null,
  error: null,
};

const UNLOCK_FLAG_KEY = "mylog_owner_unlocked";

function readUnlockFlag(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(UNLOCK_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

function writeUnlockFlag(unlocked: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (unlocked) {
      window.localStorage.setItem(UNLOCK_FLAG_KEY, "1");
    } else {
      window.localStorage.removeItem(UNLOCK_FLAG_KEY);
    }
  } catch {
    // Non-fatal
  }
}

export function useCloudAuth() {
  const [state, setState] = useState<CloudAuthState>(INITIAL_STATE);
  const [hasOfflineUnlock, setHasOfflineUnlock] = useState(false);

  useEffect(() => {
    setHasOfflineUnlock(readUnlockFlag());
  }, []);

  const refresh = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const response = await fetch(getApiUrl("/api/auth/session"), {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: getNativeAuthHeaders(),
      });

      const payload = (await response.json()) as ApiEnvelope<SessionPayload>;
      if (!response.ok || !payload.ok) {
        clearNativeSessionToken();
        writeUnlockFlag(false);
        setHasOfflineUnlock(false);
        setState({
          loading: false,
          authenticated: false,
          configured: true,
          apiReachable: true,
          email: null,
          expiresAt: null,
          error: payload.ok ? "Unable to verify cloud session." : payload.error.message,
        });
        return;
      }

      if (!payload.data.authenticated) {
        clearNativeSessionToken();
      }
      writeUnlockFlag(payload.data.authenticated);
      setHasOfflineUnlock(payload.data.authenticated);
      setState({
        loading: false,
        authenticated: payload.data.authenticated,
        configured: payload.data.configured ?? true,
        apiReachable: true,
        email: payload.data.email ?? null,
        expiresAt: payload.data.expiresAt ?? null,
        error: null,
      });
    } catch {
      // Offline or API unreachable: only allow cached access if owner already logged in on this device.
      setHasOfflineUnlock(readUnlockFlag());
      setState({
        loading: false,
        authenticated: false,
        configured: true,
        apiReachable: false,
        email: null,
        expiresAt: null,
        error: null,
      });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(async (email: string, password: string) => {
    setState((prev) => ({ ...prev, error: null }));
    try {
      const response = await fetch(getApiUrl("/api/auth/login"), {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...getNativeAuthHeaders(),
        },
        body: JSON.stringify({ email, password }),
      });

      const payload = (await response.json()) as ApiEnvelope<SessionPayload>;
      if (!response.ok || !payload.ok) {
        const message = payload.ok
          ? "Could not sign in."
          : payload.error.message;
        setState((prev) => ({ ...prev, error: message }));
        return { ok: false as const, message };
      }

      saveNativeSessionToken(payload.data.sessionToken);
      writeUnlockFlag(true);
      setHasOfflineUnlock(true);
      setState({
        loading: false,
        authenticated: true,
        configured: true,
        apiReachable: true,
        email: payload.data.email ?? email.trim().toLowerCase(),
        expiresAt: payload.data.expiresAt ?? null,
        error: null,
      });
      return { ok: true as const };
    } catch {
      const message = "Cloud API is unreachable right now. Local mode remains available.";
      setState((prev) => ({ ...prev, apiReachable: false, error: message }));
      return { ok: false as const, message };
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await fetch(getApiUrl("/api/auth/logout"), {
        method: "POST",
        credentials: "include",
        headers: getNativeAuthHeaders(),
      });
    } catch {
      // Clear client state even if offline; server session expires or is revoked next reconnect.
    }
    clearNativeSessionToken();
    writeUnlockFlag(false);
    setHasOfflineUnlock(false);
    setState((prev) => ({
      ...prev,
      authenticated: false,
      email: null,
      expiresAt: null,
      error: null,
    }));
  }, []);

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  return {
    ...state,
    hasOfflineUnlock,
    refresh,
    signIn,
    signOut,
    clearError,
  };
}
