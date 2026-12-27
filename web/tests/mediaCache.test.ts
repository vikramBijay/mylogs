import assert from "node:assert/strict";
import { test } from "node:test";
import type { LocalStorageAdapter } from "../src/lib/storage/types";
import {
  MediaCacheManager,
  avatarOptimizedBlobKey,
  fullImageBlobKey,
  thumbnailBlobKey,
} from "../src/lib/sync/mediaCache";
import type {
  DeepWorkTimerState,
  LocalPost,
  LocalProfile,
  MediaBlobRecord,
  MediaIndexRecord,
  PhotoAsset,
  SyncQueueItem,
} from "../src/types/mylog";

function createInMemoryAdapter(): LocalStorageAdapter {
  let profile: LocalProfile | null = null;
  const posts = new Map<string, LocalPost>();
  const blobs = new Map<string, MediaBlobRecord>();
  const index = new Map<string, MediaIndexRecord>();
  const queue = new Map<string, SyncQueueItem>();
  const meta = new Map<string, string>();
  let timer: DeepWorkTimerState | null = null;

  return {
    async getProfile() {
      return profile ? { ...profile } : null;
    },
    async saveProfile(next) {
      profile = { ...next };
    },
    async listPosts() {
      return [...posts.values()].filter((p) => !p.deletedAt);
    },
    async getPost(clientId) {
      const found = posts.get(clientId);
      return found ? { ...found } : null;
    },
    async savePost(post) {
      posts.set(post.clientId, { ...post });
    },
    async deletePostRecord(clientId) {
      posts.delete(clientId);
    },
    async putMediaBlob(record) {
      blobs.set(record.key, record);
    },
    async getMediaBlob(key) {
      return blobs.get(key) ?? null;
    },
    async hasVerifiedMedia(key) {
      const record = blobs.get(key);
      if (!record || record.blob.size <= 0) {
        return { exists: false, bytes: 0, mimeType: "" };
      }
      return {
        exists: true,
        bytes: record.blob.size,
        mimeType: record.mimeType || record.blob.type || "image/webp",
      };
    },
    async deleteMediaBlob(key) {
      blobs.delete(key);
    },
    async deleteMediaBlobsByPrefix(prefix) {
      for (const key of [...blobs.keys()]) {
        if (key.startsWith(prefix)) blobs.delete(key);
      }
    },
    async getMediaIndex(key) {
      const row = index.get(key);
      return row ? { ...row } : null;
    },
    async listMediaIndex() {
      return [...index.values()].map((row) => ({ ...row }));
    },
    async putMediaIndex(record) {
      index.set(record.key, { ...record });
    },
    async deleteMediaIndex(key) {
      index.delete(key);
    },
    async deleteMediaIndexByPrefix(prefix) {
      for (const key of [...index.keys()]) {
        if (key.startsWith(prefix)) index.delete(key);
      }
    },
    async listQueueItems() {
      return [...queue.values()];
    },
    async putQueueItem(item) {
      queue.set(item.opId, { ...item });
    },
    async deleteQueueItem(opId) {
      queue.delete(opId);
    },
    async deleteQueueItemsForEntity(entity, entityId) {
      for (const [id, item] of [...queue.entries()]) {
        if (item.entity === entity && item.entityId === entityId) queue.delete(id);
      }
    },
    async getMeta(key) {
      return meta.get(key) ?? null;
    },
    async setMeta(key, value) {
      meta.set(key, value);
    },
    async getTimerState() {
      return timer ? { ...timer } : null;
    },
    async saveTimerState(state) {
      timer = { ...state };
    },
  };
}

function makePhoto(id: string): PhotoAsset {
  return {
    clientId: id,
    cloudinaryPublicId: `mylog/posts/${id}/${id}`,
    originalUrl: `https://res.cloudinary.com/demo/image/upload/v1/mylog/posts/${id}/${id}.jpg`,
    format: "jpg",
    mimeType: "image/jpeg",
    bytes: 3_000_000,
    width: 4000,
    height: 3000,
    originalFilename: `${id}.jpg`,
  };
}

function makePost(postId: string, photoId: string): LocalPost {
  return {
    clientId: postId,
    caption: `Memory ${postId}`,
    originalUploadDate: "2026-12-27T10:00:00.000Z",
    photos: [makePhoto(photoId)],
    deletedAt: null,
    syncStatus: "synced",
    lastError: null,
    updatedAt: "2026-12-27T10:00:00.000Z",
    version: 1,
  };
}

function makeProfile(avatarId: string): LocalProfile {
  return {
    id: "owner",
    name: "Owner",
    bio: "Quiet ocean",
    avatar: {
      ...makePhoto(avatarId),
      cloudinaryPublicId: `mylog/profile/${avatarId}`,
      originalUrl: `https://res.cloudinary.com/demo/image/upload/v1/mylog/profile/${avatarId}.jpg`,
    },
    avatarPendingBlobKey: null,
    avatarClearedPending: false,
    syncStatus: "synced",
    lastError: null,
    updatedAt: "2026-12-27T10:00:00.000Z",
    version: 1,
  };
}

function imageResponse(label: string): Response {
  const bytes = new Uint8Array(Buffer.from(`fake-webp-${label}`));
  return new Response(bytes, {
    status: 200,
    headers: { "content-type": "image/webp" },
  });
}

test("duplicate-download prevention: skips cached avatar & post images, backfills v1 blobs, and dedupes concurrent calls", async () => {
  const storage = createInMemoryAdapter();
  const fetchedUrls: string[] = [];

  const fetchMock: typeof fetch = async (input) => {
    const url = String(input);
    fetchedUrls.push(url);
    await new Promise((resolve) => setTimeout(resolve, 15));
    return imageResponse(url);
  };

  const manager = new MediaCacheManager(storage, {
    fetchImpl: fetchMock,
    network: { isOnline: () => true, isUnmeteredWifi: () => true },
  });

  const profile = makeProfile("av1");
  const post = makePost("post1", "ph1");

  // Simulate a v1-upgraded avatar blob present without a media_index row
  await storage.putMediaBlob({
    key: avatarOptimizedBlobKey("av1"),
    kind: "avatar_optimized",
    blob: new Blob(["existing-avatar"], { type: "image/webp" }),
    mimeType: "image/webp",
    originalFilename: "av1.jpg",
    updatedAt: "2026-12-27T09:00:00.000Z",
  });

  // First sweep caches missing post w_480, post w_1600, avatar w_1600 — SKIPS existing avatar w_480!
  const first = await manager.runRepairSweep(profile, [post]);
  assert.equal(first.missingThumbs, 1);
  assert.equal(first.missingFulls, 2);
  assert.equal(fetchedUrls.length, 3);
  assert.equal(
    fetchedUrls.some((url) => url.includes("/av1.jpg") && url.includes("w_480")),
    false,
    "Avatar w_480 must NOT be re-downloaded when already cached"
  );

  // Backfilled avatar w_480 index record now exists
  const avIndex = await storage.getMediaIndex(avatarOptimizedBlobKey("av1"));
  assert.equal(avIndex?.status, "cached");

  // Second sweep downloads ZERO files
  fetchedUrls.length = 0;
  const second = await manager.runRepairSweep(profile, [post]);
  assert.equal(second.downloaded, 0);
  assert.equal(fetchedUrls.length, 0);

  // Concurrent on-demand calls for a brand-new missing key trigger ONLY 1 network fetch
  const post2 = makePost("post2", "ph2");
  const task = manager.buildPostTasks(post2, true).find((t) => t.variant === "full_1600")!;
  const [a, b, c] = await Promise.all([
    manager.ensureCached(task, { onDemand: true }),
    manager.ensureCached(task, { onDemand: true }),
    manager.ensureCached(task, { onDemand: true }),
  ]);
  assert.equal(a && b && c, true);
  assert.equal(fetchedUrls.length, 1);
});

test("offline viewing & Wi-Fi gating: offline triggers 0 fetches; cellular caches w_480 only unless on-demand", async () => {
  const storage = createInMemoryAdapter();
  const fetchedUrls: string[] = [];
  let online = false;
  let wifi = false;

  const manager = new MediaCacheManager(storage, {
    fetchImpl: async (input) => {
      const url = String(input);
      fetchedUrls.push(url);
      return imageResponse(url);
    },
    network: { isOnline: () => online, isUnmeteredWifi: () => wifi },
  });

  const post = makePost("post_cell", "ph_cell");

  // Offline: zero fetches
  const offRes = await manager.runRepairSweep(null, [post]);
  assert.equal(offRes.downloaded, 0);
  assert.equal(fetchedUrls.length, 0);

  // Cellular: caches w_480 only, skips background w_1600
  online = true;
  wifi = false;
  const cellRes = await manager.runRepairSweep(null, [post]);
  assert.equal(cellRes.downloaded, 1);
  assert.equal(fetchedUrls.length, 1);
  assert.match(fetchedUrls[0] ?? "", /w_480/);
  assert.equal(
    (await storage.hasVerifiedMedia(fullImageBlobKey("post_cell", "ph_cell"))).exists,
    false
  );

  // On-demand open on cellular fetches & caches w_1600 ONCE
  const fullTask = manager
    .buildPostTasks(post, true)
    .find((t) => t.variant === "full_1600")!;
  const ok1 = await manager.ensureCached(fullTask, { onDemand: true });
  const ok2 = await manager.ensureCached(fullTask, { onDemand: true });
  assert.equal(ok1 && ok2, true);
  assert.equal(fetchedUrls.length, 2);
  assert.match(fetchedUrls[1] ?? "", /w_1600/);
});

test("interrupted downloads & retry safety: rejects 500/empty/non-image, resets stuck downloading rows, honors backoff", async () => {
  const storage = createInMemoryAdapter();
  let nowMs = 1_000_000;
  let mode: "500" | "empty" | "html" | "ok" = "500";
  let calls = 0;

  const manager = new MediaCacheManager(storage, {
    now: () => nowMs,
    baseBackoffMs: 4000,
    fetchImpl: async () => {
      calls += 1;
      if (mode === "500") return new Response("boom", { status: 500 });
      if (mode === "empty") {
        return new Response(new Uint8Array(0), {
          status: 200,
          headers: { "content-type": "image/webp" },
        });
      }
      if (mode === "html") {
        return new Response("<html>error</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      }
      return imageResponse("ok");
    },
    network: { isOnline: () => true, isUnmeteredWifi: () => true },
  });

  const post = makePost("post_err", "ph_err");
  const thumbTask = manager
    .buildPostTasks(post, false)
    .find((t) => t.variant === "thumb_480")!;

  // 500 failure
  assert.equal(await manager.ensureCached(thumbTask), false);
  assert.equal((await storage.getMediaIndex(thumbTask.key))?.status, "failed");
  assert.equal((await storage.hasVerifiedMedia(thumbTask.key)).exists, false);

  // Respects backoff window (no immediate retry spam)
  mode = "empty";
  assert.equal(await manager.ensureCached(thumbTask), false);
  assert.equal(calls, 1);

  // After backoff expires, rejects empty 0-byte blob cleanly
  nowMs += 5000;
  assert.equal(await manager.ensureCached(thumbTask), false);
  assert.equal((await storage.hasVerifiedMedia(thumbTask.key)).exists, false);

  // Rejects non-image MIME type cleanly
  nowMs += 10000;
  mode = "html";
  assert.equal(await manager.ensureCached(thumbTask), false);
  assert.equal((await storage.hasVerifiedMedia(thumbTask.key)).exists, false);

  // Simulate crash leaving a stuck "downloading" row
  await storage.putMediaIndex({
    ...(await storage.getMediaIndex(thumbTask.key))!,
    status: "downloading",
  });
  const recovered = await manager.recoverInterruptedDownloads();
  assert.equal(recovered, 1);
  assert.equal((await storage.getMediaIndex(thumbTask.key))?.status, "missing");

  // Retry succeeds cleanly once healthy
  mode = "ok";
  assert.equal(await manager.ensureCached(thumbTask, { ignoreBackoff: true }), true);
  assert.equal((await storage.getMediaIndex(thumbTask.key))?.status, "cached");
  assert.equal((await storage.hasVerifiedMedia(thumbTask.key)).exists, true);
});

test("cache repair & reinstall simulation: restores only missing files and downloads w_480 before w_1600", async () => {
  const storage = createInMemoryAdapter();
  const order: string[] = [];

  const manager = new MediaCacheManager(storage, {
    maxConcurrent: 1,
    fetchImpl: async (input) => {
      const url = String(input);
      order.push(url);
      return imageResponse(url);
    },
    network: { isOnline: () => true, isUnmeteredWifi: () => true },
  });

  // Simulate fresh reinstall: empty storage + last_synced_at = null + 2 posts + avatar restored from MongoDB
  const profile = makeProfile("av_reinstall");
  const posts = [makePost("post_a", "ph_a"), makePost("post_b", "ph_b")];
  await storage.saveProfile(profile);
  for (const post of posts) {
    await storage.savePost(post);
  }

  // Reinstall restore sweep on Wi-Fi
  const res = await manager.runRepairSweep(profile, posts);
  assert.equal(res.missingThumbs, 3); // avatar + post_a + post_b
  assert.equal(res.missingFulls, 3);
  assert.equal(res.downloaded, 6);

  // Verify strict priority: ALL w_480 downloaded BEFORE ANY w_1600
  const firstThree = order.slice(0, 3);
  const lastThree = order.slice(3, 6);
  assert.equal(firstThree.every((u) => u.includes("w_480")), true);
  assert.equal(lastThree.every((u) => u.includes("w_1600")), true);

  // Simulate partial local eviction: delete ONLY post_a's w_480 blob (keep stale index row)
  await storage.deleteMediaBlob(thumbnailBlobKey("post_a", "ph_a"));
  order.length = 0;

  const repair = await manager.runRepairSweep(profile, posts);
  assert.equal(repair.missingThumbs, 1);
  assert.equal(repair.missingFulls, 0);
  assert.equal(repair.downloaded, 1);
  assert.equal(order.length, 1);
  assert.match(order[0] ?? "", /ph_a.*w_480|w_480.*ph_a/);

  // Re-verify zero duplicate records in storage
  assert.equal((await storage.listPosts()).length, 2);
});
