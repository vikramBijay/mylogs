export type SyncStatus = "local" | "pending" | "syncing" | "synced" | "failed";

export interface PhotoAsset {
  clientId: string;
  cloudinaryPublicId: string;
  originalUrl: string;
  format: string;
  mimeType: string;
  bytes: number;
  width: number;
  height: number;
  originalFilename: string;
}

export interface LocalProfile {
  id: "owner";
  name: string;
  bio: string;
  avatar: PhotoAsset | null;
  avatarPendingBlobKey: string | null;
  avatarClearedPending: boolean;
  syncStatus: SyncStatus;
  lastError: string | null;
  updatedAt: string;
  version: number;
}

export interface LocalPost {
  clientId: string;
  caption: string;
  originalUploadDate: string;
  photos: PhotoAsset[];
  deletedAt: string | null;
  syncStatus: SyncStatus;
  lastError: string | null;
  updatedAt: string;
  version: number;
}

export type MediaBlobKind = "original" | "optimized" | "avatar_original" | "avatar_optimized";

export type MediaVariant = "orig" | "thumb_480" | "full_1600";
export type MediaIndexStatus = "missing" | "downloading" | "cached" | "failed";

export interface MediaIndexRecord {
  key: string;
  entity: "post" | "avatar";
  entityId: string;
  photoClientId: string;
  variant: MediaVariant;
  path: string;
  bytes: number;
  mimeType: string;
  status: MediaIndexStatus;
  attempts: number;
  nextRetryAt: string;
  lastError: string | null;
  updatedAt: string;
}

export interface MediaBlobRecord {
  key: string;
  kind: MediaBlobKind;
  blob: Blob;
  mimeType: string;
  originalFilename: string;
  updatedAt: string;
}

export type SyncEntity = "profile" | "post";
export type SyncAction = "upsert" | "update" | "delete";

export interface SyncQueueItem {
  opId: string;
  entity: SyncEntity;
  entityId: string;
  action: SyncAction;
  payload: Record<string, unknown>;
  attempts: number;
  nextRetryAt: string;
  createdAt: string;
  status: "pending" | "syncing" | "failed";
  lastError: string | null;
}

export type TimerStatus = "idle" | "running" | "paused" | "stopped";

export interface DeepWorkTimerState {
  id: "active";
  status: TimerStatus;
  accumulatedMs: number;
  segmentStartedAt: number | null;
  lastHeartbeatAt: number | null;
  updatedAt: number;
}

export interface CloudSyncSnapshot {
  state: "signed_out" | "offline" | "idle" | "syncing" | "error";
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}
