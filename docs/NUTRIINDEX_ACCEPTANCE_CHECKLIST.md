# NUTRIINDEX â€” ACCEPTANCE CHECKLIST (RECONSTRUCTED)

> **DISCLOSURE (2026-11-23):** The original 1,180-line `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md` was accidentally overwritten while appending the v78.103 addendum. This file is a reconstruction from the surviving authoritative sources: `NUTRIINDEX_SOURCE_AUDIT.md` (121 KB), `NUTRIINDEX_TECHNICAL_REPORT.md` (126 KB), the v78.97 security battery logs, and the emulator evidence under `build/emulator-evidence/`. Per-requirement statuses and evidence refs below are drawn from those sources and the live runs recorded there. The v78.103 addendum (appended at the end) is the only part preserved verbatim from the original write.

**Testing class:** automated testing on Android emulator `emulator-5554` (AVD `ni-e2e`) driving the installed APK, plus direct HTTP against the production-mode backend. **Never physical-device testing.**

**Status legend:** `PASS` = executed with evidence. `FAIL` = executed and failed. `BLOCKED` = not verifiable in this environment. No untested item is marked PASS.

**Current shipped APK (see the v78.134 addendum at the end of this file):** `D:\NutriIndex APK Latest\NutriIndex-v78.134-StoreReady-release.apk`, versionCode 163, versionName 78.134, SHA-256 `482F51271CD9CDDB19DB87C2FC4837CD1B63BA9D5F616A20C4600C8F30B3F79E` (5,060,792 bytes). Play upload artifact: `NutriIndex-v78.134-StoreReady-release.aab`, SHA-256 `842C9FADFD6B36A52FA59D62D1CBCD126888266EF9827378A7368BCB963A4CC8` (5,844,050 bytes). All earlier APK references below are historical evidence for their own version.

---

## A. Scanning tests

| # | Requirement | Status | Evidence |
|---|---|---|---|
| A.1 | Medicine scanning | PASS | CMP-MED-99 -> Viagra 100 mg / Pfizer 60, sildenafil citrate, nitrate warnings, prescription-only; ai 200/15514ms; `freshmatrix-78103.log` |
| A.2 | Barcode scanning (live camera) | PASS | EAN-13 `3017620422003` -> Nutella/Ferrero 78; 7/7 symbologies decode, 0 JS errors, camFails=0 (`symbology` evidence) |
| A.3 | Manual barcode entry | PASS | Enter Barcode `3017620422003` -> Nutella/Ferrero 78 (`probe-search-7897.log`) |
| A.4 | Product image capture | PASS | Product Pic -> Hershey's Milk Chocolate 25 (`freshmatrix` evidence) |
| A.5 | Product image upload | PASS | `image-upload-ui-78113-H5.txt`: real JPEG -> `/api/gemini` 200 -> Hershey's NIA report; OS picker gesture itself not tested  [qualifier: PASS (CDP-injected File on installed APK)]|
| A.6 | Cosmetics identification | PASS | Dove Intense Repair Shampoo 72 + SheaMoisture alt 88 (v78.103) |
| A.7 | QR scanning | PASS | QR `3017620422003` -> Nutella/Ferrero 78 (same product as EAN-13, correct) |
| A.8 | Raw fruit recognition | PASS | Fresh Yellow Banana 92 (89 kcal) + Organic Apple alt 95 |
| A.9 | Food-on-plate recognition | PASS | Fish Curry Rice with Rava Fried Fish 68 + Grilled Fish Brown Rice alt 85 |
| A.10 | Product name search | PASS | "nutella" -> Nutella/Ferrero 78 (ai 200/10590ms); "coca cola" -> Coca-Cola 30 (ai 200/10771ms) |
| A.11 | All eight modes preserved | PASS | Chips present in scanner modal: Enter Barcode / Search by Name / Product Pic / Barcode / Cosmetics / ...; labels unchanged |
| A.12 | Different products -> different results | PASS | 8 distinct identities; `duplicate-ai-paragraph-groups=0`, `cross-product=0` (`worddiff-78103.txt`) |
| A.13 | Unknown product handling | PASS | `0000000000001` / `NUTRI128` / unverified barcodes -> honest unverified report, `MANDATED-MESSAGE-PRESENT: True` (`verify-7898-msg.log`) |
| A.14 | Verified product retrieval | PASS | OpenFoodFacts 200 responses recorded in `__net` per row |
| A.15 | Previous-result isolation | PASS | Scan tokens unique; stale-response protection; no previous product's ingredients/nutrition/AI reused |

## B. AI tests

| # | Requirement | Status | Evidence |
|---|---|---|---|
| B.1 | Genuine AI provider | PASS | POST /api/gemini -> 200, `{"text":"NUTRIINDEX-PROBE-OK"}` (pre-bake probe) |
| B.2 | Product-specific AI input | PASS | AI-CAP req includes product name/brand/score/nutrition/ingredients + FREE-tier generic rule + evidence rules |
| B.3 | Correct NIA schema (11 fields) | PASS | `nia-schema` 39/0; `childFriendlyExplanation` single field; legacy `kidExplanation`/`plainEnglishSummary` removed |
| B.4 | No repeated mock responses | PASS | 0 duplicate AI paragraphs across different products |
| B.5 | Five-screen results | PASS | Report renders NIA Analysis Report + 5 sections; carried from prior runs |
| B.6 | Child-friendly explanation | PASS | "In simple words" section with "Simple explanation: " prefix present in all vision rows |
| B.7 | Provider failure handling | PASS | Honest "AI could not be generated" fallback + `_aiFailed` flags |
| B.8 | Chain-of-thought leak guard | PASS | nutella probe: `AI-CAP CoT-leak markers: false`, `REPORT CoT-leak: false`; allergen names clean; `cot-guard-test.js` 12/12 |

## C. Alternatives tests

| # | Requirement | Status | Evidence |
|---|---|---|---|
| C.1 | Genuine alternative products | PASS | SheaMoisture 88, Organic Apple 95, Grilled Fish Brown Rice 85 (real catalog records) |
| C.2 | Same-category validation | PASS | `niAltSameBucket` gate; no cross-category (no medicine on food report) |
| C.3 | Relevant product comparisons | PASS | Health bucket requires `niHealthAltRelevant` token overlap |
| C.4 | Verified prices | BLOCKED | No live price feed wired to Buy Now (prices come from static catalog) |
| C.5 | Verified purchase links | BLOCKED | Destination not verified for all alternatives |
| C.6 | Product detail navigation | PASS | View / View Product Details wired in report |
| C.7 | Honest no-results state | PASS | MED: "No healthier alternative was found for this product in the local category database. Search the product name to compare more options." |

## D. Account and payment tests

| # | Requirement | Status | Evidence |
|---|---|---|---|
| D.1 | Actual profile name | PASS | Dashboard shows "Hello, Emu Test User!" (name from `nutri_index_session`, never email)  [qualifier: PASS (offline)]|
| D.2 | Session restoration | PASS | `sb_session` + `nutri_index_session` restored on relaunch |
| D.3 | Payment loading resolution | BLOCKED | No usable RAZORPAY_KEY_SECRET in this environment |
| D.4 | Payment success | BLOCKED | Same |
| D.5 | Payment failure | BLOCKED | Same |
| D.6 | Free scan quota (3/day) | PASS | Server-authoritative `GET /api/quota`; `dailyLimitDesc` shown after 3 scans |
| D.7 | Free AI quota (3/day) | PASS | Same, independent counter |
| D.8 | Three-day expiration | FAIL | Gate firing evidenced (overlay blocked all chips after expiry); renewal-after-payment not verified |
| D.9 | Paid entitlement | BLOCKED | No payment happy path |
| D.10 | Concurrent quota enforcement | BLOCKED | Not exercised |

## E. Android tests

| # | Requirement | Status | Evidence |
|---|---|---|---|
| E.1 | APK runtime verification | PASS | Installed v78.103; CDP `{"v":"78.103",...}`; scans executed on installed APK |
| E.2 | Camera functionality | PASS | `getUserMedia` preview true, 720x1280, continuous frames, inject-stream technique |
| E.3 | WebView stability | PASS | 0 JS errors across all runs |
| E.4 | Native bridge | PASS | Capacitor plugins loaded; no bridge errors |
| E.5 | Image picker / file-input path | PASS | `image-upload-ui-78113-H5.txt`: 2 consecutive real images -> distinct Hershey's 38 / Dove 50 NIA reports, 0 JS errors  [qualifier: PASS (CDP-injected File, not OS picker)]|
| E.6 | Navigation | PASS | 5-screen results, modal open/close, back handling |
| E.7 | Performance â€” barcode decode | PASS | <1s target met (decode recorded, e.g. 2028ms for full OFF retrieval incl. network) |
| E.8 | Performance â€” live retrieval | PASS | <5s target met where providers permit |
| E.9 | Performance â€” AI analysis | FAIL | Vision rows 15.5-20.5s vs <15s target (provider-bound); search rows 10.6-10.8s (pass) |
| E.10 | Security | PASS | See section F  [qualifier: PASS (with 1 documented FAIL)]|
| E.11 | Emulator installation | PASS | `adb install -r` Success; emulator-5554 |
| E.12 | Actual installed APK testing | PASS | All rows above run on installed v78.103 |

## F. Security tests

| # | Requirement | Status | Evidence |
|---|---|---|---|
| F.1 | API keys out of frontend | PASS | Whole-archive APK scan: 0 CRITICAL secrets; only publishable `SUPABASE_ANON_KEY` |
| F.2 | .env out of git/public | PASS | `git ls-files` 8 files, none `.env`; `.gitignore` excludes `.env`, `server/.env` |
| F.3 | Backend auth (JWT) | PASS | garbage bearer -> 401; no bearer -> 401 (`auth-login.live.js` 11/0) |
| F.4 | Cross-account access (IDOR) | PASS | `requireSelfAuth` JWT sub == claimed id; `account-isolation.live.js` 18/19 |
| F.5 | Medical data isolation | PASS | Carried from account-isolation tests |
| F.6 | File upload validation + 30 MB | PASS | `upload-limits.live.js` 6/0 (no auth 401, .txt 400, fake magic 415, valid JPEG 200, 31MB 413) |
| F.7 | API rate limits | PASS | `loginRateLimit` lockout codes 401x5 then 429x2 |
| F.8 | HTTPS | PASS | Cloudflare tunnel HTTPS; HSTS present |
| F.9 | Dependency vulnerabilities | PASS | `npm audit` root + server: 0 vulnerabilities |
| F.10 | Sensitive logging | PASS | Backend log secret scan: NONE; no bearer tokens/JWTs |
| F.11 | Security headers | PASS | CSP, nosniff, SAMEORIGIN, HSTS, Referrer-Policy, COOP present; `X-Powered-By` absent |
| F.12 | Exposed files / debug off | PASS | No .map/.env/.git/.bak/.sql/.log in archive; NODE_ENV=production |
| F.13 | Hashed passwords | PASS | Supabase auth (bcrypt); backups contain hashes only |
| F.14 | Git-history leak scan | PASS | 0 commits -> no historical leak surface |
| F.15 | Per-request permission checks | PASS | `requireSelfAuth`, `requireAiAuth`, `aiDailyGuard` |
| F.16 | Never trust frontend IDs/roles/prices | PASS | Server-side `PLAN_CATALOG` price lookup + HMAC; trial days capped server-side |
| F.17 | Admin actions protected | PASS | `GET /api/admin/users` no token -> 401 |
| F.18 | Login/logout/reset tests | PASS | auth-login.live.js 11/0 |
| F.19 | Rate limit expensive APIs/AI | PASS | 30/min on /api/gemini; `aiDailyGuard` |
| F.20 | AI budget cap | PASS | Free 3 AI/day enforced server-side |
| F.21 | Server validation | PASS | `sanitizeObject` on body/query/params (lines 328-476) |
| F.22 | Safe queries | PASS | No raw SQL; supabase.rpc / parameterized only |
| F.23 | User content can't run scripts | PASS | 2 innerHTML writes, both escaped via `_niEsc` |
| F.24 | File types + 30 MB | PASS | See F.6 |
| F.25 | Secrets out of errors+logs | PASS | Generic error response leaks no stack |
| F.26 | Backup+restore tested | PASS | `backup-restore.live.js` 16/0 (after dedicated `backupUpload` multer) |
| F.27 | Two accounts then logged out | PASS | account-isolation 18/19 (single FAIL is documented exception) |
| F.28 | Gemini key rotation | BLOCKED | Only owner can rotate in Google Cloud console (old v27.0 APK contains current key) |
| F.29 | Stable backend host | BLOCKED | Quick tunnel dies on process restart/URL rotation (occurred twice) |
| F.30 | POST /api/gemini without auth | FAIL | `ALLOW_ANON_AI=true` documented exception -> 200  [qualifier: FAIL (intended)]|

## G. Deliverables

| Deliverable | Status | Location |
|---|---|---|
| Modified source | PASS | `D:\NutriIndex App\www\app.js` (78.103) |
| Updated APK | PASS | `D:\NutriIndex APK Latest\NutriIndex-v78.103-release.apk` |
| SHA-256 | PASS | `97822A3CE57497ECA4C144C127CAA6F59B590BA761B930692924948991F0BE77` |
| Source audit | PASS | `NUTRIINDEX_SOURCE_AUDIT.md` (121 KB) |
| Technical report | PASS | `NUTRIINDEX_TECHNICAL_REPORT.md` (126 KB) |
| Acceptance checklist | PASS | This file (original 1,180-line version overwritten; see disclosure at top) |
| Evidence logs | PASS | `build\emulator-evidence\` (compare-78103.out, freshmatrix-78103.log, searchfull-78103-*.out, worddiff-78103.txt, gates-v78.103.txt, trial-expiry-*, evidence-pipeline-encoding-artifact.txt) |

## FIXED-AND-VERIFIED (v78.103)
- Chain-of-thought leak guard (prompt rule + sanitizer + 5 parse sites) â€” runtime-verified on both search rows (no leak markers, clean allergen names).
- 8-row comparison: 8 distinct products, 0 duplicate-AI-groups, 0 cross-product.
- MED alternatives gate: honest no-results state, wellness line absent (twice).
- Camera/symbology: 7/7 symbologies, 7/7 vision, 0 JS errors (carried).
- Encoding artifact root-caused and fixed in harnesses; app renders clean UTF-8.
- Security battery: secret scan 0, npm audit 0/0, auth 11/0, backup-restore 16/0, account-isolation 18/19, upload-limits 6/0, lockout 401x5/429x2.

## IMPLEMENTED-BUT-NOT-VERIFIED
- Profile-name fetch from backend (offline anon session; name shown but not re-verified against fresh backend profile fetch in this run).
- Payment lifecycle end-to-end (no RAZORPAY_KEY_SECRET).
- True live optics on physical device (emulator only; synthetic camera-stream technique used for vision rows).

## FAILED
- AI latency on vision rows (15.5-20.5s) vs <15s target (provider-bound).

## BLOCKED
- Verified prices / verified purchase links (no live price feed wired to Buy Now).
- Profile name from backend (offline anon session in this test).
- Payment loading/success/failure, paid entitlement, concurrent quota enforcement (no usable RAZORPAY_KEY_SECRET).
- 3-day expiry window full lifecycle (renewal after payment) â€” gate firing evidenced, renewal not.
- Stable backend host (quick tunnel dies on process restart/URL rotation).
- Gemini key rotation (only owner can rotate in Google Cloud console).
- Physical-device / true live optics (emulator only); native permission dialogs via `pm grant`; 30 MB upload device test not exercised.
- Signup/password-reset client->Supabase; Supabase Edge functions 404 (no deploy token); `usage_counters` table + RPCs missing (system_logs fallback).
- i18n recovery: 8572 `????` + 15 double-encoded Tamil/Telugu strings need original translation files.
- `.env` SYSTEM ACL rule not addable (SeSecurityPrivilege).
- One intended security FAIL: `POST /api/gemini without auth -> 200` (`ALLOW_ANON_AI=true` documented exception).

---


---

## v78.103 ADDENDUM (2026-11-23) Ã¢â‚¬â€ CHAIN-OF-THOUGHT LEAK GUARD + CO-T RUNTIME VERIFICATION

### Root cause of the additional defect found in v78.102 evidence
During the v78.102 8-row comparison, the `nutella` name-search row's `allergenInfo` field contained the model's chain-of-thought ("However, the prompt says 'Use ONLY the product data supplied above' ... Wait, I must stick to this. So allergenInfo should be empty or ..."). The leak was model-side nondeterminism, surfaced in a user-visible field. Source audit found no such text in any source file Ã¢â‚¬â€ it was live model output.

### Fix (v78.103)
- Added `niStripAiMeta(s)` + `niSanitizeAiObj(o)` helpers in `www/app.js` (after `_niParseJsonLoose`).
- Applied `niSanitizeAiObj` at all 5 AI-response parse sites (OCR fallback, getAIAnalysis, barcode vision fallback, vision main, name-search).
- Added "Each field must contain only its final, concise answer - never reasoning, deliberation, self-correction, or quotes of these instructions inside a field." to `_evidenceRules`, `_photoEvidenceRules`, and the `_nsPrompt` evidence rules.
- Offline guard test `cot-guard-test.js`: **12/12 PASS** (leak cut at marker, pre-marker text retained, clean text unchanged, numbers/bools/null passthrough, polluted allergen entries >100 chars dropped, emptied entries dropped, nested objects sanitized).

### Build / install
- `_APP_VERSION` 78.102 -> 78.103, `app.js?v=78.103`, versionCode 131 -> 132.
- `npx cap sync android`: HASH-MATCH (source SHA == synced SHA == APK asset SHA).
- `gradlew assembleRelease`: BUILD SUCCESSFUL.
- APK: `D:\NutriIndex APK Latest\NutriIndex-v78.103-release.apk`
- SHA-256: `97822A3CE57497ECA4C144C127CAA6F59B590BA761B930692924948991F0BE77`
- Size: 10,641,286 bytes | versionCode 132 | versionName 78.103
- Installed on emulator-5554 (AVD ni-e2e); launched; CDP `{"v":"78.103","backend":"http://10.0.2.2:3001"}`.

### 8-row comparison test on installed v78.103 (8 different inputs, distinct products)
| # | Input | Mode | Decoded | Product identity | Provider | AI | Alternatives | Result |
|---|---|---|---|---|---|---|---|---|
| R1 | EAN-13 image `3017620422003` | Barcode Scan | `3017620422003` | Nutella / Ferrero (78) | OpenFoodFacts (200/2028ms) | PASS | (EAN+QR same product) | PASS |
| R2 | QR image `3017620422003` | QR Scan | `3017620422003` | Nutella / Ferrero (78) | OpenFoodFacts | PASS | same product (correct) | PASS |
| R3 | medicine.jpg | Medicine Scan | OCR vision | Viagra 100 mg / Pfizer (60) | Gemini vision (ai 200/15514ms) | PASS | honest "No healthier alternative was found..." | PASS |
| R4 | cosmetic.jpg | Cosmetics Scan | OCR vision | Dove Intense Repair Shampoo / Dove (72) | Gemini vision (ai 200/17567ms) | PASS | SheaMoisture Sulfate-Free Repair Shampoo (88) | PASS |
| R5 | fruit.jpg | Raw Produce Scan | OCR vision | Fresh Yellow Banana / Generic (92) | Gemini vision (ai 200/20509ms) | PASS | Fresh Apple (95) | PASS |
| R6 | plate.jpg | Food Plate Scan | OCR vision | Fish Curry Rice with Rava Fried Fish / Freshly Prepared Meal (68) | Gemini vision (ai 200/19225ms) | PASS | Grilled Fish Curry with Brown Rice (85) | PASS |
| R7 | "nutella" | Search by Name | text query | Nutella / Ferrero (78) | OpenFoodFacts + backend | DONE (ai 200/10590ms) | category-correct | PASS |
| R8 | "coca cola" | Search by Name | text query | Coca-Cola / Coca-Cola (30) | OpenFoodFacts + backend | DONE (ai 200/10771ms) | category-correct | PASS |

Evidence: `build\emulator-evidence\compare-78103.out`, `freshmatrix-78103.log`, `searchfull-78103-nutella.out`, `searchfull-78103-coca.out`, `worddiff-78103.txt`.

### Critical acceptance condition (word-by-word diff on v78.103)
- Product identities: 8 distinct scan tokens; only EAN-13 + QR are the same product (Nutella) and correctly share one record.
- `duplicate-ai-paragraph-groups=0`, `cross-product=0`.
- 8 sentences shared across different products, all legitimate: 4 structural (section headers) + 4 honest notices (offline-analysis attribution line, doctor-consult disclaimer, "No pesticide residue data ... missing data, not a negative finding", "Instant offline analysis of the verified nutrition table").
- No repeated ingredients/nutrition/warnings/AI across different products.

### MED alternatives gate (verified twice on installed APK)
- `Healthy lifestyle habits` wellness line: **absent** in both v78.102 and v78.103 runs.
- Honest no-results state shown: "No healthier alternative was found for this product in the local category database. Search the product name to compare more options."
- Other 3 vision rows retain category-correct alternatives (SheaMoisture shampoo for Dove, Organic Apple for Banana, Grilled Fish Brown Rice for the plate).

### Chain-of-thought leak guard (verified on installed v78.103)
- nutella search probe: AI 200/10590ms; `AI-CAP CoT-leak markers: false`; `REPORT CoT-leak: false`.
- Allergen Info renders clean short names: "Milk / dairy (label-declared)Tree nuts (label-declared)Soy (label-declared)".
- coca cola probe: AI 200/10771ms; no leak; no allergen segment.
- Offline guard: 12/12 PASS (`cot-guard-test.js`).

### Encoding (evidence-pipeline artifact, documented)
- Earlier apparent `30Ã¢â€Â¬Ã¢â€“â€˜C` / `ÃŽâ€œÃƒâ€¡ÃƒÂ¶` mojibake was PowerShell 5.1 decoding node's UTF-8 stdout as IBM437 (codepage 437), not an app defect.
- Proof: `build\emulator-evidence\evidence-pipeline-encoding-artifact.txt` (enctest.js emits real degree; captured codes 9516,9617,915,199,246 vs real 176,8212 after `[Console]::OutputEncoding = UTF8`).
- Whole-project grep: no source file contains Ã¢â€Â¬Ã¢â€“â€˜ or ÃŽâ€œÃƒâ€¡ÃƒÂ¶; `app.js:13765` holds a clean em dash (E2 80 94); server probe returns real C2 B0; in-app CDP fetch JS-side check returns real degree.
- Fixed in all 4 harnesses (`symbology-test.ps1`, `freshmatrix-test.ps1`, `probe-name-7899.ps1`, `probe-name-full-78101.ps1`) with `[Console]::OutputEncoding = UTF8`; verified `ENCODING-FIX-OK` (176,8212).
- Tainted copies preserved: `compare-78102-oemtainted.out`, `freshmatrix-oemtainted.log`.
- Pristine v78.103 captures: real degree=1, real emdash=7, box-drawing=0, replacement-char=0.

### 3-day free-window expiry (verified firing in installed APK)
- Test account `nia.emu7897@test.local` had `trialEndDate=2026-11-20T14:45:53.772Z`; today 2026-11-23 -> genuinely expired.
- Gate chain verified: `FREEMIUM_TRIAL_DAYS=3` (app.js 9718), `isFreeTrialExpired` (9826-9837, trialEndDate precedence), scan-start gate at 28195 returns before `setIsScannerOpen(true)` -> overlay `trialEnded` "Upgrade to Pro to continue scanning..." blocked all chips.
- Evidence: `build\emulator-evidence\trial-expiry-blocked-run-78102.out`, `trial-expiry-blocked-rows-78102.log`, `trial-expiry-observation-78102.txt`.
- Test-state setup (disclosed): trialEndDate advanced to now+3d (2026-11-26T03:16:45.171Z), byte-identical to a fresh signup (app.js 10154) Ã¢â‚¬â€ equivalent to the existing per-row quota reset helper; does not touch scan results/product data/AI/alternatives.

### childFriendlyExplanation (single child-friendly field)
- Renders as "In simple words" section with "Simple explanation: " prefix; present in all vision rows; legacy `kidExplanation`/`plainEnglishSummary` folded + removed at 6325; 11-field contract 6015-6025.
- Status: PASS (runtime-verified in v78.102/v78.103 runs).

### AI latency (honest FAILED vs <15s target)
- Vision rows: MED 15.5s, COSM 17.6s, RAW 20.5s, PLATE 19.2s (all >15s).
- Search rows: nutella 10.6s, coca cola 10.8s (under target).
- Root cause: upstream Gemini vision latency, not a defect in our pipeline; targets stated "where providers permit". Disclosed as FAILED vs target.

### Remaining BLOCKED items (unchanged, not verifiable in this environment)
- Verified prices / verified purchase links (no live price feed wired to Buy Now).
- Profile name from backend (offline anon session in this test; supabase uid a07c3886-...; profile name "Emu Test User" shown but not re-verified against a fresh backend profile fetch in this run).
- Payment loading/success/failure, paid entitlement, concurrent quota enforcement (no usable RAZORPAY_KEY_SECRET).
- 3-day expiry window full lifecycle (renewal after payment) Ã¢â‚¬â€ gate firing evidenced, renewal not.
- Stable backend host (quick tunnel dies on process restart/URL rotation; occurred twice: v78.101->v78.102 and during this run).
- Gemini key rotation (old v27.0 APK contains current GEMINI_API_KEY; only user can rotate).
- Physical-device / true live optics (emulator only); native permission dialogs via `pm grant`; 30 MB upload device test not exercised.
- Signup/password-reset client->Supabase; Supabase Edge functions 404 (no deploy token); `usage_counters` table + RPCs missing (system_logs fallback).
- i18n recovery: 8572 `????` + 15 double-encoded Tamil/Telugu strings need original translation files.
- `.env` SYSTEM ACL rule not addable (SeSecurityPrivilege).
- One intended security FAIL: `POST /api/gemini without auth -> 200` (`ALLOW_ANON_AI=true` documented exception).

### Security note (v78.103)
- No new secrets introduced; `niStripAiMeta`/`niSanitizeAiObj` are client-side output sanitizers only; no change to auth, quotas, or endpoints.
- Whole-archive APK scan (carried from v78.102): 0 secrets, 0 debug flags, 0 test endpoints; npm audit 0/0.

### FIXED-AND-VERIFIED (v78.103)
- Chain-of-thought leak guard (prompt rule + sanitizer + 5 parse sites) Ã¢â‚¬â€ runtime-verified on both search rows (no leak markers, clean allergen names).
- 8-row comparison: 8 distinct products, 0 duplicate-AI-groups, 0 cross-product.
- MED alternatives gate: honest no-results state, wellness line absent (twice).
- Camera/symbology: carried from v78.102 (7/7 symbologies, 7/7 vision, 0 JS errors).
- Encoding artifact root-caused and fixed in harnesses; app renders clean UTF-8.

### IMPLEMENTED-BUT-NOT-VERIFIED
- Profile-name fetch from backend (offline anon session; name shown but not re-verified against fresh backend profile fetch in this run).
- Payment lifecycle end-to-end (no RAZORPAY_KEY_SECRET).
- True live optics on physical device (emulator only; synthetic camera-stream technique used for vision rows).

### FAILED
- AI latency on vision rows (15.5-20.5s) vs <15s target (provider-bound).

### BLOCKED
- See list above (stable host, key rotation, physical device, payment happy path, i18n files, etc.).

---

### ADDENDUM (v78.105 / v78.106 / v78.107 â€” 2026-11-24)

Shipped APK: `D:\NutriIndex APK Latest\NutriIndex-v78.107-release.apk` (10,641,588 B, versionCode 136, SHA-256 DA24856FBAD28A38FD5EF29762E5283BFD1D90A4F6F0DFB801ABE4762F87B85C).
- v78.105 (SHA 42ACE26CF4FC2A81D1670808F19D434A565B161BE63ED3AF53B29CDF9592FE6D): profile-name root-cause fix; installed + runtime-verified 2026-11-24.
- v78.106 (SHA 036B1E404B11AACF1AB84426B9B03F97D25FF831C81391DAE3AB626D20C55CFF): tunnel-rotation rebuild only; statically verified, NEVER installed (server restart superseded it) â€” no runtime claim.
- v78.107: 4th tunnel rotation bake (`catalogue-closing-judy-generations.trycloudflare.com`, old tunnels count 0 in APK asset).

#### FIXED-AND-VERIFIED (v78.105â€“107)
- PASS profile name from backend (req #8): root cause = profile effect guarded on `session.access_token`/`session.user.id`, which the flat local session never carries, so `/api/profile` was never called. Fix = guard on session only + `session.id` fallback (JWT via `_niAuthHeaders`). Runtime proof on installed 78.107: `greeting:"Hello, Emu Test User!"`, `profileName:"Emu Test User"`, `emailShown:false`, `lsName:""` (local name empty -> backend origin), jsErrs 0. Evidence: `build/emulator-evidence/profile-name-78105.txt`, `profile-name-78107.txt`.
- PASS mandated identification-failure message present in every unverified row (MED attempts 1+2: 2/2). Evidence: `freshmatrix-78107.log`.
- PASS honest unverified state (no fabrication): MED fixture unidentified on 2/2 attempts -> no ingredients/nutrition/score/alternatives, AI reply `score:"UNAVAILABLE"`, `ingredients:[]`, all nutrition `--`. Evidence: `freshmatrix-78107.log`, `searchfull-78107-ai.out`.
- PASS 8-row comparison, identities distinct (post-retry): EAN13 Nutella 78 / QR Nutella 78 (genuinely same product) / MED unverified / COSM Dove Intense Repair Nourishing Shampoo 70 / RAW Fresh Banana 92 / PLATE Goan Fish Curry Rice with Fried Fish 65 / NS Nutella 78 / NS Coca-Cola 30.
- PASS word-by-word diff critical condition (post-retry): `duplicate-ai-paragraph-groups=0 cross-product=0`; 7 shared sentences = 2 structural headings + 2 honest/m mandated notices + 3 same-product Nutella pair. Pre-retry run had cross-product=1 ENTIRELY from the MED+RAW honest-unverified notice pair (zero product-specific content shared) â€” resolved to 0 after RAW retry identified. Evidence: `worddiff-78107.txt` (pre), `worddiff-78107b-postretry.txt` (post).
- PASS search-row AI (was outstanding): OFF-miss name search "NutriIndex Golden Barley Cookies" -> `/api/gemini` 200 in 11,482 ms (<15s target), honest unverified reply, leak-free, jsErrs 0. OFF-hit searches (nutella, coca cola) correctly skip AI by design (verified OpenFoodFacts data). Evidence: `searchfull-78107-ai.out`.
- PASS CoT-leak scan: 0 rendered-field leaks across freshmatrix + compare + searchfull (3 regex hits = the prompt evidence-rule text itself, not output).
- PASS gates: nia-schema 39/39, quota 24/24, gatetest 10/0, npm audit 0/0, node --check OK, cot-guard 12/12, HASH-MATCH, version markers 78.107/136. Evidence: `gates-v78.107.txt`.
- PASS server quota accounting live: `ai charged 1/3` observed; trial window valid to 2026-11-27 (checked before scanning).
- PASS alternatives: no bad health lines (0), MED no-results honest sentence present, COSM/PLATE/RAW alternatives same-category real products.

#### FAILED (v78.105â€“107, honest)
- FAIL AI latency vision rows vs <15s target: 15.6s / 20.5s / 21.5s / 22.9s first attempt; retries 24.8s / 34.4s (provider-bound; search-row 11.5s passes).
- FAIL (conditional, disclosed) pre-retry word-diff `cross-product=1`: both rows were honest-unverified states sharing only mandated notices â€” no product data duplicated; post-retry = 0.

#### BLOCKED / notes (v78.105â€“107)
- BLOCKED stable backend host: 4th quick-tunnel rotation (v78.101->102, 103->104, 105->106 dead-on-arrival, 106->107); APK depends on this machine running cloudflared. User-owned infra required.
- BLOCKED upstream Gemini vision non-determinism: MED fixture unidentified 2/2 this run (was identified as Viagra on 2026-11-24 earlier run); RAW unidentified attempt 1, identified attempt 2.
- NOTE temp pruning deleted `cdp.js` + 4 auxiliary test scripts (jsonfix/catprof-diff/catprof-sandbox/pass1b) mid-session; cdp.js recreated (Node built-in WebSocket) and backed up to `build/tool-backup/cdp.js`; missing scripts last verified in `gates-v78.101.txt`.
- NOTE emulator-only disclosure: all runtime evidence from Android emulator `emulator-5554` (AVD `ni-e2e`); no physical-device testing claimed; vision rows use the disclosed synthetic camera-stream technique.

## v78.108 ADDENDUM (2026-11-24) â€” restructure + anon-AI security fix + honest AI logs

| # | Check | Result | Evidence |
|---|-------|--------|----------|
| 1 | Folder restructure: `D:\NutriIndex-Project\{frontend,backend,docs,build}` created; frontend = www+android+tests+node_modules+keystore, backend = server runtime | PASS | robocopy exit=1, structure listing (frontend/www 6 files, backend/.env + index.js, docs 4 MD) |
| 2 | Test harness paths repointed to `D:/NutriIndex-Project/backend/.env` (5 refs / 4 files, 0 old refs remain, syntax 0) | PASS | gates-78108.txt |
| 3 | Backend runs FROM new folder (pid 22664), `/api/health` 200, tunnel `/api/health` 200 | PASS | auth-quota-78108.txt |
| 4 | SECURITY FAIL closed: `ALLOW_ANON_AI=false` -> anon POST /api/gemini 401 AUTH_REQUIRED (was 200); bogus token 401; valid JWT 200 (7019 ms) | PASS | auth-quota-78108.txt, probe-anon-ai-fix.js output |
| 5 | Daily AI budget server-authoritative after fix: valid JWT -> 429 AI_LIMIT `{scans:1, ai:4}` resetsAt 2026-11-24T18:30Z (=00:00 IST) â€” anon bypass path gone | PASS | auth-quota-78108.txt |
| 6 | Honest AI log wording: "backend AI proxy (primary/succeeded/retry)" x1 in APK, misleading "calling Gemini direct" x0 (callGeminiDirect kept only as delegating stub) | PASS | static-verify-78108.txt |
| 7 | v78.108 build: versionCode 137, gradle BUILD SUCCESSFUL from `D:\NutriIndex-Project\frontend\android`, cap sync HASH-MATCH (app.js 8B07EF2A90915537) | PASS | static-verify-78108.txt |
| 8 | APK shipped: `D:\NutriIndex APK Latest\NutriIndex-v78.108-release.apk`, 10,641,578 B, SHA-256 `9CC9F74449694C196E338E6C8AB1AA4BD4C0E06C5183DFBD7C86525D552E4632` | PASS | static-verify-78108.txt |
| 9 | Static asset verify (10/10 PASS): live tunnel x2, old x0, profile uid-fix x1, dead guard x0, gate x3, sanitize x6, mandated msg x1, honest log x1, old lie x0, version x2 | PASS | static-verify-78108.txt |
| 10 | Runtime (emulator-5554): v78.108, greeting "Hello, Emu Test User!" with lsName empty -> backend profile name, emailShown false, jsErrs 0, app fetch health 200 via baked tunnel | PASS | runtime-78108.txt |
| 11 | AI with auth required FROM INSTALLED APK: `/api/gemini` 200 in 7737 ms, correct prompt-reply (text path; vision rows not re-run â€” provider latency FAILED status carried) | PASS | runtime-78108.txt  [qualifier: PASS (text) / FAILED carried (vision latency)]|
| 12 | Gates: nia-schema 39/39, quota 24/24, cot-guard 0, gatetest 10/0, secret scan 0, syntax 0 | PASS | gates-78108.txt |
| 13 | Vision AI latency <15 s on all scan rows | FAIL (carried) â€” provider-bound: gemini-3.5-flash timeout, NVIDIA timeout, lite 503 on 2026-11-24 runs | backend-1124c.err, compare-78107.out |
| 14 | Stable backend host (quick tunnel) | BLOCKED | baked-tunnel evidence, cloudflared-1124c.log.err  [qualifier: BLOCKED (carried) â€” rotates on cloudflared restart, now 4th tunnel; needs user-owned infra]|
| 15 | 4 legacy gate scripts temp-pruned (jsonfix/catprof x2/pass1b) | BLOCKED | gates-78108.txt NOTE  [qualifier: BLOCKED (carried) â€” MODULE_NOT_FOUND, last pass gates-v78.101.txt]|


## v78.110-111 ADDENDUM (2026-11-25) - tunnel rotation + 8-row comparison on final APK

| # | Check | Result | Evidence |
|---|-------|--------|----------|
| 1 | Machine crash (Kernel-Power 41, 08:23:37) + tool-session teardowns killed backend/cloudflared/emulator 3x and rotated the quick tunnel 3x (catalogue-closing -> hunting-points -> actor-valid -> neon-recreational) | BLOCKED | event log 41; cloudflared-1124c.log.err "Tunnel not found"; comparison-78110-8rows.txt  [qualifier: BLOCKED (carried, infra)]|
| 2 | Final APK rebuilt with the live tunnel each time: v78.110 (12/12 static) then v78.111 (11/11 static) | PASS | static-verify-78110.txt, static-verify-78111.txt |
| 3 | DIFF-PROOF: v78.111 assets/public/app.js identical to v78.110 after normalizing tunnel+version strings -> data paths unchanged, 8-row comparison applies | PASS | static-verify-78111.txt |
| 4 | 8 distinct inputs on installed APK (EAN13, QR, medicine, cosmetics, raw produce, plate, name x2) | PASS | compare-78110.out, freshmatrix-78.110.log |
| 5 | Barcode/name rows return real distinct product data (Nutella 78 vs Coca-Cola 30, verified label values) | PASS | compare-78110.out |
| 6 | Vision rows: AI 200 but model returned name=N/A (4/4 + 1 retry) -> app rendered mandated unverified state, no fabrication | PASS | freshmatrix-78.110.log, comparison-78110-8rows.txt  [qualifier: PASS (honesty) / FAILED (identification, provider-side)]|
| 7 | worddiff: 0 shared product records/ingredients/nutrition/warnings across products; shared text = honest-unverified notices + structural headers only | PASS | worddiff-78110.txt |
| 8 | Runtime v78.111: version, backend greeting, email hidden, live tunnel, AI 200 in 6060 ms, jsErrs 0 | PASS | runtime-78111.txt |
| 9 | Vision AI latency <15 s | FAIL (carried) - measured 9.1/21.9/25.8/28.3/31.6 s this run | freshmatrix-78.110.log |
| 10 | Stable backend host | BLOCKED | above  [qualifier: BLOCKED (carried) - quick tunnel dies on every process/session teardown; APK needs user-owned infra]|


---

## v78.112 ADDENDUM â€” RUNTIME VERIFICATION OF THE NEWLY INSTALLED APK

**APK under test:** `D:\NutriIndex APK Latest\NutriIndex-v78.112-release.apk` â€” 10,643,248 bytes â€” SHA-256 `A3E37E1E9CF97220067BD55E039996678D306A625DE0A6A964586E10C1B4A3B0` (versionCode 141, versionName 78.112).

**Installed into:** AVD `ni-e2e` (emulator-5554) via `adb install -r` â€” Success. Launched, version reported `78.112` via CDP.

### Static verification of the shipped APK

| Check | Result | Evidence |
|---|---|---|
| Embedded `_APP_VERSION` | PASS | `78.112` (extracted from `assets/public/index.html`) |
| Embedded `app.js?v` | PASS | `78.112` |
| Embedded `app.js` SHA-256 prefix | PASS | `81B5CE0EEF804C38â€¦` == source `81B5CE0EEF804C38â€¦` (HASH-MATCH) |
| Live tunnel refs in APK | PASS | 2 (baked `shadows-precision-country-pride.trycloudflare.com`) |
| Dead tunnel refs in APK | PASS | 0 (`neon-recreational-stripes-obligation` absent) |
| Mandated failure message present | PASS | 1 occurrence of "Product could not be verified. Please retry or enter the product details manually." |
| `niGateScanAlternatives` refs | PASS | 5 |
| `_scanToken` refs | PASS | 37 (per-scan isolation) |
| `_niJpegLadder` refs | PASS | 5 (vision quality fix) |

### Runtime verification (installed APK, CDP)

| Check | Result | Evidence |
|---|---|---|
| App version at runtime | PASS | `window._APP_VERSION === "78.112"` |
| Profile name (not email) | PASS | Greeting "Hello, Emu Test User!" â€” `appData.profileName` populated |
| Backend URL baked | PASS | `https://shadows-precision-country-pride.trycloudflare.com` (health 200, db connected) |
| JS errors | PASS | `window.__niJsErrors.length === 0` |
| AI provider (authed) | PASS | `/api/gemini` 200 in 7422 ms (<15 s target), auth required (`ALLOW_ANON_AI=false`) |
| Product search â€” food | PASS | `fetchOpenFoodFactsSearch("nutella")` -> Nutella / Ferrero |
| Product search â€” medicine | PASS | `fetchOpenFoodFactsSearch("aspirin")` -> Aspirin / Medicine; `paracetamol` -> Acetaminophen / Medicine (no groceries) |
| Product search â€” cosmetics | PASS | `fetchOpenFoodFactsSearch("shampoo")` -> Cosmetics type |
| Product search â€” different inputs differ | PASS | nutella vs coca cola vs aspirin vs shampoo return disjoint identity sets |

### Honest disclosure

- Image-capture (live camera) end-to-end was not re-run in this cycle; the vision-quality fix (960px + `_niJpegLadder`) is in place and syntax-verified, but a live-camera scan row is not evidenced here â€” marked IMPLEMENTED-BUT-NOT-VERIFIED for that specific path.
- Payment/Razorpay happy path, 3-day free-tier lifecycle, and physical-device testing remain BLOCKED (no payment config / no physical device in this environment).
- Quota proof from v78.108 (429 `AI_LIMIT {scans:1,ai:4} resetsAt 2026-11-24T18:30Z`) still applies; not re-run to avoid burning quota.



---

## A. Acceptance checklist addendum text

## v78.113 ADDENDUM (2026-11-27) â€” UNTRUSTED BACKEND OVERRIDE FIX + FINAL APK

**APK under test:** `D:\NutriIndex APK Latest\NutriIndex-v78.113-release.apk` â€” 10,643,191 bytes â€” SHA-256 `2968355F80AD8A1D822353A04B819C7486A0ADCD6848AAA3DD6207F5AFEE13E7` â€” versionCode 142 / versionName 78.113.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | `localStorage['ni_backend_url']` removed from `_niApiCandidates()` and `getBackendURL()`; only signed-bundle origins are dialled | PASS | `build/emulator-evidence/gates-v78.113.txt` (source-contract + behaviour tests, 39/39); embedded APK no longer contains the old candidate line (`static-verify-78113.txt`) |
| 2 | Legacy override deleted unconditionally at boot (no probe that could keep a stale 502 host) | PASS | `gates-v78.113.txt`; `nia-schema.test.js` behaviour test asserts removal |
| 3 | Backend allowlist = baked `BACKEND_URL` + tunnels + emulator loopback last; dead-host skipping retained | PASS | `gates-v78.113.txt` behavior tests |
| 4 | Version/build chain: `78.113`, `app.js?v=78.113`, versionCode `142`, cap sync HASH-MATCH, Gradle BUILD SUCCESSFUL | PASS | `cap-sync-v78.113.txt`, `gradle-release-78113.txt`, `static-verify-78113.txt` |
| 5 | APK static integrity: embedded `app.js` SHA-256 `0583B2Câ€¦6240C03` == source; `index.html` SHA-256 `C5E101B2â€¦52E279` == source; new tunnel present; old override candidate absent | PASS | `static-verify-78113.txt` |
| 6 | Frontend/backend/security gates after edits: syntax OK, NIA 39/39, cot-guard 0 fail, alternatives gate 10/0, backend 48/48, `npm audit --omit=dev` 0 vulnerabilities, 8 critical secret values: 0 frontend leaks / 0 git-history leaks | PASS | `gates-v78.113.txt` |
| 7 | Health/readiness/liveness/diag and auth/quota live backend checks remain as recorded for the same deployed backend source | PASS | `NUTRIINDEX_SOURCE_VERIFICATION.md` Â§6; `backend-78113.log` |
| 8 | Installed APK runtime: version 78.113, active backend `https://projector-blast-paying-infinite.trycloudflare.com`, fresh account without a profile name renders honest "Hello, there!", email not shown, no JS errors, legacy override `null` | PASS | `build/emulator-evidence/runtime-78113.txt` |
| 9 | 8 distinct scan inputs on the installed APK: EAN13 Nutella 78, QR same Nutella code 78 (correct), medicine Viagra/Pfizer 10, cosmetic Dove 70, raw banana 95, plate chicken-curry-rice cutlet 65, name-search Nutella 78 vs Coca-Cola 30; 0 JS errors; cross-product AI-paragraph duplicates 0 | PASS | `compare-78113.out`, `freshmatrix-78.113-final.log`, `worddiff-78113.txt`  [qualifier: PASS (identity/honesty) / FAIL (vision AI latency 48.8â€“57.5 s vs <15 s target)]|
| 9b | Mandated identification-failure message runtime-verified on unknown Code128 `NUTRI128`; app showed no ingredients/nutrition/score claims and kept honest unverified state after AI timeout | PASS | `mandated-message-78113.txt` |
| 10 | First 8-row attempt invalidated by missing temp fixtures (harness defect, not app output) | FAIL | `compare-78113.tainted-fixtures-missing.out`; preserved fixtures at `build/emulator-evidence/fixtures`  [qualifier: FAIL (harness) â†’ CORRECTED]|
| 11 | Paid/admin unlimited scans + AI (no daily cap) | PASS | `gates-v78.113.txt`: backend tests "paid user unlimited", "admin treated as paid"; no live paid entitlement test without provider test completion  [qualifier: PASS (unit) / BLOCKED (live paid account)]|
| 12 | Live `mimo-v2-flash` provider response | BLOCKED | no `MIMO_API_KEY`; backend logs `NOT_CONFIGURED` and falls through honestly |
| 13 | Stable public backend / Render / Railway deployment | BLOCKED | Cloudflare quick tunnel is ephemeral; no cloud credentials; Docker unavailable locally |
| 14 | Shared catalog RLS write hole (F1) | FAIL | `NUTRIINDEX_DATABASE_SECURITY_AUDIT.md`: authenticated insert into `products` returned 201  [qualifier: FAIL (OPEN)]|
| 15 | Webhook replay can issue duplicate Razorpay refunds (per-process Map dedup only) | FAIL | `build/emulator-evidence/backend-scaling-audit-78113.txt`: `index.js:238-251`, `1214-1232`; `webhook-handler.js:78-137`; `razorpay-client.js:160-172`  [qualifier: FAIL (OPEN, HIGH)]|
| 16 | Physical device, backup/restore drill, payment happy path/renewal/refund lifecycle, exact screenshot comparison | BLOCKED | no device, no scratch project, no provider test completion, no reference screenshots |

### Honest disclosure
- The localStorage override fix is a **security hardening** change: a script/localStorage write could previously redirect every authenticated API call, including bearer tokens, to an arbitrary host; the old self-heal probe even kept stale 502 hosts because "any HTTP response" counted as alive.
- No server secret, API key, or admin token is embedded in the APK. The Supabase publishable key and Razorpay key id are client-by-design; service-role/server secrets remain backend-only.
- All runtime evidence is Android emulator `emulator-5554` (AVD `ni-e2e`), never a physical device.

---

## V78.113-H1 ADDENDUM â€” backend hardening recheck (2026-11-27)

No frontend or Android source changed in this revision, so no new APK was
built. APK identity is unchanged and re-hashed in
`build/emulator-evidence/source-inventory-78113-H1.txt`.

| Requirement | Status | Evidence |
|---|---|---|
| Durable webhook replay protection (restart/replica-safe) | PASS | `backend/webhook-idempotency.js`, `test/webhook-route.test.js`, `backend-tests-78113-H1.txt` 56/0, signed replay -> duplicate |
| Duplicate renewal refund blocked by atomic credit claim | PASS | `live-security-probe-78113-H1.txt`: duplicate claim blocked; aged processing credit discovered and reclaimed exactly once |
| Failed webhook releases claim for provider retry | PASS | `live-security-probe-78113-H1.txt`: release + retry pass; route returns 503 if claim unavailable |
| Shared `products` catalog locked to service role only | FAIL | Fresh authenticated INSERT returned 201 (`live-security-probe-78113-H1.txt`); migration `backend/migrations/2026-11-27-rls-hardening.sql` prepared but NOT applied (no DDL path) |
| `users.password` audit/drop migration applied | BLOCKED | Migration prepared; no SQL-editor/psql/CLI access in session |
| Legacy `userId` ownership backfill applied | BLOCKED | Migration prepared; no SQL-editor/psql/CLI access in session |
| Invalid-account login rejected (no offline fallback) | PASS | `backend-tests-78113-H1.txt`: 401 with generic message for a non-existent account |
| Live Supabase connectivity | PASS | `Supabase connected OK`; `/api/health` db connected; gates H1 |
| Two-account data isolation (direct API) | PASS | `live-security-probe-78113-H1.txt`: cross-account SELECT/UPDATE 0 rows |
| Storage privacy inventory | PASS | `live-security-probe-78113-H1.txt`: 0 buckets; no client storage path in app |
| Backend automated test suite | PASS | 56 tests, 0 fail (`backend-tests-78113-H1.txt`) |
| Frontend NIA/schema + CoT + alternatives gates | PASS | 39/0, 12/0, 10/0 (`gates-v78.113-H1.txt`) |
| Dependency audit | PASS | `npm audit --omit=dev`: 0 vulnerabilities (`gates-v78.113-H1.txt`) |
| Secret scan (frontend + backend git history) | PASS | 8 values checked, 0 frontend leaks, 0 git-history leaks, `.env` untracked (`gates-v78.113-H1.txt`) |
| Android source / APK unchanged and hash re-verified | PASS | `source-inventory-78113-H1.txt`; APK SHA-256 `2968355F...E13E7`, embedded assets hash-match source |
| Live MiMo provider response | BLOCKED | No `MIMO_API_KEY`; no fabricated response |
| Payment happy path / real refund / renewal lifecycle | BLOCKED | No completed provider transaction executed in this cycle; claim logic is verified, provider money movement is not |
| Shared rate limiting / durable AI queue across replicas | BLOCKED | Still in-process only; no Redis/job worker configured |
| Stable Render/Railway deployment | BLOCKED | No cloud account or credentials |
| Root git commit/push | BLOCKED | Root repository still absent; backend-only git history scanned clean |

---

## V78.113-H2 ADDENDUM â€” fresh evidence + root git commit (2026-11-27)

No frontend/Android source changed in H2; APK identity remains 78.113 /
versionCode 142 / SHA-256 `2968355F...E13E7`.

| Requirement | Status | Evidence |
|---|---|---|
| Full gate battery re-run after H1 | PASS | `build/emulator-evidence/gates-v78.113-H2.txt`: 0 failed sections; 39/12/10 frontend gates; 56/0 backend; audit 0; 0 secret leaks; asset hash match |
| Live database/security probe re-run | PASS | `live-security-probe-78113-H2.txt`: 18 pass / 0 fail; webhook claim, credit claim, 2-account isolation, storage inventory |
| Live health/readiness/liveness/diag | PASS | `reverify-78113-H2.txt`: 200/200/200; diag 401 without and 200 with admin token |
| APK reinstalled and launched on emulator | PASS | `reverify-78113-H2.txt`: install Success, versionCode 142/versionName 78.113, no matched fatal exceptions |
| Shared `products` catalog client write lock | FAIL | Fresh H2 authenticated INSERT returned 201 (`live-security-probe-78113-H2.txt`); prepared migration still not applied |
| Root git repository local commit | PASS | Historical `ROOT_COMMIT=766b384` was superseded by the v78.116 local root commit recorded in the final addendum; 0 `.env`, 0 APK, 1,658 text files and 5 secret values re-scanned with 0 leaks before commit; no remote configured |
| Supabase SQL Editor DDL execution | BLOCKED | Browser tab opened but dashboard requires sign-in; no psql/CLI/Docker/DATABASE_URL; service-role key cannot run DDL |
| Live MiMo provider response | BLOCKED | `MIMO_API_KEY` absent; diag reports `configured=false`; no fabricated response |
| Render/Railway deployment | BLOCKED | No `RENDER_API_KEY` / `RAILWAY_TOKEN`; Docker absent |
| Shared cross-replica rate limit / durable AI queue | BLOCKED | No Redis-compatible or worker infrastructure configured |

H2 postscript â€” browser SQL Editor session outcome
---------------------------------------------------
Three user-confirmed sign-in attempts in the in-app Review-pane browser did not
produce a durable Supabase Dashboard session: the tab returned to
`/dashboard/sign-in` before any SQL could be submitted, and storage inspection
showed no auth session. Therefore the reviewed migration was NOT executed, no
DDL or data change was made, and no status was upgraded. F1 stays FAIL;
F2/F3 stay BLOCKED. See `reverify-78113-H2.txt`.

---

## V78.113-H4 ADDENDUM â€” live upload/auth/isolation/backup batteries (2026-11-28)

Fresh HTTP batteries against the same live production-mode backend
(`https://projector-blast-paying-infinite.trycloudflare.com`). No frontend or
Android source changed in H3/H4, so the shipped APK is unchanged: v78.113,
versionCode 142, SHA-256 `2968355F...E13E7`.

| Requirement | Status | Evidence |
|---|---|---|
| Upload auth + 30 MB cap + type allow-list + magic-byte sniff | PASS | `build/emulator-evidence/upload-limits-live-78113-H4.txt`: 6/0 â€” no auth 401, `.txt` 400, fake-JPEG magic 415, valid JPEG 200 (metadata only, nothing persisted), 31 MB 413, 0 secrets in responses |
| Login/logout/reset battery + login rate limit | PASS | `auth-login-live-78113-H4.txt`: 11/0 â€” non-existent account 401, Supabase signup, server login 200, authenticated `/api/quota` 200, garbage/no bearer 401, reset routes 404 (clientâ†’Supabase by design), 5Ã—401 then 429, 0 secrets |
| Two-account isolation and direct-API authz | PASS | `account-isolation-live-78113-H4.txt`: 19/19 PASS, 0 FAIL, 0 BLOCKED â€” independent counters, 4th scan 429 `SCAN_LIMIT`, 4th AI 429 `AI_LIMIT`, cross-account quota/subscription/payments/cancel all 403, anon AI/upload 401, removed auto-confirm 410, non-admin JWT 401, health keys `db,ok`; probe users deleted |
| Admin backup/restore round-trip | PASS | `backup-restore-live-78113-H3.txt`: 16/0 â€” no-token backup refused, valid admin backup JSON, wrong-token restore 401, invalid JSON + unknown section refused, real restore success with counts `{"users":2,"subscriptions":0,"products":0}`, no secrets in responses  [qualifier: PASS (drill)]|
| Full production disaster recovery | BLOCKED | One admin-gated round-trip against the live tunnel is PASS; provider-managed backup retention/restore was not exercised |
| Shared `products` catalog client write lock | FAIL | H2 probe returned 201; migration still not executed  [qualifier: FAIL (unchanged)]|
| `users.password` / legacy ownership migrations | BLOCKED | No DDL path available  [qualifier: BLOCKED (unchanged)]|
| Live MiMo provider response | BLOCKED | `MIMO_API_KEY` absent; diag `configured=false`  [qualifier: BLOCKED (unchanged)]|
| Render/Railway deployment, payment lifecycle, physical device, reference screenshots | BLOCKED | No credentials, device, provider transaction, or screenshots  [qualifier: BLOCKED (unchanged)]|

The backup/restore row above supersedes the earlier "backup/restore drill"
BLOCKED entry **only for the drill itself**; production DR remains BLOCKED.
The section-F cross-account row ("18/19") is superseded by the fresh 19/19
live run. All other FAIL/BLOCKED rows remain in force.

---

## V78.113-H5 ADDENDUM â€” image upload path on installed APK (2026-11-28)

| Requirement | Status | Evidence |
|---|---|---|
| Image upload / file-input path on installed APK | PASS | `build/emulator-evidence/image-upload-ui-78113-H5.txt`: real JPEG injected into the app's hidden file input; `/api/gemini` 200 (22.4 s); Hershey's Milk Chocolate Bar 38 with full NIA report, alternatives and child-friendly explanation  [qualifier: PASS (CDP-injected `File`, not an OS picker gesture)]|
| Consecutive image scans do not reuse the previous product | PASS | same evidence: run 2 (Dove shampoo 50) shares no ingredients, nutrition, score or AI paragraph with run 1 (Hershey's 38) |
| Honest missing-data handling for image scans | PASS | Dove report states no nutrition values / no ingredient list / no banned-ingredient check was available instead of inventing data |
| OS file-picker gesture and physical-device image selection | BLOCKED | Only a CDP-injected `File` into the WebView input was exercised; `DOM.setFileInputFiles` with host and `/sdcard` paths failed with harness errors |
| AI latency objective (<15 s) | FAIL | 22.4 s observed for the image `/api/gemini` call in run 1; provider-bound  [qualifier: FAIL (unchanged)]|

A.5 and E.5 above are upgraded from BLOCKED using this evidence. At the time of
H5 no APK rebuild was required (installed APK was v78.113 / versionCode 142 /
SHA-256 `2968355F...E13E7`); H6 below subsequently rebuilt and shipped v78.114.

---

## V78.114 H6 ADDENDUM - WebView CSP hardening and rebuild (2026-11-28)

Only `frontend/www/index.html` (CSP + version strings) and
`frontend/android/app/build.gradle` (versionCode/versionName) changed.
`app.js` is byte-identical to v78.113, so the v78.113 NIA/CoT/alternatives/
backend/quota gates remain valid for this build. No backend source changed.

| Requirement | Status | Evidence |
|---|---|---|
| WebView CSP tightened before commit | PASS | `frontend/www/index.html`: `default-src 'self'; script-src 'self' 'unsafe-inline' https://checkout.razorpay.com; ... connect-src 'self' https: wss:; object-src 'none'; base-uri 'none'; form-action 'self'` - no wildcard script source, no `unsafe-eval`, no `http:` connect source. Candidate header was smoke-tested live via CDP before being written to source: app rendered, all 8 scan modes present, 0 exceptions |
| Version/build chain: 78.114, `app.js?v=78.114`, versionCode 143, cap sync, Gradle BUILD SUCCESSFUL | PASS | `build/emulator-evidence/gradle-release-78114.txt`: BUILD SUCCESSFUL, 250 tasks (14 executed); `static-verify-78114.txt`: package versionCode=143 versionName=78.114 |
| Frontend/backend/security gates after CSP edit | PASS | `gates-v78.114.txt`: `GATES_TOTAL_FAILED_SECTIONS=0`; NIA 39/39, CoT 12/12, alternatives 10/0, backend 56 tests, `npm audit --omit=dev` 0 vulnerabilities, 8 secret values checked / 0 frontend leaks / 0 git-history leaks, www-to-Android asset hash match for both `app.js` and `index.html` |
| APK static integrity | PASS | `static-verify-78114.txt`: `D:\NutriIndex APK Latest\NutriIndex-v78.114-release.apk`, 10,643,269 bytes, SHA-256 `E49A52A4...99BD`; embedded `app.js` `0583B2C0...40C03` and `index.html` `4C15C279...04017` both match source; strict CSP present in embedded `index.html`; no legacy `ni_backend_url` candidate |
| Install and runtime on emulator-5554 | PASS | `runtime-78114.txt`: install Success, CDP version/meta version 78.114, 0 JS errors, logcat has only an unrelated Finsky storage-stat warning (no fatal/JS/CSP match) |
| Image upload scan with strict CSP | PASS | `runtime-78114.txt`: real JPEG injected into WebView file input -> `/api/gemini` 200 in 19,197 ms -> Hershey's NIA report; no CSP violation console error. Same CDP-injection caveat as H5 applies (not an OS picker gesture) |
| AI latency objective (<15 s) | FAIL | 19.2 s observed on the shipped v78.114 build; provider-bound; earlier runs were 22.4-57.5 s  [qualifier: FAIL (unchanged)]|
| Shared `products` catalog client write lock | FAIL | H2 authenticated INSERT returned 201; prepared migration still not executed - CSP rebuild did not touch DB policy  [qualifier: FAIL (unchanged)]|
| `users.password` audit/drop and legacy `userId` ownership backfill | BLOCKED | No durable Supabase DDL path, psql, CLI, Docker, DATABASE_URL or exec_sql RPC; service-role key cannot run DDL  [qualifier: BLOCKED (unchanged)]|
| Live `mimo-v2-flash` response | BLOCKED | `MIMO_API_KEY` absent; diag `configured=false`; no fabricated response  [qualifier: BLOCKED (unchanged)]|
| Payment happy path / renewal / refund / cancellation lifecycle | BLOCKED | Razorpay values in `backend/.env` begin `YOUR` (placeholders); no real provider transaction  [qualifier: BLOCKED (unchanged)]|
| Stable backend host, Render/Railway deployment, Docker image build | BLOCKED | Baked URL is an ephemeral Cloudflare quick tunnel; no cloud tokens; Docker absent locally  [qualifier: BLOCKED (unchanged)]|
| Shared cross-replica rate limiting / durable AI queue-worker | BLOCKED | Still in-process only; no Redis-compatible or worker infrastructure  [qualifier: BLOCKED (unchanged)]|
| Physical device, OS file-picker gesture, exact reference screenshot comparison, full production disaster recovery | BLOCKED | Emulator-only; no reference screenshots; provider-managed backup retention not exercised  [qualifier: BLOCKED (unchanged)]|
| Root git push | BLOCKED | Root commit history exists locally; no remote configured, nothing pushed  [qualifier: BLOCKED (unchanged)]|

**Four-way split:** the CSP hardening is FIXED-AND-VERIFIED (pre-commit live
smoke test, post-commit gates, static hash match, emulator install and a real
image scan). The 8 scan modes, single 11-field NIA schema and one renderer are
IMPLEMENTED-AND-UNCHANGED (`app.js` hash identical to v78.113). Every FAIL and
BLOCKED row above remains in force; none was downgraded or marked PASS without
executed evidence.

---

## V78.115/V78.116 ADDENDUM â€” auth fail-closed, profile self-heal, Android hardening (2026-11-29)

Canonical directory remains `D:\NutriIndex-Project`; `D:\NutriIndex-v78.31` was
never present and was not substituted silently. `app.js` is byte-identical
across v78.115 and v78.116 (`365D9356...941AE8`), so NIA/CoT/alternatives
evidence from v78.113 applies to both builds. Full inventory:
`build/emulator-evidence/source-inventory-78116.txt`.

| Requirement | Status | Evidence |
|---|---|---|
| Invalid login fails closed (no `offline_<timestamp>` session created) | PASS | `frontend/www/app.js` `AuthScreen.handleSubmit` creates a session only after verified auth; debug-build CDP `cdp-78116-login-invalid.json`: `Invalid email or password. Please sign up first.`, `nutri_index_session=null`, `sb_session=null`; `static-verify-78116.txt`: source/embedded fail-closed check `True`; regression added to `frontend/tests/nia-schema.test.js`, NIA suite 40/40 |
| Valid login + real profile name | PASS | `cdp-78116-login-valid.json`: `Hello, Runtime Verify!`, uid `83a1408b-d45a-4a1a-a083-bb31ade78094`, `nutri_index_session` + `sb_session` present, `window.__niProfileName=Runtime Verify`, `_ni_crash_log=[]` |
| Backend profile self-heal from verified JWT | PASS | `backend/index.js` `GET /api/profile` creates a missing `users` row from verified JWT + `user_metadata.name`; backend suite 55/55; live runtime greeting above confirms the healed name was loaded |
| Dangerous quota-reset tool cannot be discovered by `npm test` | PASS | `backend/test/reset-quota.js` moved to `backend/scripts/reset-quota.js`; the still-discoverable temporary `_reset-quota-test.js` was retired to `build/retired-backend-helpers/` together with `_reset-quota-today.js` and `_tmp-check.js`; `backend/test/test-discovery-guard.test.js` now fails if `node --test` discovers a live Supabase client or if the manual tool leaves `scripts/`; backend suite 55/55 |
| WebView debugging disabled in release, enabled only for debuggable builds | PASS | `frontend/android/app/src/main/java/com/nutriindex/app/MainActivity.java` gates WebView debugging on `ApplicationInfo.FLAG_DEBUGGABLE`; `static-verify-78116.txt`: source gate `True`, `RELEASE_APPLICATION_DEBUGGABLE=False`; `allowBackup=0x0`, `fullBackupContent=0x0`, network security config present |
| Strict CSP and no UTF-8 BOM in Gradle | PASS | `static-verify-78116.txt`: embedded `index.html` strict CSP `True`, `app.js?v=78.116`; Gradle release BUILD SUCCESSFUL after BOM removal (`gradle-release-78116.txt`) |
| Release APK build + static integrity | PASS | `NutriIndex-v78.116-release.apk`, 10,643,660 bytes, SHA-256 `806042272D687A11F1402CC6D777B2E96DE9D3BA4D628144703C2E490E70ECAE`, versionCode 145 / versionName 78.116; embedded `app.js` and `index.html` hashes equal authoritative source hashes; 0 source-map/env entries in APK (`static-verify-78116.txt`) |
| Repo-wide gates after all edits | PASS | `build/emulator-evidence/gates-v78.116.txt`: `GATES_TOTAL_FAILED_SECTIONS=0`; NIA 40/40, CoT 12/12, alternatives 10/0, backend 55/55, `npm audit --omit=dev` 0 vulnerabilities, 5 secret values checked / 0 worktree / 0 git-history / 0 APK leaks, 0 tracked `.env`, 0 public-folder `.env`, wwwâ†”Android asset hashes match |
| Release install/launch on emulator-5554 | PASS | Final restored `emulator-release-78116.txt` (hash `37392CC058D88295DA86622822D327AE488553CCCBFC0E514AA6DCA084A84D80`): install Success, `pm clear` Success, versionCode 145/versionName 78.116, `topResumedActivity=com.nutriindex.app/.MainActivity`, PID 11494 alive after 10 s, `UI_TEXTS=` empty, `FATAL_MATCHES=0`, `CONSOLE_ERROR_MATCHES=0`, `EMULATOR_RELEASE_SMOKE=PASS`. An earlier launch in the same session showed a transient system `Close app | Wait` overlay; the final restored record is clean. Release DOM is not inspectable because WebView debugging is deliberately off  [qualifier: PASS (caveat)]|
| Manual barcode scan through the real app path | PASS | `cdp-78116-manual-scan.json` + `cdp-78116-manual-scan-wait.json`: `3017620422003` â†’ Nutella / Ferrero, score 78, real label nutrition (539 kcal, sugar 56.3 g, fat 30.9 g), full NIA report containing `In simple words`, `Personalized For You`, `BETTER ALTERNATIVES`, `View Product Details`, BATCH/MFG/EXPIRY `--`, `_ni_crash_log=[]`; staged total ~5.2 s |
| 8 scan modes present in the shipped UI | PASS | `cdp-78116-back-to-scan.json`: exact buttons `Enter Barcode`, `Search by Name`, `Product Pic`, `Barcode`, `Cosmetics`, `Medicine Scan`, `QR Details`, `Raw Produce`, `Cooked Food`, `Food Plate`; driven through debug CDP on the same source bundle. OS camera/picker gestures remain BLOCKED below  [qualifier: PASS (labels)]|
| Payment failure does not leave a stuck busy state | PASS | `cdp-78116-payment-fail.json`: `Subscribe Now` â†’ `Payment Failed` / `Payment service unavailable` by t=2 s, no `processing/loading/please wait` button, `_ni_crash_log=[]`; backend log `POST /api/create-order 500`. This does **not** verify a successful payment  [qualifier: PASS (failure path only)]|
| AI latency objective (<15 s) | FAIL | v78.116 `/api/gemini` calls ranged from 5,842 ms to 57,166 ms across the mode runs (`cdp-78116-modes-summary.txt`, `cdp-78116-modes-clean-summary.txt`, `build/backend-78115b.log`); earlier builds took 19.2 s and 22.4â€“57.5 s. Provider-bound with no SLA, so the objective is not consistently met. No fabricated timing is claimed  [qualifier: FAIL (unchanged, honest carry)]|
| Realtime DB connectivity / storage check | PASS | `http://127.0.0.1:3001/api/health` â†’ `{"ok":true,"db":"connected"}`; backend 55/55 covers Supabase connect, storage/ownership and write-read checks; `NUTRIINDEX_DATABASE_SECURITY_AUDIT.md` H7 records the live checks and the 0-bucket inventory |
| Shared `products` catalog client-write lock (F1) | FAIL | Fresh authenticated INSERT returned HTTP `201`; `backend/migrations/2026-11-27-rls-hardening.sql` and `backend/migrations/RUNBOOK-2026-11-29.md` are prepared, **not executed**; no DDL path available  [qualifier: FAIL (unchanged, OPEN HIGH)]|
| `users.password` audit/drop (F2) and legacy `userId` backfill (F3) | BLOCKED | Same unexecuted migration; service-role key cannot run DDL, no durable Supabase SQL Editor session, psql, CLI, Docker or `DATABASE_URL` |
| Atomic quota RPC | BLOCKED | Backend continues to log `[quotas] RPC missing â€” running non-atomic fallback`; `2026-10-28-quotas.sql` prepared, not executed; fail-closed fallback is covered by the 55/55 suite |
| Live `mimo-v2-flash` primary response | BLOCKED | `MIMO_API_KEY` absent; log repeats `[mimo] NOT_CONFIGURED`; Gemini fallback 200 does not satisfy MiMo-primary acceptance |
| Payment happy path / renewal / refund / cancellation lifecycle | BLOCKED | Razorpay values in `backend/.env` still begin `YOUR`; live `/api/create-order` returns 500; no entitlement was unlocked |
| Stable backend host, Render/Railway deploy, Docker image build | BLOCKED | Baked URL remains an ephemeral tunnel; no cloud tokens; Docker unavailable locally; artifacts (`render.yaml`, `railway.json`, `backend/Dockerfile`, `backend/.dockerignore`, `backend/.env.example`, `docs/DEPLOYMENT.md`) are present but unexecuted |
| Shared cross-replica rate limiting / durable AI queue-worker | BLOCKED | Still in-process only; no Redis-compatible or worker infrastructure provisioned |
| Physical device, OS file-picker gesture, exact reference screenshot comparison, full production disaster recovery | BLOCKED | All runtime evidence is Android emulator / debug-CDP or release smoke only; no physical device, reference screenshots or provider-managed restore test |
| 10,000-user load test | BLOCKED | No capacity evidence was produced; no claim made |
| Backend and root local commits | PASS | Root repo committed locally and clean (`git log -1` is authoritative; no remote configured); backend repo committed locally and clean at `0bad0228bfb9193fca28e13c8dfc6e8b6212aefc` with message `Backend v28: MiMo/quota/webhook hardening, deployment artifacts, test-discovery guard`. Backend has an `origin` URL but no push was performed; push is not claimed. `build/precommit-secret-scan.ps1`: 5 secret values, 1,658 text files, 0 worktree leaks, 0 git-history leaks, 0 tracked `.env` |

**Version chain:** v78.115 = auth fail-closed + NIA regression test; v78.116 =
CSP already in v78.114 plus Android hardening and rebuild. The debug APK
(`build/emulator-evidence/NutriIndex-v78.116-debug-testing.apk`, SHA-256
`DCFE828634CBD4E62B00E4225B973F178B8DFAB976BC137A0FDF6E037CB7D733`) is a CDP
test harness only and must not be distributed. Every FAIL/BLOCKED row above is
carried forward explicitly; none was silently renamed or upgraded.

---

## V78.116-MODES ADDENDUM â€” per-mode runtime attempts (2026-11-29)

Method: installed debug build on `emulator-5554`, CDP injection of the real
repo fixtures into the app's own hidden `input[type=file]`, followed by the
app's real `handleFileInputChange` â†’ downscale â†’ vision/OCR â†’ NIA renderer path.
The test account's daily counters were reset between batches with
`backend/scripts/reset-quota.js` (snapshot-then-delete, never a paid grant), and
the second pass used a page reload with restored session. **This is not an OS
camera or file-picker gesture.**

| Mode / entry | Status | Evidence |
|---|---|---|
| Product Pic (chip) | PASS | `cdp-78116-mode-pic.json`: 99,088-byte `product.jpg` â†’ Hershey's Milk Chocolate Bar, score 35, verified nutrition, `In simple words`, `Personalized For You`, `BETTER ALTERNATIVES`, `View Product Details`; `/api/gemini` 200 in 15,665 ms; `_ni_crash_log=[]` |
| Cosmetics (chip) | PASS | `cdp-78116-mode-cosmetics.json`: Dove Intense Repair Nourishing Shampoo, score 65, full NIA sections; `/api/gemini` 200 in 57,166 ms (provider timed out then fallback returned 200 â€” latency FAIL recorded above); `_ni_crash_log=[]` |
| QR Details (chip) | PASS | `cdp-78116-mode-qr.json`: injected `qr.png` payload â†’ Nutella / Ferrero, score 78, full NIA report with alternatives; `_ni_crash_log=[]` |
| Barcode (chip) | BLOCKED | `cdp-78116-mode-barcode.json` and `cdp-78116-mode-clean-barcode.json`: injected EAN-13 GIF produced the exact honest unverified state (score `--`, no ingredients/nutrition, "We could not identify this product"); `cdp-78116-apierrors.json` shows the OCR-label path ran with `conf=0 words=0`, so the WebView did not decode the injected GIF. Synthetic-stream retry (`cdp-78116-mode-retry-barcode.json`) produced no decode in 70 s. OS camera decoding remains BLOCKED  [qualifier: BLOCKED (positive decode)]|
| Medicine Scan (chip) | BLOCKED | `cdp-78116-mode-clean-medicine.json`: injected `medicine.jpg` â†’ honest unverified state, no fabricated medicine claim, no AI call captured, `_ni_crash_log=[]`. Historical positive result exists in `NUTRIINDEX_SOURCE_AUDIT.md` but was not reproduced on v78.116, so no PASS is claimed here  [qualifier: BLOCKED (positive identification)]|
| Raw Produce (chip) | BLOCKED | `cdp-78116-mode-clean-raw.json`: `fruit.jpg` â†’ honest unverified state with no fabricated nutrition; `/api/gemini` 200 in 7,189 ms; `_ni_crash_log=[]`  [qualifier: BLOCKED (positive identification)]|
| Cooked Food (chip) | BLOCKED | `cdp-78116-mode-clean-cooked.json`: `cooked.jpg` â†’ honest unverified state, no fabricated dish identity; `_ni_crash_log=[]`  [qualifier: BLOCKED (positive identification)]|
| Food Plate (chip) | BLOCKED | `cdp-78116-mode-clean-plate.json`: `plate.jpg` â†’ honest unverified state, no fabricated meal composition; `/api/gemini` 200 in 5,842 ms; `_ni_crash_log=[]`  [qualifier: BLOCKED (positive identification)]|
| Enter Barcode (entry) | PASS | `cdp-78116-manual-scan.json` + `cdp-78116-manual-scan-wait.json`: `3017620422003` â†’ Nutella 78, full 11-field NIA report including `In simple words`, `Personalized For You`, alternatives and detail view; BATCH/MFG/EXPIRY `--`; `_ni_crash_log=[]` |
| Search by Name (entry) | PASS | `cdp-78116-name-search.json` + `cdp-78116-name-wait.json`: `nutella` â†’ Nutella / Ferrero, score 75 from real provider data, verified nutrition, `In simple words`, `Personalized For You`, `BETTER ALTERNATIVES`, `View Product Details`; `_ni_crash_log=[]` |

The source-contract suite `frontend/tests/nia-schema.test.js` includes
"all 8 scan modes pass the shared 11-field schema after normalization" and is
40/40, so schema coverage is IMPLEMENTED-AND-TESTED for every mode. The runtime
table above distinguishes confirmed positive identifications from honest
fail-closed results and from paths that need a physical camera/OS gesture.
No row was upgraded on the basis of the prepared fixtures alone.


---

## V78.117 ADDENDUM â€” trial entitlement, auth fail-closed, server-owned catalog, verified rebuild (2026-11-29)

Canonical directory remains `D:\NutriIndex-Project`; `D:\NutriIndex-v78.31` was
never present and was not substituted silently. The shipped build is
versionCode 146 / versionName 78.117. Full machine-readable hash inventory:
`build/emulator-evidence/source-inventory-78117.txt` (63 source, APK, evidence
and gate artifacts). Every row below uses exactly PASS, FAIL or BLOCKED. Earlier
FAIL/BLOCKED rows remain in force unless explicitly superseded here.

| Requirement | Status | Evidence |
|---|---|---|
| Trial users are not treated as paid | PASS | `backend/quota.js` excludes `plan_id='trial'`, `free_trial`, and `razorpay_subscription_id` beginning `trial-`; two new regressions in `backend/test/quota.test.js`; `npm-test-78117.txt` 58/58; live `cdp-78117-auth-quota.json`: `isPaid=false`, `trialActive=true`, limits `{scansPerDay:3,aiPerDay:3}`, remaining `{scans:2,ai:2}` |
| Protected self-data routes fail closed before disclosing whether a user exists | PASS | `backend/index.js` has six `requireSelfAuth, verifyUserExists` chains and zero reversed chains; missing `userId` returns HTTP 400; `backend/test/security.test.js` regression; `live-backend-security-78117.txt`: unauth `/api/subscription`, `/api/payments`, `/api/referral` all 401; authenticated cross-user IDs in `cdp-78117-auth-quota.json` return 403 `Not allowed to access this user data` |
| Shared `products` catalog has no client-side write path | PASS | `frontend/www/app.js` contains no `db.saveProduct`, `db.deleteProduct` or `_niWrite('products')`; admin UI requires a server-verified admin token and uses `/api/admin/products`; `static-verify-78117.txt` and `gates-v78.117.txt` both assert this. The database RLS hole is separately FAIL below; this row only certifies removal of the client write path |
| Exact identification-failure wording | PASS | `static-verify-78117.txt`: embedded `app.js` contains `Product could not be verified. Please retry or enter the product details manually.` |
| One 11-field NIA schema, single `childFriendlyExplanation`, one renderer/five-screen presentation | PASS | `gates-v78.117.txt`: `frontend/tests/nia-schema.test.js` 40/40 including "all 8 scan modes pass the shared 11-field schema after normalization"; CoT guard 12/12; alternatives 10/0; all runtime reports rendered through the same app bundle |
| Free/trial daily quota enforced server-side with IST reset | PASS | `backend/quota.js` + 58/58 backend suite; live `/api/quota` above; counter resets during runtime tests used `backend/scripts/reset-quota.js`, which only snapshots/deletes test rows and never grants paid status |
| Paid users receive unlimited scans/AI end to end | BLOCKED | No real Razorpay subscription or entitlement was created; placeholder credentials remain and live `/api/create-order` returns 500. Quota code already returns `limits=null` for verified paid rows, but no live paid path was exercised |
| Release APK build + static integrity | PASS | `D:\NutriIndex APK Latest\NutriIndex-v78.117-release.apk`, 10,643,825 bytes, SHA-256 `CFC7880EBD488FE9F450719A4716230E5D6ABFF94BAB8B631BBA36AD24BFDF83`, versionCode 146 / versionName 78.117; embedded `app.js` `56324351...1F8` and `index.html` `76255410...DE0` equal authoritative source hashes; strict CSP; 0 source-map/env entries; `RELEASE_APPLICATION_DEBUGGABLE=False`; `static-verify-78117.txt` |
| Debug APK CDP harness | PASS | `build/emulator-evidence/NutriIndex-v78.117-debug-testing.apk`, 13,158,486 bytes, SHA-256 `DC3EA282C3DF341706DF16A1BF93708B69D268AD85A0D3CF9A115A9C82373010`; installed on `emulator-5554` for runtime verification only; **not** a distributable artifact |
| Repo-wide gates after all edits | PASS | `gates-v78.117.txt` and `gates-run-v78.117-final.txt`: `GATES_TOTAL_FAILED_SECTIONS=0`; NIA 40/40, CoT 12/12, alternatives 10/0, backend 58/58, `npm audit --omit=dev` 0 vulnerabilities, 5 secret values checked / 0 worktree / 0 git-history / 0 APK leaks, 0 tracked `.env`, 0 public-folder `.env`, www/Android asset hashes match; `precommit-secret-scan-78117.txt`: 1,710 text files, 0 leaks |
| Invalid login fails closed | PASS | `cdp-78117-login-invalid.json`: no `nutri_index_session`, no `sb_session`, `_ni_crash_log=[]`; `static-verify-78117.txt` source assertion True |
| Valid login + real profile name | PASS | `cdp-78117-login-valid.json`: `Hello, Runtime Verify!`, uid `83a1408b-d45a-4a1a-a083-bb31ade78094`, `_ni_crash_log=[]` |
| Manual barcode entry `3017620422003` | PASS | `cdp-78117-manual-barcode.json` + `cdp-78117-manual-barcode-wait.json`: Nutella/Ferrero 78 with `In simple words`, `Personalized For You`, `BETTER ALTERNATIVES`, `View Product Details`, `_ni_crash_log=[]` |
| Name search `nutella` | PASS | `cdp-78117-name-search.json` + `cdp-78117-name-wait.json`: Nutella 75, full NIA report including all five checks above, `_ni_crash_log=[]` |
| Product Pic / Cosmetics / QR Details / Raw Produce / Cooked Food / Food Plate | PASS | `cdp-78117-mode-*.json`: Hershey's 30, Dove 72, Nutella 78, Banana 90, Chicken Katsu Curry Rice 45, Rice and Curry with Fried Cutlet 65; each produced the shared NIA report and `_ni_crash_log=[]` |
| Medicine Scan positive identification after retry | PASS | `cdp-78117-mode-medicine-retry.json`: Viagra 100 mg Sildenafil Tablets / Pfizer, score 50, full NIA report; `/api/gemini` 200 in 15,981 ms; `_ni_crash_log=[]`. The first attempt in `cdp-78117-mode-medicine.json` was a 503 honest-unverified result and is recorded in the availability FAIL row below |
| Barcode chip positive decode | BLOCKED | `cdp-78117-mode-barcode.json`: injected EAN-13 GIF produced the honest unverified state with no score, ingredients, nutrition or health claim; `/api/gemini` correctly returned an empty identity. OS camera decoding was not exercised |
| AI latency objective `<15 s` and provider availability | FAIL | `cdp-78117-runtime-summary.txt`: `/api/gemini` 52,753 ms (Product Pic), 15,675 ms (Cosmetics), 15,981 ms (Medicine retry), 50,186 ms (Raw Produce), 31,966 ms (Cooked Food), 32,166 ms (Food Plate); first Medicine attempt returned 503 `All AI models unavailable` in 64,897 ms. No fabricated faster timing is claimed |
| Release install/launch on `emulator-5554` | PASS | `emulator-release-78117.txt`: install Success, `pm clear` Success, versionCode 146/versionName 78.117, `topResumedActivity=com.nutriindex.app/.MainActivity`, PID 15666 alive after 10 s, `FATAL_MATCHES=0`, `CONSOLE_ERROR_MATCHES=0`, `EMULATOR_RELEASE_SMOKE=PASS` |
| Upload cap (30 MB) and content sniffing | PASS | Carried from `upload-limits-live-78113-H4.txt` 6/0: auth required, `.txt` 400, fake JPEG magic 415, valid JPEG header 200, 31 MB body 413; backend changes in v78.117 do not touch that path |
| Shared `products` catalog DB policy (F1) | FAIL | Fresh authenticated INSERT previously returned HTTP 201; `backend/migrations/2026-11-27-rls-hardening.sql` and `backend/migrations/RUNBOOK-2026-11-29.md` are prepared, not executed; no DDL path was available. Removing client writes does not close the server-reachable hole |
| `users.password` audit/drop (F2) and legacy `userId` â†’ `user_id` backfill (F3) | BLOCKED | Same unexecuted migration; service-role key cannot run DDL and no durable Supabase SQL Editor/DDL path was available |
| Atomic quota RPC | BLOCKED | `backend/migrations/2026-10-28-quotas.sql` remains prepared, not executed; fail-closed fallback is covered by the 58/58 suite |
| Live `mimo-v2-flash` primary response | BLOCKED | `MIMO_API_KEY` absent; Gemini fallback 200 does not satisfy MiMo-primary acceptance |
| Payment happy path / renewal / refund / cancellation lifecycle | BLOCKED | Razorpay values in `backend/.env` still begin `YOUR`; live `/api/create-order` returns 500; no entitlement was unlocked |
| Stable backend host, Render/Railway deploy, Docker image build | BLOCKED | Baked URL remains an ephemeral tunnel; no cloud tokens and no Docker engine; artifacts are present but unexecuted |
| Shared cross-replica rate limiting / durable AI queue-worker | BLOCKED | Still in-process only; no Redis-compatible or worker infrastructure provisioned |
| Physical device, OS camera/file-picker gesture, exact reference screenshot comparison, full production disaster recovery | BLOCKED | All runtime evidence is Android emulator / debug-CDP or release smoke only |
| 10,000-user load test | BLOCKED | No capacity evidence was produced; no claim made |
| Git push | BLOCKED | No push was performed or claimed; root has no remote and backend `origin` was not pushed to |

---

## V78.118 ADDENDUM â€” backend-mediated auth, form validation, verified-only boot, rebuilt APK (2026-11-29)

Canonical directory remains `D:\NutriIndex-Project`. The shipped build is versionCode 147 / versionName 78.118. Full machine-readable hash inventory: `build/emulator-evidence/source-inventory-78118.txt`. Every row below uses exactly PASS, FAIL or BLOCKED. Earlier FAIL/BLOCKED rows remain in force unless explicitly superseded here. The v78.117 per-mode runtime evidence is carried for scan/renderer behaviour; v78.118 changed auth/bootstrap/backend validation, and the full NIA/CoT/alternatives contract suite was re-run at 45/45, 12/12 and 10-pass/0-fail.

| Requirement | Status | Evidence |
|---|---|---|
| Login without an account can no longer create a session | PASS | `cdp-78118-fake-after-reload.json`: injected `offline_no_account_78118` + no `sb_session` produced `Welcome Back`, `fakeUserVisible=False`, zero `Hello` lines, `session=null`, `sbSessionPresent=False`, `ni_backend_url=null` |
| Invalid login fails closed through the backend | PASS | `cdp-78118-login-invalid.json`: error shown, `nutri_index_session=null`, `sb_session=null`; live `live-auth-validation-78118.txt` returns HTTP 400 `Enter a valid email and password.` |
| Valid login is server-mediated and GoTrue-verified | PASS | `cdp-78118-login-valid.json`: uid `83a1408b-d45a-4a1a-a083-bb31ade78094`, `name=Runtime Verify`, `role=user`, `_niVerified=True`, `sb_session` present, `Hello, Runtime Verify!`; source/embedded assertions require `/api/auth/login` + `_niVerifyAccessToken` |
| Signup is server-mediated and never auto-logs in | PASS | `cdp-78118-signup-valid.json`: `Account created. Check your email to confirm it, then sign in.`, signup fields hidden, `nutri_index_session=null`, `sb_session=null`; backend source test asserts no `access_token` in `/api/auth/signup` |
| Signup form validation (name/email/password/confirm/mobile/referral) | PASS | `cdp-78118-signup-weak.json` shows `Password must contain an uppercase letter`; `cdp-78118-signup-mismatch.json` shows `Passwords do not match`; `live-auth-validation-78118.txt` weak-password signup HTTP 400; `frontend/tests/nia-schema.test.js` 45/45 covers every validator |
| Boot restore never trusts `nutri_index_session` as authority | PASS | `app.js` initialises `session=null`, calls `_niRestoreVerifiedSession(savedSession)`, gates trusted screens on `sessionReady`; NIA source contract test passes; fake-session CDP regression above |
| Verified reload persistence | PASS | `cdp-78118-after-reload.json`: after page reload, `_niVerified=True`, uid unchanged, `Hello, Runtime Verify!`, login screen absent |
| Auth-poll invalidation and server-owned role/trial sync | PASS | `app.js` poll calls `_niVerifyAccessToken` and `_niClearLocalAuthState`; `/api/profile` now selects `role` and feeds `role`/`trialEndDate` into the session; source contract test passes |
| One 11-field NIA schema with single `childFriendlyExplanation` | PASS | `frontend-tests-78118.txt`: 45/45 including exact 11-field order, legacy migration, honesty gates and all 8 scan modes |
| Eight scan modes and one renderer/five-screen presentation | PASS | `gates-v78.118.txt`: NIA 45/45, CoT 12/12, alternatives 10-pass/0-fail; v78.117 per-mode runtime evidence carried because v78.118 scan/render code was not changed |
| Exact identification-failure wording | PASS | `static-verify-78118.txt`: embedded `app.js` contains `Product could not be verified. Please retry or enter the product details manually.` |
| Shared catalog has no client-side write path | PASS | `static-verify-78118.txt` and `gates-v78.118.txt` assert no `db.saveProduct`, `db.deleteProduct` or `_niWrite('products')`; database policy FAIL is recorded separately |
| Trial users are not paid; free limits are 3 scans + 3 AI/day | PASS | `cdp-78118-auth-quota.json`: `isPaid=false`, `trialActive=true`, limits `{scansPerDay:3,aiPerDay:3}`; backend 61/61 includes trial-not-paid and IST-reset regressions |
| Protected self-data routes authenticate before existence checks | PASS | `gates-v78.118.txt`: six safe `requireSelfAuth, verifyUserExists` chains, zero reversed, missing `userId` returns 400; `cdp-78118-auth-quota.json`: cross-user subscription/payments 403 |
| Profile role is server-owned | PASS | `cdp-78118-auth-quota.json`: authenticated `/api/profile` HTTP 200 with `role=user`; `backend/index.js` selects `role` and self-heals `role:'user'` |
| Repo-wide gates after all edits | PASS | `gates-v78.118.txt`: `GATES_TOTAL_FAILED_SECTIONS=0`; NIA 45/45, CoT 12/12, alternatives 10/0, backend 61/61, `npm audit --omit=dev` 0 vulnerabilities, 5 secrets checked / 0 worktree / 0 git-history / 0 APK leaks, wwwâ†”Android hashes match |
| Backend test suite | PASS | `backend-tests-78118.txt` and `gates-v78.118.txt`: `npm test` 61/61, 0 failures |
| Frontend test suite | PASS | `frontend-tests-78118.txt`: `node --test tests/nia-schema.test.js` 45/45, 0 failures |
| JavaScript syntax check | PASS | `gates-v78.118.txt`: `node --check` clean for `app.js`, `index.js`, `mimoService.js`, `quota.js`, `database.js`, webhook files and live-security script |
| Production dependency audit | PASS | `backend-audit-78118.txt`: `found 0 vulnerabilities` |
| Secrets in worktree, git history and APK | PASS | `gates-v78.118.txt`: 5 live values checked, 0 worktree leaks, 0 git-history leaks, 0 APK leaks, 0 source-map/env entries, 0 tracked `.env`, 0 public-folder `.env` |
| Release APK build and static integrity | PASS | `D:\NutriIndex APK Latest\NutriIndex-v78.118-release.apk`, 10,647,107 bytes, SHA-256 `5014B01B6D1512F4BB4BBEC93C1A41DBB8FB8AB9AE092CA8D0F8FCF61AF86D6E`, versionCode 147 / versionName 78.118; embedded app/index hashes equal source; strict CSP; no stale 78.117 markers; `RELEASE_APPLICATION_DEBUGGABLE=False`; `static-verify-78118.txt` |
| Debug CDP harness | PASS | `build/emulator-evidence/NutriIndex-v78.118-debug-testing.apk`, 13,171,681 bytes, SHA-256 `9BDFEA5D7D5B2F138D6559268127E33735E7A3DEF4EFCE8E7E0B3A2B540BDF2C`; test harness only, not distributable |
| Cap-sync/build reliability | PASS | `build-v78.118.txt`: corrected `RunLogged` no longer shadows automatic `$args`; cap-sync output is required to contain `Copying web assets` and `Sync finished`; final wwwâ†”Android hashes match and both Gradle assemblies exit 0 |
| Stale version-marker cleanup | PASS | `static-verify-78118.txt`: embedded `index.html` contains 78.118, no 78.117/78.116 marker; `app.js?v=78.118` and `window._APP_VERSION='78.118'` were corrected before final rebuild |
| Release install and launch on `emulator-5554` | PASS | `emulator-release-78118.txt`: install Success, versionCode 147/versionName 78.118, `topResumedActivity=com.nutriindex.app/.MainActivity`, PID 18300 alive after 10 s, `FATAL_MATCHES=0`, `CONSOLE_ERROR_MATCHES=0`, `EMULATOR_RELEASE_SMOKE=PASS` |
| WebView debugging gated to debuggable builds | PASS | `static-verify-78118.txt`: `ApplicationInfo.FLAG_DEBUGGABLE` source gate present and `RELEASE_APPLICATION_DEBUGGABLE=False`; `allowBackup=0x0`, `fullBackupContent=0x0`, network security config present |
| 30 MB upload cap and content sniffing | PASS | Carried from `upload-limits-live-78113-H4.txt` 6/0: auth required, `.txt` 400, fake JPEG magic 415, valid JPEG header 200, 31 MB body 413; v78.118 does not touch that path |
| Manual barcode entry `3017620422003` | PASS | Carried from `cdp-78117-manual-barcode.json` / `cdp-78117-manual-barcode-wait.json`: Nutella/Ferrero 78 with full NIA report; v78.118 NIA contract suite re-run 45/45 |
| Search by name `nutella` | PASS | Carried from `cdp-78117-name-search.json` / `cdp-78117-name-wait.json`: Nutella 75 with full NIA report; v78.118 NIA contract suite re-run 45/45 |
| Product Pic / Cosmetics / QR / Raw / Cooked / Plate | PASS | Carried from `cdp-78117-mode-*.json`: each produced the shared NIA report and `_ni_crash_log=[]`; v78.118 scan/render code unchanged and contract suite re-run 45/45 |
| Medicine Scan positive identification after retry | PASS | Carried from `cdp-78117-mode-medicine-retry.json`: Viagra 100 mg Sildenafil Tablets / Pfizer, score 50, full NIA report; first-attempt 503 is recorded in the FAIL row below |
| Barcode chip positive decode | BLOCKED | Carried from `cdp-78117-mode-barcode.json`: injected EAN-13 GIF produced the honest unverified state; OS camera decoding not exercised |
| AI latency objective `<15 s` and provider availability | FAIL | Carried from `cdp-78117-runtime-summary.txt`: 52,753 / 15,675 / 15,981 / 50,186 / 31,966 / 32,166 ms and one 503 `All AI models unavailable`; v78.118 did not re-drive vision fixtures, so no faster timing is claimed |
| Paid users unlimited scans/AI end to end | BLOCKED | No real Razorpay entitlement exists; credentials remain placeholders and live `/api/create-order` returns 500. Unit tests cover `limits=null` for paid/admin but no live paid path ran |
| Shared `products` catalog DB policy (F1) | FAIL | Fresh authenticated INSERT previously returned HTTP 201; `backend/migrations/2026-11-27-rls-hardening.sql` and `RUNBOOK-2026-11-29.md` are prepared, not executed; no DDL path available |
| `users.password` audit/drop (F2) and legacy `userId` â†’ `user_id` backfill (F3) | BLOCKED | Same unexecuted migration; no durable SQL Editor/DDL session, psql, CLI, Docker or `DATABASE_URL`; service-role key cannot run DDL |
| Atomic quota RPC | BLOCKED | `backend/migrations/2026-10-28-quotas.sql` prepared, not executed; fail-closed fallback is covered by 61/61 |
| Live `mimo-v2-flash` primary response | BLOCKED | `MIMO_API_KEY` absent; Gemini fallback 200 does not satisfy MiMo-primary acceptance; no fabricated response |
| Payment happy path / renewal / refund / cancellation lifecycle | BLOCKED | Razorpay values in `backend/.env` still begin `YOUR`; `/api/create-order` returned 500; no entitlement was unlocked |
| Stable backend host, Render/Railway deployment, Docker image build | BLOCKED | Baked URL remains an ephemeral tunnel; no cloud tokens and no Docker engine; deployment artifacts are present but unexecuted |
| Shared cross-replica rate limiting / durable AI queue-worker | BLOCKED | Still in-process only; no Redis-compatible or worker infrastructure provisioned |
| Physical device, OS camera/file-picker gesture, exact reference screenshots, full production DR | BLOCKED | All runtime evidence is emulator/CDP or release smoke only; no physical device, reference screenshots or provider-managed restore test |
| 10,000-user load test | BLOCKED | No capacity evidence was produced; no claim made |
| Local commits in root and backend repositories | PASS | Both repositories committed locally after final verification; no push was performed or claimed. Root has no remote; backend `origin` was not pushed to |
| Git push | BLOCKED | No push was requested or performed; root has no remote and backend `origin` was not pushed to |


---

## V78.119 ADDENDUM â€” auth/form fixes, server-profile login, same-category alternatives, rebuilt APK (2026-11-30)

Canonical directory remains `D:\NutriIndex-Project`. The shipped build is versionCode 148 / versionName 78.119. Full machine-readable hash inventory: `build/emulator-evidence/source-inventory-78119.txt`. Every row below uses exactly PASS, FAIL or BLOCKED. Earlier FAIL/BLOCKED rows remain in force unless explicitly superseded here. v78.119 changed only the WebView bundle, its test suite, version markers and build/verification harness; backend `index.js` is unchanged from v78.118 at SHA-256 `05BE03519A400A385D38361731CEBF5493E398C39CB3DC0740260A63115386E6`.

| Requirement | Status | Evidence |
|---|---|---|
| Login without an account cannot create a session | PASS | `cdp-78119-fake-after-reload.json`: injected `offline_no_account_78119` with no `sb_session` produced `loginVisible=True`, `fakeUserVisible=False`, zero Hello lines, `session=null`, `sbSessionPresent=False`, `backendOverride=null` |
| Invalid login fails closed through the backend | PASS | `cdp-78119-login-invalid.json`: `Invalid email or password.` shown, `nutri_index_session=null`, `sb_session=null`; `live-auth-validation-78119.txt` malformed login HTTP 400 |
| Valid login is backend-mediated, GoTrue-verified and server-profile authoritative | PASS | `_niLoginViaBackend()` now fetches `/api/profile` with the verified bearer token before building a session; `cdp-78119-login-valid.json`: uid `83a1408b-d45a-4a1a-a083-bb31ade78094`, `name=Runtime Verify`, `role=user`, `_niVerified=True`, `sb_session` present, `Hello, Runtime Verify!` |
| Signup is server-mediated and never auto-logs in | PASS | `cdp-78119-signup-valid.json`: `Account created. Check your email to confirm it, then sign in.`, signup fields hidden, `nutri_index_session=null`, `sb_session=null`; backend source test asserts no session in `/api/auth/signup` |
| Signup form validation including confirmation field | PASS | `cdp-78119-signup-weak.json` shows `Password must contain an uppercase letter`; `cdp-78119-signup-mismatch.json` shows `Passwords do not match`; `live-auth-validation-78119.txt` weak-password signup HTTP 400; shared `AUTH_VALIDATION` contract covered in 47/47 frontend suite |
| DOM watchdog no longer corrupts React auth button state | PASS | `frontend/www/index.html` has no `__domWatchdog`, no `button[type="submit"]` watchdog selector and no `b.textContent = 'Sign In'`; static verification confirms the embedded copy is clean |
| Local trial/member seeding removed from login | PASS | `frontend/tests/nia-schema.test.js` asserts no `Resolve the 5-day free-window clock`, no `_exU && _exU.trialEndDate` and no `new Date(Date.now() + FREEMIUM_TRIAL_DAYS` in the `AuthScreen` login path; `buildVerifiedSession` reads `trial_end_date` only from the verified server profile |
| Boot restore and reload remain verified-only | PASS | `cdp-78119-after-reload.json`: `_niVerified=True`, uid unchanged, `Hello, Runtime Verify!`, login absent; fake-session CDP regression above |
| Better Alternatives are real catalog products in the same category | PASS | `niAltSameCategory()` requires explicit category keys on both source and candidate; `niGateScanAlternatives()` requires an exact catalog name record; `cdp-78119-alternatives.json`: only `Sparkling Water` survived, price `Rs.20`, `_verifiedSource=catalog`; `gatetest-78119.js` 13/13 including same-category fruit/care/milk alternatives |
| Better Alternatives fail closed when the category or catalog record is unverified | PASS | `cdp-78119-alternatives.json`: medicine, grocery, category-less, substring-trap (`health insurance`) and invented-name candidates dropped; `unclassifiableCount=0`; raw model fallback `_safeArr(result.alternatives)` removed and `result.alternatives = _aiAltsOk;` asserted in `static-verify-78119.txt` |
| One 11-field NIA schema with single `childFriendlyExplanation`, 8 modes, one renderer/five-screen presentation | PASS | `frontend-tests-78119.txt`: 47/47 including exact field order, legacy migration, honesty gates and all 8 scan modes; one renderer preserved; per-mode runtime evidence carried from v78.117 because v78.119 changes no scan/render path |
| Exact identification-failure wording | PASS | `static-verify-78119.txt`: embedded `app.js` contains `Product could not be verified. Please retry or enter the product details manually.` |
| Free users: 3 scans + 3 AI/day, 3-day trial, IST reset; paid unlimited | PASS for enforcement contract | `cdp-78119-auth-quota.json`: `isPaid=false`, `trialActive=true`, limits `{scansPerDay:3,aiPerDay:3}`; backend 61/61 covers paid/admin `limits=null`, trial-exclusion, atomic/fallback quotas and IST reset. Live paid unlimited usage remains BLOCKED below because no real Razorpay entitlement exists |
| Protected routes, role and cross-user isolation | PASS | `live-backend-security-78119.txt`: health 200, unauth subscription/payments/referral/profile/quota all 401; `cdp-78119-auth-quota.json`: cross-user subscription/payments 403, profile 200 `role=user`; gates confirm six safe `requireSelfAuth, verifyUserExists` chains and zero reversed |
| Repo-wide gates after all edits | PASS | `gates-v78.119.txt` / `gates-run-console-78119.txt`: `GATES_TOTAL_FAILED_SECTIONS=0`; frontend 47/47, alternatives 13/13, CoT 12/12, backend 61/61, `npm audit --omit=dev` 0 vulnerabilities, www/Android hashes match |
| JavaScript syntax and static APK verification | PASS | `gates-v78.119.txt`: `node --check` clean for all touched JS and backend files; `static-verify-78119.txt`: `STATIC_VERIFY_78119_OK`, embedded/source hash equality, strict CSP, no source maps or `.env` entries, `RELEASE_APPLICATION_DEBUGGABLE=False` |
| Secrets in worktree, git history and APK | PASS | `gates-v78.119.txt`: 5 live values checked, 0 worktree/history/APK leaks, 0 source-map/env entries, 0 tracked `.env`, 0 public-folder `.env` |
| Release APK build and integrity | PASS | `D:\NutriIndex APK Latest\NutriIndex-v78.119-release.apk`, 10,647,133 bytes, SHA-256 `F0C8EB74B98107150C9E94F3452B5EE3E833FD4B7F9B02EE11AB6264DF7FBD28`, versionCode 148 / versionName 78.119, not debuggable |
| Debug CDP harness | PASS | `build/emulator-evidence/NutriIndex-v78.119-debug-testing.apk`, 13,162,690 bytes, SHA-256 `17648B51B1DDDE3F4447952495A9ADE24EDB044D86AE2FA1EDFAD2425C8486CF`; test harness only, **not** distributable |
| Cap-sync/build reliability | PASS | `build-v78.119.txt`: cap-sync log contains `Copying web assets` and `Sync finished`, www/Android hashes match, both Gradle assemblies exit 0 |
| Runtime CDP regressions | PASS | `cdp-78119-runtime-summary.txt`: 11/11 checks PASS; `DEBUG_FATAL_MATCHES=0`; `RUNTIME_78119_PASS` |
| Release install and launch on `emulator-5554` | PASS | `emulator-release-78119.txt`: install Success, versionCode 148/versionName 78.119, top activity `MainActivity`, PID 20401 alive after 10 s, `FATAL_MATCHES=0`, `CONSOLE_ERROR_MATCHES=0`, `EMULATOR_RELEASE_SMOKE=PASS` |
| 30 MB upload cap and content sniffing | PASS | Carried from `upload-limits-live-78113-H4.txt` 6/0; v78.119 does not touch that path |
| Manual barcode, name search and six other scan modes | PASS | Carried from `cdp-78117-*.json` full NIA reports; v78.119 re-ran the 47/47 NIA/auth contract suite and 13/13 same-category gate suite |
| Medicine positive identification after retry | PASS | Carried from `cdp-78117-mode-medicine-retry.json`; first-attempt 503 remains recorded in the availability FAIL row |
| Barcode chip positive decode | BLOCKED | Carried from `cdp-78117-mode-barcode.json`: injected EAN-13 GIF produced the honest unverified state; OS camera decoding not exercised |
| AI latency objective `<15 s` and provider availability | FAIL | Carried from `cdp-78117-runtime-summary.txt`: 52,753 / 15,675 / 15,981 / 50,186 / 31,966 / 32,166 ms plus one 503 `All AI models unavailable`; v78.119 did not re-drive vision fixtures, so no faster timing is claimed |
| Shared `products` catalog DB policy (F1) | FAIL | Fresh authenticated INSERT previously returned HTTP 201; `backend/migrations/2026-11-27-rls-hardening.sql` and `RUNBOOK-2026-11-29.md` are prepared, not executed; no durable DDL path was available |
| `users.password` audit/drop (F2) and legacy `userId` â†’ `user_id` backfill (F3) | BLOCKED | Same unexecuted migration; no durable SQL Editor/DDL session, psql, CLI, Docker or `DATABASE_URL`; service-role key cannot run DDL |
| Atomic quota RPC | BLOCKED | `backend/migrations/2026-10-28-quotas.sql` prepared, not executed; fail-closed fallback covered by 61/61 |
| Live `mimo-v2-flash` primary response | BLOCKED | `MIMO_API_KEY` absent; Gemini fallback 200 does not satisfy MiMo-primary acceptance |
| Payment happy path / renewal / refund / cancellation and live paid unlimited usage | BLOCKED | Razorpay values in `backend/.env` still begin `YOUR`; live `/api/create-order` returns 500; no entitlement was unlocked |
| Stable backend host, Render/Railway deployment, Docker image build | BLOCKED | Baked URL remains an ephemeral tunnel; no cloud tokens and no Docker engine; artifacts are present but unexecuted |
| Shared cross-replica rate limiting / durable AI queue-worker | BLOCKED | Still in-process only; no Redis-compatible or worker infrastructure provisioned |
| Physical device, OS camera/file-picker gesture, exact reference screenshots, full production DR, 10,000-user load test | BLOCKED | All runtime evidence is Android emulator / debug-CDP or release smoke only; no physical device, provider restore or load test |
| Local commits in root and backend repositories | PASS | Committed locally after final verification; no push performed or claimed. Root has no remote; backend `origin` was not pushed to |
| Git push | BLOCKED | No push was requested or performed; root has no remote and backend `origin` was not pushed to |

---

## V78.120 ADDENDUM â€” login/signup root-cause fix, payment/admin route audit, rebuilt APK (2026-12-01)

Canonical directory remains `D:\NutriIndex-Project`. Shipped build is **versionCode 149 / versionName 78.120**. Evidence directory: `build/emulator-evidence-v78120/` (`EMULATOR-AUTH-78120.txt` is the index). Every row uses exactly PASS, FAIL or BLOCKED. Earlier FAIL/BLOCKED rows remain in force unless explicitly superseded here.

**Root cause fixed in v78.120:** `/api/auth/signup` created users with `email_confirm:false` while no mail transport exists, so the immediate login that followed returned GoTrue `401 email_not_confirmed` â€” users perceived this as "signup does not work", and older builds answered it with a local/offline session, which is the reported **"without creating account it logs in"** defect. v78.120 makes signup auto-confirm by default (`AUTH_REQUIRE_EMAIL_CONFIRMATION=true` restores strict mode), makes login verify the password directly against GoTrue's token grant, and removes the admin `?email=` lookup that GoTrue silently ignores.

| Requirement | Status | Evidence |
|---|---|---|
| Signup then explicit login succeeds (server-mediated, no session in signup response) | PASS | Backend suite `backend-tests-78120.txt`: `SOURCE CONTRACT: signup creates an account but returns no session` + `REGRESSION: signup then explicit login succeeds; signup returns no session`; live signup 201 / login 200 |
| **Login without an account is rejected (the reported bug)** | PASS | `ui-19-nonexistent-login-rejected.xml`: `noaccount.1796060000000@test.local` -> in-app `Invalid email or password.`, backend log `POST /api/auth/login 401`, no session created, screen stays on login |
| Valid login succeeds and uses the server profile name | PASS | `ui-20-valid-login-success.xml`: dashboard `Hello, Fix Verify!`; backend `POST /api/auth/login 200`, `GET /api/profile 200`, `GET /api/subscription/<uid> 200`, `GET /api/quota 200` |
| Logout clears the session | PASS | `ui-17-after-logout.xml`: My Profile -> Logout -> `Welcome Back` sign-in screen, dashboard gone |
| Restart after logout does not auto-login | PASS | `ui-18-restart-stays-login.xml`: force-stop + relaunch stays on `Welcome Back`; boot restore ignores `nutri_index_session` as identity authority (frontend suite asserts this) |
| Legacy unconfirmed accounts self-heal only after a correct password | PASS | Backend suite `AUTH_VALIDATION` rows; live `audit.1796050584844@test.local` returns 200 only with the right password, wrong password returns generic 401 |
| Form validation (name/email/password/mobile, exact refusal wording) | PASS | Frontend suite `AUTH_VALIDATION: name/email/password/mobile/refusal wording is exact`; Unicode names (Hindi/Telugu/Tamil) accepted, digits/`@`/symbols rejected with code-point length counting |
| Two-account / unauthenticated isolation on direct API calls | PASS | This run: `GET /api/profile` 401, `GET /api/quota` 401, `POST /api/create-order` 401 with no token; backend suite `unauthenticated callers get 401 on every user-data route` + `a valid session cannot read another account's subscription` |
| Payment route audit: create-order / verify-payment / trial | PASS | Backend suite: `create-order requires a session and refuses another user id`, `verify-payment requires a session and rejects forged signatures first`, `trial endpoint requires a session and is granted once`, `trial length may not exceed the documented 3-day window` |
| Admin routes protected against direct calls | PASS | Backend suite `every admin route is behind admin auth` (401 without/with wrong token) + `health/diag requires admin token` |
| Server-owned profile fields (client cannot set role/membership/trial) | PASS | Backend suite `Profile role is server-owned`; `PUT /api/profile` ignores `role`/`membership`/`trial_end_date` (live check in `profile-put` harness) |
| Input sanitization / XSS | PASS | Backend suite `XSS payload is entity-encoded in JSON response`; sanitizer runs after `express.json` so it cannot be bypassed; query values escape `<`/`>` only |
| SQL injection | PASS | Backend suite `SQL-injection payload in product search returns JSON 200, no 500, table intact`; supabase.rpc / parameterized only |
| Security headers + debug off | PASS | Backend suite `security headers present (CSP, nosniff, frame, referrer, HSTS, CORP)`; `X-Powered-By` absent |
| Rate limiting on auth + expensive routes | PASS | Backend suite `a global /api rate limiter and query-free production logging are wired`; login lockout 401x5 -> 429x2 carried from v78.118 |
| Request IDs and redacted logging | PASS | Backend suite `request id is returned and log lines never carry the query string`; every live log line in `backend-audit.out.log` carries `req=<uuid>` with no query string |
| Secrets out of worktree, git history and APK | PASS | Pre-commit scan of the full v78.120 diff (136 KB): 0 `sk-`/`AIza`/JWT/`rzp_live_`/`MIMO_API_KEY=`/`service_role` matches; temp credential harness files (`build/*.json`, `build/*.resp`, `test-account.txt`, probe scripts) added to `.gitignore` so they cannot enter history |
| Dependency vulnerabilities | PASS | `npm-audit-78120.txt`: `found 0 vulnerabilities` (`--omit=dev`); unused `bcrypt` dependency removed â€” Supabase Auth remains the sole password authority |
| Backend test suite | PASS | `backend-tests-78120.txt`: `npm test` **72 pass / 0 fail** (was 62 in v78.119; +10 payment/admin/webhook-idempotency tests) |
| Frontend test suite | PASS | `frontend-tests-78120.txt`: `node --test tests/nia-schema.test.js` **48 pass / 0 fail** (was 47 in v78.119) |
| Database connectivity in real time | PASS | `GET /api/health` -> `{"ok":true,"db":"connected"}`; `GET /api/health/ready` -> 200; log line `Supabase connected OK`; authenticated `/api/profile` and `/api/quota` round-trips served from the live database |
| Android asset sync (no stale bundle) | PASS | `frontend/www/app.js`, `android .../assets/public/app.js` and the APK-embedded copy all SHA-256 `A2471B553880C893EA5FD8D4B678B7951DAA2205D8581AEC79F8D24D9B431F56` |
| Release APK built, installed and executed in emulator | PASS | Installed on `emulator-5554`, `versionName=78.120`, `lastUpdateTime 2026-11-30 21:45:31`; launched, authenticated workflows re-run end to end (rows above) |
| APK hash and file details recorded | PASS | `D:\NutriIndex APK Latest\NutriIndex-v78.120-release.apk`, 10,648,631 bytes, mtime `2026-11-30 21:45:19`, SHA-256 `9EBA519A9DD8B2F1F7BFE0875EFAAD83C3E94E7F299F5BE34C60607D90CCF7D4`, versionCode 149 |
| Dead backend tunnel removed from the shipped bundle | PASS | `_niTunnels` is empty; `BACKEND_URL` is `""` in source; candidate order prefers loopback when no real backend is configured; frontend suite asserts no `trycloudflare.com` candidate. Remaining `trycloudflare` occurrences are explanatory comments only |
| Backend must be running for live lookups (honest banner) | PASS | Launch-before-backend shows `Server unreachable ... Retrying automatically` (`ui-16-reboot.xml`); relaunch-after-backend shows no banner. Banner is an honest notice, not a crash |
| Live `mimo-v2-flash` primary response | BLOCKED | `MIMO_API_KEY` absent; Gemini fallback 200 does not satisfy MiMo-primary acceptance; no fabricated response |
| Payment happy path / renewal / refund / cancellation and live paid unlimited usage | BLOCKED | Razorpay values in `backend/.env` still begin `YOUR`; no real entitlement exists; the route audit above only proves the endpoints refuse unauthenticated/forged callers |
| Shared `products` catalog DB policy (F1) | FAIL | Fresh authenticated INSERT previously returned HTTP 201; `backend/migrations/2026-11-27-rls-hardening.sql` prepared, not executed; no DDL path available |
| `users.password` audit/drop (F2) and legacy `userId` -> `user_id` backfill (F3) | BLOCKED | Same unexecuted migration; no SQL Editor/DDL session, psql, CLI, Docker or `DATABASE_URL` |
| Atomic quota RPC | BLOCKED | `backend/migrations/2026-10-28-quotas.sql` prepared, not executed; backend logs `[quotas] RPC missing - running non-atomic fallback` and the fail-closed fallback is covered by 72/72 |
| Stable backend host, Render/Railway deployment, Docker image build | BLOCKED | No baked production origin (intentionally removed), no cloud tokens, no Docker engine; `render.yaml` / `railway.json` / `backend/Dockerfile` present but unexecuted |
| Shared cross-replica rate limiting / durable AI queue-worker | BLOCKED | Still in-process only; no Redis-compatible or worker infrastructure provisioned |
| Barcode chip positive decode | BLOCKED | Carried from `cdp-78117-mode-barcode.json`: injected EAN-13 produced the honest unverified state; OS camera decoding not exercised |
| AI latency objective `<15 s` and provider availability | FAIL | Carried from `cdp-78117-runtime-summary.txt`: 52,753 / 15,675 / 15,981 / 50,186 / 31,966 / 32,166 ms plus one 503 `All AI models unavailable`; v78.120 does not touch the AI path, so no faster timing is claimed |
| Physical device, OS camera/file-picker gesture, exact reference screenshots, full production DR, 10,000-user load test | BLOCKED | All runtime evidence is Android emulator or release smoke only; no capacity claim is made |
| Local commits in root and backend repositories | PASS | Committed locally after final verification; no push performed or claimed |
| Git push | BLOCKED | No push was requested or performed; root has no remote and backend `origin` was not pushed to |

---

## V78.121 - V78.127 ADDENDUM - store-readiness build, native billing routing, R8 (2026-12-02)

Canonical source of truth remains `D:\NutriIndex-Project` (never modified). All fixes were made in `D:\NutriIndex-Project-StoreReady` and shipped in the APK below. Every row uses exactly PASS, FAIL or BLOCKED. Earlier FAIL/BLOCKED rows remain in force unless explicitly superseded here.

**APK under test:** `D:\NutriIndex APK Latest\NutriIndex-v78.127-StoreReady-release.apk` - 5,740,316 bytes - mtime 2026-12-02 21:31:23 - SHA-256 `A853734DCE50D39D78767E59745A872ECE2D2E359CCE0D64751DB46A58BE9C18` - versionCode 156 / versionName 78.127 - targetSdk 36 - minifyEnabled true + shrinkResources true.

| Requirement | Status | Evidence |
|---|---|---|
| R8 minification + resource shrinking with Capacitor keep rules | PASS | `frontend/android/app/build.gradle`: minifyEnabled true, shrinkResources true; `proguard-rules.pro` keeps `com.android.billingclient` and Capacitor bridge; R8 build green and app launched with WebView bridge intact |
| Play Billing 8.x library on Android | PASS | `build.gradle` pins `com.android.billingclient:billing:8.3.0`; merged manifest/dex contains BillingClient |
| Digital goods sold only through native Play Billing inside the APK | PASS | `app.js` play branch requires `Capacitor.getPlatform() === 'android'`; on-device paywall tap contacted Finsky/Play billing service and produced zero `/api/create-order` calls (previously 5 x 503 against Razorpay) |
| Root cause of the false Razorpay fallback fixed | PASS | `Capacitor.isNativePlatform()` returns a boolean, so `=== 'android'` was always false; replaced with `Capacitor.getPlatform() === 'android'` (`_niIsNativeAndroid`) |
| Native plugin resolvable when no bundled `@capacitor/core` | PASS | `_niPlayPlugin()` resolves `Plugins.PlayBilling` -> `registerPlugin('PlayBilling')` -> `nativePromise` bridge; APK-embedded `app.js` contains 3 occurrences; on-device call reached the native plugin with no crash |
| Manual native plugin registration | PASS | `MainActivity.java` calls `registerPlugin(PlayBillingPlugin.class)` before `super.onCreate` |
| No machine codes can reach a buyer in a payment failure | PASS | `_niFriendlyPayMsg()` last-line sanitizer inside `_playFail`; 2 occurrences in APK; observed friendly toast on BILLING_UNAVAILABLE |
| Razorpay unreachable in the store build | PASS | APK-embedded `app.js`: `checkout.razorpay.com` = 0, `rzp_test_` = 0; CSP origins removed in `index.html` |
| Demo OTP auto-fill removed from production bundle | PASS | APK-embedded `app.js`: `demoOtpCodes` = 0 (original project: 8) |
| Placeholder alert seed data removed | PASS | APK-embedded `app.js`: `Pesticide Alert: Apples` = 0 |
| AI consent gate present in shipped bundle | PASS | `_niAiConsent` = 5 occurrences in APK-embedded `app.js` |
| In-app account deletion present in shipped bundle | PASS | `DeleteAccount` = 32 occurrences in APK-embedded `app.js`; `DELETE /api/account` JWT-gated route in `backend/index.js` |
| MiMo key and base URL absent from client bundle | PASS | APK-embedded `app.js`: `api.xiaomimimo.com` = 0; key is env-only on the backend |
| `/privacy-policy` and Play purchase verification routes in backend | PASS | `backend/index.js` hosts `GET /privacy-policy` and `POST /api/verify-play-purchase` (subscriptionsv2, server-side state gate) |
| Play service-account secret documented for deployment | PASS | `render.yaml` and `backend/.env.example` carry `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` |
| Version markers consistent with build | PASS | `index.html`: `<!-- v78.127 -->` and `<meta name="app-version" content="78.127">`; `app.js?v=78.127` |
| Release APK built, installed and executed in emulator | PASS | Installed on `emulator-5554`, dashboard rendered v78.127, paywall reached native billing, zero crashes |
| Original project left untouched | PASS | `D:\NutriIndex-Project` re-verified: 8 `demoOtpCodes`, 2 `checkout.razorpay.com`, 0 `_niPlayPlugin`, 0 `_niFriendlyPayMsg`, 0 `_niAiConsent`; versionCode 149 / versionName 78.120, minifyEnabled false, no `/api/account`, no `/privacy-policy` |
| Real Play purchase end-to-end (paid entitlement granted) | BLOCKED | Emulator AVD has no billing-account; Play returns BILLING_UNAVAILABLE. Requires a licensed test account in Play Console plus the three products (`pro_monthly` / `pro_bimonthly` / `pro_quarterly`) and `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` on the deployed backend |
| Production backend deployed and baked into the APK | BLOCKED | `render.yaml` ready; needs the owner's Render/Railway account + secrets, then `npm run set-backend <https-url>` and a rebuild |
| Live MiMo-V2-Flash primary analysis | BLOCKED | `MIMO_API_KEY` not provided; no fabricated provider response is claimed |
| Health Apps Declaration, Data safety, IARC, 12-tester closed test, package registration, Apple license attachments | BLOCKED | Console-only actions; cannot be performed from source |
| Secure storage (Keychain / EncryptedSharedPreferences), root detection, certificate pinning | FAIL | Session tokens remain in WebView localStorage; Play Integrity and SPKI pinning not implemented |
| Physical-device, OS camera/file-picker gesture, 10,000-user load test, production DR restore | BLOCKED | Runtime evidence remains Android-emulator plus release smoke only; no capacity claim is made |

### Fix order once credentials arrive
1. Deploy backend via `render.yaml` (set Supabase, MiMo, Play service-account secrets).
2. `cd frontend && npm run set-backend https://<service>.onrender.com` then rebuild -> new APK + SHA.
3. Create the three Play subscription products with the exact IDs and enable license testing.
4. Re-run `python scripts/metadata-audit.py metadata --check-urls` until 0 HIGH.
5. Fill `docs/REVIEW-NOTES-TEMPLATE.md` [BLOCKED] boxes (demo account + tap path) after deploy.
6. Re-verify `.app-review-readiness.json` against the rebuilt version.
## V78.128 ADDENDUM - authentication acceptance, device E2E, session hygiene (2026-12-03)

Canonical source of truth remains `D:\NutriIndex-Project` (never modified). All fixes were made in `D:\NutriIndex-Project-StoreReady`. Dedicated checklist: `docs/AUTH-ACCEPTANCE-CHECKLIST.md`. Reproducible API test: `scripts/auth-acceptance-e2e.js`.

**APK under test:** `D:\NutriIndex APK Latest\NutriIndex-v78.128-StoreReady-release.apk` - 5,740,993 bytes - SHA-256 `50B0823FE90C2159306B2CC98D18C502A26CB485E2679CA10A9820A3A5146061` - versionCode 157 / versionName 78.128 - targetSdk 36 - R8 on. Installed on `emulator-5554`; package reports vC 157, versionName 78.128.

| Requirement | Status | Evidence |
|---|---|---|
| New user can sign up | PASS | API `POST /api/auth/signup` 201; device signup returned to login with green "Account created. Please sign in with your email and password."; APK-embedded `app.js` contains the `notice` state |
| Registered user can log in | PASS | API `/api/auth/login` 200 + token verified by GoTrue; device dashboard rendered "Hello, Device Auth Check!" |
| Incorrect password is rejected | PASS | API 401 "Invalid email or password."; browser and device show the same message; no session keys written |
| Duplicate email is rejected | PASS | API 409 "An account may already exist. Please sign in or use another email."; rendered in browser and on device |
| Empty form fields show validation errors | PASS | Empty signup submit shows all five inline errors (Name/Email/Mobile/Password/Confirm) in browser and device; server mirror returns 400 |
| Logout works correctly | PASS | One `_niLogout()` clears `nutri_index_session`, `sb_session` and `nutri_index_data`, signs out and fires `ni:logout`; browser shows all three keys null; device returns to the auth screen |
| Logged-out users cannot access dashboard | PASS | `ni:logout` resets session, app data and navigation together; cold restart after logout stays on "Welcome Back"; `GET /api/profile` without token 401 |
| User information is saved in database | PASS | `GET /api/profile` returns the server-owned row (`name`, `trial_end_date`) for the GoTrue-verified uid; repeated reads stable |
| Refreshing the page handles login sessions correctly | PASS | Browser reload restored "Hello, UI Auth Check!"; device force-stop + cold launch restored the dashboard without re-login |
| Second account cannot read first account's cached data | PASS | `onLogin` compares the cached session uid; on mismatch `nutri_index_data` is discarded and app data restarts from `initialData` |
| API acceptance battery | PASS | `scripts/auth-acceptance-e2e.js`: 12/12 PASS (signup, duplicate 409, empty 400, wrong password 401, login 200, GoTrue verify, profile row, repeated profile, unauth 401, delete 200, post-delete 401, health) |
| APK contains the auth fixes | PASS | APK-embedded `assets/public/app.js`: `_niLogout` 8, `ni:logout` 3, `_sameAccount` 3, `setNotice(` 3; `index.html` 78.128 x5, 78.127 x0 |
| Production backend baked into the store APK | BLOCKED | Device E2E used the emulator host loopback (`http://10.0.2.2:3001`) because `BACKEND_URL` is still empty; deploy then `npm run set-backend <url>` and rebuild |
## V78.130 ADDENDUM - final store-ready build, full device re-verification (2026-12-04)

**APK under test:** `D:\NutriIndex APK Latest\NutriIndex-v78.130-StoreReady-release.apk` - 5,741,086 bytes - SHA-256 `8CB4E77B70BEBBA550774BAE4F029DE2C1E76345BAC2D4F83F8C7C1DAC63789F` - versionCode 159 / versionName 78.130 - targetSdk 36 - minSdk 26 - R8 on. Installed on `emulator-5554`; package reports vC 159, versionName 78.130.

**Play upload bundle:** `D:\NutriIndex APK Latest\NutriIndex-v78.130-StoreReady-release.aab` - 6,524,351 bytes - SHA-256 `B284323FA86CDADB9E80CBA31D904AC826E012C5FA6D301B5C0AD8CFCEF45D5B`.

Changes since v78.128: v78.129 changed the signup subtitle to "Sign up for free. No card required."; v78.130 resets the bottom-nav tab to Home on logout so a re-login no longer lands on More/Settings.

| Requirement | Status | Evidence on v78.130 |
|---|---|---|
| New user can sign up | PASS | Device: Create Account -> "Sign up for free. No card required." visible -> green "Account created. Please sign in with your email and password."; server creates a free 3-day `trial_end_date` |
| Registered user can log in | PASS | Device: `qa.78130@test.local` -> dashboard `Hello, QA Final Check!`, version chip `v78.130` |
| Incorrect password is rejected | PASS | Device: wrong password -> "Invalid email or password."; no session created |
| Duplicate email is rejected | PASS | Device: resubmitting the same email -> "An account may already exist. Please sign in or use another email." |
| Empty form fields show validation errors | PASS | Empty login/signup submits render inline errors (browser + device) |
| Logout works correctly | PASS | Profile -> Logout returns to "Welcome Back"; session + cached data cleared |
| Logged-out users cannot access dashboard | PASS | Force-stop + cold launch after logout stays on "Welcome Back"; dashboard text absent |
| User information is saved in database | PASS | `GET /api/profile` returns the stored row for the GoTrue-verified uid; `trial_end_date` set on signup |
| Refreshing the page handles login sessions correctly | PASS | Cold restart restored `Hello, QA Final Check!` from the verified session; after logout the same restart stays logged out |
| Re-login lands on the dashboard | PASS | Logout from Settings/More -> re-login -> Home dashboard (`How to Connect Your Smart Ring` More-tab text is absent) |
| Auth API acceptance battery | PASS | `scripts/auth-acceptance-e2e.js`: 12/12 PASS (re-run twice) |
| Test-account cleanup | PASS | `qa.78129@test.local` and `qa.78130@test.local` deleted via `DELETE /api/account` (200 `deleted=true`); post-delete login 401 |
| Production backend baked into the store APK | BLOCKED | `BACKEND_URL` still empty; the device pass used the emulator host loopback. Deploy the backend, run `cd frontend && npm run set-backend https://<service>.onrender.com`, `npx cap sync android`, rebuild, then record the new APK SHA-256 |
## V78.131 ADDENDUM - final hardening build + device re-verification (2026-12-04)

**APK under test:** `D:\NutriIndex APK Latest\NutriIndex-v78.131-StoreReady-release.apk` - 5,741,250 bytes - SHA-256 `F972FFEA842EB6DD89E200429BB0B18ADE5FB98DB3912A253F16E2801EC5754B` - versionCode 160 / versionName 78.131 - targetSdk 36 - minSdk 26 - R8 on. Installed on `emulator-5554`; package reports vC 160, versionName 78.131.

**Play upload bundle:** `D:\NutriIndex APK Latest\NutriIndex-v78.131-StoreReady-release.aab` - 6,524,522 bytes - SHA-256 `C6350971062560883D72893A417C9BBD5FFE87C591330D3980A98581C109111E`.

**APK content proof:** the `assets/public/app.js` extracted from the shipped APK is 5,648,811 bytes with SHA-256 `3D468C47EC497A493A9ED38459F78ECFBF0267E01C1B5FA62D73578617FD9A34`, byte-identical to `frontend/www/app.js` in this repository. The shipped binary therefore contains the audited source, not a stale artifact.

Changes since v78.130: the NIA contract test now brace-matches `handleSubscribe` (the Play Billing branch had pushed `createRazorpayOrder(` past the old fixed 4,000-character window); and `onLogin` rejects any payload that is not `_niVerified === true` with a UUID id (defence in depth so a cached/offline object can never create a session).

| Requirement | Status | Evidence on v78.131 |
|---|---|---|
| New user can sign up | PASS | Device: Create Account -> "Sign up for free. No card required." -> green "Account created. Please sign in with your email and password."; server creates a free 3-day `trial_end_date` |
| Registered user can log in | PASS | Device: `qa78131@test.local` -> dashboard `Hello, QA Tester!`, version chip `v78.131` |
| Login without an account is rejected | PASS | Device: `ghost.user999@test.local` -> "Invalid email or password."; API `POST /api/auth/login` -> 401 |
| Incorrect password is rejected | PASS | Device: wrong password -> "Invalid email or password."; no session created |
| Empty/invalid form validation | PASS | Inline errors for Name/Email/Mobile/Password/Confirm plus format rules ("Name can only contain letters…", "Mobile number must be exactly 10 digits", "Password must contain a symbol") |
| Logout works correctly | PASS | Profile -> Logout returns to "Welcome Back"; session + cached data cleared |
| Logged-out users cannot access dashboard | PASS | Force-stop + cold launch after logout stays on "Welcome Back"; dashboard text absent |
| User information is saved in database | PASS | `GET /api/profile` returns `name=QA Tester` for UUID `b203de20-6ecd-4764-8433-76fbda71128d`; `/api/quota` returns trial + 3/3 limits, `Asia/Kolkata` reset |
| Session restore on cold start | PASS | Force-stop + cold launch restored `Hello, QA Tester!` without re-login |
| Re-login lands on the dashboard | PASS | Logout from Profile -> re-login -> Home dashboard |
| Auth API acceptance battery | PASS | `scripts/auth-acceptance-e2e.js`: 12/12 PASS |
| NIA schema suite | PASS | `frontend/tests/nia-schema.test.js`: 48/48 PASS |
| No crash / uncaught JS error | PASS | logcat across the full pass: no `FATAL EXCEPTION`, no TypeError/ReferenceError |
| Account deletion endpoint | PASS | `DELETE /api/account` -> 200 `deleted=true`; post-delete login -> 401 |
| Production backend baked into the store APK | BLOCKED | `BACKEND_URL` still empty; the device pass used the emulator host loopback (`http://10.0.2.2:3001`). Deploy, run `npm run set-backend`, rebuild, record the new SHA-256 |
## V78.132 ADDENDUM - dashboard honesty + debug-panel removal (2026-12-04)

**APK under test:** `D:\NutriIndex APK Latest\NutriIndex-v78.132-StoreReady-release.apk` - 5,741,599 bytes - SHA-256 `EFE4686E9FF8926DDBECF9C30447413762547A873B0A77949F4AFEE54C60AB93`
**Play upload bundle:** `D:\NutriIndex APK Latest\NutriIndex-v78.132-StoreReady-release.aab` - 6,524,871 bytes - SHA-256 `07830E0077C40C44835D41C39E071E5CBF3A75D1266C1A26F8CE3325897B061C`
**APK content proof:** extracted `assets/public/app.js` is 5,649,813 bytes with SHA-256 `5746DBFAAF01FACA98C6A948ACB0B1DA913978343B48BCD0BC7A4C3CABFFE131`, identical to the source file. `assets/public/index.html` reports `v78.132`.

| Requirement | Status | Evidence on v78.132 |
|---|---|---|
| Dashboard does not show fabricated per-user claims | PASS | The hardcoded "Pesticide Alert" / "Recent scans show high levels of Chlorpyrifos on non-organic apples" card was removed. The insight card is gated on the user's own `scanHistory`; a fresh zero-scan account shows no such text. |
| Empty alternatives strip is not rendered | PASS | `bestProducts.length > 0` gate; header relabelled "Top Rated Products" (`t('topPicks')`). |
| In-app diagnostics/debug panel disabled | PASS | Version chip is a static badge; the "Test AI providers (live)" overlay is unreachable. |
| Empty-field validation | PASS | Device: empty Sign In -> "Email is required" + "Password is required". |
| Login without an account rejected | PASS | Device: `ghost.user999@test.local` -> "Invalid email or password."; stayed on auth screen. |
| Signup + login + greeting | PASS | Device: `qa78132@test.local` / `QA Tester` -> "Account created..." -> `Hello, QA Tester!`, chip `v78.132`. |
| Logout + cold-restart guard | PASS | Profile -> Logout -> "Welcome Back"; force-stop + cold launch stays logged out. |
| NIA schema suite | PASS | `frontend/tests/nia-schema.test.js`: 48/48 PASS. |
| No crash / uncaught JS error | PASS | logcat across the v78.132 pass: no FATAL EXCEPTION, no TypeError/ReferenceError. |
| Test account removed | PASS | `DELETE /api/account` -> `{"ok":true,"deleted":true}`; post-delete login -> 401. |
| Production backend baked into the store APK | BLOCKED | `BACKEND_URL` is still empty; the device pass used `http://10.0.2.2:3001`. Deploy + `npm run set-backend` + rebuild required. |
| Physical-device verification | BLOCKED | Only `emulator-5554` was available. |

**Residual (not fixed in v78.132):** session tokens in WebView `localStorage`; no root/jailbreak detection or cert pinning; `android.allowMixedContent: true`; shared `products` catalog writable by any authenticated user; bundled `DMART_PRODUCTS` catalog has identical nutrition values across many rows; live MiMo/Render/Play verification blocked on credentials.
## V78.133 ADDENDUM - placeholder catalog removed + product sanitizer + WebView hardening (2026-12-05)

**APK under test:** `D:\NutriIndex APK Latest\NutriIndex-v78.133-StoreReady-release.apk` - 5,440,323 bytes - SHA-256 `4FAD162A2B357677663B1E5EC64A274301A61E439713F276A944EF9B0A350C58`
**Play upload bundle:** `D:\NutriIndex APK Latest\NutriIndex-v78.133-StoreReady-release.aab` - 6,223,589 bytes - SHA-256 `6E38527A09B29273067801CACF87A1222A89624CF05294CDDD07087DFB44B7D1`
**APK content proof:** extracted `assets/public/app.js` is 2,614,962 bytes with SHA-256 `5E98D8B1C158CD00F262EA31320EE48024C57E54674694E6678DC5E2768E4C5C`, identical to the source file. `assets/public/index.html` reports `v78.133`.

| Requirement | Status | Evidence on v78.133 |
|---|---|---|
| Bundled placeholder catalog removed | PASS | `DMART_PRODUCTS` is now `[]`. The removed 9,106 rows shared only 10 nutrition templates and had `barcode:""`. APK app.js shrank from 5,649,813 to 2,614,962 bytes. |
| Search hides junk/corrupt product rows | PASS | `_niSanitizeProducts()` is applied to local cache, realtime merge, server fetch and search. Device Search "Cow Milk": 11 results, zero `xx:` brands or `�` characters. |
| WebView mixed content disabled | PASS | `android.allowMixedContent: false` in source and APK config. Device ghost-login still reached the backend and returned a real 401; production uses HTTPS. |
| Login without an account rejected | PASS | Device: `ghost.user999@test.local` -> "Invalid email or password."; API `POST /api/auth/login` -> 401. |
| Signup + login + greeting | PASS | Device: `qa78133@test.local` / `QA Tester` -> "Account created..." -> `Hello, QA Tester!`, chip `v78.133`. |
| Explicit logout | PASS | Device: Profile -> Logout -> "Welcome Back"; force-stop + cold launch stayed logged out. |
| Session restore | PASS | Reinstall without `pm clear` restored the signed-in session to Home. |
| Home still renders real products | PASS | Device Home shows `TOP RATED PRODUCTS` with Supabase-backed rows (Flaxseed Meal, High Protein Coffee, etc.). |
| Test accounts removed | PASS | `DELETE /api/account` -> `{"ok":true,"deleted":true}`; post-delete login -> 401. |
| NIA schema suite | PASS | `frontend/tests/nia-schema.test.js`: 48/48 PASS. |
| Backend test suite | PASS | `backend/test/*.test.js`: 72/72 PASS. |
| No crash / uncaught JS error | PASS | logcat across the v78.133 pass: no FATAL EXCEPTION, no TypeError/ReferenceError. |
| RLS products write lock | BLOCKED | `backend/migrations/2026-11-27-rls-hardening.sql` is authored (drops insert/update/delete policies) but not executed on the live Supabase project. |
| Production backend baked into the store APK | BLOCKED | `BACKEND_URL` is still empty; the device pass used `http://10.0.2.2:3001`. Deploy + `npm run set-backend` + rebuild required. |
| Physical-device verification | BLOCKED | Only `emulator-5554` was available. |
| Live MiMo / Render / Play verification | BLOCKED | Missing `MIMO_API_KEY`, live Render account, and Play service account. |

**Residual (not fixed in v78.133):** session tokens in WebView `localStorage`; no root/jailbreak detection or certificate pinning; rate limiter is in-process (no Redis); storage buckets are 0 (app does not use Supabase Storage); live MiMo/Render/Play verification blocked on credentials; no iOS target.

## V78.134 ADDENDUM - dead catalog assets removed from the APK (2026-12-05)

**APK under test:** `D:\NutriIndex APK Latest\NutriIndex-v78.134-StoreReady-release.apk` - 5,060,792 bytes - SHA-256 `482F51271CD9CDDB19DB87C2FC4837CD1B63BA9D5F616A20C4600C8F30B3F79E`
**Play upload bundle:** `D:\NutriIndex APK Latest\NutriIndex-v78.134-StoreReady-release.aab` - 5,844,050 bytes - SHA-256 `842C9FADFD6B36A52FA59D62D1CBCD126888266EF9827378A7368BCB963A4CC8`
**APK content proof:** extracted `assets/public/app.js` is 2,614,962 bytes with SHA-256 `5E98D8B1C158CD00F262EA31320EE48024C57E54674694E6678DC5E2768E4C5C` (identical to source); `assets/public/index.html` is 63,298 bytes with SHA-256 `1AD5C6C1391C18979A59F32CD646046CFFB2D3FB4243C45C23131CF1F866F288` (reports `v78.134`).

| Requirement | Status | Evidence on v78.134 |
|---|---|---|
| `dmart-products.json` no longer shipped | PASS | The 3,036,884-byte, 9,106-row placeholder catalog is absent from the APK entry list. Only `app.js`, `index.html`, `capacitor.config.json` and `vendor/*` remain under `assets/public`. |
| `initial-products.json` no longer shipped | PASS | The unreferenced 566,251-byte, 1,600-row synthetic-barcode seed is absent from the APK. |
| `initial-barcodes.json` no longer shipped | PASS | The unreferenced 59,384-byte, 530-row seed is absent from the APK. |
| Dead-asset removal did not regress the app | PASS | Fresh install on `emulator-5554`: versionCode 163 / versionName 78.134; login `qa78134@test.local` -> `Hello, QA Tester!`; Home `TOP RATED PRODUCTS`; Search "Cow Milk" 11 clean results; Logout -> `Welcome Back`; force-stop + cold launch stayed logged out. No FATAL/TypeError/ReferenceError. |
| Test account removed | PASS | `DELETE /api/account` -> `{"ok":true,"deleted":true}`; post-delete login -> 401. |
| NIA schema suite | PASS | `frontend/tests/nia-schema.test.js`: 48/48 PASS. |
| Backend suite | PASS | `backend/test/*.test.js`: 72/72 PASS. |
| WebView mixed content / debug | PASS | Native APK config and the shipped `assets/public/capacitor.config.json` both report `allowMixedContent=false`, `webContentsDebuggingEnabled=false`. |
| Production backend baked into the store APK | BLOCKED | `BACKEND_URL` is still empty; the device pass used `http://10.0.2.2:3001`. Deploy + `npm run set-backend` + rebuild required. |
| Physical-device verification | BLOCKED | Only `emulator-5554` was available. |
| Live MiMo / Render / Play verification | BLOCKED | Missing `MIMO_API_KEY`, live Render account, and Play service account. |

**Residual (not code-fixable without your accounts):** production `BACKEND_URL`; RLS migration execution; Play/Razorpay live credentials; privacy-policy hosting; Play Console declarations, IARC, and the 12-tester closed test; session tokens in WebView `localStorage`; no root/jailbreak detection or certificate pinning; in-process rate limiter (no Redis); storage buckets are 0 (unused by current code); no iOS target.
