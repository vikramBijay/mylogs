# MYLOG

Personal photo memories and focused deep work timer.

## Project Structure

- `web/` — Next.js (App Router), React, TypeScript, Tailwind CSS v4, Framer Motion, Lucide React
- `api/` — Modular Express 5 API prepared for Vercel Serverless Functions, MongoDB Atlas (Mongoose), and fixed-owner bcrypt + HTTP-only session auth
- `docs/ARCHITECTURE.md` — Architecture, auth, sync, and security notes

## Local Setup (Phase 1)

### 1. API

```bash
cd api
npm install
cp .env.example .env
```

Generate a strong owner password hash interactively (minimum 12 characters; 16+ recommended):

```bash
npm run hash-password
```

Fill in `MYLOG_OWNER_EMAIL`, `MYLOG_OWNER_PASSWORD_HASH`, and `MONGODB_URI` in `api/.env`. Never commit `.env`.

Start the API:

```bash
npm run dev
```

Verify and test:

```bash
npm run typecheck
npm run build
npm test
```

### 2. Web

```bash
cd web
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. Next.js rewrites `/api/*` to `MYLOG_API_ORIGIN` (`http://localhost:4000` by default) so HTTP-only session cookies stay first-party.

Verify:

```bash
npm run typecheck
npm run build
```

## Current Status

- **V1 Web App Complete:**
  - Modular Express 5 serverless API (`api/`) with fixed-owner `bcrypt` login, persistent SHA-256-hashed MongoDB sessions, MongoDB-backed login rate limiting, CSRF origin protection, Profile & Post CRUD, deterministic signed Cloudinary uploads (`CLOUDINARY_API_SECRET` server-side only), tombstone deletes, idempotent `SyncReceipt` handling, and delta sync.
  - Local-first Next.js App Router frontend (`web/`) with IndexedDB persistence, automatic background cloud sync (paused cleanly when signed out), offline optimized image caching, untouched original downloads, inline profile editing, multi-photo composer (drag-and-drop + mobile picker), darkroom lightbox, local-only timestamp-based Deep Work timer (Stop preserves final time; next Start starts from `00:00:00`), and PWA offline shell (`manifest.webmanifest` + `sw.js`).
- **Next (on device):** Configure live `.env` values (MongoDB Atlas + Cloudinary + strong owner hash), verify live sync & visual polish, and build the Capacitor Android adapter (`web/src/lib/storage/capacitor.ts`) when ready to package the APK.
