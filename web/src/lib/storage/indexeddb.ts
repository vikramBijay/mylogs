import type {
  DeepWorkTimerState,
  LocalPost,
  LocalProfile,
  MediaBlobRecord,
  MediaIndexRecord,
  SyncQueueItem,
} from "@/types/mylog";
import type { LocalStorageAdapter } from "./types";

const DB_NAME = "mylog_local_db";
const DB_VERSION = 2;

const STORES = {
  profile: "profile",
  posts: "posts",
  mediaBlobs: "media_blobs",
  mediaIndex: "media_index",
  syncQueue: "sync_queue",
  meta: "meta",
  timerState: "timer_state",
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.reject(new Error("IndexedDB is unavailable in this environment."));
  }

  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      // v1 stores (preserved untouched during v1 -> v2 upgrade)
      if (!db.objectStoreNames.contains(STORES.profile)) {
        db.createObjectStore(STORES.profile, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORES.posts)) {
        const postsStore = db.createObjectStore(STORES.posts, { keyPath: "clientId" });
        postsStore.createIndex("originalUploadDate", "originalUploadDate", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.mediaBlobs)) {
        db.createObjectStore(STORES.mediaBlobs, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(STORES.syncQueue)) {
        const queueStore = db.createObjectStore(STORES.syncQueue, { keyPath: "opId" });
        queueStore.createIndex("createdAt", "createdAt", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(STORES.timerState)) {
        db.createObjectStore(STORES.timerState, { keyPath: "id" });
      }
      // v2 store: persistent cache manifest for idempotent downloads & repair sweeps
      if (!db.objectStoreNames.contains(STORES.mediaIndex)) {
        const indexStore = db.createObjectStore(STORES.mediaIndex, { keyPath: "key" });
        indexStore.createIndex("status", "status", { unique: false });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error("Failed to open IndexedDB."));
    };
  });

  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted."));
  });
}

export const indexedDbStorage: LocalStorageAdapter = {
  async getProfile() {
    const db = await openDatabase();
    const tx = db.transaction(STORES.profile, "readonly");
    const result = await requestToPromise<LocalProfile | undefined>(
      tx.objectStore(STORES.profile).get("owner")
    );
    return result ?? null;
  },

  async saveProfile(profile) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.profile, "readwrite");
    tx.objectStore(STORES.profile).put(profile);
    await txDone(tx);
  },

  async listPosts() {
    const db = await openDatabase();
    const tx = db.transaction(STORES.posts, "readonly");
    const all = await requestToPromise<LocalPost[]>(tx.objectStore(STORES.posts).getAll());
    return all
      .filter((post) => !post.deletedAt)
      .sort((a, b) => b.originalUploadDate.localeCompare(a.originalUploadDate));
  },

  async getPost(clientId) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.posts, "readonly");
    const result = await requestToPromise<LocalPost | undefined>(
      tx.objectStore(STORES.posts).get(clientId)
    );
    return result ?? null;
  },

  async savePost(post) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.posts, "readwrite");
    tx.objectStore(STORES.posts).put(post);
    await txDone(tx);
  },

  async deletePostRecord(clientId) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.posts, "readwrite");
    tx.objectStore(STORES.posts).delete(clientId);
    await txDone(tx);
  },

  async putMediaBlob(record) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.mediaBlobs, "readwrite");
    tx.objectStore(STORES.mediaBlobs).put(record);
    await txDone(tx);
  },

  async getMediaBlob(key) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.mediaBlobs, "readonly");
    const result = await requestToPromise<MediaBlobRecord | undefined>(
      tx.objectStore(STORES.mediaBlobs).get(key)
    );
    return result ?? null;
  },

  async hasVerifiedMedia(key) {
    const record = await this.getMediaBlob(key);
    if (!record || !record.blob || record.blob.size <= 0) {
      return { exists: false, bytes: 0, mimeType: "" };
    }
    return {
      exists: true,
      bytes: record.blob.size,
      mimeType: record.mimeType || record.blob.type || "image/webp",
    };
  },

  async deleteMediaBlob(key) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.mediaBlobs, "readwrite");
    tx.objectStore(STORES.mediaBlobs).delete(key);
    await txDone(tx);
  },

  async deleteMediaBlobsByPrefix(prefix) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.mediaBlobs, "readwrite");
    const store = tx.objectStore(STORES.mediaBlobs);
    const keys = await requestToPromise<IDBValidKey[]>(store.getAllKeys());
    for (const key of keys) {
      if (typeof key === "string" && key.startsWith(prefix)) {
        store.delete(key);
      }
    }
    await txDone(tx);
  },

  async getMediaIndex(key) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.mediaIndex, "readonly");
    const result = await requestToPromise<MediaIndexRecord | undefined>(
      tx.objectStore(STORES.mediaIndex).get(key)
    );
    return result ?? null;
  },

  async listMediaIndex() {
    const db = await openDatabase();
    const tx = db.transaction(STORES.mediaIndex, "readonly");
    return requestToPromise<MediaIndexRecord[]>(tx.objectStore(STORES.mediaIndex).getAll());
  },

  async putMediaIndex(record) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.mediaIndex, "readwrite");
    tx.objectStore(STORES.mediaIndex).put(record);
    await txDone(tx);
  },

  async deleteMediaIndex(key) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.mediaIndex, "readwrite");
    tx.objectStore(STORES.mediaIndex).delete(key);
    await txDone(tx);
  },

  async deleteMediaIndexByPrefix(prefix) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.mediaIndex, "readwrite");
    const store = tx.objectStore(STORES.mediaIndex);
    const keys = await requestToPromise<IDBValidKey[]>(store.getAllKeys());
    for (const key of keys) {
      if (typeof key === "string" && key.startsWith(prefix)) {
        store.delete(key);
      }
    }
    await txDone(tx);
  },

  async listQueueItems() {
    const db = await openDatabase();
    const tx = db.transaction(STORES.syncQueue, "readonly");
    const items = await requestToPromise<SyncQueueItem[]>(
      tx.objectStore(STORES.syncQueue).getAll()
    );
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  async putQueueItem(item) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.syncQueue, "readwrite");
    tx.objectStore(STORES.syncQueue).put(item);
    await txDone(tx);
  },

  async deleteQueueItem(opId) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.syncQueue, "readwrite");
    tx.objectStore(STORES.syncQueue).delete(opId);
    await txDone(tx);
  },

  async deleteQueueItemsForEntity(entity, entityId) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.syncQueue, "readwrite");
    const store = tx.objectStore(STORES.syncQueue);
    const items = await requestToPromise<SyncQueueItem[]>(store.getAll());
    for (const item of items) {
      if (item.entity === entity && item.entityId === entityId) {
        store.delete(item.opId);
      }
    }
    await txDone(tx);
  },

  async getMeta(key) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.meta, "readonly");
    const row = await requestToPromise<{ key: string; value: string } | undefined>(
      tx.objectStore(STORES.meta).get(key)
    );
    return row?.value ?? null;
  },

  async setMeta(key, value) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.meta, "readwrite");
    tx.objectStore(STORES.meta).put({ key, value });
    await txDone(tx);
  },

  async getTimerState() {
    const db = await openDatabase();
    const tx = db.transaction(STORES.timerState, "readonly");
    const row = await requestToPromise<DeepWorkTimerState | undefined>(
      tx.objectStore(STORES.timerState).get("active")
    );
    return row ?? null;
  },

  async saveTimerState(state) {
    const db = await openDatabase();
    const tx = db.transaction(STORES.timerState, "readwrite");
    tx.objectStore(STORES.timerState).put(state);
    await txDone(tx);
  },
};

export function createClientId(prefix: string): string {
  const raw =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${raw}`;
}
