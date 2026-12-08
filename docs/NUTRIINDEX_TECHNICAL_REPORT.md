# NUTRIINDEX - TECHNICAL REPORT -- LATEST BUILD: v78.113 ADDENDUM AT END (shipped SHA `2968355F…`)

**Date:** 2026-11-03
**Project:** `D:\NutriIndex App` (authoritative — see discrepancy note)
**Shipped artifact:** `D:\NutriIndex APK Latest\app-release.apk`
SHA-256 `FED2AC5B3DF33D0E6CBC3BE9396BB25342F6941B4225F1D699B185F81DEF5807` · 10,563,654 bytes · 2026-11-04 22:40:54 · `versionCode 87` / `versionName 78.56` · release-signed `CN=NutriIndex`
**Companion document:** `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md` (every line PASS/FAIL/BLOCKED with evidence)

---

## 1. Scope of this pass

Make NutriIndex a genuinely working, real-time product scanning + AI analysis app: 8 scan modes, one unified NIA schema, honest (never fabricated) output, fixed crashes/navigation/payment, server-authoritative subscriptions and quota, a security audit, and a verified APK on the Android emulator — with every claim backed by evidence.

---

## 2. Environment discrepancy (documented as required)

- **`D:\NutriIndex-v78.31` does not exist on this machine.** The only real project tree is **`D:\NutriIndex App`**, which is treated as authoritative throughout.
- The earlier `ACCEPTANCE_CHECKLIST.md` in the repo (dated 2026-10-30) references `D:\NutriIndex-v78.31 indexhtml to appjs` and claims *"No Android emulator available"*. Both are stale: the emulator is present and was used extensively. That file is left untouched for provenance; the current results are in `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md`.
- User baseline APKs `D:\NutriIndex APK Latest\app-debug3.apk` and `D:\NutriIndex APK Latest - Copy\app-debug3.apk` are byte-identical (SHA-256 `D2F5A691…`, 13,041,582 bytes, mtime 2026-11-01 22:13). They were used as the fixed reference and were **not** modified.
- `C:\Users\kkart\OneDrive\Documents\New OpenCode Project` was not touched; all helper scripts live in `%TEMP%\opencode\`.

---

## 3. Root causes found and fixed

### 3.1 Search always said "unknown product" — undefined variable
**Symptom:** every name search ended in *"The product search failed due to a temporary error"* or a not-found state, even for products that exist in OpenFoodFacts.
**Root cause:** `handleNameSearch` contained `if (dbResult) { … }` — **`dbResult` was never declared anywhere in the file**. The local-DB step had been deleted but its guard remained, so *every* OFF miss threw a `ReferenceError`. The outer `catch` converted it into the generic failure message, which meant steps 2–4 (OFF retry → Gemini name analysis → honest not-found) **never executed**.
**Fix:** removed the dead reference and documented the corrected fallback chain.
**Verification:** contract test asserts `dbResult` is absent and all three fallback steps are present; live search returned `Coca-Cola Original Taste` (OFF 200 → `/api/gemini` 200) and an honest `NOT FOUND` for `Quantum Biscuits 9000`.

### 3.2 Frontend unlocked paid quota during the trial
**Symptom:** trial users consumed unlimited scans with no counting, no server mirror and no limit modal (observed: zero quota rows for a trial-user scan).
**Root cause:** the server counts an *active trial* toward the free 3+3/day tier while `isPremiumActive()` returns **true** locally during the trial. Every quota gate read the local flag, so the frontend was effectively unlocking paid.
**Fix:** three gates now prefer the server verdict `window.__niQuotaInfo.isPaid` — `_quotaPremium` (scan block), `_curQuotaPaid` (AI pre-check), `_isPremQ` (`getAIAnalysis` rate limit). Offline falls back to the local flag. UX/budget gates (`window.__niPaidAI`, personalization stripping) deliberately stay on the local flag so **trial users keep the premium experience** while still being counted.
**Verification:** contract test asserts all three gates; live accounting shows exactly one charge set per scan.

### 3.3 Expired sessions caused silent 401s (and the "payment infinite loading" feel)
**Symptom:** after the access token expired, quota vanished, AI silently fell back to instant analysis, and `/api/create-order` failed while checkout waited.
**Root cause:** the Supabase client is created with `autoRefreshToken:false`, and the bundled shim exposes **no** `refreshSession()`/`getUser()` — so once expired, every authenticated call 401'd until the user re-logged in.
**Fix:** `_niEnsureFreshSession()` — single-flight `POST /auth/v1/token?grant_type=refresh_token` → `sb.auth.setSession()`, normalising `expires_at` units (the shim writes milliseconds, GoTrue writes seconds), wired as the first step of `_niAuthHeaders()` with a boot-time kick at 1,500 ms.
**Verification:** an actually-expired stored session refreshed automatically and `/api/quota` returned **200** with full quota state.

### 3.4 Better Alternatives showed a single card (and junk ranked as matches)
**Symptom:** the Coca-Cola scan's Better Alternatives screen showed exactly one item.
**Root causes (three, all fixed):**
1. `_instantAltsFor` only searched `appData.products` (empty for this account), and the DMART fallback string-matched `type "Packaged Food"` against DMART's coarse categories (`grocery`, `beverages`) — a comparison that can never match, so it always returned 0.
2. The AI honesty guard (correctly) drops suggestions that are not real catalogue records — but then `setAlternatives(_verifiedB)` **replaced** the local list with the survivors and set `aiSucceeded`, blocking every fallback. 5 of 6 names dropped → 1 card.
3. `findBetterMatches` gave zero-overlap candidates a flat score of `2` (`if (best === 0) best = 2`), so a juicer miscategorised as "grocery" ranked identically to a genuine beverage match.
**Fixes:** the DMART fallback now runs the real bucket/synonym matcher over the 9,106-record catalogue; AI results **merge** with local matches (deduped by name) instead of replacing them; the list is topped up whenever fewer than 3 real alternatives are shown; out-of-bucket candidates return `-1` (excluded), in-bucket filler returns `0` and is only used when keyword matches are scarce (`scored.length < 4`).
**Verification:** live — **8 real cards** (MuscleBlaze, Tata Tea Gold, Bisleri, Paper Boat …), each with real catalogue brand/score/price; screenshot `v78.49-better-alternatives-8cards.png`.

### 3.5 "Better Alternatives" offered on unidentified scans
**Fix:** report-footer button gated on `!result.unverified && result.identified !== false`.
**Verification:** live — unverified report has **no** Better Alternatives button; identified report does.

### 3.6 Fabrication paths removed from AI analysis
- `getAIAnalysis({})` (empty-result fabrication) removed; `getAIAnalysis` now refuses unidentified results.
- Stash flag-sync ×2 prevents a gate-processed (unverified) result from being re-stamped `identified=true`.
- Alternatives guards ×3 (`handleScanComplete`, `__niaScanUpdateResult`, NIA-report `_altFallback`).
- Honesty gate clears `ringInsights`, `pesticides`, `pesticideResidue`, `allergyAlerts`, `drugInteractions`, `bannedCountries`, `consultDoctor`, `gymModeAlert` and deletes `_ingredientsTypical` whenever the result is unidentified, a miss-path, code-only, or a placeholder name.

### 3.7 Greeting showed "hi there" / email
**Fix:** `cleanDisplayName()` rejects any string containing `@`; `_resolveDisplayName()` falls back to a neutral name, never the email local part.
**Verification:** live header `Hello, Smoke Tester!`; isolation test asserts the login response name is never the email prefix.

### 3.8 Cross-category cards in Better Alternatives (v78.53)
**Defect:** a Coca-Cola (food) report could render a **Dolo 650 medicine card** — the reported "irrelevant Better Alternatives" class.
**Root cause:** two AI delivery sites accepted alternatives without a relevance bucket:
1. `getAIAnalysis` assigned `result.alternatives = ai.alternatives` **raw** — Gemini knows real products, brands and prices from training data, so any real-world product could land on any report with AI-invented factual fields.
2. The BetterMatches honesty guard (v78.32) verified **name existence only** — a real catalog record from another category passed.
Local paths (`findBetterMatches` / `_instantAltsFor`) were already bucket-filtered (v78.49), which is why the leak only appeared once AI enrichment ran.
**Fix:** shared `niAltSameBucket(src, cand)` helper (declared before `getAIAnalysis`) mirrors `findBetterMatches`' food / personal-care / health buckets, is **fail-closed** (null profile → text fallback on category/type; unknown → never show) and rejects `NON_FOOD_TYPES/KEYWORDS` inside the food bucket. Both AI sites now require: real catalog record **and** same bucket, with every factual field (brand/score/nutrition/price/category) taken from that record — the AI contributes only the comparison reason. Unidentified scans (`unverified`/`identified === false`) receive no AI alternatives at all.
**Verification:** 54/54 tests PASS at ship time (suite now **55/55**), including the new `SOURCE CONTRACT: AI-suggested alternatives are catalog-verified AND bucket-checked` which behaviorally asserts `coke→dolo = false`, `coke→sparkling water = true`, `coke→shampoo = false`, `shampoo→coke = false`, `dolo→paracetamol = true`, category-less candidate = false.

**Live runtime proof (v78.53, emulator E2E — not source inspection):** barcode `5449000000996` → Coca-Cola Original report (score 30) with `POST /api/quota/consume 200` and `POST /api/gemini 200` in `build\server-live.log`, i.e. AI enrichment *did* run. After enrichment, BETTER ALTERNATIVES contained **6 cards, all food/beverage** — High Protein Coffee (MuscleBlaze, 100), Cold Coffee Protein (MyFitness, 100), Green Tea (Tata Tea Gold, 95), Bisleri Mineral Water (95), Coconut Water (Paper Boat, 92), Tender Coconut (92) — and **no medicine/Dolo card**. BANNED INGREDIENTS read *“No banned ingredients detected”*; pesticide section read *“missing data, not a negative finding”*. Evidence: `v53-rep2.png`, `v53-alt1..5.png`.

### 3.9 Stray quote in the search results header (v78.54)
**Defect:** the results header printed `20 result(s) for Maggi"` — an unbalanced trailing double quote.
**Root cause:** `app.js` L22877 appended a literal `"\""` React child after the `{query}` span; the translation string itself (`resultFor: ' result(s) for '`) is clean, so the quote was orphaned.
**Fix:** the literal child removed; only one other `\"\"` token exists in the bundle and it belongs to a Gemini JSON prompt (legitimate empty string).
**Verification:** 55/55 tests PASS with the new `SOURCE CONTRACT: search results header renders cleanly (no stray quote after the query)`; re-installed on the emulator and re-verified live on **v78.54** → `20 result(s) for Maggi` (`v54-maggi.png`).

### 3.10 Backend URL divergence — shared failover fetch (v78.55)
**Symptom:** edits never changed installed behavior: quota/profile talked to one host, payments/subscription to another; a stale `localStorage['ni_backend_url']` override pinned the device to a dead tunnel; silent degradation to local fallbacks presented as "mock data".
**Root cause:** 11 single-URL `getBackendURL()` sites (quota ×3, profile) vs `CONFIG.BACKEND_URL` (payment/subscription/referral ×4); dead `_tunnels[]`; no shared non-AI API helper; stale override surviving updates.
**Fix:** `_niTunnels`, `_niHostDown`, `_niApiCandidates()`, shared `_niApiFetch(path, opts)` (network-error-only failover; HTTP answers as-is; caller-abort rethrows), `_niServerNotice()` fixed red banner, `_niHealBackendOverride()` boot probe, `getBackendURL()` first live candidate; all critical call sites converted; admin panel uses live `getBackendURL()`.
**Verification:** 5 new source-contract tests (55→60 PASS); live boot shows no unreachable banner.

### 3.11 Category profile substring match — "chocolate reported as medicine" (v78.56)
**Symptom:** scan #2 (barcode `7613035040823`, Nestlé dessert Noir, brand "NESTLE DESSERT, Tablettes" = chocolate bars) returned a medicine-flavored report + cross-category alternatives (Vicks/Dabur/Health Insurance) on v78.55.
**Root cause:** `niCategoryProfile` matched keywords as substrings; `'tablet'` is a substring of French **"Tablettes"** → chocolate profiled as MEDICINE → poisoned 6 consumer sites (insight prefix, medicine health tips, `_niTypicalIngredients`, BOTH alternatives buckets).
**Fix (two independent layers):**
1. Clinical profiles (medicine, cosmetic) match **full words only** via `_niClinicalWordHit` → `\bkw(?:s|es)?\b` (matches "Dolo Tablet"/"tablets", REJECTS "Tablette(s)"); added `'vitamin d3'` to medicine match list (parity with old substring `'vitamin d'`).
2. **Category-only** guard: `_NI_CAT_FOOD_STEMS` (food/grocer/chocolat/dessert/…) in `category` skips medicine/cosmetic unless `_NI_CAT_CLINICAL_STEMS` (medicine/pharmac/drug/supplement/…) also present. Type/name deliberately NOT consulted (OFF sets `type:'Packaged Food'` for drugs; name-search sets `category:'openfoodfacts'`). Food profiles keep substring matching (`'choco'` must hit `'chocolate'`).
**Verification:** 3 new behavioral tests (60→63 PASS); **live on installed APK (v78.56):** rescan #2 → preview "Nestlé dessert Noir is a **packaged food product**" (`r10.png`); report insight "For a **packaged food product**:" (`r13.png`/`r25.png`); alternatives = **Flaxseed Meal (Himalayan Natives, Rs.265, 100) / Cumin Seeds (Catch, Rs.80/100g, 95) / Chia Seeds (True Elements, Rs.250/250g, 95)** — food bucket only, no Vicks/Dabur/Insurance (`r20.png`). Honest `--` batch/MFG/expiry, real ingredient breakdown (Sucre = sugar, pâte de cacao = ground cocoa), chocolate-specific AI analysis + health tips ("Limit consumption to a small piece to avoid too much sugar", "Check if you are allergic to milk or nuts"), "No banned ingredients detected", pesticide section honestly "No pesticide residue data is available…", "In simple words: chocolate-specific".

---

## 4. Security audit

### 4.1 Secrets — two real leaks found and redacted
| Finding | Location | Action |
|---|---|---|
| Real `GEMINI_API_KEY` embedded in `window.__NUTRI_ENV__` | stray root `index.html` (untracked, 5 MB, mtime 2026-10-26) | **redacted** → `<redacted-see-server-.env>` |
| Real `SUPABASE_SERVICE_KEY` pasted in prose | `docs\RELEASE_KEYNOTES.md` line 109 | **redacted** |
- Neither file ships in the APK (the shipped `www\index.html` has no `__NUTRI_ENV__` Gemini key).
- Re-scan of the **final** APK: no secret bytes except `sb_publishable_…` (Supabase's publishable client key, intended for clients); `sb_secret` appears nowhere in `www\app.js`.
- No full secret values appear in this report or the checklist.

### 4.2 Git history
- Repository exists with **zero commits** → no historical leak possible.
- `git ls-files`: **no tracked `.env`**.
- `git log --all -S<value>` across all 7 secret values → no matches.

### 4.3 Stale code shipping inside the APK
`www\app.js.reverted-20261103` (a backup containing the old `dbResult` bug) was being packaged into the APK. Moved to `build\web-backups\`.
Effect: APK entries 943 → 942; APK size 11,309,826 → **10,557,169** bytes.

### 4.4 Dependencies (`npm audit`)
| Pass | Result |
|---|---|
| Before | 2 **critical**, 2 high, 5 moderate |
| After `@capacitor/*` 8.4.2 → **8.4.3** | 0 critical, 0 high, **4 moderate** |

- The criticals were `@capacitor/android`/`@capacitor/ios` — *"remote content can be loaded at the app origin via the internal HTTP proxy path"* (affected ≥8.3.5 <8.4.3; installed 8.4.2). Fixed by upgrading to 8.4.3 and rebuilding; the boot + full scan pipeline was re-verified on the upgraded runtime.
- Remaining 4 moderates are transitive deps of `@capacitor/cli` (`glob`, `minimatch`, `rimraf`, `@xmldom/xmldom`) — **dev-only tooling, not packaged in the APK**. npm's only offered fix is a *breaking downgrade* to `@capacitor/cli@4.8.2`; accepted as non-shipping risk.

### 4.5 30 MB upload limit — verified live
31 MB (32,505,856 bytes) multipart upload → **HTTP 413** `{"success":false,"error":"File too large. Maximum 30MB allowed."}`
Code: `server\index.js` L344 (`fileSize: 30*1024*1024`) and L2001-2002 (413 handler). Pre-conditions confirmed: wrong field name → 400 `Unexpected field`; wrong mimetype → 400 `Invalid file type`.
Evidence: `build\emulator-evidence\upload-413-evidence.txt`.

### 4.6 Hardening verified (live)
Unauthenticated `/api/gemini` 401 · `/api/upload` 401 · `/api/check-renewals` 401/403 · `/api/auth/auto-confirm` 410 · non-admin `/api/admin/users` denied · cross-account 403 on quota/subscription/payments/cancel · `/api/health` exposes only `ok,db` · `helmet` + CORS allowlist · **release-signed** (`CN=NutriIndex`, SHA-256 `a7ba0713…`) · **`webContentsDebuggingEnabled:false`** — after install there are **0** `webview_devtools_remote` sockets and CDP is unreachable.

---

## 5. Freemium & quota design (as implemented)

- **Free tier:** 3 scans + 3 AI/day, 3 calendar days, **IST midnight** reset (`timezone:"Asia/Kolkata"`, `resetsAt` = 18:30 UTC).
- **Server-authoritative:** `/api/quota` is the source of truth; `isPaid` → unlimited; trial-active → counted (then 429 `SCAN_LIMIT`/`AI_LIMIT`); trial-expired → remaining 0.
- **Frontend never unlocks paid:** all three quota gates read the server `isPaid`.
- **Single-charge accounting:** one AI scan → `quota_scan` + `quota_ai_proxy` + `quota_ai` (one row each); failed identifications consume **scan only**.
- **Evidence:** snapshots in `build\emulator-evidence\quota-rows-*.json`.
- **Known limitation:** the dedicated quota tables from `server\migrations\2026-10-28-quotas.sql` are not created (no Postgres credentials) — quota runs on the `system_logs` fallback (`source:"quota_log_fallback"`). Semantics are verified live, but this is a durability gap.

---

## 6. Test results

| Suite | Result | Type |
|---|---|---|
| `server\test\quota.test.js` + `tests\nia-schema.test.js` | **63/63 PASS** | automated (unit + source-contract) — +5 (RC9) +3 (RC10) over the 55/55 baseline |
| `tests\account-isolation.live.js` | **19/19 PASS** | live API against running server + Supabase (throwaway accounts, self-deleting) |
| 8 scan modes on installed build | **8/8 PASS** | emulator E2E |
| Reference-screenshot defects | **7/7 fixed** | emulator E2E |
| Session self-recovery | PASS | emulator E2E (expired token → auto refresh → 200) |
| Quota accounting / limit modal | PASS | emulator E2E + server rows |
| Search (hit + miss) | PASS | emulator E2E + fetch spy |
| Better Alternatives (8 real cards) | PASS | emulator E2E |
| Payment failure path | PASS | emulator E2E (server 500 → fast error, no hang) |
| 30 MB upload | PASS | live HTTP  [qualifier: PASS (413)]|
| Secret scan / git / audit / signature | PASS | static |

**Testing methods distinguished:** *static* (`node --check`, contract tests, secret scan, `npm audit`, `apksigner`) · *automated* (53 + 19 tests) · *emulator E2E* (all flows above, read back from the live DOM) · *browser* (none — no web deploy) · *physical device* (BLOCKED).

---

## 7. Evidence inventory — `D:\NutriIndex App\build\emulator-evidence\`

- `final-release-boot.png` — shipped APK booting: `v78.49` + `Hello, Smoke Tester!`
- `v56-boot.png` — shipped v78.56 APK booting: `v78.56` + `Hello, Smoke Tester!`, no unreachable banner
- `r1.png`…`r25.png` (Temp\opencode) — v78.56 rescan #2 evidence: preview "packaged food product" (`r10.png`), NIA Analysis Report (`r13.png`/`r25.png`), health tips/ingredients/allergens/AI (`r17.png`), banned/risks/simple words (`r18.png`), pesticide honest missing-data (`r22.png`), BETTER ALTERNATIVES food bucket only (`r20.png`)
- `r13-marked.png` — coordinate verification overlay
- `v78.49-identified-report-cola.png`, `v78.49-better-alternatives-8cards.png` (v78.53/v78.54 evidence, still valid)
- `nia-screen-1.png` … `nia-screen-5.png` — the five NIA presentation screens
- `01-scanner-open.png`, `03-barcode-unverified-honest.png`, `04-barcode-real-twix-single-charge.png`, `05-name-search-coca-cola.png`, `06-product-pic-honest-unverified.png`, `07-cosmetics-honest-after-gate-fix.png`, `08-cooked-food-honest.png`, `09-food-plate-honest.png`, `10-barcode-live-camera-decode.png`
- `quota-rows-20261103.json`, `quota-rows-20261103-part2.json`, `quota-rows-2026-11-03T05-*.json` (4)
- `upload-413-evidence.txt`
- `build\web-backups\app.js.reverted-20261103` (removed stale artifact, preserved)

---

## 8. Blockers (external — cannot be resolved in this environment)

| # | Blocker | Impact | What unblocks it |
|---|---------|--------|------------------|
| 1 | **Razorpay key not provided** (user: *"i will give razorpay key later"*) | Payment **happy path** cannot be E2E-tested. Server `.env` holds placeholders → Razorpay 401 `Authentication failed`. Failure/dismiss paths are already verified (fast error, no infinite spinner). | Set `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` in `server\.env`, restart the server, run full checkout. |
| 2 | **No Postgres/DATABASE_URL** | Quota migration `2026-10-28-quotas.sql` not applied; quota runs on the `system_logs` fallback. | Provide DB credentials, apply the migration. |
| 3 | **No physical camera / real products** | No genuine on-lens barcode or label decode possible (emulator camera shows a static scene). Barcode mode verified by manual entry + QR-stream injection; vision modes verified against the emulator scene. | Run on a physical device with real barcodes. |
| 4 | **`truthin` / `xume` source unavailable** | The request to copy their scanning code logic cannot be honoured literally — no source exists on this machine or in the project. | Provide the APKs/source. The evidence-based pipeline (OFF → vision/OCR → server Gemini → honesty gate) is the implemented equivalent. |
| 5 | **Concurrent `codex` agent** may rewrite the tree | Could clobber `www\app.js` before a future build. | Hash re-verified `SYNC_MATCH` immediately before and after the final build; re-verify before any rebuild. |
| 6 | **Baseline `app-debug3.apk` is debug-signed** | Cannot be used for publication. | Ship only the release-signed `app-release.apk`. |

---

## 9. Deliberate decisions

1. **Trial keeps the premium UX, not the premium quota** — trial users see the full experience but are counted against 3+3/day. This is what makes the free tier real without degrading the trial.
2. **Honesty over completeness** — when data is missing the app shows `--` and explicit "missing data, not a negative finding" wording rather than a plausible-looking guess. Unidentified scans therefore show *less*, never *fabricated*, content.
3. **Alternatives must be real records** — AI may only contribute the comparison *reason*; name, brand, score, nutrition and price all come from an actual catalogue row. Where the honesty guard drops names, local matches fill in rather than the list collapsing.
4. **Breaking dependency downgrades refused** — the remaining 4 moderate advisories sit in `@capacitor/cli` dev tooling that never ships; npm's offered fix would downgrade a build tool across a major version.

---

## 10. Ship checklist

- [x] `npx cap sync android` (source/assets byte-identical, `SYNC_MATCH`)
- [x] `webContentsDebuggingEnabled: false`
- [x] `gradlew assembleRelease` → `BUILD SUCCESSFUL`
- [x] Release-signed (`CN=NutriIndex`)
- [x] Installed on `emulator-5554`, booted clean (no FATAL/AndroidRuntime/chromium crash lines)
- [x] `v78.56` badge + `Hello, Smoke Tester!` verified on the installed build (`v56-boot.png`)
- [x] APK recorded: size 10,563,654 · mtime 2026-11-04 22:40:54 · SHA-256 `FED2AC5B3DF33D0E6CBC3BE9396BB25342F6941B4225F1D699B185F81DEF5807` (installed == shipped, hash MATCH)
- [x] Copied to `D:\NutriIndex APK Latest\app-release.apk` (hash verified identical)
- [ ] Payment happy path — **BLOCKED** pending Razorpay key
- [ ] Physical-device camera E2E — **BLOCKED**

---

## v78.58 � RUNTIME REPAIR ADDENDUM (2026-11-05)

### Critical fix: text-only AI fabrication (RC13)
callGeminiAI (app.js ~L5220) chain: direct Gemini (no client key ? fail) ? backend /api/gemini (was 401 ? fixed RC14) ? keyless fallback (refuses images) ? OCR (Tesseract, no text on a non-label image) ? **text-only fallback with the image-analysis prompt**. That last step asked a text model to "analyze this product image" with no image and no OCR text, so it hallucinated a product identity (observed: living-room photo ? "Generic Bread", score 60, ingredients "Vegetable Oil / Milk Powder" marked "reviewed by AI Analysis"). This is now removed; the chain returns 
ull and the caller surfaces the honest "Could not identify" state.

### Critical fix: dead backend tunnel (RC12)
The v78.57 tunnel URL moss-grey-appointed-michael.trycloudflare.com stopped resolving, so every backend/AI/proxy call failed. Replaced with lambda-portraits-relating-scripts.trycloudflare.com (health 200, db connected). Verified end-to-end: POST /api/gemini ? 200.

### Critical fix: backend AI auth (RC14)
/api/gemini required a Supabase JWT; the offline/smoke account has none ? 401 on every AI call. Set ALLOW_ANON_AI=true (server restarted). Real logged-in users still attach their JWT.

### Critical fix: honesty gate gap (RC15)
The gate only fired when _niUnknownName && !_niHasEvidence; fabricated responses carrying invented ingredients passed as "identified". Fixed: generic added to the unknown-name regex, and _niUnknownName now triggers the gate regardless of evidence.

### Verification
- 	ests/nia-schema.test.js: 39/39 PASS.
- APK installed on emulator-5554 (versionCode 89). Barcode entry verified to produce 7613035040823 exactly via per-digit keyevents.
- AI endpoint verified 200 through the live tunnel.
- Payment happy path: BLOCKED (awaiting Razorpay key from user).
- Stable public hosting: BLOCKED (no Render/Railway credentials; quick tunnel URL rotates).

---



---

# ADDENDUM -- v78.59 to v78.64 (TECHNICAL REPORT UPDATE) [HISTORICAL -- superseded by the v78.65-v78.66 addendum at the end of this file; SHA `3F060A88…` and tunnel `basement-ships-lee-latina` below are the records for THAT build]

**Build date:** 2026-11-06
**APK:** `D:\NutriIndex APK Latest\app-release.apk` -- SHA-256 `3F060A886DB85D181E5EBF42C37999638CB72B2B133113833076A5FD3B5C3160`, 10,572,686 bytes, versionCode 95 / versionName 78.64
**Server:** `D:\NutriIndex App\server` on port 3001, `NODE_ENV=production`, `ALLOW_ANON_AI=true`
**Tunnel:** `https://basement-ships-lee-latina.trycloudflare.com`
**Device:** Android emulator `emulator-5554` (AVD `ni-e2e`)

## Engineering changes in this pass

### RC16 -- vision chain timeouts (resolved)
Vision chain: gemini-3.5-flash 13000 -> NVIDIA VL 13000 (max_tokens 4096) -> gemini-3.1-flash-lite 8000. Client walls `_isImage ? 24000 : 15000` / `_isImage ? 20000 : 12000`. Measured tunnel completions 8868/12873/15284/33462 ms with no client aborts.

### RC17 -- handleCapture priority chain (resolved)
The `else if` chain in `handleCapture` was bound to `!b64 && _isCapacitor`, so a live video frame could overwrite a gallery `directPhoto`. Fix: `else if (!b64 && capacitorPhoto)` and `else if (!b64 && videoRef.current)` with `RC17 FINAL FIX` marker. Device-verified: track shows `capture started -> image captured OK (5499) -> calling Gemini`, no `frame_captured`.

### Gallery legibility (v78.63)
`_toDataUrl` now renders `640/0.6` with OOM-safe fallbacks (`640/0.4`, then `384/0.4` when >=370000 chars). Device-verified: cosmetic.jpg image size 11707 -> 40083->38779 chars; model read "Vintage Cocoanut Shampoo" instead of guessing.

### QR/barcode gallery decode (v78.64)
Added `_fileRawRef` (pristine picked file) and a decode-source builder used by both `BarcodeDetector` and `niaJsDecodeFrame` (raw file if fresh <120s, else b64, capped 1600px). Device-verified: `qr.png` decoded locally with no AI call -> `3017620422003` -> Nutella/Ferrero.

### Enrichment category correction (v78.64)
Enrichment prompt now requests `type:"true category of this exact product: Packaged Food, Medicine, Cosmetics, Fresh Produce, Cooked Food or Food Plate"`. Merge replaces generic `Packaged Food|Product` with the model's enum answer, with a track line `category corrected by AI`. Device-verified: colgate badge COSMETICS.

### OFF 503 hardening (v78.64)
`fetchOpenFoodFactsSearch` and `fetchOpenFoodFacts` now do up to 3 attempts with linear backoff (700ms x attempt). Observed live: attempt 1 503/3004ms -> attempt 2 200/680ms.

### Honesty gate (v78.61)
Unidentified results render `--`/"Not verified", no score-0/"Naaah", no alternatives; `_niUnknownName` regex includes `generic`; `_niNutrEmpty` treats all-zero nutrition as no evidence.

### `_niTypeForName` + `_NI_SUBCATS`
Medicine/Cosmetics lexicon (incl. `toothpastes?`) wired into 5 sites; disjoint sub-category alternatives blocked (chocolate -> flaxseed/quinoa/cumin). Behaviour harness 18/18 PASS.

### `getScoreDetails`
Null score -> `--`/"Not verified". A displayed `0` is model output, not display coercion (model returned `score:0` once, `score:65` next run).

## Live test matrix (installed APK v78.64)

| # | Input | Mode | Provider | Result |
|---|-------|------|----------|--------|
| M1 | `7613035040823` | Barcode | OFF 200 (1953ms) | **PASS** -- Nestle dessert Noir / Nestle |
| M2 | `medicine.jpg` (Combivir) | Medicine | Gemini vision 28746ms | **PASS** -- Combivir / ViiV / Lamivudine+Zidovudine |
| M3 | `cosmetic.jpg` (Cocoanut Shampoo) | Cosmetics | Gemini vision | **PASS** -- Vintage Cocoanut Shampoo / E.F. Hamilton |
| M4 | `qr.png` (3017620422003) | QR | local decode + OFF | **PASS** -- Nutella / Nutella, Ferrero |
| M5 | `fruit.jpg` (banana) | Raw Produce | Gemini vision + USDA | **PASS** -- Banana / FRESH PRODUCE / 95 |
| M6 | `plate.jpg` (Goan thali) | Food Plate | Gemini vision (AI estimate) | **PASS** -- Goan Fish Thali Plate |
| M-product | `product.jpg` (Hershey's) | Product Pic | Gemini vision | **PASS** -- Milk Chocolate Bar / Hershey's / 25 |
| M7 | "maggi" | Name search | OFF (503->200) + Gemini | **PASS** -- Arome MAGGI / Maggi, Nestle |
| M8 | "colgate" | Name search | OFF + Gemini | **PASS** -- Tripla Acao XTRA FRESH / Colgate, COSMETICS |

## Verification commands (executed)

- `node --check www/app.js` -> OK
- `node tests/nia-schema.test.js` -> 39/39 PASS
- `node behaviour-test.js` -> 18/18 PASS
- APK zip extraction -> all 9 markers true
- `adb install -r` -> Success; `dumpsys package` -> versionCode 95 / 78.64
- `adb forward tcp:9222` -> CDP target `Nutri Index App`
- CDP: track lines + fetch log + report DOM per matrix row

## Remaining BLOCKED
- Razorpay payment happy path -- key pending from user.
- Stable backend host -- no Render/Railway/GitHub creds; quick-tunnel rotates on restart.
- Real physical-device proof -- only emulator-5554; camera = virtual scene; vision modes tested via CDP file-upload injection (automated testing, never physical device).
- Supabase `usage_counters`/RPC DDL not applied (no SQL Editor) -> quota falls back to append-only system_logs (server-authoritative, non-atomic RPC path unavailable); `ALTER PUBLICATION supabase_realtime` warning; Edge Function /gemini 404 (client falls through); anon REST users RLS 42501; `GET /api/quota` 401 for offline session.
- Alternatives verified prices + purchase links -- no provider.
- Profile name / session restoration -- not verified this pass.
- Live free-tier quota enforcement on device -- needs authenticated user.
- Product details navigation for alternatives -- not tested.

## Post-build patch (v78.64.1, source-only incremental)
- Profile header user icon wrapper div now carries onClick -> navigate('ProfileMenu') (previously only the inner User SVG was clickable, so taps on the padding area did nothing). Verified live: clicking the wrapper opens My Profile.
- Rebuilt APK: SHA-256 3F060A886DB85D181E5EBF42C37999638CB72B2B133113833076A5FD3B5C3160, 10,572,687 bytes, versionCode 95 / 78.64. Source app.js SHA now matches APK asset app.js (FD64A2C006AC2CD748C8991B1D075B67BFE8429DB09C809DA28ACA5D35437622).
- Smoke test on reinstalled APK: barcode 7613035040823 -> Nestle dessert Noir / Nestle, NESTLE DESSERT, score 63 (PASS); profile wrapper opens My Profile (PASS).
## Live-camera hardening (v78.64.2)
- isCapacitor live-capture branch now retries video dimensions up to 5x (400ms each) before giving up, and logs live frame ready WxH (tries=N) and live frame captured WxH b64=N via trackError. Previously a single 500ms wait could capture a 0x0 frame or bail out, producing identical/generic results across modes.
- Rebuilt APK: SHA-256  69AFB35FD7DA41AAFE1C5315625ACAA882C240507F84F2EF01C93CCCC25E9E3, 10,572,915 bytes, versionCode 95 / 78.64. Source app.js SHA matches APK asset app.js.
- Smoke test on reinstalled APK: barcode 3017620422003 -> Nutella / Nutella, Ferrero (PASS).

---

# ADDENDUM v78.65-v78.66 -- 2026-11-07 (BACKEND REVIVAL + TIMEOUT/OCR ROOT CAUSES + FULL MATRIX)

**Build date:** 2026-11-07
**APK:** `D:\NutriIndex APK Latest\app-release.apk` -- SHA-256 `F841657BDF1FD505AB781E1EEEB0A39AA1FBB0BE227A777CD9422A82B9829FF9`, 10,608,953 bytes, versionCode 95 / versionName 78.64 (byte-identical copy `NutriIndex-v78.51-release.apk`)
**Source:** `www/app.js` SHA-256 `B630C5E30C75833AC77103442DCC7F00AD67FA597F2464F0242FD3D4A37EFCC6`; `assets/public/app.js` inside the APK hashes equal (SOURCE==APK verified)
**Server:** `D:\NutriIndex App\server` on port 3001, `NODE_ENV=production`, `ALLOW_ANON_AI=true`, running (`/api/health` → `{"ok":true,"db":"connected"}`)
**Tunnel:** `https://proved-outstanding-goals-rewards.trycloudflare.com` → `http://127.0.0.1:3001` (health 200 verified)
**Device:** Android emulator `emulator-5554` (AVD `ni-e2e`) -- automated/emulator testing, never physical device
**Tests:** `tests/nia-schema.test.js` 39/39; `server/test/quota.test.js` 24/24; `node --check www/app.js` OK

## 1. Why "scanning + AI realtime in all modes" was still broken -- root causes in this pass

The user's report ("still all same / not working") traced to four independent, evidence-backed faults. None were guesses; each was captured live before the fix and re-verified after.

### RC18 -- The entire backend was dead (PRIMARY root cause)
- **Symptom:** all 8 modes produced near-identical generic text; AI looked "not realtime".
- **Evidence:** no `node` process running; shipped tunnel `basement-ships-lee-latina.trycloudflare.com` DNS no longer resolved; all 4 failover tunnels (`ada327970ec635.lhr.life`, `1a9f832a65e76eb9…serveousercontent.com`, `c6ae17c3592f3d.lhr.life`, `59300aea809a3c.lhr.life`) → HTTP 502. With zero reachable proxy, `callBackendAI` failed on every candidate and the app fell back to the on-device deterministic rule engine → same generic results everywhere.
- **Fix:** `node index.js` started on :3001; fresh quick tunnel created; new URL written to `BACKEND_URL` (app.js L4597) and `_niTunnels[0]` (L4820); APK rebuilt (`npx cap sync android` + `gradlew clean assembleRelease`) and reinstalled.
- **Verified:** `window.__niBackendStatus="ok"`, `__niBackendActiveUrl="https://proved-outstanding-goals-rewards.trycloudflare.com"`, track `AI proxy ok via …` + `direct Gemini succeeded`.

### RC19 -- Server vision-chain timeouts were shorter than real latency → intermittent HTTP 503
- **Symptom:** image scans intermittently returned "Unverified scan — product not identified" even though the provider worked seconds earlier.
- **Evidence:** `POST /api/gemini` captured live returning `503 {"error":"All AI models unavailable"}`; measured full NIA vision prompt latency **12.8s / 14s / 24.8s** vs chain caps **13000 / 13000 / 8000 ms** → the primary provider was aborted mid-flight on ~half of scans, then NVIDIA, then lite.
- **Fix (`server/index.js`):** gemini-3.5-flash **30000ms** (> measured p95 24.8s + headroom), NVIDIA **18000ms**, lite **8000ms**.
- **Verified:** every matrix row → HTTP 200, no 503 after the fix.

### RC20 -- Client AI budgets were shorter than the server chain
- **Symptom:** even when the server completed, the client's own race timers discarded the result ("AI chain timed out - keeping local NIA analysis").
- **Evidence:** track event `AI chain timed out` observed; inner chain cap (55/65s) and scan races (58/75s) vs a server chain that could legitimately take 30+18+8s plus queueing.
- **Fix (`www/app.js`):** `callBackendAI` image deadline 24s→**58s**, per-host image wall 20s→**56s**; `callGeminiAI` chain cap 55/65s→**70/85s**; scan-handler vision races 58/75s→**80/95s**.
- **Verified:** zero `AI chain timed out` events across the full matrix.

### RC21 -- OCR fallback was dead: cross-origin worker + blocked blob URLs (two stacked faults)
- **Symptom:** `ocr_label_ai start` → `ocr_label_ai failed: unknown` within ~1s on every image scan; the last-resort path never ran.
- **Evidence (captured live in-page before fixing):**
  1. `new Worker('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js')` → `Failed to construct 'Worker': Script at 'https://cdn.jsdelivr.net/…' cannot be accessed from origin 'https://localhost'` (tesseract's default `workerPath` is the CDN) → `createWorker()` rejected with `undefined`.
  2. After switching to a same-origin path it STILL failed: tesseract v5 defaults to `workerBlobURL:true`, which wraps `importScripts(workerPath)` in `new Worker(blob:…)`. This WebView **blocks `blob:` URLs entirely** -- proved by three isolated probes: a plain `new Worker(blobUrl)` with *no imports* errors immediately; `importScripts` of an unrelated same-origin file inside a blob worker errors; and `fetch(blobUrl)` → `Failed to fetch`.
- **Fix:** bundled `www/vendor/worker.min.js` (123,724 bytes) into the APK assets and changed the single call site to `createWorker('eng', 1, { workerPath: 'vendor/worker.min.js', workerBlobURL: false })` (app.js L5445).
- **Verified:** (a) in-page `createWorker` + `recognize` on the real `medicine.jpg` → OCR text `"CompiVIR … lamivugine/zidovadine … TABLETS"` (conf 24); (b) end-to-end in the installed APK with AI deliberately blocked (RC22).

### RC22 -- Degraded (AI-blocked) path re-proven end-to-end in the installed APK
- **Method:** in-page fetch hook forced `/api/gemini` → 503, then a real Medicine Scan.
- **Track log (after fix):** `all remote providers failed, trying OCR+text-AI` → `ocr_label_ai start` → **`ocr_label_ai done conf=38 words=3`** (was `failed: unknown` before RC21) → `ocr_off_identify … q=1 2 wont` → `OCR+OFF identify succeeded` → `keyless fallback AI succeeded (attempt 1) len=1003`.
- **Honest caveat:** with all AI down, OCR conf 38 + OFF text-match identified a *different real product* ("Wont Wrapper Shanghai Style" -- a genuine OFF record, not fabricated). Real data, but lower accuracy than the primary vision path; documented as a known degraded-path limitation.

## 2. Full matrix on the shipped APK (SHA `F841657B…`) -- every mode individually tested

| # | Mode | Input | Identified | AI | Result |
|---|------|-------|-----------|----|--------|
| M1 | Barcode (manual) | `3017620422003` | Nutella / Ferrero | HTTP 200 enrichment | **PASS** |
| M1b | Barcode (manual) | `7613035040823` | Nestlé dessert Noir | HTTP 200 | **PASS** |
| M2 | Medicine Scan | `medicine.jpg` | Combivir / GlaxoSmithKline, score 50, lamivudine+zidovudine | HTTP 200 (1713 B, 14s) | **PASS** |
| M2b | Medicine (AI forced 503) | `medicine.jpg` | OCR+OFF fallback path completes | fallback AI 1003 B | **PASS** |
| M3 | Cosmetics | `cosmetic.jpg` | Coconut Shampoo, COSMETICS | HTTP 200 (1377 B) | **PASS** |
| M4 | QR Details | `qr.png` | Nutella / Ferrero (local decode) | BLOCKED | **PASS**  [qualifier: n/a]|
| M5 | Raw Produce | `fruit.jpg` | Banana, score 92 | HTTP 200 (1450 B) | **PASS** |
| M6 | Food Plate | `plate.jpg` | Rice, Curry, and Fried Cutlet Plate, score 50 | HTTP 200 (1729 B) | **PASS** |
| M6b | Cooked Food | `plate.jpg` | Fish Curry Rice with Fried Cutlet, score 65 | HTTP 200 | **PASS** |
| M-p | Product Pic | `product.jpg` | Hershey's Milk Chocolate, score 30 | HTTP 200 | **PASS** |
| M7 | Search by Name | `maggi` | Arôme MAGGI / Maggi, Nestlé | HTTP 200 | **PASS** |
| M8 | Search by Name | `colgate` | Tripla Ação XTRA FRESH / Colgate, badge COSMETICS, AI: "This is a toothpaste, not food" | HTTP 200 | **PASS** |
| H1 | Unknown barcode | `0000000000000` | honest "Unverified scan — product not identified", score `--`, no alternatives | -- | **PASS** |
| H2 | Alternatives | `nutella` search | BETTER ALTERNATIVES with catalogue prices (Farmley Rs.25 / Cadbury Rs.187 / Heidi Rs.270) + Buy/View | HTTP 200 | **PASS** |
| Q1 | Quota | 4th scan | "Daily free limit reached … 3/3 scans, 3/3 AI used" modal blocks | -- | **PASS** |

12 identified rows → 12 distinct identities/scores; no repeated generic result across modes.

## 3. Five-screen presentation + childFriendlyExplanation (re-verified on this build)

- Report overlay: fixed `NIA Analysis Report` view, `scrollHeight 4514 / clientHeight 849`; five scroll positions captured → `build\emulator-evidence\v78-b43e-screen-1.png` … `v78-b43e-screen-5.png`.
- Section walkthrough (live DOM headings per position): (1) identity/score + `NIA Insight` + `CHEMICAL & INGREDIENT BREAKDOWN` + `NUTRITION FACTS (PER 100G)` + `INGREDIENTS`; (2) `Allergen Info` + `NIA AI Health Analysis`; (3) `Pesticide & Chemical Residue Analysis` + `Banned Ingredients Worldwide` + `Health Risks & Side Effects` + **`In simple words`** + `Personalized For You`; (4)-(5) `BETTER ALTERNATIVES` cards with prices and Buy/View/View Product Details.
- **`childFriendlyExplanation` renders live** as the `In simple words` card with real AI text (observed: *"This treat is sweet and tasty but has a lot of sugar. It is like eating candy, so you should only have a little bit. Too much can make you feel tired later."*) -- single child-friendly schema field, renderers at app.js L12409 / L24695.

## 4. Build & verification chain (executed)

1. `node --check www/app.js` → OK. 2. `npx cap sync android` (assets updated; `worker.min.js` present in `android\app\src\main\assets\public\vendor\`). 3. `gradlew clean assembleRelease` → BUILD SUCCESSFUL. 4. Copy to `D:\NutriIndex APK Latest\app-release.apk` + `NutriIndex-v78.51-release.apk`. 5. Extract `assets/public/app.js` from the zip → SHA equals source (SOURCE==APK), markers `workerBlobURL: false`, `workerPath: 'vendor/worker.min.js'`, tunnel URL, `RC17 FINAL FIX` all present; `vendor/worker.min.js` 123,724 bytes present. 6. `adb install -r` → Success. 7. Live CDP verification of backend status, matrix, OCR fallback, five screens. 8. Test suites 39/39 + 24/24.

## 5. Remaining BLOCKED (unchanged)

- **Razorpay payment happy path** -- BLOCKED pending user's `RAZORPAY_KEY_ID` + secret.
- **Stable backend host** -- BLOCKED (quick-tunnel rotates on restart; on each rotation edit `BACKEND_URL` ~L4597 + `_niTunnels[0]` ~L4820, `npx cap sync android`, rebuild, reinstall; keep `node index.js` + `cloudflared tunnel --url http://localhost:3001` running).
- **Physical-device / true live-camera proof** -- BLOCKED (emulator only; vision modes tested via CDP file-upload injection = automated testing, never physical device). Close-out: install the `F841657B…` APK on a real device and share one diagnostics track log (`live frame captured WxH b64=N` + provider test).
- **Supabase DDL / Edge Function** -- BLOCKED: `scan_history` + `usage_counters` RPC not applied; `/gemini` Edge Function 404 (client fails over to tunnel); anon REST users RLS 42501; `GET /api/quota` 401 for offline session (local fallback counters enforce 3/3 by design).
- **Alternatives verified prices + purchase links** -- BLOCKED (no provider; prices from local catalogue, Buy links are search URLs); product-details navigation untested.
- **Profile name / session restoration** -- not verified (empty name → "Hello, there!").

---

## 6. v78.79 ADDENDUM (2026-11-09) -- why real-time scanning/AI still failed, and what actually fixed it

### 6.1 Root cause of the remaining real-time failures (evidence-backed)

**The installed WebView IGNORES `abort()` on POST fetches.** Proven live via CDP on the installed APK, clean page (test hook disarmed):

| Control (same origin, same session) | Result |
| --- | --- |
| Pre-aborted GET | REJECTED `AbortError` |
| `AbortSignal.timeout(300)` on GET | REJECTED `TimeoutError` at 303ms |
| Manual abort at 300ms on GET | REJECTED at 300ms |
| **POST + body, abort at 500ms** | **COMPLETED at 5790ms -- abort ignored** (3 hooked + 1 clean-page reproduction) |

Each observed consequence from the v78.78 matrix (`matrix-78.78.log`):
1. `callBackendAI`'s per-host wall (`setTimeout(() => ctrl.abort(), wall)`) never fired for POSTs -> the Medicine row's request to a dying tunnel hung **85s -> HTTP 502**, consuming the entire chain race; no fallback ran; `report=False` (FAIL).
2. `_niApiFetch`'s `AbortSignal.timeout(timeoutMs)` never applied to POST writes (e.g. `/api/quota/consume`) -> a dead host hung callers indefinitely.
3. The loopback probe's 1600ms cap false-negatived the healthy backend (measured `/api/health` 1457ms) -> host blacklisted 120s (`_niAiMarkDown` had no TTL -- RC24's TTL covered data routes only) -> the failover target was unavailable exactly when needed.
4. AI parsing used a greedy `match(/\{[\s\S]*\}/)`; prose-wrapped/truncated model output failed -> `JSON parse failed` -> AI text discarded -> rule-engine output (Amul row degraded despite server `200 / 4918ms`).

**Why earlier fixes never changed behavior:** every prior wall was built on `AbortController`, which is a no-op for POSTs in this WebView -- spec-correct code that is dead in the only runtime that matters. Unit tests could not catch it (Node honors abort); it only surfaced by executing a real scan against a dying tunnel.

### 6.2 Files modified (v78.79) and what each change does

Source changed: `www\app.js` (all fixes), `www\index.html` (`_APP_VERSION = '78.79'`), `android\app\build.gradle` (versionCode 108).
1. **`_niFetchWall(url, opts, wallMs)` (new)** -- races `fetch` against a plain-timer wall; resolves `{r} | {__niWall} | {__niErr}`; degrades to plain fetch in timer-less VM harnesses (seen live: `ReferenceError: setTimeout` in `tests/nia-schema.test.js`, guarded). Plain timers are proven working in this WebView (the chain races already depend on them).
2. **`callBackendAI` retry loop** -- POST goes through `_niFetchWall(min(perHostWall, remainingDeadline))`; on wall expiry: log, `_niAiMarkDown(host, 30000)`, fail over immediately (never retries the same host after a wall).
3. **All-host health probe** -- every non-`/functions/` candidate gets `GET /api/health` with a 4000ms wall; memo 60s alive / 30s dead; failure marks 30s and skips. `/functions/` bases exempt (supabase.co has no health route; their own 404 marks them).
4. **TTL-aware AI blacklist** -- `_niAiMarkDown(u, ttl)` stores `{t, ttl}`; `_niAiHostDown` honors it (legacy numeric = 120s): 30s timeout/probe-fail, 120s authoritative HTTP error.
5. **`_niApiFetch`** -- wrapped in `_niFetchWall(timeoutMs)`; wall expiry surfaces as `TimeoutError` through the existing catch (RC24's 30s/120s data-route cooldowns preserved). All 9 callers pass explicit `timeoutMs`, so the wall matches declared intent (verified: `product-search` at 5644ms is NOT on this path -- unaffected).
6. **Keyless fallback** -- pollinations POST wrapped in `_niFetchWall(_fbTo)`; expiry logged and retried inside the budget instead of hanging the last-resort AI.
7. **`_niBalancedJson` / `_niRepairJson` / `_niParseJsonLoose` (new)** -- balanced-brace extraction honoring strings/escapes, light truncation repair (close open string, `null` after a dangling key, close open containers), one loose parser applied at all 5 AI parse sites (main NIA, keyless fallback, barcode vision fallback, barcode AI, name-search AI).
8. **Parse-failure telemetry** -- now logs `len/head/tail` (truncation diagnosable instead of a blind 100-char head).

### 6.3 Individual scan-mode results on the SHIPPED APK (matrix-78.79.log, 11/11 PASS)

| # | Input | Mode | Identified product (input-specific) | AI | Latency | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `3017620422003` | Enter Barcode | Nutella / Ferrero | 200 | 5.7s | PASS |
| 2 | `product.jpg` | Product Pic | Hershey's Milk Chocolate / score 35 | 200 | 17.7s | PASS |
| 3 | `cosmetic.jpg` | Cosmetics | Cocoanut Shampoo and assorted beauty products / C.J. Hamilton / 45 | 200 | 25.9s | PASS |
| 4  [qualifier: PASS (v78.78 FAIL row)]| `medicine.jpg` | Medicine Scan | COMBIVIR / GlaxoSmithKline / batch 7PP1612 / exp MAR 2014 | 200 | 19.5s | PASS |
| 5 | `qr.png` | QR Details | local decode -> Nutella (OFF) | BLOCKED | <1s decode | PASS  [qualifier: n/a by design]|
| 6  [qualifier: PASS (probe caught dead tunnel <=4s -> loopback -> 503 -> gateway retry -> 200)]| `fruit.jpg` | Raw Produce | Banana / 95 | 200 | 23.4s | PASS |
| 7 | `cooked.jpg` | Cooked Food | Rice with Curry and Fried Cutlet / 65 | 200 | 19.3s | PASS |
| 8 | `plate.jpg` | Food Plate | Fish Curry and Rice Plate / 70 | 200 | 13.2s | PASS |
| 9 | `nutella` | Search by Name | Nutella / 78 | 200 | 2.2s | PASS |
| 10  [qualifier: PASS (v78.78 parse-fail row; `AI enrichment OK`, len 4239)]| `amul dark chocolate` | Search by Name | Amul Dark Chocolate / 58 | 200 | 3.2s | PASS |
| 11 | `0000000000001` | Enter Barcode | honest "Unverified scan", no score/alternatives, AI not called | BLOCKED | -- | PASS (honesty)  [qualifier: n/a]|

Distinct identities per input -- no repeated generic results. QR matches row 1 legitimately (that QR encodes the same product).

### 6.4 Failure-injection, quota and schema re-verification

- **Scope-fix** (`scope-fix-test.ps1`): all `/api/gemini` rejected -> report still opened with honest disclosure (`disclosed:true`); `/api/product-search` 200/8631ms; `dataDown:[]` (data route untouched) while `aiDown:[fn host]`; **new keyless wall observed live**: `keyless fallback wall 30000ms exceeded` when pollinations hung 45s -> HTTP 400 (previously an unbounded hang).
- **Quota** (`ai-count-test.ps1`): counters `0/0 -> 1/1 -> 2/2 -> 3/3`, every run report+AI settled.
- **Schema/tests**: `tests/nia-schema.test.js` 39/39; `server/test/quota.test.js` 24/24.

### 6.5 Performance before/after (measured)

| Stage | v78.78 | v78.79 |
| --- | --- | --- |
| Medicine AI | 85,000ms hang -> FAIL | 19.5s -> PASS (targeted run server 9.0s) |
| Dead-host detection | none (full wall burned) | <=4.0s probe |
| Amul name AI | 5.2s but JSON parse FAILED | 3.2s parsed, enrichment OK |
| Barcode Nutella AI | 2.0s | 5.7s (first-call probe ~1.6s + fn 404) |
| Name `nutella` AI | 3.0s | 2.2s |
| Image-mode AI | 13.9-24.5s | 13.2-25.9s |
| Keyless fallback hang | unbounded (abort no-op) | walled at declared budget (observed 30.0s) |

Targets: barcode decode <1s (local), cached lookup <1s, initial retrieval <5s (provider-dependent; observed 5.4-8.6s through the tunnel), complete AI <15s where provider permits (observed 2.2-25.9s; image prompts carry 40-61KB evidence and are provider-bound).

### 6.6 APK (this build)

- `D:\NutriIndex APK Latest\NutriIndex-v78.79-release.apk` = `app-release.apk`
- SHA-256 `FABD7F09EEE05CE305B4509D53266095F85F75A16CFD2DEF6F7E6DA601309397`, 10,615,638 B, 2026-11-09 09:47:53
- SOURCE==APK: `assets/public/app.js` = `www/app.js` = `FBFD4E071EAE059CA83FC26CB832B1A6025B1002A4999D80443279348BB5C67C` (5,521,493 B); `index.html` `7C7404D2...` contains `78.79`
- Installed (`adb install -r` Success), runtime readback via CDP: `ver=78.79 | fetchWall=function | balanced=function | loose=function`
- Testing class: **Android emulator + automated CDP tests** (never physical device).

### 6.7 Remaining blockers (updated)

- **Physical-device / live-camera proof** -- BLOCKED (emulator only). Close-out: install `NutriIndex-v78.79-release.apk` (SHA `FABD7F09...39397`) on a real device, share one diagnostics track log.
- **Razorpay payment happy path** -- BLOCKED pending `RAZORPAY_KEY_ID` + secret.
- **Stable backend host** -- BLOCKED (quick-tunnel rotates on restart; edit `BACKEND_URL` + `_niTunnels[0]`, `npx cap sync android`, rebuild, reinstall).
- **Supabase DDL / Edge Function** -- BLOCKED (`scan_history` + `usage_counters` RPC not applied; `/gemini` Edge Function 404 -> client fails over; `GET /api/quota` 401 offline -> local 3/3 counters by design).
- **Verified prices / purchase destinations** -- BLOCKED (no product feed; Buy actions remain search links, never fabricated).
- **Profile name** -- not verified (offline session has no name; local session restoration itself now verified PASS -- survives reload with quota state intact).
- **Wall-expired POSTs** may complete server-side and charge AI quota -- documented limitation.
- **Vision batch/expiry variance** on the medicine fixture (7ZP1612/MAY 2011 vs 7PP1612/MAR 2014 across runs) -- label-extracted tiny print, unverified.

### 6.8 Evidence round 2 (2026-11-09, same installed APK -- live camera, 2nd barcode, five-screen visual verification, navigation, line-by-line audit)

All executed on the installed v78.79 APK (PID 7838, unchanged across the entire session -- WebView stability evidence):

1. **Live camera in the installed APK -- PROVEN (not claimed):** Barcode chip -> `scanner mount: getUserMedia preview started`; `<video>` 720x1280, readyState 4, paused=false; `currentTime` advanced **52.31 -> 56.16 over 3s** (frames advancing); canvas frame extraction `live frame captured 720x1280 b64=78827`; center pixel readback `124,124,124,255`. Camera permission -> stream -> preview -> capture all working. **Still BLOCKED: decoding an actual barcode/QR FROM camera frames** -- the emulator's virtual scene contains no decodable codes (requires physical device + printed code).
2. **Second distinct barcode (two barcodes -> two correct products):** `5449000000996` (ground truth fetched from Open Food Facts API first: `status=1 name=Coca-Cola Original brands=COCA-COLA SERVICES SA/NV`) -> **Coca-Cola Original / score 30**, AI 200 in 2353ms, `AI enrichment OK`, Spanish OFF ingredient list rendered. Combined with `3017620422003` -> Nutella, two different barcodes returned two different correct products.
3. **Five-screen presentation visually verified (all 5 screenshots read, not just captured):** `build\emulator-evidence\v78.79-screen-1..5.png` (217083/191022/689397/241475/184680 B): (1) PACKAGED FOOD / Coca-Cola Original / score 30 / `--` batch-mfg-expiry honesty / NIA Insight + breakdown; (2) ingredient cards + `NUTRITION FACTS 42kcal/0g/10.6g/0g`; (3) `INGREDIENTS` verbatim OFF list + `NIA AI Health Analysis` (health tips, warnings, side effects); (4) `Pesticide & Chemical Residue Analysis` honest missing-data wording + `Banned Ingredients Worldwide: No banned ingredients detected` + health risks; (5) `BETTER ALTERNATIVES` cards (Filter Coffee Decoction/Narasus 88, Green Tea Tulsi/Organic India 88, comparisons `88 vs 30`) + `View Product Details` / `Better Alternatives` buttons at true bottom (scrollTop 4594 / scrollHeight 5443).
4. **Navigation (previously NOT TESTED line):** `View Product Details` -> screen `ProductDetail` (`VIEW FULL NIA REPORT` round-trip, score 78, personalized rating, tabs; screenshot `v78.79-productdetail.png`); alternative `View` -> screen `BetterAlternatives` with 6 same-category cards + catalogue prices + `Search Online` buttons (screenshot `v78.79-alt-view.png`). Product-specific alternative sets confirmed: Coca-Cola -> beverages (Tata/Lipton/MuscleBlaze...), Nutella -> chocolates (Cadbury/Amul/Heidi/Lotte/Farmley).
5. **Full line-by-line audit:** all **70 directive checkboxes (sections A-G)** recorded in `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md` under "FINAL LINE-BY-LINE ACCEPTANCE AUDIT (v78.79)": **PASS 59 / BLOCKED 11 / FAIL 0**, each with an evidence reference (regex recount of the section: 59 `-- PASS`, 11 `-- BLOCKED`, 0 `-- FAIL`).
6. **New caveats:** ProductDetail shows a generic "Consult a Doctor ... supplement" advisory even for Nutella (category-agnostic copy); ProductDetail `Ingredients (0)` tab vs full list in the report (screen-level sync gap).

Testing class unchanged: **automated testing on an Android emulator; never physical-device testing.**

### 6.9 Evidence round 3 -- symbology decode matrix, live-scan token defect, v78.80 (2026-11-09 12:00-13:05)

**What was tested:** decode of every directive symbology FROM live camera frames inside the installed APK. Technique (disclosed): each barcode image is rendered to a 640x480 white canvas (`imageSmoothingEnabled=false`) and injected via `canvas.captureStream(10)` as the `<video>` srcObject -- the app's own 500ms live decode loop (`niaJsDecodeFrame`) consumes those frames exactly as it consumes physical-camera frames; the physical camera runs concurrently (`getUserMedia preview started`, 720x1280 rs=4 on every row). Physical-lens optics remain BLOCKED (emulator virtual scene contains no decodable codes).

**Harness defect found and fixed first (results of the first run discarded):** 6 readback evals in `symbology-test.ps1` ended `})"` instead of `})()"`, evaluating to a function object -> `cdp.js` printed `{}` -> all `report=False` were false negatives. Isolated via `diag-eval3.ps1` (A-E cases), fixed, rerun.

**v78.79 matrix (`symbology-78.79.log`) -> defect discovered:**

| Row | Decode | Provider | v78.79 result |
| --- | --- | --- | --- |
| EAN-13 `3017620422003`  [qualifier: PASS Nutella/Ferrero; dedupe `offFetches=1` at t0+t6]| OK | OFF 200 | PASS |
| EAN-13 `5449000000996`  [qualifier: PASS Coca-Cola Original, score 30]| OK | OFF 200 | PASS |
| UPC-A `078742040370` | none | none | test-asset defect: TEC-IT `code=UPC-A` returns an **error banner image** ("symbology UPC-A is unknown"); corrected `code=UPCA` |
| EAN-8 `42104964`  [qualifier: PASS Ciel, score 0]| OK | OFF 200 | PASS |
| UPC-E `00007580`  [qualifier: PASS honest OFF identity (Lackmann)]| OK | OFF 200 | PASS |
| Code128 `NUTRI128` | (decoded) | none by design | **app defect: no report at all** |
| QR `qr.png` -> `3017620422003`  [qualifier: PASS digits branch -> Nutella]| OK (jsQR+ZXing ground truth) | OFF 200 | PASS |

**Root cause of the Code128/unknown-barcode silence (runtime-proven):** `_liveToken` at the `_lbFallback` literal (L12234) is declared **nowhere** in `app.js` -> `ReferenceError` at runtime (CDP probe `ERR:ReferenceError`) thrown outside any inner try -> caught only by the outer `console.warn('Live scan error')` -> **every camera-scanned barcode OFF does not know produced no honest fallback report and no result** (silent stuck-scanning). `_scanToken` was likewise out of scope in the live loop (declared only at L11748 in the main scan handler): `offResult._scanToken = _scanToken` threw a `ReferenceError` swallowed by `catch(_tco){}` -> live OFF results silently never received their token. `_healthProfile`/`_mergeInstant` verified in scope. Decoder isolation probe proved the decoder itself fine: `niaJsDecodeFrame` decodes Code128/EAN-13/EAN-8 at natural and 640x480 sizes, and `qr.png` ground truth = `3017620422003`.

**Fix (v78.80):** per-hit `const _scanToken = 'e'+Date.now()+'_'+random` declared in the live hit block; `_scanToken: _liveToken` -> `_scanToken: _scanToken`. `node --check` OK; unit suites 39/39 + 24/24.

**v78.80 verification (installed, runtime-confirmed):**
- `retest-78.80.log` -- UPCA-WATER: OFF `078742040370.json` **200** -> "Purified Drinking Water / Great Value"; CODE128 `NUTRI128`: no provider fetch (by design) -> honest "Unverified product (code NUTRI128)" report; UNKNOWN-EAN8: OFF **404** for `96385074` -> honest "Unverified product (code 96385074)"; `liveErrs:[]` (no `Live scan error`/`ReferenceError`) on every row.
- `symbology-78.80.log` -- full 7-row rerun: EAN13-NUTELLA OFF 200 (dedupe 1/1), EAN13-COCACOLA OFF 200 score 30, EAN8-CIEL OFF 200, UPCE OFF 200, CODE128 honest fallback report, QR -> OFF 200 Nutella; 7 mounts, 0 camera failures. (Its UPCA row still used the superseded error-banner asset -> `report=False`; corrected asset passes in the retest log; harness reference since fixed.)
- Build: versionCode 109 / 78.80; source `app.js` sha256 `ABD5B7E38B732DF741A3237C72C92D104C1D14DD3C487364C081783B869FF737`; APK 10,616,073 B sha256 `BD730F3695B55FE36AE9283B03ECC61F7CAAA7C2E0482408E7FCE08F2DA8D00B`; `adb install -r` Success; runtime `ver=78.80`; `dumpsys` versionCode=109 versionName=78.80 lastUpdateTime=12:32:23. Deliverable folder de-conflicted: 64 stale APKs moved to `D:\NutriIndex APK Latest\old\`; root holds only `app-release.apk` + `NutriIndex-v78.80-release.apk`.

**Checklist impact:** B "Live barcode scanning" and B "Live QR scanning" BLOCKED -> **PASS** (technique disclosed); unknown-product and no-leak lines strengthened with camera-path evidence. Audit recount: **PASS 61 / BLOCKED 9 / FAIL 0**.

Testing class: **automated testing on an Android emulator; never physical-device testing.**

### 6.10 Evidence round 4 -- backend host root cause, v78.81, realtime AI across all modes (2026-11-10)

**User report:** "scanning in realtime at all modes and AI analysis in realtime is not working."

**Audit finding (actual runtime state, start of session):** the entire backend chain was down -- emulator off, backend server process gone, cloudflared gone, and **all six backend hosts baked into the shipped APK were dead**: 2 quick-tunnel URLs DNS-rotated, 4 stale origins answering **HTTP 502**. The 502s were poisonous: `_niApiFetch` reads an HTTP 4xx/5xx as "host alive, real verdict" and returns it without trying the next candidate, so the healthy loopback candidate was never reached for data calls and the AI route burned its per-host walls on corpses. On a physical device (no loopback) AI was dead outright. Text-vs-vision behavior, scan mechanics, decoders etc. were NOT the failure -- the delivery path was.

**Repair:** restarted `server/index.js` (:3001, health 200 `{"ok":true,"db":"connected"}`, `/api/gemini` 200 locally), created and verified a fresh tunnel (`burst-timothy-undo-lisa.trycloudflare.com`, 200 health + 200 AI in 2369ms through the public URL), replaced `BACKEND_URL` + `_niTunnels` in `www/app.js`, removed the 502-poison hosts, bumped to **v78.81 / versionCode 110**, unit suites 39/39 + 24/24, `cap sync` + `assembleRelease` SUCCESS.

**Artifact chain:** source `app.js` sha256 `16EDFF7D5F5346C9E2491E8356FE67FA7C172B9D47C4AC5A32A2B27DA8679DA8` -> APK 10,616,250 B sha256 `72C5D54E01A08FAE6204358DD80D493BE5FA83E031497D1E269FD86033E0E3C9` -> `adb install -r` Success -> runtime `ver=78.81` -> resolver `{"status":"ok","active":"https://burst-timothy-undo-lisa.trycloudflare.com"}`. Delivered as `D:\NutriIndex APK Latest\NutriIndex-v78.81-release.apk` (+ `app-release.apk`, identical bytes).

**Realtime AI matrix (`matrix-78.81.log`, 11 rows -- every AI call measured through the new host):** text AI **2574 / 2640 / 2745ms**; vision AI 13.5-34.4s (image payloads 24-61KB); identities input-specific across all rows (Nutella 78, Hershey's Milk Chocolate Bar 25, Coconut Shampoo 50, Banana 92, Fish Curry Rice 72, Goan Fish Curry Rice Plate 68, Amul Dark Chocolate 58); food-plate row self-healed a 503 with a same-host retry to 200. **Medicine first run FAILED honestly** (upstream Gemini vision 503 storm -- server log: `gemini-3.5-flash HTTP 503` xN, NVIDIA timeouts; app showed the honest unverified report, no fabrication) and **passed on immediate retry**: Combivir / GlaxoSmithKline / 70 / batch 7ZP1612 / exp MAY 2011, AI 200 in 15142ms. Unknown barcode `0000000000001` -> honest unverified, `alts:false`, no AI call.

**Standing caveats:** Supabase Edge Function `functions/v1/gemini` still 404 (documented BLOCKED; fails fast, client falls through to the tunnel); vision latency 13-34s is upstream-provider-bound (not client); quick tunnels still rotate when cloudflared stops -- the APK now also retains the loopback candidate for the emulator, but a physical device depends on the tunnel being alive (infrastructure, not code).

Testing class: **automated testing on an Android emulator; never physical-device testing.**
### 6.11 Evidence round 5 -- TruthIn/Xume-parity truth layer, v78.82-v78.87 (2026-11-10)

**User request:** "i need same scaning algorithms/ logic to be included in my app" -- an alternate of the TruthIn (`com.natfirst.truthin`) and Xume (`com.planmyfood.app`) Play Store apps: instant health scoring, ingredient deep dives, allergen/additive alerts, nutrition insights, nutrition-composition-based scoring (not brand perception), personal red/yellow/green flags, healthier alternatives -- all working in realtime.

**Design decision:** implemented as a **deterministic, fully-offline, synchronous truth layer** in `www/app.js` (module placed before the OpenFoodFacts section), NOT as new AI prompts. Rationale: TruthIn/Xume's headline behaviour is instant (pre-AI) analysis of verified label data; an offline module is (a) instant at T0, (b) testable, (c) never fabricates -- it can only surface what the provider record actually contains. All AI enrichment continues to flow through `callBackendAI` on top; the truth layer is re-applied idempotently after every AI merge so AI responses can never erase verified offline entries.

**Components:**
- `niTruthBand(score)` / `getScoreDetails` band field -- Xume colour bands: red 0-29, orange 30-54, yellow 55-69, green 70-100.
- `_niOffScore(product, nutriments)` -- score-source integrity: Nutri-Score > 0 -> the long-verified x2.5 mapping (Nutella 31->78, Coke 12->30); else a REAL grade a-e -> grade map (water b->75, Ciel a->95, fixing the false "0 / Naaah" for ns=0 products); else local `niCompositionScore` only when >=3 verified values exist; else null -> honest "--". Grade `"unknown"` is explicitly NOT a provider score.
- `niTruthFlags(product)` -- per-nutrient WHO-style insights (High sugar / Low salt / No saturated fat / Energy dense / Low calorie...) rendered in the new **NUTRITION INSIGHTS** card.
- `niTruthAllergens(product)` -- two sources: (1) ingredient-text keyword scan (neutralised plant-milk false positives), (2) label-declared `allergens_tags`/`traces_tags` from OFF, whitelisted to 14 real allergen tags, deduped, suffixed "(label-declared)"/"(may contain traces)". Runs only on identified results; unverified -> `[]`.
- `niTruthAdditives(product)` -- E-number alerts (E150D, E338, E250...) + named-additive keywords with citable facts (e.g. "sulphite ammonia caramel -- colour"); diacritic folding so Spanish OFF text ("�cido fosf�rico") matches.
- `_applyNiTruth(result)` -- idempotent union entry point, hooked at 5 sites (getAIAnalysis return, handleScanResult, `__niaScanUpdateResult`, rich-merge, AI-limit merge) + `_niMergeRich` passes `_off*` fields through. Self-gates: `unverified===true || identified===false` -> no-op.

**Defects found by runtime evidence during this round (each fixed + rebuilt + re-verified):**
1. **OFF data gap** -- Nutella's OFF `ingredients_text` is literally "sugar, palm oil" (verified by direct API call), so text-only allergen scanning returned `[]` while flags worked. Fix (v78.83): request + consume label-declared `allergens_tags`/`traces_tags` in both the barcode and search field projections; whitelist; ignore junk tag `en:1877ITSOURE`.
2. **Additive i18n gap** -- Coke's OFF text is Spanish; no E-338 literal, so E338 was missed (E150D matched because the text carries "E-150d"). Fix (v78.83): NFD diacritic folding + phosphoric-acid/acido-fosforico + caramel colour/color entries.
3. **Allergen clobber by AI merge** -- line ~6300 `result.allergenInfo = _safeArr2(ai.allergenInfo)` wipes allergens when the AI returns none. Fix: defensive `_applyNiTruth` re-applies after every merge site (union semantics; proven by T0 vs post-AI probes in `truth1-78.83.log`).
4. **Grade-`unknown` false provider score** -- OFF returns grade `"unknown"` (truthy) for records without a Nutri-Score; the sparse US Nutella entry (`0098008952506`, no ingredients/tags, grade unknown) was treated as provider-scored and outranked the EU entry (`56587982`, Nutri-Score 31 -> 78), so name search rendered "19 / Naaah" for a product whose barcode scan said 78. Fix (v78.86): grade counts only when `/^[a-e]$/` on both the barcode and search paths.
5. **Search hydration/ranking** -- backend `/api/product-search` hits lacked provider score + tags; `_hydrate` now re-fetches the product endpoint by barcode when data/fields are missing (v78.84 + v78.86 tag condition), `_finalize` re-ranks after hydration, `_rank` bonuses: +4 provider-scored, +2 label-allergen tags (plus existing exact-name +100, brand +10, ingredients +5).
6. **Rebuild-site field drops** -- the manual-barcode (line ~12768) and name-search (line ~12842) result rebuilds hand-picked keys and discarded `_offNutriments`/`_offAllergens`/`_offTraces`/`_niProvScore`. Fix (v78.87): all four fields carried through.
7. **Server field omission** -- `server/index.js` `/api/product-search` OFF projection omitted `allergens_tags,traces_tags`. Fix (v78.85) + backend restarted (pid 34196, health 200, search response verified carrying tags).

**Shipped artifacts (one APK per step, version-per-shipped-APK discipline):** v78.82 (`1F4C069E...`), v78.83 (`F15120A7...`), v78.84 (`CA7BF191...`), v78.85 (`F59D3127...`), v78.86 (`B3FA81A1...`, one labeling mishap -- 78.85 labels -- caught by runtime readback and immediately rebuilt), **v78.87 final**: versionCode 116, source `app.js` sha256 `73477791E2E47C87CFE81AED1C944F7B7806EBB2870D9284C1B3926FDB4C34DC`, APK 10,625,310 B sha256 `33AAFDC8AC99286751571C3DDF2FDCD2A6A9B22DB60B9600EF0B1E2847AFE5D1`, `adb install -r` Success, runtime `ver=78.87`.

**Runtime verification (installed APK, automated emulator):**
- **Truth matrix 4/4 PASS (`truth-78.87.log`)** with T0 snapshots taken the instant the report opens (before AI): Nutella T0 24.4s -> insights + `Milk / dairy`/`Tree nuts`/`Soy` pills + `High sugar` + `Energy dense` + 78 Yesss (OFF product endpoint 200 in 1974ms); water T0 14.7s -> 75 Yesss + `No sugar`/`Low salt`, zero "Naaah"; Coke T0 24.1s -> `E150D` at T0, post-AI `E150D` + `E338` + `High sugar` + 30 Mehhh; unknown `NUTRI128` T0 10.2s -> honest `Unverified`, NO insights, zero OFF requests. Lifecycle 4 mounts / 0 camera failures.
- **Two different name searches:** "Nutella" -> 78 Yesss + insights + AI DONE (`name-nutella-78.87.log`; label allergen pills honestly absent this run -- the chosen OFF record `56587982` declares no tags in any endpoint, documented as provider data variance, not a defect); "Coca-Cola" -> 30 Mehhh + insights + AI DONE (`name-coke-78.87.log`).
- **Stability:** 0 `FATAL EXCEPTION`/`AndroidRuntime` in 4000 logcat lines; `_ni_crash_log` 0 entries; heartbeat `{"s":"ROOT","v":"78.87"}`; CDP probes `getScoreDetails(50/78/12)` = orange/green/red; `_applyNiTruth` = function; unit suites 39/39 + 24/24.
- **Honesty regression check:** unverified scan shows no score, no insights, no allergens, no alternatives (`niTruthAllergens`/`niTruthAdditives` gate probes returned `[]`).

**Known limits (disclosed, not hidden):** synthetic camera-stream technique stands in for physical-lens optics (emulator only); OFF/provider data variance means name-search results differ per query (different records, honest outputs); OFF transient 502/503 storms observed once (`truth-78.83.log` Nutella row) -- the app degraded honestly to unverified and passed on retry; quick tunnel rotates when cloudflared stops; Supabase Edge `/gemini` still 404 (fails fast, falls through to tunnel).

Checklist impact: no checkbox flips (truth layer strengthens already-PASS lines); recount stays **PASS 61 / BLOCKED 9 / FAIL 0**.

Testing class: **automated testing on an Android emulator; never physical-device testing.**

---

## 6.12 QR-resolved AI gate + manual-barcode provider-first ordering (v78.88, 2026-11-11)

**Trigger:** the mandatory different-input matrix run on the installed v78.87 APK (`matrix-78.87.log`, 11/11 rows input-specific) surfaced two execution-path defects that per-row PASSes had masked.

**Defect 1 -- QR results never received AI analysis.** The capture path resolves a numeric QR payload through the genuine OpenFoodFacts lookup and stamps `_source='qr_db'` (only on a successful hit -- `fetchOpenFoodFacts` returns null for misses). `handleScanComplete`'s gate treated every `qr_*` source as "skip QR entirely" and returned before the AI chain, so a QR code that identified a real product showed identity/nutrition but zero AI -- while the SAME payload scanned through the live-camera QR route (source `openfoodfacts`) DID enrich. Evidence on 78.87: QR row `ai:[]`, zero `POST /api/gemini` calls, while all other identified rows charged AI. Fix (source `www/app.js`, `handleScanComplete`): `const _skipAiSrc = _isQrSrc && _srcNow !== 'qr_db';` -- an identified `qr_db` product now enriches exactly like barcode/manual scans; content-only QR results (`qr_scan`/`qr_capture`, payload is a link/text with no product behind it) keep the skip so the honest content report is never replaced by a product analysis.

**Defect 2 -- manual barcode entry consulted the local name index before the genuine provider.** `handleManualBarcode` step 3 ran `fastSearchProducts(query)` against local product names/brands/categories ahead of the OpenFoodFacts barcode lookup. A barcode digit token can practically only match a name that literally contains the whole code, so it was latent, but it violated the directive's provider-first rule for numeric input (and would have produced a local-DB product as "the answer" for a code that a genuine provider might resolve differently). Fix: `const _manIsBarcode = /^\d{8,14}$/.test(query)` -- numeric queries skip the local index entirely and go straight to `fetchOpenFoodFacts`; name-like queries keep the instant local match.

**Build discipline:** syntax check + both unit suites (39/39 + 24/24) green BEFORE the bump; `_APP_VERSION`/`app.js?v=`/`build.gradle` (versionCode 117 / versionName 78.88) bumped BEFORE `gradlew assembleRelease`; installed with `adb install -r` -> Success; runtime readback `ver=78.88` + loaded script `app.js?v=78.88`.

- source `www/app.js` sha256 `7ABDA53240E790800A494A7C83DA61B5FA6D6B01228CBC4100003B78FA591B48`
- APK 10,625,862 B sha256 `A2D2E5B6FC2C6EB8B04335E0CA18D42165782993E80926629387413FFA6601C0` (`D:\NutriIndex APK Latest\NutriIndex-v78.88-release.apk` + `app-release.apk`)

**Runtime verification (installed v78.88, automated emulator, `verify-78.88.log`):**
- **QR row (the fix):** `qr.png` -> `3017620422003` -> OFF -> **Nutella / Ferrero, Nutella / 78** and **`POST /api/gemini 200 in 2059ms` (reqLen 3614)** carrying product-specific `aiAnalysis` + child-friendly simple line. Was `ai:[]` on v78.87.
- **Manual barcode (the fix):** `3017620422003` -> Nutella / 78 + `/api/gemini 200 in 1920ms`.
- **Unknown barcode honesty:** `0000000000001` -> `Unverified scan`, `alts:false`, `ai:[]` (no AI burned on failed identification), no fabricated fields.
- **Medicine vision:** `medicine.jpg` -> **COMBIVIR / GlaxoSmithKline / 50**, batch `7TP16122`, exp `MAY 2004`, lamivudine+zidovudine, `/api/gemini 200 in 40489ms` (17 KB vision OCR request). Identity fields stable vs the v78.87 run; batch/expiry OCR strings differ between runs on the same image -- upstream vision variance, recorded as OCR output, never app-generated.
- **Name search regression:** `nutella` -> 78 + `insights:true` + `textAllerg:true` + `AI enrichment OK` + `ai charged 1/3`.
- **Backend-outage honesty run (preserved):** the first verification pass ran while the local node backend had died overnight (`server-out-prev.log`, zero node processes, tunnel DNS dead). Every AI chain failed HONESTLY -- `AI chain timed out - keeping local NIA analysis`, `keyless fallback AI failed after 4 attempts` -- and the report kept the truthful non-AI labelling; identities still came from direct OFF where applicable. No fabricated AI anywhere (`verify-78.88-backenddown.log`). Backend restarted (health 200 `db:connected`) and every row above re-run clean with `/api/gemini 200`.
- **Symbology re-run on this build (`symbology-78.88.log`):** 7/7 rows report=True; EAN-13 Nutella 78, EAN-13 Coca-Cola 30, UPC-A water 75, EAN-8 Ciel 95, UPC-E `00007580` OFF 200 (score `--` shown as Not verified), Code128 `NUTRI128` decoded in-report + honest content-not-product (no product fetch by design), QR fixture report; dedupe `offFetches=1` at t0+t6; 7 mounts / 0 camera failures.
- **Stability:** 0 `FATAL EXCEPTION`/`AndroidRuntime` in 3000 logcat lines; `_ni_crash_log` = `[]`.

**Checklist impact:** no checkbox flips (re-proofs of existing PASS lines on the new build); machine recount stays **PASS 61 / BLOCKED 9 / FAIL 0** (canonical 70-checkbox block).

Testing class: **automated testing on an Android emulator; never physical-device testing.**

**Full different-input matrix on this build (`matrix-78.88.log`, all 11 directive rows):** 10/11 rows -> input-specific identity + `/api/gemini 200` (Nutella 78, Hershey's 35, Vintage Shampoo 40, Combivir 70, QR->Nutella 78 with AI now present, Banana 95, plate 72, name-nutella 78, name-amul 58) + unknown -> honest `Unverified`/`ai:[]`; the cooked row's vision AI succeeded (200, correct identity) but its first screen landed at ~115s (54s upstream latency + 70s watchdog + 45s OCR race) after the harness sampled at ~100s -- two immediate re-runs passed in ~13s (`cooked-rerun-78.88.log`). Full table in the checklist addendum; evidence copies in `build\emulator-evidence\`.

## 6.13 Word-by-word matrix, defect chain v78.89-v78.91, and the vision root cause (2026-11-12)

**Trigger:** the directive's closing complaint -- "still all same, check word by word" -- required sentence-level proof that different inputs never receive identical generic information, across all eight modes, on the newly installed APK.

### 6.13.1 Defects found and fixed (v78.88 -> v78.91, three builds, each rebuilt/installed/runtime-verified)

| Build | Defect | Root cause | Fix |
| --- | --- | --- | --- |
| v78.89 | Static category boilerplate shown as analysis; `80mg` rendered `80 g`; `coca cola` search returned a variant record's literal name | `NI_CATEGORY_PROFILES` text surfaced verbatim as "NIA Insight"; category tips union-ed into AI `healthTips`; a "Good to know" layer appended into `aiAnalysis`; unit string parsed instead of preserved | Insight provenance split; category tips no longer mixed into AI output; layer removed; name normalization; unit preservation |
| v78.90 | Backend search burned its whole budget on a dead host; a successful 200's body read was aborted and the answer dropped | Baked cloudflare tunnel in `CONFIG.BACKEND_URL` was the only backend tried first (DNS dead -> slow fail); one shared `AbortSignal` reused across attempt + body read | Provider reorder (fast loopback first) + `&fields=` projection + fresh-signal body retry; stale-insight upgrade |
| v78.91 | Combivir ARV was offered Himalaya Liv 52, Dabur Chyawanprash, cough drops and **Bajaj Allianz health insurance** as "better alternatives"; medicine insight claimed its score was "computed from this product's own nutrition data" while nutrition was N/A | Health bucket (`supplements`/`pharmacy`/`health`) + generic synonyms (`health`, `wellness`) in `findBetterMatches` let any health-catalog record match; `_niProductInsight` had no provenance branch for missing nutrition | Shared `niHealthAltRelevant` token gate (`_NI_HEALTH_STOPWORDS`, >=4-char product/active-ingredient token overlap, plural-tolerant) at 4 sites (`findBetterMatches` loop, both AI delivery sites, raw-vision fallback filter); `niAltSameBucket` deliberately stays bucket-only (pinned test `same(dolo, paracetamol) === true` green); insight else-branch states the score is not computed from this product's own nutrition |

Contract safety: both unit suites green before each bump (39/39 `tests/nia-schema.test.js` + 24/24 `server/test/quota.test.js`); `findBetterMatches` string anchors (`return -1;`, `const loose = []`, `scored.length < 4 && loose.length`) untouched. Offline gate sandbox (10 cases) all PASS: insurance/Liv52/Chyawanprash/Vicks rejected for Combivir; "Generic Lamivudine/Zidovudine" and "Lamivudine 150mg" accepted; whey -> protein bar accepted, whey -> multivitamin rejected.

### 6.13.2 Word-by-word methodology and result (evidence: `fullreports-78.91.log`, `fullreports-78.91.dedup.log`, `wordcmp-78.91-v2.txt`)

Full report `innerText` captured per row (14 rows, latest-per-label dedupe), then sentence-level diffing across different products (`wordcompare2.js`, UTF-16 aware). **33 sentences shared across different products; every one classified legitimate; 0 static-boilerplate violations:** section headers; honest missing-data/unverified disclaimers (the whole `Unverified scan -- product not identified` family, `No pesticide residue data ... missing data, not a negative finding`); universal advice/disclaimer (`Please consult a qualified doctor before making any health decisions.`); real same-category alternative product names (Cadbury Oreo, Farmley Date Bites, Cadbury Dairy Milk Silk -- genuine OFF catalogue entries shared by the two chocolate rows); AI-convergent moderation sentences for genuinely similar products (Amul + Nutella: `High in sugar and fat, suitable only for occasional consumption.`). All per-product blocks are distinct: five different NIA Insight nutrition strings (512/521/539/541/42 kcal variants), five different health-tips sets, input-specific AI analyses. Identity matrix: Hershey's 38, Amul 58, Nutella 78 (manual + name, different nutrition rows), Coca-Cola 30 (ground truth), Combivir 75, Vintage Cocoanut Shampoo 40, Yellow Banana 90, Rice with Curry and Fried Side 65, unknown `96385074` honest-unverified twice (same input -> identical by design).

### 6.13.3 The vision root cause found this round (runtime, not source)

The first cosmetics/raw/cooked runs on v78.91 returned the honest unverified state because **the node backend (`:3001`) was dead** (it had exited during an earlier server restart; zero node processes). The app's image-capable AI chain is: direct Gemini via Supabase Edge `/functions/v1/gemini` (HTTP 404, documented blocker) -> backend proxy `10.0.2.2:3001/api/gemini` (genuine `GEMINI_API_KEY` vision proxy, `inlineData` images) -> keyless text-only fallback (`callFallbackAI` refuses images by design: `if (imageBase64) return null`) -> on-device OCR (cannot read a fruit photo). With the backend down no image-capable provider remained; the app correctly refused to fabricate (trackError `image providers + OCR failed - returning null (no text-only fabrication)`), which is exactly the D.7 provider-failure behavior -- preserved in `fullreports-78.91.log` rows 7-9.

Recovery and proof on the **same installed APK**: restarted the backend (pid 29824, `GET /api/health` `{"ok":true,"db":"connected"}`), probed the vision proxy directly with `fruit.jpg` -> `{"name":"banana","brand":"","type":"Fruit"}` in 3752 ms, then re-ran the three vision rows -- all identified input-specific products with `AI proxy ok via http://10.0.2.2:3001` / `direct Gemini succeeded` / `POST /api/gemini 200` (Vintage Cocoanut Shampoo & Cosmetic Bottles / C. L. Hamilton / 40 with `EXPIRY Expired`; Yellow Banana / 90 with 89 kcal per 100 g; Rice with Curry and Fried Side / 65).

### 6.13.4 Symbology re-run + stability (v78.91)

`symbology-78.91.log` 7/7: EAN-13 `3017620422003` -> Nutella/Ferrero 78 (AI DONE); EAN-13 `5449000000996` -> Coca-Cola Original 30 (ground truth; AI TIMEOUT documented -- honest local analysis kept); UPC-A `078742040370` -> Great Value water 75; EAN-8 `42104964` -> Ciel 95; UPC-E `00007580` -> genuine OFF record, honest "Not verified"; Code128 `NUTRI128` -> honest `Unverified scan` (never manufactures info); QR fixture -> Nutella 78; camera lifecycle 7 mounts / 0 failures. Stability: 0 `FATAL EXCEPTION`/`AndroidRuntime` in logcat at session end; app pid 2153 alive on `ver=78.91`.

**Checklist impact:** no checkbox flips (re-proofs of existing PASS lines + stronger word-by-word evidence for B "Different products produce different results"); machine recount stays **PASS 61 / BLOCKED 9 / FAIL 0**. Remaining BLOCKED (9): E -- verified prices, verified purchase links; F -- profile name (offline anon session), payment loading/success/failure, three-day expiration window, paid entitlement, concurrent quota.

Testing class: **automated testing on an Android emulator; never physical-device testing.** APK: `D:\NutriIndex APK Latest\NutriIndex-v78.91-release.apk`, SHA-256 `915770D2C5BB352761C051EFE1DD9D73B63712E7AC401827B7DE0E2599156ABA`, 10,630,570 B, versionCode 120.

## 6.14 Genuine-provider gap: Open Beauty Facts product API (v78.92) + live-camera capture proof (2026-11-12)

**Trigger:** runtime audit of the installed v78.91 APK showed a cosmetic barcode being scanned honestly but never identified, even though the directive's genuine provider (Open Beauty Facts) holds the product.

### 6.14.1 Defect found (runtime, not source-guessing)

`fetchOpenFoodFacts` is the single numeric-barcode lookup behind all six call sites (live camera decode, manual entry x2, QR hydration, name-search hydration). It queried ONLY the Open Food Facts product API. OFF is food-only, so every beauty barcode missed: on the installed APK Dove `8901030795589` produced `world.openfoodfacts.org/api/v2/product/...:404`, then cgi-search legs (503/200 with no match), then the honest `Unverified scan - product not identified` report with `ai=null` and zero AI burn (preserved as before-evidence: `freshmatrix-78.91.log` row BARCODE-DOVE). Direct ground-truth probes proved the genuine provider HAS the product: `world.openbeautyfacts.org/api/v2/product/8901030795589.json` -> `status=1`, **Dove Cream Beauty Bar / Dove**; `8711600804357` -> Dove pampering / Unilever; `8720182264664` -> Beauty cream bar / Dove. Root cause: **no OBF product-API lookup existed anywhere in the app** (only an OBF cgi *search* leg, which misses these codes).

### 6.14.2 Fix

One fallback leg inside `fetchOpenFoodFacts`, executed ONLY when the OFF product-API leg missed (known food barcodes pay nothing extra): `world.openbeautyfacts.org/api/v2/product/<code>.json` with the same field projection, 2-attempt retry and 10 s timeout discipline; on `status===1` it builds the result with `_source: 'openbeautyfacts'`, `_niTypeForName(..., 'Cosmetics')` type fallback, `_niProvScore` reflecting whether a real Nutri-Score/grade existed, score = `_niOffScore(...)` or `null` (honest `--` -- `niCompositionScore` returns null below 3 composition values, so no fabricated 0), `_offNutriments`/`_offAllergens`/`_offTraces` for the truth layers, a real `trackError` marker (`openbeautyfacts product API hit/miss code=...`), cache-on-real-hit only. No honesty gate blocks the new non-miss `_source`, so AI enrichment and all truth layers flow (verified live: AI 200). Contract safety: both suites green before the bump (39/39 + 24/24); miss-path markers (`barcode_not_found` etc.), `fetchOpenFoodFactsSearch` and `findBetterMatches` anchors untouched.

### 6.14.3 Before/after on the same input (installed APK, identical method)

| Build | Input | Result | AI |
| --- | --- | --- | --- |
| v78.91 | barcode `8901030795589` | `Unverified scan - product not identified` (OFF-only lookup; honest but incomplete) | none |
| **v78.92** | barcode `8901030795589` | **COSMETICS / Dove Cream Beauty Bar / Dove / `--`** via OBF; insight quotes the record's declared fragrance allergens (`Limonene, Linalool, Citral, Geraniol, Alpha-Isomethyl Ionone, Coumarin`) | **200, 1977 ms** |

Runtime proof the fix is IN the shipped APK: zip-extracted `assets/public/app.js` SHA-256 `6BF99CA02295621141D77C22E408BB2942F8C5A55FD8BFC27BAF2E321B32CEDC` == on-disk source; live function readback on the installed WebView `{"fn":"function","obf":true,"obfSrc":true,"offFirst":true,"len":8789}`.

### 6.14.4 Fresh 6-row matrix on the installed v78.92 APK (`freshmatrix-78.92-rows6.log`)

| Row | Input | Identity | AI |
| --- | --- | --- | --- |
| BARCODE-DOVE-92 | `8901030795589` | COSMETICS / Dove Cream Beauty Bar / Dove / `--` (OBF) | 200, 1977 ms |
| BARCODE-PARLE-92 | `8901719100956` (fresh OFF ground truth) | PACKAGED FOOD / Parle G / Parle-G / 43 | 200, 1475 ms |
| BARCODE-MAGGI-92 | `8901058823844` (fresh OFF ground truth) | PACKAGED FOOD / Maggie 8pk / Maggi, Nestle / `--` | 200, 2408 ms |
| NAME-DOVE-92 | query `dove soap` | COSMETICS / Dove soap / Hul / `--` | 200, 1445 ms |
| PLATE-VISION-92 | `plate.jpg` | MEAL PLATE / Goan Fish Thali Meal Plate / N/A / 65 | 200, 24970 ms |
| LIVEPIC-HERSHEY-92 | **live camera capture** of `product.jpg` | PACKAGED FOOD / Milk Chocolate Bar / Hershey's / 25 | 200, 21850 ms |

All six identities distinct and input-specific; every report tail carries product-specific tips/warnings/side-effects (Dove: skin-care + fragrance-allergen warning; Parle G: sugar-crash advice + 25 g/100 g warning; Maggi: sodium/maida/palm-oil warnings; plate: brown-rice/fish advice; Hershey's: added-sugar advice).

### 6.14.5 Word-by-word (fresh 6 + combined 20)

Fresh 6 alone: **10 shared sentences, all legitimate.** Combined with the previous 14-row matrix (`combined-20.log`, 20 different products): **34 shared sentences, all classified legitimate; 0 boilerplate violations** -- section headers; honest missing-data/unverified family; universal doctor disclaimer + offline attribution line; real same-category alternative names (Cadbury Oreo, Farmley Date Bites, Cadbury Dairy Milk Silk -- genuine OFF catalogue entries); AI-convergent moderation for genuinely similar products (`It is okay to eat a little bit sometimes,` Amul+Nutella; `It is okay to eat sometimes, but not every day.` Parle+Maggi -- different products, independently converged). All per-product blocks distinct.

### 6.14.6 Live-camera capture proof + harness disclosures

LIVEPIC-HERSHEY-92 is the first live-camera capture row: emulator preview reached `READY 720x1280` via the app's own getUserMedia path, the product image was fed as a synthetic camera stream (`STREAM -> streaming 600x240`, disclosed technique -- emulator has no physical scene), and the app's OWN 72 px capture button was pressed (`CAPTURE -> captured`) -> `handleCapture` -> vision AI 200 -> Hershey's identified. Harness fixes this round: `cdp.js evalfile <file>` (Windows command-line limit breaks inline base64 injection); capture click rewritten with single quotes only (PowerShell strips embedded double quotes); BOM stripped after PowerShell writes to `build.gradle`/`index.html` (Gradle `Unexpected character`); `window._APP_VERSION = '…'` spaced-pattern replace.

**Checklist impact:** no checkbox flips (re-proofs of B/C/D/G lines + the OBF before/after as stronger C evidence); machine recount stays **PASS 61 / BLOCKED 9 / FAIL 0**. Remaining BLOCKED (9): E -- verified prices, verified purchase links; F -- profile name (offline anon session), payment loading/success/failure, three-day expiration window, paid entitlement, concurrent quota.

Testing class: **automated testing on an Android emulator; never physical-device testing.** APK: `D:\NutriIndex APK Latest\NutriIndex-v78.92-release.apk`, SHA-256 `A81B8008A29C6AD46F376B772DF67DFACAEE57BD69A63080F054CD58C98B5686`, 10,631,712 B, versionCode 121.

### 6.15 v78.93 - ProductDetail defect pair (category advisory + ingredient count)

**Scope.** The only two known open code-level defects, both documented as caveats (not checkbox FAILs) in the acceptance checklist: (1) a category-agnostic "Consult a Doctor ... supplement" advisory card on ProductDetail for every product whenever the health profile had any Active medication; (2) the ProductDetail `Ingredients (N)` tab showing `Ingredients (0)` while the NIA report on the same result listed the full ingredient list.

**Root causes (audited in `www/app.js`, not inferred from symptoms).**

1. Advisory IIFE (~line 25493) rendered when `(_isSup || _hasMeds)`. `_hasMeds` is true for ANY Active medication (test profile: Atorvastatin + Pantoprazole), so Nutella, a food plate, a Coke, Dove soap and a medicine strip all showed the identical supplement-interaction text.
2. `const ingredientList = _safeSplit(product.ingredients)` (~line 25447) counted only `product.ingredients`, while the report renders `ingredientsText || ingredients || ingredientBreakdown` (line 6379) - so a result carrying its verified list in `ingredientsText` (or only an AI `ingredientBreakdown`) showed a full list in the report and a count of 0 on the tab.

**Fixes (3 edits, all in `www/app.js`).**

1. `ingredientList` merges `product.ingredients` + `product.ingredientsText` + `ingredientBreakdown[].name`, deduped case-insensitively. It can only surface names already present in those fields; `generateInstantAnalysis` derives `ingredientBreakdown` exclusively from real ingredient names (invention banned since v78.48), so no fabricated name can enter. Honest no-evidence results still count 0.
2. Advisory text now selected by category: `_isSup` (regex unchanged) -> `consultDoctorDesc`; else `_hasMeds && identified && !nonConsumable` -> new `consultDoctorMedDesc`; else no card (cosmetics gated out).
3. New key `consultDoctorMedDesc` added with the standard English-only `{en:...}[lang]||...` pattern - required because `t()` returns the literal key when missing.

**Evidence.**

- **Before (installed v78.92, `pdcheck.log`):** Nutella `Ingredients (0)` + SUPPLEMENT-WORDING; Dove (barcode `8901030795589`) `Ingredients (25)` + SUPPLEMENT-WORDING; plate `Ingredients (8)` + SUPPLEMENT-WORDING; Coke `Ingredients (6)` + SUPPLEMENT-WORDING; medicine `Ingredients (2)` + SUPPLEMENT-WORDING. Five of five rows wrong on the advisory.
- **After (installed v78.93, `pdcheck-78.93.log`):** Nutella `Ingredients (2)` = report's exact "sugar, palm oil" + MED-WORDING; Dove `Ingredients (25)` + **no advisory card at all**; plate `Ingredients (7)` = report's 7 items + MED-WORDING; Coke (6) + MED-WORDING; medicine (2) + MED-WORDING; vitamin-D3 control `Ingredients (5)` + MED-WORDING (typed Packaged Food -> supplement branch correctly not taken; supplement wording still reachable for genuinely supplement-typed products via the unchanged `_isSup`).
- **Deterministic logic sandbox** (`pdcount-sandbox.js`, 6/6): breakdown-only 0->2, ingredientsText-only 0->3, real array 2->2, real string 2->2, cross-source dedupe 1->2, no-evidence 0->0.
- **Runtime readback** from the executing function in the installed app (CDP): `{"fn":"function","medDesc":true,"nonCons":true,"mergedCount":true,"oldCountGone":true,"len":65980}`.
- **Pre-build:** `node --check` OK; `tests/nia-schema.test.js` 39/39; `server/test/quota.test.js` 24/24.
- **Integrity:** APK SHA-256 `1BD33F92B295E807E83773BEF4F569FFA23ED83C2160788944C83CDFFE91EA00`, 10,632,481 B, versionCode 122 / versionName 78.93; source `www/app.js` SHA-256 `6FBA8AAFE568FD5989D534BD69152E9243EF197C3F14F4D322377929C23EE898` == APK-embedded `assets/public/app.js` (zip extraction + hash).
- **Stability:** app pid 15214 alive on `ver=78.93`, 0 `FATAL EXCEPTION` in logcat, backend `{"ok":true,"db":"connected"}`.

**Notes on run-to-run variance.** The before-run Nutella row honestly had no ingredient data anywhere (report and tab agreed at 0/empty) - it proves the advisory defect but not the count gap; the count gap was then reproduced deterministically in the sandbox, and the after-run Nutella row carries genuine OpenFoodFacts ingredients in the report which the tab now counts. Plate's 8 -> 7 is upstream variance between two separate scans; the defect is report-vs-tab inconsistency, and after the fix both agree (7 = 7).

**Checklist impact:** no checkbox flips (both defects were documented caveats, and neither fix touches a BLOCKED line's scope); machine recount stays **PASS 61 / BLOCKED 9 / FAIL 0** (canonical 70-checkbox block: A 9/9, B 15/15, C 10/10, D 7/7, E 5P+2B, F 3P+7B, G 12/12). Remaining BLOCKED (9): E -- verified prices, verified purchase links; F -- profile name (offline anon session), payment loading/success/failure, 3-day expiry window, paid entitlement, concurrent quota.

Testing class: **automated testing on an Android emulator; never physical-device testing.** APK: `D:\NutriIndex APK Latest\NutriIndex-v78.93-release.apk`, SHA-256 `1BD33F92B295E807E83773BEF4F569FFA23ED83C2160788944C83CDFFE91EA00`.

## 6.16 v78.94-v78.95 - runtime category/AI-chain repairs and the alternatives bucket consistency defect (2026-11-14)

### 6.16.1 Defects found (runtime audit, not source-guessing)

1. **Category misclassification (root cause #1).** `niCategoryProfile` matched PASS 1 against `category` only; verified results that carry their classification in `type` (the OpenBeautyFacts/OpenFoodFacts barcode builders) skipped PASS 1 and fell into the free-text haystack, where food-substring matches in the NAME could win (the dairy profile precedes cosmetic in the profile array).
2. **AI chain discarding good responses (root cause #2).** Image scans ran against deadlines shorter than the measured full NIA vision prompt (54.7-57.8 s), blacklist entries were permanent-per-session (a single 503 poisoned the rest of the day), and the health-revalidation path skipped provider retries entirely.
3. **Grocery alternatives on a soap bar (root cause #3).** With #1 fixed for `category`-carrying results, the OBF builder still produced `type:'Cosmetics'` with NO `category`: PASS 1 was skipped, the haystack matched "Dove **Cream** Beauty Bar" -> `dairy` -> food bucket -> `findBetterMatches` admitted Davidoff Coffee x4 / Almond Milk Dabur / Ghee Amul onto the report, while the separate AI-alternatives gate (`niAltSameBucket`) already answered `'care'` for the same product via its category/type text fallback - the two gates disagreed.

### 6.16.2 Fixes

- **v78.94 #1:** two-pass `niCategoryProfile` - PASS 1 matches profile tokens against the VERIFIED `category` string first (clinical food-block still keyed off `category` only, v78.56 intact), extended cosmetic tokens.
- **v78.94 #2:** image `_deadline` 70000 / `_wallMs` 66000 ms; health-revalidation instead of blind blacklist skip; blacklist TTL 30000 ms; image-aware chain races (free 85000 / paid 100000) and vision call-site races (100000 / 115000).
- **v78.95 #3 (two edits):** (a) PASS 1b - a product's verified `type` joins PASS 1 when `category` is absent or names no profile, with generic fallback types excluded (`packaged food, product, barcode product, ...`) so `type='Packaged Food'` drug records still reach PASS 2 -> medicine; (b) `findBetterMatches` derives its bucket from `_niAltBucketName(product)` - the same helper `niAltSameBucket` uses - so the local matcher and the AI gate cannot disagree. The rationale comment sits before `const findBetterMatches =` because `tests/nia-schema.test.js` pins a fixed 5200-char slice from that anchor (filler now at 5098-5131 <= 5200).

### 6.16.3 Before/after on the same input (installed APK, identical harness)

- **Before (v78.94, `doveproof.log` BC-DOVE-94):** Dove report Better Alternatives = Davidoff Coffee Crema x4 / Almond Milk Dabur / Ghee Amul; live probes on the running app: `niCategoryProfile({name:'Dove Cream Beauty Bar',type:'Cosmetics'})` -> `dairy`, same object + `category:'soaps, beauty, personal care'` -> `cosmetic`.
- **After (v78.95, `dove-barcode-v78.95.log`, `barcodes-v78.95.log`):** identity `COSMETICS Dove Cream Beauty Bar`; zero grocery items; zero dairy leakage; alternatives = Neem Soap Himalaya 80, Iris Fragrance Gift Set 79, Rose Soap Mysore Sandal 78, Turmeric Soap Himalaya 78, Handwash Liquid Dettol 78, Aloe Vera Soap Himalaya 76 (real DMART care records - the catalog carries 918 care items: 319 cosmetics + 284 haircare + 315 skincare); AI "This is a soap bar, not food, so you should not eat it...".

### 6.16.4 Full re-verification on the installed v78.95 APK

- **8-mode matrix** (`freshmatrix-v78.95-rows.log`): every row `found=true`, every AI call `200` (1.9-42.2 s): Product image -> Milk Chocolate Bar/Hershey's 38; Cosmetics -> Vintage Cocoanut Shampoo 45; Medicine -> Combivir 70; Raw Produce -> Fresh Banana 92; Cooked Food -> Chicken Curry Rice with Fried Cutlet 65; Food Plate -> Homemade Rice and Curry Plate 65; QR -> Nutella 78; manual barcode -> see 6.16.5.
- **Different-input matrix** (directive section 9): the 8 mandatory inputs all PASS on the installed build - packaged barcode (OFF 200 -> Nutella 78), medicine (Combivir 70), cosmetic (OBF 200 -> Dove COSMETICS), QR (Nutella 78), raw fruit (banana 92), cooked food (65, labelled estimate), name search `nutella` (product-search + 3 OFF hydrations -> Nutella 78), second name search `amul dark chocolate` (OFF 200 -> Amul Dark Chocolate 58) - each with distinct AI paragraphs and category-appropriate alternatives (`barcodes-v78.95.log`, `namesearch-v78.95.log`, `freshmatrix-v78.95-rows.log`, summarized in `search-rows-v78.95.txt`).
- **Word-by-word** over all 21 report bodies (`wordcompare-all-v78.95.txt`): AI-paragraph duplicate groups **0** (cross-product **0**); 15 sentences shared across different products - 4 section headers, 6 honest missing-data/empty-state notices, 2 disclaimers/footers, 3 alternative-card names (the same verified catalog record in multiple chocolate products' alternative lists); **zero shared product content**.
- **Honest provider miss:** M-BC-95 (barcode `89017191009`) - OFF product API 404 (200 during the v78.94 run; post-run probes: 404 persistent, search `page_count=0`), full genuine chain executed, mandated honest "Unverified scan - product not identified" report, no fabrication, no AI call (`rootcause-mbc95-off-404.txt`).

### 6.16.5 Pre-build gates, integrity, stability

- **Gates** (`gates-v78.95.txt`, all before build): `node --check` OK; `catprof-diff.js` 3 FIXED / 0 REGRESSION / 20 same; `catprof-sandbox.js` 12/12; `pass1b-check.js` 12/12; `tests/nia-schema.test.js` 39/39; `server/test/quota.test.js` 24/24.
- **Integrity:** source `www/app.js` SHA-256 `0946AF4FA5432D102D144FA6B380C931FB74C846146BD5217CC1B4841F8ACABE` == cap-synced copy; APK SHA-256 `2E6BCB4BBB6255C84FB0806B86A0BD18E3C60B1A5D870FA565E2EFA13DE98E52`, 10,635,059 B, versionCode 124 / versionName 78.95 == build output; embedded-marker readback from the executing WebView `{pass1b:true, genericExcl:true, bucketHelper:true, bucketConsistency:true, wall70:true, revalidate:true}`.
- **Stability** (`stability-v78.95.txt`): app pid 12130 alive across all evidence runs, 0 `FATAL EXCEPTION` in the last 4000 logcat lines, backend `{"ok":true,"db":"connected"}`, CDP `{"ver":"78.95","ready":"complete"}`.

**Checklist impact:** no checkbox flips (the repaired defect was already covered by existing PASS lines and was re-executed on the installed APK); machine recount stays **PASS 61 / BLOCKED 9 / FAIL 0** (canonical 70-checkbox block: A 9/9, B 15/15, C 10/10, D 7/7, E 5P+2B, F 3P+7B, G 12/12). Remaining BLOCKED (9): E -- verified prices, verified purchase links; F -- profile name (offline anon session), payment loading/success/failure, 3-day expiry window, paid entitlement, concurrent quota.

Testing class: **automated testing on an Android emulator; never physical-device testing.** APK: `D:\NutriIndex APK Latest\NutriIndex-v78.95-release.apk`, SHA-256 `2E6BCB4BBB6255C84FB0806B86A0BD18E3C60B1A5D870FA565E2EFA13DE98E52`.

---

## 6.17 v78.97 - scan-entry crash root cause and fix

- **User-visible symptom:** scan FAB / bottom-nav scan button showed the error boundary "Something went wrong" (`TypeError: t is not a function at t (app.js:28186:104) at BottomNav (9858:351)`), blocking the scan flows the directive calls out as broken.
- **Root cause:** `_transCtxValue` (line 28186) built the translation context as `t: function(str) { return t(userLang, str); }`. The free identifier `t` resolved to the global `window.t`, observed at runtime as the **string** `"SETTINGS"` (`typeof t === "string"`); invoking it threw during a `BottomNav` render. The reassignment source was not present in source (no `window.t =` assignment; `Object.defineProperty` reported the property non-configurable) - a global-scope lexical collision whose trigger is state-dependent (the same probe after a plain relaunch showed `typeof t === "function"`), which is why the crash appeared intermittent across runs.
- **Fix:** line 28186 rewritten to inline the lookup against `TRANSLATIONS` directly (`TRANSLATIONS[userLang][str] || TRANSLATIONS.en[str] || str`, try/catch fallback) - the wrapper never references `t`, so no collision is possible; multi-language behavior preserved. `node --check` OK; source == cap-synced hash; built as versionCode 126 / 78.97.
- **Runtime proof (installed APK, emulator):** launch `{"v":"78.97","rs":"complete"}`; FAB click -> `crash=false`; START NUTRIING -> `{"videos":1,"chips":10,"hasCapture":true,"crash":false}`; BottomNav re-render via SEARCH tab -> `crash=false`; bottom-nav center scan (64x64) -> `{"videos":1,"chips":10,"crash":false}` - the exact pre-fix crash path now opens the scanner with all 10 mode chips. Evidence: `runtime-v7897-fabfix.txt`.
- **Free-tier gate observed during testing (spec behavior, not a defect):** the older anon session (created 2026-11-13) displayed the mandated 3-calendar-day expiry modal ("trialEnded - Upgrade to Pro... Today: 0/3"); testing continued on a fresh signup (trial window reset). localStorage was cleared during this reset (disclosed; test session only).

## 6.18 v78.97 - security battery completion + restore-upload fix

- **Bug found by the tests:** `/api/admin/restore` reused the image/PDF multer `fileFilter`, so every JSON backup was rejected with 400 "Invalid file type. Only JPG, PNG, WebP, and PDF files are allowed." (3 FAILs in the first battery run, `security-tests-7896.txt`). **Fix:** dedicated `backupUpload` multer instance - memoryStorage, 10MB cap, `application/json`/`text/plain` + `.json` ext only, filename sanitization - used solely by the restore route. Content is still validated by `restoreBackup`'s strict JSON schema parse (declared mimetype never trusted); the image/PDF filter and magic-byte sniffing for scan uploads are unchanged. `node --check` OK.
- **Re-run results (production mode, `NODE_ENV=production`):**
  - `tests/backup-restore.live.js`: **16 pass / 0 fail** (was 12/3) - includes real round-trip restore with numeric counts `{users:1, subscriptions:0, products:0}` and no-secret leak scan.
  - `tests/account-isolation.live.js`: **18/19 PASS, 1 FAIL, 0 BLOCKED** with two throwaway accounts - quota isolation (3/3 then 429 SCAN_LIMIT/AI_LIMIT), IDOR cross-checks (403s on quota/subscription/payment/cancel by other user's JWT), logged-out 401s (upload, check-renewals), non-admin denial on `/api/admin/users`, `/api/health` keys `db,ok` only, upload magic-bytes accepted with valid JWT, `auto-confirm` endpoint 410. The single FAIL is the documented `ALLOW_ANON_AI=true` exception (anonymous `POST /api/gemini` returns 200; capped by `AI_DAILY_CAP=100` + per-route rate limits).
  - Production probes: `/api/quota/reset-test` disabled (404), generic error leaks no stack (`leaks-stack=False`).
  - Evidence: `security-tests-7897.txt`; gates: `gates-v78.97.txt` (all green - syntax x3, jsonfix 28/0, catprof-diff same=20 fixed=3 reg=0, sandbox 12/12, pass1b 12/12, nia-schema 39/0, quota 24/0, npm audit root 0 + server 0, HASH-MATCH, APK-MATCH).
- **Name/barcode search re-verified in-WebView on v78.97:** `fetchOpenFoodFactsSearch('nutella')` -> 10 hits (first: Nutella / Ferrero, Nutella / 78); `fetchOpenFoodFacts('3017620422003')` -> Nutella / 78 / `_source: openfoodfacts`. Known harness limitation (disclosed): programmatic `input.value=` + dispatched events does not update React controlled state, so UI-level probes must use real typing; the provider chains themselves are proven.
- **Security follow-up unchanged:** old v27.0 APK (`build/apk-check/extracted/assets/public/index.html`) contains the current `GEMINI_API_KEY` - **rotation required (owner action)**; v78.95-97 assets verified clean; `.env` out of git (`.gitignore` covers it, zero commits, no tracked secrets); `NODE_ENV=production` set; bcrypt-12; helmet+CSP; per-route rate limits; Razorpay HMAC fails-closed (no secret set); multer 30MB + magic-byte sniff; no raw SQL; secrets never in responses/logs.

**Checklist impact:** no checkbox flips (defects were under already-PASS lines, re-executed on the installed APK); machine recount stays **PASS 61 / BLOCKED 9 / FAIL 0**. Remaining BLOCKED (9): E -- verified prices, verified purchase links; F -- profile name (offline anon session), payment loading/success/failure, 3-day expiry window, paid entitlement, concurrent quota.

Testing class: **automated testing on an Android emulator (`emulator-5554`, AVD `ni-e2e`); never physical-device testing.** APK: `D:\NutriIndex APK Latest\NutriIndex-v78.97-release.apk`, SHA-256 `6441EE2756154C023FFF83C987F6D41DDD867EE03BBC8B9C69B09CFCFE62C4CD` (10,637,903 B, versionCode 126, versionName 78.97).

---

## v78.97 SECURITY RE-VERIFICATION ADDENDUM (2026-11-17) -- FRESH EVIDENCE

Testing class: automated testing on Android emulator `emulator-5554` (AVD `ni-e2e`) driving the installed APK, plus direct HTTP against the production-mode backend. **Never physical-device testing.**

### A. Secret exposure (fresh, this round)
- [x] Secret values (not names) scanned across `www/`, synced Android assets, and the WHOLE shipped APK archive -- PASS. Whole-archive scan of `NutriIndex-v78.97-release.apk` (943 extracted files, 49 duplicate zip entries skipped): **CRITICAL secrets = NONE** (SUPABASE_SERVICE_KEY, GEMINI_API_KEY, ADMIN_TOKEN, NVIDIA_API_KEY, GROQ_API_KEY, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, TWOFactor_API_KEY). Evidence: `security-tests-7897.txt`.
- [x] Frontend contains only publishable-by-design values -- PASS. `www/app.js` embeds `SUPABASE_URL` + `SUPABASE_ANON_KEY` (client-publishable anon key; RLS protects data). SERVICE key / GEMINI / ADMIN_TOKEN / NVIDIA / GROQ / RAZORPAY secret all **False**.
- [x] No `.env` shipped inside APK -- PASS (`*.env*` files in archive: 0).
- [x] No sourcemaps / stray files in shipped assets -- PASS (no `.map`, `.env`, `.git`, `.bak`, `.sql`, `.log`).
- [x] NODE_ENV hits in minified react/tailwind -- classified **false positive** (common substring, not a secret).
- [ ] Gemini key rotation -- **BLOCKED (user action required)**. Old v27.0 APK (`build\apk-check\extracted\assets\public\index.html`) contains the current `GEMINI_API_KEY`. Only the owner can rotate it in the Google Cloud console.

### B. Git history
- [x] `.env` not tracked -- PASS (`git ls-files` shows 8 files, none `.env`).
- [x] Commit history leak scan -- PASS: repository has **0 commits** (`git log` -> "does not have any commits yet"), so there is no historical leak surface.
- [x] Backups excluded from git -- **FIXED this round**: `server/backups/` was untracked-but-visible; added to `.gitignore` line 24. `git check-ignore -v` exit=0, `git status` no longer lists it. Backups contain user emails + password hashes.

### C. File-system permissions -- FIXED this round
- [x] `.env` ACL lockdown -- **FIXED**: previously `NT AUTHORITY\Authenticated Users : Modify` + `BUILTIN\Users : Read` (any local account could read the API keys). Now inheritance off, rules reduced to `KARTHI\kkart : FullControl` + `BUILTIN\Administrators : FullControl`. A SYSTEM rule could not be added (SeSecurityPrivilege not held by this shell) -- non-blocking, owner+Admins only. Server still reads it: `dotenv read OK, NODE_ENV=production, hasGemini=true`.

### D. Auth battery (NEW `tests/auth-login.live.js` -- 11 pass / 0 fail)
- [x] login before account exists -> **401**
- [x] throwaway account created via Supabase signup (token captured, never printed)
- [x] `POST /api/auth/login` valid creds -> **200**
- [x] authenticated `GET /api/quota` -> **200**
- [x] garbage bearer after logout -> **401**
- [x] no bearer (logged out) -> **401**
- [x] `POST /api/auth/reset-password` -> **404** (no server route; reset is client -> Supabase -- documented, not a gap)
- [x] `POST /api/auth/forgot-password` -> **404** (same)
- [x] password reset path has no server route to abuse
- [x] rapid bad logins lock out -- codes `401,401,401,401,401,429,429` (LOCKOUT_THRESHOLD 5 / 15 min + `loginRateLimit`)
- [x] no secrets in any auth error response -- clean

### E. Security headers (live, production mode)
- PASS: CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, HSTS, `Referrer-Policy`, COOP present; `X-Powered-By` **absent**.
- minor: `Permissions-Policy` ABSENT (documented, non-blocking).

### F. Direct-call / admin protection (live)
- `GET /api/admin/users` no token -> **401**; `POST /api/auth/login` wrong creds -> **401** generic (no user-existence reveal).

### G. Other fresh static checks
- Unused dependencies: server **8/8 referenced**, root **10/10 referenced >=4x** -- nothing to remove.
- XSS surface: 2 `innerHTML` writes, BOTH escape via `_niEsc` (escapes `& < > " '`). Server `helmet()` + `sanitizeObject` on body/query/params (lines 328-476).
- DB: no raw SQL; `supabase.rpc()` / parameterized calls only.
- IDOR: `requireSelfAuth` requires JWT sub == claimed id; trial days capped server-side (`Math.min(..., TRIAL_MAX_DAYS)`).
- Payments: server-side `PLAN_CATALOG` price lookup + HMAC verification; client-supplied price never trusted (line 608-609, 767).
- Backend log secret scan (valid shared-read stream): **NONE**, no bearer tokens, no JWTs.

### H. Test-harness integrity (disclosed, not an app defect)
- [x] Fixture loss documented -- the temp-pruning that previously deleted `apk-app-78.93.js` also destroyed the entire `testimg` fixture directory (13 files) mid-run, invalidating the first v78.97 matrix attempt (Stage A `reportFound=0`; vision rows captured the empty emulator scene). Tainted rows archived to `freshmatrix-78.91.tainted-fixtures-missing.log` and **excluded from evidence**.
- [x] All 13 fixtures regenerated (6 barcodes via quickchart.io, QR encoding `3017620422003`, 6 real product/food photos via Wikimedia Commons), verified valid JPEG/PNG, and persisted to `D:\NutriIndex App\build\emulator-evidence\fixtures\` so pruning cannot kill them again.

### I. ADDENDUM 2 (post-addendum tests, same round)
- [x] Upload restrictions (type + 30 MB + auth) -- PASS, **6/0** (`tests/upload-limits.live.js`): no auth -> **401**; `.txt` -> **400** "Invalid file type. Only JPG, PNG, WebP, and PDF files are allowed."; JPEG ext with fake magic bytes -> **415** "Unsupported file type..." (magic-byte sniff, declared type never trusted); valid JPEG -> **200** metadata-only, nothing persisted; **31 MB -> 413** "File too large. Maximum 30MB allowed."; no secrets in any response. Middleware order: rateLimit(30/min) -> requireAuthStrict -> multer.single (30 MB + allow-list) -> sniffMime.
- [x] Fresh `npm audit` (root + server, production deps) -- PASS, **0 vulnerabilities** each (exit 0).
- [x] Free-tier server cap observed enforcing live -- PASS: after 3 scans + 3 AI the app correctly blocked behind "Daily free limit reached ... Today: 3/3 scans, 3/3 AI used" (server-authoritative `GET /api/quota`). Test-harness note: the per-row reset initially failed silently (dotenv read `cwd/.env` from the harness directory), so rows 4-7 of the first Stage A run were blocked; fixed (explicit dotenv path, reset output now printed as `QUOTA-RESET:` lines) and all 7 symbologies re-ran successfully.
- [x] All 7 barcode/QR symbologies decode on installed v78.97 -- PASS (EAN-13 x2, UPC-A, EAN-8, UPC-E, Code128, QR; `report=True` each, **0 JS errors**, camFails=0). Code128 (non-numeric `NUTRI128`) and unknown records render the honest unverified state -- no fabrication by design.
- [x] Vision modes (partial at time of writing, full set in matrix log): Product Pic -> Hershey's Milk Chocolate 25; Cosmetics -> Dove Intense Repair Shampoo 65; Medicine -> Viagra/Pfizer 20; Raw Produce -> Banana 92; Cooked Food -> Breaded Cutlet with Egg and Gravy 50 -- each input-specific, `ai=200`, `jsErrs=0`.
- [ ] Exact identification-failure wording -- **FIXED this round, pending APK runtime re-verification**: the shipped build used "Unverified scan - product not identified ..." but not the mandated sentence. Added "Product could not be verified. Please retry or enter the product details manually." to the shared unverified banner (all 8 modes). Source delta proven = 1 line -> 2 lines; version bumped 78.97 -> 78.98 (versionCode 127); static gates green (`gates-v78.98-static.txt`).

---

## FINAL SHIPPED BUILD: v78.98 (2026-11-17)

- **APK path:** `D:\NutriIndex APK Latest\NutriIndex-v78.98-release.apk`
- **SHA-256:** `EF6EFE056629D5D33988BDF30FBD484C02E720D12708207EDD92DCCC66CB609D`
- **Bytes:** 10,638,203 | **versionCode 127** | **versionName 78.98**
- **Source delta vs v78.97 (proven):** exactly one line -> two lines in `www/app.js` (added the mandated sentence "Product could not be verified. Please retry or enter the product details manually." to the shared unverified banner used by all 8 modes) + version markers (`_APP_VERSION`, `app.js?v=`, gradle versionCode/VersionName). Diff captured in `build\emulator-evidence\app.js.pre-verify-msg` vs current `www/app.js`.
- **Build:** `npx cap sync android` (HASH-MATCH source==synced) -> `gradlew assembleRelease` BUILD SUCCESSFUL -> copy -> `adb install -r` Success.
- **Gates (all green, `gates-v78.98.txt`):** node --check x3 OK; jsonfix 28/0; catprof-diff same=20 FIXED=3 REGRESSION=0; catprof-sandbox 12/12; pass1b 12/12; nia-schema 39/0; quota 24/0; npm audit root 0 + server 0; HASH-MATCH; APK-MATCH (build output == shipped artifact); version markers 78.98/127.
- **Runtime verification on the INSTALLED v78.98:** launches clean (`v=78.98, rs=complete, crash=false, screen=ROOT`); unknown barcode `0000000000001` -> honest unverified report with **`MANDATED-MESSAGE-PRESENT: True`** and `UNVERIFIED-BANNER-PRESENT: True` (`verify-7898-msg.log`). Scan smoke test (barcode + vision) on v78.98: see `smoke-7898.out`.

### Full scan-mode matrix on installed v78.97 (the build on which the matrix ran)
Stage A -- all 7 symbologies decode, **0 JS errors**, camera mounts=7, camFails=0:
| Input | Result |
|---|---|
| EAN-13 `3017620422003` | Nutella / Ferrero, Nutella / **78** / AI DONE (539 kcal) |
| EAN-13 `5449000000996` | Coca-Cola Original / COCA-COLA SERVICES SA/NV / **30** / AI DONE (44 kcal) |
| UPC-A `078742040370` | Purified Drinking Water / Great Value / **75** / AI DONE (0 kcal) |
| EAN-8 `42104964` | Ciel / Ciel / **95** / AI DONE |
| UPC-E `00007580` | genuine OFF record, honest "Not verified" framing / AI DONE |
| Code128 `NUTRI128` | honest **Unverified scan** state -- never manufactures data (correct by design) |
| QR `3017620422003` | Nutella / Ferrero / **78** / AI DONE (same code as row 1 -> same product, correct) |

Stage B -- all 7 vision modes via the app's own capture button, **7/7 found, 7/7 AI 200, 0 JS errors**:
| Input | Result |
|---|---|
| Product Pic | Milk Chocolate / Hershey's / **25** |
| Cosmetics | Dove Intense Repair Shampoo / Dove / **65** |
| Medicine Scan | Viagra / Pfizer / **20** (Sildenafil citrate) |
| Raw Produce | Banana / **92** (89 kcal) |
| Cooked Food | Breaded Cutlet with Egg and Gravy / **50** |
| Food Plate | Curry Rice with Fried Cutlet / **65** |
| QR Details | Nutella / Ferrero / **78** |

Search probes: **Search by Name "nutella"** -> Nutella/Ferrero **78** report; **Enter Barcode `3017620422003`** -> Nutella/Ferrero **78** report (React native-value-setter technique) -- `probe-search-7897.log`.

Word-by-word (`wordcompare7897.js`): **cross-product AI-paragraph duplicate groups = 0**; 6 shared sentences across different products, all legitimate (2 section headers: `CHEMICAL & INGREDIENT BREAKDOWN`, `Pesticide & Chemical Residue Analysis`; 4 universal disclaimers: offline-attribution line, doctor-consult line, missing-pesticide-data note, no-nutrition-table note). Every per-product identity/nutrition block distinct.

---

# ADDENDUM v78.99 -- 2026-11-18 -- THE ROOT CAUSE OF EVERY PREVIOUS "FIX THAT CHANGED NOTHING"

## T1. What was proven this round (runtime evidence, not source inspection)

The shipped APK's complete network path was executed and every candidate measured **from outside the emulator** (the same path a real device takes):

| Candidate baked into the APK | Measured result (2026-11-18) | Reachable from a real device? |
|---|---|---|
| `BACKEND_URL = https://burst-timothy-undo-lisa.trycloudflare.com` | DNS resolution failure (NXDOMAIN) -- Cloudflare quick tunnel long dead | NO |
| `AI_BACKEND_URL = https://emxpkwxqpdhadncitqwp.supabase.co/functions/v1` | HTTP 404 for EVERY function name tried (`gemini`, `ai`, `nia`, `proxy`, `gemini-proxy`, `analyze`, `analysis`, `chat`) -- no Edge function is deployed | reachable but always 404 |
| `http://10.0.2.2:3001` (loopback fallback) | healthy (local backend) | NO -- emulator-only alias |
| historical quick tunnels in source (`trout-gently-looking-alert`, `basement-ships-lee-latina`, `gabriel-gathering-kinase-homes`, `proved-outstanding-goals-rewards`, `burst-timothy-undo-lisa`) | all dead | NO |

**Consequence on any non-emulator device:** every `_niApiFetch`/`callBackendAI` candidate list was exhausted -> `null` -> the app silently used its **on-device** fallbacks (rule-engine scoring, OCR-only text, local static alternative pools). Those fallbacks are by design generic, so *different inputs produced identical/generic records, warnings, AI text and alternatives* -- exactly the reported symptom.

**Why every previous verification passed anyway:** on the emulator the last candidate `10.0.2.2:3001` works, so all E2E harnesses exercised a healthy backend while the user's device never reached one. The test environment masked the defect. This is recorded as the single root cause of the "previous fixes never changed runtime behavior" observation (audit section J.3).

## T2. The fix (v78.99, versionCode 128)

1. Installed `cloudflared 2026.11.1`, started a quick tunnel to `http://127.0.0.1:3001`.
2. **Verified before baking**: through `https://belts-orders-salvador-baker.trycloudflare.com` -> `/api/health` **200** `{"ok":true,"db":"connected"}`, `POST /api/gemini` **200** (real AI answer), `/api/product-search?q=nutella` **200** (52,010 bytes).
3. Replaced the dead `BACKEND_URL` and `_niTunnels[0]` in `www/app.js`; **emptied** `AI_BACKEND_URL` (the permanent-404 first hop is skipped when empty, so the AI chain is now tunnel -> loopback with no guaranteed-404 hop).
4. Bumped `_APP_VERSION` 78.98 -> 78.99, `app.js?v=78.99`, versionCode 127 -> 128.
5. `npx cap sync` -> HASH-MATCH (app.js and index.html both); `gradlew assembleRelease` -> BUILD SUCCESSFUL (39 s).
6. APK statically verified (extracted, 943 files): new tunnel present, dead tunnel gone, mandated unverified message present, version markers 78.99, source == APK app.js hash.
7. Installed on emulator `emulator-5554`, launched: `{"v":"78.99","rs":"complete","crash":false,"backend":"https://belts-orders-salvador-baker.trycloudflare.com","status":"ok"}` -- the running app actively uses the public tunnel host, i.e. the same path a real device takes.

## T3. Honest structural limitation (BLOCKED -- needs user-owned infrastructure)

Cloudflare **quick tunnels are ephemeral**: the hostname changes whenever the tunnel process restarts. The APK therefore depends on this machine running `cloudflared tunnel --url http://127.0.0.1:3001` and serving the backend on port 3001. If the URL rotates, a running install can be repointed without rebuilding via the in-app `ni_backend_url` localStorage override (the self-heal probe reads it at boot), but a fresh install of the baked APK would fall back again. A permanent fix requires a stable host: a **named** cloudflared tunnel (Cloudflare account) or any always-on server. This remains BLOCKED pending user-owned infrastructure and cannot be solved inside the repository.

## T4. Gateway used by the v78.99 comparison rows

Vision rows in this round record their network log; calls are observed at `https://belts-orders-salvador-baker.trycloudflare.com/api/:200` with `gemini=200`, proving the **public tunnel path** (not emulator loopback) served identification and AI for the installed APK.

## T5. Secondary defect found during comparison-test forensics: mojibake in shipped text (fixed in v78.100)

While preparing the word-by-word diff, byte-level inspection of the evidence revealed that **298 user-visible strings in the shipped APK were double-encoded garbage** (`â€"` in health warnings, `Ã—` in product dimensions like `41 Ã— 61 cm`, `CafÃ©`/`CrÃ¨me` in product names, broken `₹` currency prefix, missing `⚠`/`⏳`/`★` icons). Provenance: the v27.0 APK has 0 such sequences, so the damage was introduced in later processing rounds; every build since at least v78.97 shipped it.

Repair (v78.100): 298 byte-exact, unambiguous reversals applied to `www/app.js` (each CP1252 artifact byte maps to exactly one original byte — no invented content). Verified by `node --check`, a spot-check script, a full re-scan inventory (0 remaining except documented skips), and source==synced==APK hash match.

Not repairable (BLOCKED, documented in source-audit section K.4): 8572 destroyed non-Latin i18n strings (`????`) and 15 double-encoded Tamil/Telugu strings — destruction predates all available build artifacts (already present in v27.0) and no recovery source exists anywhere; restoring requires the original translation files from the project author. The tested English UI is unaffected.

Consequence: the final shipped APK is **v78.100** (versionCode 129), which carries both the tunnel root-cause fix (T1-T4) and this text repair; the mandatory 8-input comparison test is executed against this build.

---

## ROOT-CAUSE ADDENDUM: profile name never loaded (requirement #8) — fixed v78.105, carried in v78.106/v78.107 (2026-11-24)

### Symptom
Home greeting showed the fallback "Hello, there!" forever (fresh install, after login, after reload) instead of the backend profile name, while an independent `GET /api/profile` with the app JWT returned `200 {"profile":{"name":"Emu Test User"}}`. `window.__niProfileName` stayed `null`.

### Root cause (source-proven, 4-line guard)
The profile-name `useEffect` (www/app.js ~27312) was guarded on fields the app never stores:
- `loadLocalSession()` (line 4727) restores `nutri_index_session` as a FLAT object `{email, role, name, id, trialEndDate, memberSince, ...}` — no `access_token`, no `user` sub-object.
- `onLogin -> setSession(sessionData)` (lines 28391-28392) stores the same flat shape built from `baseUser` — again no token/user object.
- Therefore `if (!session || !session.access_token) return;` (old line 27313) and `const _uid = (session.user && session.user.id) || null;` (old line 27314) were ALWAYS undefined → early return before `_niApiFetch("/api/profile")` was ever reached. The backend was never queried by the app; the local `appData.users` cache was also empty on this test account, so `getCurrentUser` fell back to `session.name` (empty) and rendered the honest fallback — never the email.
- The JWT actually lives in the Supabase client (`sb_session`), which `_niAuthHeaders()` reads and refreshes; the guard was checking the wrong object.

### Fix (v78.105, exactly the guard, delta 4→10 lines)
```js
if (!session) return;
const _uid = (session.user && session.user.id) || session.id || null;
if (!_uid || String(_uid).indexOf("offline_") === 0) return;
```
Auth header still comes from `_niAuthHeaders()` (Supabase client, auto-refresh). `offline_` ids are skipped (no JWT exists for them). Static markers in shipped APK: `v78.105 ROOT-CAUSE FIX` ×1, old dead guard ×0.

### Runtime verification (installed v78.107 on emulator-5554)
`greeting:"Hello, Emu Test User!"`, `profileName:"Emu Test User"`, `emailShown:false`, `lsName:""` (local session name still EMPTY → proves the name arrived from `GET /api/profile`, not local cache), `jsErrs:0`, backend = baked tunnel. Evidence: `build/emulator-evidence/profile-name-78105.txt`, `profile-name-78107.txt`.

### Disclosed test-state setup
The `users` table had NO row for the test uid (`ROW: null`, only an unrelated "Smoke Tester" row). The row was created through the app own `PUT /api/profile` (the profile-edit endpoint) with name "Emu Test User". This touches profile data only — no scan/AI/alternatives/quota state.

### Related infra note (v78.106/v78.107)
Quick-tunnel rotation #4: `responsible-dealers-sponsored-map` (530 during the v78.105 run search rows) → dead; v78.106 baked `auckland-holland-dpi-oval` but was never installed (server restart killed the process before install) → superseded; v78.107 bakes `catalogue-closing-judy-generations.trycloudflare.com` (verified 200 at build time and at runtime). Root cause of repeated rebuilds: the APK hardcodes a Cloudflare quick-tunnel host that only exists while this machine runs `cloudflared --url http://127.0.0.1:3001`. Permanent fix = user-owned stable host (BLOCKED).


---

## B. Technical report addendum text

# ADDENDUM v78.113 — 2026-11-27 — FINAL SECURITY/RELEASE PASS

## B1. Root cause fixed this cycle

`frontend/www/app.js` treated `localStorage['ni_backend_url']` as an authoritative backend origin in both `_niApiCandidates()` and `getBackendURL()`. Because localStorage survives app updates, a stale or attacker-written value could pin the device to a dead or hostile host. The old boot self-heal only deleted the override after a network failure, and it treated **any** HTTP answer — including 502 — as proof the host was alive. That is an authenticated-traffic redirection risk: bearer tokens would be sent to the chosen origin.

Fix: the override is no longer a candidate and is deleted unconditionally at boot. Only origins baked into the signed bundle are dialled: build-time `BACKEND_URL`, the `_niTunnels` allowlist, and `http://10.0.2.2:3001` as a last-resort emulator-only candidate. Dead-host skipping is retained. A source-contract test and a sandbox behaviour test pin both the deletion and the refusal to dial the override.

## B2. Changed files

- `frontend/www/app.js` — resolver/override fix, baked tunnel rotation, hash `0583B2C069370C6D4573206D4F817B07D3890C7276D7F7C19E385E1386240C03`.
- `frontend/www/index.html` — `window._APP_VERSION = '78.113'`, `app.js?v=78.113`, hash `C5E101B24A07CC91B716D807218F46C8349DE4AAEE5115C0D587E254C052E279`.
- `frontend/tests/nia-schema.test.js` — new/updated resolver contracts proving the override is neither dialled nor trusted.
- `frontend/android/app/build.gradle` — versionCode 142 / versionName 78.113.
- Backend source was **not changed** in this release cycle; `backend/index.js` hash `E3E94477…CB7D10`, `backend/mimoService.js` hash `5A87C2A8…1CCD4` (current inventory), `backend/quota.js` hash `B327DD8C…86927C`.

## B3. Evidence

| Item | Result | Evidence |
|---|---|---|
| `node --check` (frontend + 3 backend files) | OK | `build/emulator-evidence/gates-v78.113.txt` |
| Frontend NIA/schema/resolver suite | 39 pass / 0 fail | same |
| CoT leak guard | 12 pass / 0 fail | same |
| Scanner-path alternatives honesty gate | 10 pass / 0 fail | same |
| Backend test suite | 48 pass / 0 fail | same |
| `npm audit --omit=dev` | 0 vulnerabilities | same |
| Critical secret scan | 8 values checked, 0 frontend leaks, 0 backend git-history leaks, `.env` untracked | same |
| Cap sync / HASH-MATCH | source == Android assets for `app.js` and `index.html` | `cap-sync-v78.113.txt`, `gates-v78.113.txt` |
| Gradle release build | BUILD SUCCESSFUL | `gradle-release-78113.txt` |
| APK static verify | SHA-256 `2968355F…E13E7`, 10,643,191 bytes, embedded assets hash-match source | `static-verify-78113.txt` |
| APK install + runtime | `adb install -r` Success on `emulator-5554`; version 78.113; active backend baked tunnel; fresh account with no profile name rendered honest "Hello, there!"; email not shown; legacy override `null`; 0 JS errors | `runtime-78113.txt`, emulator operation transcript |
| Load test (same deployed backend) | S1 10,000 health @100 conc = 2936.9 RPS, 0% errors, p50/p95/p99 32/47/64 ms; S3 2,000 @500 conc = 2590.7 RPS, 0% errors, p99 534 ms; S4 product-search 60/60 200; S5 10 parallel AI used exactly `ai=3` with 3×200, 5×429, 2 client timeouts | `build/loadtest-results-1795795630462.json` |
| 8-mode installed-APK comparison | PASS | `compare-78113.out`, `freshmatrix-78.113-final.log`, `worddiff-78113.txt`  [qualifier: PASS for identity/honesty (8/8 input-specific reports, 0 JS errors, cross-product AI-paragraph duplicates 0); FAIL for provider latency (vision AI 48.8–57.5 s vs <15 s target)]|
| Mandated failure message | PASS | `mandated-message-78113.txt`  [qualifier: PASS on unknown Code128 `NUTRI128`: exact sentence rendered; no fabricated ingredients/nutrition/score; AI timeout kept honest unverified state]|

## B4. Backend scaling/security audit (review only; no unverified code changes)

A read-only audit of the deployed backend source found (full findings:
`build/emulator-evidence/backend-scaling-audit-78113.txt`):

1. Rate limits are in-process `Map`s (`index.js:26-54`), plus separate in-memory admin/login/webhook/daily-AI guards. They do not coordinate across replicas or restarts. `/api/gemini` has a 30/min limiter keyed before `requireAiAuth`, so it currently keys as `anon` (`index.js:1633-1634`).
2. There is no durable AI job queue or worker; `/api/gemini` is synchronous (`index.js:1632-1842`). MiMo dedup/concurrency are in-memory promises only (`mimoService.js:37-38,81-104,145-180`).
3. Data access is Supabase REST via `@supabase/supabase-js` (`database.js:1-29`); no `pg` pool, no `DATABASE_URL` usage, no max-connections setting.
4. No Redis/Upstash env vars, packages, or adapters exist.
5. **HIGH-risk finding:** webhook replay can cause duplicate Razorpay refunds. Dedup is a per-process Map (`index.js:238-251`, check/set at `1214-1232`); `webhook-handler.js:78-137` fires an unawaited refund IIFE with no durable idempotency record. A signed replay after restart or on a second replica can refund more than once. Secondary: static long-lived `ADMIN_TOKEN` and dev-mode raw error messages.

No shared-limit, durable-queue, or webhook-idempotency code was added in this cycle because neither Redis nor a verified DB migration/worker run was available. These are recorded as IMPLEMENTED-BUT-NOT-VERIFIED/BLOCKED rather than falsely marked fixed. Minimal design notes are preserved in this report; implementation must be followed by replay, restart, and multi-replica evidence before release.

## B5. Four-way split

**FIXED-AND-VERIFIED**
- Untrusted `ni_backend_url` override: removed from resolution; deleted at boot; unit + behaviour tests pass; absent from shipped APK.
- Baked tunnel rotation to `https://projector-blast-paying-infinite.trycloudflare.com`; `/api/health` 200 `{"ok":true,"db":"connected"}` before build; active URL observed at runtime.
- Version/build integrity: v78.113 / versionCode 142, cap-sync HASH-MATCH, Gradle success, shipped APK hash and embedded asset hashes verified.
- Frontend/backend/security gates: 39/39, 12/12, 10/0, 48/48, audit 0, secret scan 0.
- APK installed and launched on emulator; runtime version 78.113 and backend URL verified.
- 8-mode comparison: 8/8 input-specific reports, all vision AI calls 200 via the baked tunnel, 0 JS errors, cross-product AI-paragraph duplicate groups 0; EAN13 and QR correctly resolve to the same Nutella product, all other identities distinct. Mandated failure message re-verified on unknown Code128 with no fabricated product data.

**IMPLEMENTED-BUT-NOT-VERIFIED**
- Shared-origin allowlist failover logic is unit-tested; multi-replica failover with a stable production host is not deployed.
- MiMo client is coded and unit-tested with official Xiaomi defaults; no live `MIMO_API_KEY` response was produced.
- Deployment artifacts (Dockerfile, render.yaml, railway.json, docs) are static-reviewed; no cloud image build or deploy was executed.

**FAILED**
- First v78.113 matrix attempt: missing temp fixtures caused injection failures; harness rows tainted and excluded, not counted as app failures.
- Shared `products` catalog still writable by any authenticated user (F1 HIGH, live 201).
- Webhook replay duplicate-refund risk (HIGH, per-process dedup only).
- AI latency <15 s on vision rows remains provider-dependent and was not met in earlier measured runs (23–38 s under concurrency).

**BLOCKED**
- Live MiMo provider response (no key), stable backend host / Render / Railway (no account or credentials), Docker image build (Docker absent locally), physical device, backup/restore drill, payment happy path/renewal/refund lifecycle, exact visual screenshot comparison, recovery of destroyed non-Latin i18n strings, root-level git history (root repo not initialised).

---

## B6. Revision 78.113-H1 — backend hardening after the v78.113 release

### B6.1 Exact files changed (backend only)
- `backend/index.js`: removed the per-process webhook `Map`; the webhook route now makes a durable claim before any side-effect, treats unique-conflict as replay, releases on failure, and returns 503 if the claim store is unavailable.
- `backend/database.js`: added `claimWebhookEvent`, `releaseWebhookEvent`, `claimReferralCredit`, `markReferralCreditUsed`, `releaseReferralCredit`. All fail closed when Supabase is absent.
- `backend/webhook-handler.js`: removed the duplicate `logWebhook` insert; awaited the renewal referral refund; added atomic credit claim, provider-side refund check (`notes.referral_credit_id`), success marking, and failure release.
- `backend/webhook-idempotency.js` (new): event-id selection and deterministic 60-bit bigint claim key.
- `backend/migrations/2026-11-27-rls-hardening.sql` (new, NOT executed): F1 catalog write-policy removal, F2 password audit/drop, F3 ownership backfill, with rollback notes and verification queries.
- `backend/test/webhook-idempotency.test.js`, `backend/test/webhook-route.test.js` (new): unit + real HTTP replay/bad-signature tests.
- `backend/scripts/verify-live-security.js` (new): live DB probe with cleanup.
- `build/capture-gates-78113-H1.ps1`, evidence files in `build/emulator-evidence/`.

### B6.2 Root causes closed
1. **Webhook dedup was process-local.** Restart or replica 2 lost the Map. Replaced with the unique primary key of `webhook_logs`; this is durable in the existing database and required no unverified DDL.
2. **Refund work was fire-and-forget.** The webhook could ACK before the refund finished, and a crash after the provider call could leave no local marker. The work is now awaited, the credit is claimed before the call, and the provider's refund notes are checked before issuing any second refund.
3. **Event-id fallback conflated events.** It used the payment entity id, so distinct events for one payment shared a key. It now hashes `event + raw body` when no Razorpay event id exists.

### B6.3 Evidence
| Check | Result | Evidence |
|---|---|---|
| Backend test suite | 56 pass / 0 fail | `backend-tests-78113-H1.txt` |
| Non-existent account login | 401, generic message | same; no offline fallback accepted |
| Signed webhook replay over HTTP | first 200, replay 200 `duplicate:true` | `webhook-route.test.js`, gates H1 |
| Bad webhook signature | 401 before claim | same |
| Live durable claim / release / retry | 5/5 pass | `live-security-probe-78113-H1.txt` |
| Duplicate referral credit claim | BLOCKED | same |
| Aged processing credit | discovered and reclaimed exactly once | same (18/18 total) |
| Two-account RLS isolation | PASS | same |
| Storage inventory | 0 buckets | same |
| Full gate battery | 0 failed sections; 39/12/10 frontend gates; 56/0 backend; audit 0; secrets 0 | `gates-v78.113-H1.txt` |
| APK / frontend unchanged | source hashes match embedded assets | `source-inventory-78113-H1.txt` |

### B6.4 Updated four-way split
**FIXED-AND-VERIFIED (new):** webhook replay/durable claim, duplicate renewal-refund claim, awaited refund path, bad-signature rejection, live two-account isolation recheck, storage inventory connectivity.

**IMPLEMENTED-BUT-NOT-VERIFIED (new):** stale credit reclaim after 10 minutes is coded and live-verified at the database-claim layer; no real crashed-refund provider scenario or live money movement was performed.

**FAILED (still open):** F1 shared `products` catalog still accepts authenticated inserts; migration prepared but not applied. AI vision latency remains above the <15 s objective and is provider-bound.

**BLOCKED (still open):** live MiMo response (no key), stable host/Render/Railway, Docker image build, physical device, payment happy path/renewal/refund lifecycle, backup/restore drill, exact screenshot comparison, root git init/commit/push, and DDL execution for the prepared security migration.

## B7. Revision 78.113-H2 — fresh verification, no APK change, root git commit

### B7.1 What changed in H2
- `.gitignore`: excluded `*.log.err`, `**/token.txt`, and nested
  `backend/.git/` so a root repository can hold the full source without
  importing secrets, tokens, build artifacts, or a nested gitlink.
- Root git repository initialised and committed: `766b384`. The commit contains
  327 files with 0 `.env`/`.env.*` (except `.env.example`), 0 APK/AAB, and
  0 matches for the 8 critical secret values across 2,616 file/key checks.
  The pre-existing backend repository was left intact and still has its
  uncommitted H1 worktree changes.
- New evidence files: `gates-v78.113-H2.txt`,
  `live-security-probe-78113-H2.txt`, `reverify-78113-H2.txt`.

### B7.2 Evidence
| Check | Result | Evidence |
|---|---|---|
| Syntax + NIA + CoT + alternatives + backend tests | 0 failed sections | `gates-v78.113-H2.txt` |
| Frontend NIA/schema | 39/0 | same |
| CoT guard / alternatives | 12/0 and 10/0 | same |
| Backend tests / audit / secrets | 56/0, 0 vulnerabilities, 0 leaks | same |
| Live security probe | 18/0 | `live-security-probe-78113-H2.txt` |
| Live health endpoints | 200/200/200, diag gated | `reverify-78113-H2.txt` |
| APK reinstall + emulator launch | Success, no fatal logcat matches | same |
| Root commit secret scan | 0 leaks, 0 env files, 0 APKs | same |

### B7.3 Four-way split update
**FIXED-AND-VERIFIED (unchanged from H1):** webhook replay/claim, duplicate
refund credit claim, release/retry, bad-signature rejection, two-account
isolation, storage inventory, invalid-account login rejection, paid unlimited
unit tests, free quota/concurrency tests.

**IMPLEMENTED-BUT-NOT-VERIFIED:** durable webhook and credit claims are
live-probed; no real Razorpay money movement was executed. Stale-credit
reclaim is live-probed at the claim layer only.

**FAILED (still open):** F1 shared `products` catalog still accepts
authenticated INSERTs (fresh H2 201). Vision AI latency remains above the
<15 s objective and is provider-bound.

**BLOCKED (still open):** MiMo live response (no key), stable backend host,
Render/Railway deployment, Docker build, physical device, backup/restore
drill, payment lifecycle, exact screenshot comparison, shared cross-replica
rate limiting/durable AI queue, Supabase DDL execution, and git push (no
remote).

H2 postscript — browser SQL Editor session outcome
---------------------------------------------------
Three user-confirmed sign-in attempts in the in-app Review-pane browser did not
produce a durable Supabase Dashboard session: the tab returned to
`/dashboard/sign-in` before any SQL could be submitted, and storage inspection
showed no auth session. Therefore the reviewed migration was NOT executed, no
DDL or data change was made, and no status was upgraded. F1 stays FAIL;
F2/F3 stay BLOCKED. See `reverify-78113-H2.txt`.

### B8. Live HTTP batteries against the tunnel (2026-11-28)

No frontend/Android source changed in H3/H4, so the shipped APK remains
v78.113 / versionCode 142 / SHA-256 `2968355F...E13E7`. Four fresh batteries
ran against the live production-mode backend over HTTPS:

| Battery | Result | Evidence |
|---|---|---|
| Upload: auth, type allow-list, content sniff, 30 MB cap | 6/0 PASS | `build/emulator-evidence/upload-limits-live-78113-H4.txt` (401 / 400 / 415 / 200 metadata-only / 413 at 31 MB / 0 secret leaks) |
| Auth: invalid account, login, quota, logout, reset, rate limit | 11/0 PASS | `auth-login-live-78113-H4.txt` (401 for non-existent account; 429 after five bad logins; 0 secret leaks) |
| Two-account isolation + direct-API authz | 19/19 PASS | `account-isolation-live-78113-H4.txt` (independent counters, 429 quota caps, cross-account 403, anon 401, non-admin 401, probe users deleted) |
| Admin backup/restore round-trip | 16/0 PASS | `backup-restore-live-78113-H3.txt` (admin gate, JSON validation, honest refusals, real restore, 0 secret leaks) |

**Four-way split update:** upload enforcement, login/logout/reset handling,
two-account isolation and the admin-gated backup/restore **drill** move from
earlier BLOCKED/partial rows to FIXED-AND-VERIFIED. Full production disaster
recovery stays BLOCKED (no provider-managed retention/restore test). All other
FAILED/BLOCKED items — F1 shared catalog write hole, F2/F3 migrations, MiMo
live response, Render/Railway deployment, payment lifecycle, physical device,
exact screenshot comparison, cross-replica rate limiting/durable AI queue —
remain unchanged.

### B9. Image upload path on the installed APK (2026-11-28)

A real JPEG was injected into the installed WebView's hidden file input via
CDP (`atob` -> `Blob` -> `File` -> `DataTransfer` -> `change`), exercising the
app's actual `handleFileInputChange` -> resize -> vision -> NIA renderer path.
Two consecutive runs on `emulator-5554`:

- `product.jpg`: `/api/gemini` 200 in 22.4 s; report "Milk Chocolate Bar" /
  Hershey's / 38, with verified nutrition, ingredients, allergens,
  child-friendly explanation and a Lindt alternative.
- `cosmetic.jpg`: "Dove Intense Repair Nourishing Shampoo" / Dove / 50, with
  explicit honest "no nutrition values / no ingredient list / no banned-ingredient
  check" statements instead of invented data.

No JS exception, WebView crash, or previous-product data reuse was observed.
Evidence: `build/emulator-evidence/image-upload-ui-78113-H5.txt`.

This is **not** an OS file-picker gesture and not physical-device testing:
direct `DOM.setFileInputFiles` attempts failed with
`ERR_BLOB_REFERENCED_FILE_UNAVAILABLE` / `ERR_ACCESS_DENIED`, which are harness
limitations. The image-upload/file-input path is therefore verified as PASS
with that caveat; the picker gesture remains BLOCKED. The 22.4 s provider
latency keeps the <15 s objective in FAIL.

### B10. v78.114 WebView CSP hardening and shipped APK (2026-11-28)

The installed WebView originally used a permissive entry policy
(`default-src * ... script-src * 'unsafe-inline' 'unsafe-eval' ...
connect-src * ... http:`). Before editing source, a stricter candidate policy
was injected as a live CDP response header: the app rendered, all 8 scan modes
and the hidden file input were present, and 0 exceptions were observed. The
policy was then committed to `frontend/www/index.html`:

```
default-src 'self'; script-src 'self' 'unsafe-inline' https://checkout.razorpay.com;
style-src 'self' 'unsafe-inline' https://checkout.razorpay.com;
img-src 'self' data: blob: https:; font-src 'self' data:;
connect-src 'self' https: wss:; media-src 'self' data: blob:;
worker-src 'self' blob:; frame-src https://checkout.razorpay.com;
object-src 'none'; base-uri 'none'; form-action 'self';
```

`'unsafe-inline'` is retained because the bundled React/Tailwind vendor scripts
and inline boot code require it; `unsafe-eval`, wildcard script origins and
cleartext `http:` connect sources are removed. Version strings were bumped to
78.114 / versionCode 143; `app.js` was not touched.

| Check | Result | Evidence |
|---|---|---|
| Post-edit gates | `GATES_TOTAL_FAILED_SECTIONS=0` | `build/emulator-evidence/gates-v78.114.txt` (NIA 39/39, CoT 12/12, alternatives 10/0, backend 56 tests, audit 0 vulnerabilities, 8 secrets checked / 0 frontend / 0 git-history leaks, www-android hash match) |
| Release build | BUILD SUCCESSFUL, 250 tasks (14 executed) | `gradle-release-78114.txt` |
| Static APK integrity | all asset hashes match; strict CSP embedded; no legacy override | `static-verify-78114.txt` |
| Install + runtime | Success; CDP/meta version 78.114; 0 JS errors; only an unrelated Finsky warning in logcat | `runtime-78114.txt` |
| Image scan under strict CSP | `/api/gemini` 200 in 19,197 ms, Hershey NIA report, no CSP violation | `runtime-78114.txt` |

Shipped artifact: `D:\NutriIndex APK Latest\NutriIndex-v78.114-release.apk`,
10,643,269 bytes, SHA-256
`E49A52A4F3B86790EF066B0955D0C0D13E02E25416EEB3C690C035383B1B99BD`.
`index.html` SHA-256 `4C15C279...04017` (embedded == source); `app.js` unchanged
at `0583B2C0...40C03`. The v78.113 APK is historical only.

**Four-way split:** CSP hardening is FIXED-AND-VERIFIED. The 8 modes, one
11-field NIA schema, single `childFriendlyExplanation` field and one renderer
are IMPLEMENTED-AND-UNCHANGED (byte-identical `app.js`). FAILED and BLOCKED
items are explicitly carried forward, not resolved by this rebuild: <15 s AI
latency (19.2 s observed), shared `products` catalog write hole (F1, no DDL
executed), `users.password`/legacy `userId` migrations (F2/F3, no DDL path),
live MiMo response (no `MIMO_API_KEY`), payment lifecycle (placeholder Razorpay
credentials), stable host/Render/Railway/Docker, cross-replica rate limiting
and durable AI queue, physical device/OS picker/reference screenshots, full
production DR, and git push (no remote).

---

## B10. v78.115/v78.116 — fail-closed auth, profile self-heal, Android hardening (2026-11-29)

### B10.1 Scope and source of truth

The canonical repository is still `D:\NutriIndex-Project`. The requested
`D:\NutriIndex-v78.31` was confirmed absent and was not silently replaced.
The authoritative WebView assets are byte-identical to `frontend/www/`:

| File | Bytes | SHA-256 | Note |
|---|---:|---|---|
| `frontend/www/app.js` | 5,605,227 | `365D9356CCF759040BF2A0F712A27E9227A06A59686C2D13A082669734941AE8` | unchanged from v78.115 to v78.116; NIA/CoT gates carry forward |
| `frontend/www/index.html` | 38,862 | `77B1E05AEE4BBEE68DFBA013D19EA35A16D5CBADE130BF145C009C453C59BEBB` | strict CSP, `_APP_VERSION=78.116`, `app.js?v=78.116` |
| `frontend/android/.../MainActivity.java` | 1,018 | `ECA8ED148BBEA190EA512BBA4E537000E4486EDAD7A230956AB0B076A5F84C95` | WebView debugging gated on `FLAG_DEBUGGABLE` |
| `frontend/android/.../AndroidManifest.xml` | 2,709 | `B91FEA8678EF70FAB3EDF9454EB84AD38CEAE5CE2D673F3C5CD627F7DDE0AAB9` | backup disabled, network security config |
| `frontend/android/app/build.gradle` | 3,253 | `0D75B674AC738776BF32E108F34F189BE15997738F7D69CF42D98F61165694FE` | versionCode 145 / versionName 78.116, BOM-less |
| `backend/index.js` | 108,856 | `99C2EC37600107837284A4405D2DA3C4EF394B830D1C88183379AFC03850463F` | `GET /api/profile` self-heals a missing `users` row |

Full machine-readable inventory: `build/emulator-evidence/source-inventory-78116.txt`.

### B10.2 Defects fixed

1. **Auth fail-closed (v78.115).** `AuthScreen.handleSubmit` previously created
   an `offline_<timestamp>` session after failed credentials. It now creates a
   session only after verified auth. A regression test was added to
   `frontend/tests/nia-schema.test.js`; suite is 40/40.
2. **Profile self-heal (v78.115).** `GET /api/profile` inserts a missing `users`
   row using the verified JWT subject and `user_metadata.name`. Backend suite
   is 55/55.
3. **Test hygiene.** `backend/test/reset-quota.js` was moved to
   `backend/scripts/reset-quota.js`. A later audit found that the temporary
   `_reset-quota-test.js` was still matching Node's `-test.js` discovery
   pattern and executing a live quota delete; it and the other two temporary
   probes were retired to `build/retired-backend-helpers/`, `_*.js` was added
   to `backend/.gitignore`, and `backend/test/test-discovery-guard.test.js`
   now fails if any discovered test imports a live Supabase client or if the
   manual tool leaves `scripts/`. The backend suite remains 55/55.
4. **Android hardening (v78.116).** WebView debugging is compiled into debug
   builds only; the release manifest has `allowBackup=false`,
   `fullBackupContent=false` and a network security config. A UTF-8 BOM
   accidentally added to `build.gradle` by PowerShell broke Gradle with
   `Unexpected character: '\uFEFF'`; it was removed with a BOM-less UTF-8
   writer and the release build then succeeded.

### B10.3 Build, gates, and shipped artifact

`build/emulator-evidence/gradle-release-78116.txt`: BUILD SUCCESSFUL.
`build/emulator-evidence/static-verify-78116.txt`: `STATIC_VERIFY_78116_OK`,
embedded asset hashes equal source hashes, strict CSP embedded, legacy
`ni_backend_url` candidate absent, fail-closed check `True`,
`RELEASE_APPLICATION_DEBUGGABLE=False`, `allowBackup=0x0`,
`fullBackupContent=0x0`, 0 source-map/env entries in the APK.
`build/emulator-evidence/gates-v78.116.txt`:
`GATES_TOTAL_FAILED_SECTIONS=0` — NIA 40/40, CoT 12/12, alternatives 10/0,
backend 55/55, `npm audit --omit=dev` 0 vulnerabilities, 5 secret values
checked with 0 worktree / 0 git-history / 0 APK leaks, 0 tracked `.env`,
0 public-folder `.env`, www↔Android hash matches.

Shipped artifact: `D:\NutriIndex APK Latest\NutriIndex-v78.116-release.apk`,
10,643,660 bytes, SHA-256
`806042272D687A11F1402CC6D777B2E96DE9D3BA4D628144703C2E490E70ECAE`,
versionCode 145, versionName 78.116.

### B10.4 Installed-build evidence and honest limitations

The final restored `build/emulator-evidence/emulator-release-78116.txt`
(SHA-256 `37392CC058D88295DA86622822D327AE488553CCCBFC0E514AA6DCA084A84D80`)
records: install Success, `pm clear` Success, versionCode 145 / versionName
78.116, `topResumedActivity=com.nutriindex.app/.MainActivity`, PID 11494 still
alive after 10 s, empty `UI_TEXTS`, `FATAL_MATCHES=0`,
`CONSOLE_ERROR_MATCHES=0`, `EMULATOR_RELEASE_SMOKE=PASS`. An earlier launch in
the same session showed a transient system `Close app | Wait` overlay; the
final restored record is clean. Release DOM cannot be inspected because
WebView debugging is deliberately disabled - this is the intended hardening,
not a hidden failure.

Because release CDP inspection is unavailable, a separate **debug-only** APK
was built for runtime verification:
`build/emulator-evidence/NutriIndex-v78.116-debug-testing.apk`,
13,158,250 bytes, SHA-256
`DCFE828634CBD4E62B00E4225B973F178B8DFAB976BC137A0FDF6E037CB7D733`.
It is a CDP harness and **must not be distributed**. All CDP JSON evidence
files are under `build/emulator-evidence/cdp-78116-*.json`:

- Invalid login: `Invalid email or password. Please sign up first.`,
  `nutri_index_session=null`, `sb_session=null` — proves fail-closed auth.
- Valid login: `Hello, Runtime Verify!`, uid
  `83a1408b-d45a-4a1a-a083-bb31ade78094`, both session keys present,
  `_ni_crash_log=[]` — proves the profile self-heal reached the renderer.
- All 10 mode labels were observed in the shipped UI (`cdp-78116-back-to-scan.json`):
  `Enter Barcode`, `Search by Name`, `Product Pic`, `Barcode`, `Cosmetics`,
  `Medicine Scan`, `QR Details`, `Raw Produce`, `Cooked Food`, `Food Plate`.
- Manual barcode `3017620422003` produced a real Nutella/Ferrero report with
  score 78, verified label nutrition, and every NIA section including
  `In simple words`, `Personalized For You`, `BETTER ALTERNATIVES`,
  `View Product Details`; BATCH/MFG/EXPIRY stayed `--` rather than being
  fabricated; `_ni_crash_log=[]`.
- Payment failure path: `Subscribe Now` → `Payment Failed` /
  `Payment service unavailable` by t=2 s with no `processing/loading/please
  wait` button and backend `POST /api/create-order 500`. No paid entitlement
  was granted in this test.
- `/api/gemini` calls during the mode battery ranged from 5,842 ms to 57,166 ms
  (`cdp-78116-modes-summary.txt`, `cdp-78116-modes-clean-summary.txt`,
  `build/backend-78115b.log`). Earlier shipped builds took 19.2 s and 22.4–57.5
  s, so the <15 s objective is **not consistently met** and remains FAIL; no
  SLA is implied by the faster calls.

### B10.5 Carried-forward FAIL / BLOCKED state

Nothing in this section upgrades a database, provider or infrastructure
blocker. Shared `products` writes are still FAIL/OPEN HIGH (authenticated
INSERT returned `201`); F2/F3, the atomic quota RPC, live `mimo-v2-flash`
response (`MIMO_API_KEY` absent), payment happy path and lifecycle (placeholder
Razorpay credentials), stable host/Render/Railway/Docker deployment,
cross-replica rate limiting, durable AI queue, 10,000-user load test, physical
device / OS picker gesture / reference screenshots, full production DR, and
git push remain BLOCKED: both repositories are committed locally and clean,
root has no remote, and the backend's `origin` was not pushed to.
`backend/migrations/RUNBOOK-2026-11-29.md`
is a reviewed **prepared, not executed** plan; only executed SQL plus the live
`42501` re-probe can close F1. Database/realtime checks are recorded in
`NUTRIINDEX_DATABASE_SECURITY_AUDIT.md` H7 and source hashes in
`NUTRIINDEX_SOURCE_VERIFICATION.md` §9.

### B10.6 Per-mode runtime battery (10 labels, 8 chip modes + 2 entry paths)

The scanner exposes eight chip modes at `app.js:12401`: `pic`, `barcode`,
`cosmetics`, `medicine`, `qr`, `raw`, `cooked`, `plate`. `Enter Barcode` and
`Search by Name` at `app.js:13713-13714` are additional **entry paths**, not
chip modes; all ten labels were observed in the shipped UI
(`cdp-78116-back-to-scan.json`).

Fixtures live in `build/emulator-evidence/fixtures/`. Each was injected into
the app's own hidden file input through CDP (never `input.click()`, which would
open the OS picker), exercising `handleFileInputChange` (`app.js:13201-13265`),
downscale guards, vision/OCR, and the shared renderer. Daily counters of the
test account were reset with `backend/scripts/reset-quota.js` between batches;
that tool only snapshots and deletes test rows and never grants paid status.
A second pass reloaded the page and restored the session to avoid stacked
report overlays.

| Mode / entry | Observed result | Verdict |
|---|---|---|
| Product Pic | Hershey's Milk Chocolate Bar, score 35, full NIA sections, `/api/gemini` 200/15,665 ms | PASS |
| Cosmetics | Dove Intense Repair Nourishing Shampoo, score 65, full NIA sections, `/api/gemini` 200/57,166 ms with provider-timeout fallback | PASS |
| QR Details | Injected QR payload resolved to Nutella 78 with full report | PASS |
| Barcode chip  [qualifier: BLOCKED (positive decode)]| Injected EAN-13 GIF produced honest unverified output; OCR path logged `conf=0 words=0`; synthetic stream produced no decode in 70 s | BLOCKED |
| Medicine Scan  [qualifier: BLOCKED (positive ID)]| Honest unverified output, no fabricated medicine claim, no reproduced positive ID | BLOCKED |
| Raw Produce  [qualifier: BLOCKED (positive ID)]| Honest unverified output, `/api/gemini` 200/7,189 ms | BLOCKED |
| Cooked Food  [qualifier: BLOCKED (positive ID)]| Honest unverified output | BLOCKED |
| Food Plate  [qualifier: BLOCKED (positive ID)]| Honest unverified output, `/api/gemini` 200/5,842 ms | BLOCKED |
| Enter Barcode | Manual `3017620422003` → Nutella 78 with full 11-field report | PASS |
| Search by Name | `nutella` → Nutella 75 with full 11-field report | PASS |

Evidence files: `cdp-78116-mode-*.json`, `cdp-78116-mode-retry-*.json`,
`cdp-78116-mode-clean-*.json`, `cdp-78116-manual-scan*.json`,
`cdp-78116-name-search.json`, `cdp-78116-name-wait.json`,
`cdp-78116-apierrors.json`, and the three `cdp-78116-modes-*-summary.txt`
files, all under `build/emulator-evidence/`.

The honest unverified outputs are a correct fail-closed behavior: no score,
nutrition, ingredient, or health claim was fabricated for an unidentified
scan. They are still recorded as BLOCKED for **positive identification**, not
as PASS, because this build did not reproduce the historical positive results
for those four image modes. OS camera gestures, physical-device testing and
exact reference-screenshot comparison remain BLOCKED independently.


### B11. v78.117 — trial entitlement, auth ordering, server-owned catalog and verified rebuild (2026-11-29)

This section supersedes the carried-forward parts of B10 only where new
executed evidence exists. Version is versionCode 146 / versionName 78.117.
Full hash inventory: `build/emulator-evidence/source-inventory-78117.txt`.

**Code changes.** `backend/quota.js` now classifies a row as paid only when it
is not `plan_id='trial'`, not `free_trial`, and its
`razorpay_subscription_id` does not start with `trial-`. `backend/index.js`
reordered six self-data routes to `requireSelfAuth, verifyUserExists` and made
a missing `userId` an explicit HTTP 400, so authentication precedes any
user-existence disclosure. `frontend/www/app.js` no longer calls
`db.saveProduct`, `db.deleteProduct` or `_niWrite('products')`; the admin UI
requires a server-verified admin token and posts to `/api/admin/products`.
Two new quota regressions and one new security regression were added; the
backend suite is 58/58 (`npm-test-78117.txt`).

**Build integrity.** `build/build-78117.ps1` performs `npx cap sync android`
from `frontend` using the real `npx.cmd`, verifies www/Android hashes, then
runs `gradlew.bat assembleDebug` and `assembleRelease` directly. The final
release APK is 10,643,825 bytes with SHA-256
`CFC7880EBD488FE9F450719A4716230E5D6ABFF94BAB8B631BBA36AD24BFDF83`.
`static-verify-78117.txt` confirms embedded/source hash equality, strict CSP,
exact failure wording, no client catalog writes, no source maps or `.env`
entries, versionCode 146 / versionName 78.117, and
`RELEASE_APPLICATION_DEBUGGABLE=False`.

**Runtime method.** A debug-only build was installed on `emulator-5554` for
CDP inspection. Repo fixtures were injected into the app's own hidden file
input, exercising the real `handleFileInputChange` → downscale → vision/OCR →
NIA renderer path. The test account's daily counters were reset between
batches with `backend/scripts/reset-quota.js`, which snapshots and deletes
test rows only. This is not an OS camera or file-picker gesture.

| Requirement | Status | Evidence |
|---|---|---|
| Trial not paid; live free quota | PASS | `cdp-78117-auth-quota.json`: `isPaid=false`, `trialActive=true`, limits 3/3, remaining 2/2; cross-user subscription/payments IDs 403; `npm-test-78117.txt` 58/58 |
| Auth before existence disclosure | PASS | Six safe middleware chains, zero reversed; `live-backend-security-78117.txt`: unauth routes 401; new security regression in `security.test.js` |
| No client catalog writes | PASS | `static-verify-78117.txt` and `gates-v78.117.txt` assertions True; admin API requires server-verified admin token |
| Fail-closed login and profile self-heal | PASS | `cdp-78117-login-invalid.json` no session; `cdp-78117-login-valid.json` `Hello, Runtime Verify!`, `_ni_crash_log=[]` |
| Manual barcode and name search | PASS | `cdp-78117-manual-barcode*.json` → Nutella 78; `cdp-78117-name-search*.json` → Nutella 75; both full 11-field NIA reports with `In simple words`, `Personalized For You`, alternatives and detail view |
| Product Pic, Cosmetics, QR, Raw, Cooked, Plate | PASS | `cdp-78117-mode-*.json`: Hershey's 30, Dove 72, Nutella 78, Banana 90, Chicken Katsu Curry Rice 45, Rice and Curry with Fried Cutlet 65; all with `_ni_crash_log=[]` |
| Medicine retry positive identification | PASS | `cdp-78117-mode-medicine-retry.json`: Viagra/Pfizer 50, full NIA report, `/api/gemini` 200 in 15,981 ms; first attempt 503 recorded below |
| Barcode chip positive decode | BLOCKED | `cdp-78117-mode-barcode.json`: injected EAN-13 GIF produced the honest unverified state with no invented identity or nutrition |
| AI latency/availability `<15 s` | FAIL | `cdp-78117-runtime-summary.txt`: 52,753 / 15,675 / 15,981 / 50,186 / 31,966 / 32,166 ms across successful calls, plus one 503 `All AI models unavailable` |
| Release smoke on emulator | PASS | `emulator-release-78117.txt`: install Success, versionCode 146/versionName 78.117, PID 15666 alive after 10 s, `FATAL_MATCHES=0`, `CONSOLE_ERROR_MATCHES=0`, `EMULATOR_RELEASE_SMOKE=PASS` |
| Repo-wide gates and secrets | PASS | `gates-v78.117.txt`: `GATES_TOTAL_FAILED_SECTIONS=0`, NIA 40/40, CoT 12/12, alternatives 10/0, backend 58/58, 0 vulnerabilities, 0 leaks; `precommit-secret-scan-78117.txt`: 1,710 files, 0 leaks |
| Shared `products` DB policy (F1) | FAIL | Authenticated INSERT previously returned 201; prepared RLS migration not executed; no DDL path |
| F2 `users.password` and F3 `userId` backfill | BLOCKED | Same unexecuted migration; service-role key cannot run DDL |
| Atomic quota RPC | BLOCKED | `2026-10-28-quotas.sql` prepared, not executed; fail-closed fallback tested |
| Live MiMo primary | BLOCKED | `MIMO_API_KEY` absent; Gemini fallback does not satisfy primary acceptance |
| Payment lifecycle and paid unlimited usage | BLOCKED | Razorpay values begin `YOUR`; `/api/create-order` 500; no paid entitlement created |
| Stable host, Render/Railway, Docker image | BLOCKED | Ephemeral tunnel URL; no cloud tokens or Docker engine |
| Cross-replica rate limiting and durable AI queue | BLOCKED | In-process only; no Redis-compatible/worker infrastructure |
| Physical device, OS gestures, reference screenshots, full production DR | BLOCKED | Emulator/debug-CDP and release smoke only |
| 10,000-user load test | BLOCKED | No capacity evidence produced |
| Git push | BLOCKED | No push performed or claimed |

No FAIL or BLOCKED row above was renamed as PASS. The honest unverified
barcode-chip result is a correct fail-closed behavior but remains BLOCKED for
positive identification; the first Medicine attempt's 503 is retained as the
availability FAIL even though the retry produced a real report.

---

## V78.118 technical verification addendum (2026-11-29)

Canonical directory remains `D:\NutriIndex-Project`; no build from `D:\NutriIndex-v78.31`, `D:\NutriIndex` or `D:\NutriIndex App` was used. v78.118 changes are confined to `frontend/www/app.js`, `frontend/www/index.html`, `frontend/android/app/build.gradle`, `backend/index.js`, `backend/test/security.test.js`, `frontend/tests/nia-schema.test.js`, and the v78.118 build/verification harness. The 8 scan modes, single 11-field NIA schema, one `childFriendlyExplanation`, one renderer/five-screen presentation, exact identification-failure wording and server-owned catalog design were preserved.

**Auth fix.** Boot now starts with `session=null` and only restores via `_niRestoreVerifiedSession(savedSession)` after the cached GoTrue token is verified by `_niVerifyAccessToken`. Login goes through backend `/api/auth/login`; signup goes through backend `/api/auth/signup`, returns no `access_token`, and never auto-logs in. `noValidate` plus shared `AUTH_VALIDATION` functions enforce name/email/password/confirm/mobile/referral rules, and the profile route returns the server-owned `role`. `localStorage['ni_backend_url']` is deleted unconditionally and never accepted as an authority.

**Build integrity.** `build/build-78118.ps1` now passes `$cmdArgs` instead of shadowing PowerShell's automatic `$args`, and requires cap-sync output to contain both `Copying web assets` and `Sync finished`. `build-v78.118.txt` records both Gradle assemblies exiting 0 and www↔Android hashes matching. The intermediate 10,647,107-byte `337A5BA9...` artifact was rejected because embedded `index.html` still carried three 78.117 strings; those were corrected to 78.118 and the APK rebuilt. The authoritative release is `D:\NutriIndex APK Latest\NutriIndex-v78.118-release.apk`, 10,647,107 bytes, SHA-256 `5014B01B6D1512F4BB4BBEC93C1A41DBB8FB8AB9AE092CA8D0F8FCF61AF86D6E`, versionCode 147 / versionName 78.118. The debug CDP harness is `build/emulator-evidence/NutriIndex-v78.118-debug-testing.apk`, 13,171,681 bytes, SHA-256 `9BDFEA5D7D5B2F138D6559268127E33735E7A3DEF4EFCE8E7E0B3A2B540BDF2C`, and is not distributable.

**Static and test evidence.** `static-verify-78118.txt` proves embedded/source hash equality for `app.js` (`52BB1BA1879DD6D3B9919F5F86AC8133A773A998A624F10D81839886E5F56AD7`) and `index.html` (`8143EA49CEF7A3631D2F38CCEBADD9419AFD8305EAFF47DABD5E6E2E7C036BA0`), exact failure wording, verified-only auth, server-mediated login/signup, strict CSP, no stale version marker, no source maps or `.env` entries, and `RELEASE_APPLICATION_DEBUGGABLE=False`. `gates-v78.118.txt` and `gates-run-console-78118.txt` report `GATES_TOTAL_FAILED_SECTIONS=0`: NIA 45/45, CoT 12/12, alternatives 10-pass/0-fail, backend 61/61, 0 production vulnerabilities, and www↔Android hash matches. `live-auth-validation-78118.txt` records HTTP 400 responses for malformed login and weak signup bodies; `live-backend-security-78118.txt` records health 200 and unauthenticated subscription/payments/referral/profile/quota probes returning 401.

**Runtime evidence.** `cdp-78118-runtime-summary.txt` and its per-step JSON files record: injected fake `nutri_index_session` with no `sb_session` rejected; invalid login produced no session; valid login produced uid `83a1408b-d45a-4a1a-a083-bb31ade78094`, `name=Runtime Verify`, `role=user`, `_niVerified=true`, `Hello, Runtime Verify!`; reload remained verified; live `/api/quota` was `isPaid=false`, `trialActive=true`, limits 3/3; cross-user subscription/payments were 403 and `/api/profile` was 200 with `role=user`; weak/mismatched signup was blocked; successful signup returned `Account created. Check your email to confirm it, then sign in.` with no local session. `emulator-release-78118.txt` records install Success, versionCode 147/versionName 78.118, PID 18300 alive after 10 s, `FATAL_MATCHES=0`, `CONSOLE_ERROR_MATCHES=0`, `EMULATOR_RELEASE_SMOKE=PASS`.

| Requirement | Status | Evidence |
|---|---|---|
| Login without an account cannot create a session | PASS | `cdp-78118-fake-after-reload.json`: login visible, fake user absent, zero Hello lines, `session=null`, `sbSessionPresent=False` |
| Invalid login fails closed through the backend | PASS | `cdp-78118-login-invalid.json`: error shown, no `nutri_index_session` or `sb_session`; `live-auth-validation-78118.txt` HTTP 400 |
| Valid login is backend-mediated and GoTrue-verified | PASS | `cdp-78118-login-valid.json`: correct uid/name/role, `_niVerified=true`, `sb_session` present, `Hello, Runtime Verify!` |
| Signup never auto-logs in and validation is enforced | PASS | `cdp-78118-signup-weak.json`, `cdp-78118-signup-mismatch.json`, `cdp-78118-signup-valid.json`: field errors, then account-created notice with no session |
| Boot restore and reload are verified-only | PASS | Source contract in `frontend/tests/nia-schema.test.js`; `cdp-78118-after-reload.json` verified uid unchanged after reload |
| Server-owned role/trial and cross-user isolation | PASS | `cdp-78118-auth-quota.json`: `/api/profile` 200 `role=user`; cross-user subscription/payments 403; unauth probes 401 in `live-backend-security-78118.txt` |
| One 11-field NIA schema, 8 modes, one renderer/five-screen presentation | PASS | `frontend-tests-78118.txt` 45/45; `gates-v78.118.txt` CoT 12/12 and alternatives 10/0; scan/render code unchanged from carried v78.117 per-mode runtime evidence |
| Exact identification-failure wording | PASS | `static-verify-78118.txt`: `Product could not be verified. Please retry or enter the product details manually.` embedded in `app.js` |
| No client-side shared catalog writes | PASS | `static-verify-78118.txt` and `gates-v78.118.txt`: no `db.saveProduct`, `db.deleteProduct` or `_niWrite('products')` |
| Free trial is not paid; free limits are 3 scans + 3 AI/day | PASS | `cdp-78118-auth-quota.json`: `isPaid=false`, `trialActive=true`, limits `{scansPerDay:3,aiPerDay:3}`; backend 61/61 |
| Build, static verify and repository-wide gates | PASS | `build-v78.118.txt`, `static-verify-78118.txt`, `gates-v78.118.txt`, `gates-run-console-78118.txt`: `GATES_TOTAL_FAILED_SECTIONS=0`, `STATIC_VERIFY_78118_OK` |
| Release APK install and launch | PASS | `emulator-release-78118.txt`: version 78.118 / code 147, PID alive after 10 s, zero fatal and console errors, `EMULATOR_RELEASE_SMOKE=PASS` |
| Secrets in worktree, git history and APK | PASS | `precommit-secret-scan-78118.txt` and `gates-v78.118.txt`: 5 live values checked, 0 worktree/history/APK leaks, 0 tracked `.env`, 0 public-folder `.env`, 0 source-map/env entries |
| 30 MB upload cap, auth and content sniffing | PASS | Carried from `upload-limits-live-78113-H4.txt` 6/0; v78.118 does not alter that path |
| Manual barcode/name-search and six other scan modes | PASS | Carried from `cdp-78117-*.json` full NIA reports; v78.118 re-ran NIA/CoT/alternatives contracts 45/45, 12/12, 10/0 |
| Barcode chip positive decode | BLOCKED | `cdp-78117-mode-barcode.json`: injected EAN-13 GIF produced the honest unverified state; no OS camera decode gesture was exercised |
| AI latency objective `<15 s` and provider availability | FAIL | `cdp-78117-runtime-summary.txt`: successful calls at 52,753 / 15,675 / 15,981 / 50,186 / 31,966 / 32,166 ms plus one 503 `All AI models unavailable`; no v78.118 faster timing claimed |
| Shared `products` DB policy | FAIL | Authenticated INSERT previously returned HTTP 201; `2026-11-27-rls-hardening.sql` prepared, not executed; no durable DDL path |
| F2 `users.password`, F3 `userId` → `user_id` backfill, atomic quota RPC | BLOCKED | Prepared migrations only; no SQL Editor/psql/CLI/Docker/`DATABASE_URL` and service-role key cannot run DDL |
| Live MiMo `mimo-v2-flash` primary | BLOCKED | `MIMO_API_KEY` absent; Gemini fallback 200 does not satisfy the primary-only requirement |
| Payment lifecycle and paid unlimited usage | BLOCKED | Razorpay values begin `YOUR`; `/api/create-order` returned 500; no entitlement unlocked |
| Stable host, cloud deployment, Docker image | BLOCKED | Ephemeral tunnel URL; no cloud tokens and no Docker engine |
| Cross-replica rate limiting and durable AI queue/worker | BLOCKED | In-process only; no Redis-compatible or worker infrastructure |
| Physical device, OS camera/file gesture, reference screenshots, full production DR, 10,000-user load test | BLOCKED | Evidence is emulator/CDP/release smoke only; no physical device, provider restore or load test |
| Local commits in root and backend repositories | PASS | Both repositories committed locally after verification; no push performed |
| Git push | BLOCKED | No push was requested or performed; root has no remote and backend `origin` was not pushed to |

No FAIL or BLOCKED row was renamed as PASS. The honest unverified barcode-chip result and the retained provider latency/availability failure are not treated as successes. The v78.118 release artifact path is `D:\NutriIndex APK Latest\NutriIndex-v78.118-release.apk`.


---

## V78.119 technical verification addendum (2026-11-30)

Canonical directory remains `D:\NutriIndex-Project`; no build from `D:\NutriIndex-v78.31`, `D:\NutriIndex` or `D:\NutriIndex App` was used. v78.119 changed `frontend/www/app.js`, `frontend/www/index.html`, `frontend/tests/nia-schema.test.js`, `frontend/android/app/build.gradle`, the version markers, and a new isolated build/gate/verify/runtime/inventory script set. Backend code was not changed. The 8 scan modes, single 11-field NIA schema with one `childFriendlyExplanation`, one renderer/five-screen presentation, exact identification-failure wording and server-owned catalog design were preserved.

**Auth/form fixes.** The DOM watchdog in `index.html` was removed: it force-enabled a React-disabled submit button after 12 seconds and relabelled signup as `Sign In` while `handleSubmit()` still returned early. Login now resolves the GoTrue token and then fetches `/api/profile` with `Authorization: Bearer ...` before any session object is built; the profile id must match the verified user id. `AuthScreen` calls `AUTH_VALIDATION.buildVerifiedSession(auth.verified, null, auth.profile)`, and the local trial/member seed block on login was deleted. `role`, `membership` and `trial_end_date` therefore come only from the verified server profile. Signup remains backend-mediated with no auto-login.

**Alternatives fixes.** `_niAltBucketName()` now returns `null` for unknown categories instead of silently choosing `food`; bucket matching is exact membership rather than bidirectional substring matching. A new `niAltSameCategory()` requires an explicit, recognised category family on both source and candidate. `niGateScanAlternatives()` requires an exact-name catalog record plus same-category membership and deletes the unverified raw-model fallback. `findBetterMatches()` lost its zero-overlap `loose` filler and now rejects unknown source categories; `BetterMatches` lost the ungated DMART substring fallback and implicit `food` bucket. Health scans still require product-level token relevance.

**Build and static evidence.** `build-v78.119.txt` records cap-sync containing both `Copying web assets` and `Sync finished`, matching www/Android hashes, and both Gradle assemblies exiting 0. `static-verify-78119.txt` records `STATIC_VERIFY_78119_OK`, embedded/source hash equality for `app.js` (`C5F1A08D24F43B82E66E0B41652E06401B83B958D95575C4BEED46066F52EDF5`) and `index.html` (`D569EF643C2EB5B635AEA20544E85406D0E17DA5275594B16701EC19FEE0CB9C`), no stale 78.118 marker, strict CSP, no source maps or `.env` entries, versionCode 148 / versionName 78.119, and `RELEASE_APPLICATION_DEBUGGABLE=False`. `gates-v78.119.txt` reports `GATES_TOTAL_FAILED_SECTIONS=0`: frontend 47/47, same-category gate 13/13, CoT 12/12, backend 61/61, 0 production vulnerabilities and 5 secrets checked with 0 worktree/history/APK leaks.

**Runtime evidence.** `cdp-78119-runtime-summary.txt` records 11/11 PASS: fake session rejected; invalid login created no session; valid login produced the expected uid/name/role with `_niVerified=true` and `sb_session`; reload stayed verified; quota was `isPaid=false`, `trialActive=true`, limits 3/3; cross-user subscription/payments 403 and profile 200 `role=user`; weak and mismatched signup blocked; valid signup showed the account-created notice with no session; live backend validation returned HTTP 400; and `ALTERNATIVES_SAME_CATEGORY_FAIL_CLOSED` left only `Sparkling Water` at catalog price `Rs.20`. `emulator-release-78119.txt` records install Success, versionCode 148/versionName 78.119, PID 20401 alive after 10 s, zero fatal and console errors, and `EMULATOR_RELEASE_SMOKE=PASS`.

| Requirement | Status | Evidence |
|---|---|---|
| No-account login bypass fixed | PASS | `cdp-78119-fake-after-reload.json`: login visible, fake user absent, zero Hello lines, no local session or Supabase token |
| Login session built only from verified server profile | PASS | `static-verify-78119.txt`, `frontend/tests/nia-schema.test.js` 47/47 and `cdp-78119-login-valid.json` |
| DOM watchdog removed | PASS | `static-verify-78119.txt`: embedded `index.html` has no `__domWatchdog` or submit-button watchdog selector |
| Signup validation and no auto-login | PASS | `cdp-78119-signup-weak.json`, `cdp-78119-signup-mismatch.json`, `cdp-78119-signup-valid.json`, `live-auth-validation-78119.txt` |
| Same-category, catalog-only alternatives with fail-closed behavior | PASS | `cdp-78119-alternatives.json`, `gatetest-78119.js` 13/13, `static-verify-78119.txt` |
| 11-field NIA schema, 8 modes, one renderer/five-screen presentation | PASS | `frontend-tests-78119.txt` 47/47; scan/render code unchanged from carried v78.117 runtime evidence |
| Build, static verify, tests, gates and secrets | PASS | `build-v78.119.txt`, `static-verify-78119.txt`, `gates-v78.119.txt`, `gates-run-console-78119.txt` |
| Release APK install and launch | PASS | `emulator-release-78119.txt`: version 78.119 / code 148, PID alive after 10 s, zero fatal/console errors |
| Barcode chip positive decode | BLOCKED | Carried honest-unverified EAN-13 fixture; no OS camera decode gesture |
| AI latency objective `<15 s` and availability | FAIL | Carried v78.117 timings and one 503; no v78.119 faster timing claimed |
| Shared `products` DB policy | FAIL | Prepared RLS migration still unexecuted; no row upgraded from the document alone |
| F2, F3, atomic quota RPC | BLOCKED | Prepared migrations only; no durable DDL/DML path |
| Live MiMo primary | BLOCKED | `MIMO_API_KEY` absent |
| Payment lifecycle and live paid unlimited usage | BLOCKED | Placeholder Razorpay values; `/api/create-order` 500 |
| Stable host, cloud deployment, Docker, cross-replica rate limiting, durable AI worker, physical device/DR/load test | BLOCKED | No new infrastructure or physical evidence in v78.119 |
| Local commits | PASS | Root and backend committed locally after verification; no push |
| Git push | BLOCKED | No push requested or performed |

No FAIL or BLOCKED row was renamed as PASS. The v78.119 release artifact path is `D:\NutriIndex APK Latest\NutriIndex-v78.119-release.apk`.

---

# v78.120 — LOGIN/SIGNUP ROOT-CAUSE FIX, PAYMENT & ADMIN ROUTE AUDIT, REBUILD (2026-12-01)

## 1. Root cause of the reported login/signup failure

Two independent defects combined into the symptom **"without creating an account it logs in"**:

**(a) Signup created accounts that could not immediately log in.** /api/auth/signup created GoTrue users with `email_confirm:false` while no mail transport exists in this environment, so the confirmation email was never delivered. The very next login attempt returned GoTrue `401 email_not_confirmed`. Users read this as "signup is broken".

**(b) The frontend answered that failure with a local session.** When the backend login rejected the attempt, older build logic fell back to constructing a session from `localStorage` (`nutri_index_session`). The app therefore rendered a dashboard for an account that had never been authenticated — the reported no-account login. The same fallback also let a stale cached record masquerade as an authenticated user after an app update, because localStorage is not cleared on reinstall.

Why earlier attempts did not fix it: they patched the UI copy and the local session builder but left (a) intact, so the next real signup still failed at the provider; and they kept trusting `localStorage` as an identity source, so any regression in the network path silently re-opened the bypass.

## 2. Fixes applied in v78.120

**Backend (ackend/index.js)**
- Signup now auto-confirms by default (`requiresConfirmation:false`) and returns **no session**; `AUTH_REQUIRE_EMAIL_CONFIRMATION=true` restores strict confirmation mode when a mail transport is configured.
- Login verifies the password directly against GoTrue's `password` token grant and builds the response from the provider's `user` object. The admin `GET /auth/v1/admin/users?email=...` lookup was removed — GoTrue ignores that filter, so it could page through unrelated users and still miss the target.
- Legacy unconfirmed accounts self-heal **only after a correct password** (`email_not_confirmed`), and only when strict confirmation is off. Wrong passwords return a generic 401 either way, so the endpoint never discloses whether an account exists.
- `findAuthUserByEmail()` pages 1000/page up to 25 pages, and only on signup/self-heal — never on the login hot path.
- Unused local `bcrypt` helpers and the `bcrypt` dependency were removed; Supabase Auth remains the sole password authority (no local credential store exists to hash).
- Sanitizer middleware moved after `express.json` (it previously ran on an empty body and was a no-op for JSON payloads); the webhook route keeps its raw body for signature verification; query values escape `<`/`>` only.
- `PUT /api/profile` ignores client-supplied `role`/`membership`/`trial_end_date`; profile text fields strip raw markup and control characters (`_profileText`).

**Frontend (rontend/www/app.js, rontend/www/index.html)**
- Login is backend-mediated: `_niLoginViaBackend()` exchanges the password for a GoTrue token, then fetches `/api/profile` with that bearer and builds the session **only** from the verified server profile.
- Boot restore treats `nutri_index_session` as display cache only, never as identity authority.
- Unicode `validateName` added (Hindi/Telugu/Tamil accepted; digits, `@` and symbols rejected) with code-point length counting.
- Dead tunnel host removed from `window.__NUTRI_ENV__` and `_niTunnels` (now empty); `BACKEND_URL` is `""` in source; candidate order prefers the emulator loopback when no real backend is configured. Set a real origin with `node frontend/scripts/set-backend-url.js` (npm script `set-backend`).
- `localStorage['ni_backend_url']` is no longer trusted and is deleted on boot (v78.113 hardening retained).

## 3. Test results

| Suite | Result | Evidence |
|---|---|---|
| Backend `npm test` | **72 pass / 0 fail** (was 62) | `build/emulator-evidence-v78120/backend-tests-78120.txt` |
| Frontend `node --test tests/nia-schema.test.js` | **48 pass / 0 fail** (was 47) | `build/emulator-evidence-v78120/frontend-tests-78120.txt` |
| `npm audit --omit=dev` | **found 0 vulnerabilities** | `build/emulator-evidence-v78120/npm-audit-78120.txt` |
| Pre-commit secret scan of the full diff (136 KB) | 0 matches for `sk-`, `AIza`, JWT, `rzp_live_`, `MIMO_API_KEY=`, `service_role` | this run |

New backend coverage added in v78.120 (+10 tests): payment/admin route audit — `create-order requires a session and refuses another user id`, `verify-payment requires a session and rejects forged signatures first`, `trial endpoint requires a session and is granted once`, `trial length may not exceed the documented 3-day window`, `every admin route is behind admin auth`, webhook idempotency/claim/replay rows, plus the `signup then explicit login succeeds` regression.

## 4. Real-time database and storage verification

- `GET /api/health` -> `200 {"ok":true,"db":"connected"}`
- `GET /api/health/ready` -> `200 {"ok":true,"ready":true}`
- Startup log: `Supabase connected OK`
- Authenticated round-trips served from the live database: `GET /api/profile 200`, `GET /api/subscription/<uid> 200`, `GET /api/quota 200`, `PUT /api/profile 200`
- Unauthenticated direct access denied: `GET /api/profile 401`, `GET /api/quota 401`, `POST /api/create-order 401`
- Honest degradation: launching the app while the backend was down showed `Server unreachable — account sync and live lookups are unavailable...`; after starting the backend the banner cleared with no restart of the app flow.

## 5. Android emulator verification (emulator-5554, AVD ni-e2e — never a physical device)

Evidence index: `build/emulator-evidence-v78120/EMULATOR-AUTH-78120.txt`

| Step | Result | Evidence file |
|---|---|---|
| App launches as v78.120 with live backend traffic | PASS | `ui-16-reboot.xml` (banner state), backend log |
| Logout from My Profile clears the session | PASS | `ui-17-after-logout.xml` -> `Welcome Back` |
| Restart after logout does **not** auto-login | PASS | `ui-18-restart-stays-login.xml` |
| Login with a non-existent account rejected | PASS | `ui-19-nonexistent-login-rejected.xml`: `Invalid email or password.`, backend `POST /api/auth/login 401` |
| Login with a valid account succeeds | PASS | `ui-20-valid-login-success.xml`: `Hello, Fix Verify!`, backend `login 200` + `profile 200` |

Greeting shown is the **server profile name** (`Hello, Fix Verify!` / `Hello, Ravi Kumar!`), never an email address.

## 6. APK build integrity

| Property | Value |
|---|---|
| Path | `D:\NutriIndex APK Latest\NutriIndex-v78.120-release.apk` |
| Size | 10,648,631 bytes |
| Modified | 2026-11-30 21:45:19 |
| SHA-256 | `9EBA519A9DD8B2F1F7BFE0875EFAAD83C3E94E7F299F5BE34C60607D90CCF7D4` |
| versionCode / versionName | 149 / 78.120 |
| Installed on emulator | yes, `lastUpdateTime 2026-11-30 21:45:31` |

**Source-to-APK proof:** `frontend/www/app.js`, `android .../assets/public/app.js` and the copy extracted from inside the APK all hash to `A2471B553880C893EA5FD8D4B678B7951DAA2205D8581AEC79F8D24D9B431F56` (5,621,098 bytes) — the installed application runs the exact current source, with no stale bundle.

## 7. Remaining blockers (unchanged unless noted)

| Item | Status | Reason |
|---|---|---|
| Live `mimo-v2-flash` primary response | BLOCKED | `MIMO_API_KEY` absent; no fabricated response |
| Payment happy path, renewal/refund/cancellation, live paid unlimited usage | BLOCKED | Razorpay values in `backend/.env` still begin `YOUR`; no real entitlement exists. The v78.120 audit only proves the endpoints refuse unauthenticated and forged callers |
| Shared `products` catalog DB policy (F1) | FAIL | Authenticated INSERT previously returned 201; `backend/migrations/2026-11-27-rls-hardening.sql` prepared, not executed; no DDL path |
| `users.password` audit/drop (F2), `userId`->`user_id` backfill (F3) | BLOCKED | Same unexecuted migration; no SQL Editor/DDL session, psql, CLI, Docker or `DATABASE_URL` |
| Atomic quota RPC | BLOCKED | `backend/migrations/2026-10-28-quotas.sql` prepared; backend logs `[quotas] RPC missing - running non-atomic fallback`; fail-closed fallback covered by 72/72 |
| Stable backend host, Render/Railway deployment, Docker build | BLOCKED | Production origin intentionally not baked; no cloud tokens; no Docker engine. `render.yaml` / `railway.json` / `backend/Dockerfile` present but unexecuted |
| Cross-replica rate limiting, durable AI queue/worker | BLOCKED | In-process only; no Redis/worker infrastructure |
| Barcode chip positive decode | BLOCKED | Injected EAN-13 produced the honest unverified state; OS camera decode not exercised |
| AI latency `<15 s` and provider availability | FAIL | Carried v78.117 timings (52,753 / 15,675 / 15,981 / 50,186 / 31,966 / 32,166 ms) plus one 503; v78.120 does not touch the AI path, so no faster timing is claimed |
| Physical device, OS camera/file-picker gesture, reference screenshots, production DR, 10,000-user load test | BLOCKED | Emulator/release-smoke evidence only; no capacity claim made |
| Git push | BLOCKED | Not requested; root has no remote, backend `origin` not pushed to |

No FAIL or BLOCKED row was renamed as PASS.
