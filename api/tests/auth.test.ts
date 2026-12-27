import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import bcrypt from "bcryptjs";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config/env.js";
import type { SessionRecord, SessionRepository } from "../src/services/authService.js";
import type {
  LoginAttemptRepository,
  RateLimitState,
} from "../src/services/loginRateLimiter.js";
import type { PostRecord, PostRepository } from "../src/services/postService.js";
import type { ProfileRecord, ProfileRepository } from "../src/services/profileService.js";

// Test-only fixture values (not real owner credentials).
const TEST_OWNER_EMAIL = "owner@example.test";
const TEST_OWNER_PASSWORD = "TestOnly-Strong-Passphrase-9842!";
const TEST_ORIGIN = "http://localhost:3000";

function createInMemorySessionRepo(): SessionRepository & { size: () => number } {
  const map = new Map<string, SessionRecord>();
  return {
    async create(record) {
      map.set(record.tokenHash, { ...record });
    },
    async findActiveByTokenHash(tokenHash, now) {
      const record = map.get(tokenHash);
      if (!record || record.expiresAt.getTime() <= now.getTime()) {
        return null;
      }
      return { ...record };
    },
    async touch(tokenHash, lastUsedAt, expiresAt) {
      const existing = map.get(tokenHash);
      if (existing) {
        map.set(tokenHash, { ...existing, lastUsedAt, expiresAt });
      }
    },
    async deleteByTokenHash(tokenHash) {
      map.delete(tokenHash);
    },
    size() {
      return map.size;
    },
  };
}

function createInMemoryAttemptRepo(): LoginAttemptRepository {
  const map = new Map<string, RateLimitState>();
  return {
    async findByKey(key) {
      const state = map.get(key);
      return state ? { ...state } : null;
    },
    async save(state) {
      map.set(state.key, { ...state });
    },
    async deleteByKey(key) {
      map.delete(key);
    },
  };
}

function extractCookieHeader(setCookie: string | null): string {
  assert.ok(setCookie, "Expected Set-Cookie header");
  return setCookie.split(";")[0] ?? "";
}

function createInMemoryProfileRepo(): ProfileRepository {
  let profile: ProfileRecord = {
    name: "My Archive",
    bio: "",
    avatar: null,
    version: 1,
    updatedAt: new Date(0).toISOString(),
  };
  const receipts = new Set<string>();
  return {
    async get() {
      return { ...profile };
    },
    async update(patch) {
      profile = {
        ...profile,
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.bio !== undefined ? { bio: patch.bio } : {}),
        ...(patch.avatar !== undefined ? { avatar: patch.avatar } : {}),
        version: profile.version + 1,
        updatedAt: new Date().toISOString(),
      };
      return { ...profile };
    },
    async hasReceipt(opId) {
      return receipts.has(opId);
    },
    async saveReceipt(opId) {
      receipts.add(opId);
    },
  };
}

function createInMemoryPostRepo(): PostRepository {
  const posts = new Map<string, PostRecord>();
  const receipts = new Set<string>();
  return {
    async listActive() {
      return [...posts.values()]
        .filter((p) => p.deletedAt === null)
        .sort((a, b) => b.originalUploadDate.localeCompare(a.originalUploadDate));
    },
    async listUpdatedSince(since) {
      return [...posts.values()].filter(
        (p) => !since || new Date(p.updatedAt).getTime() >= since.getTime()
      );
    },
    async findByClientId(clientId) {
      const found = posts.get(clientId);
      return found ? { ...found } : null;
    },
    async upsert(input) {
      const existing = posts.get(input.clientId);
      if (existing?.deletedAt) {
        return { ...existing };
      }
      const next: PostRecord = {
        clientId: input.clientId,
        caption: input.caption,
        originalUploadDate: existing
          ? existing.originalUploadDate
          : input.originalUploadDate.toISOString(),
        photos: input.photos,
        deletedAt: null,
        version: (existing?.version ?? 0) + 1,
        updatedAt: new Date().toISOString(),
      };
      posts.set(input.clientId, next);
      return { ...next };
    },
    async updateCaption(clientId, caption) {
      const existing = posts.get(clientId);
      if (!existing || existing.deletedAt) {
        return null;
      }
      const next: PostRecord = {
        ...existing,
        caption,
        version: existing.version + 1,
        updatedAt: new Date().toISOString(),
      };
      posts.set(clientId, next);
      return { ...next };
    },
    async markDeleted(clientId, deletedAt) {
      const existing = posts.get(clientId);
      if (!existing) return null;
      if (existing.deletedAt) return { ...existing };
      const next: PostRecord = {
        ...existing,
        deletedAt: deletedAt.toISOString(),
        version: existing.version + 1,
        updatedAt: new Date().toISOString(),
      };
      posts.set(clientId, next);
      return { ...next };
    },
    async hasReceipt(opId) {
      return receipts.has(opId);
    },
    async saveReceipt(opId) {
      receipts.add(opId);
    },
  };
}

let server: ReturnType<ReturnType<typeof createApp>["listen"]>;
let baseUrl: string;
let sessionRepo: ReturnType<typeof createInMemorySessionRepo>;
const destroyedPublicIds: string[] = [];

before(async () => {
  const passwordHash = await bcrypt.hash(TEST_OWNER_PASSWORD, 4);
  const config = loadConfig({
    NODE_ENV: "test",
    PORT: "4000",
    ALLOWED_ORIGINS: TEST_ORIGIN,
    MYLOG_OWNER_EMAIL: TEST_OWNER_EMAIL,
    MYLOG_OWNER_PASSWORD_HASH: passwordHash,
    SESSION_COOKIE_NAME: "mylog_session",
    SESSION_TTL_DAYS: "30",
    SESSION_COOKIE_SAMESITE: "lax",
    LOGIN_MAX_ATTEMPTS_PER_IP: "3",
    LOGIN_MAX_ATTEMPTS_GLOBAL: "20",
    LOGIN_WINDOW_MINUTES: "15",
    LOGIN_LOCK_MINUTES: "15",
    CLOUDINARY_CLOUD_NAME: "demo-cloud",
    CLOUDINARY_API_KEY: "1234567890",
    CLOUDINARY_API_SECRET: "test-secret-only-not-real",
  });

  sessionRepo = createInMemorySessionRepo();
  const attemptRepo = createInMemoryAttemptRepo();
  const app = createApp(config, {
    sessionRepository: sessionRepo,
    loginAttemptRepository: attemptRepo,
    profileRepository: createInMemoryProfileRepo(),
    postRepository: createInMemoryPostRepo(),
    assetDestroyService: {
      async destroyAsset(publicId) {
        destroyedPublicIds.push(publicId);
        return "ok";
      },
    },
  });

  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (!server) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

test("health endpoint responds without auth", async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    data: { status: string; phase: number; authConfigured: boolean };
  };
  assert.equal(body.ok, true);
  assert.equal(body.data.status, "ok");
  assert.equal(body.data.phase, 1);
  assert.equal(body.data.authConfigured, true);
});

test("protected endpoints reject unauthenticated requests with 401", async () => {
  for (const path of ["/api/profile", "/api/posts", "/api/uploads/sign", "/api/sync"]) {
    const res = await fetch(`${baseUrl}${path}`);
    assert.equal(res.status, 401, `Expected 401 for ${path}`);
  }
});

test("CSRF origin guard rejects untrusted origins on state-changing routes", async () => {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://evil.example",
    },
    body: JSON.stringify({
      email: TEST_OWNER_EMAIL,
      password: TEST_OWNER_PASSWORD,
    }),
  });
  assert.equal(res.status, 403);
});

test("login rejects invalid credentials with generic 401", async () => {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: TEST_ORIGIN,
      "X-Forwarded-For": "203.0.113.10",
    },
    body: JSON.stringify({
      email: TEST_OWNER_EMAIL,
      password: "wrong-password",
    }),
  });
  assert.equal(res.status, 401);
  const body = (await res.json()) as { ok: boolean; error: { message: string } };
  assert.equal(body.ok, false);
  assert.equal(body.error.message, "You are not my master.");
});

test("login sets HttpOnly persistent cookie, unlocks protected routes, and logout revokes session", async () => {
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: TEST_ORIGIN,
      "X-Forwarded-For": "203.0.113.20",
    },
    body: JSON.stringify({
      email: "OWNER@EXAMPLE.TEST",
      password: TEST_OWNER_PASSWORD,
    }),
  });
  assert.equal(loginRes.status, 200);

  const setCookie = loginRes.headers.get("set-cookie") ?? "";
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.match(setCookie, /Path=\//i);
  assert.match(setCookie, /Max-Age=/i);
  assert.equal(sessionRepo.size(), 1);

  const cookie = extractCookieHeader(setCookie);

  const sessionRes = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: cookie },
  });
  assert.equal(sessionRes.status, 200);
  const sessionBody = (await sessionRes.json()) as {
    data: { authenticated: boolean; email: string };
  };
  assert.equal(sessionBody.data.authenticated, true);
  assert.equal(sessionBody.data.email, TEST_OWNER_EMAIL);

  // Authenticated request passes auth middleware and returns real profile payload
  const profileRes = await fetch(`${baseUrl}/api/profile`, {
    headers: { Cookie: cookie },
  });
  assert.equal(profileRes.status, 200);
  const profileBody = (await profileRes.json()) as {
    ok: boolean;
    data: { profile: { name: string } };
  };
  assert.equal(profileBody.ok, true);
  assert.equal(profileBody.data.profile.name, "My Archive");

  // Logout deletes session server-side
  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Origin: TEST_ORIGIN, Cookie: cookie },
  });
  assert.equal(logoutRes.status, 200);
  assert.equal(sessionRepo.size(), 0);

  // Previously valid cookie must now be rejected
  const afterLogoutRes = await fetch(`${baseUrl}/api/profile`, {
    headers: { Cookie: cookie },
  });
  assert.equal(afterLogoutRes.status, 401);
});

test("login rate limiter locks out IP after repeated failures", async () => {
  const ip = "203.0.113.99";
  for (let i = 0; i < 3; i += 1) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: TEST_ORIGIN,
        "X-Forwarded-For": ip,
      },
      body: JSON.stringify({ email: TEST_OWNER_EMAIL, password: "wrong" }),
    });
    assert.equal(res.status, 401);
  }

  const blockedRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: TEST_ORIGIN,
      "X-Forwarded-For": ip,
    },
    body: JSON.stringify({
      email: TEST_OWNER_EMAIL,
      password: TEST_OWNER_PASSWORD,
    }),
  });
  assert.equal(blockedRes.status, 429);
  assert.ok(blockedRes.headers.get("retry-after"));
});

test("loadConfig rejects malformed MYLOG_OWNER_PASSWORD_HASH", () => {
  assert.throws(
    () =>
      loadConfig({
        MYLOG_OWNER_EMAIL: TEST_OWNER_EMAIL,
        MYLOG_OWNER_PASSWORD_HASH: "not-a-bcrypt-hash",
      }),
    /not a valid bcrypt hash/i
  );
});

test("authenticated CRUD: signed upload, idempotent post upsert, caption edit, tombstone delete, and sync delta", async () => {
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: TEST_ORIGIN,
      "X-Forwarded-For": "203.0.113.55",
    },
    body: JSON.stringify({
      email: TEST_OWNER_EMAIL,
      password: TEST_OWNER_PASSWORD,
    }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = extractCookieHeader(loginRes.headers.get("set-cookie"));

  // Update profile
  const patchProfileRes = await fetch(`${baseUrl}/api/profile`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Origin: TEST_ORIGIN,
      Cookie: cookie,
    },
    body: JSON.stringify({
      opId: "op_profile_001",
      name: "Bijay",
      bio: "Quiet frames and deep work.",
    }),
  });
  assert.equal(patchProfileRes.status, 200);
  const patchedProfile = (await patchProfileRes.json()) as {
    data: { profile: { name: string; bio: string } };
  };
  assert.equal(patchedProfile.data.profile.name, "Bijay");
  assert.equal(patchedProfile.data.profile.bio, "Quiet frames and deep work.");

  // Request signed upload params (deterministic publicId, never exposes apiSecret)
  const signRes = await fetch(`${baseUrl}/api/uploads/sign`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: TEST_ORIGIN,
      Cookie: cookie,
    },
    body: JSON.stringify({
      scope: "post",
      postClientId: "post_alpha_001",
      photoClientId: "photo_alpha_001",
    }),
  });
  assert.equal(signRes.status, 200);
  const signBody = (await signRes.json()) as {
    data: {
      upload: {
        publicId: string;
        signature: string;
        overwrite: string;
        apiSecret?: string;
      };
    };
  };
  assert.equal(signBody.data.upload.publicId, "mylog/posts/post_alpha_001/photo_alpha_001");
  assert.equal(signBody.data.upload.overwrite, "true");
  assert.ok(signBody.data.upload.signature.length === 40);
  assert.equal("apiSecret" in signBody.data.upload, false);

  // Create post idempotently twice with same opId
  const postPayload = {
    opId: "op_post_create_001",
    clientId: "post_alpha_001",
    caption: "Morning sea mist",
    originalUploadDate: "2026-12-27T10:00:00.000Z",
    photos: [
      {
        clientId: "photo_alpha_001",
        cloudinaryPublicId: "mylog/posts/post_alpha_001/photo_alpha_001",
        originalUrl:
          "https://res.cloudinary.com/demo-cloud/image/upload/v1/mylog/posts/post_alpha_001/photo_alpha_001.jpg",
        format: "jpg",
        mimeType: "image/jpeg",
        bytes: 420000,
        width: 1600,
        height: 1200,
        originalFilename: "mist.jpg",
      },
    ],
  };

  const create1 = await fetch(`${baseUrl}/api/posts`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: TEST_ORIGIN, Cookie: cookie },
    body: JSON.stringify(postPayload),
  });
  const create2 = await fetch(`${baseUrl}/api/posts`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: TEST_ORIGIN, Cookie: cookie },
    body: JSON.stringify(postPayload),
  });
  assert.equal(create1.status, 201);
  assert.equal(create2.status, 201);

  const listRes = await fetch(`${baseUrl}/api/posts`, { headers: { Cookie: cookie } });
  const listBody = (await listRes.json()) as { data: { posts: unknown[] } };
  assert.equal(listBody.data.posts.length, 1);

  // Edit caption
  const editRes = await fetch(`${baseUrl}/api/posts/post_alpha_001`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Origin: TEST_ORIGIN, Cookie: cookie },
    body: JSON.stringify({ opId: "op_post_edit_001", caption: "Calm dawn horizon" }),
  });
  assert.equal(editRes.status, 200);
  const editBody = (await editRes.json()) as { data: { post: { caption: string } } };
  assert.equal(editBody.data.post.caption, "Calm dawn horizon");

  // Delete post -> removes asset from Cloudinary + marks tombstone
  const deleteRes = await fetch(`${baseUrl}/api/posts/post_alpha_001?opId=op_post_del_001`, {
    method: "DELETE",
    headers: { Origin: TEST_ORIGIN, Cookie: cookie },
  });
  assert.equal(deleteRes.status, 200);
  assert.ok(destroyedPublicIds.includes("mylog/posts/post_alpha_001/photo_alpha_001"));

  // Active list hides deleted post, sync delta includes tombstone
  const afterDelList = (await (
    await fetch(`${baseUrl}/api/posts`, { headers: { Cookie: cookie } })
  ).json()) as { data: { posts: unknown[] } };
  assert.equal(afterDelList.data.posts.length, 0);

  const syncBody = (await (
    await fetch(`${baseUrl}/api/sync`, { headers: { Cookie: cookie } })
  ).json()) as { data: { posts: Array<{ clientId: string; deletedAt: string | null }> } };
  assert.equal(syncBody.data.posts.length, 1);
  assert.equal(syncBody.data.posts[0]?.clientId, "post_alpha_001");
  assert.ok(syncBody.data.posts[0]?.deletedAt);

  // Late upsert after tombstone must NOT resurrect the deleted post
  await fetch(`${baseUrl}/api/posts`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: TEST_ORIGIN, Cookie: cookie },
    body: JSON.stringify({ ...postPayload, opId: "op_post_late_retry_002" }),
  });
  const afterLateList = (await (
    await fetch(`${baseUrl}/api/posts`, { headers: { Cookie: cookie } })
  ).json()) as { data: { posts: unknown[] } };
  assert.equal(afterLateList.data.posts.length, 0);
});

test("native Capacitor client can authenticate and logout using Bearer session token (web omits token)", async () => {
  const webLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: TEST_ORIGIN,
      "X-Forwarded-For": "203.0.113.71",
    },
    body: JSON.stringify({ email: TEST_OWNER_EMAIL, password: TEST_OWNER_PASSWORD }),
  });
  const webBody = (await webLogin.json()) as { data: { sessionToken?: string } };
  assert.equal("sessionToken" in webBody.data, false);

  const capLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: TEST_ORIGIN,
      "X-Mylog-Client": "capacitor",
      "X-Forwarded-For": "203.0.113.72",
    },
    body: JSON.stringify({ email: TEST_OWNER_EMAIL, password: TEST_OWNER_PASSWORD }),
  });
  assert.equal(capLogin.status, 200);
  const capBody = (await capLogin.json()) as { data: { sessionToken?: string } };
  assert.ok(capBody.data.sessionToken && capBody.data.sessionToken.length > 20);

  const bearer = `Bearer ${capBody.data.sessionToken}`;
  const profileRes = await fetch(`${baseUrl}/api/profile`, {
    headers: { Authorization: bearer },
  });
  assert.equal(profileRes.status, 200);

  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Origin: TEST_ORIGIN, Authorization: bearer },
  });
  assert.equal(logoutRes.status, 200);

  const afterLogout = await fetch(`${baseUrl}/api/profile`, {
    headers: { Authorization: bearer },
  });
  assert.equal(afterLogout.status, 401);
});
