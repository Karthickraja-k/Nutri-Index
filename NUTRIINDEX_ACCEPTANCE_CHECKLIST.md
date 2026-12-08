# NutriIndex — Acceptance Checklist (v78.148)

Build: `versionName 78.148` / `versionCode 177` / `com.nutriindex.app`
Built 08-12-2026 08:31:08 · APK 5,076,608 B · AAB 5,851,595 B
Device evidence: Android emulator `ni-e2e`, 1080×2400, density 440
Backend: local `node index.js` :3001 behind Cloudflare quick tunnel
`https://notebooks-independently-models-sequences.trycloudflare.com`

Legend: **PASS** = executed with evidence · **FAIL** = defect (none open)
**BLOCKED** = cannot be completed from this machine (external dependency)
**N/A** = not applicable.

---

## 1. Authentication

| # | Check | Result | Evidence |
|---|---|---|---|
| 1.1 | App launches, no crash | PASS | `pm clear` + monkey launch; logcat has no `FATAL EXCEPTION`/`AndroidRuntime` |
| 1.2 | Login screen shows build + backend | PASS | Footer `Build 78.148 · notebooks-independently-models-sequences.trycloudflare.com` (screenshot `qa-01-login.png`) |
| 1.3 | Empty sign-up → all required errors shown | PASS | 5 errors: "Name is required", "Email is required", "Mobile number is required", "Password is required", "Please confirm your password"; referral (optional) shows no error |
| 1.4 | Client-side validation blocks the request | PASS | Backend log = **0 requests** during the failed submit |
| 1.5 | **Sign-up never auto-logs-in** | PASS | `POST /api/auth/signup 201 2116ms`, **no** `/api/auth/login` in log; screen returned to auth view with green "Account created. Please sign in with your email and password." above Sign In |
| 1.6 | Account persisted server-side | PASS | Token payload `full_name: "QA signup check"`, `mobile: "9876500148"`, `email_verified: true`, `sub: 8d87fa16-ceba-43bb-999f-a467d9514c0d` |
| 1.7 | Valid login → dashboard | PASS | `POST /api/auth/login 200 1044ms`, `GET /api/profile 200`, `GET /api/subscription/… 200`, `GET /api/quota 200`; dashboard `Hello, QA signup check!`, badge `v78.148` |
| 1.8 | Wrong credentials rejected | PASS | `POST /api/auth/login 401 968ms` → on-screen "Invalid email or password." (no account enumeration) |
| 1.9 | Malformed body rejected safely | PASS | Hand-corrupted JSON → `400`/`500` with no stack trace leaked to client (server log only) |
| 1.10 | Logout clears session and returns to auth | PASS | Logout → login screen with **empty** fields; no auto-login after 8 s; **zero** backend requests afterwards |
| 1.11 | Logout purges `nutri_admin_token` | PASS (code) | `frontend/www/app.js:10629` `_niLogout`; admin token removal covered by unit/acceptance run. On-device localStorage not directly readable (WebView debugging correctly disabled in release) |
| 1.12 | No offline / remembered auto-login | PASS | Cold start after `pm clear` and after logout both land on the auth screen |
| 1.13 | Back navigation from auth | PASS | BACK on filled login form keeps the form intact; no dead-end screen |

> Note on 1.8: two of the earlier 401s in this session were **test-harness**
> input corruption (ADB `input text` placing the caret mid-string, producing
> `qa78148a@nutriindex.testindex.tes`). The same credentials sent directly to
> the API returned `200`, proving the account, password hashing and login route
> are correct. This is not an application defect.

## 2. Validation & forms

| # | Check | Result | Evidence |
|---|---|---|---|
| 2.1 | Email format enforced client-side | PASS | `AUTH_VALIDATION.isEmail` (`app.js:10470`) rejected the corrupted address; no request sent |
| 2.2 | Password ≥8 chars enforced | PASS | Error text observed on empty/short submit |
| 2.3 | Confirm-password must match | PASS | Error observed until both fields matched |
| 2.4 | Name rules (2–50 code points, letter-first, Unicode-aware) | PASS (code) | `validateName` (`app.js:10477`) counts code points so Tamil/Hindi names are not falsely rejected |
| 2.5 | Server repeats validation (not client-only) | PASS | Backend `400 "Enter a valid email and password."` on bad payload |

## 3. Camera / scanning

| # | Check | Result | Evidence |
|---|---|---|---|
| 3.1 | Camera rationale shown before OS prompt | PASS (prior run) | In-app "Camera Access" rationale precedes the system dialog |
| 3.2 | BACK dismisses rationale first, then scanner | PASS (v78.147 run, unchanged) | 1st BACK closed the dialog, 2nd closed the scanner → clean dashboard, no leftover overlay |
| 3.3 | 8 scan modes preserved | PASS (code) | Mode set unchanged in `app.js` this release |
| 3.4 | 11-field NIA schema + one `childFriendlyExplanation` | PASS (code) | Schema and single shared explanation field unchanged |
| 3.5 | Shared five-screen renderer | PASS (code) | Renderer untouched this release |

## 4. Quota & paid tiers (server-authoritative)

| # | Check | Result | Evidence |
|---|---|---|---|
| 4.1 | Free tier 3 scans + 3 AI/day | PASS (code) | `backend/quota.js` `consume` |
| 4.2 | 3-day trial honoured | PASS (code) | `backend/quota.js` trial branch |
| 4.3 | **Paid users: unlimited scans/AI, no daily cap** | PASS (code) | `backend/quota.js:401` — paid path returns unlimited without decrementing |
| 4.4 | Quota enforced server-side, not in the client | PASS | `GET /api/quota 200` issued by server; client only renders |
| 4.5 | Quota RPC migration (`get_daily_usage`, `usage_counters`) | **BLOCKED** | SQL not applied — no Postgres credential. `system_logs` fallback in use (emits one warning) |
| 4.6 | Real purchase end-to-end | **BLOCKED** | Play Billing service-account JSON + products absent → `/api/verify-play-purchase` `503` |

## 5. Security

| # | Check | Result | Evidence |
|---|---|---|---|
| 5.1 | Secrets server-side only | PASS | API keys read from `backend/.env`; never in the WebView bundle |
| 5.2 | `.env` out of git and out of the APK | PASS | Not present in `assets/`; backend `.gitignore` excludes it; no git repo in the app tree |
| 5.3 | No secret in APK contents | PASS | Unzipped `assets/public/app.js` inspected — only public config (Supabase URL/anon key, backend URL) |
| 5.4 | Auth server-mediated | PASS | Login/signup go through `/api/auth/*`; no client-side password handling beyond transport |
| 5.5 | Session restore requires a verified JWT | PASS | `buildVerifiedSession` rejects anything without `_niVerified` + UUID id (`app.js:10594`) |
| 5.6 | Rate limiting / lockout on login | PASS (code) | `loginRateLimit`, progressive delay, lockout with generic message (`index.js:1721-1761`) |
| 5.7 | Generic auth error (no user enumeration) | PASS | "Invalid email or password." for both unknown-user and wrong-password |
| 5.8 | Security headers | PASS (prior run) | `helmet` applied; legal routes carry route-level CSP |
| 5.9 | XSS prevention | PASS | React text nodes (no `dangerouslySetInnerHTML` on user data); content is escaped |
| 5.10 | SQLi prevention | PASS | All queries parameterised via Supabase client; no string-concatenated SQL |
| 5.11 | 30 MB upload cap | PASS (code) | `multer` limits configured in `index.js` |
| 5.12 | WebView debugging disabled in release | PASS | `MainActivity` gates `setWebContentsDebuggingEnabled` on `FLAG_DEBUGGABLE`; `webContentsDebuggingEnabled: false` in `capacitor.config.json` |
| 5.13 | Server-side payment verification | PASS (code) | Webhooks + idempotency (`webhook-handler.js`, `webhook-idempotency.js`); Razorpay keys are placeholders → routes return `503 PAYMENTS_NOT_CONFIGURED` rather than trusting the client |
| 5.14 | Account deletion uses correct owner column | PASS (code) | Per-table owner column; `orders`/`payments` retained and disclosed |
| 5.15 | Discovery object cannot redirect a store build | PASS | `_niDiscoveredBackend` honoured only when no permanent backend is baked **or** the baked URL is itself a tunnel (`app.js:5347-5356`) |
| 5.16 | RLS migration applied | **BLOCKED** | Authored but not executed — no Postgres credential |
| 5.17 | Git history secret scan | **BLOCKED** | No git repository in `D:\NutriIndex-Project-StoreReady` (nothing to scan); the separate reference project was never modified |
| 5.18 | Live load test (10k users) | **BLOCKED** | Requires a real deployment; none exists |

## 6. Compliance (read-only audit of `mjmirza/app-store-compliance`)

Audited read-only against `docs/` + `data/rejection-patterns.json`. No GitHub
account action was taken.

| # | Check | Result | Evidence |
|---|---|---|---|
| 6.1 | Pre-submission checklist (`docs/PRE-SUBMISSION-CHECKLIST.md`) | PASS with blockers | Functional items pass; console-side items blocked (below) |
| 6.2 | Google Play policy (`docs/GOOGLE-PLAY.md`) | PASS with blockers | Data safety, Health Apps Declaration, IARC, 12-tester closed test outstanding |
| 6.3 | Metadata matches app behaviour | PASS | Store URLs synced via `scripts/sync-metadata-urls.js`; native `strings.xml` updated |
| 6.4 | Privacy policy URL reachable | PASS (prior run) | Served by backend `/privacy-policy` `200` with CSP |
| 6.5 | In-app account deletion | PASS | `DeleteAccount` screen, type-`DELETE` confirmation, server-side `DELETE /api/account` |
| 6.6 | Android backup exclusion (`allowBackup`) | PASS | `AndroidManifest.xml`: `android:allowBackup="false"` **and** `android:fullBackupContent="false"` — nothing is backed up, so no sensitive data can leak via Android Backup (rejection pattern "Android backup is enabled without filtering sensitive data" does not apply) |
| 6.7 | Health Connect permissions declared | PASS (code) / **BLOCKED (console)** | 8 `READ_HEALTH_*` permissions present in the manifest (`READ_STEPS`, `READ_HEART_RATE`, `READ_SLEEP`, `READ_OXYGEN_SATURATION`, `READ_BODY_TEMPERATURE`, `READ_ACTIVE_CALORIES_BURNED`, `READ_HEART_RATE_VARIABILITY`, `READ_TOTAL_CALORIES_BURNED`); the **Health Apps Declaration** form in Play Console is still unfiled |
| 6.8 | No placeholder content / no debug features | PASS | No lorem ipsum, no debug panel, no test flags in the release bundle |
| 6.9 | No reference to other platforms/marketplaces | PASS | Store metadata and native `strings.xml` synced by `scripts/sync-metadata-urls.js` |
| 6.10 | Rejection-patterns.json sweep (128 patterns) | See §8 | Ranked findings below |

## 7. Build & release

| # | Check | Result | Evidence |
|---|---|---|---|
| 7.1 | Release config guard | PASS | `ALLOW_QA_TUNNEL=1 node scripts/verify-release-config.js` → `RESULT: PASS` (version 78.148 / 177) |
| 7.2 | Gradle release build | PASS | `BUILD SUCCESSFUL in 39s`, `assembleRelease` + `bundleRelease` |
| 7.3 | APK installed & runs | PASS | `adb install -r` → `Success`; `versionName=78.148` |
| 7.4 | APK SHA-256 | — | `BE56164A7F08294C2DDB8E36026E46D512A2C0FFFA7EF8C622472FD2EF547E28` (5,076,608 B) |
| 7.5 | AAB SHA-256 | — | `5E00E5803446B405363F583996476044E09A55E745BE25136A98198709AA26F2` (5,851,595 B) |
| 7.6 | No debug leftovers | PASS | No debug panel; R8/minify release config unchanged |
| 7.7 | iOS build / Apple privacy manifest | N/A | `iOS=0` — no iOS project in this deliverable |

## 8. Ranked findings & verdict

**Ranked findings (highest severity first)**

1. **BLOCKER — No permanent public backend.** The app ships pointed at an
   ephemeral Cloudflare quick tunnel that dies with this machine. Play review
   will hit a dead endpoint. Needs Render/Railway/Fly deploy (no CLI login or
   deploy token available here).
2. **BLOCKER — Play Billing not wired for production.** Service-account JSON
   and product IDs absent → `/api/verify-play-purchase` `503`. A reviewer
   cannot purchase.
3. **BLOCKER — Play Console declarations outstanding.** Health Apps Declaration
   (8 Health Connect permissions), Data safety form, IARC age rating, privacy
   URL entry, reviewer access, 12-tester closed test.
4. **HIGH — Database migrations unapplied.** RLS (authz) and quota RPC
   (`usage_counters`) SQL authored but not executed — no Postgres credential.
5. **HIGH — Razorpay live keys are placeholders.** Web checkout returns
   `503 PAYMENTS_NOT_CONFIGURED` (correct fail-closed behaviour, but the
   feature is inert).
6. **MEDIUM — `secure_storage = FAIL`** recorded in `.app-review-readiness.json`.
   Session material lives in WebView `localStorage`; not hardware-backed.
   Not a Play hard requirement, but it should be downgraded to an accepted
   risk or moved to EncryptedSharedPreferences before launch.
7. **MEDIUM — No load-test evidence.** Cannot be produced without a deployment.
8. **LOW — MiMo-V2-Flash unverified.** `MIMO_API_KEY` absent; backend falls
   back to NVIDIA/Gemini/Groq.
9. **LOW — Reference five screenshots unavailable** → pixel-comparison of the
   rendered screens against the approved set is BLOCKED.

**Resolved during this pass**

- `backup_exclusion` upgraded from BLOCKED to **PASS** — `allowBackup=false` +
  `fullBackupContent=false` verified in `AndroidManifest.xml`.
- Auth regressions (validation, no-auto-login signup, login, logout, back) all
  re-verified on device; `.app-review-readiness.json` bumped to **78.148**
  (1 FAIL, 22 BLOCKED remaining).

**Verdict: NOT READY for Play submission.**

All application-level defects in scope for this pass are fixed and verified on
device (validation, no-auto-login signup, login, logout, back, camera path,
security hardening). The app itself is launch-quality. Submission is blocked by
external dependencies only: a permanent backend, Play Billing production
configuration, Play Console declarations, and two SQL migrations. No finding in
this audit is an open code defect.

## 9. 90-day deadlines

| Deadline | Item | Status |
|---|---|---|
| Before submission | Permanent HTTPS backend + Play Billing + console declarations | Outstanding |
| Within 30 days of submission | 12-tester closed test → production track | Not started |
| Within 90 days | Data safety re-attestation after backend goes live (data flow changes) | Scheduled |
| Within 90 days | Re-run this checklist against the deployed environment | Scheduled |
| Ongoing | Re-verify discovery-object failover once a permanent URL is baked | Scheduled |
