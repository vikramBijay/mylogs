# Building the MYLOG Android APK via GitHub Actions

This repo is configured so you do **not** need Android Studio or Java installed locally.

## 1. Before Pushing to GitHub

- Verify `.env` and `.env.local` are **ignored** (`.gitignore` already ignores `.env` and `.env.*`, keeping only `.env.example`).
- Never commit `api/.env`, MongoDB URIs, owner email/hash, or Cloudinary secrets.
- *(Optional for cloud sync on the APK)*: Deploy `api/` to **Vercel** first, set `SESSION_COOKIE_SAMESITE=none`, `SESSION_COOKIE_SECURE=true`, and add `https://localhost` to `ALLOWED_ORIGINS` on Vercel.

## 2. Configure Optional GitHub Variable (for Cloud Sync)

In your GitHub repository:
- **Settings → Secrets and variables → Actions → Variables → New repository variable**
  - Name: `MYLOG_API_BASE_URL`
  - Value: `https://your-mylog-api.vercel.app` (no trailing slash)

If you leave this unset, the APK still builds and runs cleanly in **local-only mode** (Memories + Deep Work Timer).

## 3. Build & Download the APK

1. Push to `main` (or open **Actions → Build MYLOG Android APK → Run workflow**).
2. Wait ~2–4 minutes for the workflow (`ubuntu-latest`) to run:
   - `CAPACITOR_BUILD=1 npm run build` (static export to `web/out/`)
   - `npx cap add android` (if `web/android` is not present)
   - `npx cap sync android`
   - `./gradlew assembleDebug --no-daemon`
3. Open the completed run → **Artifacts → `mylog-android-debug-apk`**.
4. Unzip and install `app-debug.apk` on your Android phone.

## Notes on Storage & Updates

- Currently the Android APK runs on Capacitor's HTTPS WebView origin (`https://localhost`) with **IndexedDB `v2`** (`mylog_local_db`), persistent `media_index`, and `@capacitor/app` lifecycle heartbeats for the Deep Work timer.
- `@capacitor/filesystem` is installed and ready when migrating binary images from IndexedDB to native `Directory.Data` in the follow-up native-storage pass.
- Normal `npm run dev` and Vercel web builds keep same-origin `/api/*` rewrites unchanged (`CAPACITOR_BUILD` is only set for APK builds).
