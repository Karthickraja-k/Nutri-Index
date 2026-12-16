# NutriIndex — Release Checklist (current build: v78.152)

**App:** Nutri Index (`com.nutriindex.app`)
**Build under test:** `INSTALL-THIS-NutriIndex-v78.152.apk` (`...\QA\v78.152\NutriIndex-v78.152.apk`)
**Version:** versionCode 181 / versionName 78.152 (targetSdk 36, minSdk 26)
**APK SHA-256:** `024A8518AAB07FE08B07C810B6000828D20D79A99E8DB25E53B476C4030E9D01` (5,080,380 bytes)
**AAB (Play upload) SHA-256:** `2BF2AF04EB99CEFAD8DC2F09635094E9ACCF82D868E35414D1D9A0AE28E16162` (5,855,394 bytes)
**Embedded `assets/public/app.js` SHA-256 (v78.152):** `AB8684454BD009C32B9C9EA4A4A2D77871EF3F6A707B2EB286C87E24451223B9` (2,661,178 bytes — identical to source)
**Embedded `assets/public/index.html` SHA-256 (v78.152):** `55633CA8404F6981ACAFDC68C55878BDFF57D4441C072D25535A6392F1466966` (246,007 bytes — identical to source)
**Embedded `assets/public/app.js` SHA-256 (v78.134 build, historical):** `5E98D8B1C158CD00F262EA31320EE48024C57E54674694E6678DC5E2768E4C5C` (2,614,962 bytes — identical to source)
**Embedded `assets/public/index.html` SHA-256 (v78.134 build, historical):** `1AD5C6C1391C18979A59F32CD646046CFFB2D3FB4243C45C23131CF1F866F288` (63,298 bytes — identical to source)
**Date:** 2026-12-16 (v78.152 evidence in section 21; v78.148 evidence in section 20; earlier sections retain v78.134 evidence)
**Working copy:** `D:\NutriIndex-Project-StoreReady` (original `D:\NutriIndex-Project` untouched)

**Status legend:** `PASS` = executed with evidence. `FAIL` = executed and failed. `BLOCKED` = cannot be verified without an external account/credential/console action. No untested item is marked PASS.

---

## 0. What changed in v78.134 (historical; current build is v78.148 — see section 20)

| Fix | Why it mattered | Evidence |
|-----|-----------------|----------|
| Removed the last shipped copy of the placeholder catalog | v78.133 emptied the `DMART_PRODUCTS` JavaScript constant, but the APK still carried `assets/public/dmart-products.json` (3,036,884 bytes, 9,106 rows, ten shared nutrition templates, `barcode:""`). Anyone unzipping the APK could read it as if it were product data. | The file is gone from `frontend/www` and from the APK. The extracted APK now contains only `app.js`, `index.html`, `capacitor.config.json`, and `vendor/*` under `assets/public`. |
| Corrected the shipped web config | `frontend/www/capacitor.config.json` is copied into `assets/public/` and still said `allowMixedContent: true`, contradicting the native config. A scanner reading the APK could treat that as mixed content being enabled. | The shipped copy now matches the source: `allowMixedContent: false`, `webContentsDebuggingEnabled: false`. Extracted APK asset re-read and confirmed. |
| Removed two obsolete synthetic seed files | `initial-products.json` (566,251 bytes, 1,600 rows with sequential `890123456789x` barcodes) and `initial-barcodes.json` (59,384 bytes, 530 rows) were referenced by no code path and never read at runtime. | Grep across the working copy finds no reader. Both are gone from `frontend/www` and from the APK. |
| Rebuilt and re-verified | A dead-asset removal must not regress launch, auth, Home, Search, or logout. | `assembleRelease bundleRelease` BUILD SUCCESSFUL. Fresh install on `emulator-5554`: versionCode 163 / versionName 78.134, login `qa78134@test.local` → `Hello, QA Tester!`, Home `TOP RATED PRODUCTS`, Search "Cow Milk" 11 clean results, Logout → `Welcome Back`, force-stop + cold launch stayed logged out. Test account deleted; post-delete login 401. |

**APK size:** 5,440,323 → **5,060,792 bytes** (−379,531 bytes compressed). **AAB:** 6,223,589 → **5,844,050 bytes**.

### 0a. v78.133 fixes retained
- Emptied the bundled `DMART_PRODUCTS` JavaScript catalog (`const DMART_PRODUCTS = []`).
- Added `_niSanitizeProducts()` at local-cache load, realtime merge, server fetch, and search. It drops `xx:` junk, corrupt Unicode, empty names, and clamps scores.
- `android.allowMixedContent: false` in source and APK config.
- v78.132 content fixes: fabricated dashboard pesticide claim removed; empty alternatives strip gated and relabelled **"Top Rated Products"**; diagnostics/debug overlay entry point removed.

---

## 1. Authentication and account (the nine requested criteria)

The auth code is **byte-identical** in v78.134 (embedded `app.js` SHA-256 `5E98D8B1…8E4C5C`). v78.134 re-verified login, Home, Search, Logout, and the cold-start guard on device. The rows below keep the detailed v78.133 evidence for the cases that were not re-run in v78.134.

| # | Requirement | Status | Evidence |
|---|-------------|--------|----------|
| 1 | New user can sign up | **PASS** | v78.133 device UI: Create Account → *"Sign up for free. No card required."* → *"Account created. Please sign in with your email and password."* v78.134 API signup (`qa78134@test.local`) returned `success:true`; the account then logged in. Signup does **not** auto-login. |
| 2 | Registered user can log in | **PASS** | v78.134 device: `qa78134@test.local` → dashboard **`Hello, QA Tester!`**, chip `v78.134`. v78.133 also verified `qa78133@test.local` and `qa78133b@test.local`. API `POST /api/auth/login` → 200 + token. |
| 3 | Login **without an account** is rejected | **PASS** | v78.133 device: `ghost.user999@test.local` / `WrongPass123` → *"Invalid email or password."*, stayed on the auth screen. API `POST /api/auth/login` → **401**. Auth code unchanged in v78.134. |
| 4 | Incorrect password is rejected | **PASS** | v78.133 device: wrong password → *"Invalid email or password."*; no session created. |
| 5 | Empty / invalid form fields are validated | **PASS** | v78.133 device: empty Sign In → *"Email is required"* + *"Password is required"*. Signup rejected `TestPass123` until a symbol was added (*"Password must contain a symbol (!@#$%^&*)"*). |
| 6 | Logout works correctly | **PASS** | v78.134 device: Profile → **Logout** → auth screen (`Welcome Back`), fields cleared. |
| 7 | Logged-out users cannot reach the dashboard | **PASS** | v78.134 device: logout → force-stop → cold launch stayed on *Welcome Back*. v78.133 also confirmed a server-side account deletion forces the app back to auth. API `GET /api/profile` no token → **401**; forged JWT → **401**; `POST /api/quota/consume` no token → **401**. |
| 8 | Profile is persisted in the database | **PASS** | `GET /api/profile` returned `name=QA Tester` for the GoTrue-verified UUID; `/api/quota` returned `isPaid:false`, 3 scans / 3 AI, 3-day trial, `Asia/Kolkata` reset. Profile screen showed `qa78133b@test.local`, member since 12/5/2026. |
| 9 | Session restores on cold start | **PASS** | v78.133: reinstall without `pm clear`, cold launch restored the signed-in session directly to Home (`Hello, QA Tester!`). Auth code unchanged in v78.134. |

**Test-account cleanup:** v78.134 `qa78134@test.local` and v78.133 `qa78133@test.local` / `qa78133b@test.local` all returned `DELETE /api/account` → `{"ok":true,"deleted":true}`; post-delete login returned **401**. No test account remains.

**Code-side guard:** `onLogin` rejects any payload where `_niVerified !== true` or the id is not a UUID. The APK embeds exactly this code (hash above equals source).

**Auth API battery:** `scripts/auth-acceptance-e2e.js` → **12/12 PASS** (auth code unchanged).

---

## 2. Security

| Requirement | Status | Evidence |
|-------------|--------|----------|
| Security headers | **PASS** | `helmet()` + CSP + `referrerPolicy: strict-origin-when-cross-origin` (`backend/index.js`). |
| Debug / fingerprinting off | **PASS** | `app.disable('x-powered-by')`; production suppresses stack traces; in-app diagnostics overlay entry point removed. |
| Login / signup / expensive-call rate limiting | **PASS (single instance)** | Global `/api` limiter + per-route limiters (search 60/min, orders 30/min, verify 40/min, AI 15/min, etc.). |
| Shared rate-limit across instances (Redis) | **BLOCKED** | Limiter is an in-process `Map`; multi-instance Redis store not configured. |
| Upload cap = 30 MB + content sniffing | **PASS** | `multer` `fileSize: 30 * 1024 * 1024`; magic-byte validation; 413 on oversize. |
| Secrets server-side only | **PASS** | MiMo/Supabase service-role/Razorpay secret read from env; frontend bundle contains only public Supabase URL/anon key; `GEMINI_API_KEY` blank in `window.__NUTRI_ENV__`. |
| `.env` excluded from git | **PASS** | `.gitignore`: `.env`, `.env.*`, keystores. |
| Server-side input validation | **PASS** | Auth/quota/upload/AI routes validate types and length; UUID checks. |
| SQL injection | **PASS** | Data access via Supabase client (parameterized); backend security tests include SQLi payload → JSON 200, no 500. |
| XSS | **PASS (code)** | React escapes rendered content; CSP restricts script sources; backend test confirms XSS payload is entity-encoded. |
| Cross-account data isolation | **PASS** | `account-isolation.live.js` 19/19; `onLogin` discards `nutri_index_data` when the cached uid differs. |
| Admin authorization | **PASS** | `requireAdmin` verifies server-side role; backend test confirms every admin route is behind admin auth. |
| Session tokens in OS secure storage | **FAIL (residual)** | Session still in WebView `localStorage`; Keychain/EncryptedSharedPreferences not implemented. Requires a native Capacitor plugin and async boot refactor. |
| Root/jailbreak detection + cert pinning | **FAIL (residual)** | Not implemented. Cert pinning needs the production domain, which does not exist yet. |
| RLS: per-user tables | **BLOCKED (migration authored)** | `backend/migrations/2026-11-27-rls-hardening.sql` defines own-row policies; **not executed** on the live project. |
| RLS: shared `products` catalog | **BLOCKED (migration authored)** | The same migration drops `ni_cat_insert` / `ni_cat_update` / `ni_cat_delete`, leaving SELECT only. **Not executed**. |
| Production DB migration executed | **BLOCKED** | Reviewed SQL not yet run against the live Supabase project (needs the user's Supabase SQL Editor / credentials). |
| Realtime DB connectivity | **PASS** | `GET /api/health` → `{"ok":true,"db":"connected"}`; service-key query on `users` → OK. |
| Realtime Storage connectivity | **PASS** | `storage.listBuckets()` returned OK. |
| Storage buckets provisioned | **FAIL (non-blocking for current code)** | 0 buckets. The app does not call `storage.from()`; reports persist via `db.saveReport` into `medical_reports`. Private buckets are required only if raw file uploads are added. |
| WebView mixed content | **PASS (v78.134)** | `android.allowMixedContent: false` confirmed in the rebuilt APK config; device login still worked over the emulator backend; production is HTTPS. |
| Bundled catalog data quality | **PASS (v78.134)** | `DMART_PRODUCTS = []` and the last copy of `dmart-products.json` is no longer in the APK. |
| Obsolete seed assets | **PASS (v78.134)** | `initial-products.json` and `initial-barcodes.json` were unreferenced and are no longer in the APK. |
| Product rows rendered in Search | **PASS (v78.134)** | `_niSanitizeProducts()` drops `xx:` junk, corrupt Unicode, empty names, and clamps scores. Device Search "Cow Milk": 11 results, no junk. |
| Git-history secret scan | **PASS (working copy)** | No live secrets in the working tree or APK; historical rotation is a user-side action. |

---

## 3. Subscription, quota, and payments

| Requirement | Status | Evidence |
|-------------|--------|----------|
| Free tier: 3 scans + 3 AI per day | **PASS** | `/api/quota` for free user: `limits {scansPerDay:3, aiPerDay:3}`, `remaining {scans:3, ai:3}`, `Asia/Kolkata` midnight reset. |
| Free trial: 3 calendar days | **PASS** | `/api/quota`: `trialActive:true`, `trialDaysRemaining:3`, `trialEndsAt` set at signup. |
| Paid users: no daily quota | **PASS (code path)** | `quota.js`: `if (access.isPaid) return { limits:null, used:null, remaining:null }`; consume returns early for paid. |
| Server-authoritative entitlement | **PASS** | Entitlement derived from subscription rows / verified purchase, never from frontend flags. |
| Live Play purchase verification | **BLOCKED** | `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` not set on the server; `/api/verify-play-purchase` returns 503 until configured. |
| Payment webhook idempotency | **PASS (code/test)** | `webhook-idempotency.js` + signature check; 6/6 backend webhook tests pass (replay blocked, bad signature rejected). |
| Live Razorpay keys | **BLOCKED** | Only test keys available. |

---

## 4. AI (MiMo-V2-Flash) and NIA

| Requirement | Status | Evidence |
|-------------|--------|----------|
| Centralized MiMo service | **PASS (code)** | `backend/mimoService.js`: timeout, bounded retry/backoff, cancellation, error classification. |
| Live MiMo request | **BLOCKED** | `MIMO_API_KEY` absent; no live inference claimed. |
| 11-field NIA schema + one `childFriendlyExplanation` | **PASS** | `frontend/tests/nia-schema.test.js` → **48/48 PASS** on v78.134. |
| One shared five-screen renderer for all 8 modes | **PASS (code/test)** | Single validator + renderer; schema suite enforces the contract. |
| Live per-mode product identification | **BLOCKED** | Depends on live backend + provider keys; not exercised end-to-end on this build. |
| No mock fallback in production paths | **PASS (code)** | Demo/mock branches gated; `demoOtpCodes` removed. |
| Dashboard shows no fabricated per-user claims | **PASS** | Device: zero-scan account shows no `Pesticide` / `Chlorpyrifos` / `Read Full Report`; insight card gated on the user's own `scanHistory`. |

---

## 5. Build and device

| Requirement | Status | Evidence |
|-------------|--------|----------|
| Production build completes | **PASS** | `assembleRelease bundleRelease` BUILD SUCCESSFUL; R8 + resource shrinking on. |
| APK signed | **PASS** | Release keystore; cert SHA-256 `a7ba07138409771e4616a5886636dc5f21b2e614d6160ece20a44239071f5ab6`. |
| APK contains the audited source | **PASS** | Embedded `assets/public/app.js` 2,614,962 bytes, SHA-256 `5E98D8B1…8E4C5C` = source; embedded `index.html` 63,298 bytes, SHA-256 `1AD5C6C1…66F288` = source and reports `v78.134`. |
| No dead catalog assets in the APK | **PASS** | Extracted entry list contains no `dmart-products.json`, `initial-products.json`, or `initial-barcodes.json`. |
| APK installed and launched on emulator | **PASS** | `emulator-5554`, versionCode 163 / versionName 78.134, `MainActivity` focused, auth screen rendered. |
| Critical workflows re-tested on device | **PASS** | login → greeting → Home (`TOP RATED PRODUCTS`) → Search (11 clean results) → logout → cold-restart guard. |
| No crash / uncaught JS error | **PASS** | logcat across the full pass: no `FATAL EXCEPTION`, no TypeError/ReferenceError. |
| Production `BACKEND_URL` baked in | **BLOCKED** | Still empty; device used `http://10.0.2.2:3001` loopback. Deploy + `npm run set-backend` + rebuild required. |
| Physical-device verification | **BLOCKED** | Only `emulator-5554` was used; no physical phone was available. |

---

## 6. Deployment

| Requirement | Status | Evidence |
|-------------|--------|----------|
| Render Blueprint + Dockerfile | **PASS** | `render.yaml`, `backend/Dockerfile` (wildcard module copy), health `/api/health/ready`. |
| Image boots and serves health | **PASS (local simulation)** | `/api/health/live` 200, `/api/health/ready` 200, `/api/health` `db=connected`. |
| Live Render deploy | **BLOCKED** | Needs the user's GitHub + Render account/secrets. |
| Live Railway deploy | **BLOCKED** | Same. |
| 10,000-user load test | **BLOCKED** | No deployed target; no load-test evidence, so no capacity claim is made. |

---

## 7. Store submission (Play / Apple)

| Requirement | Status | Evidence |
|-------------|--------|----------|
| Privacy policy URL reachable | **BLOCKED** | `/privacy-policy` route exists but activates only after deploy. |
| In-app account deletion | **PASS** | `DELETE /api/account` → 200 `deleted=true`; post-delete login → 401. |
| AI consent modal | **PASS (code)** | `_niAiConsent()` gates AI calls; decline sends nothing. |
| Camera rationale pre-prompt | **PASS (code)** | `_niCameraRationale()` before OS dialog. |
| Health Apps Declaration (44 merged permissions) | **BLOCKED** | Console action. |
| Play Billing for digital goods | **BLOCKED** | Server verification needs service account; Play products must be created. |
| Data safety / privacy labels | **BLOCKED** | Console action; must match runtime data. |
| IARC content rating | **BLOCKED** | Console action. |
| 12-tester × 14-day closed test | **BLOCKED** | Console action (longest lead item). |
| Package-name developer verification | **BLOCKED** | Due 2027-01-01. |
| Apple license-agreement attachments | **BLOCKED** | Console-side; two overdue. |
| iOS target / privacy manifest | **BLOCKED** | No `ios/` project exists. |

---

## 8. Honest verdict

- **Authentication is genuinely fixed and device-verified.** Signup, login, wrong password, login-without-account, empty/invalid validation, explicit logout, logged-out guard, DB persistence, and cold-start session restore all pass with evidence; the auth code is byte-identical in v78.134 and login/logout/cold-start were re-run on the new build.
- **The placeholder catalog is now fully gone, not just disconnected.** v78.133 emptied the JS constant; v78.134 removes the 3.04 MB JSON copy and two obsolete synthetic seed files from the APK. The extracted APK contains no catalog seed data.
- **The WebView remains hardened** (`allowMixedContent: false`) without breaking login, because native HTTP handles backend calls.
- **The app is still not "ready to launch on Play" — and that is not a code problem.** The remaining hard gates are external: a live backend URL baked into the APK, Play Billing service-account verification, the Health Apps Declaration, a reachable privacy-policy URL, Data safety/IARC, the 12-tester closed test, and package-name registration. A code scan cannot complete any of those.
- **Nothing here is fabricated.** Every PASS has a command, an API response, or a device state behind it; every BLOCKED item states exactly what is missing.

**Single most important next step:** deploy the backend, then `cd frontend && npm run set-backend https://<service>.onrender.com`, `npx cap sync android`, rebuild, and re-record the APK SHA-256. Until then the store APK cannot authenticate on a real phone.

---

## 9. Exact remaining actions (owner: user / console)

1. **Deploy backend** (Render blueprint or Railway) and bake `BACKEND_URL` into the client.
2. **Run the reviewed RLS migration** `backend/migrations/2026-11-27-rls-hardening.sql` in the Supabase SQL Editor (alternatives: section-by-section; it is idempotent).
3. **Configure Play service account** (`GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`) and create the three subscription products.
4. **Host the privacy policy** and set the URL in Play Console.
5. **Complete Health Apps Declaration, Data safety, IARC, and the 12-tester × 14-day closed test.**
6. **Physical-device pass** on a real phone against the deployed HTTPS backend.
7. **Optional hardening** (not store blockers): native secure token storage, root/jailbreak detection, certificate pinning once the production domain is known, Redis-backed rate limiting, and private storage buckets if raw uploads are added.

---

## 10. v78.135 QA addendum (2026-12-05)

### Why this build exists

The v78.134 store APK shipped with `window.__NUTRI_ENV__.BACKEND_URL = ""`.
On a physical phone the only remaining API candidate was the emulator loopback
`http://10.0.2.2:3001`, so every sign-up/login waited the full 15 s wall and
failed with the raw text `wall 15000ms exceeded` plus the "Server unreachable"
banner. v78.135 is a **QA build** that fixes the failure and the misleading
errors; it is **not** the store artifact.

### Code fixes

| Fix | File | Evidence |
|-----|------|----------|
| Banner copy now names sign-in/sign-up and tells the user to check connectivity | `frontend/www/app.js` (`_niServerNotice`) | Banner text contains "sign-in, sign-up and live lookups are unavailable" |
| Real 15 s auto-retry probe against `/api/health` while the banner is visible; clears on success | `frontend/www/app.js` | `window.__niNoticeRetry` interval calls `_niApiFetch('/api/health')` |
| Transport errors mapped to actionable text; distinguishes an unconfigured build from a bad connection | `frontend/www/app.js` (`_niAuthErrorText`) | No raw `wall 15000ms exceeded` reaches the user |
| Release guard fails on empty/placeholder/non-HTTPS `BACKEND_URL`, mixed content, debug enabled, version drift, unsynced assets | `frontend/scripts/verify-release-config.js`, `npm run verify:release` | Guard PASS on v78.135 with the QA URL; ERROR on empty URL |
| Version bump | `frontend/www/index.html`, `frontend/android/app/build.gradle` | `versionName 78.135` / `versionCode 164` |

### Verification performed

| Check | Result |
|-------|--------|
| `npm run verify:release` | PASS (version 78.135 / 164, mixedContent false) |
| NIA contract suite | **48 / 48 PASS** |
| Backend suite | **72 / 72 PASS** |
| Auth acceptance E2E | **12 / 12 PASS** |
| API signup through the baked QA URL | signup 201 ? login 200 ? profile 200 ? quota 200 (trial active, 3 days) ? delete 200 ? post-delete login 401 |
| Emulator install/launch (Pixel API 36, `ni-e2e`) | installed `versionCode=164`, `versionName=78.135`; `MainActivity` resumed; no "Server unreachable" banner |

### QA artifacts (temporary tunnel, do not ship)

- APK: `D:\NutriIndex APK Latest\QA\v78.135\NutriIndex-v78.135-QA.apk`
  - 5,061,411 bytes
  - SHA-256 `D1C029AADEF45B87DCFAF39C7F7C23A15CA9369485A62E9C1CE01C6436278070`
- AAB: `D:\NutriIndex APK Latest\QA\v78.135\NutriIndex-v78.135-QA.aab`
  - 5,844,659 bytes
  - SHA-256 `BBB20F60BB25AFFC1655890553E907ECD5D4F9C4676C6F5EB6246B3341B01C77`
- Embedded backend: `https://cgi-necklace-servers-taste.trycloudflare.com` (Cloudflare quick tunnel)
- Signing cert SHA-256: `a7ba07138409771e4616a5886636dc5f21b2e614d6160ece20a44239071f5ab6` (same key as v78.134)

**Tunnel caveat:** a `trycloudflare.com` quick tunnel is ephemeral. Sign-up only
works while the local backend (port 3001) and the `cloudflared` process stay
running. This URL must never be the store build.

### To produce the real store build

```powershell
cd D:\NutriIndex-Project-StoreReady\frontend
npm run set-backend https://<permanent-https-backend>
npx cap sync android
npm run verify:release
cd android
.\gradlew.bat assembleRelease bundleRelease
```

`npm run verify:release` must print `RESULT: PASS` before the APK/AAB is
uploaded. It fails closed when `BACKEND_URL` is empty or not HTTPS.

### Still blocked (unchanged)

- Permanent HTTPS backend deploy (needs Render/Railway account or an existing URL).
- Razorpay: `RAZORPAY_KEY_ID` is still a placeholder; `/api/create-order` and
  `/api/verify-payment` return 503 `PAYMENTS_NOT_CONFIGURED`.
- Google Play Billing: service-account JSON and package name missing; products
  not created; `/api/verify-play-purchase` returns 503.
- Admin: no user has `role = 'admin'`; `ADMIN_TOKEN` is the only static
  credential. The Admin menu is gated on `role === 'admin'`.

### Source state after the QA build

`frontend/www/app.js` and the synced Android assets were reverted to
`"BACKEND_URL":""` so an ephemeral tunnel URL cannot be shipped by accident.
`npm run verify:release` therefore fails closed (`ERROR: BACKEND_URL is empty`)
until a permanent HTTPS backend is configured. The guard also rejects
trycloudflare/ngrok-style hosts unless `ALLOW_QA_TUNNEL=1` is set for a
QA-only build.

---

## 11. v78.137 QA addendum (2026-12-05) � supersedes v78.134/v78.135

The error the user kept seeing (`Server unreachable � account sync and live
lookups are unavailable� wall 15000ms exceeded`) is the **v78.134 banner text**.
v78.135 changed the wording and v78.137 is the current QA build; if that text
still appears, the phone is running v78.134. The only top-level APK in
`D:\NutriIndex APK Latest` is now `INSTALL-THIS-NutriIndex-v78.137-QA.apk`;
v78.134 and the old v78.135 QA folder were moved into `old\`.

### Additional fixes in v78.137

| Fix | Evidence |
|-----|----------|
| Auth screen shows the build number | "Build 78.137" visible in the real UI |
| Admin Token entry is visible to every signed-in user (was hidden until `role === 'admin'`, a chicken-and-egg bug) | Profile ? Admin Token visible as a normal user |
| Admin Panel opens when a token is stored; the server still enforces the token | Panel mounts with a stored token; `/api/admin/users` returns **401** for a bogus token |
| Source reverted to empty `BACKEND_URL`; guard also rejects ephemeral tunnels | `npm run verify:release` ? ERROR (empty) / ERROR (tunnel without `ALLOW_QA_TUNNEL=1`) |

### Verification for v78.137

- Release guard: PASS at build time (v78.137 / 166, mixedContent false)
- NIA contract suite: **48/48 PASS**
- Real-UI run of the shipped bundle against the tunnel:
  - signup POST `/api/auth/signup` ? **201**, notice "Account created�"
  - login POST `/api/auth/login` ? **200**, home screen "Hello, UI Tester!"
  - no "Server unreachable" banner
  - Admin Token visible; bogus token ? Admin Panel mounts but admin APIs **401**
  - disposable account deleted; post-delete login **401**
- Emulator (Pixel API 36): installed `versionCode=166` / `versionName=78.137`,
  `MainActivity` resumed, zero banner pixels

### Artifacts

- `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.137-QA.apk`
  - 5,061,705 bytes
  - SHA-256 `74F16342A77C98247631F29F4ABA66856239BC55E5AD0FF8CE4E2EC295BFC983`
- `D:\NutriIndex APK Latest\QA\v78.137\NutriIndex-v78.137-QA.aab`
  - 5,844,952 bytes
  - SHA-256 `36C7EFFF974ECFF71D4A461890CC67C7128532919452E70C0CF05D783FA45D52`

### Remaining external blockers (unchanged)

1. **Permanent HTTPS backend.** Until the backend is deployed and its URL baked
   in, every APK depends on a tunnel. This is the single remaining cause of
   "server unreachable" in the real world.
2. **Razorpay.** `RAZORPAY_KEY_ID` is still `YOUR_RAZORPAY_LIVE_KEY_ID_HERE`;
   `/api/create-order` and `/api/verify-payment` return 503
   `PAYMENTS_NOT_CONFIGURED`. The stored secret does not match the known test
   key (Razorpay API returned 401).
3. **Google Play Billing.** `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` missing,
   `GOOGLE_PLAY_PACKAGE_NAME` empty, three subscription products not created;
   `/api/verify-play-purchase` returns 503.
4. **Play Console items.** Health Apps Declaration, Data safety, IARC, privacy
   URL, 12-tester closed test, package-name verification.
5. **Admin promotion (optional).** The Admin Token path now works without it.
   To make an account a real admin, provide the email and run:
   `update public.users set role = 'admin' where email = '<email>';`

---

## 12. v78.138 QA addendum (2026-12-05) � self-identifying build

The user reported the same banner repeatedly. That text is the **v78.134**
banner; the string is not present in v78.135/v78.137/v78.138. To make a stale
install impossible to confuse with the current build, every banner now prints
the build number and the backend host it tried, and the auth screen prints the
same identity.

### Changes in v78.138

| Change | Evidence |
|--------|----------|
| Banner text includes `(build <ver> ? <host>)` | `_niServerNotice` source; string present in APK |
| Auth screen shows `Build 78.138 � <backend host>` | Real UI: `Build 78.138 � cgi-necklace-servers-taste.trycloudflare.com` |
| Version bump to 78.138 / 167 | `index.html`, `_APP_VERSION`, `build.gradle` |

### Verification for v78.138

- Release guard: **PASS** at build time (78.138 / 167, mixedContent false)
- NIA contract suite: **48/48 PASS**
- APK/AAB content: tunnel baked, self-id banner present, v78.134 text **absent**
- Real UI run of the shipped bundle:
  - auth screen identity line correct
  - signup POST `/api/auth/signup` ? **201**, notice "Account created�"
  - login POST `/api/auth/login` ? **200**, home `v78.138` / "Hello, QA Auto!"
  - account deleted; post-delete login **401**
- Emulator (Pixel API 36): `versionCode=167` / `versionName=78.138`,
  `MainActivity` resumed, **0** red-banner pixels

### Artifacts (v78.138)

- `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.138-QA.apk`
  - 5,062,041 bytes
  - SHA-256 `679BCC0FC2353B9B36D34E54B35CF034E80DF74BBD258639B37800FCB2B78A73`
- `D:\NutriIndex APK Latest\QA\v78.138\NutriIndex-v78.138-QA.aab`
  - 5,845,285 bytes
  - SHA-256 `8B569599AE5E7AEA2D777D8F64D02BCAF3DCEF602007BB28FDFDB284239B8BC2`
- Copy for phone transfer:
  `C:\Users\kkart\OneDrive\Documents\New OpenCode Project\INSTALL-THIS-NutriIndex-v78.138-QA.apk`
- Install note: `C:\Users\kkart\OneDrive\Documents\New OpenCode Project\NUTRIINDEX-INSTALL-v78.138.txt`

v78.137 and older installers moved to `D:\NutriIndex APK Latest\old\`.

### Install requirement

The user must **uninstall the old app first**, then install v78.138. The login
screen must show `Build 78.138 � cgi-necklace-servers-taste.trycloudflare.com`.
If it does not, the old build is still running.

### Remaining external blockers (unchanged, cannot be faked)

1. **Permanent HTTPS backend.** No deploy credentials exist on this machine
   (no Render/Railway/Fly/Vercel token, no Supabase CLI login). The tunnel dies
   when the developer machine stops. This is the single remaining cause of
   "server unreachable" in real-world use.
2. **Razorpay.** `RAZORPAY_KEY_ID` still `YOUR_RAZORPAY_LIVE_KEY_ID_HERE`;
   `/api/create-order` and `/api/verify-payment` return 503
   `PAYMENTS_NOT_CONFIGURED`. Stored secret does not match the known test key.
3. **Google Play Billing.** Service-account JSON missing, package name empty,
   three subscription products not created; `/api/verify-play-purchase` ? 503.
4. **Play Console.** Health Apps Declaration, Data safety, IARC, privacy URL,
   12-tester closed test.
5. **RLS migration.** Authored but not executed; no direct Postgres/SQL
   credential is available, only the Supabase REST/service key.
6. **Admin promotion (optional).** Token path works without it.

---

## 13. Render deployment readiness (2026-12-05)

The backend is ready for a permanent Render deploy. No code changes were needed
for Render itself; the additions are deployment assets only.

### Added

| File | Purpose |
|------|---------|
| `render.yaml` | Render Blueprint: Docker service, Singapore region, `/api/health/live` health check, all env keys declared (`sync: false` for secrets) |
| `backend/Dockerfile.render` | Dockerfile with paths relative to `backend/`, so Render's build context stays small (`.dockerignore` applies) |
| `RENDER-DEPLOY.md` | Step-by-step: push to GitHub, create the service, env var table, verification, free-tier cold-start warning |

### Verified

- `render.yaml` parses as valid YAML; 1 service, 16 env vars, Docker runtime,
  `dockerContext: ./backend`, `dockerfilePath: ./backend/Dockerfile.render`,
  `healthCheckPath: /api/health/live`.
- Production-mode simulation with `NODE_ENV=production`, `TRUST_PROXY=1`,
  injected `PORT=3101`:
  - `GET /api/health/live` ? **200** `{"ok":true}`
  - `GET /api/health` ? **200** `{"ok":true,"db":"connected"}`
  - startup log: `Supabase connected OK`
- Docker itself is not installed on this machine, so the image build could not
  be run locally; the Dockerfile is the existing production image with
  context-relative COPY paths and its inputs (`package.json`,
  `package-lock.json`, `*.js`) all exist in `backend/`.

### Important

- Free Render instances sleep after ~15 min; the first request can take 30-60 s,
  longer than the app's 15 s wall. Use a paid instance or a 10-minute keep-alive
  ping to `/api/health/live`.
- Do **not** commit `backend/.env`; the root `.gitignore` already excludes it.
- CORS needs no change for the Capacitor app (`https://localhost` and
  `capacitor://localhost` are built-in defaults).

### Next

When the user supplies `https://<service>.onrender.com`:

1. `npm run set-backend https://<service>.onrender.com`
2. `npm run verify:release` (must PASS without `ALLOW_QA_TUNNEL`)
3. Run NIA / backend / auth suites.
4. Build signed APK/AAB, verify signup/login against Render.
5. Update this checklist and hand over the final store artifact.

---

## 14. v78.140 QA addendum (2026-12-05) � diagnostics + fresh APK

The diagnostics overlay on the Home screen was dead code: `setDiag` was never
called, so the overlay could not be opened. v78.140 wires the version badge to
it and adds backend visibility.

### Changes in v78.140

| Change | Evidence |
|--------|----------|
| Version badge is tappable and opens Diagnostics | `onClick: () => setDiag(true)` on the badge |
| Diagnostics shows backend URL and status | Real UI: `Backend: https://�trycloudflare.com`, `Backend status: ok` |
| "Test AI providers (live)" now probes the backend first | Real UI output: `Backend �: HTTP 200`, `OpenFoodFacts: HTTP 200` |
| Version bump to 78.140 / 169 | `index.html`, `_APP_VERSION`, `build.gradle` |

### Verification for v78.140

- Release guard: **PASS** at build time (78.140 / 169, mixedContent false)
- NIA contract suite: **48/48 PASS**
- APK/AAB content: tunnel baked, diagnostics strings present, v78.134 text absent
- Real UI run of the shipped bundle:
  - auth screen: `Build 78.140 � cgi-necklace-servers-taste.trycloudflare.com`
  - signup **201**; login **200**; home `v78.140` / "Hello, QA Diag!"
  - Diagnostics opens; `Backend status: ok`; live probe `Backend �: HTTP 200`
  - account deleted; post-delete login **401**
- Emulator (Pixel API 36): `versionCode=169` / `versionName=78.140`, zero banner pixels

### Artifacts (v78.140)

- `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.140-QA.apk`
  - 5,062,188 bytes
  - SHA-256 `846A7EB0BE74EDBD2D5D195D723B99373C140B6DCDA6036745B80D69A84D1BCE`
- `D:\NutriIndex APK Latest\QA\v78.140\NutriIndex-v78.140-QA.aab`
  - 5,845,434 bytes
  - SHA-256 `A37F1E689F40F48E1FB0D38333AC38571F7CEB956F2588625BB8E7E00CA5C175`
- OneDrive copy:
  `C:\Users\kkart\OneDrive\Documents\New OpenCode Project\INSTALL-THIS-NutriIndex-v78.140-QA.apk`
- Install note:
  `C:\Users\kkart\OneDrive\Documents\New OpenCode Project\NUTRIINDEX-INSTALL-v78.140.txt`

v78.138 and older installers moved to `old\`; the old OneDrive copy moved to
`old APKs\`.

### Render status

- `https://nutriindex-backend.onrender.com` is not live yet (Cloudflare 404),
  so no Render URL could be baked in.
- Deployment assets remain ready: `render.yaml`, `backend/Dockerfile.render`,
  `RENDER-DEPLOY.md`.
- Source is back to an empty `BACKEND_URL`; guard fails closed.

### Remaining external blockers (unchanged)

1. Permanent HTTPS backend (Render deploy + URL).
2. Razorpay live keys (payments return 503 until set).
3. Google Play Billing service account + products.
4. Play Console declarations / IARC / privacy URL / closed test.
5. RLS migration execution (no direct SQL credential).

## 15. v78.141 QA addendum (2026-12-06) - four reported bugs fixed

Fixes the four reported defects: excessive loading on every action, scan
results shown as unverified across the 8 scan modes, wrong-category
alternatives (biscuit -> seeds / juice), and non-working back/previous buttons.

### Changes in v78.141

| Area | Change | Evidence |
|------|--------|----------|
| Loading | Vision and OCR run in parallel; vision budget 45s free / 60s paid; OCR defers its text-AI call (`skipTextAi`) | Source: `_ocrP` / `_ocrP1` start before `callGeminiAI`; `niaOcrLabelAi(..., { skipTextAi: true })` |
| Loading | Free AI gate trusts a fresh server quota (`__niQuotaInfo.remaining.ai`) before the local counter | Source: `_freeAiAllowedNow` reads `__niQuotaInfo` |
| Unverified scans | New `niEnrichFromVerified()` fills only missing ingredients/nutrition from verified DBs with a name/brand overlap guard | Source + `node --check`; called in main image path and barcode fallback |
| Alternatives | `niAltSameCategory()` adds a sub-category gate; biscuit vs seeds/juice rejected, biscuit vs biscuit kept | New test `BEHAVIOR: sub-category gate ...` passes |
| Back button | One shared `__niGoBack` dismisses limit modal, ingredient alert, scan report, scanner, then pops history | New test asserts overlay order before `goBack()` |
| Back button | Capacitor `backButton` listener retries attaching up to 40 x 500 ms | Source: `var _attach = function` + retry interval |
| Navigation | Repeated taps on the same card no longer stack duplicate screens | `navigate` dedupes identical screen + identity |
| Version | 78.141 / 170 | `index.html`, `_APP_VERSION`, `build.gradle` |

### Verification for v78.141

- Release guard: **PASS** at build time with `ALLOW_QA_TUNNEL=1`
  (78.141 / 170, mixedContent false; QA tunnel warning shown)
- NIA contract suite: **50/50 PASS** (was 48; added sub-category gate test and
  v78.141 wiring test)
- `node --check www/app.js`: clean
- APK content (unzipped `assets/public/app.js`): `niEnrichFromVerified`,
  `_niBackRef`, `window.__niGoBack`, `__niQuotaInfo`, `skipTextAi: true`,
  `_niAltSubcatText`, the tunnel URL and `v78.141` all present
- Live web UI (served bundle, real backend via tunnel):
  - Search -> product card -> **Product Detail**
  - `window.__niGoBack()` returned `true` -> back to Explore
  - Settings -> More -> **Language** -> `__niGoBack()` -> back to More
  - AI consent modal accepted
- Emulator (Pixel API 36): installed `versionCode=170` / `versionName=78.141`,
  launched, hardware Back pressed -> app stays focused (never exits)
- Source reverted to empty `BACKEND_URL` after the build; guard now fails
  closed (`ERROR: BACKEND_URL is empty`)
- QA/test accounts removed from Supabase Auth (11 real users remain)

### Artifacts (v78.141)

- `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.141-QA.apk`
  - 5,066,776 bytes
  - SHA-256 `606D0E1AD34F1391B1612860C1CBDBAB4794FE40F2592BF4F869A2F6C6E726B6`
- `D:\NutriIndex APK Latest\QA\v78.141\NutriIndex-v78.141-QA.aab`
  - 5,850,038 bytes
  - SHA-256 `666DA58C3C04646E679094D5C578957D252D5C1829C8AF6D21FA6F54519D7CF1`
- OneDrive copy:
  `C:\Users\kkart\OneDrive\Documents\New OpenCode Project\INSTALL-THIS-NutriIndex-v78.141-QA.apk`
- QA readme: `D:\NutriIndex APK Latest\QA\v78.141\README.md`

v78.140 installer moved to `old\`.

### Tunnel used by this QA build

`https://imaging-himself-planets-boxing.trycloudflare.com` (live at build time;
`/api/health` -> `{"ok":true,"db":"connected"}`). It stops working when the
developer machine's backend/cloudflared stop. **Not a store build.**

### Remaining external blockers (unchanged)

1. Permanent HTTPS backend (Render deploy + URL).
2. Razorpay live keys (payments return 503 until set).
3. Google Play Billing service account + products.
4. Play Console declarations / IARC / privacy URL / closed test.
5. RLS migration execution (no direct SQL credential).

---

## 16. v78.142 / v78.143 QA addendum (2026-12-06) — mode-aware lookup + runtime backend discovery

Supersedes v78.141 for the install artifact. Fixes the reported
**"Server unreachable — sign-in, sign-up and live lookups are unavailable"**
screen, plus the medicine/cosmetic scans that stayed unverified because only
the food database was queried.

### 16.1 Changes

| Area | Change | File |
|------|--------|------|
| Server unreachable | Runtime backend discovery: the app reads the current backend URL from the public, read-only Supabase Storage object `ni-config/backend-url.json` on launch | `frontend/www/app.js` (`_NI_CONFIG_OBJECT_URL`, `_niDiscoverBackend`, `_niAwaitDiscovery`) |
| Server unreachable | A discovered URL is used only when the baked URL is empty or an ephemeral tunnel; a permanent deployed origin always wins | `frontend/www/app.js` (`_niApiCandidates`, `_buildIsTunnel`) |
| Server unreachable | `_niApiFetch` resolves discovery before choosing a candidate (first call ≤ 3.5 s; later calls instant) | `frontend/www/app.js` |
| Server unreachable | A failed discovery is retried every 15 s, so a launch without connectivity heals by itself | `frontend/www/app.js` (`_niDiscoveryCache`) |
| Server unreachable | Banner and login footer now name the host actually being tried (discovered host wins over a stale baked tunnel) | `frontend/www/app.js` (`_niServerNotice`, login footer) |
| Publishing | New script uploads/verifies the current URL and refuses non-HTTPS or placeholder values | `scripts/publish-backend-url.js` |
| Unverified scans | Scan mode (`medicine` / `cosmetics` / `food`) is sent to the verified lookup; medicine → OpenFDA, cosmetics → OpenBeautyFacts first, food → OpenFoodFacts | `frontend/www/app.js` (`fetchOpenFoodFactsSearch(query, opts)`, `niEnrichFromVerified`, `niaOcrOffIdentify`), `backend/index.js` (`/api/product-search` mode hint) |
| Unverified scans | Backend cache is per-mode (`modeHint|query`) so a medicine answer can never be served to a food query | `backend/index.js` |
| Honesty gate | Unchanged: no evidence still renders "unverified"; nothing is guessed | `frontend/www/app.js` |
| Version | 78.143 / 172 | `index.html`, `_APP_VERSION`, `build.gradle` |

### 16.2 Verification (executed)

| Check | Result |
|-------|--------|
| `node --check frontend/www/app.js`, `node --check backend/index.js` | PASS |
| Frontend contract suite (`frontend/tests/nia-schema.test.js`) | **52/52 PASS** (added v78.142 mode test + v78.143 discovery test) |
| Backend suite (`backend/test`, live Supabase for some cases) | **73/73 PASS** (added `product-search-mode.test.js`) |
| Auth acceptance E2E through the exact tunnel host used by the APK (`NI_TEST_BASE=https://possession-franklin-expected-polar.trycloudflare.com`) | **12/12 PASS** (signup, duplicate email, validation, wrong password, login, GoTrue token check, server profile row, session reuse, logged-out 401, cleanup) |
| Live mode-aware search via the tunnel | `Dove Beauty Bar` + cosmetics → `beauty-legacy`, 10 hits; `ice cream` + food → `off-search`, 10 hits; `Maggi Noodles` + food → 10 hits |
| Public discovery object | `GET /storage/v1/object/public/ni-config/backend-url.json` → 200 with the live URL |
| **Dead-tunnel recovery proof (on emulator)** | APK built with the dead host `imaging-himself-planets-boxing.trycloudflare.com` baked in launched with **no banner**; footer showed the discovered live host `possession-franklin-expected-polar.trycloudflare.com` |
| Final APK on emulator | `versionCode=172` / `versionName=78.143`, launched cleanly, footer `Build 78.143 · possession-franklin-expected-polar.trycloudflare.com`, no "Server unreachable" banner |
| Hardware Back (final APK) | App stays focused (`MainActivity`), never exits |
| logcat (final APK) | No `FATAL EXCEPTION` / `Uncaught` / `SyntaxError` / `ReferenceError` |
| APK content (unzipped `assets/public/app.js`) | `_niDiscoverBackend`, `_niAwaitDiscovery`, `ni-config/backend-url.json`, `await _niAwaitDiscovery()`, `_buildIsTunnel`, the live tunnel URL, `v78.143` all present; the dead tunnel URL absent |
| `index.html` in APK | `app-version 78.143`, loading badge `v78.143`, `app.js?v=78.143` |
| Release guard with `ALLOW_QA_TUNNEL=1` | PASS (78.143 / 172, mixedContent false; QA tunnel warning) |
| Release guard with source URL empty (after build) | Fails closed: `ERROR: BACKEND_URL is empty` |

### 16.3 Artifacts (v78.143)

- `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.143-QA.apk`
  - 5,069,294 bytes
  - SHA-256 `3EC8D4AFD95F3C66366580FF378BB0E4C2D30F1C742817F4FA621C560E84EFEC`
- `D:\NutriIndex APK Latest\QA\v78.143\NutriIndex-v78.143-QA.apk` (same hash)
- `D:\NutriIndex APK Latest\QA\v78.143\NutriIndex-v78.143-QA.aab`
  - 5,852,555 bytes
  - SHA-256 `D7B43398B4796E6561459200D12B8BC6562391652AEDF2F74E77B29E6FF1850F`
- OneDrive copy:
  `C:\Users\kkart\OneDrive\Documents\New OpenCode Project\INSTALL-THIS-NutriIndex-v78.143-QA.apk`
- Install note:
  `C:\Users\kkart\OneDrive\Documents\New OpenCode Project\NUTRIINDEX-INSTALL-v78.143.txt`
- QA readme: `D:\NutriIndex APK Latest\QA\v78.143\README.md`

v78.141 installer moved to `D:\NutriIndex APK Latest\old\`.

### 16.4 Tunnel used by this QA build

`https://possession-franklin-expected-polar.trycloudflare.com`
(`/api/health` → `{"ok":true,"db":"connected"}` at build time).

Runtime discovery means a tunnel restart no longer requires a new APK — after
the tunnel restarts, run:

```
node scripts/publish-backend-url.js https://<new-tunnel>.trycloudflare.com
```

Installed v78.143 apps pick the new URL up on their next launch (or within
15 s of a failed lookup). This is still a QA mechanism, **not** a store build.

### 16.5 Remaining external blockers (unchanged)

1. Permanent HTTPS backend (Render/Railway/Fly deploy + URL). Until then the
   discovery object points at an ephemeral tunnel and the tunnel still depends
   on the developer machine running.
2. Razorpay live keys — `/api/create-order`, `/api/verify-payment` return
   `503 PAYMENTS_NOT_CONFIGURED`.
3. Google Play Billing service-account JSON + products — `/api/verify-play-purchase`
   returns 503.
4. Play Console: Health Apps Declaration, Data safety, IARC, privacy URL,
   12-tester closed test.
5. RLS migration authored but not executed (no direct Postgres/SQL credential).

---

## 17. v78.144 QA addendum (2026-12-06) — same report was the old 78.141 APK

### 17.1 What the new screenshot actually showed

The report was again **"Server unreachable — sign-in, sign-up and live lookups
are unavailable"** with **"Cannot reach the account server."** on the login
form. The banner in the screenshot identified itself as:

```
(build 78.141 → imaging-himself-planets-boxing.trycloudflare.com)
```

So the device was running **v78.141**, whose baked hostname is dead. v78.143
(which fixes exactly this) was not the installed app. The v78.141 installer was
still sitting next to the v78.143 one in the phone-transfer folder, so the old
file could be tapped again.

### 17.2 Actions taken

| Action | Detail |
|--------|--------|
| Removed the wrong files | `INSTALL-THIS-NutriIndex-v78.141-QA.apk` and `...v78.143-QA.apk` moved out of the OneDrive phone folder into `old APKs\`; only v78.144 is offered |
| New version to avoid ambiguity | **78.144 / 173** so the footer proves which build is installed |
| Install note rewritten | `NUTRIINDEX-INSTALL-v78.144.txt` states that "Build 78.141" means the old file |
| Backend bug fixed | Account deletion used `eq('id', uid)` for every table (see 17.3) |

### 17.3 Account-deletion bug (found in the live log, fixed)

Live log lines before the fix:

```
[account] delete scans skipped: Could not find the table 'public.scans'
[account] delete subscriptions skipped: invalid input syntax for type bigint
[account] delete profiles skipped: Could not find the table 'public.profiles'
```

The loop deleted `eq('id', uid)` on every table. Only `users` is keyed by `id`;
`subscriptions`, `scan_history` and `usage_counters` use `user_id`, and
`subscriptions.id` is a bigint. The Auth user was removed but the user's data
rows were left behind. It also referenced two tables that do not exist and never
touched quota/referral rows.

Fix (`backend/index.js`, `/api/account`): a data-driven list with the correct
column per table — `scan_history.user_id`, `usage_counters.user_id`,
`system_logs.user_id` (the quota fallback store), `referral_credits`
(`referrer_user_id` and `referred_user_id`), `referral_codes.user_id`,
`subscriptions.user_id`, `users.id`. Missing-table codes (`PGRST205`,
`PGRST106`, `42P01`) stay silent. `orders`/`payments` are retained as disclosed.
Contract tests: `backend/test/account-delete.test.js` (3 tests).

### 17.4 Verification (executed)

| Check | Result |
|-------|--------|
| Frontend contract suite | **52/52 PASS** |
| Backend suite | **76/76 PASS** (73 + 3 account-deletion tests) |
| Auth E2E through the tunnel | **12/12 PASS** |
| **On-device UI login, v78.144** | Typed a real email/password on the emulator, tapped Sign In, home screen loaded (`Hello, UI Login Check!`, v78.144 badge). Backend log: `login 200`, `profile 200`, `subscription 200`, `quota 200` |
| Account deletion through the tunnel | `DELETE /api/account` → `{"ok":true,"deleted":true}`; login after delete → 401; no warnings in the error log |
| Stale-session invalidation | The session of the deleted test account was rejected on next launch and the app returned to the login screen |
| Final APK on emulator | `versionCode=173` / `versionName=78.144`, footer `Build 78.144 · possession-franklin-expected-polar.trycloudflare.com`, no banner |
| Hardware Back (final APK) | App stays focused (`MainActivity`), never exits |
| logcat (final APK) | No `FATAL EXCEPTION` / `Uncaught` / `SyntaxError` / `ReferenceError` |
| APK content | Discovery functions, live tunnel URL, `v78.144` present; dead tunnel URL absent |
| Release guard `ALLOW_QA_TUNNEL=1` | PASS (78.144 / 173) |
| Release guard after revert | Fails closed: `ERROR: BACKEND_URL is empty` |
| QA accounts | Both disposable accounts deleted; login after delete 401 |

### 17.5 Artifacts (v78.144)

- `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.144-QA.apk`
  - 5,069,293 bytes
  - SHA-256 `EB30B02B47AC441F600E51CCD003BD3992DD0F716F30CC369F620BFF3C103C34`
- `D:\NutriIndex APK Latest\QA\v78.144\NutriIndex-v78.144-QA.apk` (same hash)
- `D:\NutriIndex APK Latest\QA\v78.144\NutriIndex-v78.144-QA.aab`
  - 5,852,558 bytes
  - SHA-256 `9EC7F61B363259C8BAFE1E300BEEA9663F4EF20B641F2C8F4736EC51E4C0CBF8`
- OneDrive (only current build in the root):
  - `C:\Users\kkart\OneDrive\Documents\New OpenCode Project\INSTALL-THIS-NutriIndex-v78.144-QA.apk`
  - `C:\Users\kkart\OneDrive\Documents\New OpenCode Project\NutriIndex-v78.144-NEW-INSTALL-THIS.apk` (same file)
- Install note: `...\NUTRIINDEX-INSTALL-v78.144.txt`
- QA readme: `D:\NutriIndex APK Latest\QA\v78.144\README.md`

v78.141 and v78.143 installers are in `D:\NutriIndex APK Latest\old\` and
`...\OneDrive\...\old APKs\`.

### 17.6 Still pending (needs owner action, not code)

1. **Install v78.144 on the phone** — the reported device was still on v78.141.
2. Permanent HTTPS backend (Render/Railway/Fly deploy + URL).
3. Razorpay live keys → payment endpoints 503.
4. Play Billing service account + products → 503.
5. Play Console declarations / IARC / privacy URL / 12-tester closed test.
6. Quota RPC migration `get_daily_usage` (and the `usage_counters` table) not
   applied — the service uses the documented `system_logs` fallback and logs one
   warning; applying the migration removes the warning and enables the atomic
   path.
7. RLS migration authored but not executed (no direct Postgres/SQL credential).

---

## 18. v78.145 QA addendum (2026-12-06) - resume recovery + final staged artifacts

### 18.1 What changed since v78.144

v78.144 fixed the reported login failure (runtime backend discovery) and the
account-deletion bug. One gap remained: a WebView pauses its timers while the
app is in the background, so the banner retry (every 15 s after a failed
lookup) could stall, and a tunnel republished while the app was asleep was only
picked up on the next manual action.

v78.145 adds a foreground probe (`_niOnResumeProbe` in `frontend/www/app.js`):

- Wired to both `document.visibilitychange` (visible) and the Capacitor
  `appStateChange` event (`isActive`).
- Calls `_niAwaitDiscovery(true)` to force a fresh lookup of
  `ni-config/backend-url.json`, then probes `/api/health`.
- Result: an app opened offline recovers as soon as connectivity returns, and a
  tunnel that was republished while the app was backgrounded is picked up
  without an APK update.

Contract test added to `frontend/tests/nia-schema.test.js`:
`SOURCE CONTRACT: v78.145 resume probe re-checks discovery and health`.

### 18.2 Version and build

- `versionCode 174` / `versionName "78.145"` (`frontend/android/app/build.gradle`)
- `frontend/www/index.html` and the loading screen show `78.145`
- Release guard PASS with `ALLOW_QA_TUNNEL=1` (warning: ephemeral tunnel)
- After build, the source `BACKEND_URL` was reverted to empty, `cap sync`
  re-run, and the guard fails closed:

```
  version      : 78.145 / 174
  BACKEND_URL  : (empty)
  ERROR: BACKEND_URL is empty. Run: npm run set-backend https://<your-service>.onrender.com
```

The shipped APK keeps the QA tunnel URL baked in (permitted because
`ALLOW_QA_TUNNEL=1` was set at build time); the repository source is empty so a
store build cannot ship a tunnel address by accident.

### 18.3 Verification (executed in this pass)

| Check | Result |
|-------|--------|
| `node --check frontend/www/app.js` | OK |
| `node --check backend/index.js` | OK |
| Frontend contract suite | **53/53 PASS** (added resume-probe contract) |
| Backend suite | **76/76 PASS** |
| Auth E2E through the tunnel | **12/12 PASS** |
| On-device UI login, v78.145 | Typed a real email/password on the emulator, tapped Sign In, home screen loaded (`Hello, UI Login Check!`, v78.145 badge). Backend log: `login 200`, `profile 200`, `subscription 200`, `quota 200` |
| Background -> foreground | Home screen resumed, no banner, correct host shown |
| Account deletion through the tunnel | `DELETE /api/account` -> `{"ok":true,"deleted":true}`; no account warnings in the error log |
| Hardware Back | App stays focused (`MainActivity`), never exits |
| logcat | No `FATAL EXCEPTION` / `Uncaught` / `SyntaxError` / `ReferenceError` |
| APK content | Discovery + resume probe + live tunnel URL + `v78.145` present; dead tunnel URL absent |
| Staged APK hash | verified after staging (see 18.4) |

### 18.4 Artifacts (v78.145)

- `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.145-QA.apk`
  - 5,069,650 bytes
  - SHA-256 `7DDADC0B173D06CC42790E07610A30E8FD8CF59C6D98264133E029302AC79928`
- `D:\NutriIndex APK Latest\QA\v78.145\NutriIndex-v78.145-QA.apk` (same hash)
- `D:\NutriIndex APK Latest\QA\v78.145\NutriIndex-v78.145-QA.aab`
  - 5,852,916 bytes
  - SHA-256 `5E06AFE6CE8A0AE0FF58AFB6D1BBF2CD37B4D43DFAC0CD7EF1CD0BF9B148AB7F`
- `D:\NutriIndex APK Latest\QA\v78.145\README.md`
- OneDrive phone-transfer folder (only v78.145 remains in the root):
  - `C:\Users\kkart\OneDrive\Documents\New OpenCode Project\INSTALL-THIS-NutriIndex-v78.145-QA.apk`
  - `...\NutriIndex-v78.145-NEW-INSTALL-THIS.apk` (same file)
  - `...\NUTRIINDEX-INSTALL-v78.145.txt`

v78.141, v78.143 and v78.144 installers/notes were moved to
`D:\NutriIndex APK Latest\old\` and `...\OneDrive\...\old APKs\`.

### 18.5 How to tell the right build is installed

The login footer must read:

```
Build 78.145 - possession-franklin-expected-polar.trycloudflare.com
```

A footer showing 78.141 / 78.143 / 78.144 means an old APK was installed again.

### 18.6 Still pending (needs owner/external action, not code)

1. **Install v78.145 on the phone** - the last user screenshot was build 78.141.
2. Permanent HTTPS backend (Render/Railway/Fly deploy + URL). Until then the
   discovery object points at an ephemeral tunnel and the tunnel depends on the
   developer machine running.
3. Razorpay live keys -> `/api/create-order`, `/api/verify-payment` return
   `503 PAYMENTS_NOT_CONFIGURED`.
4. Google Play Billing service-account JSON + products ->
   `/api/verify-play-purchase` returns 503.
5. Play Console: Health Apps Declaration, Data safety, IARC, privacy URL,
   12-tester closed test.
6. Quota RPC migration `get_daily_usage` (and the `usage_counters` table) not
   applied - the service uses the documented `system_logs` fallback and logs one
   warning; applying the migration removes the warning and enables the atomic
   path.
7. RLS migration authored but not executed (no direct Postgres/SQL credential).

## 19. v78.147 QA addendum (2026-12-07) - back-button overlay fix, legal pages, store audits

### 19.1 What changed since v78.145

- **Camera Access overlay now closes on Back.** The scanner pre-permission
  rationale is a raw DOM dialog (outside React), so the hardware/in-app back
  routine could not see it: Back closed the scanner underneath and left the
  dialog pinned over the dashboard. It now registers a global closer
  (`window.__niCamRationaleClose`), cleans up on scanner unmount, responds to
  Escape, and is dismissed first by `goBack` and the hardware-back handler.
  Close is idempotent and only clears the registry if it still owns the dialog.
- **Tunnel app launches were calling a dead demo host.** The placeholder test
  `indexOf('example.com') === -1` also matched real hosts whose name contains
  the substring (a trycloudflare host tripped it), so a configured build could
  be treated as unconfigured. Replaced with one shape validator
  (`_niBackendConfigured`): https only, real dotted host, no reserved/demo
  hosts. Uses regex parsing, not `URL`, because the test vm lacks it.
- **Device caches have named helpers.** `clearLocalStorage()` /
  `clearSessionStorage()` now wipe the session, data cache and any pending
  captured photo on logout, so a second account cannot read the first
  account's scans.
- **Public legal pages on the backend.** `/privacy-policy` (and `/privacy`),
  `/terms`, `/support`, `/data-deletion` are served as real HTML with their own
  CSP override, because the global API CSP is `default-src 'none';
  style-src 'none'`. Content now discloses Google Play Billing, Razorpay (web),
  Supabase, AI providers, retention and children's privacy.
- **Listing URLs and native strings sync.** `scripts/sync-metadata-urls.js
  <origin>` rewrites every store URL, both descriptions and the Android
  `strings.xml` legal URLs in one command.
- **Needless placeholder substring removed** from the email hint
  (`you@yourprovider.com`), clearing the guard's placeholder finding.

### 19.2 Version and build

- `versionName 78.147`, `versionCode 176` (Node-written, no BOM).
- `index.html` 5 occurrences of 78.147, `build.gradle` 1/1, no stale 78.146.
- `cap sync android` run after the web changes.

### 19.3 Audits

| Audit | Result |
|-------|--------|
| Apple metadata (`metadata/en-US --check-urls`) | **critical=0 high=0 medium=0 low=0** |
| Google metadata (`metadata/android/en-US --check-urls --platform google`) | **critical=0 high=0 medium=0 low=0** |
| Compliance guard (v2.5.7, `frontend/android`) | **critical=0 high=0 medium=2** |

Remaining guard findings, both non-code / owner action:

- `GOOGLE-PLAY-CHARGEBACK-LIABILITY` (medium, `app/build.gradle:69`): handle
  `PendingRefundReviewNotification` and call the Review Refund API within 24h.
- `GOOGLE-12-TESTER-RULE` (medium): a new personal Play account needs 12 testers
  for 14 consecutive days before production.

Cleared in this pass: `BOTH-PLACEHOLDER`, `GOOGLE-MISSING-PRIVACY-POLICY`,
`WEB-LOCAL-STORAGE`, `WEB-SESSION-STORAGE`.

### 19.4 Verification (executed in this pass)

| Check | Result |
|-------|--------|
| `node --check frontend/www/app.js` | OK |
| `node --check backend/index.js` | OK |
| Frontend contract suite | **61/61 PASS** (added camera-overlay, storage-helper, backend-validator contracts) |
| Backend suite | **76/76 PASS** |
| Legal routes (localhost) | `/privacy-policy` 200 2725B, `/terms` 200 2913B, `/support` 200 1904B, `/data-deletion` 200 2083B, `/privacy` 200; per-route CSP present |
| Legal routes (tunnel, --resolve) | all four `200 text/html; charset=utf-8` |
| Release config guard (`ALLOW_QA_TUNNEL=1`) | PASS (warns ephemeral tunnel + empty Razorpay key) |
| Fresh install, v78.147 | `pm clear` then launch: login footer `Build 78.147 - msgid-kay-filling-processes.trycloudflare.com`, no unreachable banner |
| Valid login | `qaui1796568033@nutriindex.test` -> dashboard `Hello, UI Login Check!`, v78.147 badge |
| Invalid login | `Invalid email or password.` rendered, no crash |
| Back on scanner rationale | 1st Back dismissed the Camera Access dialog; 2nd Back closed the scanner -> clean dashboard, no leftover overlay; app still focused |
| logcat | No `FATAL EXCEPTION` / `Uncaught` / `SyntaxError` / `ReferenceError` |

### 19.5 Artifacts (v78.147)

- `frontend/android/app/build/outputs/apk/release/app-release.apk`
  - 5,076,474 bytes
  - SHA-256 `070D51B4A53B05C04A5E6304DBA5E53F50164632B09B8A5FB8D1F86B49970D1D`
- `frontend/android/app/build/outputs/bundle/release/app-release.aab`
  - 5,851,465 bytes
  - SHA-256 `6F303868047CB4A3BFC87352BE5A0DC2BA858961403159F2C458B84D8C84CABD`
- Signer cert SHA-256 `a7ba07138409771e4616a5886636dc5f21b2e614d6160ece20a44239071f5ab6`
- Staged copies: `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.147-QA.apk`
  and `D:\NutriIndex APK Latest\QA\v78.147\` (APK + AAB + README).

### 19.6 Still pending (needs owner/external action, not code)

1. **Permanent HTTPS backend** (Render/Railway/Fly/Vercel). No CLI login or
   deploy token exists for any of them, and `nutriindex-api.onrender.com` is not
   deployed. Until then the published discovery object and the listing URLs
   point at an ephemeral tunnel that dies with this machine.
2. **Google Play Billing**: service-account JSON + products missing ->
   `/api/verify-play-purchase` returns 503, so a reviewer cannot complete a
   purchase.
3. **Razorpay live keys** (web only): `/api/create-order` and
   `/api/verify-payment` return 503 `PAYMENTS_NOT_CONFIGURED`.
4. **Play Console**: Health Apps Declaration (8 Health Connect permissions),
   Data safety form, IARC rating, privacy URL entry, demo/reviewer access,
   12-tester closed test.
5. **Quota RPC migration** `get_daily_usage` + `usage_counters` not applied
   (system_logs fallback with one warning).
6. **RLS migration** authored but not executed (no direct Postgres credential).
7. **Xiaomi MiMo-V2-Flash** live integration cannot be verified:
   `MIMO_API_KEY` is absent; the backend uses NVIDIA/Gemini/Groq.


## 20. v78.148 (08-12-2026) � auth fixes verified on device

### 20.1 Build

| Item | Value |
|---|---|
| versionName / versionCode | `78.148` / `177` |
| Built | 08-12-2026 08:31:08 |
| APK | `frontend/android/app/build/outputs/apk/release/app-release.apk` � 5,076,608 B, SHA-256 `BE56164A7F08294C2DDB8E36026E46D512A2C0FFFA7EF8C622472FD2EF547E28` |
| AAB | `frontend/android/app/build/outputs/bundle/release/app-release.aab` � 5,851,595 B, SHA-256 `5E00E5803446B405363F583996476044E09A55E745BE25136A98198709AA26F2` |
| Signer cert SHA-256 | `a7ba07138409771e4616a5886636dc5f21b2e614d6160ece20a44239071f5ab6` |
| Release guard | `ALLOW_QA_TUNNEL=1 node scripts/verify-release-config.js` (from `frontend/`) -> `RESULT: PASS` |
| Backend | `node index.js` :3001, `Supabase connected OK` |
| Tunnel | `https://notebooks-independently-models-sequences.trycloudflare.com`, `/api/health` -> `{"ok":true,"db":"connected"}` |
| Discovery object | `ni-config/backend-url.json` republished to the new tunnel, public read verified |
| Staged | `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.148-QA.apk` and `D:\NutriIndex APK Latest\QA\v78.148\` (APK + AAB + README) |

### 20.2 Device evidence (emulator `ni-e2e`, 1080x2400)

| Check | Result | Evidence |
|---|---|---|
| Fresh install | PASS | `pm clear` + launch -> login, footer `Build 78.148 - notebooks-independently-models-sequences.trycloudflare.com` |
| Empty sign-up validation | PASS | 5 required errors shown, referral (optional) silent, backend log **0 requests** |
| **Sign-up never auto-logs-in** | PASS | `POST /api/auth/signup 201 2116ms`, no `/api/auth/login`, message "Account created. Please sign in with your email and password." |
| Valid login | PASS | `POST /api/auth/login 200 1044ms`, `GET /api/profile 200`, `GET /api/subscription/... 200`, `GET /api/quota 200`, dashboard `Hello, QA signup check!` + badge `v78.148` |
| Invalid login | PASS | `POST /api/auth/login 401 968ms` -> "Invalid email or password." |
| Logout | PASS | Returns to login with empty fields, no auto-login after 8 s, zero requests afterwards |
| Back navigation | PASS | BACK on filled login form keeps values; no dead-end |
| logcat | PASS | No `FATAL EXCEPTION` / `AndroidRuntime` / console error |

### 20.3 Note

Two `401`s seen mid-session were caused by the ADB test harness placing the
caret mid-string and producing `qa78148a@nutriindex.testindex.tes`. The same
credentials sent directly to the API returned `200`, confirming the account,
hashing and login route are correct. Not an application defect.

### 20.4 Still pending

Unchanged from 19.6: permanent backend, Play Billing service account, Razorpay
live keys, Play Console declarations (Health Apps / Data safety / IARC /
privacy URL / reviewer access / 12-tester test), quota RPC migration, RLS
migration, `MIMO_API_KEY`.

---

## 21. v78.152 (16-12-2026) — connectivity/auth fixes + full device verification

### 21.1 Build

| Item | Value |
|---|---|
| versionName / versionCode | `78.152` / `181` |
| Built | 16-12-2026 22:12:44 IST (APK) · 22:25:05 IST (AAB) |
| APK | `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.152.apk` = `QA\v78.152\NutriIndex-v78.152.apk` — 5,080,380 B, SHA-256 `024A8518AAB07FE08B07C810B6000828D20D79A99E8DB25E53B476C4030E9D01` |
| AAB | `D:\NutriIndex APK Latest\QA\v78.152\NutriIndex-v78.152.aab` — 5,855,394 B, SHA-256 `2BF2AF04EB99CEFAD8DC2F09635094E9ACCF82D868E35414D1D9A0AE28E16162` |
| Debug APK (verification build) | `app-debug.apk` — 13,119,156 B, SHA-256 `E894C2C80325BF114B09402B5AB11F016C2EF6E4941F38D7E2F5C59EB3BD0CBD` |
| Signer cert SHA-256 | `a7ba07138409771e4616a5886636dc5f21b2e614d6160ece20a44239071f5ab6` (same as 78.148 → in-place upgrade) |
| Embedded assets | `app.js` `AB8684454BD009C32B9C9EA4A4A2D77871EF3F6A707B2EB286C87E24451223B9` (2,661,178 B), `index.html` `55633CA8404F6981ACAFDC68C55878BDFF57D4441C072D25535A6392F1466966` (246,007 B), `capacitor.config.json` `D37290F599CC8A1BE782299A95C77B32198E0349574C13D67DFF945809982575` — all identical to `frontend/www` |
| Release guard | `ALLOW_QA_TUNNEL=1 node scripts/verify-release-config.js` → `RESULT: PASS` (version 78.152 / 181; ephemeral tunnel `0b04a32fbc4e7448-157-51-105-95.serveousercontent.com`, empty Razorpay key) |
| Evidence images | `docs/evidence-v78.152/` (release login, settings, admin portal, barcode OFF report, buy links) |

### 21.2 Fixed in this release

| Fix | Where | Evidence |
|---|---|---|
| v78.150 login bounce: verified session no longer wiped on boot; `_niVerifyAccessTokenEx` returns `{user, rejected}` (401/403 only) | `frontend/www/app.js` (~10613–10730, ~19540, ~20690) | 135 s login session survived auth poll (`GET /auth/v1/user` 200) |
| v78.151 dead-tunnel failover: HTTP 5xx without `X-Request-Id` treated as edge 502 → mark host down → next candidate; force discovery once and retry whole chain (`_niRediscovered`); backend adds `X-Request-Id` to every response | `frontend/www/app.js` (~5382–5440), `backend/index.js` (~310–315) | `/api/quota/consume` 200 through fresh tunnel after rotation (previously 502 aborted scan) |
| v78.152 transient restore: if GoTrue is unreachable at launch (`rejected=false`) keep the cached verified session for the same user until next poll; 401/403 still clears | `frontend/www/app.js` `_niRestoreVerifiedSession` (~10700–10730) | Code + cold launch during tunnel downtime after fix |
| QA tool: `reset-quota.js` resets today's rows by server quota-day (Asia/Kolkata) using `quotaDayRange` exported from `quota.js` (was UTC date, missed 00:00–05:30 IST rows) | `backend/scripts/reset-quota.js`, `backend/quota.js` | Reset deleted 10 rows then 1 per scan, matching `/api/quota` counter |

### 21.3 Auth flows — v78.152 debug (CDP)

- Non-existent email → `Invalid email or password.`, remains Welcome Back, `sb_session=false`, `nutri_index_session=false`.
- Existing account `qa149@ni.test` + wrong password → same rejection, no session.
- Sign Up empty submit → `Name is required`, `Mobile number is required`, `Password is required`.
- Sign Up valid (`storetest_1797439455102@ni.test`) → returns to Sign In: `Account created. Please sign in with your email and password.` — **no auto-login** (`sb=false`, `local=false`).
- Login with new account → `Hello, Store Test!`, `sb=true`, `local=true`.
- Force-stop + relaunch → `Hello, Store Test!`, status `ok`, `sb=true`, `local=true` (session restored).

### 21.4 Navigation

- Debug 78.152: HOME / SEARCH ("Explore", categories, trending searches) / SAVED ("My List") / SETTINGS ("More") render.
- All 12 Settings subpages render and back-button returns: Blog, Programs, Language, Scoring Methodology, About, Terms & Conditions, Privacy Policy, Refund & Cancellation, Change Password, Feedback, Contact, FAQ.
- Release 78.152 (ADB uiautomator, no DevTools): bottom tabs SEARCH/SAVED/SETTINGS work; avatar → Profile shows `My Profile · QA User · … · Delete Account · Logout`; Logout returns to clean Welcome Back (`release-settings.png`, `release-login-dashboard.png`).

### 21.5 Scan modes — v78.152 debug (CDP)

| Mode | Chip active | Terminal state | Elapsed |
|---|---|---|---|
| Product Pic | 1 exclusive | RESULT_CARD | ~35 s |
| Barcode (camera) | 1 exclusive | RESULT_CARD | ~35 s |
| Cosmetics | 1 exclusive | RESULT_CARD | ~36 s |
| Medicine Scan | 1 exclusive | RESULT_CARD | ~35 s |
| QR Details | 1 exclusive | RESULT_CARD | ~41 s |
| Raw Produce | 1 exclusive | RESULT_CARD | ~37 s |
| Cooked Food | 1 exclusive | RESULT_CARD | ~37 s |
| Food Plate | 1 exclusive | RESULT_CARD | ~36 s |

No `AI Scan Failed`, no crash. Emulator camera scene has no physical product/barcode, so each camera scan honestly ends at the "Unverified scan" result card (no fabricated data).

### 21.6 Real-data paths (v78.152)

- **Manual barcode → Open Food Facts:** scanner → Enter Barcode → `737628064502` → Go → NIA Analysis Report: "Thai peanut noodle kit includes stir-fry rice noodles & thai peanut seasoning", "Simply Asia, Thai Kitchen", score 28, "385 kcal, sugar 13.5 g, fat 7.7 g, protein 9.6 g, carbs 71.2 g, sodium 0.288 g" (matches direct OFF record: `sugars_100g 13.46`, `sodium_100g 0.288`). Screenshot `debug-barcode-off-report.png`.
- **Name search:** backend `GET /api/product-search?q=maggi` → 200 `{ok:true, source:"off-search", count:10}` (Maggi Chicken Stock `6221007025122`, Maggie 8pk `8901058823844`, Maggi `0008146801666`). Device 78.152 SEARCH → "maggi" → `19 result(s) for maggi` (Instant Noodles 32, Cup Noodles 28, Maggi 2-Minute Noodles 25, Maggi Masala Oats 55 …).
- **Backend/DB:** local `/api/health` 200 `{"ok":true,"db":"connected"}`; tunnel `/api/health` 200 same body; discovery object returned live tunnel `https://1b313f2e88de4403-157-51-81-66.serveousercontent.com`.

### 21.7 Buy links (re-verified on v78.152 debug)

- SEARCH → "maggi" → "19 result(s) for maggi" → Instant Noodles product detail → Accept AI consent → "Search Online (Compare)" → buy sheet (Amazon / Flipkart / Blinkit / Zepto, 4 visible "Search Online" buttons).
- Tapped Amazon row "Search Online" → Chrome opened `amazon.in/s?k=Instant+Noodles+Maggi+buy`, `topResumedActivity=com.android.chrome/ChromeTabbedActivity`, screenshot `docs/evidence-v78.152/buy-amazon-chrome-v78152.png`.
- Returned to app still on the buy sheet, tapped Flipkart row "Search Online" → Chrome opened `flipkart.com/search?q=Instant%20Noodles%20Maggi`, `topResumedActivity=com.android.chrome/ChromeTabbedActivity`, screenshot `buy-flipkart-chrome-v78152.png`.
- Earlier v78.150 debug run: Amazon `amazon.in/s?k=Mag...` (`buy-amazon-chrome.png`), Flipkart `flipkart.com/search?...` (`buy-flipkart-chrome.png`).
- logcat during the flow: no `FATAL EXCEPTION` / `AndroidRuntime` / `Uncaught` / `TypeError`.

### 21.8 Release APK verification + admin login

- Fresh install of signed `NutriIndex-v78.152.apk` → `dumpsys package`: `versionCode=181`, `versionName=78.152`; Welcome Back footer `Build 78.152 · 0b04a32fbc4e7448-157-51-105-95.serveousercontent.com`.
- ADB UI login `qa149@ni.test` / `QaTest149!` → "Hello, QA User!" dashboard (`release-login-dashboard.png`).
- Admin `admin@nutriindex.app` / `NutriAdmin#2026` → Admin Portal "System Overview" (`release-admin-portal.png`). (Admin analytics figures are the existing static demo data — noted in acceptance checklist §0.8.)
- Emulator left with release 78.152 installed.

### 21.9 Still pending (unchanged, external)

Permanent public backend; Play Billing production credentials (`/api/verify-play-purchase` 503); Razorpay live keys (503 fail-closed); Play Console declarations (Health Apps, Data safety, IARC, privacy URL, reviewer access, 12-tester closed test); quota RPC + RLS SQL migrations (system_logs fallback in use); `MIMO_API_KEY`; load test (needs deployment); iOS out of scope.

### 21.10 Fresh live re-check — 2026-12-17 (after midnight IST)

- `http://127.0.0.1:3001/api/health` → 200 `{"ok":true,"db":"connected"}`; Supabase discovery `ni-config/backend-url.json` → `https://6b0c6319693f3b8b-157-51-81-155.serveousercontent.com`; tunnel `/api/health` → 200 `{"ok":true,"db":"connected"}`.
- Signed release v78.152 relaunched on `emulator-5554` → Welcome Back footer `Build 78.152 · 6b0c6319693f3b8b-157-51-81-155.serveousercontent.com`.
- ADB UI login `qa149@ni.test` / `QaTest149!` → dashboard "v78.152 · Hello, QA User!" (`docs/evidence-v78.152/release-login-dashboard-dec17-v78152.png`).
- `GET /api/product-search?q=maggi` (local + tunnel) → 200 `source:"off-legacy"`, 10 real OFF products; first "Arome MAGGI - Bouteille 250g" `3033710084913` matches direct OFF v2 record.
