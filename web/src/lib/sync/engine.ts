import { createClientId, indexedDbStorage } from "@/lib/storage/indexeddb";
import type {
  CloudSyncSnapshot,
  LocalPost,
  LocalProfile,
  PhotoAsset,
  SyncQueueItem,
} from "@/types/mylog";
import { CloudApiError, cloudApi, uploadOriginalToCloudinary } from "./apiClient";
import {
  MediaCacheManager,
  avatarFullBlobKey,
  avatarOptimizedBlobKey,
  avatarOriginalBlobKey,
  defaultNetworkProbe,
  fullImageBlobKey,
  originalBlobKey,
  thumbnailBlobKey,
} from "./mediaCache";

export {
  avatarFullBlobKey,
  avatarOptimizedBlobKey,
  avatarOriginalBlobKey,
  fullImageBlobKey,
  originalBlobKey,
  thumbnailBlobKey,
};

export const mediaCacheManager = new MediaCacheManager(indexedDbStorage);

const LAST_SYNCED_META_KEY = "last_synced_at";
const BASE_BACKOFF_MS = 4000;
const MAX_BACKOFF_MS = 5 * 60 * 1000;
const DELTA_PULL_COOLDOWN_MS = 60 * 1000;

type Listener = () => void;

export class SyncEngine {
  private authenticated = false;
  private flushing = false;
  private retryTimer: number | null = null;
  private lastDeltaPullMs = 0;
  private readonly listeners = new Set<Listener>();
  private onUnauthorized: (() => void) | null = null;

  private snapshot: CloudSyncSnapshot = {
    state: "signed_out",
    pendingCount: 0,
    failedCount: 0,
    lastSyncedAt: null,
    lastError: null,
  };

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): CloudSyncSnapshot {
    return this.snapshot;
  }

  public setUnauthorizedHandler(handler: (() => void) | null): void {
    this.onUnauthorized = handler;
  }

  private emit(partial: Partial<CloudSyncSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.listeners) {
      listener();
    }
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private scheduleRetry(delayMs: number): void {
    if (typeof window === "undefined" || !this.authenticated) {
      return;
    }
    this.clearRetryTimer();
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = null;
      void this.flush({ pullDelta: false });
    }, delayMs);
  }

  public async refreshQueueCounts(): Promise<{ pending: number; failed: number }> {
    const items = await indexedDbStorage.listQueueItems();
    const pending = items.filter((item) => item.status !== "failed").length;
    const failed = items.filter((item) => item.status === "failed").length;
    const lastSyncedAt = await indexedDbStorage.getMeta(LAST_SYNCED_META_KEY);

    const nextState: CloudSyncSnapshot["state"] = !this.authenticated
      ? "signed_out"
      : typeof navigator !== "undefined" && !navigator.onLine
        ? "offline"
        : this.flushing
          ? "syncing"
          : failed > 0
            ? "error"
            : "idle";

    this.emit({
      state: nextState,
      pendingCount: pending,
      failedCount: failed,
      lastSyncedAt,
    });

    return { pending, failed };
  }

  public setAuthenticated(authenticated: boolean): void {
    const changed = this.authenticated !== authenticated;
    this.authenticated = authenticated;

    if (!authenticated) {
      this.clearRetryTimer();
      void this.refreshQueueCounts();
      return;
    }

    if (changed) {
      void this.flush({ pullDelta: true });
    } else {
      void this.refreshQueueCounts();
    }
  }

  public async enqueueProfileUpdate(profile: LocalProfile): Promise<void> {
    await indexedDbStorage.deleteQueueItemsForEntity("profile", "owner");
    const opId = createClientId("op");
    const now = new Date().toISOString();
    await indexedDbStorage.putQueueItem({
      opId,
      entity: "profile",
      entityId: "owner",
      action: "update",
      payload: {
        name: profile.name,
        bio: profile.bio,
        avatarClearedPending: profile.avatarClearedPending,
        avatarPendingBlobKey: profile.avatarPendingBlobKey,
      },
      attempts: 0,
      nextRetryAt: now,
      createdAt: now,
      status: "pending",
      lastError: null,
    });

    await this.refreshQueueCounts();
    if (this.authenticated) {
      void this.flush({ pullDelta: false });
    }
  }

  public async enqueuePostCreate(post: LocalPost): Promise<void> {
    const opId = createClientId("op");
    const now = new Date().toISOString();
    await indexedDbStorage.putQueueItem({
      opId,
      entity: "post",
      entityId: post.clientId,
      action: "upsert",
      payload: { clientId: post.clientId },
      attempts: 0,
      nextRetryAt: now,
      createdAt: now,
      status: "pending",
      lastError: null,
    });

    await this.refreshQueueCounts();
    if (this.authenticated) {
      void this.flush({ pullDelta: false });
    }
  }

  public async enqueuePostCaptionEdit(clientId: string, caption: string): Promise<void> {
    const items = await indexedDbStorage.listQueueItems();
    const hasPendingCreate = items.some(
      (item) => item.entity === "post" && item.entityId === clientId && item.action === "upsert"
    );

    if (hasPendingCreate) {
      await this.refreshQueueCounts();
      if (this.authenticated) {
        void this.flush({ pullDelta: false });
      }
      return;
    }

    for (const item of items) {
      if (item.entity === "post" && item.entityId === clientId && item.action === "update") {
        await indexedDbStorage.deleteQueueItem(item.opId);
      }
    }

    const opId = createClientId("op");
    const now = new Date().toISOString();
    await indexedDbStorage.putQueueItem({
      opId,
      entity: "post",
      entityId: clientId,
      action: "update",
      payload: { caption },
      attempts: 0,
      nextRetryAt: now,
      createdAt: now,
      status: "pending",
      lastError: null,
    });

    await this.refreshQueueCounts();
    if (this.authenticated) {
      void this.flush({ pullDelta: false });
    }
  }

  public async enqueuePostDelete(post: LocalPost): Promise<void> {
    const items = await indexedDbStorage.listQueueItems();
    const wasOnlyLocal =
      post.syncStatus === "local" ||
      (post.syncStatus !== "synced" &&
        items.some(
          (item) =>
            item.entity === "post" &&
            item.entityId === post.clientId &&
            item.action === "upsert" &&
            item.status !== "syncing"
        ));

    await indexedDbStorage.deleteQueueItemsForEntity("post", post.clientId);
    await indexedDbStorage.deleteMediaBlobsByPrefix(`post:${post.clientId}:`);
    await indexedDbStorage.deleteMediaIndexByPrefix(`post:${post.clientId}:`);

    if (wasOnlyLocal && post.photos.every((photo) => !photo.originalUrl)) {
      await indexedDbStorage.deletePostRecord(post.clientId);
      await this.refreshQueueCounts();
      return;
    }

    const now = new Date().toISOString();
    await indexedDbStorage.savePost({
      ...post,
      deletedAt: now,
      syncStatus: "pending",
      lastError: null,
      updatedAt: now,
    });

    await indexedDbStorage.putQueueItem({
      opId: createClientId("op"),
      entity: "post",
      entityId: post.clientId,
      action: "delete",
      payload: { clientId: post.clientId },
      attempts: 0,
      nextRetryAt: now,
      createdAt: now,
      status: "pending",
      lastError: null,
    });

    await this.refreshQueueCounts();
    if (this.authenticated) {
      void this.flush({ pullDelta: false });
    }
  }

  private async cacheUploadedPostAndMaybeEvictOriginals(post: LocalPost): Promise<void> {
    const allowFull = defaultNetworkProbe.isUnmeteredWifi();

    for (const photo of post.photos) {
      const thumbTask = {
        key: thumbnailBlobKey(post.clientId, photo.clientId),
        entity: "post" as const,
        entityId: post.clientId,
        photo,
        variant: "thumb_480" as const,
        maxWidth: 480,
      };
      const thumbOk = await mediaCacheManager.ensureCached(thumbTask, { ignoreBackoff: true });

      let fullOk = true;
      if (allowFull) {
        const fullTask = {
          key: fullImageBlobKey(post.clientId, photo.clientId),
          entity: "post" as const,
          entityId: post.clientId,
          photo,
          variant: "full_1600" as const,
          maxWidth: 1600,
        };
        fullOk = await mediaCacheManager.ensureCached(fullTask, { ignoreBackoff: true });
      }

      // Only evict the local original once the required cached display versions are verified on disk.
      if (thumbOk && fullOk) {
        const origKey = originalBlobKey(post.clientId, photo.clientId);
        await indexedDbStorage.deleteMediaBlob(origKey);
        await indexedDbStorage.deleteMediaIndex(origKey);
      }
    }
  }

  private async processQueueItem(item: SyncQueueItem): Promise<void> {
    if (item.entity === "profile" && item.action === "update") {
      const profile = await indexedDbStorage.getProfile();
      if (!profile) {
        return;
      }

      let avatarToSend: PhotoAsset | null | undefined = undefined;

      if (profile.avatarClearedPending) {
        avatarToSend = null;
      } else if (profile.avatarPendingBlobKey) {
        const blobRecord = await indexedDbStorage.getMediaBlob(profile.avatarPendingBlobKey);
        if (blobRecord) {
          const photoClientId =
            profile.avatar?.clientId ?? createClientId("avatar");
          const { upload } = await cloudApi.signUpload({
            scope: "avatar",
            photoClientId,
          });
          const uploadedAsset = await uploadOriginalToCloudinary(upload, blobRecord.blob, {
            clientId: photoClientId,
            originalFilename: blobRecord.originalFilename,
            mimeType: blobRecord.mimeType,
            width: profile.avatar?.width || 1,
            height: profile.avatar?.height || 1,
          });
          avatarToSend = uploadedAsset;
        }
      }

      const { profile: remote } = await cloudApi.updateProfile({
        opId: item.opId,
        name: profile.name,
        bio: profile.bio,
        ...(avatarToSend !== undefined ? { avatar: avatarToSend } : {}),
      });

      const nextProfile: LocalProfile = {
        ...profile,
        name: remote.name,
        bio: remote.bio,
        avatar: remote.avatar,
        avatarPendingBlobKey: null,
        avatarClearedPending: false,
        syncStatus: "synced",
        lastError: null,
        updatedAt: remote.updatedAt,
        version: remote.version,
      };
      await indexedDbStorage.saveProfile(nextProfile);

      if (remote.avatar) {
        const avatarTasks = mediaCacheManager.buildAvatarTasks(
          nextProfile,
          defaultNetworkProbe.isUnmeteredWifi()
        );
        let allRequiredOk = true;
        for (const task of avatarTasks) {
          const ok = await mediaCacheManager.ensureCached(task, { ignoreBackoff: true });
          if (!ok) {
            allRequiredOk = false;
          }
        }
        if (allRequiredOk && profile.avatarPendingBlobKey) {
          await indexedDbStorage.deleteMediaBlob(profile.avatarPendingBlobKey);
          await indexedDbStorage.deleteMediaIndex(profile.avatarPendingBlobKey);
        }
      } else if (profile.avatarPendingBlobKey) {
        await indexedDbStorage.deleteMediaBlob(profile.avatarPendingBlobKey);
        await indexedDbStorage.deleteMediaIndex(profile.avatarPendingBlobKey);
      }
      return;
    }

    if (item.entity === "post" && item.action === "upsert") {
      const post = await indexedDbStorage.getPost(item.entityId);
      if (!post || post.deletedAt) {
        return;
      }

      await indexedDbStorage.savePost({
        ...post,
        syncStatus: "syncing",
        lastError: null,
      });

      const uploadedPhotos: PhotoAsset[] = [];
      for (const photo of post.photos) {
        if (photo.originalUrl && photo.cloudinaryPublicId) {
          uploadedPhotos.push(photo);
          continue;
        }

        const origKey = originalBlobKey(post.clientId, photo.clientId);
        const origRecord = await indexedDbStorage.getMediaBlob(origKey);
        if (!origRecord) {
          throw new Error("Local original image is missing before upload completed.");
        }

        const { upload } = await cloudApi.signUpload({
          scope: "post",
          postClientId: post.clientId,
          photoClientId: photo.clientId,
        });
        const uploadedAsset = await uploadOriginalToCloudinary(upload, origRecord.blob, {
          clientId: photo.clientId,
          originalFilename: photo.originalFilename,
          mimeType: photo.mimeType,
          width: photo.width,
          height: photo.height,
        });
        uploadedPhotos.push(uploadedAsset);
      }

      const latestLocal = await indexedDbStorage.getPost(post.clientId);
      if (!latestLocal || latestLocal.deletedAt) {
        await cloudApi.deletePost(post.clientId, createClientId("op"));
        return;
      }

      const { post: remote } = await cloudApi.upsertPost({
        opId: item.opId,
        clientId: latestLocal.clientId,
        caption: latestLocal.caption,
        originalUploadDate: latestLocal.originalUploadDate,
        photos: uploadedPhotos,
      });

      const syncedPost: LocalPost = {
        clientId: remote.clientId,
        caption: remote.caption,
        originalUploadDate: remote.originalUploadDate,
        photos: remote.photos,
        deletedAt: remote.deletedAt,
        syncStatus: "synced",
        lastError: null,
        updatedAt: remote.updatedAt,
        version: remote.version,
      };
      await indexedDbStorage.savePost(syncedPost);

      // Cache w_480 (and w_1600 on Wi-Fi) BEFORE evicting the temporary local original blob.
      void this.cacheUploadedPostAndMaybeEvictOriginals(syncedPost);
      return;
    }

    if (item.entity === "post" && item.action === "update") {
      const post = await indexedDbStorage.getPost(item.entityId);
      if (!post || post.deletedAt) {
        return;
      }
      const { post: remote } = await cloudApi.updatePostCaption(post.clientId, {
        opId: item.opId,
        caption: post.caption,
      });
      await indexedDbStorage.savePost({
        ...post,
        caption: remote.caption,
        syncStatus: "synced",
        lastError: null,
        updatedAt: remote.updatedAt,
        version: remote.version,
      });
      return;
    }

    if (item.entity === "post" && item.action === "delete") {
      await cloudApi.deletePost(item.entityId, item.opId);
      await indexedDbStorage.deletePostRecord(item.entityId);
      await indexedDbStorage.deleteMediaBlobsByPrefix(`post:${item.entityId}:`);
      await indexedDbStorage.deleteMediaIndexByPrefix(`post:${item.entityId}:`);
    }
  }

  private async pullRemoteDelta(force: boolean): Promise<void> {
    const nowMs = Date.now();
    if (!force && nowMs - this.lastDeltaPullMs < DELTA_PULL_COOLDOWN_MS) {
      return;
    }

    const rawSince = await indexedDbStorage.getMeta(LAST_SYNCED_META_KEY);
    const since = rawSince ? rawSince : null;
    const delta = await cloudApi.pullSyncDelta(since);
    this.lastDeltaPullMs = nowMs;

    const queueItems = await indexedDbStorage.listQueueItems();
    const pendingProfile = queueItems.some((item) => item.entity === "profile");
    const pendingPostIds = new Set(
      queueItems.filter((item) => item.entity === "post").map((item) => item.entityId)
    );

    if (!pendingProfile) {
      const localProfile = await indexedDbStorage.getProfile();
      const shouldHydrateProfile =
        !localProfile ||
        new Date(delta.profile.updatedAt).getTime() >=
          new Date(localProfile.updatedAt).getTime();

      if (shouldHydrateProfile) {
        await indexedDbStorage.saveProfile({
          id: "owner",
          name: delta.profile.name,
          bio: delta.profile.bio,
          avatar: delta.profile.avatar,
          avatarPendingBlobKey: null,
          avatarClearedPending: false,
          syncStatus: "synced",
          lastError: null,
          updatedAt: delta.profile.updatedAt,
          version: delta.profile.version,
        });
      }
    }

    for (const remotePost of delta.posts) {
      if (pendingPostIds.has(remotePost.clientId)) {
        continue;
      }

      if (remotePost.deletedAt) {
        await indexedDbStorage.deletePostRecord(remotePost.clientId);
        await indexedDbStorage.deleteMediaBlobsByPrefix(`post:${remotePost.clientId}:`);
        await indexedDbStorage.deleteMediaIndexByPrefix(`post:${remotePost.clientId}:`);
        continue;
      }

      await indexedDbStorage.savePost({
        clientId: remotePost.clientId,
        caption: remotePost.caption,
        originalUploadDate: remotePost.originalUploadDate,
        photos: remotePost.photos,
        deletedAt: null,
        syncStatus: "synced",
        lastError: null,
        updatedAt: remotePost.updatedAt,
        version: remotePost.version,
      });
    }

    await indexedDbStorage.setMeta(LAST_SYNCED_META_KEY, delta.serverTime);

    // Run idempotent repair sweep across ALL local synced profile + posts:
    // - Skips already-cached avatar & post image versions (fixes duplicate avatar download gap!)
    // - Restores missing w_480 thumbnails first
    // - Restores missing w_1600 full-screen images in background on Wi-Fi only
    const [latestProfile, latestPosts] = await Promise.all([
      indexedDbStorage.getProfile(),
      indexedDbStorage.listPosts(),
    ]);
    void mediaCacheManager.runRepairSweep(latestProfile, latestPosts);
  }

  public async retryAllNow(): Promise<void> {
    if (!this.authenticated) {
      await this.refreshQueueCounts();
      return;
    }
    const items = await indexedDbStorage.listQueueItems();
    const now = new Date().toISOString();
    for (const item of items) {
      if (item.attempts > 0 || item.status === "failed") {
        await indexedDbStorage.putQueueItem({
          ...item,
          status: "pending",
          nextRetryAt: now,
          lastError: null,
        });
      }
    }
    await this.flush({ pullDelta: true, forceDelta: true, ignoreBackoff: true });
  }

  public async clearSyncedCacheOnly(): Promise<void> {
    const queue = await indexedDbStorage.listQueueItems();
    if (queue.length > 0) {
      // Never wipe local data while unsynced operations remain in the outbox.
      return;
    }
    const [profile, posts] = await Promise.all([
      indexedDbStorage.getProfile(),
      indexedDbStorage.listPosts(),
    ]);
    if (profile?.avatarPendingBlobKey) {
      return;
    }
    await indexedDbStorage.deleteMediaBlobsByPrefix("avatar:");
    await indexedDbStorage.deleteMediaIndexByPrefix("avatar:");
    for (const post of posts) {
      await indexedDbStorage.deletePostRecord(post.clientId);
      await indexedDbStorage.deleteMediaBlobsByPrefix(`post:${post.clientId}:`);
      await indexedDbStorage.deleteMediaIndexByPrefix(`post:${post.clientId}:`);
    }
    if (profile) {
      await indexedDbStorage.saveProfile({
        id: "owner",
        name: "My Archive",
        bio: "",
        avatar: null,
        avatarPendingBlobKey: null,
        avatarClearedPending: false,
        syncStatus: "local",
        lastError: null,
        updatedAt: new Date(0).toISOString(),
        version: 0,
      });
    }
    await indexedDbStorage.setMeta(LAST_SYNCED_META_KEY, "");
    this.lastDeltaPullMs = 0;
    await this.refreshQueueCounts();
  }

  public async flush(
    options: { pullDelta?: boolean; forceDelta?: boolean; ignoreBackoff?: boolean } = {}
  ): Promise<void> {
    if (!this.authenticated) {
      await this.refreshQueueCounts();
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await this.refreshQueueCounts();
      return;
    }

    if (this.flushing) {
      return;
    }

    const execute = async () => {
      this.flushing = true;
      this.emit({ state: "syncing", lastError: null });

      let shortestRetryMs: number | null = null;
      let sawError: string | null = null;

      try {
        await mediaCacheManager.recoverInterruptedDownloads();

        const items = await indexedDbStorage.listQueueItems();
        const now = Date.now();

        for (const item of items) {
          if (!this.authenticated) {
            break;
          }

          const nextRetryMs = new Date(item.nextRetryAt).getTime();
          if (!options.ignoreBackoff && item.attempts > 0 && nextRetryMs > now) {
            const waitMs = nextRetryMs - now;
            shortestRetryMs =
              shortestRetryMs === null ? waitMs : Math.min(shortestRetryMs, waitMs);
            continue;
          }

          await indexedDbStorage.putQueueItem({ ...item, status: "syncing" });

          try {
            await this.processQueueItem(item);
            await indexedDbStorage.deleteQueueItem(item.opId);
          } catch (error) {
            if (error instanceof CloudApiError && error.status === 401) {
              await indexedDbStorage.putQueueItem({
                ...item,
                status: "pending",
                lastError: "Session expired. Sign in again to resume sync.",
              });
              this.authenticated = false;
              this.onUnauthorized?.();
              return;
            }

            const message =
              error instanceof Error ? error.message : "Synchronization failed.";
            const attempts = item.attempts + 1;
            const backoffMs = Math.min(
              BASE_BACKOFF_MS * 2 ** (attempts - 1),
              MAX_BACKOFF_MS
            );
            shortestRetryMs =
              shortestRetryMs === null ? backoffMs : Math.min(shortestRetryMs, backoffMs);
            sawError = message;

            await indexedDbStorage.putQueueItem({
              ...item,
              attempts,
              nextRetryAt: new Date(Date.now() + backoffMs).toISOString(),
              status: "failed",
              lastError: message,
            });

            if (item.entity === "post") {
              const localPost = await indexedDbStorage.getPost(item.entityId);
              if (localPost) {
                await indexedDbStorage.savePost({
                  ...localPost,
                  syncStatus: "failed",
                  lastError: message,
                });
              }
            } else {
              const localProfile = await indexedDbStorage.getProfile();
              if (localProfile) {
                await indexedDbStorage.saveProfile({
                  ...localProfile,
                  syncStatus: "failed",
                  lastError: message,
                });
              }
            }
          }
        }

        if (this.authenticated && (options.pullDelta || options.forceDelta)) {
          try {
            await this.pullRemoteDelta(Boolean(options.forceDelta));
          } catch (error) {
            if (error instanceof CloudApiError && error.status === 401) {
              this.authenticated = false;
              this.onUnauthorized?.();
              return;
            }
            sawError =
              error instanceof Error ? error.message : "Could not refresh cloud updates.";
          }
        }
      } finally {
        this.flushing = false;
        this.emit({ lastError: sawError });
        await this.refreshQueueCounts();
        if (shortestRetryMs !== null && this.authenticated) {
          this.scheduleRetry(shortestRetryMs);
        }
      }
    };

    if (typeof navigator !== "undefined" && navigator.locks?.request) {
      await navigator.locks.request("mylog-sync-flush", { ifAvailable: true }, async (lock) => {
        if (!lock) {
          return;
        }
        await execute();
      });
      return;
    }

    await execute();
  }
}

export const syncEngine = new SyncEngine();
