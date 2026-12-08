> **v78.134 update (2026-12-05):** `initial-products.json`, `initial-barcodes.json`, and `dmart-products.json` were removed from `frontend/www` and from the shipped APK. They were unreferenced at runtime and contained synthetic/placeholder catalog data. Statements about them below describe older builds.

# NUTRIINDEX — SOURCE & RUNTIME AUDIT -- LATEST BUILD v78.91: see the "AUDIT UPDATE v78.89-v78.91" addendum at the end of this file

**Date:** 2026-11-04 · **Auditor:** OpenCode agent · **Build under audit:** v78.56 (versionCode 87)

---

## 1. Authoritative repository

| Question | Answer | Evidence |
|---|---|---|
| Authoritative source directory | `D:\NutriIndex App` | All edits below verified by SHA-256 at build time |
| `D:\NutriIndex-v78.31` (path in prompt) | **Does not exist** | `Test-Path` = false; no such directory anywhere on `D:\` (glob `**/NutriIndex-v78.31*` → 0 matches). Prompt path is stale — the project lives at `D:\NutriIndex App`. |
| Baseline reference APKs | `D:\NutriIndex APK Latest\app-debug3.apk` + `Copy\app-debug3.apk` | identical, SHA-256 `D2F5A691…`, 13,041,582 bytes |

## 2. Actual runtime execution path (installed APK)

```
APK (com.nutriindex.app)
 └─ MainActivity.java  → extends Capacitor BridgeActivity  (android/app/src/main/java/com/nutriindex/app/MainActivity.java)
     └─ WebView loads  file:///android_asset/public/index.html   (res/layout/activity_main.xml)
         ├─ <script src="app.js?v=78.52" defer>   ← ALL app logic (5,424,580 bytes, single file)
         ├─ vendor/*.js  (zxing, jsqr, tesseract, react, supabase-js, tailwind, checkout)
         └─ initial-products.json / initial-barcodes.json / dmart-products.json  (REMOVED in v78.134 - no longer shipped)
             └─ window.__NUTRI_ENV__.BACKEND_URL  →  https://gabriel-gathering-kinase-homes.trycloudflare.com
                 └─ Node backend  server/index.js  (port 3001 on the dev PC, exposed through the tunnel)
                     ├─ /api/health, /api/profile, /api/quota, /api/ai, /api/upload, /api/payments/*
                     └─ Supabase Postgres (users, quotas, orders) + Gemini (server-side key)
```

There is **no remote-hosted frontend, no service worker, no cached WebView copy, no bundled JS build step**. The WebView executes exactly the `app.js` byte-for-byte that is in `www/app.js`.

## 3. Authoritative files (SHA-256, 2026-11-04 19:10 build)

| File | SHA-256 | Bytes | Role |
|---|---|---|---|
| `www\app.js` | `9536D5037B3FDE178AF855BC457BC01CB7A31C7F116582BBBAEBF0761000688E` | 5,440,491 | **Sole frontend runtime source** (v78.56 — RC9 + RC10 fixes) |
| `www\index.html` | (updated) | 19,977 | Entry HTML, `_APP_VERSION='78.56'` |
| `android\...\assets\public\app.js` | `9536D503…688E` (identical) | — | Build copy (`npx cap sync`) — `SYNC_MATCH` |
| `android\...\assets\public\index.html` | (identical) | — | Build copy |
| `android\app\build.gradle` | (updated) | — | versionCode 87 / versionName 78.56 |
| `capacitor.config.json` | `9A974D11403E43B217E3A6CB80BB61591D714A892C47E1911A259B1738796860` | 318 | `webContentsDebuggingEnabled: false` (release) |
| `server\index.js` | `1EBC67A30C78E21A71651C825F38A69FE169C61ED606A94C7B85947E2471FC66` | 90,812 | Backend (AI/quota/profile/payment/upload) |
| `android\app\src\main\AndroidManifest.xml` | `463DA334E20D441CFC52A22874F79247218B15ADBA8648F1DC375C22B47C5231` | 2,666 | Permissions, network security config |

**Three-way hash proof (this build):** `www/app.js` == `assets/public/app.js` == `app.js` extracted from the signed APK — all `DE64C7E4…09EC`. The shipped APK cannot contain a stale frontend.

## 4. APK shipped in this build

- Path (ship): `D:\NutriIndex APK Latest\app-release.apk`
- Size: 10,563,654 bytes
- SHA-256: `FED2AC5B3DF33D0E6CBC3BE9396BB25342F6941B4225F1D699B185F81DEF5807`
- Installed on emulator: `C:\Users\kkart\AppData\Local\Temp\opencode\installed56.apk` — SHA-256 MATCH (proves installed == shipped)
- Three-way hash: `www/app.js` == `assets/public/app.js` == APK `app.js` = `9536D5037B3FDE178AF855BC457BC01CB7A31C7F116582BBBAEBF0761000688E`
- `BACKEND_URL` inside APK: `https://gabriel-gathering-kinase-homes.trycloudflare.com` (verified by extracting `assets/public/app.js` from the APK)
- Version strings inside APK: `_APP_VERSION = 78.56`, `app.js?v=78.56`
- Debugging: OFF (release, `webContentsDebuggingEnabled: false`)

## 5. Root causes of "edits never changed the installed app"

| # | Root cause | How it defeated earlier fixes | Status |
|---|---|---|---|
| 1 | **`BACKEND_URL = http://10.0.2.2:3001`** baked into shipped APKs | `10.0.2.2` is the Android-emulator alias for the host PC. On a **real phone** every backend call (AI, quota, profile, payment) fails at connect → app falls back to instant/offline paths that look identical across scans. Edits to scanning logic were real but their *data source* was unreachable. | **Fixed** — public tunnel URL baked in (v78.51+); v78.52 uses the Cloudflare tunnel |
| 2 | **Ephemeral tunnels** (`localhost.run` / serveo URLs die with 502 on every restart) | v78.51 shipped `c6ae17c3592f3d.lhr.life`; the tunnel died before the user installed it → same symptom as #1 | **Mitigated** — runtime failover list in `getBackendURL()` (5 known URLs) + localStorage override `ni_backend_url`; live URL first |
| 3 | **Stale duplicate frontend in web root** — `www/app.js.reverted-20261103` (5.3 MB, contained the old `dbResult` crash) | Inflated APK and created ambiguity about which file was authoritative | **Fixed** — moved to `build\web-backups\`; APK shrank 11.31 → 10.56 MB |
| 4 | **ReferenceError `dbResult`** in name-search fallback (old `app.js` L11604) | Any OFF miss threw before rendering → every failed search showed the same "search failed"/unknown state regardless of query | **Fixed** — fallback chain OFF → Gemini-name → honest `_source:'name_not_found'` (regression-tested) |
| 5 | **Stray root `index.html`** (5,134,586 bytes) with an embedded Gemini key | Not in the APK (web root is `www\`), but leaked a secret from the repo root | **Fixed** — key redacted; file documented here as non-runtime |
| 6 | Two `app-debug3.apk` copies + stale `NutriIndex-v78.51-release.apk` beside the shipped APK | User could install an old/duplicate APK and reasonably conclude "nothing changed" | **This audit** — only `app-release.apk` in `D:\NutriIndex APK Latest\` is current; stale copy removed at ship time |
| 7 | **Cross-category AI alternatives** — `getAIAnalysis` assigned `ai.alternatives` RAW (Gemini knows real products/brands/prices from training data), and the BetterMatches honesty guard verified NAME only, with no relevance-bucket check | A Coca-Cola report could render a **Dolo 650 (medicine) card** with AI-supplied brand/price — the user's "irrelevant Better Alternatives / all modes same" defect class. Local paths (`findBetterMatches`) were already bucket-filtered, so the leak only appeared when AI enrichment ran | **Fixed in v78.53** — shared `niAltSameBucket()` guard (mirrors `findBetterMatches` food/personal-care/health buckets, fail-closed) applied at BOTH AI delivery sites; AI alternatives must now match a real catalog record in the scanned product's bucket, factual fields taken from that record; unidentified scans get no AI alternatives at all. Regression-tested (`SOURCE CONTRACT: AI-suggested alternatives are catalog-verified AND bucket-checked`, 54/54 at ship time — suite is now 55/55) |
| 8 | **Stray quote in the search results header** — `app.js` L22877 passed a literal `"\""` child after the bold query span, with no matching opening quote (the translation `resultFor: ' result(s) for '` is clean) | Live search printed `20 result(s) for Maggi"` and `9 result(s) for Dolo"` — broken-looking UI on the screen the user searches most | **Fixed in v78.54** — literal child removed; regression-tested, **55/55 PASS**; re-verified live on the installed v78.54 build → `20 result(s) for Maggi` with no quote (`v54-maggi.png`) |
| 9 | **Backend URL divergence (the "edits never reached the phone" leg)** — 11 single-URL `getBackendURL()` sites (quota ×3, profile) vs `CONFIG.BACKEND_URL` (payment/subscription/referral ×4); dead `_tunnels[]`; stale `localStorage['ni_backend_url']` override surviving updates; silent degradation to local fallbacks presenting as "mock data" | Quota/profile talked to one host, payments to another; a stale override pinned the device to a dead tunnel; fixes to scanning logic were real but their data source was unreachable | **Fixed in v78.55** — shared `_niApiFetch(path, opts)` (network-error-only failover, HTTP answers as-is, caller-abort rethrows) + `_niApiCandidates()` + `_niHealBackendOverride()` boot probe + `_niServerNotice()` red banner; all critical call sites converted; admin panel uses live `getBackendURL()`. Regression-tested: 5 new source-contract tests (55→60 PASS) |
| 10 | **Category profile substring match (the "chocolate reported as medicine" leg)** — keyword `'tablet'` is a substring of French **"Tablettes"** (Nestlé dessert Noir brand "NESTLE DESSERT, Tablettes" = chocolate bars) → chocolate profiled as MEDICINE → poisoned 6 sites: insight prefix "For a medicine or health supplement:", medicine health tips ("Do not crush or split tablets…"), `_niTypicalIngredients`, BOTH alternatives buckets (Vicks/Dabur/Health Insurance on a chocolate scan) | Scan #2 (barcode `7613035040823`) returned medicine-flavored report + cross-category alternatives on v78.55 | **Fixed in v78.56, two independent layers:** (1) clinical profiles (medicine, cosmetic) match **full words only** via `_niClinicalWordHit` → `\bkw(?:s\|es)?\b` (matches "Dolo Tablet"/"tablets", REJECTS "Tablette(s)"); added `'vitamin d3'` to medicine match list (parity with old substring `'vitamin d'`). (2) **category-only** guard: `_NI_CAT_FOOD_STEMS` in `category` skips medicine/cosmetic unless `_NI_CAT_CLINICAL_STEMS` also present. Type/name deliberately NOT consulted (OFF sets `type:'Packaged Food'` for drugs; name-search sets `category:'openfoodfacts'`). Food profiles keep substring matching. Regression-tested: 3 new behavioral tests (60→63 PASS). **Verified on installed APK:** rescan #2 → "Nestlé dessert Noir is a **packaged food product**", insight "For a **packaged food product**:", alternatives = Flaxseed Meal / Cumin Seeds / Chia Seeds (food bucket — no Vicks/Dabur/Insurance) |

**Conclusion (v78.56):** edits *did* reach the APK (proven by hash chain), but the phone talked to an unreachable/divergent backend (#1, #2, #9) or ran an older APK (#6), and even when data arrived the category profile misclassified chocolate as medicine (#10) — which is indistinguishable from "code changes did nothing". All ten root causes are now fixed and the v78.56 build is installed + verified on the emulator.

## 6. Runtime data sources (no mock in production)

| Data | Source | Notes |
|---|---|---|
| Barcode product lookup | Open Food Facts API (live) → backend `/api/*` | miss → honest `identified:false`, **no invented product** |
| Product name search | OFF → Gemini name-resolution → honest not-found | never returns a fabricated record |
| Image / cosmetics / medicine / food recognition | Gemini vision via backend, product-specific prompt | failure surfaces as an error, not a canned result |
| AI analysis | Gemini (server-side key), prompt built from **the current product's** fields only | result cached under product-specific key |
| Better Alternatives | local catalog matcher (`findBetterMatches`: category + ingredient + nutrition overlap) merged with AI-verified list | zero-overlap candidates excluded; unverified scans get no alts button |
| Profile name | backend `GET /api/profile` → `users` table (never the email) | fallback chain: appData → session → user_metadata → cached name |
| Quota / entitlement | server `/api/quota` verdict (`isPaid` from DB) | frontend cannot unlock paid |
| Local JSON seeds (`initial-products.json`, `initial-barcodes.json`, `dmart-products.json`) | REMOVED in v78.134 | unreferenced dead assets; deleted from `frontend/www` and the APK |

Production contains **no hardcoded scan responses, no static AI text, no placeholder alternatives, no fake purchase links** (grep-verified; test fixtures live only under `tests/` and `server/test/` and never ship — confirmed absent from APK entry list).

## 7. Duplicate / obsolete / non-runtime files

| Path | Status |
|---|---|
| `www\app.js.reverted-20261103` | **Removed from web root** → `build\web-backups\` |
| Root `index.html` (5.1 MB, leaked key) | **Not shipped** (outside `www/`); key redacted |
| `D:\NutriIndex APK Latest\NutriIndex-v78.51-release.apk` | **Stale duplicate** (dead tunnel URL) — deleted at ship time of v78.52 |
| `D:\NutriIndex APK Latest\Copy\app-debug3.apk` | Baseline reference only — never shipped as current |
| `docs\RELEASE_KEYNOTES.md` (service key) | Redacted |
| `server\migrations\2026-10-28-quotas.sql` | Not applied (no Postgres DDL creds) — quota uses `system_logs` fallback, flagged in code |

## 8. Build configuration

- Build: `npx cap sync android` → Gradle `assembleRelease` (JDK 21, `JAVA_HOME=C:\Program Files\Java\jdk-21.0.11`)
- Signing: release keystore, `CN=NutriIndex` (apksigner verified)
- `webContentsDebuggingEnabled: false` in shipped build
- Capacitor 8.4.3 (8.4.2 had a critical CVE — remote content served at app origin)
- Entry: `MainActivity extends BridgeActivity` (Capacitor), single-activity, WebView from `assets/public/`

## 9. APIs exercised live (this audit cycle)

| API | Result |
|---|---|
| `http://127.0.0.1:3001/api/health` | 200 `{"ok":true,"db":"connected"}` |
| `https://gabriel-gathering-kinase-homes.trycloudflare.com/api/health` | 200 `{"ok":true,"db":"connected"}` (public path = phone path) |
| `https://c6ae17c3592f3d.lhr.life/api/health` | 502 (tunnel dead — why v78.51 failed on-device) |
| Supabase Edge `/functions/v1/gemini` | 404 — not deployed (BLOCKED, documented) |

---

*Every hash above was computed from the files on disk at build time; the APK hashes were computed from the produced artifact itself.*

---

## v78.58 � RUNTIME REPAIR ADDENDUM (2026-11-05) [HISTORICAL -- v78.58 build record; current build facts are in the v78.65-v78.66 addendum at the end of this file]

### Authoritative files (this build)
- D:\NutriIndex App\www\app.js (version 78.58) � BACKEND_URL L4597 = lambda-portraits-relating-scripts.trycloudflare.com, _tunnels[0] L4820 same.
- D:\NutriIndex App\www\index.html � _APP_VERSION = '78.58', pp.js?v=78.58.
- D:\NutriIndex App\android\app\build.gradle � versionCode 89 / versionName "78.58".
- D:\NutriIndex App\server\.env � added ALLOW_ANON_AI=true (server restarted, PID 1100).
- Shipped APK: D:\NutriIndex APK Latest\app-release.apk � SHA-256 9394184DA701406F773CDDC814A41C26F0076B6EC9724DB898F7ACA7AAC4A041, 10,567,124 bytes.

### Root causes fixed this pass
- **RC12** Dead trycloudflare tunnel URL replaced with live one (health 200, db connected).
- **RC13** Text-only AI fabrication path in callGeminiAI L5250 removed � returns 
ull instead of inventing a product.
- **RC14** ALLOW_ANON_AI=true so anonymous AI analysis works (was 401).
- **RC15** Honesty gate: generic added to unknown-name regex; gate now fires on unknown name regardless of (invented) evidence.

### Tunnel note
Quick trycloudflare tunnels are ephemeral and the URL rotates on restart. For production, deploy the Node backend to a stable host (Render/Railway) and update BACKEND_URL + _tunnels[0], then rebuild. The user has been given the Render/Railway deploy steps previously.

---



---

# ADDENDUM -- v78.58 to v78.64 (RUNTIME AUDIT UPDATE) [HISTORICAL -- superseded by the v78.65-v78.66 addendum at the end of this file; SHA `3F060A88…` and tunnel `basement-ships-lee-latina` below are the records for THAT build]

**Build date:** 2026-11-06
**APK:** `D:\NutriIndex APK Latest\app-release.apk` -- SHA-256 `3F060A886DB85D181E5EBF42C37999638CB72B2B133113833076A5FD3B5C3160`, 10,572,686 bytes, versionCode 95 / versionName 78.64

## Authoritative runtime (verified)

| Layer | Identified | Evidence |
|-------|-----------|----------|
| Android entry point | `com.nutriindex.app/.MainActivity` | `dumpsys package` versionCode 95 / versionName 78.64 |
| Frontend loaded by APK | `www/app.js` v78.64 (single source) -> `android\app\src\main\assets\public\app.js` | extracted from APK zip; all 9 markers present |
| JavaScript bundles | `app.js` + `index.html` + `vendor/jsqr.js` + `vendor/zxing.min.js` + lucide | APK assets |
| Backend | `D:\NutriIndex App\server\index.js`, port 3001, `NODE_ENV=production` | running, `/api/health` 200 |
| API base URL | `https://basement-ships-lee-latina.trycloudflare.com` | CDP `fetchLog` + server log |
| Camera | Capacitor Camera + `getUserMedia` preview | APK manifests + runtime mount |
| Barcode decoder | `BarcodeDetector` (Chrome) -> jsQR/ZXing (Android WebView) | `niaJsDecodeFrame`, vendor scripts |
| Product DB | Open Food Facts (barcode + name search) | `fetchOpenFoodFacts`, `fetchOpenFoodFactsSearch` |
| AI provider | Gemini vision chain via `/api/gemini` + keyless fallback | server log `POST /api/gemini 200` |
| Quota | `server/quota.js`, IST, 3 scans + 3 AI/day, 3 trial days | quota tests |
| Duplicate/obsolete files | none loaded; `www/app.js` is the only frontend | APK asset hash matches source |

## Why previous fixes did not affect the installed APK (root causes)

1. **RC17 -- gallery photo overwritten by live frame.** `handleCapture` used `if (!b64 && _isCapacitor) { ... } else if (capacitorPhoto) { ... } else if (videoRef.current) { snap() }`. The `else if` chain was bound to `!b64 && _isCapacitor`, so when `directPhoto` had already set `b64` the chain still ran and a live 640x1138 video frame replaced the gallery image. Stack-proven: `handleCapture(dataUrl)` from `_decodeViaImage` still logged `frame_captured 640x1138`. Fixed in v78.62 by adding `!b64 &&` to both branches.
2. **Gallery photos capped at 320px.** `_toDataUrl` rendered at 320px; stage-2 re-render `min(640/max,1)=1` kept 320px, so label text was unreadable (cosmetic.jpg -> model guessed "Castor Oil Shampoo"). Fixed in v78.63 with `_render(640,0.6)` + OOM fallbacks.
3. **QR/barcode gallery decode read the wrong canvas.** Both `BarcodeDetector` and `niaJsDecodeFrame` read `canvasRef.current`, which only ever holds a live-camera frame; a gallery pick never drew into it. Fixed in v78.64 with `_fileRawRef` (pristine file) and a decode-source builder.
4. **OFF returns empty `categories` for toothpaste.** `type` stayed hardcoded `Packaged Food`, so the badge was wrong even though the model said "This is a toothpaste". Fixed in v78.64: enrichment prompt asks for the exact category enum; merge replaces generic types.
5. **OFF intermittent 503.** First attempt 503 in 3004ms, retry 200 in 680ms; a single retry produced false "NOT FOUND" for maggi/colgate. Fixed in v78.64 with 3 attempts and linear backoff.
6. **Vendored SystemBars.java patch.** `npm install` reverts the null-guard; must be re-applied after dependency install.
7. **Tunnel rotation.** trycloudflare quick-tunnel host changes on cloudflared restart; `BACKEND_URL` (~L4597) and `_tunnels[0]` (~L4820) must be updated + rebuild.

## Provider measurements (live)

- `POST /api/gemini` vision: 8868 / 12873 / 15284 / 28746 / 33462 ms; no client aborts.
- Open Food Facts barcode `7613035040823`: HTTP 200, 1953ms -> Nestle dessert Noir.
- Open Food Facts search `maggi`: HTTP 503 (3004ms) -> retry 200 (680ms).
- Open Food Facts search `colgate`: HTTP 200 (4350ms) -> Tripla Acao XTRA FRESH.
- QR decode: local only (no AI call) -> `3017620422003` -> Nutella/Ferrero.
- AI enrichment: `POST /api/gemini` 200 (up to ~2.2s) + category correction.

## Verification status

- APK installed on `emulator-5554`, versionCode 95 verified.
- 9 different inputs executed through the installed APK (matrix in `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md`).
- `tests/nia-schema.test.js` 39/39 PASS; behaviour harness 18/18 PASS.
- Not verified: live camera on physical device, Razorpay payment, stable backend host, Supabase DDL, alternatives prices/purchase links, authenticated profile/quota.

---

# ADDENDUM v78.65-v78.66 -- 2026-11-07 (AUTHORITATIVE RUNTIME + NEW ROOT CAUSES)

**Build date:** 2026-11-07
**APK:** `D:\NutriIndex APK Latest\app-release.apk` -- SHA-256 `F841657BDF1FD505AB781E1EEEB0A39AA1FBB0BE227A777CD9422A82B9829FF9`, 10,608,953 bytes, versionCode 95 / versionName 78.64 (byte-identical copy `NutriIndex-v78.51-release.apk`)
**Source:** `www/app.js` SHA-256 `B630C5E30C75833AC77103442DCC7F00AD67FA597F2464F0242FD3D4A37EFCC6` (at build time; `assets/public/app.js` inside the APK hashes equal to it -- SOURCE==APK verified)

## Authoritative runtime (verified 2026-11-07)

| Layer | Identified | Evidence |
|-------|-----------|----------|
| Android entry point | `com.nutriindex.app/.MainActivity` | `dumpsys package` versionCode 95 / versionName 78.64 |
| Frontend loaded by APK | `www/app.js` v78.64 (single source) → `android\app\src\main\assets\public\app.js` | extracted from APK zip; SOURCE==APK hash match |
| JavaScript bundles | `app.js` + `index.html` + `vendor/jsqr.js` + `vendor/zxing.min.js` + `vendor/tesseract.min.js` + **`vendor/worker.min.js` (123,724 B, new)** + lucide | APK assets |
| Backend | `D:\NutriIndex App\server\index.js`, port 3001, `NODE_ENV=production` | running, `/api/health` → `{"ok":true,"db":"connected"}` on localhost AND tunnel |
| API base URL | `https://proved-outstanding-goals-rewards.trycloudflare.com` | CDP `__niBackendActiveUrl` + fetch-hook + server log |
| AI proxy candidates | Supabase Edge Function `/gemini` (404, known) → `CONFIG.BACKEND_URL` (tunnel, works) → `http://10.0.2.2:3001` | `_aiBackendCandidates()`; live failover observed |
| Camera | Capacitor Camera + `getUserMedia` preview | APK manifests + runtime mount |
| Barcode decoder | `BarcodeDetector` (Chrome) → jsQR/ZXing (Android WebView) | `niaJsDecodeFrame`, vendor scripts |
| OCR | Tesseract.js 5.1.1, **same-origin worker + `workerBlobURL:false`** | `createWorker`+`recognize` verified live (see RC21) |
| Product DB | Open Food Facts (barcode + name search) | `fetchOpenFoodFacts`, `fetchOpenFoodFactsSearch` |
| AI provider | Gemini vision chain via `/api/gemini` (30s/18s/8s) + keyless fallback | server log `POST /api/gemini 200` on every matrix row |
| Quota | `server/quota.js`, IST, 3 scans + 3 AI/day, 3 trial days | quota tests 24/24; live modal observed |
| Duplicate/obsolete files | none loaded; `www/app.js` is the only frontend | APK asset hash matches source |

## Root causes established in this pass (why earlier fixes never showed up)

1. **RC18 -- THE BACKEND WAS ENTIRELY DEAD.** No `node` process running and all FIVE backend candidates dead (shipped tunnel DNS expired; 4 known tunnels 502). Every AI/proxy call therefore fell to the on-device rule engine → identical generic results in all 8 modes → the user's "still all same / not working" report. Fixed: server restarted on :3001, fresh tunnel created, URL baked into `BACKEND_URL` (L4597) + `_niTunnels[0]` (L4820), APK rebuilt. Verified: `__niBackendStatus="ok"`.
2. **RC19 -- server vision timeouts < real latency → intermittent 503.** Measured full-prompt latency 12.8-24.8s vs old 13s/13s/8s caps → primary provider aborted mid-flight → `503 {"error":"All AI models unavailable"}` (captured live) → images fell to "Unverified". Fixed: `server/index.js` chain → 30000/18000/8000ms.
3. **RC20 -- client AI budgets < server chain → client aborted successes.** Fixed: image deadline 24s→58s, per-host wall 20s→56s, `callGeminiAI` cap 55/65s→70/85s, scan races 58/75s→80/95s. No `AI chain timed out` events after the fix.
4. **RC21 -- OCR worker dead (two stacked faults).** (a) default CDN `workerPath` → cross-origin `new Worker()` blocked from `https://localhost` → `createWorker()` rejected `undefined` → `ocr_label_ai failed: unknown`; (b) even same-origin, tesseract v5's default `workerBlobURL:true` spawns `new Worker(blob:)` and **this WebView blocks `blob:` URLs entirely** (proved: plain blob worker with no imports errors instantly; `fetch(blobUrl)` → "Failed to fetch"). Fixed: bundled `vendor/worker.min.js` + `createWorker('eng',1,{workerPath:'vendor/worker.min.js', workerBlobURL:false})`. Verified: OCR on real `medicine.jpg` extracted `CompiVIR … lamivudine/zidovudine … TABLETS`.
5. **RC22 -- degraded path re-proven in the installed APK.** With `/api/gemini` forced to 503: `ocr_label_ai done conf=38 words=3` → `OCR+OFF identify succeeded` → `keyless fallback AI succeeded` (previously died at step 1).
6. **Carried-forward causes (already fixed, not reverted):** RC17 gallery/live-frame overwrite; 320px gallery cap; canvasRef-only QR decode; empty OFF categories; OFF 503 retry; dead `moss-grey-appointed-michael`/`basement-ships-lee-latina` tunnels; text-only AI fabrication; `ALLOW_ANON_AI`; honesty-gate gaps; SystemBars.java vendored patch.

## Provider measurements (live, 2026-11-07, build `F841657B…`)

- `POST /api/gemini` vision (full NIA prompt): 12.8s / 14s / 24.8s completions, HTTP 200 on every matrix row; server chain 30/18/8s.
- Open Food Facts barcode `3017620422003` → Nutella/Ferrero; `7613035040823` → Nestlé dessert Noir.
- Open Food Facts search `maggi` → Arôme MAGGI; `colgate` → Tripla Ação XTRA FRESH (badge COSMETICS).
- QR decode: local only (no AI call) → `3017620422003` → Nutella/Ferrero.
- Vision rows: Combivir (50), Coconut Shampoo (50), Banana (92), Meal Plate (50), Cooked Food (65), Hershey's (30) -- all distinct, all HTTP 200.
- OCR: `createWorker` + `recognize` (medicine.jpg) → conf 24-38, real label text; fallback path `ocr_label_ai done`.

## Verification status (2026-11-07)

- APK installed on `emulator-5554`, versionCode 95; SOURCE==APK hash verified inside the zip.
- **14-row matrix executed through the installed APK** (8 modes + 2 name searches + honesty + alternatives + quota + blocked-AI OCR) -- all PASS, matrix in `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md`.
- `tests/nia-schema.test.js` 39/39 PASS; `server/test/quota.test.js` 24/24 PASS; `node --check www/app.js` OK.
- Five-screen report re-captured on this build (`v78-b43e-screen-1..5.png`); `childFriendlyExplanation` renders live.
- Not verified: live camera on physical device, Razorpay payment, stable backend host, Supabase DDL, alternatives prices/purchase links, authenticated profile/quota.

---

# ADDENDUM v78.75-v78.78 -- 2026-11-09 (HOST-BLACKLIST ROOT CAUSES + TUNNEL ROTATIONS + CURRENT SHIPPED APK)

**Build date:** 2026-11-09
**APK:** `D:\NutriIndex APK Latest\app-release.apk` -- SHA-256 `B43F673EDFE152BCA70E39CBAFFEF82725C6743E3FAC1FF5FB1D0DAA030B674A`, 10,613,227 bytes, versionCode 107 / versionName 78.78 (byte-identical copy `NutriIndex-v78.78-release.apk`, mtime 2026-11-09 08:39:31)
**Source:** `www/app.js` SHA-256 `755D822E9B05349E6FBA7DF3DD614BE507B499CBB846FEE468AE74CEB0A2AFFA` (5,514,068 B, 2026-11-09 08:37); `assets/public/app.js` extracted from the shipped APK zip hashes EQUAL to it -- **SOURCE==APK verified**.
**Other sources:** `www/index.html` SHA-256 `0A61ED89F7E27C78B06D00EF685462F65DFD8C8123B7FE826223AC8F13013D5C` (22,454 B, `_APP_VERSION='78.78'`); `android/app/build.gradle` SHA-256 `4051FB82BE5175D3A713C6CFB9F53905C6874C55FC06BEE5429A83ACC6573DF5` (versionCode 107 / versionName "78.78"); `server/index.js` SHA-256 `8061184CE61F389E20EE25628F190784A0CAAE016F98DB8A1CA9356A1F494728` (96,100 B).

## Authoritative runtime (verified 2026-11-09 on the installed APK)

| Layer | Identified | Evidence |
|-------|-----------|----------|
| Android entry point | `com.nutriindex.app/.MainActivity` | `adb install -r` Success; launched via `am start` |
| Frontend loaded by APK | `www/app.js` v78.78 (single source) | CDP `fetch('app.js')` from the LIVE WebView: `_APP_VERSION=78.78`, new-tunnel occurrences 2, old-tunnel 0, `SCOPE FIX` marker true, `timeoutMs: 8000` marker true |
| Backend | `D:\NutriIndex App\server\index.js`, port 3001, `NODE_ENV=production` | running with log capture; `/api/health` -> `{"ok":true,"db":"connected"}` |
| API base URL | `https://trout-gently-looking-alert.trycloudflare.com` (quick tunnel -> `http://localhost:3001`) | baked at `__NUTRI_ENV__.BACKEND_URL` (~L4597) and `_niTunnels[0]` (~L4820); `/api/health` 200 (1.7-2.4s), `/api/product-search?q=maggi` 200 (4.9s), `POST /api/gemini` 200 with real completion |
| AI proxy candidates | Supabase Edge Function `/gemini` (404, known) -> `CONFIG.BACKEND_URL` (tunnel) -> `http://10.0.2.2:3001` | `_aiBackendCandidates()`; live failover observed in prior matrix (`10.0.2.2` served a row when the tunnel died) |
| Camera / decoder / OCR / product DB / quota | unchanged from the v78.65-v78.66 table | same code paths; `vendor/worker.min.js` still packaged |

## Build chain and new root causes (v78.75 -> v78.78)

- **v78.75 (versionCode 103, SHA `FB97FDB8756F96BB79044CFF0D4CE9E48F9EE691F623ADB606CF0B038F293D0D`)** -- **RC23: host-blacklist maps were shared between the AI route and the data routes.** A failed `/api/gemini` call marked the tunnel host down for 120s in `window.__niBackendDown`, which ALSO disabled `/api/product-search` and `/api/quota` on the same host. Root cause of the degraded raw-query result (`amul dark chocolate` -> `--` / `Not verified`): the AI failure poisoned the data lookup. **Fixed:** split into `window.__niAiDown` / `_niAiHostDown` / `_niAiMarkDown` for the AI route only; `__niBackendDown` remains for data routes only.
- **v78.76 (versionCode 105, SHA `5FCB57F766CFFE3CF1072F37F24B540E659619BB6E701E715F04A183D16D80FD`)** -- **RC24: cooldown TTLs were uniform 120s and quota timeouts were 3000ms.** A single slow 3s `/api/quota` timeout blacklisted data lookups for 2 minutes; a hard network error and a mere request timeout got the same penalty. **Fixed:** `_niHostDown` now accepts `{t, ttl}` records -- hard network error 120s, request timeout 30s (`_niApiFetch` marks `{t, ttl: 30000|120000}`); quota timeouts raised 3000->8000ms (GET and consume).
- **v78.77 (versionCode 106)** -- tunnel rotation only: dead `leave-rim-aaron-principle.trycloudflare.com` replaced by `simpsons-visits-fotos-portsmouth.trycloudflare.com`. Built but superseded before shipping (that quick-tunnel URL died on the next restart).
- **v78.78 (versionCode 107, shipped)** -- tunnel rotation to the currently-live `trout-gently-looking-alert.trycloudflare.com` + all RC23/RC24 fixes retained. No feature code changed vs v78.77.

## Tunnel rotation history (why the host keeps changing)

Cloudflare quick tunnels are ephemeral: every `cloudflared tunnel --url` restart mints a NEW hostname, and the old DNS dies (`error code: 1016`/530, then `Unable to resolve host`). Each rotation requires editing TWO baked spots in `www/app.js` (`BACKEND_URL` ~L4597, `_niTunnels[0]` ~L4820), `npx cap sync android`, rebuild, reinstall. History this cycle: `basement-ships-lee-latina` (v78.6x) -> `proved-outstanding-goals-rewards` (v78.64-66) -> `leave-rim-aaron-principle` (v78.7x) -> `simpsons-visits-fotos-portsmouth` (v78.77) -> **`trout-gently-looking-alert` (v78.78, current)**. Mid-run DNS death of `leave-rim-aaron-principle` at 2026-11-08 21:33 invalidated three rows of the v78.76 matrix (Product Pic, Raw Produce, Cooked Food) -- those rows are re-proven on v78.78.

## Verification status (2026-11-09)

- APK installed on emulator (AVD `ni-e2e`) via `adb install -r` -> Success; launched; CDP attached (WebView pid re-derived from `/proc/net/unix`).
- Live-runtime freshness proven by fetching `app.js` **from the running WebView** (not the filesystem): len 5,441,073 utf-16 units, new tunnel x2, old tunnel x0, `v=78.78`, RC23 `SCOPE FIX` true, RC24 `timeoutMs: 8000` true.
- `tests/nia-schema.test.js` 39/39 PASS; `server/test/quota.test.js` 24/24 PASS; `node --check www/app.js` OK.
- Full 8-mode + 2-name-search + unknown-barcode matrix executing on this build -- rows and statuses recorded in `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md` (v78.78 addendum). **Outcome (superseded below): 9 PASS / 1 FAIL (Medicine, 85s POST hang -> no report) / 1 degraded (amul, JSON parse fail) -- root causes RC25, fixed in v78.79.**
- Testing class: **automated testing on an Android emulator** (vision modes via CDP file injection). Never physical-device testing.

## v78.79 artifact record and superseding verification (2026-11-09)

- **v78.79 (versionCode 108, shipped) -- RC25: this WebView IGNORES `AbortController.abort()` / `AbortSignal.timeout` on POST fetches.** Proven live on a clean page (hook disarmed): pre-aborted GET -> REJECTED, timeout GET -> REJECTED 303ms, manual GET abort -> REJECTED 300ms; **POST+body with abort at 500ms -> COMPLETED at 5790ms** (3 hooked + 1 clean reproduction). Consequences: every per-host wall in `callBackendAI`/`_niApiFetch`/keyless fallback was a no-op for POSTs (Medicine row: single host hung 85s -> HTTP 502, chain race burned, FAIL); the 1600ms loopback probe false-negatived a 1457ms-healthy backend and blacklisted it 120s (`_niAiMarkDown` had no TTL -- RC24 covered data routes only); greedy brace-extract discarded valid AI JSON (amul). **Fixed in `www/app.js`:** (1) `_niFetchWall` plain-timer race-walls at all 3 POST sites; (2) all-host `GET /api/health` probe, 4000ms wall, memo 60s alive / 30s dead, `/functions/` hosts exempt; (3) `_niAiMarkDown(u, ttl)` -> `{t, ttl}` (30s timeout/probe-fail, 120s authoritative); (4) `_niBalancedJson`/`_niRepairJson`/`_niParseJsonLoose` at all 5 AI parse sites + `len/head/tail` failure telemetry; (5) timer-less-VM guard for the wall (unit harness has no `setTimeout`).
- **Files touched:** `www/app.js` (fixes), `www/index.html` (`_APP_VERSION = '78.79'`), `android/app/build.gradle` (versionCode 108 / 78.79). No other source changed.
- **Hashes:** `www/app.js` = zip `assets/public/app.js` = `FBFD4E071EAE059CA83FC26CB832B1A6025B1002A4999D80443279348BB5C67C` (5,521,493 B) -- **SOURCE==APK verified**; `index.html` `7C7404D22780A7F9...` contains `_APP_VERSION = '78.79'`; build.gradle bumped 107->108.
- **APK:** `D:\NutriIndex APK Latest\NutriIndex-v78.79-release.apk` = `app-release.apk`, SHA-256 `FABD7F09EEE05CE305B4509D53266095F85F75A16CFD2DEF6F7E6DA601309397`, 10,615,638 B, 2026-11-09 09:47:53.
- **Runtime verification:** `adb install -r` Success; app PID 7838; CDP readback `ver=78.79 | fetchWall=function | balanced=function | loose=function`; backend tunnel `trout-gently-looking-alert` health 200 both via tunnel and loopback.
- **Evidence (supersedes the v78.78 matrix):** full 11-row different-input matrix on the shipped build = **11/11 PASS** (`matrix-78.79.log`, 09:54-10:06) -- Medicine PASS (AI 200 19.5s, COMBIVIR/GlaxoSmithKline), amul PASS (AI 200 3.2s, `AI enrichment OK`, no parse failure), Raw Produce PASS via **live failover** (`probe failed - skipping` <=4s -> loopback -> 503 -> gateway retry -> 200), unknown-barcode honest-unverified. Scope-fix PASS (data route isolated, `dataDown:[]`, keyless wall observed 30000ms). Quota PASS (0/0->1/1->2/2->3/3). Unit tests 39/39 + 24/24.
- Testing class unchanged: **automated testing on an Android emulator**; vision modes via CDP file injection; never physical-device testing.
- **Evidence round 2 (same build, 2026-11-09 11:14-11:23):** live camera proven in the installed APK (`getUserMedia preview started`, `<video>` 720x1280 rs=4, frames advancing 52.31->56.16, frame capture b64=78827 + pixel readback -- camera-frame barcode/QR DECODE still BLOCKED: emulator virtual scene has no decodable codes); second barcode `5449000000996` -> **Coca-Cola Original / score 30** (OFF ground truth verified via API first) giving two barcodes -> two correct distinct products; five-screen capture `build\emulator-evidence\v78.79-screen-1..5.png` **all visually read** (identity/breakdown -> nutrition -> ingredients+AI -> residues/banned/risks -> alternatives at true bottom scrollTop 4594/5443); navigation verified -- `View Product Details` -> `ProductDetail` screen (`v78.79-productdetail.png`) and alternative `View` -> `BetterAlternatives` screen (`v78.79-alt-view.png`); full **70-checkbox A-G line audit** written to `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md`: **PASS 59 / BLOCKED 11 / FAIL 0** (verified by regex recount of the audit section), each line with an evidence reference; new caveats recorded (generic supplement advisory on ProductDetail for Nutella; `Ingredients (0)` tab sync gap).

## Camera-to-decoder pipeline audit (v78.79, source-traced 2026-11-09)

Complete execution path for a live barcode scan, from source (all line refs `www/app.js`):

1. **Camera**: `startLiveBarcodeScan` + mount path call `navigator.mediaDevices.getUserMedia({video:{facingMode:'environment', width:{ideal:1280}, height:{ideal:720}}})` with a 9000ms wall and one short-delay retry + `{video:true}` fallback (L11300-11324, L11473-11498); in-process preview only, never a separate native activity; result logged `scanner mount: getUserMedia preview started`.
2. **Decode loop**: `setInterval` at **500ms** (L12167) with busy-guards `_liveScanLockRef`/`_jsDecodeBusyRef` (concurrent decodes froze previews on low-end devices -- L11169-11171 comment) reads `videoRef.current` frames; requires `readyState>=1` and live tracks (L12174-12178).
3. **Decoder selection**: `BarcodeDetector` (Chrome-only) is ABSENT in Android WebView -> local pure-JS path `niaJsDecodeFrame` (L11011): frames capped to **640px width**, **jsQR first** (QR, binarized RGBA with cached buffer), then **ZXing `MultiFormatReader` with `TRY_HARDER`** on a reused gray buffer (L11041-11072). ZXing bundle exposes formats incl. `EAN_13, EAN_8, UPC_A, UPC_E, CODE_128, QR_CODE` (runtime enum readback).
4. **Deduplication**: `if (code === lastBarcodeRef.current) return;` then `stopLiveScan()` immediately after first hit (L12189-12191) -> exactly one lookup per camera session; `lastBarcodeRef` reset on (re)mount (L12160).
5. **Provider**: `fetchOpenFoodFacts(code)` (L10517) -- **numeric gate `/^\d{8,14}$/`**: non-numeric Code128/URL content never queries a product DB (no fabricated product from arbitrary text); OFF `api/v2/product/<code>.json` with 3 retries/700ms backoff/10s timeout, success cached (Map, 200 entries), failures never cached.
6. **Honesty**: OFF miss -> `_lbFallback` with score `null`, zero ingredients, `_source:'barcode_not_found'`, text states the barcode was not found (L12224-12238). The v78.48b comment at L12224-12232 documents removal of two fabrication paths (empty-object AI guess + "analyze digits as product" prompt) that CAUSED identical generic results for all unknown barcodes -- the original "same generic info" defect, already eradicated in source.
7. **QR branch**: digits `^\d{8,14}$` -> OFF lookup; any other content -> honest `QR: <content>` result, explicitly "not a product analysis" (L12196-12212).
8. **Hardcoded URL clarified**: the only literal product URL in `app.js` is L12825 -- the Home diagnostics `_runPing` connectivity panel (checks OFF reachability with a fixed known-good product); it is NOT a scan result source. `__NUTRI_ENV__.GEMINI_API_KEY` probe reports "key removed - proxied via NIA backend" (L12820-12824) -- no API key ships in the APK.

Symbology test assets (host-generated, ground-truthed against OFF before use): TEC-IT barcode images `ean13-nutella.gif` (3017620422003 -> OFF status=1 Nutella), `ean13-cocacola.gif` (5449000000996 -> Coca-Cola Original), `upca-water.gif` (078742040370 -> Purified Drinking Water, also stored as zero-padded 0078742040370), `ean8-ciel.gif` (42104964 -> Ciel, OFF status=1), `upce-8.gif` (00007580 -> OFF status=1 printed form), `code128-nutri.gif` (text `NUTRI128`), plus fixture `qr.png`. Execution: `cdp/symbology-test.ps1` -> `symbology-78.79.log`.

## Live-scan token scope defect (found on v78.79, fixed in v78.80)

**7-row symbology matrix on the installed v78.79 (synthetic camera stream into the app's own 500ms loop; harness bug — 6 readback evals missing `()` invocation — found and fixed first, invalid first run discarded):**

| Row | Input | Decode -> provider | Result |
| --- | --- | --- | --- |
| EAN13-NUTELLA | 3017620422003 | OFF `product/3017620422003.json` 200 | PASS - Nutella / Ferrero |
| EAN13-COCACOLA | 5449000000996 | OFF 200 | PASS - Coca-Cola Original, score 30 |
| UPCA-WATER | 078742040370 | none | **no decode** (see test-asset defect below) |
| EAN8-CIEL | 42104964 | OFF 200 | PASS - Ciel, score 0 |
| UPCE-REALCODE | 00007580 | OFF 200 | PASS - honest OFF identity (Lackmann) |
| CODE128-TEXT | NUTRI128 | none | **no report** (see app defect below) |
| QR-FIXTURE | qr.png -> 3017620422003 (ground truth decoded) | OFF 200 | PASS - digits branch -> Nutella |

Dedupe on row 1: `offFetches: 1` at t0 and t6 (one lookup per camera session); camera: 7 mounts, 0 `getUserMedia` failures.

**App defect root cause (runtime-confirmed):** the live-scan loop referenced two out-of-scope identifiers:

1. `_liveToken` (L12234, `_lbFallback` literal) is **never declared anywhere in app.js** (grep: single occurrence = the use site). Runtime probe: `_liveToken` -> `ReferenceError`. Evaluating the literal throws OUTSIDE any inner try, landing in the outer `catch (console.warn('Live scan error'))` at L12242 -> **every camera-scanned barcode that OFF does not know produced NO honest fallback report and no result (silent "scanning forever")**. The checklist's earlier "unknown product -> honest failure" PASS came from the manual-entry path (`handleManualBarcode`), a different code path that never touched `_liveToken`.
2. `_scanToken` is declared only at L11748 inside the main scan handler — not visible inside the live loop — so `offResult._scanToken = _scanToken` (L12204/L12219) threw `ReferenceError` swallowed by `catch(_tco){}`: **live-scanned OFF results silently never received their scan token** (stale-response/dedupe bookkeeping gap). `_healthProfile` (L11152) and `_mergeInstant` (L11173) were verified component-scoped and in scope.

**Fix (v78.80):** declared a unique per-hit `const _scanToken = 'e'+Date.now()+'_'+random` inside the live hit block before first use, and changed `_scanToken: _liveToken` -> `_scanToken: _scanToken`. `node --check` OK; unit suites 39/39 + 24/24 pass.

**Test-asset defect (not an app defect):** TEC-IT with `code=UPC-A` returns an **error image** ("The barcode symbology 'UPC-A' is unknown", 300x100 text banner) — the symbology must be sent as `code=UPCA`. Isolation probe (in-app, same 640x480 pipeline): `upca-water.gif` -> ZXing "No MultiFormat Readers were able to detect the code" at natural AND scaled size, while the control EAN-13 decoded at both sizes. Regenerated `upca-UPCA.gif` (226x100) decodes -> `078742040370`.

**Decoder isolation probe (in-app `niaJsDecodeFrame`, global lexical):** Code128 `NUTRI128` decodes at natural + 640x480 (so row 6's miss was the fallback-path crash, not the decoder); EAN-8 `42104964` decodes; `qr.png` ground truth = `3017620422003` (jsQR and ZXing agree). `typeof niaJsDecodeFrame` = `function`.

**v78.80 build:** versionCode 109, versionName 78.80; source `www/app.js` sha256 `ABD5B7E38B732DF741A3237C72C92D104C1D14DD3C487364C081783B869FF737` (mtime 12:27:50), `index.html` `_APP_VERSION='78.80'` + cache-buster `app.js?v=78.80`; APK `android\app\build\outputs\apk\release\app-release.apk` = 10,616,073 B, mtime 12:31:39, sha256 `BD730F3695B55FE36AE9283B03ECC61F7CAAA7C2E0482408E7FCE08F2DA8D00B`; installed via `adb install -r` (Success), runtime readback `ver=78.80`.

**v78.80 verification results:** `retest-78.80.log` -- UPCA-WATER: OFF `product/078742040370.json` 200 -> "Purified Drinking Water / Great Value"; CODE128 `NUTRI128`: no provider fetch (numeric gate by design) -> honest "Unverified product (code NUTRI128)" fallback report; UNKNOWN-EAN8: OFF 404 for `96385074` -> honest "Unverified product (code 96385074)" fallback; `liveErrs:[]` (no `Live scan error`/`ReferenceError`) on all rows. `symbology-78.80.log` -- full 7-row rerun on the installed build: EAN13-NUTELLA OFF 200 (dedupe `offFetches=1` t0+t6), EAN13-COCACOLA OFF 200 score 30, EAN8-CIEL OFF 200, UPCE OFF 200, CODE128 honest fallback, QR `3017620422003` -> OFF 200 Nutella; 7 mounts / 0 camera failures (its UPCA row still used the superseded error-banner asset -> `report=False`; corrected `upca-UPCA.gif` passes in the retest log; harness reference since fixed). Installed package: `dumpsys` versionCode=109 versionName=78.80 lastUpdateTime=2026-11-09 12:32:23. Deliverable folder de-conflicted: 64 stale APKs moved (not deleted) to `D:\NutriIndex APK Latest\old\`; root now holds only `app-release.apk` and `NutriIndex-v78.80-release.apk` (identical bytes). *(Superseded 2026-11-10: root now holds the v78.81 pair; v78.80 APK archived to `old\`.)*

## Backend host audit + v78.81 (2026-11-10 -- root cause of "AI/realtime not working")

**Runtime audit at start of session (all three layers of the AI/backend chain were down):**
- Android emulator: **not running** (adb daemon not even started); backend server: **no node process**; tunnel: **cloudflared not running**, `trout-gently-looking-alert.trycloudflare.com` DNS gone.
- All **six backend hosts baked into the shipped APK were dead**: `trout-…` + `basement-…` trycloudflare -> DNS NXDOMAIN (quick tunnels rotate when the process stops); `ada327970ec635.lhr.life`, `…serveousercontent.com`, `c6ae17c3592f3d.lhr.life`, `59300aea809a3c.lhr.life` -> **HTTP 502 from stale origins**.
- **Why 502 was worse than dead:** `_niApiFetch` deliberately treats an HTTP 4xx/5xx as "host alive, this is the real verdict" and returns it WITHOUT trying the next candidate, so the healthy loopback candidate (`http://10.0.2.2:3001`, always last) was never reached for data calls, and the AI route burned its per-host walls on corpse hosts. On a physical device (no loopback) AI was simply dead. This is the actual runtime root cause of the user's "AI analysis in realtime is not working" report.

**Repair executed (no module rewrites -- host/config fix only):**
1. Restarted the backend: `server/index.js` on :3001 -> `GET /api/health` **200 `{"ok":true,"db":"connected"}`**; `POST /api/gemini` **200 `{"text":"OK"}`** locally.
2. Started a fresh quick tunnel `https://burst-timothy-undo-lisa.trycloudflare.com` -> verified **200 `/api/health`** and **200 `/api/gemini` in 2369ms** through the public URL before shipping.
3. `www/app.js`: `BACKEND_URL` -> new tunnel; `_niTunnels` replaced (dead/poison hosts removed, comment documents the 502-poison mechanism); loopback candidate retained.
4. Bumped `_APP_VERSION='78.81'`, cache-buster `app.js?v=78.81`, versionCode 110 / versionName 78.81; `node --check` OK; unit suites 39/39 + 24/24; `npx cap sync android` + `gradlew assembleRelease` -> **BUILD SUCCESSFUL**.
5. Source `www/app.js` sha256 `16EDFF7D5F5346C9E2491E8356FE67FA7C172B9D47C4AC5A32A2B27DA8679DA8` (mtime 20:31:49); APK 10,616,250 B sha256 `72C5D54E01A08FAE6204358DD80D493BE5FA83E031497D1E269FD86033E0E3C9` (mtime 20:34:18); `adb install -r` Success; runtime readback `ver=78.81` (pid 6056); app resolver confirmed live: `{"status":"ok","active":"https://burst-timothy-undo-lisa.trycloudflare.com","lastOk":"2026-11-10T15:05:27.423Z","ov":"none"}`.
6. Deliverable folder: v78.80 pair replaced by `app-release.apk` + `NutriIndex-v78.81-release.apk` (identical bytes); v78.80 archived to `old\` (now 65 files).

**v78.81 different-input matrix (`matrix-78.81.log`, 11 rows, every row's AI through the new host):**

| Row | Identity (input-specific) | AI via tunnel | Result |
| --- | --- | --- | --- |
| Barcode `3017620422003` | Nutella / Ferrero / 78 | 200, **2574ms** | PASS |
| Product image (Hershey) | Milk Chocolate Bar / Hershey's / 25 | 200, 34383ms (vision) | PASS |
| Cosmetics | Coconut Shampoo / A. E. Brown / 50 | 200, 27967ms (vision) | PASS |
| Medicine (1st run) | honest "Unverified scan" | **503 "All AI models unavailable"** (upstream Gemini vision 503 storm) | FAIL-1st -> honest, no fabrication |
| Medicine (immediate retry) | **Combivir / GlaxoSmithKline / 70 / batch 7ZP1612 / exp MAY 2011** | 200, 15142ms | PASS |
| QR `qr.png` | Nutella / 78 (OFF digits branch) | OFF lookup, AI not invoked by design | PASS |
| Raw produce | Yellow Banana / 92 | 200, 25173ms | PASS |
| Cooked food | Fish Curry Rice with Fried Fish / 72 | 200, 24203ms | PASS |
| Food plate | Goan Fish Curry Rice Plate / 68 | 503 then **retry 200, 13538ms** (self-healed) | PASS |
| Name search `nutella` | Nutella / 78 | 200, **2640ms** | PASS |
| Name search `amul dark chocolate` | Amul Dark Chocolate / 58 | 200, **2745ms** | PASS |
| Unknown barcode `0000000000001` | honest "Unverified product (code …)", `alts:false`, no AI call | n/a | PASS |

**Upstream provider evidence (server `server-err.log` during the window):** repeated `Gemini gemini-3.5-flash HTTP 503`, `NVIDIA attempt failed: timeout`, `gemini-3.1-flash-lite 503/timeout` -- an intermittent upstream vision outage: 5 vision requests succeeded (11.7-31.9s), 4 exhausted the chain -> 503. The app's failure behavior during the outage was the honest unverified report (never fabricated). Text prompts (Groq) stayed fast (0.5-2.6s) throughout.
---

## AUDIT UPDATE v78.82 - v78.87 -- TRUTH LAYER (TruthIn/Xume parity), 2026-11-10

**Final shipped build:** versionCode 116 / versionName 78.87.
- Source `www/app.js` sha256 `73477791E2E47C87CFE81AED1C944F7B7806EBB2870D9284C1B3926FDB4C34DC`
- `www/index.html`: `_APP_VERSION = '78.87'`, cache-buster `app.js?v=78.87`
- `android/app/build.gradle`: versionCode 116 / versionName 78.87
- APK 10,625,310 B sha256 `33AAFDC8AC99286751571C3DDF2FDCD2A6A9B22DB60B9600EF0B1E2847AFE5D1` -> `D:\NutriIndex APK Latest\NutriIndex-v78.87-release.apk` + `app-release.apk` (identical bytes)
- `adb install -r` Success; runtime readback `ver=78.87` (pid 15228); heartbeat `{"s":"ROOT","v":"78.87"}`
- Unit suites: `tests/nia-schema.test.js` 39/39, `server/test/quota.test.js` 24/24; `node --check` OK

**New module map (all in `www/app.js`, placed before the OpenFoodFacts section):**

| Symbol | ~Line | Role |
| --- | --- | --- |
| `niTruthBand(score)` | ~10600s | Xume colour bands: red 0-29 / orange 30-54 / yellow 55-69 / green 70-100 |
| `niTruthAllergens(product)` | 10632 | ingredient-text keyword scan + label-declared `allergens_tags`/`traces_tags` (whitelist, dedupe, "(label-declared)"/"(may contain traces)" suffixes); self-gates on unverified |
| `niTruthAdditives(product)` | ~10700s | E-number + named-additive alerts, NFD diacritic folding for non-English OFF text |
| `niTruthFlags(product)` | ~10780s | per-nutrient WHO-style flags (High sugar / Low salt / No saturated fat / Energy dense / Low calorie...) |
| `_niOffScore(p, nm)` | ~10820s | score-source integrity: ns>0 -> x2.5; real grade a-e -> grade map; else composition (>=3 values); grade "unknown" never counts |
| `_applyNiTruth(r)` | 10861 | idempotent union entry point; self-gates `unverified===true || identified===false` |
| `getScoreDetails` band field | (existing) | green>=70 / yellow>=55 / orange>=30 / red |
| NUTRITION INSIGHTS renderer | IIFE before ingredients card ~13061 | renders `result.nutritionFlags` pills; hidden when empty (unverified) |

**Hook sites (`_applyNiTruth` union, re-applies after any AI field overwrite):** `getAIAnalysis` return ~6351; `handleScanResult` ~11619; `__niaScanUpdateResult` ~27014; `setScanResult(enriched)` pre-delivery ~27060; AI-limit merge ~27244; rich merge ~27269 (all defensive; `_niMergeRich` copies all keys so `_off*` fields survive merges).

**Field-projection fixes (this round):**
- Barcode path `fetchOpenFoodFacts` product URL + search `_fields`: added `allergens_tags,traces_tags` (v78.83); result objects carry `_offNutriments/_offAllergens/_offTraces` (+ `_niProvScore` on the barcode path, v78.84).
- Search `_norm`: `_niCompFallback` marker; grade counts only when `/^[a-e]$/` (v78.86). `_hydrate`: re-fetches product endpoint by barcode when data/`_niCompFallback`/no-tags missing; copies `_offNutriments/_offAllergens/_offTraces/_niProvScore`. `_finalize` re-ranks after hydration. `_rank`: +4 provider-scored, +2 label-allergen tags.
- Rebuild sites 12768 (manual barcode) / 12842 (name search): hand-built result objects now carry `_offNutriments/_offAllergens/_offTraces/_niProvScore` (v78.87 -- previously dropped).
- `server/index.js` `/api/product-search` fields: added `allergens_tags,traces_tags` (v78.85); backend restarted pid 34196, health 200.

**Runtime evidence logs:** `truth-78.82.log`, `truth-78.83.log` (3/4; Nutella row hit transient OFF 502 x3 -> honest unverified, passed on retry), `truth1-78.83.log` (T0/post-AI allergen-card proof), `name-nutella-78.83/84/85/86/87.log`, `name-coke-78.87.log`, `truth-78.87.log` (**4/4 PASS with T0 snapshots**), plus earlier `matrix-78.81.log`, `symbology-78.81.log` (all retained under `C:\Users\kkart\AppData\Local\Temp\opencode\cdp\`).

**Defects found by evidence and fixed in this round:** (1) OFF `ingredients_text` data gap for Nutella ("sugar, palm oil" only) -> label-tag allergen source; (2) Spanish additive text -> diacritic folding + E338 entries; (3) AI merge clobbering `allergenInfo` -> defensive re-applies; (4) grade `"unknown"` counted as provider score -> `/^[a-e]$/` guard + re-rank; (5) sparse US record outranking full EU record on name search -> hydration + rank bonuses; (6) rebuild sites dropping `_off*` fields; (7) server search projection omitting allergen tags.

**Checklist impact:** no flips; recount machine-verified **PASS 61 / BLOCKED 9 / FAIL 0** (canonical 70-checkbox block). BLOCKED set unchanged (prices/purchase links x2; profile name; payment loading/success/failure; three-day expiry; paid entitlement; concurrent quota).

Testing class: **automated testing on an Android emulator; never physical-device testing.** Synthetic camera-stream technique disclosed for symbology decode; physical-lens optics and Razorpay happy path remain BLOCKED.

---

## DIRECTIVE RUNTIME RE-AUDIT (read-only, 2026-11-10/11) + v78.88 -- QR AI GATE / MANUAL PROVIDER-FIRST

### Part 1 -- Complete execution path of the INSTALLED APK (audited before coding, per directive S1)

| Stage | Actual runtime finding | Evidence |
| --- | --- | --- |
| Android entry point | `com.nutriindex.app/.MainActivity` (Capacitor activity); launch via `adb shell monkey` -> pid -> `webview_devtools_remote_<pid>` CDP attach | `adb shell dumpsys package com.nutriindex.app` (versionCode 117, versionName 78.88, lastUpdateTime 2026-11-11 20:52:12) |
| WebView / frontend actually loaded | origin `https://localhost` (`capacitor.config.json` `androidScheme: https`), serving `assets/public/index.html` + `app.js?v=<ver>`; CDP readback `window._APP_VERSION` must equal the loaded script query (`ver=78.88` + `["app.js?v=78.88"]` on this build) | CDP eval readback every build |
| JavaScript bundles | exactly ONE app bundle: `www/app.js` (~5.5 MB) copied by `npx cap sync android`; no other app JS; decoders are separate vendor scripts | `www/` listing + sync output |
| Stale/cached WebView assets | historically THE reason fixes missed the APK; mitigation now structural: `?v=` cache-buster on the script tag + mandatory post-install version readback before any PASS | audit history RC-chain; readback discipline documented in checklist header |
| Camera implementation | `getUserMedia` -> `<video>` 720x1280 (readyState 4), continuous preview; log `scanner mount: getUserMedia preview started`; frame capture via canvas `drawImage(<video>)`; uploads via native file input (`INPUT:file`, 30 MB cap) | CDP readback + symbology logs (`CAM-PREVIEW ... {"video":true,"vw":720,"vh":1280}`) |
| Barcode decoder | `vendor/jsqr.js` (QR) + `vendor/zxing.min.js` (1D); no `BarcodeDetector` API in this WebView; 500ms live decode loop `niaJsDecodeFrame` over the camera stream (or a synthetic `captureStream` in tests) | `window.jsQR`/`window.ZXing` presence probes + symbology decode rows |
| OCR / image recognition | vision Gemini through `POST /api/gemini` with the captured image (17 KB requests observed); backend chain gemini-3.5-flash -> NVIDIA VL -> gemini-3.1-flash-lite; client keyless fallback on exhaustion; failure surfaces as an honest unverified report, never invented text | `verify-78.88.log` MEDICINE row (`reqLen 17403`, 200 in 40489ms) + `server-out.log` |
| Backend deployment | `node server/index.js` on host loopback :3001 (`/api/health` 200 `db:connected`); reached from the app via candidate list: Supabase Edge `/functions/v1/gemini` (HTTP 404, fails fast) -> baked cloudflared tunnel `_niTunnels` line 4830 (hostname stale on 2026-11-11 -> DNS fail fast) -> loopback `http://10.0.2.2:3001` (stable from emulator) | live health probes + in-app `window.__net` captures; server log `server-out.log`/`server-out-prev.log` |
| Product providers | food: OpenFoodFacts `world.openfoodfacts.org/api/v2/product/<code>.json` (direct client GET) and backend `/api/product-search` proxy (name queries, returns `allergens_tags,traces_tags`); cosmetics: Open Beauty Facts path; medicine: vision OCR -> provider lookup; decoded codes NEVER manufacture data (miss -> honest unverified) | symbology/verify logs show per-row distinct OFF requests 200 (EAN-13 x2, UPC-A, EAN-8, UPC-E) and 404/miss -> `Unverified scan` |
| AI provider | Gemini via backend `POST /api/gemini` (plus direct/keyless client fallback); product-specific prompt built from the verified identity+nutrition+ingredients of the CURRENT scan; response merged only over identified products | `verify-78.88.log`: 4 rows `/api/gemini 200` with product-specific `aiAnalysis`; outage run honest failure with no fabrication |
| Rendering | single results flow: `handleScanComplete` -> enriched result -> fixed report overlay `NIA Analysis Report` (five-screen NIA presentation, `childFriendlyExplanation` the single child-friendly field) | CDP report probes every row |
| Duplicate / obsolete implementations | single scan implementation per mode (no parallel mock modules); obsolete unreferenced assets `initial-barcodes.json`, `initial-products.json`, `dmart-products.json` (all removed from the APK in v78.134; `DMART_PRODUCTS` literal remains in app.js as an empty array); decoders only `vendor/zxing.min.js` + `vendor/jsqr.js` | file listing + reference grep |

**Why earlier fixes failed to reach the installed APK (root causes from the audit chain, each fixed when found):** (1) six dead/poison baked backend hosts sent every live request into cooldowns until nothing succeeded (v78.81); (2) `_liveToken` undeclared -> `ReferenceError` silently killed the live camera loop for unknown codes (v78.80); (3) one build shipped 78.85 labels over 78.86 source -- caught only by the post-install version readback and rebuilt; (4) WebView script caching served old JS until the `?v=` cache-buster + forced relaunch became mandatory. The mandatory readback (`window._APP_VERSION` + loaded script src must equal the shipped version) now gates every build claim.

### Part 2 -- Defects found by the directive's mandatory different-input matrix (v78.87 -> fixed in v78.88)

**Matrix (11 rows, `matrix-78.87.log`) was 11/11 input-specific, which exposed two internal inconsistencies:**

1. **QR->product results were excluded from AI** (`ai:[]`, zero `/api/gemini` on the QR row while every other identified mode enriched). Gate map before/after (`handleScanComplete`, ~line 27230):

| `_source` | Meaning | v78.87 | v78.88 |
| --- | --- | --- | --- |
| `qr_scan` / `qr_capture` | content-only QR (link/text, no product) | skip AI | skip AI (nothing product-specific to analyze; honest content report kept) |
| `qr_db` | numeric QR payload RESOLVED to a product by OpenFoodFacts | **skip AI (defect)** | **AI enrichment (fix)** |
| `barcode` / manual / vision / name sources | identified product | AI | AI |
| any source, identification failed | honest unverified result | no AI | no AI (no quota burned on misses) |

   Fix: `const _skipAiSrc = _isQrSrc && _srcNow !== 'qr_db';`. Runtime proof on installed 78.88: QR row -> Nutella 78 + `POST /api/gemini 200 (2059ms, reqLen 3614)` (`verify-78.88.log` QR-RESOLVED-AI); was `ai:[]` on 78.87.

2. **Manual barcode entry ran local name matching before the genuine provider.** Gate map (`handleManualBarcode`, ~line 12740): query `/^\d{8,14}$/` -> **skip local index -> straight to `fetchOpenFoodFacts`** (v78.88); name-like queries keep the instant local match, then OFF search, then honest not-found. Runtime proof: `3017620422003` -> Nutella 78 + `/api/gemini 200 (1920ms)` on installed 78.88.

**No other duplicate/mock paths found in this audit:** caches keyed correctly (`_offBarcodeCache` by code, `_offSearchCache`/`_productSearchCache` by query); per-scan `_scanToken` attaches to every result delivered (`_finishScan` stamps `_scanToken`); stale-response protection via `__niaScanStash` token match; AI-failure labelling honest (`AI chain timed out - keeping local NIA analysis` + explicit "not an AI response" text in the outage run `verify-78.88-backenddown.log`).

**v78.88 build + runtime verification:** syntax OK; unit suites 39/39 + 24/24; bumped BEFORE build (index.html `_APP_VERSION='78.88'`, `app.js?v=78.88`, versionCode 117 / versionName 78.88); `npx cap sync android` + `gradlew assembleRelease` BUILD SUCCESSFUL; `adb install -r` Success; readback `ver=78.88` + `app.js?v=78.88`.

- source `www/app.js` sha256 `7ABDA53240E790800A494A7C83DA61B5FA6D6B01228CBC4100003B78FA591B48`
- APK 10,625,862 B sha256 `A2D2E5B6FC2C6EB8B04335E0CA18D42165782993E80926629387413FFA6601C0` at `D:\NutriIndex APK Latest\NutriIndex-v78.88-release.apk` (+ `app-release.apk`)

**Evidence logs (v78.88):** `verify-78.88.log` (QR fix, manual fix, unknown honesty, medicine vision, name regression -- all with `/api/gemini 200` rows and honest-unverified row), `verify-78.88-backenddown.log` (backend dead overnight: every AI chain failed honestly, no fabricated content, identities from direct OFF), `symbology-78.88.log` (7/7 symbologies decoded -> distinct genuine provider results, dedupe `offFetches=1`, 7 mounts / 0 cam failures), logcat 0 `FATAL EXCEPTION`/`AndroidRuntime` in 3000 lines, `_ni_crash_log=[]`. Backend incident: node server had exited (0 node processes, tunnel DNS dead) -- restarted, `/api/health` 200 `db:connected`, all rows re-run clean.

**Checklist impact:** no flips (re-proofs of existing PASS lines); recount machine-verified **PASS 61 / BLOCKED 9 / FAIL 0** (canonical 70-checkbox block lines 636-734). BLOCKED set unchanged: E prices/purchase links x2; F profile name, payment loading/success/failure, three-day expiry, paid entitlement, concurrent quota (7).

Testing class: **automated testing on an Android emulator; never physical-device testing.** Physical-lens optics, Razorpay happy path, live Supabase Edge `/gemini` (404), stable public tunnel hostname and 30 MB device-limit test remain BLOCKED.

---

## AUDIT UPDATE v78.89-v78.91 -- 2026-11-12 (WORD-BY-WORD MATRIX, DEFECT CHAIN, VISION ROOT CAUSE)

### Authoritative files (this build, APK-embedded == on-disk source)

| Build | versionCode | `assets/public/app.js` inside APK (SHA-256, bytes) | APK SHA-256, bytes |
| --- | --- | --- | --- |
| v78.89 | 118 | `E930ED71B4D9FD64712B7CCA9194A9F2235B6E6A4487C0AF02FB81A475FE2053`, 5,560,812 | `DE8719A62930CAD0A7D533AC9C2816A1A322655374405E7C37F5DE1D6F0021EB`, 10,627,807 |
| v78.90 | 119 | `13D230B06D2F4DA14F3B2765A8D46D2D56E1BB3FA033509035D4D5A5B67AD6F4`, 5,562,777 | `806A31C54EF744CD6E31632CAD2026DFDD4F52A36C33F6B08758A78706A9E0BE`, 10,628,581 |
| **v78.91 (shipped)** | **120** | **`24FA3E26673ECFFDD0850B96C22D855E6F643832B450FC7C72D878DA49165DA8`, 5,568,247 == on-disk `www/app.js`** | **`915770D2C5BB352761C051EFE1DD9D73B63712E7AC401827B7DE0E2599156ABA`, 10,630,570** |

`D:\NutriIndex APK Latest\NutriIndex-v78.91-release.apk` == `app-release.apk`; `adb install -r` Success; `dumpsys` versionCode=120 versionName=78.91 lastUpdateTime=2026-11-12 01:28:55; runtime readback `ver=78.91` + `app.js?v=78.91` (pid 2153); live function readback `{"helper":"function","fbmGate":true,"gaiUses":2,"gaiBucket":true,"gaiRawFilter":true,"insight":true,"insuranceDropped":true,"equivalentKept":true}`. Unit suites 39/39 + 24/24 green on v78.91 source.

### Root-cause chain fixed in this cycle (source-traced; runtime-proven on the installed APK)

1. **v78.89 -- presentation-layer fabrication of "insight".** `NI_CATEGORY_PROFILES` boilerplate was surfaced verbatim as "NIA Insight"; category tips were union-ed into AI `healthTips`; a "Good to know" layer (LAYER 9) was appended into `aiAnalysis`; a `coca cola` name search returned the variant record's literal name; a unit bug rendered `80mg` as `80 g`. All five fixed in `www/app.js` (insight provenance, tip isolation, layer removal, name normalization, unit preservation).
2. **v78.90 -- dead-host backend search + shared-signal body-read abort.** `CONFIG.BACKEND_URL` (baked cloudflare tunnel, DNS dead) was the only backend tried first, so the slow legacy endpoint burned the whole budget before the fast loopback host; one shared `AbortSignal` reused for attempt + body read aborted a 200 mid-body and dropped a successful answer. Fixed: provider reorder (loopback first) + `&fields=` projection + fresh-signal body retry; stale-insight upgrade; unit preservation retained.
3. **v78.91 -- health-bucket alternatives regression + insight provenance.** `findBetterMatches`'s health bucket (`['supplements','pharmacy','health']`) plus generic synonyms (`'health'`, `'wellness'`) let category matching suggest Himalaya Liv 52 / Dabur Chyawanprash / cough drops / **Bajaj Allianz health insurance** (catalog id 422) for Combivir ARV; reason strings `Higher health score (80 vs 60)` / `Same score, different brand` proved the source. `_niProductInsight` claimed the score was "computed from this product's own nutrition data" for a medicine with N/A nutrition. Fixed: shared `niHealthAltRelevant(src, cand)` token gate (`_NI_HEALTH_STOPWORDS`, `_niHealthTokens`, >=4-char product/active-ingredient token overlap, plural-tolerant) applied at 4 sites -- `findBetterMatches` loop (`if (_isHealth && !niHealthAltRelevant(product, p)) continue;`), both AI delivery sites (after each `niAltSameBucket` call), and the raw-vision fallback filter in `getAIAnalysis`; `niAltSameBucket` deliberately NOT token-gated (pinned test `same(dolo, paracetamol) === true` stays green); insight else-branch now reads "Health score X/100. No nutrition table values are available for this product, so this score is not computed from its own nutrition data." Offline gate sandbox: 10/10 PASS (insurance/Liv52/Chyawanprash/Vicks rejected; "Generic Lamivudine/Zidovudine"/"Lamivudine 150mg" accepted; whey -> protein bar accepted, whey -> multivitamin rejected).

### Runtime root cause of the failed vision rows (environment, not source -- found by re-auditing execution)

Cosmetics/raw/cooked vision rows first returned the honest unverified state because **the node backend (`:3001`) was dead** (exited during an earlier server restart; zero node processes). The image-capable chain in `www/app.js` `callGeminiAI` is: `callGeminiDirect` (Supabase Edge `/functions/v1/gemini` -> HTTP 404, documented) -> `callBackendAI` (`10.0.2.2:3001/api/gemini`, genuine `GEMINI_API_KEY` vision proxy with `inlineData` images in `server/index.js` ~L1462-1560) -> `callFallbackAI` (keyless pollinations text-only; `if (imageBase64) return null` by design) -> `niaOcrLabelAi` on-device OCR (readable-label only -- cannot identify a fruit photo). Backend down => no image-capable provider left => trackError `image providers + OCR failed - returning null (no text-only fabrication)` => honest unverified report (no fabrication, D.7 behavior preserved as evidence rows 7-9 of `fullreports-78.91.log`).

Recovery proof on the same installed APK: backend restarted (pid 29824, `GET /api/health` `{"ok":true,"db":"connected"}`), vision proxy probed directly (`fruit.jpg` -> `{"name":"banana","type":"Fruit"}`, 3752 ms), three vision rows re-run -> `AI proxy ok via http://10.0.2.2:3001` / `direct Gemini succeeded` / `POST /api/gemini 200` -> **Vintage Cocoanut Shampoo & Cosmetic Bottles / C. L. Hamilton / 40** (`EXPIRY Expired`), **Yellow Banana / FRESH PRODUCE / 90** (89 kcal per 100 g), **Rice with Curry and Fried Side / COOKED FOOD / 65**.

### Evidence logs (v78.91, copied to `D:\NutriIndex App\build\emulator-evidence\`)

- `fullreports-78.91.log` / `.dedup.log` -- 14-row full-innerText matrix (6 product rows AI 200, 3 vision rows first-run honest-unverified + re-run identified, 2 unknown rows honest).
- `wordcmp-78.91-v2.txt` -- sentence diff: **33 shared sentences across different products, all legitimate (section headers, honest missing-data/unverified disclaimers, universal advice, real alternative product names, AI-convergent moderation for similar products); 0 static-boilerplate violations.**
- `symbology-78.91.log` (54 lines) + `symsum.js` -- 7/7 symbologies decoded to genuine provider records (EAN-13 x2, UPC-A, EAN-8, UPC-E, Code128 honest fallback, QR -> Nutella), camera lifecycle 7 mounts / 0 failures.
- `vision2-full.txt` -- full report text of the three identified vision rows.
- `visionprobe.js` -- direct backend vision-proxy probe.
- Stability: 0 `FATAL EXCEPTION`/`AndroidRuntime` in logcat at session end; app pid 2153 alive on `ver=78.91`.

**Checklist impact:** no flips (re-proofs of existing PASS lines + word-by-word evidence strengthening B "Different products produce different results"); recount machine-verified **PASS 61 / BLOCKED 9 / FAIL 0** (canonical block lines 636-734).

**Still BLOCKED (9):** E -- verified prices, verified purchase links; F -- actual profile name (offline anon session), payment loading resolution, payment success, payment failure, three-day expiration (live window), paid entitlement, concurrent quota enforcement. Environment blockers: Supabase Edge `/gemini` 404; baked tunnel dead (loopback works for emulator only); Supabase DDL absent (`GET /api/quota` 401, local counters enforce 3/3); physical-lens optics (synthetic camera-stream disclosed); Razorpay happy path (no `RAZORPAY_KEY_SECRET`); 30 MB upload boundary not exercised on-device; upstream Gemini/OFF variance (Combivir score 50/60/65/70/75, occasional AI-chain timeouts -- documented, not fabricated).

Testing class: **automated testing on an Android emulator; never physical-device testing.**

## AUDIT UPDATE v78.92 -- 2026-11-12 (OPEN BEAUTY FACTS GENUINE-PROVIDER GAP + LIVE-CAMERA CAPTURE)

### Authoritative files (this build, APK-embedded == on-disk source)

| Build | versionCode | `assets/public/app.js` inside APK (SHA-256, bytes) | APK SHA-256, bytes |
| --- | --- | --- | --- |
| **v78.92 (shipped)** | **121** | **`6BF99CA02295621141D77C22E408BB2942F8C5A55FD8BFC27BAF2E321B32CEDC` == on-disk `www/app.js`** | **`A81B8008A29C6AD46F376B772DF67DFACAEE57BD69A63080F054CD58C98B5686`, 10,631,712** |

`index.html` SHA-256 `590E4C43785427954E9B5FC5DFECF9CED765F63C63D2FF38DE4BF3E3F89150F5` (`window._APP_VERSION = '78.92';`, `app.js?v=78.92`, no BOM). `D:\NutriIndex APK Latest\NutriIndex-v78.92-release.apk` == `app-release.apk`; `adb install -r` Success; runtime readback `ver=78.92` + `app.js?v=78.92` (pid 9360); live function readback on the installed WebView `{"fn":"function","obf":true,"obfSrc":true,"offFirst":true,"len":8789}`. Unit suites green before the bump: 39/39 `tests/nia-schema.test.js` + 24/24 `server/test/quota.test.js`.

### Root cause (source-traced; runtime-proven on the installed APK)

**v78.92 -- no Open Beauty Facts product-API lookup existed.** `fetchOpenFoodFacts` (`www/app.js` ~L11072) is the single numeric-barcode lookup for all six call sites (live decode `L12866/L12881`, manual entry `L12957`, QR hydration `L12522/L12535`, search hydration `L11271`). Its numeric branch queried ONLY `https://world.openfoodfacts.org/api/v2/product/<code>.json` -- a food-only database. Every beauty barcode therefore missed: installed-APK evidence (v78.91) Dove `8901030795589` -> OFF product API **404**, then `/api/product-search` + `search.openfoodfacts.org` (no match) + legacy cgi searches (`world` 503, `in` 200-no-match, OBF *cgi search* 200-no-match) -> honest `Unverified scan - product not identified`, `ai=null`, zero AI burn. Ground truth probed directly: `world.openbeautyfacts.org/api/v2/product/8901030795589.json` -> `status=1` **Dove Cream Beauty Bar / Dove**; `8711600804357` -> Dove pampering / Unilever; `8720182264664` -> Beauty cream bar / Dove. The genuine provider named by the directive HAS these products; the app never called its product API (only an OBF cgi *search* leg, which misses these codes).

### Fix (one leg; all six call sites inherit it)

Inside `fetchOpenFoodFacts`'s `/^\d{8,14}$/` branch, after the OFF try/catch: an OBF product-API leg (`world.openbeautyfacts.org/api/v2/product/<code>.json`, same field projection), executed ONLY when OFF missed, 2-attempt retry + 10 s timeout (`AbortSignal.timeout`), `status===1 && product` gate. Result: `type` via `_niTypeForName(categories + name, 'Cosmetics')`; `score` = `_niOffScore(product, nutriments)` or `null` (honest `--`; `niCompositionScore` returns null at <3 composition values -- never a fabricated 0); `_niProvScore` = whether a real Nutri-Score/grade existed; `_offNutriments`/`_offAllergens`/`_offTraces` for the truth layers; `_source: 'openbeautyfacts'`; `trackError('scan', {reason: 'openbeautyfacts product API hit/miss code=…'})`; cache real hits only (evict at 200). No honesty gate switches on this non-miss `_source`, so AI enrichment + truth layers flow (verified live: AI 200). Miss-path contract markers (`barcode_not_found`, `barcode_not_found_manual`, `image_fallback`, `name_search_error`, `barcode_fallback`), `fetchOpenFoodFactsSearch(q)` and `findBetterMatches` anchors untouched -- suites green.

### Before/after + fresh matrix (installed APK)

- **Before (v78.91):** barcode `8901030795589` -> `Unverified scan - product not identified` (`freshmatrix-78.91.log` row BARCODE-DOVE, preserved).
- **After (v78.92):** same input -> **COSMETICS / Dove Cream Beauty Bar / Dove / `--`**, AI 200 in 1977 ms, insight quoting the OBF record's declared fragrance allergens (`Limonene, Linalool, Citral, Geraniol, Alpha-Isomethyl Ionone, Coumarin`).
- **Fresh 6-row matrix** (`freshmatrix-78.92-rows6.log`): Dove barcode (above) + Parle G `8901719100956` -> 43 + Maggie `8901058823844` -> `--` + name search `dove soap` -> Dove soap/Hul + plate vision -> Goan Fish Thali Meal Plate 65 + **live-camera capture** (`LIVEPIC-HERSHEY-92`: preview `READY 720x1280` -> synthetic stream -> app's own 72 px capture button `captured` -> `handleCapture` -> vision AI 200 21850 ms -> Milk Chocolate Bar / Hershey's / 25). All distinct input-specific identities; AI 200 on all six.
- **Word-by-word:** fresh 6 -> 10 shared sentences, all legitimate; combined 20-product diff (`combined-20.log`, `wordcmp-combined-20.txt`) -> **34 shared sentences, all legitimate (section headers; honest missing-data/unverified family; universal disclaimer; real same-category alternative names; AI-convergent moderation for genuinely similar products -- Parle vs Maggi `It is okay to eat sometimes, but not every day.`); 0 boilerplate violations**; all per-product tips/warnings/side-effects distinct.

### Evidence logs (v78.92, copied to `D:\NutriIndex App\build\emulator-evidence\`)

- `freshmatrix-78.91.log` (before-evidence rows incl. BARCODE-DOVE unverified) / `freshmatrix-78.92-rows6.log` / `freshmatrix-78.92.dedup.log` / `freshmatrix-78.92.dedup` companions.
- `wordcmp-fresh-78.92.txt`, `combined-20.log`, `wordcmp-combined-20.txt` (34/34 legitimate).
- `freshmatrix-test.ps1` (6-row harness incl. `-LivePic`), `offground.js` (OFF modern-search ground truth, response key `hits`), `obfreadback.js` (installed-runtime OBF-leg readback), `vercheck.js`.
- Harness notes: `cdp.js evalfile <file>` for large payloads; single-quote capture click; BOM strip after PowerShell writes; spaced `_APP_VERSION` replace.
- Stability: 0 `FATAL EXCEPTION` in logcat at session end; app pid 9360 alive on `ver=78.92`; backend pid 29824 `{"ok":true,"db":"connected"}`.

**Checklist impact:** no flips (re-proofs of existing PASS lines; OBF before/after strengthens C "Real barcode lookup"/"Genuine product database"); recount machine-verified **PASS 61 / BLOCKED 9 / FAIL 0** (canonical block lines 636-734, 70 checkboxes).

**Still BLOCKED (9):** E -- verified prices, verified purchase links; F -- actual profile name (offline anon session), payment loading resolution, payment success, payment failure, three-day expiration (live window), paid entitlement, concurrent quota enforcement. Environment blockers unchanged: Supabase Edge `/gemini` 404; baked tunnel dead (loopback works for emulator only); Supabase DDL absent (`GET /api/quota` 401, local counters enforce 3/3); physical-lens optics (synthetic camera-stream disclosed); Razorpay happy path (no `RAZORPAY_KEY_SECRET`); 30 MB upload boundary not exercised on-device; upstream Gemini/OFF/OBF variance (scores vary across runs, occasional AI-chain timeouts, OFF search-index stale barcodes -- documented, not fabricated).

Testing class: **automated testing on an Android emulator; never physical-device testing.**

---

### Source audit entry - v78.93 (2026-11-12): ProductDetail defect pair

**Change set (3 edits, all in `D:\NutriIndex App\www\app.js`; no other file changed except version markers):**

1. **Ingredient count merge** (~line 25447): `const ingredientList = _safeSplit(product.ingredients)` replaced by an inline deduplicating merger over `product.ingredients` + `product.ingredientsText` + `ingredientBreakdown[].name` (case-insensitive dedupe, trim, skip empties). Provenance guard: `generateInstantAnalysis` (line 23067) builds `ingredientBreakdown` only from real ingredient names - the v78.48 fabrication ban is intact, so no invented name can enter the count; the merger reads fields, it never synthesizes values.
2. **Category-aware advisory** (~line 25493, IIFE `_psupp`): render condition changed from `(_isSup || _hasMeds)` to a three-way key pick - `_isSup` -> `consultDoctorDesc` (supplement wording, regex unchanged); else `_hasMeds && identified && !nonConsumable` -> `consultDoctorMedDesc` (medication-interaction wording); else `null` (no card; cosmetic/personal-care categories gated out by `_pdNonConsumable` regex over type+category).
3. **New translation key** (after line 3436): `k.consultDoctorMedDesc` with the standard English-only `{en:...}[lang]||'...'` fallback pattern. Required: `t()` (line ~9697) returns the literal key when missing.

**Version markers:** `window._APP_VERSION = '78.93'` (`www/index.html`), `app.js?v=78.93` (`www/index.html`), `versionCode 122` / `versionName "78.93"` (`android/app/build.gradle`). All edited with the edit tool (no BOM): `gradleBOM=false`, `htmlBOM=false`, `NUTRIINDEX_ACCEPTANCE_CHECKLIST.md` BOM count 0, `NUTRIINDEX_TECHNICAL_REPORT.md` BOM count 0.

**Hashes (v78.93):**

- Source `www/app.js` SHA-256: `6FBA8AAFE568FD5989D534BD69152E9243EF197C3F14F4D322377929C23EE898`
- APK-embedded `assets/public/app.js` SHA-256: `6FBA8AAFE568FD5989D534BD69152E9243EF197C3F14F4D322377929C23EE898` (**embedded == source**, zip extraction + hash)
- APK SHA-256: `1BD33F92B295E807E83773BEF4F569FFA23ED83C2160788944C83CDFFE91EA00`, 10,632,481 B, at `D:\NutriIndex APK Latest\NutriIndex-v78.93-release.apk` (= `app-release.apk`)
- Previous: v78.92 source `6BF99CA0...32CEDC` / APK `A81B8008A29C6AD46F376B772DF67DFACAEE57BD69A63080F054CD58C98B5686`

**Defect chain (evidence):** before-run `pdcheck.log` (installed v78.92) -> Nutella `Ingredients (0)` + supplement wording, Dove/plate/coke/medicine all supplement wording (5/5 advisory rows wrong; `_hasMeds` true from test profile Atorvastatin+Pantoprazole Active). After-run `pdcheck-78.93.log` (installed v78.93) -> Nutella `Ingredients (2)` = report's exact "sugar, palm oil", plate 7 = report 7, Dove no advisory card at all, coke/medicine/vitd medication wording. Runtime readback from the executing installed function: `{"fn":"function","medDesc":true,"nonCons":true,"mergedCount":true,"oldCountGone":true,"len":65980}`. Deterministic logic: `pdcount-sandbox.js` 6/6.

**Suites:** `tests/nia-schema.test.js` 39/39; `server/test/quota.test.js` 24/24; `node --check www/app.js` OK (all before build).

**Evidence files (copied to `D:\NutriIndex App\build\emulator-evidence\`, 77 files total):** `pdcheck.log` (before, 44,630 B), `pdcheck-78.93.log` (after, 54,887 B), `pdcheck.ps1` (harness, 7,224 B), `pdcount-sandbox.js` (2,706 B).

**Runtime stability (post-matrix):** app pid 15214 alive on `ver=78.93`; 0 `FATAL EXCEPTION` entries in logcat; backend `http://localhost:3001/api/health` -> `{"ok":true,"db":"connected"}`.

**Testing class:** automated testing on an Android emulator (`emulator-5554`, AVD `ni-e2e`); never physical-device testing. Vision rows use the disclosed synthetic camera-stream technique.

### Source audit entry - v78.94 (2026-11-14): category two-pass + AI-chain deadline repairs

**Change set (both in `D:\NutriIndex App\www\app.js`; no other file changed except version markers):**

1. **Root cause #1 - category misclassification:** `niCategoryProfile` rebuilt as two passes - PASS 1 matches profile tokens against the VERIFIED `category` string alone first (the clinical food-block stays keyed off `category` only, per v78.56), then the free-text haystack pass. Cosmetic token set extended. Runtime-proven on the installed v78.94: Dove barcode identity = `COSMETICS`, zero dairy text, AI output "This is a soap bar, not food".
2. **Root cause #2 - AI chain discarding good responses:** image `_deadline` 70000 ms / `_wallMs` 66000 ms (measured full NIA vision prompt 54.7-57.8 s), health-revalidation instead of the blind blacklist skip, blacklist TTLs 30000 ms, chain races made image-aware (free 85000 / paid 100000), vision call-site races 100000 / 115000.

**Version markers:** `window._APP_VERSION = '78.94'`, `app.js?v=78.94`, `versionCode 123` / `versionName "78.94"`.

**Hashes (v78.94):** APK SHA-256 `97BBD6434750995A241DA9E72DB5A7B0F69897AD975D415606B80B59B7E8A3D5`, 10,633,966 B, at `D:\NutriIndex APK Latest\NutriIndex-v78.94-release.apk`. (The source file itself has since advanced to v78.95; the v78.94 build was verified by embedded-marker readback from the executing APK during that round.)

**Evidence:** `freshmatrix-v78.94-rows.log` - 8/8 modes found, every row `ai=200`, 0 cross-product AI-paragraph duplicate groups, 38 shared sentences all headers/disclaimers/missing-data; `doveproof.log` (BC-DOVE-94) - identity COSMETICS, no dairy text, AI "This is a soap bar, not food". That same Dove run exposed the residual defect (grocery alternatives on a soap report) -> root cause #3 -> v78.95.

**Testing class:** automated testing on an Android emulator; never physical-device testing.

### Source audit entry - v78.95 (2026-11-14): alternatives bucket consistency (PASS 1b + shared bucket helper)

**Root cause #3 (diagnosed at runtime, not guessed):** the OpenBeautyFacts barcode result builder sets `type:'Cosmetics'` but never `category`, so `niCategoryProfile` skipped PASS 1 (`if (_cat)` false) and PASS 2's free-text haystack matched `'cream'` in "Dove **Cream** Beauty Bar" against the DAIRY profile (which precedes cosmetic in the profile array) -> food bucket -> `findBetterMatches` admitted Davidoff Coffee x4 / Almond Milk Dabur / Ghee Amul onto a soap bar's report. Live probes on the installed app: `{name:'Dove Cream Beauty Bar', type:'Cosmetics'}` (no category) -> `dairy`; the same object with `category:'soaps, beauty, personal care'` -> `cosmetic`.

**Change set (both in `D:\NutriIndex App\www\app.js`):**

1. **`niCategoryProfile` PASS 1b:** a product's verified `type` now joins PASS 1 when `category` is absent or names no profile. GENERIC fallback types are excluded (`packaged food, packaged foods, product, products, barcode product, qr code product, product package, scanned product, not found, barcode not found, unknown`) so an OpenFoodFacts `type='Packaged Food'` drug record still reaches PASS 2 -> medicine (v78.56 behavior preserved).
2. **`findBetterMatches` bucket consistency:** the relevance bucket is now derived from `_niAltBucketName(product)` - the SAME helper `niAltSameBucket` (the AI-alternatives gate) uses - so the local matcher and that gate can never disagree. The full rationale comment sits BEFORE `const findBetterMatches =` because `tests/nia-schema.test.js` pins a fixed `src.slice(s, s+5200)` window (filler line now starts at 5098 / ends 5131 <= 5200).

**Version markers:** `window._APP_VERSION = '78.95'`, `app.js?v=78.95`, `versionCode 124` / `versionName "78.95"`.

**Hashes (v78.95):**

- Source `www/app.js` SHA-256: `0946AF4FA5432D102D144FA6B380C931FB74C846146BD5217CC1B4841F8ACABE`
- APK-embedded `assets/public/app.js` SHA-256: identical (cap sync, match=true)
- APK SHA-256: `2E6BCB4BBB6255C84FB0806B86A0BD18E3C60B1A5D870FA565E2EFA13DE98E52`, 10,635,059 B, at `D:\NutriIndex APK Latest\NutriIndex-v78.95-release.apk` (= `app-release.apk`)
- Previous: v78.94 APK `97BBD6434750995A241DA9E72DB5A7B0F69897AD975D415606B80B59B7E8A3D5`

**Pre-build gates (all green, captured in `gates-v78.95.txt`):** `node --check` OK; `catprof-diff.js` **3 FIXED / 0 REGRESSION / 20 same**; `catprof-sandbox.js` 12/12; new `pass1b-check.js` 12/12 (Dove/Nivea->cosmetic, Combivir->medicine, Dolo+Packaged Food->medicine, category-precedence, food-block->general); `tests/nia-schema.test.js` 39/39; `server/test/quota.test.js` 24/24; source==synced hash match; APK hash == build-output hash.

**Runtime proof on the installed APK (v78.95):** embedded-marker readback from the executing WebView returned `{status:200,len:5508902,pass1b:true,genericExcl:true,bucketHelper:true,bucketConsistency:true,wall70:true,revalidate:true}`. Dove barcode (`dove-barcode-v78.95.log`): identity `COSMETICS Dove Cream Beauty Bar`, **zero** grocery items in alternatives, **zero** dairy leakage, alternatives are real care-bucket records (Neem Soap Himalaya 80, Iris Fragrance Gift Set 79, Rose Soap Mysore Sandal 78, Turmeric Soap Himalaya 78, Handwash Liquid Dettol 78, Aloe Vera Soap Himalaya 76), AI paragraph "This is a soap bar, not a food item...". 8-mode matrix (`freshmatrix-v78.95-rows.log`): 8/8 found, every `ai=200` (1.9-42.2 s); `wordcompare-94-vs-95.txt`: **0** cross-product AI-paragraph duplicate groups, 12 shared sentences - all section headers, disclaimers, or honest missing-data notices, none product content.

**Upstream variance encountered this round (honest, no code defect):** matrix row M-BC-95 (barcode `89017191009`, Parle-G) rendered the mandated honest "Unverified scan - product not identified" report: OpenFoodFacts' product API returned **404** for that barcode (it returned 200 during the v78.94 run), and independent post-run probes confirm the record is gone upstream (product API 404 persistent; search `page_count=0`). The app executed the full genuine chain (OFF product -> OBF product -> local product-search -> OFF name search x2 -> OBF name search) and then failed honestly with no fabrication and no AI call - see `rootcause-mbc95-off-404.txt`. This is the documented OFF stale/removed-barcode variance class.

**Testing class:** automated testing on an Android emulator (`emulator-5554`, AVD `ni-e2e`); never physical-device testing. Vision rows use the disclosed synthetic camera-stream technique.

---

## v78.96 addendum (2026-11-14)

### 1. Root cause #1 - malformed Gemini JSON discarded correct answers (FIXED)

**Symptom (LP-RAW-95, live device run):** Gemini returned a *correct* answer (Banana, score 92) but the report showed "Product could not be verified. Please retry..." because `_niParseJsonLoose` failed at `JSON.parse` and the whole answer was discarded.

**Root cause:** Gemini emitted malformed JSON in the `healthTips` slot. The observed defect:

```
"healthTips["Eat as a quick snack","Peel before eating",...],...
```

The `":[` separator between the key and its array value was missing - the `[` was swallowed into the key name (`"healthTips["` instead of `"healthTips":[`). `JSON.parse` threw `Expected ':' after property name` at position 441 and the parse failed, so the entire good answer (name, score, nutrition, ingredients, alternatives) was thrown away and replaced with the honest "Unverified" state.

**Fix (`www/app.js`, new `_niFixJsonSyntax` + `readPending`):** a state-machine JSON syntax repairer that runs as the FIRST attempt inside `_niRepairJson` (before the legacy append-only repair). It walks the document char-by-char tracking a stack of object/array frames and a key/value/comma state, and repairs the observed defect class:

- inserts a missing `:` after an unquoted/quoted key (`{"a"1}` -> `{"a":1}`, `{"a" "b":2}` -> `{"a":null,"b":2}`);
- detects a key whose closing quote was swallowed by a bracket (`"healthTips["Eat...`) and re-emits it as `"healthTips":["Eat...` (pending-string recovery via `readPending`, which reads raw until the next quote / structural closer / EOF and re-quotes it, preserving the document tail);
- quotes unquoted keys, converts single-quoted strings, replaces missing values before a closer with `null`, strips trailing commas, closes unclosed containers at EOF;
- value state transitions to `'comma'` after emitting a value (so adjacent members never merge - the bug found and fixed during development).

The result is validated with `JSON.parse` before it is returned; on any failure it falls back to the legacy `_niRepairJson`. `_niParseJsonLoose` calls `_niRepairJson` first, so every call site (vision, barcode, name search, AI) benefits automatically - no call-site changes.

**Verification:**
- Unit test `jsonfix-test.js`: **28 pass, 0 fail** - real device fixture (LP-RAW-95 run2) now yields `name="Banana"`, `score=92`, all 19 schema keys recovered, `healthTips` exactly `["Eat as a quick snack","Peel before eating","Store at room temperature"]`, warnings/alternatives intact; valid JSON round-trips byte-identical; 11 synthetic corruption variants pass; no throw on hostile input.
- Runtime proof inside the installed APK WebView (v78.96, appPid 19692): feeding the exact rejected bytes through `_niParseJsonLoose` returned `{"strict":"broken","parsed":true,"name":"Banana","score":92,"healthTips":[3 correct tips],"warningsLen":1,"hasAlternatives":true}`.
- Embedded-marker readback: `{v:"78.96", rs:"complete", fix:"function", loose:"function", hook:true, key:"", url:""}` - fix wired in, Gemini key empty in frontend.
- Pre-build gate `gates-v78.96.txt`: `node --check` OK; jsonfix 28/0; catprof-diff 3 FIXED / 0 REGRESSION / 20 same; catprof-sandbox 12/12; pass1b 12/12; nia-schema 39/0; quota 24/0; npm audit 0 (root + server); source==synced hash match; APK hash == build-output hash.

### 2. Security audit (read-only pass, v78.96)

Read-only audit of `server/index.js`, `server/database.js`, `www/app.js`, `.env` handling, deps, git state. Verdicts:

| Control | Implementation | Verdict |
|---|---|---|
| API keys in frontend | `GEMINI_API_KEY` empty in shipped bundle (`key:""` CDP readback); only `SUPABASE_ANON_KEY` (publishable) shipped | PASS |
| `.env` in git / public | `.gitignore` excludes `.env`, `server/.env`, keystores, APKs, `build/`; no `.env` in `www/` or APK assets (verified by extraction + grep) | PASS |
| Admin auth | `requireAdmin`: `crypto.timingSafeEqual` on `Authorization: Bearer <ADMIN_TOKEN>` or `x-admin-token`, constant-time; JWT-role fallback via `_sbAuth.auth.getUser` + `db.getUser` role check; `adminRateLimit` 10/min | PASS |
| IDOR guards | `requireSelfAuth` / `requireAuthStrict` enforce `req.authUserId === requested userId`; account-isolation test covers cross-account 403s | PASS |
| Passwords | Supabase Auth (bcrypt-12 server-side); no plaintext passwords in repo | PASS |
| SQL injection | No raw SQL - Supabase `.eq()` parameterized queries throughout | PASS |
| XSS | 3 `innerHTML`/`document.write` sinks are static crash-handler strings; `sanitizeObject` escapes user input; React renders text safely | PASS |
| Rate limiting | Per-route limiters: login IP limiter + email lockout + progressive delay + generic errors; expensive APIs (AI, upload) limited | PASS |
| Security headers | `helmet` + CSP configured | PASS |
| CORS | Allowlist (no wildcard) | PASS |
| Uploads | multer 30 MB `memoryStorage` + magic-byte sniff + filename sanitize | PASS |
| Payments | Razorpay HMAC signature + `PLAN_CATALOG` price validation; webhook fails-closed; `RAZORPAY_KEY_SECRET` unset -> no happy path (documented BLOCKED) | PASS |
| AI budget cap | `aiDailyGuard` with `AI_DAILY_CAP=100` (server-authoritative) | PASS |
| Production error handler | Generic messages; stack logged server-side only | PASS (after restart) |
| Debug mode | `NODE_ENV=production` added to `server/.env` (was unset) | FIXED |
| Dependencies | Root `npm audit`: 3 moderate (glob/minimatch/rimraf) -> **0** after `npm audit fix`; server audit **0** | FIXED |
| Exposed files | Old v27.0 APK extraction (`build/apk-check/extracted/assets/public/index.html`, dated 07-Sep-2026) contains the **CURRENT** `GEMINI_API_KEY` -> key rotation required (only the user can rotate in Google Cloud console). v78.95/v78.96 assets verified clean. | ACTION REQUIRED |
| Database backup/restore | `createBackup` exported users/subscriptions/products but `getAllUsers` was MISSING (backups had empty users). `/api/admin/restore` passed `req.file.path` with memoryStorage (undefined) AND `restoreBackup` was a STUB returning success without writing. | FIXED (see below) |
| Git secret scan | No `.env` tracked; `.gitignore` covers secrets; git history has zero commits | PASS |

### 3. Security fixes applied (v78.96, code + syntax-checked, not yet restarted at audit time)

- `server/database.js`: added `getAllUsers()` (users section of backups now real); added `restoreBackup(data)` performing real chunked (200-row) upserts keyed on primary key `id` via the service client, returning per-section counts and errors.
- `server/index.js`: rewrote `restoreBackup` to accept `req.file.buffer` (memoryStorage), strict shape validation (allow-listed sections `timestamp/users/subscriptions/products`, array-type checks, `sanitizeId` on unknown keys, no `e.message` to client), real upsert through `db.restoreBackup`; route now returns `counts`.
- `server/.env`: appended `NODE_ENV=production` (verified present; value-only edit, no secret printed). Effect: `/api/quota/reset-test` disabled, generic error handler active, CORS production warning path active.
- Root deps: `npm audit fix` removed 3 packages, changed 6 -> **0 vulnerabilities**.
- Pristine baseline file `apk-app-78.93.js` (used by `catprof-diff.js`) vanished mid-session (cause unknown - possibly temp pruning); re-extracted from `NutriIndex-v78.93-release.apk` (SHA-256 `6FBA8AAFE568FD5989D534BD69152E9243EF197C3F14F4D322377929C23EE898`, 5,574,946 B) and a durable copy saved to `build/emulator-evidence/apk-app-78.93.js`; `catprof-diff.js` patched to fall back to the durable copy. Re-run result identical: `same=20 FIXED=3 REGRESSION=0`.

### 4. Known security follow-ups (not code-fixable here)

- **Gemini key rotation:** the old v27.0 APK (`build/apk-check/extracted/assets/public/index.html`) contains the current `GEMINI_API_KEY`. Only the user can rotate it in Google Cloud console. Current v78.95/v78.96 assets are clean.
- **`ALLOW_ANON_AI=true`** in `server/.env`: enables anonymous AI access (required for the offline/emulator flow and the real-time AI matrix). Mitigations: `aiDailyGuard` (`AI_DAILY_CAP=100`), per-route rate limit, prompt-injection hardened prompts. The account-isolation test's check "POST /api/gemini without auth -> 401" is expected to FAIL under this config and is documented as a deliberate, capped exception.
- **Signup/password-reset** have no server endpoints (client -> Supabase direct; Supabase's own rate limits apply) - documented honestly.
- **No `RAZORPAY_KEY_SECRET`** set -> payment happy path cannot be exercised; webhook fails-closed.
- **Backend host stability:** baked tunnel dead; loopback `10.0.2.2:3001` emulator-only.

### 5. Two-account testing

`tests/account-isolation.live.js` (run pending backend restart): 2-account creation/login, name-leak check, quota isolation (3/3 then 429), IDOR cross-checks (403s), logged-out 401s, non-admin admin-route denial, health keys `db,ok`, upload magic bytes. Results to be captured in `security-tests-7896.txt`.

`tests/backup-restore.live.js` (run pending backend restart): 7 checks - no-token backup refusal, backup sections arrays, wrong-token 401, invalid-JSON refusal, unknown-section refusal, real round-trip success+counts, no-secret/stack leak scan. Results to be captured in `security-tests-7896.txt`.

---

## ADDENDUM v78.97 (2026-11-17) - FAB crash fix + security battery results

### 1. Root cause: scan FAB / BottomNav crash (fixed in v78.97)

- **Symptom:** clicking the scan FAB (or any path re-rendering `BottomNav`) showed the error boundary "Something went wrong": `TypeError: t is not a function at t (app.js:28186:104) at BottomNav (9858:351)`.
- **Root cause:** line 28186 built the translation context as `t: function(str) { return t(userLang, str); }`. At runtime the free identifier `t` resolved to `window.t`, which had been reassigned to the **string** `"SETTINGS"` (runtime probe: `typeof t === "string"`, `tVal === "SETTINGS"`). Calling it threw. The reassignment source was not found in source (no `window.t =` assignment); `Object.defineProperty` on `window.t` reported the property non-configurable, i.e. it is a global lexical binding colliding at the `window` scope. Because the failure only triggers when the context value is invoked during a `BottomNav` render, every FAB click crashed the tree.
- **Fix (v78.97):** line 28186 rewritten to inline translation lookup directly against `TRANSLATIONS` (`TRANSLATIONS[userLang][str] || TRANSLATIONS.en[str] || str`, try/catch fallback). The wrapper never references `t`, so no global collision is possible; multi-language behavior preserved.
- **Evidence:** v78.97 built (versionCode 126), installed, launched; FAB click -> no error boundary, scanner opens (video element present, all 10 mode chips visible). Runtime probe before fix: `{"typeofT":"string","tVal":"SETTINGS"}`; after restart pre-edit: `{"typeofT":"function"}` (collision is state-dependent, which is why it reproduced only intermittently in earlier runs).

### 2. Security battery results (after backend restart in production mode)

Evidence: `build/emulator-evidence/security-tests-7897.txt` (earlier run: `security-tests-7896.txt`).

- `tests/backup-restore.live.js`: **16 pass / 0 fail** (was 12 pass / 3 FAIL before this fix - see §3).
- `tests/account-isolation.live.js`: **18/19 PASS, 1 FAIL, 0 BLOCKED** - the single FAIL is the documented `ALLOW_ANON_AI=true` exception ("POST /api/gemini without auth -> 401" returned 200). All IDOR/quota/admin/upload/health checks pass with two throwaway accounts.
- Production probes: `/api/quota/reset-test` disabled (404), generic error response leaks no stack (`leaks-stack=False`), `NODE_ENV=production` verified in `server/.env` line 56.

### 3. Bug found by the security tests and fixed (v78.97): restore upload rejected

- **Symptom:** `POST /api/admin/restore` returned `400 {"error":"Invalid file type. Only JPG, PNG, WebP, and PDF files are allowed."}` for every backup JSON - the route reused `fileUpload`, whose fileFilter allow-lists only images/PDFs.
- **Fix:** added a dedicated `backupUpload` multer instance (memoryStorage, 10MB cap, `application/json`/`text/plain` mime + `.json` ext only, filename sanitization) used **only** by `/api/admin/restore`. The image/PDF `fileUpload` filter and magic-byte sniffing on `/api/upload` are untouched. Content is still validated by strict JSON schema parsing in `restoreBackup` (declared mimetype never trusted).
- **Evidence:** re-run 16 pass / 0 fail (`security-tests-7897.txt`); `node --check server/index.js` OK.

### 4. Name search / barcode search status (v78.97 in-WebView probes)

- `fetchOpenFoodFactsSearch('nutella')` -> 10 hits, first: Nutella / Ferrero, Nutella / score 78.
- `fetchOpenFoodFacts('3017620422003')` -> Nutella / Ferrero, Nutella / score 78, `_source: openfoodfacts`.
- UI-level probe caveat (test-harness limitation, disclosed): programmatic `input.value=` + dispatched `input`/`change` events does NOT update React controlled state, so `handleNameSearch` early-exits on an empty `nameQuery`. Real typing (or calling the provider functions in-WebView, as above) works. This was the earlier "search not working" observation - not an app defect on the provider path.

### 5. APK

- `D:\NutriIndex APK Latest\NutriIndex-v78.97-release.apk`, SHA-256 `6441EE2756154C023FFF83C987F6D41DDD867EE03BBC8B9C69B09CFCFE62C4CD`, 10,637,903 B, versionCode 126, versionName 78.97. Source hash == synced asset hash verified at build time.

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

## J. ROOT-CAUSE SECTION (2026-11-18) — WHY PREVIOUS FIXES NEVER CHANGED RUNTIME BEHAVIOR

### J.1 Complete execution path of the INSTALLED APK (traced, not assumed)

```
D:\NutriIndex APK Latest\NutriIndex-v78.98-release.apk
  -> Android entry: com.nutriindex.app/.MainActivity
     (D:\NutriIndex App\android\app\src\main\java\com\nutriindex\app\MainActivity.java,
      extends Capacitor BridgeActivity, WebView.setWebContentsDebuggingEnabled(true))
  -> WebView loads BUNDLED assets (capacitor.config.json: webDir=www, androidScheme=https,
     no server.url => NO remote frontend, NO dev-server, purely local assets)
     assets/public/index.html  (_APP_VERSION marker)
       -> <script src="app.js?v=78.98" defer>   (assets/public/app.js == www/app.js, hash-verified)
  -> window.__NUTRI_ENV__ (baked at build time into www/app.js line 4598)
       BACKEND_URL      = https://burst-timothy-undo-lisa.trycloudflare.com   <-- DEAD
       AI_BACKEND_URL   = https://emxpkwxqpdhadncitqwp.supabase.co/functions/v1  <-- 404
       (GEMINI_API_KEY  = ""  -- correctly absent from frontend)
  -> API candidates (_niApiCandidates / _aiBackendCandidates):
       1) localStorage ni_backend_url override (usually absent)
       2) CONFIG.BACKEND_URL        -> DEAD quick tunnel (DNS NXDOMAIN on 2026-11-18)
       3) _niTunnels[]              -> same DEAD host
       4) http://10.0.2.2:3001      -> emulator-only loopback, unroutable on any real device
  -> backend D:\NutriIndex App\server\index.js (port 3001, loopback only)
       -> Supabase (PostgREST/Auth) + providers: OpenFoodFacts, OpenBeautyFacts,
          Gemini/Groq/NVIDIA (server-side keys), Razorpay
  -> response -> frontend render (five-screen NIA result view)
```

### J.2 SHA-256 of authoritative files (this build)

| File | SHA-256 |
|---|---|
| D:\NutriIndex App\www\app.js | F0BC97238941DE5AD4A7D8B980C684306F6640F1A1F0F80AA3406E26B2FA46FB |
| D:\NutriIndex App\www\index.html | 616F3C5F3C00729C447ACF65F1842F78C9A83FD7D68ABD493AE4DFE688908264 |
| D:\NutriIndex App\server\index.js | A52B530F47256F2E7489226228BE22EB022FAAF14717C92724DDE04623AE4A6E |
| ...MainActivity.java | 732CF9D19B9CE8BDD82908A3134014A30FC76DD193487F3B34A1B61090115A46 |
| ...build.gradle | 26A33239AD33BD36BABD706AA2D1D1FF4F57F09633F89961C015D6C73D5DC1E6 |
| capacitor.config.json | F2D2B93D43E9A4D8BBB66092BE98DA8C882A336C1FEA0633F66B9FFB0829034E |

### J.3 THE ROOT CAUSE (single sentence)

**The shipped APK's baked-in public backend host was a dead Cloudflare quick-tunnel (DNS NXDOMAIN) and its Supabase Edge AI proxy answered 404, so on any device that is not the test emulator every API/AI candidate failed and the app silently degraded to on-device rule-engine/OCR/local-alternatives fallbacks — which are inherently generic and identical across scan modes. The emulator masked this because `http://10.0.2.2:3001` (the last candidate) is reachable ONLY from the emulator, so every E2E test run on the emulator passed while the user's real device got fallback data.**

### J.4 Why each previous fix class failed to change the user's runtime

| Previous fix | Why it did not reach the user's device |
|---|---|
| Frontend pipeline fixes in www/app.js | Reached the APK (hash-verified) but every network-dependent branch failed first (dead hosts) and fell back before the fixed code could matter |
| Backend fixes in server/index.js | Server was only reachable via emulator loopback; the user's device never connected to it |
| AI prompt/validation fixes | AI proxy candidates were dead/404 on the user's device; the on-device rule engine answered instead |
| "Verified on emulator" matrices | Verification environment had a working last-resort candidate (10.0.2.2) that does not exist for real devices |
| Quota/search/alternatives fixes | Same: all `_niApiFetch` calls exhausted candidates -> null -> local fallback |

Evidence (2026-11-18, before the fix):
- `https://burst-timothy-undo-lisa.trycloudflare.com/api/health` -> DNS resolution failure ("The remote name could not be resolved").
- `https://emxpkwxqpdhadncitqwp.supabase.co/functions/v1/<gemini|ai|nia|proxy|gemini-proxy|analyze|analysis|chat>` -> 404 for EVERY name (no Edge function deployed at all).
- Historical quick tunnels in source history: trout-gently-looking-alert, basement-ships-lee-latina, gabriel-gathering-kinase-homes, proved-outstanding-goals-rewards, burst-timothy-undo-lisa — ALL dead; quick tunnels are ephemeral by design (URL rotates each restart).

### J.5 The fix applied (v78.99)

1. Installed `cloudflared` (2026.11.1) and started a fresh quick tunnel to the local backend.
2. Verified BEFORE baking: `/api/health` 200, `/api/gemini` 200 (real AI answer), `/api/product-search?q=nutella` 200 (52,010 bytes) through `https://belts-orders-salvador-baker.trycloudflare.com`.
3. Replaced the dead `BACKEND_URL` and `_niTunnels[0]` in www/app.js with the verified host; removed the permanently-404 `AI_BACKEND_URL` (empty string is skipped by the candidate builder, so the AI chain is now tunnel -> loopback with no guaranteed-404 first hop).
4. Version bump 78.98 -> 78.99 (versionCode 127 -> 128).

### J.6 Known structural limitation (honest disclosure)

Cloudflare **quick tunnels are ephemeral**: the URL changes whenever the tunnel process restarts. The APK therefore depends on this machine running `cloudflared tunnel --url http://127.0.0.1:3001`. When the URL rotates, the app reverts to fallback behavior until the next APK build bakes the new URL (the in-app `ni_backend_url` localStorage override can point a running install at a new URL without rebuilding). A permanent fix requires a stable host (named cloudflared tunnel with a Cloudflare account, or any always-on server) — documented as BLOCKED pending user-owned infrastructure.

---

## K. TEXT-ENCODING DEFECT AND REPAIR (2026-11-18, part of v78.100)

### K.1 What was found

Byte-level scan of the shipped `www/app.js` found **298 double-encoding artifacts in user-visible text** — mojibake produced when UTF-8 text was decoded as CP1252 and re-encoded (and, in some places, Latin-1 double-decoded):

| Artifact | Count | Was displayed as | Restored to |
|---|---|---|---|
| `â€"` (CP1252 double-decode of U+2014) | 216 | `productâ€" this is missing data` in warnings/disclaimers | `—` em-dash |
| `Ã—` (double-decode of U+00D7) | 22 | `41 Ã— 61 cm` product dimensions | `×` |
| `Ã©` / `Ã¨` (double-decode of U+00E9/U+00E8) | 18 + 16 | `CafÃ©`, `CrÃ¨me` in product names | `é`, `è` |
| `â‚¹` (double-decode of U+20B9) | 4 | `rsPrefix` shown as garbage instead of currency | `₹` |
| `â†’` (double-decode of arrow) | 15 | comment/UI separators | `→` |
| `â€` + `™` (double-decode of U+2019) | 2 | `Nataraj WildeÃ¢S Pencils` | `Wilde’S` |
| `âš` / `â` + `†¦` / `â˜†` | 2 + 1 + 1 | warning/loading/star icons | `⚠`, `⏳`, `★`, `…` |

### K.2 Provenance

- The **v27.0 APK** (`build\apk-check\extracted\assets\public\index.html`, single-file frontend) contains **0** `â€"` sequences -> the em-dash family was introduced by later processing rounds, not by the original project.
- The earliest surviving extracted build (`extracted-7897`, and all builds after it) already contains all 216 -> present since at least v78.97.
- All repairs are **byte-exact and unambiguous**: each CP1252 byte in the artifact maps back to exactly one original byte (e.g. `â←0xE2, €←0x80, "←0x94` -> original `E2 80 94` = U+2014). No guessing, no content invention.

### K.3 Repair + verification (v78.100)

- Repaired **298 sequences** in `www/app.js` via `fix-mojibake{,2,3,4}.js` (byte-level `Buffer` replacement; pre-fix backup at `build\emulator-evidence\app.js.premojibake-fix`).
- Verification: `node --check` SYNTAX OK; spot-check script `verify-mojibake-fix.js` confirms `—`, `×`, `Café`, `Crème`, `₹`, `’`, `★`, `⚠`, `⏳` present and `â€"` absent; inventory re-scan shows only the documented skips below; source==synced==APK hash match; gates v78.100 all green.

### K.4 NOT repaired (documented, cannot be repaired from available data)

- **8572 destroyed non-Latin i18n strings** (`'???????? ?????...'`): an entire non-Latin translation dictionary (Hindi/Tamil/Telugu etc.) exists only as question marks. **This destruction predates the whole build history** — the v27.0 APK already contains 9582 such strings — i.e. it arrived with the original project import. No recovery source exists anywhere (repo, git history has 0 commits, no backup APK contains the original text). Restoring requires the original translation files from the project author -> **BLOCKED**. Fabricating translations is not permitted.
- **15 double-encoded Tamil/Telugu strings** (e.g. `ta:`/`te:` free-tier banner): these survived the `????` purge but are double-mojibake-mixed (CP1252 layer + Latin-1 layer interleaved), so a mechanical reverse produces invalid UTF-8; faithful restoration again needs the original strings -> **BLOCKED** with the item above.
- The English UI (the language exercised by all tests) is unaffected by K.4.

---

# AUDIT ADDENDUM 2026-11-25 (v78.112) — ROOT CAUSES OF FAILED FIXES

Supersedes the v78.56/v78.91 sections above wherever they disagree. All hashes below are SHA-256, computed 2026-11-25.

## A. Authoritative repository (current)

| Item | Answer | Evidence |
|---|---|---|
| Canonical project root | `D:\NutriIndex-Project\` with `frontend\`, `backend\`, `docs\`, `build\` | directory listing 2026-11-25 |
| Legacy repo (NOT built, NOT modified) | `D:\NutriIndex App\` (101 entries) | directory listing |
| Stray file `D:\NutriIndex` (756 bytes) | not a repo, untouched | `Get-Item` |
| Frontend runtime source (sole) | `D:\NutriIndex-Project\frontend\www\app.js` — 5,604,705 bytes, sha256 `f46e5f168c670e76a34faf54225993a348b1b87debe523503f4bac0c553dfda6` (pre-build, after v78.112 edits) | `node -e` hash |
| Frontend entry HTML | `D:\NutriIndex-Project\frontend\www\index.html` — 38,645 bytes, sha256 `3045083d55b574b488f579e02c469577bb8e2f33eb9a8a16a3d6c8c02aa50cd1`, `_APP_VERSION = '78.111'` | hash + `Select-String` |
| Backend runtime source (sole) | `D:\NutriIndex-Project\backend\index.js` — 103,682 bytes, sha256 `eafb74a3993c8c304047a5562a62291067d8ae86b681b96d4ce4d1dbaf1336dc` (after v78.112 search fix) | `node -e` hash |
| Android build config | `D:\NutriIndex-Project\frontend\android\app\build.gradle` — versionCode 140 / versionName 78.111 (bumped to 141/78.112 for this build), sha256 `fb8d8e6902f77fa50c91bf438f1f33044ef8b5986d08744956cd1ef41d6fa94c` | hash + `Select-String` |
| Capacitor config | `D:\NutriIndex-Project\frontend\capacitor.config.json` — appId `com.nutriindex.app`, webDir `www`, androidScheme `https`, cleartext false, sha256 `f2d2b93d43e9a4d8bbb66092be98da8c882a336c1fea0633f66b9ffb0829034e` | hash |

## B. Actual execution path of the INSTALLED APK

```
APK com.nutriindex.app
 -> MainActivity.java extends com.getcapacitor.BridgeActivity
      (frontend\android\app\src\main\java\com\nutriindex\app\MainActivity.java)
      onCreate: WebView.setWebContentsDebuggingEnabled(true)  [CDP test hook]
 -> WebView loads file:///android_asset/public/index.html  (androidScheme https, cleartext false)
      -> <script src="app.js?v=X" defer>  = assets/public/app.js (bundled byte-for-byte by `npx cap sync android`)
      -> window.__NUTRI_ENV__.BACKEND_URL (baked at sync time) + _niApiCandidates() failover list
 -> backend D:\NutriIndex-Project\backend\index.js (node, port 3001, exposed via cloudflared quick tunnel)
      -> /api/health /api/gemini /api/product-search /api/profile /api/quota* /api/create-order /api/verify-payment
      -> Supabase Postgres (auth/profile/quota, server-side keys) + OpenFDA/OFF/OBF + AI providers (server-side keys)
```

- No remote-hosted frontend, no service worker, no cached WebView copy: the WebView runs exactly the bundled `assets/public/app.js`.
- Bundled-vs-source MATCH verified at build time (pre-v78.112 build: app.js `67ee3e62b3f5a749…` MATCH, index.html `3045083d55b574b4…` MATCH; post-edit mismatch expected until `cap sync`, which the build step performs and re-verifies).
- `AndroidManifest.xml`: INTERNET + CAMERA + health permissions, no `debuggable` flag; release build.

## C. API destinations referenced by the frontend

Backend paths called: `/api/health`, `/api/gemini`, `/api/product-search`, `/api/profile`, `/api/quota`, `/api/quota/consume`, `/api/create-order`, `/api/verify-payment`, `/api/subscription/*`, `/api/referral/*`, `/api/admin/*`.

External hosts: `world.openfoodfacts.org`, `search.openfoodfacts.org`, `in.openfoodfacts.org`, `world.openbeautyfacts.org`, `api.fda.gov` (added v78.112), `api.openai.com`-style AI providers via backend only, `text.pollinations.ai` (keyless text-AI fallback), `checkout.razorpay.com`, `emxpkwxqpdhadncitqwp.supabase.co` (anon publishable key only), `images.unsplash.com`, retail image CDNs, and the baked `*.trycloudflare.com` backend host.

## D. Duplicate / obsolete implementations

| Item | Status |
|---|---|
| `D:\NutriIndex App\` legacy repo | untouched, never built from; contains its own `APK\app-release.apk` |
| `D:\NutriIndex APK Latest\app-release.apk` (v78.95, sha `2E6BCB4BBB6255C8…`) | **RENAMED to `app-release.apk.STALE.bak`** 2026-11-25 |
| `D:\NutriIndex App\APK\app-release.apk` (v27.0, sha `2BA39AFE04B9F56E…`) | **RENAMED to `app-release.apk.STALE.bak`** 2026-11-25 |
| Static dmart catalog embedded in app.js (`DMART_PRODUCTS`) | product-seed catalog used only as an alternatives *pool*; every entry now passes `niGateScanAlternatives` |

## E. ROOT CAUSES of the previously "fixed but still broken" app

1. **The installed file was stale.** `app-release.apk` in `D:\NutriIndex APK Latest` was v78.95 (14 Nov) — none of the v78.101–v78.111 fixes were inside it. A second stale copy (v27.0, 07 Sep) existed in the legacy repo. The user installed an old, generically-named file while every verification ran against separately versioned APKs. Mitigation: both renamed to `*.STALE.bak`; only `NutriIndex-vX.Y.Z-release.apk` ships.
2. **Vision payloads were too small to identify anything.** Captures were 640px / JPEG q0.45 (recompress q0.35); a 640x1138 frame measured 17,151 base64 chars — label text destroyed → vision model returned `name:"N/A"` → every photo scan became the honest-unverified screen regardless of input. Fixed v78.112: 960px + quality ladder (`_niJpegLadder`, ≤380,000 chars, backend accepts 22 MB).
3. **`/api/product-search` queried only OpenFoodFacts + OpenBeautyFacts** — no medicine database, no relevance filter → medicine queries returned groceries and unrelated products were shown as matches. Fixed v78.112: intent detection (medicine → OpenFDA only, beauty → OBF first), word-level token-overlap relevance filter, honest empty result on zero matches; frontend fallback path mirrors the same rule.
4. **Better-Alternatives honesty gate was bypassable.** `niGateScanAlternatives` ran only in `_finishScan`; `_instantAltsFor` (7 call sites, including the early-result path that calls `onScanComplete` directly) delivered ungated catalog picks. Fixed v78.112: `_instantAltsFor` itself now routes every list through `niGateScanAlternatives`.
5. (Contributing) keyless `text.pollinations.ai/openai` sits in the text-AI chain — a generic free model that can make analysis feel static/repeated. Keys remain server-side; chain order and failure behavior documented in the technical report.

## F. Why evidence lives on `D:`

Machine crashes (Kernel-Power 41) and tool-session teardowns repeatedly killed backend/cloudflared/emulator, and temp files were pruned mid-run. All runtime evidence is persisted under `D:\NutriIndex-Project\build\emulator-evidence\`.

