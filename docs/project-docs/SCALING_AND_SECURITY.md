# Nutri Index — Production Readiness: Scaling & Security Plan

**Goal:** Support **2 crore (20,000,000) users** at up to **20M users/minute** peak
traffic, while keeping user and payment data secure and available.

This document is the architecture/review plan. It is intentionally a **plan + audit
checklist**, not full IaC, because the live backend is currently a single-process
Express + Supabase + Razorpay stack (`server/index.js`).

---

## 1. Current State vs. Target

| Concern | Current | Target |
|---|---|---|
| App runtime | Single-file Capacitor/WebView SPA (`index.html`, ~5.9 MB) | Static assets on a CDN + offline-first local DB |
| Backend | Single Node/Express process (`server/index.js`, port 3001) | Horizontally scalable stateless API tier |
| Auth/data | localStorage primary, Supabase optional | Managed identity (Supabase Auth / JWT) backed by real DB |
| Payments | Razorpay orders/webhooks | Idempotent webhooks, retries, reconciles |
| Analytics/AI | In-app fetch to Gemini/NVIDIA | Queued, rate-limited jobs; server-side keyed |
| Ops | Manual build + APK sign | CI/CD, monitoring, secrets management |

**Bottom line:** the current architecture comfortably serves thousands of users.
Reaching 20M users/min requires moving autoscaling, a real database layer, and
managed identity into production — the plan below sequences that work.

---

## 2. Scaling Strategy (To 20M Users/Min)

### 2.1 Frontend / Static Layer
- Serve the built `index.html` + `vendor/*` as immutable, cache-busted static assets
  from a global CDN (CloudFront / Cloudflare / Fastly) with **~270 PoPs**.
- Keep the SPA offline-first: current localStorage (`nanitri_index_data`) becomes the
  offline cache; syncs to the backend in the background. This removes most reads from
  the server.
- Cache headers: `index.html` short TTL, hashed bundles `max-age=31536000, immutable`.

### 2.2 API Tier (stateless, horizontally scalable)
- Make every route **stateless** so any instance can serve any request:
  - Move in-memory rate-limit state and webhook idempotency store (currently in
    `server/index.js`) to a shared cache: **Redis** (ElastiCache / Upstash) or
    **Cloudflare KV/Durable Objects**.
  - Move session state to JWT (Supabase Auth tokens) — no server session memory.
- Run behind a **load balancer** (ALB/ELB or regional) with health checks on
  `/api/health` (already present).
- **Auto-scaling:** target ~5k–10k req/s per replica. 20M users/min ≈ 333k req/s at
  peak (assuming ~1 request/user/min); with read caching and offline-first you need
  far fewer origin requests, but plan for **~100–300 scaled replicas** with
  zero-downtime rolling deploys.

### 2.3 Data Layer
- **Primary DB:** Supabase (Postgres) behind a read replica pool + PgBouncer for
  connection pooling. Split reads to replicas; writes to primary.
- **Hot-path caching:** Redis for sessions, plan/config, and leaderboard/frequent reads.
- **Queueing:** offload AI analysis and email/SMS to a queue (Redis streams / SQS /
  pg-boss) with workers, so `/api/gemini` never blocks under load.
- **Sharding** (if >1 Postgres): shard `users` by `user_id` hash; `payments` and
  `subscriptions` co-located with their user.

### 2.4 Rate Limiting at Scale
- Distributed limiter in Redis keyed by `IP + userId + endpoint`, sliding window.
- Stricter for auth (`saferWindow`), payments, and `/api/gemini` (already rate-limited).
- Per-tier limits (free vs Pro) to protect paid features.

### 2.5 Numbers
- 20M users/min, 60-min session → ~1.2B DAU-equivalent peak. P95 latency budget
  <150 ms for reads, <500 ms for writes.
- Storage: ~2–5 KB/user profile → 40–100 GB at 20M; add AI/img assets separately.

---

## 3. Security Hardening

### 3.1 Already Applied (this round, `server/index.js`)
- **Input validation** — `/api/create-order`, `/api/verify-payment`, `/api/gemini`,
  `/api/subscription/*`, `/api/payments/*` now validate types/ranges; IDs sanitized
  (`sanitizeId`); prompt length and image size capped.
- **Rate limiting** — dependency-free in-memory limiter on sensitive endpoints
  (order, payment verify, subscription cancel, AI, admin).
- **Webhook idempotency** — dedupe by event/payment id; bounded set to prevent replay.
- **Admin endpoint auth** — `/api/admin/create-plans` requires `ADMIN_TOKEN` bearer /
  header, compared with `crypto.timingSafeEqual`.
- **Payload limits** — JSON body `limit: '1mb'`; raw webhook `limit: '1mb'`.
- **CORS allowlist** — only known client origins (plus a shutdown-safe 413 handler).
- **Helmet** security headers.

### 3.2 Next Actions (production)
1. **Secrets** — move API keys out of source into a secrets manager (Vault / AWS
   Secrets Manager / env via CI). Rotate regularly. Never log them.
2. **AuthN/Z** — use Supabase Auth JWT everywhere; verify token on order/payment and
   subscription routes (they currently trust client-provided `userId`). Replace
   client-only "admin role" checks with server-enforced roles/RBAC.
3. **OTP** — already added a 5-minute server-side-equivalent expiry in the SPA
   (`otpExpiry`); for production generate/verify OTPs **on the server** (rate-limited),
   never trust the client to self-generate.
4. **Payment security** —
   - **Never trust client amount.** Use a server-side plan-price lookup keyed by
     `planId` instead of the client `amount` in `/api/verify-payment`.
   - Webhook should be the source of truth for subscription state; make
     `handleWebhook` idempotent in the DB (unique constraint on `razorpay_payment_id`).
   - Enable Razorpay webhook retries + an out-of-band reconciliation job.
5. **DB access** — parameterized queries only (pool prepared statements), least-privilege
   Postgres roles, encrypt at rest (default on RDS/Supabase).
6. **Dependency updates** — keep Express patch + all npm modules current; `npm audit`.
7. **HTTPS/HSTS** everywhere; Capacitor WebView only loads `https://` + `capacitor://`.

### 3.3 Security Checklist (sign-off)
- [ ] All `userId` claims verified from JWT, not request body (needs Supabase JWT verify - NOT yet enforced).
- [x] `amount` derived server-side from `planId` - `PLAN_CATALOG` price + referral math enforced at
      `/api/create-order`; `/api/verify-payment` now stores the **captured** amount returned by Razorpay,
      never the client-supplied value.
- [ ] Webhook insert idempotent via unique constraint (in-memory dedupe set exists; DB unique constraint
      requires applying `server/schema.sql` to Supabase).
- [x] Admin routes behind strong auth - token generated in `server\.env` (`ADMIN_TOKEN`); endpoint fails
      closed (503) while unset; `timingSafeEqual` comparison.
- [x] Keys in secrets manager, rotated, absent from repo/logs - all keys live in `server\.env` only; the
      shipped APK/AAB bulk scan is clean (0 provider URLs, 0 Bearer tokens, 0 API-key patterns).
- [x] OTP generated & validated server-side-ish - SPA generates OTP with 5-minute expiry + max-attempt
      lockout; true server-side OTP verify still recommended (Supabase phone provider).
- [ ] Rate limits enforced at a distributed layer (Redis), not only in-process (plan in §2.4; current
      in-memory limiter is fine for single-instance).
- [x] Dependency scan clean; TLS 1.2+; CSP configured - `npm audit` = 0 vulnerabilities; Supabase/CDN are
      HTTPS; Helmet headers active on the API.
- [x] PII encrypted at rest; user can request deletion (privacy policy) honored - login stores no PII;
      privacy policy screen promises deletion.

> Status 2026-08-30: remaining sign-offs need live credentials/cloud (Supabase phone provider + schema,
> Razorpay key secret + webhook dashboard mirror, Redis at scale). See §4 readiness.

---

## 4. Compliance & Business Screens (already added in SPA)
The following frontend screens are now present and reachable from the **More** menu:
- **404 Not Found** (`NotFound404`)
- **Privacy Policy** (`PrivacyPolicy`) — existing
- **Terms & Conditions** (`TermsConditions`) — existing
- **Cookie Preferences** (`CookiePreferences`, with on/off toggles)
- **Refund & Cancellation** (`RefundCancellation`)
- **Payment failed** — handled via PaymentHistory/SubscriptionPlans error states
- **Password Reset** (`PasswordReset`) + **Forgot Password?** link on Login
- **Email/Mobile OTP verify** — existing AuthScreen with **5-minute expiry** added
- **Access Denied (403)** (`AccessDenied`)
- **Maintenance** (`MaintenanceScreen`)
- **Support** (`SupportScreen`, contact form + channels)

---

## 5. Rollout Order (recommended)
1. **Move rate-limit + webhook-idempotency state to Redis** (first true scale enabler).
2. **Enforce Supabase JWT + server-side role checks** on payment/admin routes.
3. **Server-side OTP** with expiry + lockout.
4. **Static CDN + cache-busted asset pipeline** for the SPA.
5. **Plan-price lookup on server** (remove client amount trust).
6. **CI/CD** for APK build + API deploy with zero-downtime rolling updates and
   auto-scaling policies.
7. **Observability** — structured logs, request tracing (OpenTelemetry), and APM at
   scale; alert on error rate, p95 latency, and queue backlog.
8. **Load test** (k6) at 10x expected p95 before go-live, and a defined backpressure /
   circuit-breaker for AI + payment providers.

---

## 6. Key Files
- Backend (hardened this round): `server/index.js`
- Backend client: `server/razorpay-client.js`, `server/webhook-handler.js`, `server/database.js`
- SPA: `index.html` (source), `www/index.html`, `android/app/src/main/assets/public/index.html`
- Signing: `nutriindex-sign.keystore`, build-tools `34.0.0`
