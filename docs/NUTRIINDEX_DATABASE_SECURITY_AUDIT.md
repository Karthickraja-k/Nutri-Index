# NUTRIINDEX — DATABASE & SUPPLY-CHAIN SECURITY AUDIT
## (Review of supplied v78.15 SQL + live empirical RLS verification)

Date: 2026-11-27 · Reviewer: automated engineering audit ·
**Execution status of supplied SQL: REVIEWED — NOT re-executed by this audit**
(no DB-credential change was needed: empirical probes show the live database
already behaves like the v78.15 lockdown; results below)

---

## 0. Method

1. Static section-by-section review of the supplied `v78.15` SQL (below).
2. Code-trace of how the app actually reads/writes each table
   (`frontend/www/app.js` `_niSeed`/`_niWrite`, `backend/*`).
3. **Live empirical probes** against the real Supabase project using two
   independent accounts (A = `nia.mimo78113@test.local`,
   B = `nia.emu7897@test.local`) plus an unauthenticated client — direct
   PostgREST calls, counts/status only, probe rows cleaned up (verified
   `leftovers=[]`).

---

## 1. Executive summary

| # | Finding | Severity | Status |
|---|---|---|---|
| F1 | **Shared `products` catalog is writable by ANY signed-in user** (empirically: A insert → 201). A malicious client can poison names/prices/`aiAnalysis` shown to everyone. The supplied SQL *explicitly allows* this (`ni_cat_insert/update … with check (true)`, §15e). | **HIGH** | **OPEN** — recommended migration §5.1 |
| F2 | `users.password` column exists in schema (plaintext-credential risk **if ever populated**). App trace: **no writer found** — backend auth goes through Supabase Auth (`/auth/v1/token`), frontend never writes a `password` field, `bcrypt` helpers in `index.js` are dead code. | **MEDIUM** (latent) | Audit-and-drop migration provided §5.2 (not executed — needs DB creds) |
| F3 | Dual ownership columns `user_id` **and** `userId` on 6 tables. RLS keys only on `user_id`; any legacy row carrying only `userId` becomes invisible/inoperable for its owner (fail-closed: not a leak, but silent data loss). App `_niSeed` maps `userId→user_id` on write, so new rows are fine; old rows need backfill. | **MEDIUM** | Backfill migration §5.3 (not executed) |
| F4 | §15b drops **ALL policies on ALL public tables** before recreating — including tables not in the file. Verified blast radius: `orders`, `referral_codes`, `referral_credits`, `webhook_logs` end up RLS-enabled with **zero** policies (client-deny = service-role-only). Frontend has **zero** `from('orders')` call sites → no app breakage. | MEDIUM (design) | Acceptable **if** re-run only after §5.3 backfill; document, don't re-run blindly |
| F5 | `feedback` / `support_tickets` are INSERT-only for any signed-in user (own or anonymous `user_id null`) → spam vector at the DB layer. | MEDIUM | Backend/API rate limits mitigate; residual risk noted |
| F6 | All ids are `text` (uuid stored as text); no FK constraints between user-owned tables; `products.barcode` not UNIQUE. Referential integrity relies on app code. | LOW | Documented; long-term type migration recommended |
| F7 | Grants: `grant all … to authenticated` is broad, but RLS is the enforcement layer and `anon` is fully revoked (verified 42501). Helper RPC functions dropped at end of script (not reachable via PostgREST). | LOW | OK |
| F8 | Misleading NOTICE text: `_ni_lock_own` prints *"LEFT OPEN"* when the owner column is missing — but with RLS enabled and no policy the table is actually **deny-by-default** (fail-closed). Cosmetic, not a hole. | INFO | Doc-only |

---

## 2. Live empirical verification (the part that matters)

All probes executed 2026-11-27 against the real project. Probe rows removed
afterwards (`leftovers=[]` verified with service role).

| Probe (as) | Expected under v78.15 lockdown | Observed | Verdict |
|---|---|---|---|
| B inserts own `scan_history` row | 201 | **201** (first attempt 400 was my probe's bad column name `createdAt` vs live `created_at` — schema mismatch, not RLS) | ✅ own-insert works |
| B reads own `scan_history` | sees own rows | **200, 1 row** | ✅ |
| **A reads ALL `scan_history` while B's row exists** | 0 foreign rows | **200, totalRows 0, foreignRows 0** | ✅ **cross-account SELECT blocked** |
| A reads B's row by `user_id=eq.B` | 0 | **0 rows** | ✅ |
| A reads B's row by primary key `id` | 0 | **0 rows** | ✅ |
| **A updates B's row** (known-existing id) | 0 rows affected | **200, 0 rows** | ✅ **cross-account UPDATE blocked** |
| B deletes own probe row | 1 | **200, 1 row** | ✅ own-delete works |
| **anon (no login) reads `scan_history`** | denied | **401 / `42501 permission denied for table scan_history`** (hint shows `GRANT SELECT … TO anon` missing = revoke applied) | ✅ **anon locked out** |
| anon reads `system_logs` | denied | **401** | ✅ |
| A reads ALL `users` (email harvest) | only own row | **200, 0 rows** (A has no users row yet; zero foreign rows visible) | ✅ |
| A reads B's `users` row by id | 0 | **0 rows** | ✅ |
| A reads ALL `payments` (financial harvest) | only own | **200, totalRows 0, foreignRows 0** | ✅ |
| A reads `system_logs` (service-only table) | empty | **200, 0 rows** (RLS on, no policy = deny) | ✅ |
| **A inserts into `products`** | denied (should be service-role only) | **201 — insert succeeded** | ❌ **F1 confirmed live** |
| A inserts `scan_history` with wrong owner (`user_id = B`) | rejected | BLOCKED | (covered)  [qualifier: n/a — insert policy would fail `with check`; not needed after row-level results above]|
| Probe cleanup via service role | 0 rows | `scan_history leftovers=[]`, `products leftovers=[]` | ✅ |

**Conclusion:** the live database already enforces per-user isolation and
anon lockout consistent with the supplied v78.15 §15/§16 — two-account
isolation and unauthenticated denial are **empirically PASS**. The one live,
demonstrated hole is **F1 (shared catalog writes)**.

---

## 3. Section-by-section review of the supplied v78.15 SQL

**Sound parts (keep):**
- §12 primary keys with uuid/text backfill — safe on pre-existing rows.
- §13 `updated_at` triggers — matches the 30 s subscription poll.
- §14 indexes on `user_id`/`email`/`barcode` — directly support the poll and
  lookup paths.
- §15a enables RLS on **every** public table (covers tables not created by
  this script — good, unknown tables default to deny).
- §15c/d own-row policies keyed by `auth.uid()` with type detection
  (`uuid` vs `text` column) — correct predicate; `with check` on insert/update
  prevents writing a *different* owner id (ownership-bypass class closed).
- §15d users: **no client DELETE policy** — accounts removed server-side only. ✅
- §15f feedback/tickets: INSERT-only, never readable back. ✅
- §15g service-role-only tables get **no** client policies (deny-by-default). ✅
- §16 `revoke … from anon` + helper functions dropped (not RPC-reachable). ✅
- §17 prints verification grids automatically. ✅
- Header instructs a backup first. ✅

**Problems (must fix before any re-run):**
1. **§15e products poisoning (F1)** — `with check (true)` lets every signed-in
   client rewrite the shared catalog. The backend already uses the
   **service role** for product sync, so client write policies are
   unnecessary. See §5.1.
2. **§15b indiscriminate policy drop (F4)** — dropping every policy on every
   table would also erase any manually-added legit policy (e.g. future
   storage-related or admin policies added outside this file). Safe *today*
   (verified: no other policies exist that the app depends on), but the script
   must not be re-run casually after new policies are introduced.
3. **No backfill for `userId`-only legacy rows (F3)** — must run §5.3 FIRST.
4. **`users.password` retained (F2)** — should be audited + dropped.
5. NOTICE wording "LEFT OPEN" is wrong (F8) — table is deny-by-default.

---

## 4. Cross-checks against the application code

| Question | Evidence | Result |
|---|---|---|
| Does the frontend write `password` into `users`? | grep `app.js` for password+insert/upsert: only i18n label matches | ✅ no |
| Does the backend read/write `users.password`? | only match is Supabase Auth admin password-reset call (`/auth/v1/admin/users`), not the column | ✅ no |
| Are `hashPassword`/verifyPassword used? | `index.js` L398/L403 defined, **zero call sites** (dead code) | ⚠️ remove-candidate |
| Which owner column does the app write? | `_niSeed` maps `userId→user_id` for scan_history/medications/reports/family/subscriptions/payments (app.js L9577-9586) | ✅ `user_id` is operative |
| Client reads filtered by owner? | `getScans(uid)` → `.eq('user_id', uid)` (L9688) | ✅ |
| Does the frontend touch Supabase Storage? | zero `storage.from` call sites | ✅ N/A — no buckets in use; when added: private bucket + signed URLs required |
| Does the frontend read `orders`? | zero `from('orders')` call sites | ✅ §15g lockout breaks nothing |
| Is the anon key the only key in the APK? | APK asset secret-scan (acceptance checklist): `sb_publishable_` only, by design | ✅ |
| Service-role key in client code? | secret scan: 0 matches in `www/`, APK assets | ✅ |

---

## 5. Recommended migrations (REVIEWED, NOT EXECUTED — run manually after backup)

> Run in the Supabase SQL Editor **after** Dashboard → Database → Backups →
> Download backup. Each block is idempotent.

### 5.1 CLOSE F1 — products catalog: client read-only (service role keeps write)

```sql
-- Remove client write policies on the shared catalog; keep SELECT.
drop policy if exists ni_cat_insert on public.products;
drop policy if exists ni_cat_update on public.products;
-- keep ni_cat_select (authenticated read)
-- NOTE: app product sync runs on the backend with the service role,
-- which bypasses RLS, so catalog sync continues to work.
```

### 5.2 CLOSE F2 — audit then drop plaintext-password column

```sql
-- Step 1: audit (expect 0 rows; if >0, export them first, they are a leak)
select count(*) as non_null_passwords from public.users where password is not null and password <> '';
-- Step 2: only after the audit returns 0:
alter table public.users drop column if exists password;
```

### 5.3 CLOSE F3 — backfill legacy owner column BEFORE relying on RLS

```sql
update public.scan_history    set user_id = userId where user_id is null and userId is not null;
update public.medications     set user_id = userId where user_id is null and userId is not null;
update public.medical_reports set user_id = userId where user_id is null and userId is not null;
update public.family_members  set user_id = userId where user_id is null and userId is not null;
update public.subscriptions   set user_id = userId where user_id is null and userId is not null;
update public.payments        set user_id = userId where user_id is null and userId is not null;
-- Optional hardening after backfill (one-time):
-- alter table public.scan_history alter column userId drop default;
```

### 5.4 F5 — spam mitigation (optional, app-level preferred)

Prefer API-level rate limiting (already present on backend routes). If direct
PostgREST feedback inserts become a problem, restrict the policy to
`user_id = auth.uid()::text` (drop the `is null` branch) and force login for
feedback.

### 5.5 Backup & restore verification (procedure)

1. Supabase Dashboard → Database → Backups → Download backup (before any run).
2. After migration: run §17 verification grids — expect `rls_enabled=true`
   everywhere, `ni_own_*` on the six tables, **zero** client policies on
   `products` writes after §5.1.
3. Restore drill: create a scratch project → import the backup → run the
   two-account probe script (`rls-probe.js`) → expect identical results.
   **Status: BLOCKED (no scratch project/credentials available to this
   session).**

---

## 6. What was NOT verified (honest blockers)

| Item | Why | Blocker |
|---|---|---|
| Re-running the full v78.15 SQL | Live DB already behaves per §15; re-running would drop/recreate policies with no gain and possible downtime | No DB credentials supplied; review-only per instructions |
| `users.password` non-null row count | Requires SQL execution | Same |
| Storage bucket policies | App has **zero** storage call sites today (N/A) | Re-check when storage is introduced |
| Backup restore drill | Needs a scratch Supabase project | User account required |
| FK/type hardening migration (F6) | Schema-wide change, needs downtime window | User decision |
| Git history at repo root | No root git repo yet (`backend/` repo scanned clean: 0 secret matches over 1 commit) | `git init` pending (see DEPLOYMENT.md §7) |

---

## APPENDIX H1 — backend hardening executed 2026-11-27 (revision 78.113-H1)

Scope: backend-only. No frontend asset, Capacitor config, or APK was modified.
The shipped APK remains `NutriIndex-v78.113-release.apk`, 10,643,191 bytes,
SHA-256 `2968355F80AD8A1D822353A04B819C7486A0ADCD6848AAA3DD6207F5AFEE13E7`;
its embedded `app.js`/`index.html` still hash-match `frontend/www` (gates H1).

### H1.1 HIGH: webhook replay / duplicate refund — FIXED AND VERIFIED

Previous state: per-process `Map` dedup (`index.js:238-251`) plus an unawaited
refund IIFE in `webhook-handler.js`. A replay after restart or on replica 2
could issue a second Razorpay refund.

Implemented:
- Durable claim marker uses the existing `webhook_logs` bigint PRIMARY KEY.
  `database.claimWebhookEvent()` inserts a deterministic 60-bit hash of the
  Razorpay event id; a unique violation is treated as a replay. Failed work
  calls `releaseWebhookEvent()` so the provider retry can run again. If the
  claim cannot be made, the route returns 503 and NO side-effect runs.
- Event id now prefers `payload.id`; the fallback hashes `event + raw body`,
  so `payment.captured` and `payment.failed` can no longer collapse onto one
  payment id.
- Referral renewal refund now claims the credit atomically with
  `status pending -> processing` and `used_at` as the claim timestamp; stale
  claims are reclaimable after 10 minutes without a schema change. The refund
  is awaited, the credit is marked used only after provider success, and a
  provider-side refund carrying `notes.referral_credit_id` blocks a second
  refund if a crash occurred after the provider call but before the local
  update.

Evidence: `build/emulator-evidence/backend-tests-78113-H1.txt` (56 pass / 0
fail, including real HTTP signed-webhook replay + bad-signature tests),
`live-security-probe-78113-H1.txt` (18 pass / 0 fail: first claim, replay,
process-boundary claim, release, retry, duplicate credit claim blocked, stale
processing credit discovered and reclaimed),
`gates-v78.113-H1.txt` (all sections EXIT=0, 0 failed sections). Probe rows
and probe auth users were cleaned up and verified at zero leftovers.

### H1.2 HIGH: shared `products` catalog writable by any signed-in user — STILL FAIL

Fresh live two-account probe again returned 201 for an authenticated INSERT
into `products`. This is unchanged from finding F1. A migration that removes
`ni_cat_insert` / `ni_cat_update` and keeps read-only `ni_cat_select` was
prepared at `backend/migrations/2026-11-27-rls-hardening.sql`, but it was NOT
executed: there is no `psql`, `supabase` CLI, Docker, or `exec_sql` RPC
available in this environment, and the service-role API key cannot run DDL.
Status remains **FAIL / migration prepared, not applied**.

### H1.3 MEDIUM: plaintext password column and dual owner columns — BLOCKED

The same prepared migration includes the pre-flight password audit, column
drop, and `userId -> user_id` backfill. It was not executed for the same DDL
blocker. No code path writes `users.password` (static trace unchanged), so
this is a latent risk, not an observed plaintext credential exposure.

### H1.4 Database/storage checks executed

- Supabase connectivity: PASS (`Supabase connected OK` + health 200).
- Two-account `scan_history` isolation: PASS (cross-account SELECT 0 rows,
  cross-account UPDATE 0 rows, owner insert PASS).
- Storage inventory via service role: PASS, 0 buckets exist; no private bucket
  policy is currently exercised by the app. This is recorded as PASS for
  inventory, N/A for bucket-policy testing.
- Probe cleanup: `products`, `scan_history`, `webhook_logs`,
  `referral_credits`, and probe auth users all verified at 0 leftovers.

## H2. Live recheck and DDL path investigation (2026-11-27)

Fresh evidence: `build/emulator-evidence/live-security-probe-78113-H2.txt`
(18 pass / 0 fail) and `reverify-78113-H2.txt`.

- Supabase connectivity and both-account `scan_history` isolation: PASS.
- Storage inventory: PASS, 0 buckets. No private bucket exists yet, so bucket
  policy enforcement remains N/A rather than PASS.
- Durable webhook claim and referral-credit claim: PASS, replay/release/retry
  and stale reclaim all verified against the live database.
- F1 catalog write hole: STILL FAIL. The H2 probe again created a `products`
  row through an authenticated client and received 201. The row was deleted.
- F2 password column / F3 ownership backfill: still BLOCKED. The reviewed
  migration at `backend/migrations/2026-11-27-rls-hardening.sql` remains
  unexecuted.

DDL path check: `psql`, `pg_dump`, `supabase` CLI and Docker are not installed;
`DATABASE_URL` and `SUPABASE_ACCESS_TOKEN` are absent; the Supabase dashboard
was opened in the in-app browser but stopped at Sign in. The service-role API
key cannot execute DDL through PostgREST. Therefore no production SQL was run
in H2, and no status was upgraded without evidence.

H2 postscript — browser SQL Editor session outcome
---------------------------------------------------
Three user-confirmed sign-in attempts in the in-app Review-pane browser did not
produce a durable Supabase Dashboard session: the tab returned to
`/dashboard/sign-in` before any SQL could be submitted, and storage inspection
showed no auth session. Therefore the reviewed migration was NOT executed, no
DDL or data change was made, and no status was upgraded. F1 stays FAIL;
F2/F3 stay BLOCKED. See `reverify-78113-H2.txt`.

## H3. Live database/auth/storage batteries (2026-11-28)

New evidence (all against the live tunnel backend, no source or APK change):

- `build/emulator-evidence/account-isolation-live-78113-H4.txt` — 19/19 PASS,
  0 FAIL, 0 BLOCKED. Two service-created throwaway users were logged in
  through the real backend; A's quota consumption left B's counters intact,
  the 4th scan returned `429 SCAN_LIMIT`, the 4th AI call returned
  `429 AI_LIMIT`, and B's attempts to read A's quota, subscription and
  payments or cancel A's subscription all returned 403. Anonymous AI and
  upload returned 401, the removed auto-confirm route returned 410, a
  non-admin JWT was refused on `/api/admin/users`, and `/api/health` exposed
  only `db,ok`. Both probe users were deleted in cleanup.
- `build/emulator-evidence/backup-restore-live-78113-H3.txt` — 16/0 PASS.
  Backup without a token was refused; backup with the admin token returned
  valid JSON arrays for `users`, `subscriptions`, `products`; restore with a
  wrong token returned 401; invalid JSON and unknown sections were refused;
  a real backup round-tripped with numeric counts
  `{"users":2,"subscriptions":0,"products":0}`. No secret value or stack
  frame appeared in any response body.
- `build/emulator-evidence/upload-limits-live-78113-H4.txt` — 6/0 PASS. The
  upload endpoint required auth, rejected `.txt` (400) and fake JPEG magic
  (415), accepted a valid JPEG header for metadata only (200, nothing
  persisted), and rejected a 31 MB body with `413` "Maximum 30MB allowed".
- `build/emulator-evidence/auth-login-live-78113-H4.txt` — 11/0 PASS. A
  non-existent account was rejected with 401, valid credentials logged in,
  authenticated quota access worked, garbage and absent bearer tokens were
  rejected, and seven rapid bad logins produced `401,401,401,401,401,429,429`.
  Password reset is client→Supabase by design; there is no server reset
  route to abuse.

Findings unchanged by H3: F1 shared `products` client write hole is still
FAIL (no DDL path was obtained); F2 `users.password` and F3 legacy `userId`
ownership backfill remain BLOCKED; storage inventory remains 0 buckets, so
private-bucket policy testing remains N/A. The backup/restore drill is now
PASS, but full production disaster recovery remains BLOCKED because no
provider-managed retention/restore was exercised.

## H6. v78.114 frontend rebuild - no database change (2026-11-28)

The v78.114 release changed only `frontend/www/index.html` (WebView CSP and
version strings) and `frontend/android/app/build.gradle` (versionCode 143 /
versionName 78.114). No SQL, RLS policy, storage policy, backend source or
service-role configuration was modified. Therefore every database finding in
this document is unchanged:

- F1 (shared `products` catalog writable by any authenticated user) remains
  **FAIL / FAILED-OPEN HIGH**. `backend/migrations/2026-11-27-rls-hardening.sql`
  is still prepared but NOT executed; the last live probe returned HTTP 201 for
  an authenticated `products` INSERT. The CSP rebuild did not touch this hole.
- F2 (`users.password` audit/drop) and F3 (legacy `userId` to `user_id`
  ownership backfill) remain **BLOCKED**; no durable Supabase SQL Editor
  session, psql, CLI, Docker, `DATABASE_URL` or `exec_sql` RPC was available,
  and the service-role key cannot run DDL.
- Storage inventory remains 0 buckets; private-bucket policy testing remains
  N/A. Full production disaster recovery remains BLOCKED; only the admin-gated
  backup/restore drill is PASS.

`build/emulator-evidence/gates-v78.114.txt` reconfirms the backend test suite
(56 tests), 0 production dependency vulnerabilities and 0 secret leaks after
the frontend edit. It does **not** constitute a database-policy verification;
no authenticated `products` INSERT was retried in H6, so F1 stays FAIL on the
H2 evidence rather than being upgraded or silently dropped.

---

## H7. v78.115/v78.116 database and realtime checks (2026-11-29)

No SQL, RLS policy, storage policy or service-role setting was changed in
v78.115/v78.116. All findings below are therefore carried forward explicitly,
not silently closed.

| Finding | Status | Evidence / reason |
|---|---|---|
| Supabase connectivity, realtime DB checks | PASS | `http://127.0.0.1:3001/api/health` → `{"ok":true,"db":"connected"}`; backend 55/55 includes `Supabase connected OK`, storage/ownership and write-read checks |
| Two-account isolation | PASS | `account-isolation-live-78113-H4.txt`: 19/19; v78.115 v78.116 `app.js` auth changes do not touch RLS ownership  [qualifier: PASS (carried)]|
| Profile self-heal from verified JWT | PASS | `backend/index.js` `GET /api/profile` creates a missing `users` row from verified JWT + `user_metadata.name` only; live v78.115/v78.116 runtime showed `Hello, Runtime Verify!` after stored name was cleared |
| Shared `products` catalog client-write lock (F1) | FAIL | Fresh authenticated INSERT returned `201` in v78.115; prepared migration `backend/migrations/2026-11-27-rls-hardening.sql` still NOT executed; `gates-v78.116.txt` does not claim policy verification  [qualifier: FAIL / OPEN HIGH]|
| `users.password` audit/drop (F2) | BLOCKED | Section 0 audit and `drop column` are prepared but no durable Supabase SQL Editor/DDL path was available; service-role key cannot run DDL |
| Legacy `userId` → `user_id` backfill (F3) | BLOCKED | Same DDL/DML permission blocker; ownership probe counts prepared in migration Section 0 |
| Atomic quota RPC (`get_daily_usage`) | BLOCKED | Backend still logs `[quotas] RPC missing — running non-atomic fallback`; `2026-10-28-quotas.sql` prepared, not executed; fail-closed fallback is tested in 55/55 |
| Storage buckets / private medical files | BLOCKED | Inventory remained 0 buckets; no bucket-level ownership policy test was possible  [qualifier: N/A on current project]|
| Backup/restore drill vs production DR | PASS | Unchanged from H3: one admin-gated JSON round-trip passed; provider-managed retention/restore was not exercised  [qualifier: PASS drill / BLOCKED full DR]|
| Live MiMo provider response | BLOCKED | `MIMO_API_KEY` absent; backend log repeats `[mimo] NOT_CONFIGURED`; Gemini fallback returned 200 but does not satisfy MiMo-primary acceptance |
| Payment entitlement lifecycle | BLOCKED | Razorpay env values remain placeholders (`YOUR...`); live `/api/create-order` returns 500; UI correctly shows `Payment Failed` / `Payment service unavailable` instead of unlocking premium |

A single reviewed execution plan now exists at
`backend/migrations/RUNBOOK-2026-11-29.md`. It orders the quota migration first,
then Section 0 audits, then F2/F3/F1 remediation, then mandatory live probes.
It is explicitly **prepared, not executed**; no row above may be upgraded from
that document alone. After execution, an authenticated `products` INSERT must
return `42501` and the MiMo key must be set in the deployed backend before the
corresponding FAIL/BLOCKED rows can be reconsidered.


---

## H8. v78.117 database, quota and entitlement checks (2026-11-29)

No SQL, RLS policy, storage policy, service-role setting, quota RPC or schema
change was executed in v78.117. All database findings are therefore carried
forward explicitly; the frontend/backend hardening in this release does not
silently close them.

| Finding | Status | Evidence / reason |
|---|---|---|
| Supabase connectivity and health/readiness/liveness | PASS | `http://127.0.0.1:3001/api/health` → `{"ok":true,"db":"connected"}`; `npm-test-78117.txt` 58/58 includes health, readiness and liveness |
| Two-account isolation | PASS | Carried from `account-isolation-live-78113-H4.txt` 19/19; v78.117 auth/quota edits do not alter RLS ownership |
| Profile self-heal from verified JWT | PASS | `backend/index.js` `GET /api/profile` creates a missing `users` row from verified JWT + `user_metadata.name`; `cdp-78117-login-valid.json` shows `Hello, Runtime Verify!` |
| Auth before user-existence disclosure | PASS | Six `requireSelfAuth, verifyUserExists` chains; missing `userId` 400; unauth `/api/subscription`, `/api/payments`, `/api/referral` 401 in `live-backend-security-78117.txt`; cross-user authenticated IDs 403 in `cdp-78117-auth-quota.json` |
| Free/trial quota state and limits | PASS | `cdp-78117-auth-quota.json`: `isPaid=false`, `trialActive=true`, limits `{scansPerDay:3,aiPerDay:3}`, remaining `{scans:2,ai:2}`; backend regressions prove trial is not paid |
| Paid unlimited usage end to end | BLOCKED | No real paid subscription exists; payment credentials are placeholders and `/api/create-order` returns 500 |
| Client-side `products` writes | PASS | `frontend/www/app.js` has no `db.saveProduct`, `db.deleteProduct` or `_niWrite('products')`; admin UI uses server-verified token and `/api/admin/products`; `static-verify-78117.txt` |
| Shared `products` catalog DB policy (F1) | FAIL | Fresh authenticated INSERT previously returned HTTP 201; `backend/migrations/2026-11-27-rls-hardening.sql` and `backend/migrations/RUNBOOK-2026-11-29.md` are prepared but NOT executed; no DDL path. Removing client writes does not close a server-reachable hole |
| `users.password` audit/drop (F2) | BLOCKED | Section 0 audit and `drop column` prepared; no durable Supabase SQL Editor/DDL session, psql, CLI, Docker or `DATABASE_URL`; service-role key cannot run DDL |
| Legacy `userId` → `user_id` backfill (F3) | BLOCKED | Same DDL/DML permission blocker; ownership audit counts prepared in the migration |
| Atomic quota RPC (`get_daily_usage`) | BLOCKED | `backend/migrations/2026-10-28-quotas.sql` prepared, not executed; fail-closed fallback covered in 58/58 suite |
| Storage buckets / private medical files | BLOCKED | Inventory remains 0 buckets, so a private-bucket ownership policy test cannot be performed |
| Backup/restore drill | PASS | Unchanged H3 admin-gated JSON round-trip evidence in `backup-restore-live-78113-H3.txt` |
| Full production disaster recovery | BLOCKED | No provider-managed retention/restore was exercised |
| Live MiMo provider response | BLOCKED | `MIMO_API_KEY` absent; Gemini fallback 200 does not satisfy MiMo-primary acceptance |
| Payment entitlement lifecycle | BLOCKED | Razorpay env values remain placeholders (`YOUR...`); live `/api/create-order` returns 500 |
| Secrets in worktree, git history, APK | PASS | `precommit-secret-scan-78117.txt`: 5 live values, 1,710 text files, 0 worktree leaks, 0 history leaks, 0 tracked `.env`; `gates-v78.117.txt`: 0 APK leaks and 0 env/source-map entries |

`backend/migrations/RUNBOOK-2026-11-29.md` remains a reviewed **prepared, not
executed** plan. Only executed SQL followed by a fresh authenticated `products`
INSERT returning `42501` can close F1; only a real MiMo key and real Razorpay
credentials can close the corresponding BLOCKED rows. No row in this section
was upgraded from the prepared documents alone.

---

## H9. v78.118 database, auth and entitlement verification (2026-11-29)

No SQL, RLS policy, storage policy, service-role setting, quota RPC or schema change was executed in v78.118. All database findings from H8 remain in force. The release changed frontend bootstrap/auth validation, backend auth/profile validation and the Android/WebView bundle; it did not close any server-side data-policy hole by itself.

`backend/index.js` now hashes/validates signup and login input, requires `access_token` for protected profile access, creates/self-heals `role:'user'`, and continues to use `requireSelfAuth` before `verifyUserExists` on all six self-data routes. `frontend/www/app.js` no longer accepts a cached `nutri_index_session` as identity: boot starts at `null`, verifies the Supabase token, and deletes any `ni_backend_url` override. `live-backend-security-78118.txt` proves health 200 plus 401 responses for unauthenticated subscription, payments, referral, profile and quota routes. `cdp-78118-auth-quota.json` proves cross-user subscription/payments 403, profile 200 with `role=user`, `isPaid=false`, `trialActive=true`, and limits 3/3.

| Finding | Status | Evidence / reason |
|---|---|---|
| Supabase connectivity, health/readiness/liveness | PASS | `live-backend-security-78118.txt`: `/api/health` 200 `{"ok":true,"db":"connected"}`; `backend-tests-78118.txt` 61/61 includes connectivity, health, readiness and liveness |
| Auth before user-existence disclosure | PASS | Six safe `requireSelfAuth, verifyUserExists` chains and zero reversed chains in `gates-v78.118.txt`; missing `userId` returns 400; unauth routes 401 in `live-backend-security-78118.txt`; cross-user IDs 403 in `cdp-78118-auth-quota.json` |
| Profile self-heal and server-owned role | PASS | `backend/index.js` selects `role` and self-heals `role:'user'`; `cdp-78118-auth-quota.json` `/api/profile` 200 `role=user`; `cdp-78118-login-valid.json` shows `Hello, Runtime Verify!` |
| Verified-only local session from GoTrue token | PASS | `static-verify-78118.txt`, `frontend-tests-78118.txt` 45/45, `cdp-78118-fake-after-reload.json` (fake session rejected) and `cdp-78118-after-reload.json` (verified reload persists) |
| No client-side `products` writes | PASS | `static-verify-78118.txt`: no `db.saveProduct`, `db.deleteProduct` or `_niWrite('products')`; admin UI remains server-token gated |
| Free/trial quota state and limits | PASS | `cdp-78118-auth-quota.json`: `isPaid=false`, `trialActive=true`, `{scansPerDay:3,aiPerDay:3}`; backend suite includes trial-not-paid and IST-reset regressions |
| Trial plan is not paid entitlement | PASS | `backend/index.js` excludes `plan_id='trial'`, `free_trial` and `trial-` subscription IDs; backend 61/61 and live quota response agree |
| Shared `products` catalog DB policy (F1) | FAIL | Fresh authenticated INSERT previously returned HTTP 201; `backend/migrations/2026-11-27-rls-hardening.sql` and `RUNBOOK-2026-11-29.md` remain prepared, not executed; removing client writes does not close the server-reachable hole |
| F2 `users.password` audit/drop | BLOCKED | Section 0 audit and `drop column` prepared, but no durable SQL Editor/DDL session, psql, CLI, Docker or `DATABASE_URL`; service-role key cannot run DDL |
| F3 legacy `userId` → `user_id` backfill | BLOCKED | Same DDL/DML permission blocker; ownership audit counts prepared in the migration |
| Atomic quota RPC (`get_daily_usage`) | BLOCKED | `2026-10-28-quotas.sql` prepared, not executed; fail-closed fallback covered by 61/61 |
| Storage buckets / private medical files | BLOCKED | Inventory remains 0 buckets, so bucket-level ownership policy testing cannot be performed |
| Backup/restore drill | PASS | Carried from H3 admin-gated JSON round-trip evidence; unchanged by v78.118 |
| Full production disaster recovery | BLOCKED | No provider-managed retention/restore was exercised |
| Live MiMo `mimo-v2-flash` primary | BLOCKED | `MIMO_API_KEY` absent; Gemini fallback does not satisfy the primary-only requirement |
| Payment entitlement lifecycle and paid unlimited usage | BLOCKED | Razorpay values begin `YOUR`; `/api/create-order` returned 500; no paid entitlement was created |
| Secrets in worktree, git history and APK | PASS | `precommit-secret-scan-78118.txt` and `gates-v78.118.txt`: 5 live values checked, 0 worktree/history/APK leaks, 0 tracked `.env`, 0 public-folder `.env`, 0 source-map/env entries |

`backend/migrations/RUNBOOK-2026-11-29.md` remains a reviewed prepared, not executed plan. Only executed SQL followed by a fresh authenticated `products` INSERT returning `42501` can close F1. Only a real MiMo key and real Razorpay credentials can close the corresponding BLOCKED rows. No row in this section was upgraded from prepared documents alone.


---

## H10. v78.119 database, auth and entitlement verification (2026-11-30)

No SQL, RLS policy, storage policy, service-role setting, quota RPC or schema change was executed in v78.119. All database findings from H8/H9 remain in force. The release changed frontend session authority and alternatives gating; it did not close any server-side data-policy hole by itself. Backend `index.js` is byte-identical to v78.118 (SHA-256 `05BE03519A400A385D38361731CEBF5493E398C39CB3DC0740260A63115386E6`).

`_niLoginViaBackend()` now fetches `/api/profile` with the verified bearer token before session construction, so `role`, `membership` and `trial_end_date` are server-owned on the login path. The login-time local trial/member seed was removed. `live-backend-security-78119.txt` proves backend health 200 and 401 for unauthenticated subscription, payments, referral, profile and quota routes. `cdp-78119-auth-quota.json` proves cross-user subscription/payments 403, profile 200 with `role=user`, `isPaid=false`, `trialActive=true`, and limits 3/3. The frontend still contains no `db.saveProduct`, `db.deleteProduct` or `_niWrite('products')` call.

| Finding | Status | Evidence / reason |
|---|---|---|
| Supabase connectivity and health/readiness/liveness | PASS | `live-backend-security-78119.txt`: `/api/health` 200 `{"ok":true,"db":"connected"}`; `backend-tests-78119.txt` 61/61 includes connectivity, health, readiness and liveness |
| Auth before user-existence disclosure | PASS | Six safe `requireSelfAuth, verifyUserExists` chains and zero reversed chains in `gates-v78.119.txt`; missing `userId` returns 400; unauth routes 401 in `live-backend-security-78119.txt`; cross-user IDs 403 in `cdp-78119-auth-quota.json` |
| Profile self-heal and server-owned role/trial | PASS | `backend/index.js` selects `role` and self-heals `role:'user'`; login now fetches `/api/profile` before session build; `cdp-78119-login-valid.json` shows `Hello, Runtime Verify!`; `cdp-78119-auth-quota.json` `/api/profile` 200 `role=user` |
| Verified-only local session from GoTrue token | PASS | `static-verify-78119.txt`, `frontend-tests-78119.txt` 47/47, `cdp-78119-fake-after-reload.json` and `cdp-78119-after-reload.json` |
| No client-side `products` writes | PASS | `static-verify-78119.txt` and `gates-v78.119.txt`: no `db.saveProduct`, `db.deleteProduct` or `_niWrite('products')`; admin UI remains server-token gated |
| Free/trial quota state and limits | PASS | `cdp-78119-auth-quota.json`: `isPaid=false`, `trialActive=true`, `{scansPerDay:3,aiPerDay:3}`; backend 61/61 includes trial-not-paid, paid `limits=null` and IST reset |
| Trial plan is not paid entitlement | PASS | Backend excludes `plan_id='trial'`, `free_trial` and `trial-` subscription IDs; backend 61/61 and live quota response agree |
| Shared `products` catalog DB policy (F1) | FAIL | Fresh authenticated INSERT previously returned HTTP 201; `backend/migrations/2026-11-27-rls-hardening.sql` and `RUNBOOK-2026-11-29.md` remain prepared, not executed; removing client writes does not close the server-reachable hole |
| F2 `users.password` audit/drop | BLOCKED | Section 0 audit and `drop column` prepared, but no durable SQL Editor/DDL session, psql, CLI, Docker or `DATABASE_URL`; service-role key cannot run DDL |
| F3 legacy `userId` → `user_id` backfill | BLOCKED | Same DDL/DML permission blocker; ownership audit counts prepared in the migration |
| Atomic quota RPC (`get_daily_usage`) | BLOCKED | `backend/migrations/2026-10-28-quotas.sql` prepared, not executed; fail-closed fallback covered by 61/61 |
| Storage buckets / private medical files | BLOCKED | Inventory remains 0 buckets, so bucket-level ownership policy testing cannot be performed |
| Backup/restore drill | PASS | Carried from H3 admin-gated JSON round-trip evidence; unchanged by v78.119 |
| Full production disaster recovery | BLOCKED | No provider-managed retention/restore was exercised |
| Live MiMo `mimo-v2-flash` primary | BLOCKED | `MIMO_API_KEY` absent; Gemini fallback does not satisfy the primary-only requirement |
| Payment entitlement lifecycle and paid unlimited usage | BLOCKED | Razorpay values begin `YOUR`; `/api/create-order` returned 500; no paid entitlement was created |
| Secrets in worktree, git history and APK | PASS | `gates-v78.119.txt`: 5 live values checked, 0 worktree/history/APK leaks, 0 tracked `.env`, 0 public-folder `.env`, 0 source-map/env entries |

`backend/migrations/RUNBOOK-2026-11-29.md` remains a reviewed prepared, not executed plan. Only executed SQL followed by a fresh authenticated `products` INSERT returning `42501` can close F1. Only a real MiMo key and real Razorpay credentials can close the corresponding BLOCKED rows. No row in this section was upgraded from prepared documents alone.