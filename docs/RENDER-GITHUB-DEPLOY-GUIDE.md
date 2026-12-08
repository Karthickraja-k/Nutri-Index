# Deploy NutriIndex on Render via GitHub - Step-by-Step

This guide takes the code in `D:\NutriIndex-Project-StoreReady` from your PC to:

```
Local code  ->  GitHub repository  ->  Render Docker service  ->  https://nutriindex-backend.onrender.com
```

Only the **backend** is deployed to Render. The Android app is a Capacitor
bundle; after the backend is live you rebuild the APK so it points at the new
HTTPS URL.

> Status: the Docker image and `render.yaml` were boot-tested locally from the
> exact files the image contains (`/api/health/live`, `/api/health/ready` and
> `/api/health` all returned 200 with `db=connected`). A live Render deploy
> still requires **your** GitHub and Render accounts, so it is not claimed here.

---

## 1. What you need before starting

| Item | Where to get it |
|---|---|
| GitHub account | https://github.com |
| Render account (sign in with GitHub) | https://render.com |
| Supabase project URL + anon key + service-role key | Supabase dashboard -> Project Settings -> API |
| MiMo API key (`MIMO_API_KEY`) | Xiaomi MiMo console |
| Google Play service-account JSON | Google Cloud -> service account with Play Developer API access |
| Razorpay keys (only if keeping Razorpay for non-Play payments) | Razorpay dashboard |
| Git for Windows | https://git-scm.com/download/win |

Never paste secret values into this document, an issue, a commit or a chat.

---

## 2. Pre-flight checks on your PC

Run these in PowerShell:

```powershell
cd "D:\NutriIndex-Project-StoreReady"

# 1. These files must exist
Test-Path render.yaml
Test-Path backend\Dockerfile
Test-Path backend\package-lock.json
Test-Path .gitignore
Test-Path .dockerignore

# 2. No real secret file may be committed
Get-ChildItem -Recurse -Force -File -Filter ".env" |
  Where-Object { $_.FullName -notmatch "node_modules" } |
  Select-Object FullName

# 3. Signing material must be ignored, not committed
Test-Path frontend\android\keystore.properties
```

Expected:

- all `Test-Path` lines print `True`;
- `.env` files exist on disk but are listed in `.gitignore` (they are **not**
  pushed);
- `frontend\android\keystore.properties` exists locally but is ignored.

`.gitignore` already excludes `.env`, `node_modules`, APKs/AABs, build output,
`backend/.git/` and Android keystores. `.dockerignore` keeps the image context
small and secret-free.

---

## 3. Push the project to GitHub

Create an **empty private repository** on GitHub first, for example
`nutriindex`. Do not initialise it with a README, .gitignore or licence.

Then run (replace `<your-username>`):

```powershell
cd "D:\NutriIndex-Project-StoreReady"

git init
git branch -M main
git add .
git status --short
```

**Inspect `git status --short` before committing.** It must NOT list:

- `.env` or any `backend/.env`
- `frontend/android/keystore.properties`
- `*.jks` / `*.keystore`
- `node_modules/`
- `frontend/android/app/build/`
- `*.apk` / `*.aab`

If one of those appears, stop and fix `.gitignore` before continuing.

```powershell
git commit -m "NutriIndex v78.134 store-ready backend and app"
git remote add origin https://github.com/<your-username>/nutriindex.git
git push -u origin main
```

Verify on GitHub that the repository shows `backend/`, `frontend/`, `docs/`,
`render.yaml` and **no** `.env` file or keystore.

> If GitHub asks for a password, use a Personal Access Token (Settings ->
> Developer settings -> Personal access tokens) or GitHub Desktop. Never commit
> the token.

---

## 4. Deploy with the Render Blueprint (recommended)

`render.yaml` in the repository root already describes the service:

- type: web, runtime: Docker
- Dockerfile: `backend/Dockerfile`, build context: repository root
- health check: `/api/health/ready`
- plan: `starter` (see the free-tier warning in section 8)
- `autoDeploy: true` (every push to `main` redeploys)

Steps:

1. Open https://dashboard.render.com/blueprints
2. Click **New Blueprint Instance**.
3. Connect GitHub and select your `nutriindex` repository.
4. Branch: `main`. Blueprint path: `render.yaml`.
5. Click **Apply**. Render creates `nutriindex-backend`.
6. Render now asks for every variable marked `sync: false`. Fill them in
   (section 5). `NODE_ENV`, `PORT`, `TRUST_PROXY`, `MIMO_BASE_URL`,
   `MIMO_MODEL`, `ALLOW_ANON_AI` are already set by the blueprint.
7. Click **Deploy**. Wait for the status to become **Live**.

The first Docker build takes a few minutes (Node 20 Alpine + `npm ci`).

---

## 5. Environment variables to set in Render

Render dashboard -> `nutriindex-backend` -> **Environment**.

### Required for the app to work

| Key | Value |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | Supabase anon/publishable key |
| `SUPABASE_SERVICE_KEY` | Supabase service-role key (**server only**) |
| `MIMO_API_KEY` | Xiaomi MiMo key |
| `ADMIN_TOKEN` | random string, 64+ characters |
| `BACKEND_URL` | `https://nutriindex-backend.onrender.com` (after the first deploy) |
| `ALLOWED_ORIGINS` | exact web origin(s), e.g. `https://nutriindex.app` |

`capacitor://localhost` and `https://localhost` are built into the backend
allowlist, so the Android app works even if `ALLOWED_ORIGINS` only lists your
website. CORS is never a wildcard.

### Required for Google Play subscriptions

| Key | Value |
|---|---|
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | full service-account JSON, one line or escaped newlines |

Without it, `/api/verify-play-purchase` returns `503
GOOGLE_PLAY_VERIFY_NOT_CONFIGURED` and no subscription can be activated.

### Optional fallbacks / payments

| Key | Value |
|---|---|
| `GROQ_API_KEY`, `NVIDIA_API_KEY`, `GEMINI_API_KEY` | fallback AI providers |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | only for non-Play payments |

Leave placeholder values (`YOUR_...`) out entirely. Do not create env vars with
empty strings for secrets you do not use.

After changing any variable, Render redeploys automatically. If not, click
**Manual Deploy -> Deploy latest commit**.

---

## 6. Verify the live service

Replace the host if your service name differs:

```powershell
$base = "https://nutriindex-backend.onrender.com"

Invoke-WebRequest "$base/api/health/live"  -UseBasicParsing | Select-Object StatusCode, Content
Invoke-WebRequest "$base/api/health/ready" -UseBasicParsing | Select-Object StatusCode, Content
Invoke-WebRequest "$base/api/health"       -UseBasicParsing | Select-Object StatusCode, Content
```

Expected:

| Endpoint | Expected |
|---|---|
| `/api/health/live` | `200 {"ok":true}` |
| `/api/health/ready` | `200 {"ok":true,"ready":true}` |
| `/api/health` | `200 {"ok":true,"db":"connected"}` |

If `/api/health/ready` returns `503`, Supabase variables are wrong or the
database is unreachable. Fix the env vars before continuing.

Quick auth smoke test (creates and deletes a disposable account):

```powershell
cd "D:\NutriIndex-Project-StoreReady"
$env:NI_TEST_BASE = "https://nutriindex-backend.onrender.com"
node scripts\auth-acceptance-e2e.js
```

Expected: `SUMMARY pass=12 fail=0`.

---

## 7. Point the Android app at the live backend and rebuild

The store APK currently ships with an empty `BACKEND_URL` (it falls back to
`http://10.0.2.2:3001` for emulator testing). Bake in the real URL:

```powershell
cd "D:\NutriIndex-Project-StoreReady\frontend"

npm run set-backend https://nutriindex-backend.onrender.com
npx cap sync android
```

Confirm the value landed in both copies:

```powershell
Select-String -Path www\app.js -Pattern 'BACKEND_URL'
Select-String -Path android\app\src\main\assets\public\app.js -Pattern 'BACKEND_URL'
```

Both must show `https://nutriindex-backend.onrender.com`.

Build the signed release APK (Java 21 must be the active JDK):

```powershell
cd android
.\gradlew.bat assembleRelease --console=plain
```

Output:
`frontend\android\app\build\outputs\apk\release\app-release.apk`

For the Play upload, build the Android App Bundle as well (Play accepts AAB,
not APK, for new apps):

```powershell
.\gradlew.bat bundleRelease --console=plain
```

Output: `frontend\android\app\build\outputs\bundle\release\app-release.aab`

Copy it to the delivery folder and record the hash:

```powershell
$apk = "D:\NutriIndex-Project-StoreReady\frontend\android\app\build\outputs\apk\release\app-release.apk"
$dest = "D:\NutriIndex APK Latest\NutriIndex-v78.134-StoreReady-release.apk"
Copy-Item $apk $dest -Force
(Get-Item $dest).Length
(Get-FileHash $dest -Algorithm SHA256).Hash
```

Install and verify on a device/emulator:

```powershell
adb install -r $dest
adb shell dumpsys package com.nutriindex.app | Select-String "versionCode|versionName"
```

Then test on the device: sign up, log in, force-stop + relaunch (session
restore), logout, relaunch (stays logged out). Record the new SHA-256 - the APK
changes whenever `BACKEND_URL` changes.

---

## 8. Free tier vs Starter (important for store review)

- `render.yaml` uses `starter`. Keep it for the Play submission.
- Render's **free** web services spin down after idle time. The first request
  can take 30-60 seconds while the container boots.
- The app's API timeout is ~4 seconds, so a cold free instance can look like
  "server unreachable" to a reviewer.
- Free instances also have less memory; the Docker build and Supabase queries
  are happier on Starter.
- If you must demo on free, open the health URL first and wait for it to
  answer, then launch the app.

---

## 9. Manual service (alternative to the Blueprint)

Use this only if you prefer not to use `render.yaml`.

1. Render dashboard -> **New +** -> **Web Service**.
2. Connect the `nutriindex` repository.
3. Runtime: **Docker**.
4. Dockerfile path: `backend/Dockerfile`.
5. Docker build context directory: `.` (repository root).
6. Health check path: `/api/health/ready`.
7. Add the environment variables from section 5.
8. Create the service and wait for **Live**.

Do not set a custom start command: the image runs `node index.js`.

---

## 10. Routine deploys and rollback

- `autoDeploy: true` means every push to `main` rebuilds and redeploys.
- Manual: dashboard -> **Manual Deploy** -> **Deploy latest commit**.
- Rollback: **Deploys** tab -> pick a previous successful deploy ->
  **Redeploy**.
- Watch **Logs** during the first boot. A healthy boot ends with:

```
Supabase connected OK
Nutri Index Backend running on http://localhost:3001
```

Set `BACKEND_URL` to the final URL and keep it in sync with the APK.

---

## 11. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Build fails: `COPY failed: ... webhook-idempotency.js` | Old Dockerfile had an explicit module list | Already fixed: `COPY backend/*.js ./`; redeploy latest commit |
| Container exits with `MODULE_NOT_FOUND` | A backend module is missing from the image | Add it to `backend/`; the wildcard copies all root modules |
| `/api/health/ready` 503 | Supabase env vars missing/wrong, or DB paused | Fix `SUPABASE_URL` / keys; resume the Supabase project |
| `/api/health` says `db=disconnected` | Service-role key invalid | Re-copy the service-role key; never put it in the APK |
| App says "Server unreachable" | Wrong `BACKEND_URL`, free-tier cold start, or CORS | Re-run `npm run set-backend`, check the health URL, review allowed origins |
| CORS error in a browser | Origin not in `ALLOWED_ORIGINS` | Add the exact scheme + host; no wildcard |
| Play purchase returns 503 | `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` missing/invalid | Add the service-account JSON and redeploy |
| Rate limits hit by everyone | `TRUST_PROXY` not set behind Render's proxy | Blueprint sets `TRUST_PROXY=1`; keep it |
| Secrets appear in a commit | `.env` was force-added | Rotate the secrets, remove the file from git history, fix `.gitignore` |

---

## 12. Final checklist

- [ ] Repository pushed; no `.env`, keystore, APK or `node_modules` in git
- [ ] Render Blueprint applied from `render.yaml`
- [ ] All required env vars set (Supabase, MiMo, `ADMIN_TOKEN`, Play JSON)
- [ ] `/api/health/live`, `/api/health/ready`, `/api/health` all return 200
- [ ] `scripts/auth-acceptance-e2e.js` returns `pass=12 fail=0` against the
      Render URL
- [ ] `npm run set-backend https://<service>.onrender.com` run
- [ ] `npx cap sync android` + `assembleRelease` completed
- [ ] New APK installed; signup/login/logout/restore verified on device
- [ ] New APK path + SHA-256 recorded in the release notes
- [ ] `BACKEND_URL` in the APK matches the live Render URL

---

## 13. What is still outside this guide

These are account/console actions that only you can perform:

- Play Console: Health Apps Declaration, Data safety, IARC rating, closed test
  with 12 testers for 14 days, `com.nutriindex.app` registration
- Play products with the exact IDs
  `com.nutriindex.app.pro_monthly`, `pro_bimonthly`, `pro_quarterly`
- Apple Developer membership + App Store Connect (iOS target is not present)
- Privacy policy URL, demo review account, licence attachments, D-U-N-S
