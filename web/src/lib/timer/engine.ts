import type { DeepWorkTimerState } from "@/types/mylog";

export function createIdleTimerState(): DeepWorkTimerState {
  return {
    id: "active",
    status: "idle",
    accumulatedMs: 0,
    segmentStartedAt: null,
    lastHeartbeatAt: null,
    updatedAt: Date.now(),
  };
}

export function computeElapsedMs(state: DeepWorkTimerState, now = Date.now()): number {
  if (state.status !== "running" || state.segmentStartedAt === null) {
    return Math.max(0, state.accumulatedMs);
  }
  const delta = Math.max(0, now - state.segmentStartedAt);
  return Math.max(0, state.accumulatedMs + delta);
}

export function startTimer(now = Date.now()): DeepWorkTimerState {
  // Next Start always begins a fresh session from zero (even if Stop preserved the previous duration).
  return {
    id: "active",
    status: "running",
    accumulatedMs: 0,
    segmentStartedAt: now,
    lastHeartbeatAt: now,
    updatedAt: now,
  };
}

export function pauseTimer(state: DeepWorkTimerState, now = Date.now()): DeepWorkTimerState {
  if (state.status !== "running") {
    return state;
  }
  return {
    id: "active",
    status: "paused",
    accumulatedMs: computeElapsedMs(state, now),
    segmentStartedAt: null,
    lastHeartbeatAt: now,
    updatedAt: now,
  };
}

export function resumeTimer(state: DeepWorkTimerState, now = Date.now()): DeepWorkTimerState {
  if (state.status !== "paused") {
    return state;
  }
  return {
    id: "active",
    status: "running",
    accumulatedMs: Math.max(0, state.accumulatedMs),
    segmentStartedAt: now,
    lastHeartbeatAt: now,
    updatedAt: now,
  };
}

export function stopTimer(state: DeepWorkTimerState, now = Date.now()): DeepWorkTimerState {
  if (state.status === "idle" || state.status === "stopped") {
    return state;
  }
  // Stop preserves the final elapsed time on screen until the next Start.
  return {
    id: "active",
    status: "stopped",
    accumulatedMs: computeElapsedMs(state, now),
    segmentStartedAt: null,
    lastHeartbeatAt: now,
    updatedAt: now,
  };
}

export function recordHeartbeat(
  state: DeepWorkTimerState,
  now = Date.now()
): DeepWorkTimerState {
  if (state.status !== "running") {
    return state;
  }
  return {
    ...state,
    lastHeartbeatAt: now,
    updatedAt: now,
  };
}

export function formatStopwatch(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, "0")).join(":");
}
