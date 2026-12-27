# MYLOG — Architecture & Security Decisions (V1)

MYLOG V1 has exactly two features:

1. **My Profile & Photo Memories** (local-first in IndexedDB; optional cloud sync to MongoDB Atlas + Cloudinary).
2. **Deep Work Timer** (100% local-only; zero cloud, MongoDB, or Cloudinary traffic).

## 1. Repository Layout

- `api/` — Modular Express 5 application configured for **Vercel Serverless Functions** (`api/api/index.ts`, `api/vercel.json`) with a cached Mongoose connection (`api/src/config/db.ts`). No always-running server is required.
- `web/` — Next.js App Router frontend (React, TypeScript, Tailwind CSS v4, Framer Motion, Lucide React). Proxies `/api/*` through `next.config.ts` rewrites so session cookies remain first-party (`SameSite=Lax`).

## 2. Fixed-Owner Authentication

- No registration, no password reset, no multi-user support, and no JWTs in V1.
- Credentials live strictly in server-side environment variables:
  - `MYLOG_OWNER_EMAIL`
  - `MYLOG_OWNER_PASSWORD_HASH` (bcrypt hash only, generated with `npm run hash-password` in `api/`)
- **Session storage:** Opaque 32-byte random tokens (`crypto.randomBytes(32).toString("base64url")`). Only the **SHA-256 hash** of each token is persisted in MongoDB (`Session` collection with TTL expiry index). The raw token travels solely in an `HttpOnly`, `SameSite=Lax` (and `Secure` in production) cookie.
- **Persistent login & revocation:** Default TTL is 30 days with sliding renewal every 5 minutes of active use. `POST /api/auth/logout` deletes the session document from MongoDB and clears the cookie, revoking access immediately.
- **Timing protection:** Email comparison uses `crypto.timingSafeEqual`, and mismatched emails still incur a `bcrypt.compare` against a dummy hash. Invalid credentials always return the same generic `401 You are not my master.` message.
- **CSRF protection:** Non-GET/PUT/PATCH/DELETE requests validate `Origin` (fallback `Referer`) against `ALLOWED_ORIGINS`. In production, a missing `Origin`/`Referer` header is rejected with `403`.
- **Rate limiting:** Stored in MongoDB (`LoginAttempt` collection with TTL index) keyed by hashed IP and a global cap so limits survive serverless cold starts and parallel instances.
- **Bcrypt library note:** `api/` uses `bcryptjs` v3 (pure JS implementation of standard bcrypt `$2a$`/`$2b$` hashes) to avoid native C++ compilation failures on Node 24 / Windows and serverless Linux build environments.

## 3. Protected Routes & Phase Boundaries

- Public:
  - `GET /api/health`
  - `POST /api/auth/login`
  - `POST /api/auth/logout`
  - `GET /api/auth/session`
- Protected by `requireOwnerSession` (`401` when signed out; `501` placeholders in Phase 1 until Phases 2–4):
  - `/api/profile` (Phase 2)
  - `/api/posts` (Phase 2)
  - `/api/uploads` (Phase 3)
  - `/api/sync` (Phase 4)

## 4. Offline-First & Login Independence

- Local profile, gallery browsing, and the Deep Work timer remain usable without signing in.
- Cloud synchronization remains **paused** when signed out (`authenticated: false`); no failing background API calls are emitted.
- A `401` from the API during sync (expired/revoked session) will pause sync cleanly without deleting queued local mutations.

## 5. Planned Deep Work Timer Behavior (Phase 5)

- Timestamp-based stopwatch (`accumulatedMs + (running ? Date.now() - segmentStartedAt : 0)`), persisted locally only.
- **Stop** preserves the final elapsed time on screen.
- The next **Start** begins a fresh session from `00:00:00`.
- **Abrupt termination caveat:** Neither browsers nor Android guarantee a shutdown hook on force-kill, OS memory eviction, or crash; abrupt termination can lose up to the local heartbeat interval and cannot be distinguished with 100% certainty from normal backgrounding without a dedicated foreground service.

## 6. Deployment Notes

- Never commit `.env`, `.env.local`, owner emails, passwords, password hashes, MongoDB URIs, or Cloudinary secrets.
- Always configure a **strong unique password** (16+ characters or a random passphrase) before generating `MYLOG_OWNER_PASSWORD_HASH`.
- For future Capacitor Android packaging (Phase 8), static export origin differs from the remote API; configure `SESSION_COOKIE_SAMESITE=none`, `SESSION_COOKIE_SECURE=true`, and add the WebView origin to `ALLOWED_ORIGINS`, then verify cookie persistence on device.
