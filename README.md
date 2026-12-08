# NutriIndex - Store-Ready Source

NutriIndex is a nutrition scanner app (`com.nutriindex.app`) with a Node.js
backend, a Supabase database/Auth project, and a Capacitor Android client.

This directory is the store-ready working copy. The original audit tree
`D:\NutriIndex-Project` is read-only and is not modified by the work here.

## Current release

| Item | Value |
|---|---|
| Version | 78.148 (versionCode 177) |
| APK (QA build) | `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.148-QA.apk` |
| APK SHA-256 | `BE56164A7F08294C2DDB8E36026E46D512A2C0FFFA7EF8C622472FD2EF547E28` |
| AAB (Play upload) | `D:\NutriIndex APK Latest\QA\v78.148\NutriIndex-v78.148.aab` |
| AAB SHA-256 | `5E00E5803446B405363F583996476044E09A55E745BE25136A98198709AA26F2` |
| targetSdk | 36 (minSdk 26) |
| Auth checklist | 9 / 9 PASS - see `CHECKLIST.md` section 20 for the v78.148 device evidence |

v78.148 (built 2026-12-08) fixes form validation, guarantees signup never auto-logs-in,
and purges the admin token on logout. APK 5,076,608 bytes; AAB 5,851,595 bytes.
This QA APK is baked to a temporary tunnel backend, so it is a test build, not a
Play submission build. See `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md` for the per-item verdict.

Historical: v78.134 removed the last shipped copy of the placeholder catalog
(`dmart-products.json`, 3.04 MB, 9,106 rows) and two unreferenced synthetic seed files
(`initial-products.json`, `initial-barcodes.json`) from the APK.

## Project layout

```
NutriIndex-Project-StoreReady/
|-- backend/                 Node.js API (Express, Supabase, MiMo, Play/Razorpay)
|   |-- index.js             API server
|   |-- Dockerfile           production image (build context = repo root)
|   |-- package-lock.json    reproducible installs
|   `-- .env.example         variable template (placeholders only)
|-- frontend/
|   |-- www/                 Capacitor web bundle (app.js, index.html)
|   |-- android/             Android project (signed release build)
|   `-- scripts/             set-backend-url.js
|-- docs/                    release, security, Play Console and deploy guides
|-- scripts/                 auth acceptance E2E
|-- render.yaml              Render Blueprint (Docker, health check, secrets)
|-- .gitignore               excludes .env, node_modules, build output, keys
|-- .dockerignore            keeps the image context small and secret-free
`-- CHECKLIST.md             final authentication and release checklist
```

There is no root `package.json`: the backend and frontend are separate Node
projects with their own manifests and lockfiles. Render builds the backend from
`backend/Dockerfile`; the frontend is bundled into the Android app.

## Prerequisites

- Node.js 20+ (tested with Node 24)
- Java 21 and Android SDK for the Android build
- A Supabase project (URL, anon key, service-role key)
- Optional: MiMo, Groq, NVIDIA, Gemini, Razorpay and Google Play service-account
  credentials for the corresponding features

## Run the backend locally

```powershell
cd backend
Copy-Item .env.example .env   # fill in real values; never commit .env
npm ci
node index.js
```

Health checks: `http://127.0.0.1:3001/api/health`,
`/api/health/live`, `/api/health/ready`.

## Run the authentication acceptance test

```powershell
# backend must be running
cd D:\NutriIndex-Project-StoreReady
node scripts\auth-acceptance-e2e.js
```

Expected: `SUMMARY pass=12 fail=0`. The test creates one disposable account,
exercises signup/login/validation/session/profile/delete, then removes it.

## Build the Android release

```powershell
cd frontend
npm run set-backend https://<your-render-service>.onrender.com
npx cap sync android
cd android
.\gradlew.bat assembleRelease --console=plain   # APK
.\gradlew.bat bundleRelease --console=plain     # AAB for Play
```

Signing reads `frontend/android/keystore.properties`, which is ignored by git
and must never be committed.

## Deploy the backend to Render

Full walkthrough: `docs/RENDER-GITHUB-DEPLOY-GUIDE.md`.

1. Push this directory to a GitHub repository (see the guide for the exact
   commands and the pre-push secret check).
2. Render -> New Blueprint Instance -> select the repo -> `render.yaml` ->
   Apply.
3. Set the secret environment variables (`SUPABASE_*`, `MIMO_API_KEY`,
   `ADMIN_TOKEN`, `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`, `ALLOWED_ORIGINS`,
   `BACKEND_URL`).
4. Wait for Live and verify `/api/health/ready` returns 200.
5. Run `npm run set-backend https://<service>.onrender.com`, sync and rebuild.

## Security rules

- `.env`, keystores, APKs/AABs and `node_modules` are git-ignored.
- API keys live only in backend environment variables, never in the web bundle
  or the APK.
- The backend accepts only GoTrue-verified Supabase tokens identity-matched to
  `/api/profile`; `localStorage` is a cache, not an authority.
- CORS is allowlist-only; security headers, rate limits, upload caps and
  server-side payment verification are enforced by the backend.

## Status

Authentication and code-side store compliance are complete. Remaining
blockers are account/console actions (Play Console declarations, closed test,
products, service-account key) and baking the live `BACKEND_URL` into a rebuilt
APK, as listed in `CHECKLIST.md`.
