import type {
  DeepWorkTimerState,
  LocalPost,
  LocalProfile,
  MediaBlobRecord,
  MediaIndexRecord,
  SyncQueueItem,
} from "@/types/mylog";

export interface LocalStorageAdapter {
  getProfile(): Promise<LocalProfile | null>;
  saveProfile(profile: LocalProfile): Promise<void>;

  listPosts(): Promise<LocalPost[]>;
  getPost(clientId: string): Promise<LocalPost | null>;
  savePost(post: LocalPost): Promise<void>;
  deletePostRecord(clientId: string): Promise<void>;

  putMediaBlob(record: MediaBlobRecord): Promise<void>;
  getMediaBlob(key: string): Promise<MediaBlobRecord | null>;
  hasVerifiedMedia(key: string): Promise<{ exists: boolean; bytes: number; mimeType: string }>;
  deleteMediaBlob(key: string): Promise<void>;
  deleteMediaBlobsByPrefix(prefix: string): Promise<void>;

  getMediaIndex(key: string): Promise<MediaIndexRecord | null>;
  listMediaIndex(): Promise<MediaIndexRecord[]>;
  putMediaIndex(record: MediaIndexRecord): Promise<void>;
  deleteMediaIndex(key: string): Promise<void>;
  deleteMediaIndexByPrefix(prefix: string): Promise<void>;

  listQueueItems(): Promise<SyncQueueItem[]>;
  putQueueItem(item: SyncQueueItem): Promise<void>;
  deleteQueueItem(opId: string): Promise<void>;
  deleteQueueItemsForEntity(entity: SyncQueueItem["entity"], entityId: string): Promise<void>;

  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;

  getTimerState(): Promise<DeepWorkTimerState | null>;
  saveTimerState(state: DeepWorkTimerState): Promise<void>;
}
