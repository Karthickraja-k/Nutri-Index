# Deploy the NutriIndex backend on Render

Goal: get a permanent HTTPS URL like `https://nutriindex-backend.onrender.com`
so the app stops depending on the laptop tunnel. Once you have it, send me the
URL and I will bake it into the store build.

The backend is already Render-ready: it reads `process.env.PORT`, binds on all
interfaces, and ships a production Dockerfile. Nothing in the code needs to
change.

---

## 1. Put the code on GitHub

Render deploys from a Git repository. This project is not a git repo yet.

### Option A - push the whole project (recommended)

Run these from `D:\NutriIndex-Project-StoreReady`:

```powershell
git init
git add .
git commit -m "NutriIndex backend for Render"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

The root `.gitignore` already excludes `.env`, `node_modules`, Android builds,
APKs/AABs, keystores and QA evidence, so **no secrets are committed**. The
non-ignored payload is only about 20 MB.

Create the empty GitHub repo first (github.com -> New repository), and do **not**
initialise it with a README.

### Option B - push only the backend

If you prefer a small repo, make `backend` the repo root:

```powershell
cd D:\NutriIndex-Project-StoreReady\backend
git init
git add .
git commit -m "NutriIndex backend"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

Then in Render set **Root Directory** to blank (the repo root is already
`backend`), **Dockerfile Path** to `Dockerfile.render`, and skip the Blueprint
step (use "New Web Service" instead).

---

## 2. Create the Render service

### With the Blueprint (Option A)

1. Render Dashboard -> **New** -> **Blueprint**.
2. Select the GitHub repo you just pushed.
3. Render detects `render.yaml` and shows `nutriindex-backend`.
4. Click **Apply**.
5. Open the service -> **Environment** and fill every variable marked
   `sync: false` (listed below). Values are in `D:\NutriIndex-Project-StoreReady\backend\.env`.

### Without the Blueprint (Option B or manual)

1. Render Dashboard -> **New** -> **Web Service**.
2. Select the repo.
3. Runtime: **Docker**.
4. Dockerfile Path: `Dockerfile.render` (Option B) or `backend/Dockerfile.render`
   with Docker Context `backend` (Option A).
5. Plan: **Free** (see the warning below).
6. Health Check Path: `/api/health/live`.
7. Add the environment variables below.
8. Create the service.

---

## 3. Environment variables

Copy the **values** from `backend\.env` into the Render dashboard. Never paste
them into chat.

| Key | Required | Notes |
|-----|----------|-------|
| `NODE_ENV` | yes | `production` |
| `TRUST_PROXY` | yes | `1` (Render sits behind a proxy; needed for correct rate-limit IPs) |
| `SUPABASE_URL` | yes | from `backend\.env` |
| `SUPABASE_SERVICE_KEY` | yes | service-role key, server-only |
| `SUPABASE_ANON_KEY` | yes | from `backend\.env` |
| `ADMIN_TOKEN` | yes | the 96-char admin token already in `backend\.env` |
| `ALLOW_ANON_AI` | yes | `false` |
| `QUOTA_TIMEZONE` | yes | `Asia/Kolkata` |
| `GROQ_API_KEY` | optional | AI fallback |
| `NVIDIA_API_KEY` | optional | AI fallback |
| `NVIDIA_BASE_URL` | optional | `https://integrate.api.nvidia.com/v1` |
| `GEMINI_API_KEY` | optional | AI fallback |
| `RAZORPAY_KEY_ID` | optional | real live key only; leave placeholder to keep payments at 503 |
| `RAZORPAY_KEY_SECRET` | optional | same |
| `RAZORPAY_WEBHOOK_SECRET` | optional | same |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | optional | full JSON, server-only |

**Do not set `PORT`** - Render injects it.

After the first successful deploy you can optionally add:

| `BACKEND_URL` | `https://<your-service>.onrender.com` |
|---|---|

It only appears in health payloads; the app does not need it.

CORS needs no change: the Capacitor app calls from `https://localhost` /
`capacitor://localhost`, which are already in the built-in allowlist.

---

## 4. Verify the deployment

Replace `<url>` with your Render URL:

```powershell
curl https://<url>/api/health
# expect: {"ok":true,"db":"connected"}
```

If you get `{"ok":true,"db":"disconnected"}` or a 503, the Supabase variables
are wrong.

Then test the exact flow the app uses:

```powershell
curl -X POST https://<url>/api/auth/signup `
  -H "Content-Type: application/json" `
  -d '{"name":"Render Test","email":"render-test@example.com","password":"TestPass123!","mobile":"9876543210"}'
# expect HTTP 201
```

Delete that test account afterwards (or send me the URL and I will do it).

---

## 5. Free-plan warning (important)

Render's **free** instances spin down after about 15 minutes of inactivity. The
first request after sleep can take **30-60 seconds**, which is longer than the
app's 15-second wall. The app will show "Server unreachable", retry every 15 s,
and then recover - but sign-up will look broken on the first try.

Two options:

1. Use the cheapest **paid** instance (always on), or
2. Keep the free instance warm with a ping every 10 minutes to
   `https://<url>/api/health/live` (for example cron-job.org or UptimeRobot).

---

## 6. Send me the URL

Once `https://<url>/api/health` returns `{"ok":true,"db":"connected"}`, send me
the URL. I will:

1. Bake it into `frontend/www` (`npm run set-backend https://<url>`).
2. Run the release guard and the full test suites.
3. Build a new signed APK/AAB with no tunnel.
4. Verify signup/login against the Render URL.
5. Update `CHECKLIST.md` and give you the final store-ready artifact.

Until then, the v78.138 QA build continues to work while this laptop is running
the backend and tunnel.
