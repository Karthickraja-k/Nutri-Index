# NutriIndex - Deployment Guide (Render + Railway)

> **New:** step-by-step GitHub -> Render walkthrough (with the exact commands to
> push, set secrets, verify the live service and rebuild the APK):
> [`docs/RENDER-GITHUB-DEPLOY-GUIDE.md`](RENDER-GITHUB-DEPLOY-GUIDE.md).

> Status: **configuration files created and syntax-verified locally; actual cloud
> deployment is BLOCKED** until a Render or Railway account + credentials are
> provided. No deployment is claimed until the deployed service passes the
> verification steps at the end of this document.

---

## 1. What exists

| Artifact | Path | Purpose |
|---|---|---|
| Dockerfile | `backend/Dockerfile` | Multi-stage Node 20 image, non-root user, `HEALTHCHECK` on `/api/health/live` |
| Docker build context | repo root (`docker build -f backend/Dockerfile .`) | Works for both Render and Railway |
| .dockerignore | `backend/.dockerignore` | Keeps `.env`, `node_modules`, backups, tests out of the image |
| .env.example | `backend/.env.example` | **Placeholders only** — copy for local dev, never commit the real file |
| .gitignore (root) | `.gitignore` | Excludes `.env`, `node_modules`, build output, APKs |
| Render blueprint | `render.yaml` | Web service, Docker runtime, health check `/api/health/ready` |
| Railway config | `railway.json` | Dockerfile builder, health check, restart policy |
| Health endpoints | `GET /api/health`, `/api/health/live`, `/api/health/ready`, `/api/health/diag` (admin) | liveness / readiness / diagnostics |

**No Redis is assumed. No second database is deployed. Supabase stays the
database.** (Rate limiting is in-memory per-instance today — see §6 limits.)

---

## 2. Environment variables (all required unless noted)

Set these in the platform dashboard (Render: *Environment* tab; Railway:
*Variables* tab). Never commit values.

| Variable | Required | Notes |
|---|---|---|
| `PORT` | yes | Render/Railway inject this; the app reads `process.env.PORT` (default 3001) |
| `NODE_ENV` | yes | `production` |
| `TRUST_PROXY` | yes on Render | `1` (Render terminates TLS at its proxy; needed so rate limits key on the real client IP) |
| `BACKEND_URL` | yes | Public HTTPS URL of this service (after first deploy) |
| `ALLOWED_ORIGINS` | yes | Exact comma-separated frontend origins (CORS allowlist) |
| `SUPABASE_URL` | yes | `https://YOUR-PROJECT.supabase.co` |
| `SUPABASE_ANON_KEY` | yes | Publishable key (RLS-restricted) |
| `SUPABASE_SERVICE_KEY` | yes | **Server-only**, bypasses RLS — never in APK/web |
| `MIMO_API_KEY` | yes (for primary AI) | Xiaomi MiMo — server-only |
| `MIMO_BASE_URL` | no | default `https://api.xiaomimimo.com/v1` |
| `MIMO_MODEL` | no | default `mimo-v2-flash` |
| `GROQ_API_KEY` / `NVIDIA_API_KEY` / `GEMINI_API_KEY` | no | Fallback chain when MiMo is unavailable |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | yes (payments) | Server-side verification only |
| `ADMIN_TOKEN` | yes | Random ≥64 chars; guards `/api/health/diag` + admin routes via `X-Admin-Token` |
| `TWOFactor_API_KEY` | no | OTP for Indian numbers |
| `ALLOW_ANON_AI` | yes | `false` in production |
| `AI_DAILY_CAP` | no | default 100 (free/anon abuse guard) |
| `AI_PAID_EMERGENCY_CAP` | no | default 100000 — **emergency ceiling, not a quota** |
| `FREE_DAILY_SCANS` / `FREE_DAILY_AI` / `FREE_TRIAL_DAYS` / `QUOTA_TIMEZONE` | no | defaults 3 / 3 / 3 / `Asia/Kolkata` |
| `MAX_UPLOAD_BYTES` | no | default 31457280 (30 MB) |
| `DATABASE_URL` | no | only if direct PostgreSQL access is used |

Full template with descriptions: `backend/.env.example`.

---

## 3. Render deployment

1. Push the repository to GitHub (a git repo must be created first — see §7).
2. Render dashboard → **New → Blueprint** → select the repo → Render reads
   `render.yaml` automatically.
3. Fill every `sync: false` env var with its real secret value.
4. First deploy: watch **Logs** until `Nutri Index Backend running` appears.
5. Note the service URL, then set `BACKEND_URL=https://<service>.onrender.com`
   and add it plus your frontend origin to `ALLOWED_ORIGINS`; redeploy.
6. Health checks: Render pings `/api/health/ready` (503 while DB unreachable →
   instance kept out of rotation until ready).
7. Scaling: *Environment → Instance Type* (Starter → Standard → Pro). The
   backend is **stateless** (no in-memory sessions), so horizontal scaling is
   safe — with one caveat in §6 (rate-limit store is per instance).
8. Logs: *Logs* tab (also streamable via Render API). No secrets are printed
   by the app; provider errors are logged as error class only.

## 4. Railway deployment

1. Railway dashboard → **New Project → Deploy from GitHub** → select repo.
2. Railway picks up `railway.json` (Dockerfile builder at `backend/Dockerfile`).
3. Add all variables from §2 (Variables tab). Mark secrets as *Secret*.
4. Settings → set health check path `/api/health/ready`.
5. Verify: `railway logs` and `curl https://<service>.up.railway.app/api/health`.
6. Resource monitoring: *Metrics* tab (CPU/RAM); raise CPU/RAM plan as needed.
7. Optional: add a Railway **Cron worker** only if background jobs are later
   introduced — today all work is request-driven; no worker split is required.

## 5. Database connectivity test (run after deploy)

```bash
curl -s https://<deployed-host>/api/health        # -> {"ok":true,"db":"connected"}
curl -s https://<deployed-host>/api/health/ready  # -> 200 {"ok":true,"ready":true}
curl -s -H "X-Admin-Token: $ADMIN_TOKEN" https://<deployed-host>/api/health/diag
# -> ai.provider.configured=true (once MIMO_API_KEY is set), quotas.serviceUp=true
```

A `db:"unreachable"` on `/api/health` means Supabase IP/network access or env
vars are wrong — fix before exposing the service.

**Supabase migrations** are run manually in the Supabase SQL Editor from
`backend/migrations/` (see `NUTRIINDEX_DATABASE_SECURITY_AUDIT.md`). The
deployed backend never auto-migrates production schema.

## 6. Known limits of the current architecture (honest disclosure)

- **Rate limiting is in-memory per instance.** Across N instances each gets its
  own budget (N× limit). A shared store (Upstash Redis / Supabase RPC counter)
  is required before claiming cross-instance abuse limits. Single-instance
  behavior IS verified locally.
- **`aiDailyGuard` counters are per instance** — same caveat. The *authoritative*
  free-tier 3/day quota is atomic in the database (verified), so entitlement
  enforcement is unaffected.
- **No container image build was verified locally** (Docker not installed on the
  build machine) — Dockerfile correctness is review-verified only until the
  first cloud build runs.
- AI provider concurrency/dedup (in `mimoService.js`) is per instance.

## 7. Repository note

The project currently has **one git repo at `backend/` only** (1 commit) and no
repo at the project root. Before pushing to Render/Railway, initialize a root
repository (`git init` at `D:\NutriIndex-Project`) — `.gitignore` already
excludes `.env`, `node_modules/`, build output and APKs. Secret scan of the
existing backend history: **0 matches** (documented in
`NUTRIINDEX_SOURCE_VERIFICATION.md`).

## 8. Deployment verification checklist (do NOT claim deployment until all pass)

- [ ] `GET /api/health` on the deployed host → 200, `db:"connected"`
- [ ] `GET /api/health/ready` → 200
- [ ] `GET /api/health/diag` without token → 401; with token → 200, no key material
- [ ] Real sign-in from the deployed host → 200
- [ ] `POST /api/gemini` with a valid user token → 200, `provider:"mimo-v2-flash"` (once key set)
- [ ] `POST /api/gemini` anonymous → 401 (`ALLOW_ANON_AI=false`)
- [ ] Razorpay webhook from Razorpay → signature accepted (test mode)
- [ ] Logs contain no API keys / passwords / tokens
- [ ] `npm audit --omit=dev` → 0 vulnerabilities on the deployed commit

---

## H1 PRODUCTION NOTE (2026-11-27)

Before exposing the backend publicly, run
`backend/migrations/2026-11-27-rls-hardening.sql` in the Supabase SQL Editor
after a verified backup. It removes the remaining authenticated write policies
on the shared `products` catalog, audits/drops the unused `users.password`
column, and backfills legacy `userId` ownership. It was NOT executed by this
session (no DDL path). Webhook idempotency does NOT require this migration: it
uses the existing `webhook_logs` primary key and is already live-verified.
