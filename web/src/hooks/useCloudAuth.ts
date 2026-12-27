"use client";

import { useCallback, useEffect, useState } from "react";
import { getApiUrl } from "@/lib/config/apiBase";
import type { ApiEnvelope, CloudAuthState } from "@/types/auth";

interface SessionPayload {
  authenticated: boolean;
  configured?: boolean;
  email?: string;
  expiresAt?: string;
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

export function useCloudAuth() {
  const [state, setState] = useState<CloudAuthState>(INITIAL_STATE);

  const refresh = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const response = await fetch(getApiUrl("/api/auth/session"), {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      const payload = (await response.json()) as ApiEnvelope<SessionPayload>;
      if (!response.ok || !payload.ok) {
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
      // Offline or API not running locally — keep local app usable without noise.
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
      });
    } catch {
      // Clear client state even if offline; server session expires or is revoked next reconnect.
    }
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
    refresh,
    signIn,
    signOut,
    clearError,
  };
}
