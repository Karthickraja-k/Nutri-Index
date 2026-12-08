# NUTRIINDEX — SOURCE VERIFICATION REPORT

Generated: 2026-11-27 (backend session) · Evidence-collector script:
`srcverify-collect.js` (SHA-256 computed with Node `crypto` over raw bytes)

---

## 1. Project directory — requested vs actual

| Requested | Status | Action |
|---|---|---|
| `D:\NutriIndex-v78.31` | **MISSING** (verified by `Test-Path`) | Not silently switched |
| `D:\NutriIndex-Project` | EXISTS — actual workspace used | Documented deviation; user informed |
| `D:\NutriIndex App` | Legacy repo | Untouched |
| `D:\NutriIndex` | 756-byte stray file | Untouched |

**Answer to "does the repository match the shipped APK":** YES for the
v78.113 release — embedded `assets/public/app.js` inside
`D:\NutriIndex APK Latest\NutriIndex-v78.113-release.apk` hashed
`0583b2c069370c6d…` == `frontend/www/app.js` source (HASH-MATCH, verified by
unzipping the APK). The v78.112 proof below is historical and is superseded by
the v78.113 delta at the end of this file.

---

## 2. File inventory (absolute path · mtime (UTC) · size · SHA-256 · role · runtime usage)

### 2.1 Authoritative frontend source

| Path | mtime | Bytes | SHA-256 | Runtime usage |
|---|---|---|---|---|
| `D:\NutriIndex-Project\frontend\www\index.html` | 2026-11-25T05:39:21Z | 38,645 | `9fa8bee5b4ecf4668eea6e96888d0240474a29805dac6c3c5061277d6f45472d` | WebView entry point; `_APP_VERSION` = runtime version |
| `D:\NutriIndex-Project\frontend\www\app.js` | 2026-11-25T06:23:06Z | 5,604,923 | `81b5ce0eef804c38a62487516c922b6b6205a95bca19517c5c29bae4fbd1b28e` | Main application logic |
| `D:\NutriIndex-Project\frontend\android\app\build.gradle` | 2026-11-25T05:39:39Z | 3,253 | `1b9cb17676e485332d64b0a930c2ba5052da828d4f4495fde71e0bbc3f65e4fc` | versionCode/versionName |

### 2.2 Generated artifacts (cap-sync copies — must equal §2.1)

| Path | Bytes | SHA-256 | Match? |
|---|---|---|---|
| `frontend\android\app\src\main\assets\public\index.html` | 38,645 | `9fa8bee5…6f45472d` | ✅ identical to source |
| `frontend\android\app\src\main\assets\public\app.js` | 5,604,923 | `81b5ce0e…fbd1b28e` | ✅ identical to source |
| `frontend\android\app\build\intermediates\assets\release\mergeReleaseAssets\public\app.js` | 5,604,923 | (build intermediate) | ✅ same size as source |
| `build\static-verify-78112\app.js` | 5,604,923 | (extracted-from-APK evidence copy) | ✅ evidence for v78.112 |

**Duplicate check:** exactly ONE logical `app.js` / `index.html` exists in the
project (www → assets → build intermediates are copies of the same bytes).
No conflicting second implementation found.

### 2.3 Authoritative backend source

| Path | mtime | Bytes | SHA-256 | Runtime usage |
|---|---|---|---|---|
| `backend\index.js` | 2026-11-27T15:33:41Z | 107,647 | `e3e94477eba82e00f31cab84e2d39ab36fe546d626828a2e4c47edd5e4cb7d10` | Express API (AI proxy, auth, quota, health, product search) |
| `backend\mimoService.js` | 2026-11-27T15:31:02Z | 12,451 | `85e4f974001346e89a6a53984a7c45bddceb9f26a243e4d4dd427e955c6a9730` | Centralized Xiaomi MiMo-V2-Flash client (NEW this session) |
| `backend\quota.js` | 2026-10-30T03:45:12Z | 24,703 | `b327dd8c56e304fa262b4815e8766be3e3e131901ef0c35f6813c977ca86927c` | Server-authoritative quota service |
| `backend\database.js` | 2026-11-14T08:25:39Z | 24,664 | `3c1aa9fe2ccb1f709d52dc769c45ba7aad374c202ac343703c7540bdf01dd8f0` | Supabase service-role data access |
| `backend\razorpay-client.js` | 2026-09-02T18:58:42Z | 6,472 | `cc81a4422c6f2c4f3c73fcbf0e492c9b2daae2bf2df025f3562544417c516acd` | Orders + signature verification |
| `backend\webhook-handler.js` | 2026-09-02T19:13:32Z | 8,419 | `5cc90192280a1527312330dba24e78a5d2e82a1e1d0e1cc535689a0b08c1adec` | Idempotent webhook processing |

### 2.4 Configuration (non-secret)

| Path | SHA-256 | Notes |
|---|---|---|
| `backend\package.json` | `a855ec3b6be391ffdfcc82a0f9a648b359fe2273c5db699ef68503c7d0a1ac2c` | 8 runtime deps; `npm audit --omit=dev` = **0 vulnerabilities** |
| `backend\.env.example` | `1a91ecdab15470870d4a9df7b1bede731e3075649242f385a9312793e3ac77ce` | placeholders only |
| `render.yaml` | `33b41a82b76b85299d08db7b5ea811be5e7d7465228e66702041826f41e83d55` | Render blueprint |
| `railway.json` | `f0550d448076fbeb9fa2a1435be5c0c771a4e2fbe6b4d5925aa7e7700a245409` | valid JSON (parsed) |
| `backend\Dockerfile` | `ff58d81e6a8c803e9a7f89e11d25891e8ab158f7e94a3a8b6367ca5e475e1ee6` | multi-stage, non-root |

### 2.5 Secret-bearing file (never committed, never shipped)

| Path | SHA-256 (hash only, contents withheld) | Protection |
|---|---|---|
| `backend\.env` | `23089d9414c3a88b574c86bb3c756526eeab2702591567f91adc9bd531898304` | In `backend/.gitignore` AND new root `.gitignore`; **not tracked by git** (`git ls-files --error-unmatch .env` → no match); excluded by `.dockerignore` |

---

## 3. Which files the installed Android application actually loads

```
APK  →  assets/public/index.html  (entry, _APP_VERSION)
      →  assets/public/app.js     (all app logic, baked __NUTRIENV__.BACKEND_URL)
      →  Android WebView (https://localhost or file://) renders entry
      →  network calls go to the baked backend URL + Supabase URL
```

The backend is NOT inside the APK: `backend/*.js` runs on the host machine
(local today, Render/Railway after deployment). The APK therefore contains no
server secrets (verified by APK asset secret-scan, see acceptance checklist).

## 4. Why earlier fixes did not reach the installed app (root causes, carried forward)

1. **Stale `app-release.apk`** (v78.95 / v27.0) installed instead of the
   versioned build → renamed to `app-release.apk.STALE.bak`; only
   `NutriIndex-vX.Y.Z-release.apk` ships.
2. **Stale generated assets** — mitigated by hash-matching www → assets → APK
   on every release (now automated in the release gate).
3. **Vision payload too small** → `name:"N/A"` (fixed v78.112: 960px ladder).
4. **Product search intent bug** (medicine queries returned groceries; fixed).
5. **Paid users capped by `AI_DAILY_CAP`** (fixed this session — see
   `index.js` `aiDailyGuard`, `AI_PAID_EMERGENCY_CAP`).

## 5. Git history / duplicate implementation notes

- Git repo exists **only at `backend/`** (root has none): 1 commit `c8717f0`,
  8 tracked files. Secret scan across `git rev-list --all` for key patterns
  (`sk-…`, `AIza…`, `ghp_…`, `AKIA…`, private keys, JWTs, literal
  `*_API_KEY=`/`*_SECRET=` assignments): **0 matches**. `.env` never tracked.
  (Root-level history scan = N/A until `git init` at repo root — documented in
  `docs/DEPLOYMENT.md` §7.)
- No unused/conflicting second `app.js` implementation exists (§2.2).

## 6. Runtime verification performed this session (backend)

| Check | Result | Evidence |
|---|---|---|
| `GET /api/health` | 200 `{"ok":true,"db":"connected"}` | `healthcheck-78113.js` |
| `GET /api/health/live` | 200 (7 ms) | same |
| `GET /api/health/ready` | 200 `{"ready":true}` (299 ms) | same |
| `GET /api/health/diag` no token | **401** | same |
| `GET /api/health/diag` admin token | 200 — MiMo `configured:false`, **no key material in body** | same |
| Security headers on responses | CSP, `nosniff`, `SAMEORIGIN`, strict referrer, HSTS, CORP all present | same |
| Sign-in (Supabase Auth, test account) | 200, uid `a07c3886…` | `aitest-78113.js` |
| `POST /api/gemini` authed (old account) | **402 TRIAL_EXPIRED** (`trialEndsAt 2026-11-27`) — correct free-tier expiry enforcement | same |
| `POST /api/gemini` anon | **401** (`ALLOW_ANON_AI=false`) | same |
| Fresh signup → trial → `POST /api/gemini` | 200 in 8,706 ms via fallback chain; `GET /api/quota` → `trialActive:true, used.ai:1, remaining.ai:2` | `aitest-fresh-78113.js` |
| MiMo wiring | Backend logged `[mimo] NOT_CONFIGURED: MIMO_API_KEY not set` — honest fall-through, **no fabricated analysis** | `backend-78113.log` |

**Blocked:** live `mimo-v2-flash` response (no `MIMO_API_KEY` supplied —
endpoint host reachable, `GET /v1/models` returns 401 = exists, needs key).

---

## 7. v78.113 source/artifact delta (2026-11-27)

| Path | mtime UTC | Bytes | SHA-256 |
|---|---|---|---|
| `frontend\www\index.html` | 2026-11-27T16:36:30.8116745Z | 38,645 | `c5e101b24a07cc91b716d807218f46c8349de4aaee5115c0d587e254c052e279` |
| `frontend\www\app.js` | 2026-11-27T16:35:32.0068222Z | 5,604,202 | `0583b2c069370c6d4573206d4f817b07d3890c7276d7f7c19e385e1386240c03` |
| `frontend\tests\nia-schema.test.js` | 2026-11-27T16:36:08.5143606Z | 43,123 | `de206826b330a53ee911e8401694150f329d9d213a2637528e1e01b6d884c04a` |
| `frontend\android\app\build.gradle` | 2026-11-27T16:36:30.1144724Z | 3,253 | `25b70e8f79ef4cc2544f5cf4d6484fa778fe44f5ee2b02d489e776e4e6ce98f4` |
| `backend\mimoService.js` | 2026-11-27T16:03:52.3958230Z | 12,842 | `5a87c2a83004002dbda3430728f6fdbec2e6664244f5be0b9a9c175ae0e1ccd4` |
| `NutriIndex-v78.113-release.apk` | 2026-11-27T16:41:52.7555784Z | 10,643,191 | `2968355f80ad8a1d822353a04b819c7486a0adcd6848aaa3dd6207f5afee13e7` |

`frontend/www/app.js` and `frontend/www/index.html` hashes equal the hashes of
`assets/public/app.js` and `assets/public/index.html` extracted from the shipped
APK (`build/emulator-evidence/static-verify-78113.txt`). The earlier v78.112
statement ("repository matches shipped APK") is superseded by this v78.113
proof. Full inventory with mtime/size/hash for all authoritative files is at
`build/emulator-evidence/source-inventory-78113.txt`.

The v78.113 frontend delta is the backend-origin trust fix: the localStorage
`ni_backend_url` override is deleted unconditionally and is no longer a
resolution candidate. The gate proving this is in
`build/emulator-evidence/gates-v78.113.txt` (source-contract and sandbox
behaviour tests). Backend source is unchanged in this release cycle except the
`mimoService.js` mtime/hash shown above; `backend/index.js` remains
`e3e94477eba82e00f31cab84e2d39ab36fe546d626828a2e4c47edd5e4cb7d10`.
Git still exists only under `backend/`; root `.git` is absent and all current
work is uncommitted.

---

## H1 SOURCE INVENTORY ADDENDUM (backend hardening, 2026-11-27)

Full machine-readable inventory: `build/emulator-evidence/source-inventory-78113-H1.txt`.
All hashes are SHA-256; timestamps are UTC. Frontend and APK are unchanged.

| File | Bytes | SHA-256 | Runtime role |
|---|---:|---|
| `backend/index.js` | 107363 | `9FE2C3F377CD68A4292F43C7D19EE2C57E28F5EDC017114A198521FFF3272AD5` | authoritative API server with durable webhook claim |
| `backend/database.js` | 29396 | `B603DA8D485C28180C104B480EC6D781E90748138AE0F293AA42AA5C35B2ECE8` | authoritative Supabase data layer + webhook/credit claims |
| `backend/webhook-handler.js` | 10966 | `9D4AA3B1E6315037082DB5BC38A5180A98A939FCE9EDE4DD653BD34B10AD8494` | authoritative webhook side-effects |
| `backend/webhook-idempotency.js` | 1960 | `50ECD4E9140E9328EE9EF9779295D2DE86B20BCE907573A0441F1DF31C2F3572` | event-id + claim-key helper |
| `backend/scripts/verify-live-security.js` | 8055 | `EC8D81B0CC584682C827E13DF96A782DBF72F4BE3A54DEDEA2E7537F410A5DFC` | manual live probe (not auto-discovered by `node --test`) |
| `backend/test/webhook-idempotency.test.js` | 2976 | `9D30CA4F39473BD32136C3A4CA96319C39BFD974B43A3CEE67196083EE544769` | automated unit test |
| `backend/test/webhook-route.test.js` | 3069 | `A6B3F8CC7611F5C2F40D998EED78364B909E5EFC21805875092D9A084CD0AEA2` | automated HTTP replay test |
| `backend/migrations/2026-11-27-rls-hardening.sql` | 6438 | `BE3CAF29E8E6B1055C50F61DA75F67464E6222BD82E561D0EAF26471F2F5BDEA` | reviewed migration, explicitly NOT executed |
| `frontend/www/app.js` | 5604202 | `0583B2C069370C6D4573206D4F817B07D3890C7276D7F7C19E385E1386240C03` | unchanged authoritative frontend; embedded in APK |
| `NutriIndex-v78.113-release.apk` | 10643191 | `2968355F80AD8A1D822353A04B819C7486A0ADCD6848AAA3DD6207F5AFEE13E7` | unchanged shipped APK |
| `backend/test/security.test.js` | 5464 | `507453734561A27EC922416C6A2ADDB28D773ED7A95AE615037E7E030D1F855D` | automated security suite incl. missing-account login rejection |

---

## 8. v78.114 source/artifact delta - CSP-only rebuild (2026-11-28)

Scope: WebView CSP hardening. Only `frontend/www/index.html` (CSP and version
strings) and `frontend/android/app/build.gradle` (versionCode/versionName)
changed. `frontend/www/app.js` and every backend file are byte-identical to
v78.113, so the v78.113 NIA/CoT/alternatives/backend evidence remains valid for
this build. All hashes below are SHA-256; timestamps are UTC.

| Path | mtime UTC | Bytes | SHA-256 | Note |
|---|---|---:|---|---|
| `frontend\www\index.html` | 2026-11-27T20:18:50.9381506Z | 38,862 | `4C15C27967004F6526C5F5D2E59D3AE3B24C93F21A547385800A7A95AA104017` | strict CSP + `_APP_VERSION` 78.114 + `app.js?v=78.114` |
| `frontend\www\app.js` | 2026-11-27T16:35:32.0068222Z | 5,604,202 | `0583B2C069370C6D4573206D4F817B07D3890C7276D7F7C19E385E1386240C03` | unchanged from v78.113 |
| `frontend\android\app\src\main\assets\public\index.html` | 2026-11-27T20:18:50.9381506Z | 38,862 | `4C15C27967004F6526C5F5D2E59D3AE3B24C93F21A547385800A7A95AA104017` | matches source |
| `frontend\android\app\build.gradle` | 2026-11-27T20:18:57.6452682Z | 3,253 | `03B5BCA7D315B38CB6A0CD87E047C0FEDF2970C128FFCA16840C7F1DE73D03D0` | versionCode 143 / versionName 78.114 |
| `NutriIndex-v78.114-release.apk` | 2026-11-27T20:21:56.8000161Z | 10,643,269 | `E49A52A4F3B86790EF066B0955D0C0D13E02E25416EEB3C690C035383B1B99BD` | current shipped APK |

Evidence-file hashes (all under `build/emulator-evidence/`):

| File | Bytes | SHA-256 |
|---|---:|---|
| `gates-v78.114.txt` | 11,737 | `A5718A61205A2488C3C0BF06E8773A13666039C658B90D48CFB82F58146B36F2` |
| `static-verify-78114.txt` | 2,092 | `FD69ABCFA08CCE91559754E28613F5F42F7B5CBE41434715C4D92413E8CEF971` |
| `gradle-release-78114.txt` | 39,614 | `3B2D02F3E9671644CEA3EE6B624C9B56C35E4995C96D5D3EBD5452153611F14C` |
| `runtime-78114.txt` | 856 | `D5DB73CD47AE2A3E9E47D18F9509E495EAE7FC8CFC2271C6C071693E3F788009` |

`static-verify-78114.txt` proves both embedded assets match the authoritative
source files above, that the strict CSP is present in the embedded
`index.html`, and that the legacy `ni_backend_url` candidate is absent.
`gates-v78.114.txt` proves the www/Android asset hash match directly
(`GATES_TOTAL_FAILED_SECTIONS=0`). The v78.113 APK
(`2968355F...E13E7`, 10,643,191 bytes) is historical only.

The strict CSP was smoke-tested live in the installed WebView via a CDP
response header before being committed to source; after rebuild the shipped
APK was installed on `emulator-5554` and produced a real NIA report from an
injected JPEG with 0 JS errors and no CSP violation (`runtime-78114.txt`).

Supersession note: the section-7 statement "Git still exists only under
`backend/`; root `.git` is absent and all current work is uncommitted" is no
longer true. A root git repository now exists with local commits; there is
still no remote configured and nothing has been pushed. The pre-existing
`backend/` repository is no longer uncommitted: the H1/profile/deployment/
quota/webhook work was committed locally at
`0bad0228bfb9193fca28e13c8dfc6e8b6212aefc`; its `origin` was not pushed to.

---

## 9. v78.115/v78.116 source and artifact record (2026-11-29)

Canonical directory remains `D:\NutriIndex-Project`. The requested
`D:\NutriIndex-v78.31` was never found; this is an explicitly confirmed
workspace choice, not a silent substitution. Full machine-readable inventory:
`build/emulator-evidence/source-inventory-78116.txt`.

All hashes are SHA-256; mtimes are UTC. Authority is unchanged: the Android
WebView loads `assets/public/index.html`, which loads `assets/public/app.js`;
both are byte-identical to `frontend/www/`.

| Path | mtime UTC | Bytes | SHA-256 | Runtime role / note |
|---|---|---:|---|---|
| `frontend/www/app.js` | 2026-11-29T14:19:22Z | 5,605,227 | `365D9356CCF759040BF2A0F712A27E9227A06A59686C2D13A082669734941AE8` | authoritative WebView bundle; fail-closed auth; v78.115→116 unchanged |
| `frontend/www/index.html` | 2026-11-29T14:48:11Z | 38,862 | `77B1E05AEE4BBEE68DFBA013D19EA35A16D5CBADE130BF145C009C453C59BEBB` | strict CSP; `_APP_VERSION` 78.116; `app.js?v=78.116` |
| `frontend/android/app/src/main/assets/public/app.js` | 2026-11-29T14:19:22Z | 5,605,227 | `365D9356CCF759040BF2A0F712A27E9227A06A59686C2D13A082669734941AE8` | matches source |
| `frontend/android/app/src/main/assets/public/index.html` | 2026-11-29T14:48:11Z | 38,862 | `77B1E05AEE4BBEE68DFBA013D19EA35A16D5CBADE130BF145C009C453C59BEBB` | matches source |
| `frontend/android/app/src/main/java/com/nutriindex/app/MainActivity.java` | 2026-11-29T15:37:48Z | 1,018 | `ECA8ED148BBEA190EA512BBA4E537000E4486EDAD7A230956AB0B076A5F84C95` | WebView debugging gated by `ApplicationInfo.FLAG_DEBUGGABLE` |
| `frontend/android/app/src/main/AndroidManifest.xml` | 2026-11-29T14:47:36Z | 2,709 | `B91FEA8678EF70FAB3EDF9454EB84AD38CEAE5CE2D673F3C5CD627F7DDE0AAB9` | `allowBackup=false`, `fullBackupContent=false`, network security config |
| `frontend/android/app/build.gradle` | 2026-11-29T15:36:27Z | 3,253 | `0D75B674AC738776BF32E108F34F189BE15997738F7D69CF42D98F61165694FE` | versionCode 145 / versionName 78.116; intentionally no UTF-8 BOM |
| `backend/index.js` | 2026-11-29T14:34:02Z | 108,856 | `99C2EC37600107837284A4405D2DA3C4EF394B830D1C88183379AFC03850463F` | authoritative API; v78.115 profile self-heal at `GET /api/profile` |
| `backend/scripts/reset-quota.js` | 2026-11-29T14:21:47Z | 2,446 | `A717C78BA0F3EA915E13A994E074C8CCD0796A59A70EC73E3B49E8CB956ED752` | dangerous reset tool moved out of `backend/test/` so `npm test` cannot discover it |
| `backend/test/test-discovery-guard.test.js` | 2026-11-29 | 2,248 | `05FD3EFE4FEEFF095FD2222CC47E4A7D425563EAC470AC34632B0F2B6A0FA44F` | fails if `node --test` discovers a live Supabase client or the manual tool leaves `scripts/` |
| `frontend/tests/nia-schema.test.js` | 2026-11-29T14:19:40Z | 44,495 | `D00E67D4CB3DB4C2B170C9EEA99603BAEF4A5635752A6CEA0F701918ABA1AAC2` | 40/40 suite incl. fail-closed login regression |

APKs:

| Artifact | mtime UTC | Bytes | SHA-256 | Note |
|---|---|---:|---|---|
| `D:\NutriIndex APK Latest\NutriIndex-v78.115-release.apk` | 2026-11-29T14:24:03Z | 10,643,641 | `3AEC95EA301377DF9911DF62A57F599B8AC9E01951FCA1108B884C23FE22274A` | auth-fix build; full v78.115 runtime evidence remains valid because `app.js` is unchanged |
| `D:\NutriIndex APK Latest\NutriIndex-v78.116-release.apk` | 2026-11-29T15:38:40Z | 10,643,660 | `806042272D687A11F1402CC6D777B2E96DE9D3BA4D628144703C2E490E70ECAE` | current release; versionCode 145, versionName 78.116; not debuggable |
| `build/emulator-evidence/NutriIndex-v78.116-debug-testing.apk` | 2026-11-29T15:48Z | 13,158,250 | `DCFE828634CBD4E62B00E4225B973F178B8DFAB976BC137A0FDF6E037CB7D733` | debug-only CDP harness; **not** a distributable artifact |

The temporary backend probes `_reset-quota-test.js`, `_reset-quota-today.js`
and `_tmp-check.js` were retired to `build/retired-backend-helpers/`; the
first had been discovered by `node --test` via the `-test.js` suffix and was
executing a live quota delete. `backend/.gitignore` now excludes `_*.js`, and
`backend/test/test-discovery-guard.test.js` prevents recurrence. None of these
files is imported by production code or packaged into the APK.

Key evidence hashes:

| Evidence | Bytes | SHA-256 |
|---|---:|---|
| `build/emulator-evidence/gates-v78.116.txt` | 13,003 | `F6710790B42F2F6CAE21C8F96D7C79DF957FE122DFFD04F50D9D0FABC5746D38` |
| `build/emulator-evidence/gates-run-v78.116-final.txt` | 25,050 | `D6C427A0CA75210E60755FF768F5E02CC128DB2A353B29C78595656C091CB148` |
| `build/emulator-evidence/static-verify-78116.txt` | 2,878 | `4C1F5A3C4C0A946FDE7B78ED9D29306CBF5D984486B011A4D41BC888A2AD3BDA` |
| `build/emulator-evidence/emulator-release-78116.txt` | 1,124 | `37392CC058D88295DA86622822D327AE488553CCCBFC0E514AA6DCA084A84D80` |

`static-verify-78116.txt` proves that the embedded `app.js` and `index.html`
hashes equal the authoritative source hashes, that the strict CSP is embedded,
that the legacy `ni_backend_url` candidate is absent, that login fails closed,
that the release manifest reports `RELEASE_APPLICATION_DEBUGGABLE=False`, and
that backup/debugging hardening flags are present. `gates-v78.116.txt` reports
`GATES_TOTAL_FAILED_SECTIONS=0` with NIA 40/40, backend 55/55, 0 production
vulnerabilities, 0 worktree/git-history/APK secret leaks and www↔Android hash
matches.

A UTF-8 BOM was accidentally introduced into `build.gradle` by PowerShell
`Set-Content -Encoding UTF8` and caused `Unexpected character: '\uFEFF'` in
Gradle. It was removed with a BOM-less UTF-8 writer; the successful release
build and the BOM-less hash above are the evidence of the corrected state.


## 10. v78.117 source and artifact record (2026-11-29)

Canonical directory remains `D:\NutriIndex-Project`. The requested
`D:\NutriIndex-v78.31` was never found; this is an explicitly confirmed
workspace choice, not a silent substitution. Full machine-readable inventory
of 63 source, APK, evidence and gate artifacts:
`build/emulator-evidence/source-inventory-78117.txt`. All hashes below are
SHA-256 and all mtimes are UTC. Authority is unchanged: the Android WebView
loads `assets/public/index.html`, which loads `assets/public/app.js`; both are
byte-identical to `frontend/www/`.

| Path | mtime UTC | Bytes | SHA-256 | Runtime role / note |
|---|---|---:|---|---|
| `frontend/www/app.js` | 2026-11-29T16:54:56Z | 5,605,325 | `56324351F33357571AF692CFFBEBF1DBC33753C164163F72B8CB9FB0C34AE1F8` | authoritative WebView bundle; no client catalog writes; exact mandated failure wording |
| `frontend/www/index.html` | 2026-11-29T17:00:42Z | 38,862 | `76255410702E0736CA7367F3D461C6ACDE468DB37C2AE8B972B946525ACA1DE0` | strict CSP; `_APP_VERSION` 78.117; `app.js?v=78.117` |
| `frontend/android/app/src/main/assets/public/app.js` | 2026-11-29T16:54:56Z | 5,605,325 | `56324351F33357571AF692CFFBEBF1DBC33753C164163F72B8CB9FB0C34AE1F8` | matches source; embedded APK copy verified |
| `frontend/android/app/src/main/assets/public/index.html` | 2026-11-29T17:00:42Z | 38,862 | `76255410702E0736CA7367F3D461C6ACDE468DB37C2AE8B972B946525ACA1DE0` | matches source; embedded APK copy verified |
| `frontend/android/app/build.gradle` | 2026-11-29T17:00:42Z | 3,253 | `9BA9B946728B20E82CFA538F225FBDC0A22DA352CEF09B27E83D98DDFAEA1898` | versionCode 146 / versionName 78.117; BOM-less |
| `frontend/android/app/src/main/java/com/nutriindex/app/MainActivity.java` | 2026-11-29T15:37:48Z | 1,018 | `ECA8ED148BBEA190EA512BBA4E537000E4486EDAD7A230956AB0B076A5F84C95` | WebView debugging gated by `ApplicationInfo.FLAG_DEBUGGABLE` |
| `backend/index.js` | 2026-11-29T16:53:43Z | 109,141 | `6911FF4B2E04F4A10CCC6E9B19145B64876C454CC5B3FD5B8F813FCB11E535BB` | auth-before-existence and `/api/admin/products` enforcement |
| `backend/quota.js` | 2026-11-29T16:53:06Z | 25,439 | `1DBD0EEB31EEC13B8667EE468294C257F100EE17C1CDAF20C45399909160F907` | trial excluded from paid entitlement |
| `backend/test/quota.test.js` | 2026-11-29T16:53:27Z | 29,135 | `1288E09495078A26CB0D4DE791F0F58B2FA93EFA509D79558AC489CDBEF3D7A5` | two trial-not-paid regressions |
| `backend/test/security.test.js` | 2026-11-29T16:53:59Z | 6,130 | `83806F86A14B3581ACA975238E7735F1D1A3B47CB8EB06DA7315D5C49B0264AE` | self-data auth regression |
| `frontend/tests/nia-schema.test.js` | 2026-11-29T14:19:40Z | 44,495 | `D00E67D4CB3DB4C2B170C9EEA99603BAEF4A5635752A6CEA0F701918ABA1AAC2` | 40/40 NIA/CoT/alternatives source contract |

APKs:

| Artifact | mtime UTC | Bytes | SHA-256 | Note |
|---|---|---:|---|---|
| `D:\NutriIndex APK Latest\NutriIndex-v78.117-release.apk` | 2026-11-29T17:05:22Z | 10,643,825 | `CFC7880EBD488FE9F450719A4716230E5D6ABFF94BAB8B631BBA36AD24BFDF83` | current release; versionCode 146, versionName 78.117; not debuggable |
| `build/emulator-evidence/NutriIndex-v78.117-debug-testing.apk` | 2026-11-29T17:06:14Z | 13,158,486 | `DC3EA282C3DF341706DF16A1BF93708B69D268AD85A0D3CF9A115A9C82373010` | debug-only CDP harness; **not** a distributable artifact |

Key evidence hashes:

| Evidence | mtime UTC | Bytes | SHA-256 |
|---|---|---:|---|
| `build/emulator-evidence/static-verify-78117.txt` | 2026-11-29T17:06:27Z | 1,633 | `3B7F75F87C6E7214C3D161E77B11E417CE6679EFE7190AE72A62D2586841D8B5` |
| `build/emulator-evidence/gates-v78.117.txt` | 2026-11-29T17:30:01Z | 13,702 | `4046BCB30742B448CC2843BB9BB7C2BE5459C97E79A7C5DB28201CBE8B45F45F` |
| `build/emulator-evidence/gates-run-v78.117-final.txt` | 2026-11-29T17:30:01Z | 13,702 | `4046BCB30742B448CC2843BB9BB7C2BE5459C97E79A7C5DB28201CBE8B45F45F` |
| `build/emulator-evidence/precommit-secret-scan-78117.txt` | 2026-11-29T17:30:12Z | 135 | `D194A2814BC687E1EA64BFC5FED073D8909B72452765435C8E7111E70680ADE0` |
| `build/emulator-evidence/emulator-release-78117.txt` | 2026-11-29T17:20:32Z | 1,124 | `247820FC6FDCD7B1CCE0B0D8343BDC93836E210A27C46288F1D52224E65ED5B8` |
| `build/emulator-evidence/cdp-78117-runtime-summary.txt` | 2026-11-29T17:19:49Z | 14,082 | `8AD3EE77A152B2C945483219CD9137167779354008EE49E3441815F270166517` |

`static-verify-78117.txt` proves that embedded `app.js` and `index.html`
hashes equal authoritative source hashes, that the exact mandated failure
wording and server-owned catalog marker are embedded, that no client catalog
write calls remain, that the strict CSP is embedded, that the legacy
`ni_backend_url` candidate is absent, that login fails closed, and that the
release manifest reports `RELEASE_APPLICATION_DEBUGGABLE=False` with backup
hardening and a network security config. `gates-v78.117.txt` reports
`GATES_TOTAL_FAILED_SECTIONS=0` with NIA 40/40, CoT 12/12, alternatives 10/0,
backend 58/58, 0 production vulnerabilities, 0 worktree/git-history/APK secret
leaks and www/Android hash matches. The stricter
`precommit-secret-scan-78117.txt` independently scanned 1,710 text files with
5 live secret values checked and 0 leaks.

The two earlier failed build attempts were not hidden: the first `npx cap
sync` ran from the wrong directory and silently left stale assets; the first
Gradle helper invocation ran `gradlew.bat` through a wrapper and produced a
no-op `help` task with a stale APK. Both were corrected in
`build/build-78117.ps1`, and the authoritative hashes above come from the
final real rebuild, not from the stale artifacts.

---

## 11. v78.118 source and artifact record (2026-11-29)

Canonical directory remains `D:\NutriIndex-Project`. The requested
`D:\NutriIndex-v78.31` was never found; this remains an explicitly confirmed
workspace choice, not a silent substitution. Full machine-readable inventory:
`build/emulator-evidence/source-inventory-78118.txt`. All hashes below are
SHA-256. Authority is unchanged: Android WebView loads
`assets/public/index.html`, which loads `assets/public/app.js`; both are
byte-identical to `frontend/www/`.

| Path | Bytes | SHA-256 | Note |
|---|---:|---|---|
| `frontend/www/app.js` | 5,618,796 | `52BB1BA1879DD6D3B9919F5F86AC8133A773A998A624F10D81839886E5F56AD7` | authoritative WebView bundle; verified-only auth, backend login/signup, shared validators, exact failure wording, no client catalog writes |
| `frontend/www/index.html` | 38,862 | `8143EA49CEF7A3631D2F38CCEBADD9419AFD8305EAFF47DABD5E6E2E7C036BA0` | strict CSP; `_APP_VERSION` 78.118; `app.js?v=78.118`; no stale 78.117/78.116 markers |
| `frontend/android/app/src/main/assets/public/app.js` | 5,618,796 | `52BB1BA1879DD6D3B9919F5F86AC8133A773A998A624F10D81839886E5F56AD7` | matches source; embedded APK copy verified |
| `frontend/android/app/src/main/assets/public/index.html` | 38,862 | `8143EA49CEF7A3631D2F38CCEBADD9419AFD8305EAFF47DABD5E6E2E7C036BA0` | matches source; embedded APK copy verified |
| `frontend/android/app/build.gradle` | 3,253 | `8F9179146011DEC5C11DFF81C1331D1464A557BA79BA96EBE44D7F81272F0472` | versionCode 147 / versionName 78.118 |
| `backend/index.js` | 115,127 | `05BE03519A400A385D38361731CEBF5493E398C39CB3DC0740260A63115386E6` | `/api/auth/signup`, hardened `/api/auth/login`, profile `role`, self-heal `role:'user'` |
| `backend/test/security.test.js` | 9,313 | `EB93193C3AF72E4E5669640E481D11EB6A8187C4C4997DBF71281EBE6FBECF2C` | signup/login validation and no-session source regressions |
| `frontend/tests/nia-schema.test.js` | 51,241 | `B1B8981C0E8F73C92B53A777474DF75D1B77F5804947BC2E40A539606A9DF7EA` | 45/45 NIA/CoT/auth source contracts |

APKs:

| Artifact | Bytes | SHA-256 | Note |
|---|---:|---|---|
| `D:\NutriIndex APK Latest\NutriIndex-v78.118-release.apk` | 10,647,107 | `5014B01B6D1512F4BB4BBEC93C1A41DBB8FB8AB9AE092CA8D0F8FCF61AF86D6E` | current release; versionCode 147 / versionName 78.118; not debuggable |
| `build/emulator-evidence/NutriIndex-v78.118-debug-testing.apk` | 13,171,681 | `9BDFEA5D7D5B2F138D6559268127E33735E7A3DEF4EFCE8E7E0B3A2B540BDF2C` | debug-only CDP harness; **not** distributable |

`static-verify-78118.txt` proves that embedded `app.js` and `index.html`
hashes equal authoritative source hashes, that the exact mandated failure
wording and server-owned catalog marker are embedded, that no client catalog
write calls remain, that verified-only auth and server-mediated login/signup
are embedded, that strict CSP is present, that no stale version markers remain,
that the legacy `ni_backend_url` candidate is absent, and that the release
manifest reports `RELEASE_APPLICATION_DEBUGGABLE=False` with backup hardening
and a network security config. `gates-v78.118.txt` reports
`GATES_TOTAL_FAILED_SECTIONS=0` with NIA 45/45, CoT 12/12, alternatives
10-pass/0-fail, backend 61/61, 0 production vulnerabilities, 0 worktree /
git-history / APK secret leaks and www↔Android hash matches.

Two build-harness defects were found and corrected before the final artifact:
(1) `RunLogged` used the parameter name `$args`, which shadowed PowerShell's
automatic variable and launched `npx.cmd` without arguments; the final script
uses `$cmdArgs` and requires cap-sync output to contain both
`Copying web assets` and `Sync finished`. (2) the first rebuilt `index.html`
still contained three `78.117` strings in the loading label, `_APP_VERSION` and
`app.js?v=` cache-buster; these were corrected to 78.118 and the APK rebuilt.
The authoritative hashes above come from the final real rebuild, not from the
failed intermediate artifacts.


---

## 12. v78.119 source and artifact record (2026-11-30)

Canonical directory remains `D:\NutriIndex-Project`. Full machine-readable inventory: `build/emulator-evidence/source-inventory-78119.txt`. All hashes below are SHA-256. Authority is unchanged: Android WebView loads `assets/public/index.html`, which loads `assets/public/app.js`; both are byte-identical to `frontend/www/`. Backend `index.js` was not changed in v78.119.

| Path | Bytes | SHA-256 | Note |
|---|---:|---|---|
| `frontend/www/app.js` | 5,619,039 | `C5F1A08D24F43B82E66E0B41652E06401B83B958D95575C4BEED46066F52EDF5` | authoritative WebView bundle; server-profile login, no DOM watchdog, strict same-category catalog-only alternatives, exact failure wording, no client catalog writes |
| `frontend/www/index.html` | 38,253 | `D569EF643C2EB5B635AEA20544E85406D0E17DA5275594B16701EC19FEE0CB9C` | strict CSP; `_APP_VERSION` 78.119; `app.js?v=78.119`; no DOM watchdog and no stale 78.118/78.117/78.116 markers |
| `frontend/android/app/src/main/assets/public/app.js` | 5,619,039 | `C5F1A08D24F43B82E66E0B41652E06401B83B958D95575C4BEED46066F52EDF5` | matches source; embedded APK copy verified |
| `frontend/android/app/src/main/assets/public/index.html` | 38,253 | `D569EF643C2EB5B635AEA20544E85406D0E17DA5275594B16701EC19FEE0CB9C` | matches source; embedded APK copy verified |
| `frontend/android/app/build.gradle` | 3,253 | `CB45BF4430CE12A4E1FCE5C74C541131C098AA82E368809CAD399167863AF042` | versionCode 148 / versionName 78.119 |
| `frontend/tests/nia-schema.test.js` | 55,658 | `4A3CD9BF514D7D49C6B8C3F05D4847D0CBD103C47F46AB1009ECE7B234C8364C` | 47/47 NIA/auth/alternatives source contracts |
| `backend/index.js` | 115,127 | `05BE03519A400A385D38361731CEBF5493E398C39CB3DC0740260A63115386E6` | unchanged from v78.118 |

APKs:

| Artifact | Bytes | SHA-256 | Note |
|---|---:|---|---|
| `D:\NutriIndex APK Latest\NutriIndex-v78.119-release.apk` | 10,647,133 | `F0C8EB74B98107150C9E94F3452B5EE3E833FD4B7F9B02EE11AB6264DF7FBD28` | current release; versionCode 148 / versionName 78.119; not debuggable |
| `build/emulator-evidence/NutriIndex-v78.119-debug-testing.apk` | 13,162,690 | `17648B51B1DDDE3F4447952495A9ADE24EDB044D86AE2FA1EDFAD2425C8486CF` | debug-only CDP harness; **not** distributable |

`static-verify-78119.txt` proves embedded/source hash equality, the exact mandated failure wording, server-owned catalog marker, server-profile login, no local trial seed, strict same-category catalog-only alternatives, no client catalog writes, strict CSP, no stale version marker, no legacy `ni_backend_url` candidate, no source maps or `.env` entries, and `RELEASE_APPLICATION_DEBUGGABLE=False`. `gates-v78.119.txt` reports `GATES_TOTAL_FAILED_SECTIONS=0` with frontend 47/47, same-category gate 13/13, CoT 12/12, backend 61/61, 0 production vulnerabilities and 0 worktree/git-history/APK secret leaks. `cdp-78119-runtime-summary.txt` reports `RUNTIME_78119_PASS` with 11/11 checks, and `emulator-release-78119.txt` reports `EMULATOR_RELEASE_SMOKE=PASS`.

The v78.101 gate harness was deliberately replaced by `build/gatetest-78119.js`: the old harness expected raw category-less model names such as `Apple` and `Gentle baby shampoo` to be kept, which is the exact defect v78.119 removes. The new harness extracts the shipped source and verifies 13/13 same-category, catalog-only, fail-closed cases. No FAIL or BLOCKED status was renamed as PASS. Local commits were made after verification; no push was performed or claimed.