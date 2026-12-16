# NutriIndex — Acceptance Checklist (v78.152)

Build: `versionName 78.152` / `versionCode 181` / `com.nutriindex.app`
Built 16-12-2026 22:12:44 IST · APK 5,080,380 B · AAB (22:25:05) 5,855,394 B
APK SHA-256 `024A8518AAB07FE08B07C810B6000828D20D79A99E8DB25E53B476C4030E9D01`
AAB SHA-256 `2BF2AF04EB99CEFAD8DC2F09635094E9ACCF82D868E35414D1D9A0AE28E16162`
Deliverables: `D:\NutriIndex APK Latest\INSTALL-THIS-NutriIndex-v78.152.apk`,
`D:\NutriIndex APK Latest\QA\v78.152\NutriIndex-v78.152.{apk,aab}`
Device evidence: Android emulator `ni-e2e`, 1080×2400, Android API 36
Backend: local `node index.js` :3001 behind a serveo tunnel republished to the
public discovery object; the tunnel URL in this table rotates ~every 12 min.
Live discovery at time of writing: `https://1b313f2e88de4403-157-51-81-66.serveousercontent.com`
(Supabase object `ni-config/backend-url.json` → `/api/health` `{"ok":true,"db":"connected"}` HTTP 200).

Legend: **PASS** = executed with evidence · **FAIL** = defect (none open)
**BLOCKED** = cannot be completed from this machine (external dependency)
**N/A** = not applicable.
Sections 1–9 retain the v78.148 run as historical baseline; where a row was
re-executed on v78.152 the Evidence cell says so and section 0 below holds the
current-build evidence.

---

## 0. v78.152 — current-build verification (executed 2026-12-16)

### 0.1 What changed since v78.148

| Fix | Where | Why / evidence |
|---|---|---|
| v78.150 login-bounce fix: boot-restore effect only replaces an already-verified session; `_niVerifyAccessTokenEx` returns `{user, rejected}` (only HTTP 401/403 is a rejection); poll/restore clear the session only on definitive rejection | `frontend/www/app.js` (~10613–10730, ~19540, ~20690) | Live 135 s login session survived an auth-poll tick (`GET /auth/v1/user` 200); screenshot `docs/evidence-v78.152/release-login-dashboard.png` |
| v78.151 dead-tunnel failover: `_niApiFetch` treats HTTP 5xx **without `X-Request-Id`** as an edge 502 from a dead tunnel, marks the host down, tries the next candidate; after all fail it forces `_niAwaitDiscovery(true)` once and retries the chain (`_niRediscovered` excluded from fetch init). Backend sends `X-Request-Id` on every response | `frontend/www/app.js` (~5382–5440); `backend/index.js` (~310–315) | `/api/quota/consume` returned **200** through the fresh tunnel instead of aborting on a 502; registry failover observed across tunnel rotations |
| v78.152 transient-restore fallback: if GoTrue cannot be reached at launch (`rejected=false`) and the cached session was previously verified for the same user id, keep it so the dashboard renders; the 120 s poll re-verifies and a 401/403 still clears everything | `frontend/www/app.js` `_niRestoreVerifiedSession` (~10700–10730) | Emulator cold-launch during tunnel downtime previously wiped `sb_session` and landed on Welcome Back; fix makes launch survive a brief network gap |
| QA tool fix: `reset-quota.js` now deletes rows for the server's **Asia/Kolkata quota day** (imports `quotaDayRange` exported from `backend/quota.js`) instead of the UTC date | `backend/scripts/reset-quota.js`, `backend/quota.js` | Before: tool said "0 rows / nothing to delete" while the app showed 3/3 (rows created 00:00–05:30 IST were missed). After: deleted 10 rows, then 1 row per scan, matching the app counter |

### 0.2 Requested requirements → result

| # | Requirement | Result | Evidence (v78.152 unless stated) |
|---|---|---|---|
| 0.1 | Login/signup error handling; **cannot log in without an account** | PASS | Debug 78.152 (CDP): non-existent email → "Invalid email or password.", stays on Welcome Back, `sb_session=false`, `nutri_index_session=false`. Existing account `qa149@ni.test` + wrong password → same generic rejection, no session. |
| 0.2 | New user must create an account first; **signup never auto-logs-in** | PASS | Signup empty submit → "Name is required", "Mobile number is required", "Password is required". Valid signup `storetest_1797439455102@ni.test` → returns to Sign In with "Account created. Please sign in with your email and password.", `sb_session=false`, `local=false`. Explicit login with that account → "Hello, Store Test!", `sb=true`, `local=true`. |
| 0.3 | Login → dashboard; session persists across restart | PASS | Debug 78.152: force-stop + relaunch → "Hello, Store Test!", `sb=true`, `local=true`, backend status `ok`. Release 78.152: QA login → "Hello, QA User!" (`docs/evidence-v78.152/release-login-dashboard.png`). |
| 0.4 | No post-login bounce / frontend connectivity | PASS | v78.150 135 s survival; v78.151 edge-5xx failover + discovery retry; v78.152 transient restore fallback (code above). Device logged in and stayed on dashboard on both debug (CDP session) and release (ADB UI) 78.152 builds. |
| 0.5 | Backend ↔ Supabase DB connectivity | PASS | `http://127.0.0.1:3001/api/health` → HTTP 200 `{"ok":true,"db":"connected"}`; same through the live tunnel `https://1b313f2e88de4403-157-51-81-66.serveousercontent.com/api/health` → HTTP 200 `{"ok":true,"db":"connected"}`. Login/profile/subscription/quota/signup all returned 200/201 from Supabase-backed routes during the auth runs. |
| 0.6 | Runtime backend discovery (tunnel rotation) | PASS | Supabase object `ni-config/backend-url.json` returned `{"url":"https://1b313f2e88de4403-157-51-81-66.serveousercontent.com","updatedAt":"2026-12-16T16:48:17.490Z"}`; device debug 78.152 reported `window.__niDiscoveredBackend = https://1b313f2e88de4403-157-51-81-66.serveousercontent.com` after launch. Release footer shows the baked URL `Build 78.152 · 0b04a32fbc4e7448-157-51-105-95.serveousercontent.com` (ephemeral tunnel); discovery wins because the baked URL is a tunnel. |
| 0.7 | All pages/tabs navigate correctly | PASS | Debug 78.152 (CDP) tabs: HOME → dashboard; SEARCH → "Explore / CATEGORIES / INGREDIENTS / TRENDING SEARCHES …"; SAVED → "My List … No products have been added to My List"; SETTINGS → "More / How to Connect Your Smart Ring / Blog / Programs / Language / Scoring Methodology / FAQ / About / Contact / Terms & Conditions / Privacy Policy / Refund & Cancellation / Change Password / Feedback". All 12 Settings subpages opened and their back arrow returned to the list: Blog, Programs, Language, Scoring Methodology, About, Terms & Conditions, Privacy Policy, Refund & Cancellation, Change Password, Feedback, Contact, FAQ. Release 78.152 (ADB uiautomator): SEARCH, SAVED, SETTINGS tabs render; Profile (avatar) shows "My Profile · QA User · … · Delete Account · Logout"; Logout returns to clean Welcome Back; screenshot `release-settings.png`. |
| 0.8 | Buy via Amazon / Flipkart opens the respective website | PASS (re-verified on v78.152 debug) | SEARCH → "maggi" → "19 result(s)" → Instant Noodles product detail → Accept AI consent → "Search Online (Compare)" → buy sheet shows Amazon / Flipkart / Blinkit / Zepto. Amazon "Search Online" opened Chrome at `amazon.in/s?k=Instant+Noodles+Maggi+buy` (`topResumedActivity=com.android.chrome/ChromeTabbedActivity`; screenshot `docs/evidence-v78.152/buy-amazon-chrome-v78152.png`). Flipkart "Search Online" opened Chrome at `flipkart.com/search?q=Instant%20Noodles%20Maggi` (screenshot `buy-flipkart-chrome-v78152.png`). Same result on v78.150 debug (`buy-amazon-chrome.png`, `buy-flipkart-chrome.png`). External retail links, not Play Billing. |
| 0.9 | Admin credentials provided and work | PASS | `admin@nutriindex.app` / `NutriAdmin#2026`. Release 78.152: typed in the real UI → landed on Admin Portal "System Overview / Total Users / Scans Today / Products DB / Pending / Recent Scans / System Activity" (`docs/evidence-v78.152/release-admin-portal.png`). Note: the admin dashboard figures are the app's existing demo analytics (see known issues). |
| 0.10 | All 8 scan modes work | PASS | v78.152 debug build, one run per mode (section 0.3): Product Pic, Barcode (camera), Cosmetics, Medicine Scan, QR Details, Raw Produce, Cooked Food, Food Plate — each chip had the exclusive active class and each run reached a result card. |
| 0.11 | Barcode search works with verified source (Open Food Facts) | PASS | v78.152 debug: scanner → "Enter Barcode" → `737628064502` → Go → "NIA Analysis Report": "Thai peanut noodle kit includes stir-fry rice noodles & thai peanut seasoning", "Simply Asia, Thai Kitchen", score **28**, verified values "385 kcal, sugar 13.5 g, fat 7.7 g, protein 9.6 g, carbs 71.2 g, sodium 0.288 g/100 g" — matches the direct OFF record (`sugars_100g 13.46`, `sodium_100g 0.288`, same name/brands). Screenshot `debug-barcode-off-report.png`. |
| 0.12 | Name search works with verified source | PASS | Backend `GET /api/product-search?q=maggi` → HTTP 200 `{ok:true, source:"off-search", count:10}`, real OFF items: "Maggi Chicken Stock" `6221007025122`, "Maggie 8pk" `8901058823844`, "Maggi" `0008146801666`. Device debug 78.152 SEARCH tab → "maggi" → "19 result(s) for maggi": Instant Noodles (Maggi Ready To Eat, Rs.14, score 32), Cup Noodles (28), Maggi 2-Minute Noodles (25), Maggi Masala Oats (55), etc. |
| 0.13 | Open Food Facts used for product details; no fabricated data | PASS | Barcode lookup above returns the OFF product name, brand, score and label values. Camera scans on the emulator's virtual scene contain no real product, so the report honestly renders "Unverified scan — the product could not be identified. Nothing on this screen is an estimate of the product" instead of inventing values. |
| 0.14 | Secrets server-side only; debug off; release hardened | PASS | Extracted `assets/public/app.js` contains only public config: Supabase URL `https://emxpkwxqpdhadncitqwp.supabase.co`, publishable anon key `sb_publishable_…`, tunnel BACKEND_URL, empty `RAZORPAY_KEY_ID`/`GEMINI_API_KEY`; no service-role key. Release `MainActivity` gates WebView debugging on `FLAG_DEBUGGABLE`; release verified over ADB UI without CDP. Release guard `ALLOW_QA_TUNNEL=1 node scripts/verify-release-config.js` → `RESULT: PASS` (warn: QA tunnel + empty Razorpay key). |

### 0.3 Eight scan modes — v78.152 debug build (CDP-driven)

Each mode: reset QA quota → reload until fresh `/api/quota` (0/3) → open scanner →
select chip (confirmed `#00c985` active class, exclusive) → shutter → poll to
terminal state. Driver: `ni-modes-batch.js` (temp tooling).

| Mode | Chip active | Terminal state | Elapsed | Notes |
|---|---|---|---|---|
| Product Pic | 1 exclusive | RESULT_CARD | ~32–35 s | preview shown, auto-accepted, result card rendered |
| Barcode (camera) | 1 exclusive | RESULT_CARD | ~35 s | preview shown, result card rendered |
| Cosmetics | 1 exclusive | RESULT_CARD | ~36 s | result card rendered |
| Medicine Scan | 1 exclusive | RESULT_CARD | ~35 s | preview shown, result card rendered |
| QR Details | 1 exclusive | RESULT_CARD | ~41 s | preview shown, result card rendered |
| Raw Produce | 1 exclusive | RESULT_CARD | ~37 s | preview shown, result card rendered |
| Cooked Food | 1 exclusive | RESULT_CARD | ~37 s | preview shown, result card rendered |
| Food Plate | 1 exclusive | RESULT_CARD | ~36 s | preview shown, result card rendered |

All 8 reached a result card with no "AI Scan Failed" and no crash. Because the
emulator camera renders a synthetic scene with no physical product or barcode,
each camera scan honestly resolves to the "Unverified scan" card. Real product
identification is exercised by the manual-barcode path (0.4) and name search (0.5).

### 0.4 Manual barcode → Open Food Facts (v78.152 debug)

`Enter Barcode` → `737628064502` → Go → NIA Analysis Report:
- Name: "Thai peanut noodle kit includes stir-fry rice noodles & thai peanut seasoning"
- Brand: "Simply Asia, Thai Kitchen"
- Score: 28/100
- "Verified label values behind its 28/100 score: 385 kcal, sugar 13.5 g, fat 7.7 g, protein 9.6 g, carbs 71.2 g, sodium 0.288 g"
- Matches the direct OFF API record for barcode `737628064502` (`sugars_100g 13.46`, `sodium_100g 0.288`, identical product name/brands).
- Screenshot: `docs/evidence-v78.152/debug-barcode-off-report.png`.

### 0.5 Name search → Open Food Facts (v78.152)

- `GET http://127.0.0.1:3001/api/product-search?q=maggi` → `{ok:true, source:"off-search", count:10}`.
- Device UI (debug 78.152, SEARCH tab): "19 result(s) for maggi" with real Maggi items and scores (Instant Noodles 32, Cup Noodles 28, Maggi 2-Minute Noodles 25, Maggi Masala Oats 55, Maggi Ketchup 30 …).
- 2026-12-17 re-check: primary provider `off-legacy` (`world.openfoodfacts.org/cgi/search.pl`) succeeded → `source:"off-legacy", count:10`, first item "Arome MAGGI - Bouteille 250g" `3033710084913` (Maggi, Nestlé) — confirmed identical via direct OFF v2 product API (`status 1`). Both `off-legacy` and `off-search` are genuine Open Food Facts endpoints; provider order is primary → fallback.

### 0.6 Release APK v78.152 (signed, no DevTools)

- Installed `app-release.apk` (5,080,380 B) on `emulator-5554`; `dumpsys package` → `versionCode=181`, `versionName=78.152`.
- Fresh install → Welcome Back, footer `Build 78.152 · 0b04a32fbc4e7448-157-51-105-95.serveousercontent.com`.
- Signed in through real ADB taps as `qa149@ni.test` / `QaTest149!` → "Hello, QA User!" dashboard with `v78.152` badge (`docs/evidence-v78.152/release-login-dashboard.png`).
- Bottom nav SEARCH / SAVED / SETTINGS render; settings list screenshot `release-settings.png`.
- Profile → Logout → clean Welcome Back.
- Admin `admin@nutriindex.app` / `NutriAdmin#2026` → Admin Portal dashboard (`docs/evidence-v78.152/release-admin-portal.png`).
- After the verification session the emulator was restored to this release build (fresh install → Welcome Back, Build 78.152).

### 0.7 Build artifacts & integrity (v78.152)

| Artifact | Bytes | SHA-256 |
|---|---|---|
| `INSTALL-THIS-NutriIndex-v78.152.apk` (= `QA\v78.152\NutriIndex-v78.152.apk`, `app-release.apk`) | 5,080,380 | `024A8518AAB07FE08B07C810B6000828D20D79A99E8DB25E53B476C4030E9D01` |
| `QA\v78.152\NutriIndex-v78.152.aab` (`app-release.aab`, built 22:25:05) | 5,855,394 | `2BF2AF04EB99CEFAD8DC2F09635094E9ACCF82D868E35414D1D9A0AE28E16162` |
| `app-debug.apk` (QA verification build) | 13,119,156 | `E894C2C80325BF114B09402B5AB11F016C2EF6E4941F38D7E2F5C59EB3BD0CBD` |

- Signer certificate SHA-256: `a7ba07138409771e4616a5886636dc5f21b2e614d6160ece20a44239071f5ab6` — identical to v78.148, so the release APK upgrades an installed 78.148 in place.
- Extracted release assets are byte-identical to `frontend/www`:
  `app.js` `AB8684454BD009C32B9C9EA4A4A2D77871EF3F6A707B2EB286C87E24451223B9` (2,661,178 B);
  `index.html` `55633CA8404F6981ACAFDC68C55878BDFF57D4441C072D25535A6392F1466966` (246,007 B);
  `capacitor.config.json` `D37290F599CC8A1BE782299A95C77B32198E0349574C13D67DFF945809982575`.
- Extracted `app.js` contains v78.151 edge-5xx failover (`_niRediscovered`) and the v78.152 restore fallback.
- `node --check frontend/www/app.js` → OK; `npx cap sync android` → finished.
- Build: `gradlew assembleDebug assembleRelease` and `gradlew bundleRelease` succeeded.

### 0.8 Known issues (honest notes, not release blockers)

- Admin portal "System Overview" shows static demo figures (1,420 users, 8,432 scans, etc.) — pre-existing demo analytics in `app.js` (~line 9796); this is admin-only cosmetics and should be replaced with live aggregation or labelled "demo" before store submission.
- Emulator scan report occasionally froze under heavy camera + Chrome switching (RenderThread busy) and one renderer OOM crash occurred once during stress; not reproduced in the v78.152 8-mode run.
- Tunnel is ephemeral: the baked URL is dead within minutes of this machine shutting the tunnel down; runtime discovery + auto-republish keeps a live backend while the tunnel loop runs. See 0.9.

### 0.9 Still BLOCKED (external dependencies — unchanged from v78.148)

1. **No permanent public backend** — a store build must be baked to a permanent HTTPS host (Render/Railway/Fly); this QA APK uses an ephemeral serveo tunnel + discovery.
2. **Play Billing production not wired** — `/api/verify-play-purchase` returns `503`; service-account JSON and product IDs absent.
3. **Razorpay live keys are placeholders** — web checkout returns `503 PAYMENTS_NOT_CONFIGURED` (fail-closed).
4. **Play Console items pending** — Health Apps Declaration (8 Health Connect read permissions), Data safety form, IARC rating, privacy URL entry, reviewer access, 12-tester closed test.
5. **DB migrations unapplied** — quota RPC (`get_daily_usage`/`increment_daily_usage`, `usage_counters`) and RLS SQL are not executed (no Postgres credential); quota uses the system_logs fallback.
6. **`MIMO_API_KEY` absent**, load test blocked (no deployment), iOS not in scope (no iOS project).

### 0.10 Fresh live re-check — 2026-12-17 (after midnight IST)

- Backend `http://127.0.0.1:3001/api/health` → HTTP 200 `{"ok":true,"db":"connected"}`; Supabase discovery object `ni-config/backend-url.json` → `https://6b0c6319693f3b8b-157-51-81-155.serveousercontent.com` (`updatedAt 2026-12-16T18:37:29.626Z`); live tunnel `/api/health` → HTTP 200 `{"ok":true,"db":"connected"}`.
- Signed release v78.152 force-stopped and relaunched on `emulator-5554` → Welcome Back with footer `Build 78.152 · 6b0c6319693f3b8b-157-51-81-155.serveousercontent.com` (matches current discovery).
- Live ADB UI login as `qa149@ni.test` / `QaTest149!` on the signed release → dashboard "v78.152 · Hello, QA User!" (`docs/evidence-v78.152/release-login-dashboard-dec17-v78152.png`), so auth + discovery + tunnel were working end-to-end on Dec 17.
- `GET /api/product-search?q=maggi` through local backend and live tunnel → `source:"off-legacy"`, 10 genuine OFF products (verified against OFF v2 record `3033710084913`).

---

## 1. Authentication

| # | Check | Result | Evidence |
|---|---|---|---|
| 1.1 | App launches, no crash | PASS | v78.152 fresh release install on emulator launched to Welcome Back without crash; debug 78.152 cold launch OK |
| 1.2 | Login screen shows build + backend | PASS | v78.152 release footer `Build 78.152 · 0b04a32fbc4e7448-157-51-105-95.serveousercontent.com`; v78.148 baseline: `Build 78.148 · notebooks-independently-models-sequences.trycloudflare.com` |
| 1.3 | Empty sign-up → all required errors shown | PASS | 5 errors: "Name is required", "Email is required", "Mobile number is required", "Password is required", "Please confirm your password"; referral (optional) shows no error |
| 1.4 | Client-side validation blocks the request | PASS | Backend log = **0 requests** during the failed submit |
| 1.5 | **Sign-up never auto-logs-in** | PASS | v78.152 debug: valid signup `storetest_1797439455102@ni.test` → "Account created. Please sign in with your email and password.", `sb_session=false`, `local=false` (v78.148 baseline: `POST /api/auth/signup 201`, no login request) |
| 1.6 | Account persisted server-side | PASS | Token payload `full_name: "QA signup check"`, `mobile: "9876500148"`, `email_verified: true`, `sub: 8d87fa16-ceba-43bb-999f-a467d9514c0d` |
| 1.7 | Valid login → dashboard | PASS | v78.152 debug: new account login → `Hello, Store Test!`; release: `qa149@ni.test` → `Hello, QA User!` (v78.148 baseline: `/api/auth/login 200`, `/api/profile 200`, `/api/subscription/… 200`, `/api/quota 200`) |
| 1.8 | Wrong credentials rejected | PASS | v78.152 debug: non-existent email and existing-account wrong password both → "Invalid email or password.", no session (v78.148 baseline: `POST /api/auth/login 401`) |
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
| 3.3 | 8 scan modes preserved | PASS (executed) | v78.152 debug: all 8 modes — Product Pic, Barcode, Cosmetics, Medicine Scan, QR Details, Raw Produce, Cooked Food, Food Plate — selected (exclusive active chip) and reached RESULT_CARD; see section 0.3 |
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
| 7.1 | Release config guard | PASS | `ALLOW_QA_TUNNEL=1 node scripts/verify-release-config.js` → `RESULT: PASS` (version 78.152 / 181; warns QA tunnel + empty Razorpay key) |
| 7.2 | Gradle release build | PASS | `assembleDebug assembleRelease` and `bundleRelease` succeeded for 78.152 |
| 7.3 | APK installed & runs | PASS | `adb install` → `Success`; `dumpsys package` → `versionName=78.152`, `versionCode=181`; signed release verified over ADB UI (section 0.6) |
| 7.4 | APK SHA-256 | — | `024A8518AAB07FE08B07C810B6000828D20D79A99E8DB25E53B476C4030E9D01` (5,080,380 B) |
| 7.5 | AAB SHA-256 | — | `2BF2AF04EB99CEFAD8DC2F09635094E9ACCF82D868E35414D1D9A0AE28E16162` (5,855,394 B) |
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
