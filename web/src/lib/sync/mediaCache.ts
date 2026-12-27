import { IMAGE_WIDTHS, buildOptimizedImageUrl } from "../images/cloudinary";
import type { LocalStorageAdapter } from "../storage/types";
import type {
  LocalPost,
  LocalProfile,
  MediaIndexRecord,
  MediaVariant,
  PhotoAsset,
} from "../../types/mylog";

export function originalBlobKey(postClientId: string, photoClientId: string): string {
  return `post:${postClientId}:orig:${photoClientId}`;
}

export function thumbnailBlobKey(postClientId: string, photoClientId: string): string {
  return `post:${postClientId}:thumb:${photoClientId}`;
}

export function fullImageBlobKey(postClientId: string, photoClientId: string): string {
  return `post:${postClientId}:full:${photoClientId}`;
}

export function avatarOriginalBlobKey(photoClientId: string): string {
  return `avatar:orig:${photoClientId}`;
}

export function avatarOptimizedBlobKey(photoClientId: string): string {
  return `avatar:opt:${photoClientId}`;
}

export function avatarFullBlobKey(photoClientId: string): string {
  return `avatar:full:${photoClientId}`;
}

export interface CacheTask {
  key: string;
  entity: "post" | "avatar";
  entityId: string;
  photo: PhotoAsset;
  variant: Exclude<MediaVariant, "orig">;
  maxWidth: number;
}

export interface NetworkProbe {
  isOnline(): boolean;
  isUnmeteredWifi(): boolean;
}

interface NetworkInformationLike {
  type?: string;
  saveData?: boolean;
}

export const defaultNetworkProbe: NetworkProbe = {
  isOnline() {
    return typeof navigator === "undefined" ? true : navigator.onLine;
  },
  isUnmeteredWifi() {
    if (typeof navigator === "undefined") {
      return true;
    }
    if (!navigator.onLine) {
      return false;
    }
    const nav = navigator as Navigator & { connection?: NetworkInformationLike };
    const connection = nav.connection;
    if (!connection) {
      // Browsers without Network Information API (e.g., Firefox/Safari desktop)
      // cannot distinguish Wi-Fi vs cellular; fall back to online.
      return true;
    }
    if (connection.saveData) {
      return false;
    }
    const type = connection.type;
    if (!type || type === "unknown") {
      return true;
    }
    return type === "wifi" || type === "ethernet";
  },
};

export interface MediaCacheOptions {
  fetchImpl?: typeof fetch;
  network?: NetworkProbe;
  now?: () => number;
  maxConcurrent?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
}

const DEFAULT_MAX_CONCURRENT = 2;
const DEFAULT_BASE_BACKOFF_MS = 4000;
const DEFAULT_MAX_BACKOFF_MS = 5 * 60 * 1000;

export class MediaCacheManager {
  private readonly storage: LocalStorageAdapter;
  private readonly fetchImpl: typeof fetch;
  private readonly network: NetworkProbe;
  private readonly now: () => number;
  private readonly maxConcurrent: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;

  private readonly inFlight = new Map<string, Promise<boolean>>();
  private readonly pendingQueue: CacheTask[] = [];
  private activeWorkers = 0;
  private draining = false;

  constructor(storage: LocalStorageAdapter, options: MediaCacheOptions = {}) {
    this.storage = storage;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.network = options.network ?? defaultNetworkProbe;
    this.now = options.now ?? (() => Date.now());
    this.maxConcurrent = options.maxConcurrent ?? DEFAULT_MAX_CONCURRENT;
    this.baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
    this.maxBackoffMs = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
  }

  public buildPostTasks(
    post: LocalPost,
    includeFull: boolean
  ): CacheTask[] {
    if (post.deletedAt) {
      return [];
    }
    const tasks: CacheTask[] = [];
    for (const photo of post.photos) {
      if (!photo.originalUrl) {
        continue;
      }
      tasks.push({
        key: thumbnailBlobKey(post.clientId, photo.clientId),
        entity: "post",
        entityId: post.clientId,
        photo,
        variant: "thumb_480",
        maxWidth: IMAGE_WIDTHS.thumb,
      });
      if (includeFull) {
        tasks.push({
          key: fullImageBlobKey(post.clientId, photo.clientId),
          entity: "post",
          entityId: post.clientId,
          photo,
          variant: "full_1600",
          maxWidth: IMAGE_WIDTHS.full,
        });
      }
    }
    return tasks;
  }

  public buildAvatarTasks(
    profile: LocalProfile,
    includeFull: boolean
  ): CacheTask[] {
    if (!profile.avatar || !profile.avatar.originalUrl) {
      return [];
    }
    const tasks: CacheTask[] = [
      {
        key: avatarOptimizedBlobKey(profile.avatar.clientId),
        entity: "avatar",
        entityId: "owner",
        photo: profile.avatar,
        variant: "thumb_480",
        maxWidth: IMAGE_WIDTHS.thumb,
      },
    ];
    if (includeFull) {
      tasks.push({
        key: avatarFullBlobKey(profile.avatar.clientId),
        entity: "avatar",
        entityId: "owner",
        photo: profile.avatar,
        variant: "full_1600",
        maxWidth: IMAGE_WIDTHS.full,
      });
    }
    return tasks;
  }

  // Resets any interrupted/stuck "downloading" rows and purges empty 0-byte blobs.
  public async recoverInterruptedDownloads(): Promise<number> {
    const entries = await this.storage.listMediaIndex();
    let recovered = 0;

    for (const entry of entries) {
      const check = await this.storage.hasVerifiedMedia(entry.key);
      if (entry.status === "downloading") {
        await this.storage.putMediaIndex({
          ...entry,
          status: check.exists ? "cached" : "missing",
          bytes: check.bytes,
          mimeType: check.mimeType || entry.mimeType,
          updatedAt: new Date(this.now()).toISOString(),
        });
        if (!check.exists) {
          await this.storage.deleteMediaBlob(entry.key);
        }
        recovered += 1;
        continue;
      }

      if (entry.status === "cached" && !check.exists) {
        await this.storage.putMediaIndex({
          ...entry,
          status: "missing",
          bytes: 0,
          updatedAt: new Date(this.now()).toISOString(),
        });
        await this.storage.deleteMediaBlob(entry.key);
        recovered += 1;
      }
    }

    return recovered;
  }

  // Checks REAL blob presence (never trusts stale index alone).
  // If a v1 blob already exists without an index row, registers it as "cached" with 0 network calls.
  public async isVerifiedCached(task: CacheTask): Promise<boolean> {
    const check = await this.storage.hasVerifiedMedia(task.key);
    const existing = await this.storage.getMediaIndex(task.key);

    if (check.exists) {
      if (!existing || existing.status !== "cached" || existing.bytes !== check.bytes) {
        await this.storage.putMediaIndex({
          key: task.key,
          entity: task.entity,
          entityId: task.entityId,
          photoClientId: task.photo.clientId,
          variant: task.variant,
          path: task.key,
          bytes: check.bytes,
          mimeType: check.mimeType,
          status: "cached",
          attempts: 0,
          nextRetryAt: new Date(this.now()).toISOString(),
          lastError: null,
          updatedAt: new Date(this.now()).toISOString(),
        });
      }
      return true;
    }

    if (existing && existing.status === "cached") {
      await this.storage.putMediaIndex({
        ...existing,
        status: "missing",
        bytes: 0,
        updatedAt: new Date(this.now()).toISOString(),
      });
    }

    return false;
  }

  // Downloads and atomically commits a single variant if missing.
  // Returns true only when the verified image is safely persisted locally.
  public ensureCached(
    task: CacheTask,
    options: { onDemand?: boolean; ignoreBackoff?: boolean } = {}
  ): Promise<boolean> {
    if (!task.photo.originalUrl) {
      return Promise.resolve(false);
    }

    // Check and register single-flight map SYNCHRONOUSLY before any await
    // so concurrent callers for the same key always share ONE network request.
    const activePromise = this.inFlight.get(task.key);
    if (activePromise) {
      return activePromise;
    }

    const promise = this.runEnsureCached(task, options).finally(() => {
      this.inFlight.delete(task.key);
    });

    this.inFlight.set(task.key, promise);
    return promise;
  }

  private async runEnsureCached(
    task: CacheTask,
    options: { onDemand?: boolean; ignoreBackoff?: boolean }
  ): Promise<boolean> {
    // Never re-download a successfully cached image version.
    if (await this.isVerifiedCached(task)) {
      return true;
    }

    if (!this.network.isOnline()) {
      return false;
    }

    // Background w_1600 restoration runs strictly on Wi-Fi / unmetered connections.
    if (!options.onDemand && task.variant === "full_1600" && !this.network.isUnmeteredWifi()) {
      return false;
    }

    const existing = await this.storage.getMediaIndex(task.key);
    if (
      !options.onDemand &&
      !options.ignoreBackoff &&
      existing &&
      existing.status === "failed" &&
      existing.attempts > 0 &&
      new Date(existing.nextRetryAt).getTime() > this.now()
    ) {
      return false;
    }

    return this.performAtomicDownload(task, existing);
  }

  private async performAtomicDownload(
    task: CacheTask,
    existing: MediaIndexRecord | null
  ): Promise<boolean> {
    const url = buildOptimizedImageUrl(task.photo, task.maxWidth);
    if (!url) {
      return false;
    }

    const startedAt = new Date(this.now()).toISOString();
    const attempts = existing?.attempts ?? 0;

    await this.storage.putMediaIndex({
      key: task.key,
      entity: task.entity,
      entityId: task.entityId,
      photoClientId: task.photo.clientId,
      variant: task.variant,
      path: task.key,
      bytes: 0,
      mimeType: task.photo.mimeType,
      status: "downloading",
      attempts,
      nextRetryAt: startedAt,
      lastError: null,
      updatedAt: startedAt,
    });

    try {
      const response = await this.fetchImpl(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} while caching ${task.variant}.`);
      }

      const contentType = response.headers.get("content-type") ?? "";
      const blob = await response.blob();
      const mimeType = blob.type || contentType.split(";")[0]?.trim() || "";

      if (blob.size <= 0) {
        throw new Error("Downloaded image blob was empty.");
      }
      if (mimeType && !mimeType.startsWith("image/")) {
        throw new Error(`Unexpected non-image MIME type: ${mimeType}`);
      }

      // Commit blob first, then mark index "cached" atomically.
      await this.storage.putMediaBlob({
        key: task.key,
        kind: task.entity === "avatar" ? "avatar_optimized" : "optimized",
        blob,
        mimeType: mimeType || "image/webp",
        originalFilename: task.photo.originalFilename,
        updatedAt: new Date(this.now()).toISOString(),
      });

      await this.storage.putMediaIndex({
        key: task.key,
        entity: task.entity,
        entityId: task.entityId,
        photoClientId: task.photo.clientId,
        variant: task.variant,
        path: task.key,
        bytes: blob.size,
        mimeType: mimeType || "image/webp",
        status: "cached",
        attempts: 0,
        nextRetryAt: new Date(this.now()).toISOString(),
        lastError: null,
        updatedAt: new Date(this.now()).toISOString(),
      });

      return true;
    } catch (error) {
      // Interrupted or invalid download: remove any partial/corrupt blob and schedule retry.
      await this.storage.deleteMediaBlob(task.key);
      const nextAttempts = attempts + 1;
      const backoffMs = Math.min(
        this.baseBackoffMs * 2 ** (nextAttempts - 1),
        this.maxBackoffMs
      );
      const nowMs = this.now();
      await this.storage.putMediaIndex({
        key: task.key,
        entity: task.entity,
        entityId: task.entityId,
        photoClientId: task.photo.clientId,
        variant: task.variant,
        path: task.key,
        bytes: 0,
        mimeType: task.photo.mimeType,
        status: "failed",
        attempts: nextAttempts,
        nextRetryAt: new Date(nowMs + backoffMs).toISOString(),
        lastError: error instanceof Error ? error.message : "Download failed.",
        updatedAt: new Date(nowMs).toISOString(),
      });
      return false;
    }
  }

  public enqueue(tasks: CacheTask[]): void {
    for (const task of tasks) {
      if (this.pendingQueue.some((item) => item.key === task.key)) {
        continue;
      }
      this.pendingQueue.push(task);
    }

    // Strict priority: ALL w_480 thumbnails before ANY w_1600 full-screen image.
    this.pendingQueue.sort((a, b) => {
      const rank = (t: CacheTask) => (t.variant === "thumb_480" ? 0 : 1);
      return rank(a) - rank(b);
    });

    void this.drainQueue();
  }

  public async drainQueue(): Promise<void> {
    if (this.draining) {
      return;
    }
    this.draining = true;

    try {
      while (this.pendingQueue.length > 0 && this.network.isOnline()) {
        if (this.activeWorkers >= this.maxConcurrent) {
          await new Promise((resolve) => setTimeout(resolve, 25));
          continue;
        }

        const task = this.pendingQueue.shift();
        if (!task) {
          break;
        }

        this.activeWorkers += 1;
        void this.ensureCached(task).finally(() => {
          this.activeWorkers -= 1;
        });
      }

      while (this.activeWorkers > 0) {
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
    } finally {
      this.draining = false;
    }
  }

  // Scans local synced profile + posts and downloads ONLY genuinely missing versions.
  // Downloads w_480 first; downloads w_1600 in background ONLY on Wi-Fi / unmetered connections.
  public async runRepairSweep(
    profile: LocalProfile | null,
    posts: LocalPost[],
    options: { ignoreBackoff?: boolean } = {}
  ): Promise<{ missingThumbs: number; missingFulls: number; downloaded: number }> {
    await this.recoverInterruptedDownloads();

    if (!this.network.isOnline()) {
      return { missingThumbs: 0, missingFulls: 0, downloaded: 0 };
    }

    const allowFull = this.network.isUnmeteredWifi();
    const candidates: CacheTask[] = [];

    if (profile) {
      candidates.push(...this.buildAvatarTasks(profile, allowFull));
    }
    for (const post of posts) {
      candidates.push(...this.buildPostTasks(post, allowFull));
    }

    const missingThumbs: CacheTask[] = [];
    const missingFulls: CacheTask[] = [];

    for (const task of candidates) {
      if (await this.isVerifiedCached(task)) {
        continue;
      }
      if (task.variant === "thumb_480") {
        missingThumbs.push(task);
      } else {
        missingFulls.push(task);
      }
    }

    let downloaded = 0;
    const runBatch = async (batch: CacheTask[]) => {
      for (let i = 0; i < batch.length; i += this.maxConcurrent) {
        const chunk = batch.slice(i, i + this.maxConcurrent);
        const results = await Promise.all(
          chunk.map((task) =>
            this.ensureCached(task, { ignoreBackoff: options.ignoreBackoff })
          )
        );
        downloaded += results.filter(Boolean).length;
      }
    };

    // Priority order: ALL missing w_480 thumbnails first, THEN missing w_1600 on Wi-Fi only.
    await runBatch(missingThumbs);
    if (allowFull && this.network.isUnmeteredWifi()) {
      await runBatch(missingFulls);
    }

    return {
      missingThumbs: missingThumbs.length,
      missingFulls: missingFulls.length,
      downloaded,
    };
  }
}
