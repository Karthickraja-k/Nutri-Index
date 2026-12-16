# NutriIndex - Store-Ready Source

NutriIndex is a nutrition scanner app (`com.nutriindex.app`) with a Node.js
backend, a Supabase database/Auth project, and a Capacitor Android client.

This directory is the store-ready working copy. The original audit tree
`D:\NutriIndex-Project` is read-only and is not modified by the work here.

## Current release

| Item | Value |
|---|---|
| Version | 78.152 (versionCode 181) |
| APK (QA build, signed release) | `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.152.apk` |
| APK SHA-256 | `024A8518AAB07FE08B07C810B6000828D20D79A99E8DB25E53B476C4030E9D01` (5,080,380 B) |
| AAB (Play upload) | `D:\NutriIndex APK Latest\QA\v78.152\NutriIndex-v78.152.aab` |
| AAB SHA-256 | `2BF2AF04EB99CEFAD8DC2F09635094E9ACCF82D868E35414D1D9A0AE28E16162` (5,855,394 B) |
| Signer certificate SHA-256 | `a7ba07138409771e4616a5886636dc5f21b2e614d6160ece20a44239071f5ab6` (same as 78.148 → upgrades in place) |
| targetSdk | 36 (minSdk 26) |
| Acceptance checklist | `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md` section 0 (v78.152 evidence); device evidence in `docs/evidence-v78.152/` |

v78.152 (built 2026-12-16) fixes the connectivity and session-restore defects
that broke login on v78.148:
- **v78.150** login-bounce fix — boot restore no longer wipes a verified
  session; token verification distinguishes a definitive 401/403 from a
  transient network failure.
- **v78.151** dead-tunnel failover — HTTP 5xx without `X-Request-Id` is treated
  as an edge failure from a dead tunnel; the client fails over to the next
  candidate, forces backend discovery once, and retries. Backend sends
  `X-Request-Id` on every response.
- **v78.152** transient restore fallback — if GoTrue is unreachable at launch,
  the last verified cached session is kept until the next poll re-verifies
  (a 401/403 still clears everything).
- Runtime backend discovery (`ni-config/backend-url.json`) keeps the app
  pointed at the current tunnel while no permanent backend is deployed.
- QA helper fix: `backend/scripts/reset-quota.js` now resets rows by the
  server's Asia/Kolkata quota day.

Verified on v78.152 (signed release APK on `emulator-5554` for the release
flows; debug APK with byte-identical web assets for CDP-instrumented flows):
non-existent account rejected, wrong password rejected, signup validation,
signup does not auto-login, explicit login lands on the dashboard, session
survives relaunch, all tabs and 12 Settings subpages navigate, all 8 scan
modes reach a result card, manual barcode → Open Food Facts report verified
against the OFF record, name search returns OFF products, Amazon and Flipkart
buy buttons open Chrome on `amazon.in` / `flipkart.com`, admin login
(`admin@nutriindex.app` / `NutriAdmin#2026`) reaches the Admin Portal. This QA
APK is baked to an ephemeral tunnel backend (discovery-driven), so it is a test
build, not a Play submission build. See `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md`
(§0) for the per-item verdict and remaining external blockers.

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

Authentication and code-side store compliance are complete. Verified on the
v78.152 build: account-gated login (no login without an account, no
auto-login after signup), session restore, connectivity/failover, all 8 scan
modes, manual barcode → Open Food Facts, name search → Open Food Facts, tab
and settings navigation, admin login, and Amazon/Flipkart buy links.
Remaining blockers are external: a permanent public backend (Render/Railway/
Fly account), Play Billing production credentials, Play Console declarations
and closed test, and two unapplied SQL migrations — listed in
`NUTRIINDEX_ACCEPTANCE_CHECKLIST.md` (§0.9) and `CHECKLIST.md` (§21).
