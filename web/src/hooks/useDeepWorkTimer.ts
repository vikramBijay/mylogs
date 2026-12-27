"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { indexedDbStorage } from "@/lib/storage/indexeddb";
import {
  computeElapsedMs,
  createIdleTimerState,
  formatStopwatch,
  pauseTimer,
  recordHeartbeat,
  resumeTimer,
  startTimer,
  stopTimer,
} from "@/lib/timer/engine";
import type { DeepWorkTimerState } from "@/types/mylog";

const HEARTBEAT_INTERVAL_MS = 10_000;

export function useDeepWorkTimer() {
  const [hydrated, setHydrated] = useState(false);
  const [timerState, setTimerState] = useState<DeepWorkTimerState>(
    createIdleTimerState
  );
  const [displayMs, setDisplayMs] = useState(0);
  const stateRef = useRef<DeepWorkTimerState>(timerState);

  useEffect(() => {
    stateRef.current = timerState;
  }, [timerState]);

  const persist = useCallback(async (next: DeepWorkTimerState) => {
    stateRef.current = next;
    setTimerState(next);
    setDisplayMs(computeElapsedMs(next));
    try {
      await indexedDbStorage.saveTimerState(next);
    } catch {
      // Non-fatal: keep running in memory if storage quota is temporarily unavailable.
    }
  }, []);

  // Hydrate strictly from local IndexedDB (zero cloud, MongoDB, or Cloudinary calls).
  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      try {
        const saved = await indexedDbStorage.getTimerState();
        if (saved && active) {
          stateRef.current = saved;
          setTimerState(saved);
          setDisplayMs(computeElapsedMs(saved));
        }
      } finally {
        if (active) {
          setHydrated(true);
        }
      }
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  // Display tick + periodic local heartbeat while running.
  // NOTE: setInterval is used ONLY for rendering and heartbeat persistence — NEVER for counting elapsed time.
  useEffect(() => {
    if (timerState.status !== "running") {
      setDisplayMs(computeElapsedMs(timerState));
      return;
    }

    const tick = () => {
      setDisplayMs(computeElapsedMs(stateRef.current));
    };

    tick();
    const renderInterval = window.setInterval(tick, 200);
    const heartbeatInterval = window.setInterval(() => {
      if (stateRef.current.status === "running") {
        const updated = recordHeartbeat(stateRef.current);
        stateRef.current = updated;
        void indexedDbStorage.saveTimerState(updated).catch(() => undefined);
      }
    }, HEARTBEAT_INTERVAL_MS);

    return () => {
      window.clearInterval(renderInterval);
      window.clearInterval(heartbeatInterval);
    };
  }, [timerState]);

  // Persist heartbeat on background/foreground transitions & pagehide.
  // On explicit pagehide/unload during active run, record last reliable timestamp.
  useEffect(() => {
    const syncHeartbeat = () => {
      const current = stateRef.current;
      if (current.status === "running") {
        const updated = recordHeartbeat(current);
        stateRef.current = updated;
        void indexedDbStorage.saveTimerState(updated).catch(() => undefined);
        setDisplayMs(computeElapsedMs(updated));
      }
    };

    const handleVisibility = () => {
      syncHeartbeat();
    };

    const handlePageHide = (event: PageTransitionEvent) => {
      const current = stateRef.current;
      if (current.status !== "running") {
        return;
      }
      // If entering bfcache (persisted), keep running and just store heartbeat.
      // On explicit tab/app unload (!persisted), stop at last reliably recorded timestamp.
      const next = event.persisted ? recordHeartbeat(current) : stopTimer(current);
      stateRef.current = next;
      void indexedDbStorage.saveTimerState(next).catch(() => undefined);
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);

    // Capacitor Android background/foreground lifecycle heartbeat (no-op on web).
    let removeCapListener: (() => void) | null = null;
    void (async () => {
      try {
        const [{ Capacitor }, { App }] = await Promise.all([
          import("@capacitor/core"),
          import("@capacitor/app"),
        ]);
        if (!Capacitor.isNativePlatform()) {
          return;
        }
        const handle = await App.addListener("appStateChange", () => {
          syncHeartbeat();
        });
        removeCapListener = () => {
          void handle.remove();
        };
      } catch {
        // Safely ignored on web builds without native runtime.
      }
    })();

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      removeCapListener?.();
    };
  }, []);

  const handleStart = useCallback(() => {
    void persist(startTimer());
  }, [persist]);

  const handlePause = useCallback(() => {
    void persist(pauseTimer(stateRef.current));
  }, [persist]);

  const handleResume = useCallback(() => {
    void persist(resumeTimer(stateRef.current));
  }, [persist]);

  const handleStop = useCallback(() => {
    void persist(stopTimer(stateRef.current));
  }, [persist]);

  return {
    hydrated,
    status: timerState.status,
    elapsedMs: displayMs,
    formattedTime: formatStopwatch(displayMs),
    start: handleStart,
    pause: handlePause,
    resume: handleResume,
    stop: handleStop,
  };
}
