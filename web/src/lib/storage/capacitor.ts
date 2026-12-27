import type { LocalStorageAdapter } from "./types";

// Placeholder for Phase 8 Capacitor Android packaging (SQLite + device Filesystem).
// Web builds use indexedDbStorage exclusively; native plugins are not imported until packaging.
export function createCapacitorStorageAdapter(): LocalStorageAdapter {
  throw new Error(
    "Capacitor SQLite + Filesystem storage adapter is reserved for the Android packaging phase."
  );
}
