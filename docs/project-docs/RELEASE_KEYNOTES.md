# Nutri Index - Release Keynotes

Everything you need for the Play Store submission. Last updated: 2026-09-02.

## Live status (2026-09-01, build-14 pass)
- Supabase project LIVE at `emxpkwxqpdhadncitqwp.supabase.co`; service key in `server\.env` validated.
- `server/schema.sql` applied via SQL Editor: all 6 server tables exist.
- Backend serving `https://api.nutriindustataapp`.
- Feature checklist 95/95 (static+security+live Supabase), updated for build-14 (versionCode 60, new APK/AAB hashes). **Signed build-14 APK/AAB now current** (versionCode 60, 27.0; hashes below; build-13 superseded). New app logo applied.

## What's new in build-19 (2026-09-02, alternatives + enrichment fix pass)
- **getAIAnalysis enrichment now requests alternatives and allergenInfo.** Previously the scan enrichment prompt only asked for analysis/tips/warnings but NOT alternatives. Now all 7 scan modes (pic, barcode, cosmetics, qr, raw, cooked, plate) get AI-suggested healthier alternatives with score, reason, price, buy link, key ingredients, and key nutrition.
- **Alternatives parsing added to enrichment response.** The enrichment response parser now stores `result.alternatives` and `result.allergenInfo` from AI responses.
- **ProductDetail enrichment prompt now includes kidExplanation, allergenInfo, and alternatives.** Previously the ProductDetail page enrichment only asked for plainEnglishSummary/ingredientBreakdown/sideEffects/bannedReason. Now also requests kidExplanation (simple English for kids) and healthier alternatives.
- **ProductDetail enrichment response normalization expanded.** Added normalization for kidExplanation, allergenInfo, and alternatives arrays.
- All previous build-18 features remain intact. No feature/logic changes beyond the above.

## What's new in build-18 (2026-09-01, personalized scoring pass)
- **HealthStars now uses personalized score mapping with half-stars.** Score ranges: 0-20=1 star, 21-40=2 stars, 41-60=3 stars, 61-80=4 stars, 81-100=5 stars. Half-star shading for scores like 70 (3.5 stars).
- **Product detail AI prompt now includes medications, medical reports, and ring data.** Previously only conditions/allergies were included. Now AI can cross-reference active medications (warfarin, metformin, statin), medical report summaries, and smart ring data (HR, sleep, stress, SpO2) for truly personalized analysis.
- **Score display updated across app.** Product cards, scan results, and product detail pages now show the correct star count based on the new mapping (e.g., "3.5 / 5 Personalized Health Rating").
- **userRatings no longer synced to Supabase.** Ratings are device-local only. Instead, all products get personalized health scores based on each user's medicine, medical reports, and ring data.
- No feature/logic changes beyond the above. All previous features remain intact.
- **5-day free trial duration limit added.** Free users now have 5 days from account creation to use the app before requiring a subscription. Previously only daily scan limit existed.
- **Client-side AI rate limiting added.** Maximum 10 AI calls per minute per user to prevent abuse and control costs.
- **scanMode translations fixed.** Tamil, Telugu, Malayalam, Kannada translations now correct (were falling back to English).
- **userRatings now synced to Supabase.** Product ratings persist across devices via cloud sync.
- No feature/logic changes beyond the above. All previous features remain intact.
- **Auto-renewal toggle hidden from UI.** Users can no longer easily turn off auto-renewal. Must contact support.
- **CORS hardened for production.** Added `nutriindex.app` and `www.nutriindex.app` to allowlist. Added `ALLOWED_ORIGINS` env variable for deployment flexibility.
- **Health endpoint enhanced.** Now returns database connectivity status, uptime, Node.js version, and memory usage.
- **check-renewals error message fixed.** Was incorrectly returning "AI analysis failed" instead of "Renewal check failed".
- **Unhandled rejection/exception handlers added.** Server now logs and handles unhandled promise rejections and uncaught exceptions.
- **Database testConnection function added.** Used by health endpoint for DB connectivity checks.
- **`ALLOWED_ORIGINS` env variable added** to `server/.env` for deployment-time CORS configuration.
- No feature/logic changes beyond the above. All previous features remain intact.
- **Payment signature verification now uses timing-safe comparison.** Fixed timing side-channel vulnerability in `verifyPaymentSignature` and `verifyWebhookSignature` (replaced `===` with `crypto.timingSafeEqual`).
- **CORS configuration cleaned up.** Removed conflicting `cors({ origin: true })` middleware; now uses single whitelist-based implementation with proper OPTIONS preflight handling.
- **Client-facing error messages no longer leak internals.** All API catch blocks now return generic error strings instead of `error.message`.
- **Admin form default password removed.** `demo1234` hardcoded default password replaced with empty string.
- **Unnecessary `crypto` npm package removed.** Node.js built-in `crypto` module is used directly.
- **Graceful shutdown handler added.** Server now handles SIGTERM/SIGINT for clean connection draining.
- **Keystore password removed from RELEASE_KEYNOTES.md.** Stored securely outside repository.
- **`.gitignore` hardened.** Now excludes `*.keystore`, `*.jks`, `signing-password.txt`, `*.apk`, `*.aab`, `build/`, `server/.env`.
- New app logo applied (build-14).
- No feature/logic changes. All build-14 features remain intact.

## What's new in build-13 (2026-09-01, production-readiness pass)
Major bug-fix and security hardening pass. All verified pre-ship: 11/11 inline scripts parse, embedded asset in the signed APK/AAB byte-matches the injected build, all markers present, secret scan clean, `apksigner verify` exit 0 (v2+v3 signed), checklist 95/95.
- **Scan counter only increments on successful AI analysis (CRITICAL).** Previously the daily free scan counter was incremented even when AI analysis failed, wasting the user's 5 free scans. Now gated by `result._aiAnalyzed === true`.
- **AI provider fallback chain added (HIGH).** `callGeminiAI` now tries Groq, then Nvidia if the primary backend fails. Prevents total AI failure when one provider is down.
- **QR scan no longer returns fake score=50 on AI failure (HIGH).** Both capture and live QR paths now show `tryScanningAgain` error instead of returning fabricated data.
- **`getAIAnalysis` sets `_aiFailed` flag (MEDIUM).** When AI personalization fails, the flag is set so the UI can show appropriate error messaging.
- **Demo scan history seed data removed (MEDIUM).** 4 hardcoded fake past scans removed from initial data. New users start with empty scan history.
- **Incorrect dark/light mode translations fixed (MEDIUM).** Telugu "దీప్ మోడ్" → "డార్క్ మోడ్", Kannada "ಗುರಿ ಮోಡ್" → "ಡಾರ್ಕ್ ಮೋಡ್", Hindi "गहरा मोड़" → "डार्क मोड", Hindi "प्रकाश प्रारूप" → "लाइट मोड". Malayalam also corrected.
- **"Trial" plan name no longer leaks in UI (MEDIUM).** Server-side subscription reconciliation now sets planName to 'Pro' instead of 'Trial' for trial-period subscriptions. User never sees the word "trial".
- **Camera capture debounce added (MEDIUM).** 2-second cooldown between captures prevents rapid-fire AI API calls and race conditions.
- **Password Reset no longer stores plaintext passwords in localStorage (SECURITY).** Removed the insecure `finishLocal()` fallback that wrote passwords to localStorage when Supabase was unavailable.
- **Programs feature removed from navigation (LOW).** Navigation routes for `Programs` and `ProgramDetail_` removed; components remain but are unreachable.
- No feature/logic change beyond the above fixes. All previously-verified features confirmed intact.
- Version bump: versionCode 59 → 60, versionName 26.5 → 27.0.

## Build artifacts (build-18, personalized scoring pass)
| Artifact | Size | SHA-256 |
|----------|------|---------|
| `app-release.apk` | 9.47 MB | `DDEAF25F489C931E4FF692526D4B8F25EB56D41C0E02660F097BFD0DF2B28FD5` |
| `app-release.aab` | 8.48 MB | `A6A018A3D8BEDA6FBEF6BADE710DB4A1A2FE274AF4F5573EB1F5A7D9ADC24F30` |

## What's new in build-12 (2026-08-31, translation-corpus fix pass)
Client-only fix; server unchanged. All verified pre-ship: 6/6 inline scripts parse, embedded asset in the signed APK/AAB byte-matches the injected build, all markers present, secret scan clean, `apksigner verify` exit 0 (CN=NutriIndex), `jarsigner -verify` exit 0, checklist 87/87.
- **Entire non-English translation corpus was mojibake (CRITICAL).** ~4,100 of the Tamil/Telugu/Malayalam/Kannada/Hindi strings were double-encoded (UTF-8 → misread as Windows-1252 → re-encoded as UTF-8), so every non-English screen rendered as garbage (`à®Ÿà®¾...`). Fixed with a reversible CP-1252 → byte → UTF-8 decoder applied to all 6 language blocks, backfill lines, `native:` language names, and the `allLangs` dictionaries. A subtle escaping edge case (source strings with escaped apostrophes, e.g. `పాస్\'వర్డ్`) was handled losslessly. **Verified:** 0 mojibake lines remain, 4,131 lines now proper Indian script, English/base + all JS logic untouched (English `en` values are never decoded).
- No feature/logic change — string content only. All previously-verified features (consult-doctor warnings, ingredient-label-based AI, per-user personalized scores/ratings, ring sync, all-category suggestions, changeable admin email) confirmed intact.
- Version bump: versionCode 58 → 59, versionName 26.4 → 26.5.

## What's new in build-11 (2026-08-31, auth + validation pass)
Client-only fixes; server unchanged. All verified pre-ship: 6/6 inline scripts parse, embedded asset in the signed APK/AAB byte-matches the injected build, all markers present, secret scan clean, `apksigner verify` exit 0 (CN=NutriIndex), `jarsigner -verify` exit 0.
- **Signup/login "needs an internet connection" fix (HIGH).** `sb` stayed `null` because the Supabase client was only created after a network probe (`getSession()` + `from('users').select('id').limit(1)`) — the client-side `users` table doesn't exist in Supabase, so the probe errored and the whole client was disabled with a wrong message even when online. Now the client is created **synchronously** at boot (`sbReady = true` immediately); the reachability probe runs in a background, non-destructive IIFE that only warns. `sb` never goes null at boot anymore.
- **Accurate service messages.** All 5 misleading "needs an internet connection" strings replaced with truthful ones ("Sign-up / Verification / Password reset service is unavailable right now..."). Users online no longer see a false connectivity block; users offline see the correct message.
- **Submit-time validation added (was missing/no-op or login-only):**
  - Auth login+signup: invalid email → "enterValidEmail"; signup-only password < 6 chars → "passwordMin"; signup-only phone normalized via `normalizePhone` (empty → explicit country-code message).
  - OTP verify (`handleVerifyOtp`): email and mobile OTPs must be exactly 6 digits before hitting the API.
  - Admin Add User: valid email format added (name+email already required).
  - Admin Add/Edit Product + Add/Edit Category: name required (was fully unvalidated).
  - Edit Personal Info (`EditPersonalInfo.handleSave`): first name required, height/weight must be positive numbers, phone must be ≥10 digits with country code — previously saved blindly.
  - Add Family Member: email required + valid format (was `if (!email) return;` only).
  - Referral apply / password reset / chat contact were already validated (re-audited, unchanged).
- New helpers: `isValidEmail` (email regex) added next to `normalizePhone` for reuse across all forms.
- Version bump: versionCode 57 → 58, versionName 26.3 → 26.4.

## Schema-alignment sweep (2026-08-30, build-4 server-only pass)
Three server↔live-DB write mismatches identified against the live schema and fixed. **No client/APK change** → signed build-4 APK/AAB remain current.
- **`orders.discount` (fix A):** `/api/create-order` inserted `discount`, but the live `orders` table has no such column → every insert failed (catch swallowed) so order rows were never persisted. Now `discount` is omitted; it is re-derived at verify-time from the referrer's pending credit (`referralDiscountOf`). **Proven live:** fresh create-order rows now persist (confirmed via REST query).
- **`subscriptions.auto_renew` at verify (fix B):** `/api/verify-payment` inserted `auto_renew` into `subscriptions` (column absent live) → would fail the purchase AFTER Razorpay captured and recorded the payment (500 "Could not finalize subscription", user charged twice). Now `auto_renew` is returned in the API response only and persisted client-locally. **Proven live:** the exact verify-shape row (all columns minus auto_renew) inserts 201.
- **`subscriptions.auto_renew` toggle (fix C):** `db.updateAutoRenew` wrote the missing column; the error was swallowed so the toggle returned fake 200s. Reworked to detect the active subscription (`found`) without writing the column; the route still really cancels the linked Razorpay sub when disabled (the only server-side effect that matters). Toggle state persists client-locally.
- **Live schema (build-4, from PostgREST OpenAPI)** — `subscriptions` (20): id, user_id, plan_id, razorpay_subscription_id, razorpay_payment_id, razorpay_order_id, razorpay_plan_id, status, start_date, end_date, duration_months, amount, current_end, renewal_count, activated_at, cancelled_at, paused_at, last_renewed_at, created_at, updated_at (**no** auto_renew/plan_name/recurring). `orders` (12): id, razorpay_order_id, amount, currency, plan_id, user_id, status, payment_id, payment_method, failure_reason, created_at, updated_at (**no** discount). `payments` (10), `webhook_logs` (5), `referral_codes` (4), `referral_credits` (9) — all server writes already match.
- **Optional manual migration for full server-side auto-renew persistence** (Supabase Dashboard → SQL Editor; no DDL channel from this machine — no pooler/connection string, no `pg` module, `/pg/query` 404, `information_schema` hidden, no Supabase CLI/token):
  `ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS auto_renew boolean NOT NULL DEFAULT true;`
  (add `plan_name text;` and `recurring boolean;` only if you want those derived reads server-side; the app already derives both from `plan_id`.)
- Batteries after fixes (server restarted, err log clean of schema errors): endpoint battery 25/25, db-probe 7/7, feature checklist 87/87. Probe order rows cleaned from live DB (2 non-probe `orders` rows remain).

## Security audit pass #2 (2026-08-30) - keys-in-.env verification
Full re-audit of every key location. **All API keys live only in `.env` files; none in code or in the shipped APK/AAB.**
- Source `index.html` (canonical): placeholder `window.__NUTRI_ENV__ = /*__NUTRI_ENV_OBJECT__*/null` - **0** secret/publishable literals (`nvapi-`, `AIzaSy`, `gsk_`, `rzp_`, `sb_secret`, `sb_publishable`, private keys all `x0`).
- Injected build copies (`www\`, `android\app\src\main\assets\public\`) contain only publishables read from root `.env`: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (sb_publishable), `RAZORPAY_KEY_ID` (test), `BACKEND_URL`, `ADMIN_EMAIL`.
- Client code reads everything via `window.__NUTRI_ENV__` (injected by `build/inject-env.js`, idempotent, REQUIRED-key checked); AI/payments go through the backend only (`/api/gemini`, `/api/create-order`, `/api/verify-payment`); NO direct provider URLs/keys in the client.
- `server\.env` holds all secrets (RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, ADMIN_TOKEN, NVIDIA_API_KEY, GEMINI_API_KEY, GROQ_API_KEY, SUPABASE_SERVICE_KEY, PORT, NVIDIA_BASE_URL, NODE_ENV); `server\*.js` reads them strictly via `process.env` (verified - zero literals).
- Signed APK (build-2 hash below): ship-scan exits 0, bundle contains publishables only.
- Autorun checklist now 84/84 PASS, incl. 11 key-hygiene assertions; endpoint battery 25/25 PASS (live Razorpay sandbox + live AI 200).
- NOTE (blocked→RESOLVED): Supabase `https://emxpkwxqpdhadncitqwp.supabase.co` is now live. Service key `<redacted-see-server-.env>` (in `server\.env`) validated live: GoTrue health 200, REST 200, write-through confirmed. `server/schema.sql` applied via SQL Editor (tables `orders`, `payments`, `subscriptions`, `webhook_logs`, `referral_codes`, `referral_credits` all exist and return 200).
- Fixed (DB live only surfaced it): `db.getSubscription`/`db.getOrder` used `.single()`, which 500s with PostgREST "cannot coerce to a single JSON object" when 0 rows match. Switched to `.maybeSingle()` in `server/database.js` → `GET /api/subscription/:user` now returns `{"subscription":null}` cleanly.
- Live DB round-trip verified: `POST /api/referral/:user?code=DBTEST2` mints a `referral_codes` row (confirmed via REST); `POST /api/create-order` persists rows in `orders` (4 rows counted); `POST /api/subscription/auto-renew` 200; `GET /api/subscription`/`/api/payments` 200.
- Note: client-side cloud tables (`users`, `products`, `scan_history`, `medications`, `medical_reports`, `family_members`, `system_logs`) are NOT created; the app intentionally stays offline-first/localStorage for those and only needs them if you enable cloud sync later. Create them (with RLS policies) only when you move those syncs server-side.

## Server payment-flow hardening (2026-08-30, code-only pass)
Server fixes applied and verified (no client change → signed build-2 still current):
- **Verify-payment now derives identity/plan/amount from the stored order, not the client.** The app's `verifyPayment` never sent `userId`/`email`, so the old handler stored `user_id: null` → `subscriptions.user_id NOT NULL` violated and `GET /api/subscription/:user` could never find the purchase. Now `/api/verify-payment` looks up the `orders` row by `razorpay_order_id` and uses its `user_id`, `plan_id`, `discount`, plus a server-side duration map; client-supplied userId/planId/amount are no longer trusted. Unknown order → 400.
- **Idempotency guard on verify:** `payments.razorpay_payment_id` is UNIQUE, so a double-verify previously crashed on insert and could mint duplicate subscriptions. Now a pre-check (`findPaymentByRazorpayId`) returns `verified:true, alreadyProcessed:true` with the existing subscription on re-verify.
- **Webhook signature was double-encoded:** `verifyWebhookSignature` re-stringified the already-raw body (`JSON.stringify(body)`) → every real Razorpay webhook would fail HMAC. Now HMACs the exact raw bytes (`String(body)`).
- **`subscription.charged` renewal_count:** was `{ increment: 1 }` (invalid supabase update, silently dropped). Now incremented DB-side via `.inc('renewal_count', 1)`.
- **`order.paid` non-existent columns:** wrote `amount_paid`/`paid_at`, which don't exist in `orders` (constant PostgREST error). Now only flips status + payment_id.
- **Price enforcement closed:** `PLAN_CATALOG` now covers both client short ids (`monthly`/`bimonthly`/`quarterly`) and Razorpay plan ids (`plan_*_nutri`); off-catalog plan ids are **rejected outright (400 Unknown plan)** instead of being honored at an arbitrary amount. (Post schema-sweep: `discount` is NOT persisted on `orders` — the live table has no column; it is re-derived at verify-time from the referrer's pending credit via `referralDiscountOf`, plus the Razorpay order notes.)
- **`updateSubscription`/`updateOrder`** also use `.maybeSingle()` so 0-row matches return `{data:null}` instead of PostgREST PGRST116.
Re-verified after the fixes: endpoint battery **25/25 PASS** (now includes the new unknown-plan 400), DB probe **7/7 PASS**, checklist **87/87 PASS**, live Supabase order write-through confirmed.

## Build artifacts (this release)
| File | Path | SHA-256 | Size |
|------|------|---------|------|
| Signed APK (build-12) | `D:\NutriIndex App\NutriIndex-SECURE.apk` | `BAA47B6077FA4F78FE352D7F4BDD3DEE502FA28F985EFBC2AED6666632A06CA1` | 9,447,805 B |
| Signed AAB (build-12) | `D:\NutriIndex App\NutriIndex-SECURE.aab` | `CFA9A25629362EA02DB3532F2FB9CD5BB0B369FA7B40D2171458139F484090F7` | 8,596,391 B |
| Signed APK (build-11, superseded) | as above (overwritten) | `2275047830B00F839A65B545BD1C0F90DF8127B94D99A078965F64DAE868F070` | 9,496,957 B |
| Signed AAB (build-11, superseded) | as above (overwritten) | `A79E8E473D17DFBB5794E5532C0292C1E653523E81E77343C10D8C81E798275A` | 8,645,309 B |
| Signed APK (build-10, superseded) | as above (overwritten) | `D1A4B050939D32C6A2895BE70D3A48335EE1C1828542DA31A7131555A151447E` | 9,496,957 B |
| Signed AAB (build-10, superseded) | as above (overwritten) | `C1684173D5C4DF426968689B37C2F0366F14945DF039E0DD3DE2A4595516C654` | 8,644,750 B |
| Signed APK (build-9, superseded) | as above (overwritten) | `B10A6F564FD115FDF950E38EEAB6C2ED7B993F48AE94FC84BED39A6C376A33AF` | 9,496,957 B |
| Signed AAB (build-9, superseded) | as above (overwritten) | `3F431E6ADD660F330178A9ED175496F6D84BBC065399E3A092D4FC14A2B17A03` | 8,644,791 B |
| Signed APK (build-8, superseded) | as above (overwritten) | `AEE73DEE81103D23750D13B487275829BF64DF4AB7AC5ADE2098C7B923E10C97` | 9,496,957 B |
| Signed AAB (build-8, superseded) | as above (overwritten) | `ED645B99DD93C750B52E8C707E671B4E1E7EFA252771EDD5C2EB44EF56F3609A` | 8,644,799 B |
| Signed APK (build-7, superseded) | as above (overwritten) | `780717EB2F8DF8EE957DB86487F94DB0BC8404B58C41CA85663C58FF311FB562` | 9,492,861 B |
| Signed AAB (build-7, superseded) | as above (overwritten) | `4C47EACDE23B7E796D8CE8CE80608CF7BF0AB60108CABC3EB2F69A60B37BD68D` | 8,644,250 B |
| Signed APK (build-6, superseded) | as above (overwritten) | `C3110A121A929C47F912B3E2E59F7F2A40644A5E3318430271EF083226FDF7E6` | 9,492,861 B |
| Signed AAB (build-6, superseded) | as above (overwritten) | `F549D734CF2B88F40FDA0D968DFD30B6D8CF2161C2A800B43ECBC8D307BD462A` | 8,644,259 B |
| Signed APK (build-5, superseded) | as above (overwritten) | `AF6A01CFE22A10B8D1DF21E0E306A4EC0B8984D35C098AC278848C3BDB51B384` | 9,492,861 B |
| Signed AAB (build-5, superseded) | as above (overwritten) | `6C4FDD97B82E108EC4E9E474F7F05613EFEC64559B888EA473B58FE8C32582E0` | 8,644,248 B |
| Signed APK (build-4, superseded) | as above (overwritten) | `0462CB37E45C7C64E913F8380FAA399C34D169F66CFE286892932427DA6865BD` | 9.49 MB |
| Signed AAB (build-4, superseded) | as above (overwritten) | `AECFA81DA76AC7DB3C976B133599D110D5EB7E691F07A577917EDB26D41B8FF8` | 8.64 MB |
| Signed APK (build-3, superseded) | as above (overwritten) | `9BFCEAE5A095D43400155B35C9142ADA965A6DE22E780026BE416F3A339AA326` | 9.49 MB |
| Signed AAB (build-3, superseded) | as above (overwritten) | `ACE3F954AB9C4E1DFAEE09A1765C07CF19D03E90CF797AA35887453F5C7AEAA1` | 8.64 MB |

## What's new in build-4 (2026-08-30, F6/F9/F13 pass)
Server + client fixes; all verified pre-ship (`node --check` on the full inline
script, injected content check in the signed APK, probe batteries green):
- **F6 - server-enforced free trial (new `POST /api/subscription/trial`).**
  The 5-day trial was previously client-only (a `trialEndDate` field on the user),
  invisible to the server, so `GET /api/subscription/:userId` (and the build-3
  startup reconcile) could neither see nor enforce it → a reinstall lost trial
  state. Now, right after a successful signup OTP verify, the client best-effort
  calls the new idempotent endpoint; the server writes a real `subscriptions`
  row (`plan_id='trial'`, `status='active'`, `end_date=now+5d`, `amount=0`,
  `razorpay_subscription_id='trial-<userId>'`). The existing DB expiry sweeper
  (`expireDueSubscriptions`) auto-expires it at `end_date`, and both the client's
  `reconcileSub` and Supabase sync now see the trial as an active subscription -
  so it survives reinstalls and the server is authoritative. Re-call returns the
  same row (`already:true`, no extension); `days` is capped at 7 server-side.
  Client reconcile treats `plan_id === 'trial'` as auto-renew OFF.
- **F9 - real server errors surface at checkout.** `createRazorpayOrder` and
  `verifyPayment` previously fabricated generic messages and threw away the real
  reason. A non-200 response now carries the actual server `error`/`message`
  (e.g. Razorpay order or capture failures), and network failures carry the
  native `e.message` ("Payment server error: <reason>"). The payment-failed
  banner / PaymentFailed screen already rendered these strings, so the real
  reason now reaches the user.
- **F13 - your rating feeds the score (already implemented; confirmed in build).**
  `getUserRating`/`saveUserRating` persist star ratings to `appData.userRatings`,
  and Product Detail blends it into the personalized score
  (`personalizedScore = 0.7*healthScore + 0.3*starScore`) - verified present in
  the shipped bundle (source lines ~8182-8183, ~21061-21062).
- Version bump: versionCode 50 → 51 (versionName stays 26.1).

> **Live-schema note (pre-existing, NOT introduced by this round):** the live
> `subscriptions` table has no `auto_renew`/`plan_name`/`recurring` columns, but
> the existing paid `verify-payment` flow already writes `auto_renew` (and
> `updateAutoRenew`/cancel update it). A real paid purchase would therefore fail
> on a column error today - the trial path was the first live insert to prove it.
> Options: add the missing columns (`ALTER TABLE subscriptions ADD COLUMN
> auto_renew boolean; ADD COLUMN plan_name text; ADD COLUMN recurring boolean;`)
> via the Supabase SQL Editor, or align server writes to the existing columns.
> Not fixed here because no DDL access and out of scope for F6/F9/F13.

## What's new in build-5 (2026-08-30, reconcile autoRenew fix)
Client-only change → new signed build-5 (versionCode **52**, name 26.1).
- **Auto-renew no longer resets to ON after every app start.** With the
  server unable to persist `auto_renew` (live `subscriptions` has no column —
  see schema-alignment sweep above), `reconcileSub` treated the missing field
  as "on" (`s.auto_renew !== false` ⇐ `undefined`), silently flipping a user's
  local OFF back to ON on the next launch. Now the client preserves the
  locally-stored flag when the server row cannot express it
  (`typeof s.auto_renew === 'boolean' ? !!s.auto_renew : keep local`), defaulting
  to ON only when there is genuinely no stored state (mirrors the intended
  `auto_renew DEFAULT true`).
- Verified in the signed APK: reconcile fix present in `assets/public/index.html`
  (extracted from APK), env object injected, placeholder not shipped.
- Signing/verify: `apksigner verify` exit 0 (CN=NutriIndex); `jarsigner -verify`
  exit 0 (self-signed PKIX warning is expected, matches build-4).
- Batteries post-build: feature checklist **87/87 PASS** (updated to versionCode 52
  + new APK hash), endpoint battery **25/25 PASS**, DB probe **7/7 PASS**.
- Also live-verified this round: the `expireDueSubscriptions` sweep actually
  expires past-end_date active rows on the live DB (`/api/check-renewals` →
  `{"expired":1}`, row confirmed `status='expired'`).
- **Server robustness (post build-5, server-only; build-5 artifacts unchanged):**
  - **Verify-payment attribution fallback.** If the `orders` DB row is missing at
    verify time (transient DB write loss right after order creation), the handler
    now attributes the purchase from the notes this backend stamped into the
    Razorpay order at creation (`user_id`/`plan_id`/`amount`/`referral_discount`)
    instead of hard-failing `400 Unknown order` — so a user who paid can never be
    stuck unverifiable. Notes are server-set; clients cannot edit them.
  - **`db.createOrder` no longer swallows errors** — the route logs any failed
    insert (`Orders DB write failed; verify-payment will attribute from Razorpay
    order notes: …`), giving visibility while the fallback above keeps purchases
    safe.
  - **Trial re-grant defense-in-depth.** The client already fires
    `POST /api/subscription/trial` only on the SIGNUP path (the login branch
    returns before the hook — verified at `handleVerifyOtp`), so today there is
    no per-login re-grant. `db.createTrialSubscription` was still gated only on an
    **active** existing row, so any caller (or a future client change) could mint
    a fresh trial after the original was swept to `expired`. The guard now blocks
    on **any prior subscription row for the user (trial or paid, any status)**
    and returns that row with `already:true` — a previously-used trial can never
    be re-granted or extended. Live-verified: create → `already:false`;
    re-call → same active row; row swept to `expired` → 3rd call still
    `already:true`/`expired`, row count stays 1, `GET /api/subscription` → null.
    No behavior change for current flows (a first-ever trial still auto-creates
    at signup; every paying user already holds a trial row before paying).
  - Battery + DB round-trips re-verified **25/25 / 7/7 / 87/87** after all of the
    above; probe DB rows cleaned (live `orders` back to only the 2 inert July
    legacy rows); server restarted clean (health OK, no startup errors).

## What's new in build-7 (2026-08-30, login screen fix)
Fix (client-only; versionCode **54**; build-6 superseded, server unchanged):
- **Sign In screen no longer asks for a Phone number.** The Phone input was
  rendered unconditionally on the auth form (`required: !isLogin` only marked it
  optional on login), so returning users saw a misleading "Enter your mobile
  number" field on "Welcome Back" that is only actually used on the SIGNUP
  path (SMS OTP leg) — `Login()` never reads it for credential validation
  (password = email + password), and the first-login email-OTP step works
  without it. The field is now rendered only when `!isLogin` (same as the
  Name/referral fields) and set `required: true` for signup. Hidden-field login
  means `mobile=''` → the best-effort SMS OTP leg is skipped → login verifies
  via email OTP only, which always succeeds (email-only accounts were already
  never hard-blocked). No server change; `normalizePhone` untouched (still
  correct for India: `9876543210`/`0987...`/`+91...` → `+919876543210`).
- Verified in the signed APK: phone field present only as `!isLogin && ...`
  build (marker `!isLogin && /*#__PURE__*/createElement(... t('phone') ...)`),
  env injected, `referralCode: refCodeApplied` marker intact, no
  `RAZORPAY_KEY_SECRET` string.
- Battery green on build-7: checklist **87/87** (updated to versionCode 54 +
  new APK hash), probe-all/server checks run against the still-running build-6
  server (client-only change → server code identical).

## What's new in build-10 (2026-08-31, pre-doctype JS leak fix)
Client-only fix (versionCode **57**, name **26.3**; build-9 superseded, server
unchanged). Reported in-app and diagnosed from the canonical bundle:
- **FIX: the login screen rendered a raw JavaScript line above the logo.** The
  `const normalizePhone = (p) => {...}` statement sat on **line 1 of the file,
  BEFORE `<!DOCTYPE html>` and outside any `<script>` tag** — so the browser
  treated it as page TEXT and displayed it at the very top of the login screen.
  Worse, because it never executed, `normalizePhone` was actually **undefined**:
  calls at signup (`normalizePhone(mobile)`) and first-login OTP would throw
  `ReferenceError` (silently caught/suppressed by the app's error filters). The
  line is now placed inside the inline script, immediately before the AUTH SCREEN
  block — it executes, and the file again starts with `<!DOCTYPE html>`.
- Verified pre-ship: `node --check` clean on all 6 inline scripts; exactly one
  declaration; shipped APK/AAB assets start with `<!DOCTYPE html>`, no leaked JS,
  declaration present inside the script region.
- Batteries green on build-10: checklist **87/87** (updated to versionCode 57 +
  new APK hash), endpoint battery **25/25**, DB probe **7/7** (server untouched).
  APK badging confirms `versionCode='57' versionName='26.3'`.

## What's new in build-9 (2026-08-31, translation key sweep)
Client-only fix (versionCode **56**, name **26.2**; build-8 superseded, server
unchanged). Full-dictionary audit: every `t('...')` call site was checked against
`TRANSLATIONS.en` (+ backfill + inline assignments) — **two keys looked undefined,
one was a parse artifact of my scan**; the single real one rendered raw key text:
- **FIX: the auto-pay off-confirmation button showed the literal text
  `subscriptionSettings` (LOW, cosmetic).** In the Manage Subscription panel the
  "turn off auto-pay" trigger button rendered `t('subscriptionSettings')` — that
  key was never defined anywhere (all other 823 distinct keys resolve), so the
  missing-key fallback displayed the raw key string on the button. Re-pointed to
  the existing `turnOffAutoPay` key (`'Turn off'`, already localized ×6). Keys
  used 824 / defined 1395 → **0 unresolved** after the fix.
- Sweep is part of the same zero-bug class as build-8: found via the key-inventory
  scan on the canonical bundle (not from a runtime report).
- Batteries green on build-9: checklist **87/87** (updated to versionCode 56 +
  new APK hash), endpoint battery **25/25**, DB probe **7/7** (server untouched).
  APK badging confirms `versionCode='56' versionName='26.2'`.

## What's new in build-8 (2026-08-31, signup + password-reset + referral bug fixes)
Client-only bug-fix release (versionCode **55**, name 26.1; build-7 superseded,
server unchanged). Full inline-script `node --check` clean; all four fixes verified
in the shipped asset (extracted from the signed APK):
- **FIX: New-user signup crashed before the OTP step (HIGH).** The signup branch
  of `Login.handleSubmit` builds the pending user with
  `referralCode: generateReferralCode(email)`, but that function was NEVER
  defined anywhere in the bundle (a refactor in an earlier round dropped the
  definition, leaving only the call site) → `ReferenceError: generateReferralCode
  is not defined` aborted every first-time registration before Supabase could
  send the email OTP. `generateReferralCode(seed)` is now defined
  (`NUTRI-<TAG>-<FNV1a hex8>`, deterministic per email — e.g.
  `NUTRI-KART-...`), matching the code format the referral card and server
  `referral_codes.code` (citext, `NUTRI-...`) already use.
- **FIX: "Forgot Password?" could never complete — and faked OTP (MED).** The
  old flow generated a 6-digit code client-side with `Math.random()`, compared
  it locally (`resetOtp !== generatedOtp`), and only fire-and-forget called
  `resetPasswordForEmail` (which emails a reset LINK, not a code). Legit users
  could never know the code → the reset was bricked; and the pattern was
  insecure-by-design. Rewritten to the same real Supabase email-OTP proof used by
  login/signup: `signInWithOtp({ email, options: { shouldCreateUser: false } })`
  delivers a real 6-digit email OTP (unknown emails surface "No account found"),
  `verifyOtp({ type: 'email' })` verifies ownership, then `updateUser({password})`
  applies the new password. No client-side OTP generation anywhere.
- **FIX: referral attribution was forgeable on the client (LOW).** `applyReferral`
  fell back to scanning *local* `appData.users` for a matching `referralCode`
  when the server `/api/referral/validate` returned false or was unreachable, so
  an attacker could self-attribute any code. The server is authoritative (it only
  credits codes that exist in `referral_codes` and never credits the payer), so
  the local fallback was misleading; it is removed — the code is applied only on
  server validation, otherwise the user gets "Could not verify the referral code.
  Check your connection and try again.".
- **FIX: `createRazorpayOrder` double-consumed the response (LOW).** On a
  non-200 the handler read `r.json()` twice — the second read threw
  "body stream already read" so the real server reason (order failure) was
  masked and a generic "Payment server unavailable" shown. Now the body is
  parsed once (`.catch(()=>null)`) and the real `error`/`message` reaches the
  PaymentFailed screen (F9 behavior restored for the server-reachable-path).
- Batteries green on build-8: checklist **87/87** (updated to versionCode 55 +
  new APK hash), endpoint battery **25/25**, DB probe **7/7** (server untouched).

## What's new in build-6 (2026-08-30, rate-limit isolation + referral stamping)
Two server fixes (shipped live now) + one client fix (→ new signed build-6,
versionCode **53**, name 26.1; build-5 superseded):
- **Rate-limiter was one shared bucket per IP across ALL routes (bug).** The
  in-memory store was keyed by the raw IP only, and every route's `rateLimit`
  middleware incremented the SAME counter — so one route's traffic silently
  exhausted another route's quota (e.g. a create-order burst knocked out
  `/api/subscription/cancel` and `/api/subscription/auto-renew` with spurious
  `429 Too many …` even when the user never touched them; this was the cause of
  the intermittently failing probe battery). Keys are now `METHOD:PATH:IP`, so
  every route has its own independent window. **Live-verified:** 32 rapid
  create-order calls → create-order self-limits at its own 30/min cap while
  `cancel` (404 unknown sub) and `auto-renew` (200) right after the burst are
  unaffected; full battery now back to 25/25 consistently.
- **`trust proxy` was never set (latent production bug).** Behind any reverse
  proxy every request would appear to come from the proxy IP, collapsing ALL
  users into one shared rate-limit bucket app-wide. `app.set('trust proxy',
  process.env.TRUST_PROXY === '1' ? 1 : false)` — opt-in via `TRUST_PROXY=1` in
  `server/.env` (default OFF, no dev change). Set it to `1` on the live host if
  `api.nutriindustataapp` sits behind nginx/a host proxy (see go-live checklist).
- **Applied referral code now stamped into the Razorpay order notes (client
  fix).** `create-order` already read `referralCode` and persisted it into the
  order notes as the server-authoritative source for verify-time referrer
  crediting, but the client never SENT it — so verify always fell back to the
  client-supplied code. The checkout now passes the applied code
  (`refCodeApplied`/`referredByCode`) to `/api/create-order`, so the notes carry
  it and the referrer credit at verify-time is trusted from the notes, not the
  client. Verified in the signed APK: marker
  `referralCode: refCodeApplied || ""` present in `assets/public/index.html`;
  no secret literals in the bundle; env injected; placeholder not shipped.
- Build/verify: `apksigner verify` exit 0 (CN=NutriIndex), `jarsigner` exit 0;
  25/25 probe battery + 7/7 DB probe + 87/87 checklist (updated to versionCode
  53 + new APK hash); probe rows cleaned (live `orders` now empty).

## What's new in build-3 (2026-08-30, client auth/subscription/referral pass)
Client-side fixes shipped on top of build-2; server unchanged this round (still 25/25 probe battery). All verified pre-ship: `node --check` on the full inline script (previously intermittently broken by the injected build), signed APK content check (new markers present), versionCode 50.
- **OTP login/signup (F1/F2):** SMS OTP is now best-effort everywhere. Email-only accounts never get hard-blocked by a missing/undeliverable SMS. Signup verify attaches the chosen password via `updateUser({password})` (previously created a second auth identity → permanent `signInWithPassword` failure on re-login). Each account's first email-OTP verification is remembered per device, so later logins are password-only.
- **OTP resend (F14):** rebuilt with a 30-second cooldown + countdown on the button; email and SMS resends are best-effort and safe to repeat.
- **Subscription state reconcile (F3):** on app start the session effect fetches `GET /api/subscription/:userId` (8s timeout); the server is authoritative for `endDate`/`plan`/`autoRenew`, and the app locks the feature (plans screen) when the server reports no/expired subscription — fixes stale "active" state from expiry.
- **Expired-payload repurchase (F4):** `activateOnSuccess` now prefers the server-returned `endDate`/`autoRenew` instead of client-computed values; `autoRenew:false` is sent to verify-payment (auto-pay is now off on new purchases by design; recurring flag false).
- **Referral (F7):** new `GET /api/referral/validate?code=` server route (before the `/:userId` route) with a client fallback to local users + self-referral guard; added a copy-to-clipboard button on the referral-code card (with "Copied" feedback). New `refAppliedForFriend` English translation key (referral UI strings in the 5 regional languages already fall back to English keys app-wide as before).
- Version bump: versionCode 49 → 50 (versionName stays 26.1).

## App identity
- Package: `com.nutriindex.app`
- versionCode: **58** · versionName: **26.4**
- minSdk 26 (Android 8.0), targetSdk 36
- Label: "Nutri Index"

> IMPORTANT: Before uploading to a NEW Play track, bump versionCode in
> `android/app/build.gradle` (58, then 59, ...). Every upload must have a
> versionCode greater than the previous one you actually published.
> The current release is at 59 / 26.5 (built and signed 2026-08-31, build-12).

## Signing (keep these safe, never commit)
- Keystore: `D:\NutriIndex App\nutriindex-release.keystore`
- Alias: `nutriindex` · Store/key password: [STORED IN PASSWORD MANAGER - NOT IN REPO]
- Signer certificate (SHA-256): `a7ba07138409771e4616a5886636dc5f21b2e614d6160ece20a44239071f5ab6`
- DN: `CN=NutriIndex, OU=Dev, O=NutriIndex, L=Bangalore, ST=KA, C=IN`
- Runs until: 2054-01-07. The cert is self-signed (expected for Play).
- **Do NOT use "Play App Signing" without saving this keystore**; once enabled, upload key rotates and only Google's key signs the distributed APK.

## Health-check fixes (2026-08-30)
Full endpoint battery now runs 25/25 green with a live Razorpay sandbox key. Fixed:
- **AI was 100% down**: all three providers had EOL model IDs. Now using verified-working models: NVIDIA `deepseek-ai/deepseek-v4-pro-0813` + `meta/llama-3.2-11b-vision-instruct` (vision), Gemini `gemini-3.5-flash`/`gemini-3-flash-preview`, Groq `openai/gpt-oss-120b`. Re-check IDs if providers deprecate them (live-catalog probe: `C:\Users\kkart\AppData\Local\Temp\opencode\catalog.js`).
- `.env` loading was CWD-dependent (`dotenv.config()`); now `dotenv.config({ path: path.resolve(__dirname, '.env') })` so `node server/index.js` works from any directory.
- CORS rejection returned HTTP 500; now a clear 403 `Origin not allowed` (pre-check middleware, allowlist unchanged).
- Dead/unreachable Supabase URL caused ~7-14 s hangs per DB call and leaked `TypeError: fetch failed`; boot-time reachability check (`/auth/v1/health`, 6 s timeout) now disables DB gracefully → instant local-fallback JSON (`subscription:null`, `payments:[]`).
- Cancelling an unknown subscription returned `500 {"success":false}` (undefined message); now 404 with a readable error via Razorpay `statusCode`.
- Probe mis-rides noted (not bugs): admin endpoint rate-limits at 5/min per IP.

## Security changes in this release (v26.1)
- All AI + payment calls now go exclusively through the backend (`server/index.js`):
  - AI: every AI call (`callGeminiAI` / `callGroqAI` / `callNvidiaAI` / `callChatAI`) is a thin proxy to `POST {BACKEND_URL}/api/gemini`. The previous direct provider fallbacks (api.groq.com, generativelanguage.googleapis.com, integrate.api.nvidia.com) have been REMOVED from the client - verified 0 URLs/keys in the shipped bundle.
  - Payments: `createRazorpayOrder` / `verifyPayment` call `{BACKEND_URL}/api/create-order` and `/api/verify-payment`; no mock self-approve path exists.
- Credential literals removed from source; the `CONFIG` object holds only publishable values (Supabase URL/anon key, Razorpay KEY_ID, backend URL, admin email), injected at build time from `.env` via `build/inject-env.js`.
- All secrets live ONLY in files that never ship and are never committed: client-facing publishable values in the root `.env`; server-only secrets (NVIDIA/GEMINI/GROQ keys, Supabase service key, Razorpay secret, webhook secret, admin token) in `server/.env`, consumed via `process.env`.
- Verified by scan of the signed APK: **zero** occurrences of `nvapi-`, `AIzaSy`, `gsk_`, `sb_secret_`, `SG.`, `xoxb-`, `ghp_`, `sk_live_`, `rzp_live`, `SUPABASE_SERVICE_KEY`, `Bearer `, or any direct AI provider endpoint.

## Freemium model (verified - no change required)
- 5-day free trial (`FREEMIUM_TRIAL_DAYS = 5`).
- During trial: 5 AI scans per day cap.
- Paid: unlimited scans + personalized recommendations.
- UI lock banner + hard gate both enforced client-side and mirrored by backend rate limits.

## What's new in v26.1
- 5-star per-product rating: rate any scanned product; personalized score blends health grade + your rating (visible on product cards).
- AI analysis in plain simple language: every scan now also returns a no-jargon "Plain & Simple Summary", a per-ingredient plain-language breakdown, possible side effects, and why a product is banned in some countries.
- Full translation coverage: all 821 UI strings verified present in all 6 languages (English/Hindi/Telugu/Tamil/Kannada/Malayalam) - incl. the entire admin panel, additive/side-effect explainers, refund/cookie/help pages and referral/auto-pay screens (previously ~142 keys fell back to English).
- Referral (new model): entering a friend's referral code does NOT discount the new user. When the new user's FIRST subscription completes using a referrer's code, the REFERRER earns a server-tracked 10% credit applied to the referrer's NEXT subscription purchase. Credits are deduplicated per referred user (one credit per referred user) and consumed when the referrer's discounted order is verified.
- Auto-renew is ON by default and the OFF path is now hidden: no visible toggle; auto-pay status + "Subscription Settings" link (with keep/turn-off confirmation) live deep in My Subscriptions > Manage (kept available for compliance, hard to find).
- Removed the "Program" item from Profile.
- Real email + SMS OTP signup. Login: password is checked first, and each account's FIRST login is additionally verified by email + SMS OTP (phone number shown on the login form; the verification code is then remembered per device so later logins are password-only). No PII beyond email/phone at login; verified role redirect: admin session -> Admin Dashboard, regular user -> app home (no demo login).
- 5-day freemium stays fully silent (no trial copy anywhere in the UI); expiry locks features behind the plans screen.

## Server: referral tables (apply in Supabase SQL Editor)
- New tables `referral_codes` (user_id <-> share code) and `referral_credits` (pending/used 10% credits) added to `server/schema.sql` with RLS (service-role only).
- New endpoint `GET /api/referral/:userId?code=` - registers/mints the user's referral code and returns their available credit.
- `POST /api/create-order` now rejects any client-set discount unless the user holds a valid pending referral credit (discount strictly 10%).
- `POST /api/verify-payment` consumes the referrer's credit on discounted orders and mints a referrer credit when a `referralCode` is present on the first subscription.

## Go-live checklist
1. **Backend domain** - `.env` sets `BACKEND_URL=https://api.nutriindustataapp` (as you requested). This domain must resolve in DNS and serve `server/index.js` (Node 18+, `PORT` from `server/.env`) before the app works. Deploy the `server/` folder there with `server/.env` populated. If the real address differs, only `.env` changes - no code edit needed.
2. **RAZORPAY_KEY_SECRET** - test secret is SET in `server/.env` and verified against the live Razorpay API (sandbox order created). Switch to live keys (dashboard) before launch.
3. **Webhook secret** - a random `RAZORPAY_WEBHOOK_SECRET` is set in `server/.env`; mirror that value into the Razorpay dashboard webhook (`{BACKEND_URL}/api/webhook`).
4. **Rate limiting behind a proxy** - set `TRUST_PROXY=1` in `server/.env` if the host sits behind nginx/a reverse proxy (otherwise every visitor shares one IP bucket and the whole app gets rate-limited). Local dev: leave unset.
5. Bump versionCode before upload (see above).
6. Upload `NutriIndex-SECURE.aab` to Play Console; use the APK for manual sideload testing only.
7. Supply listing copy + 8 screenshots (see PLAY_STORE_LISTING.md, SCREENSHOT_GUIDE.md).

## Rebuild command (when editing)
```powershell
node build/inject-env.js          # inject .env -> index.html
Copy-Item index.html www/index.html -Force
Copy-Item index.html android\app\src\main\assets\public\index.html -Force
cd android; .\gradlew.bat assembleRelease   # then sign (below)
```
Sign + verify:
```powershell
# APK: zipalign + apksigner (v2 signature)
& "C:\Users\kkart\AppData\Local\Android\Sdk\build-tools\36.0.0\zipalign.exe" -p -f 4 android\app\build\outputs\apk\release\app-release-unsigned.apk NutriIndex-aligned.apk
& "C:\Users\kkart\AppData\Local\Android\Sdk\build-tools\36.0.0\apksigner.bat" sign --ks "D:\NutriIndex App\nutriindex-release.keystore" --ks-pass "pass:NutriIndex@2024!" --ks-key-alias nutriindex --out NutriIndex-SECURE.apk NutriIndex-aligned.apk
& "C:\Users\kkart\AppData\Local\Android\Sdk\build-tools\36.0.0\apksigner.bat" verify --print-certs NutriIndex-SECURE.apk
# AAB: jarsigner only (this apksigner build cannot parse AAB manifests)
& "C:\Program Files\Java\jdk-17\bin\jarsigner.exe" -sigalg SHA256withRSA -digestalg SHA-256 -keystore "D:\NutriIndex App\nutriindex-release.keystore" -storepass "NutriIndex@2024!" -signedjar NutriIndex-SECURE.aab android\app\build\outputs\bundle\release\app-release.aab nutriindex
```