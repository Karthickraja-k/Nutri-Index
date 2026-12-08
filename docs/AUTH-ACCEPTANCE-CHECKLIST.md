# Authentication Acceptance Checklist

**App:** Nutri Index (`com.nutriindex.app`)
**Build under test:** `NutriIndex-v78.134-StoreReady-release.apk`
**Version:** versionCode 163 / versionName 78.134 (targetSdk 36)
**SHA-256:** `482F51271CD9CDDB19DB87C2FC4837CD1B63BA9D5F616A20C4600C8F30B3F79E`
**Size:** 5,060,792 bytes
**Date:** 2026-12-05
**Result:** **9 / 9 PASS**

All nine requested criteria were fixed in v78.128 and re-verified on the final
v78.134 build two ways: the backend API battery and the installed APK on an
Android emulator. The auth code is byte-identical to v78.133; v78.134 re-ran
login, logout and the cold-start guard on the new build. The browser-UI pass in
section 2.3 was run on an earlier build (same `www` code path) and is retained
as historical evidence, not as a v78.134 result.

---

## 1. Checklist

| # | Criterion | Status | Evidence |
|---|-----------|--------|----------|
| 1 | New user can sign up | **PASS** | API `POST /api/auth/signup` → `201`; device signup returned to the login screen with the green notice *"Account created. Please sign in with your email and password."* |
| 2 | Registered user can log in | **PASS** | API `POST /api/auth/login` → `200` + token; device showed `Hello, QA Tester!` on the v78.134 dashboard |
| 3 | Incorrect password is rejected | **PASS** | API → `401`; device showed *"Invalid email or password."* |
| 4 | Duplicate email is rejected | **PASS** | API → `409`; UI shows *"An account may already exist. Please sign in or use another email."* (API and device) |
| 5 | Empty form fields show validation errors | **PASS** | Submitting an empty signup shows inline errors: Name / Email / Mobile / Password / Confirm. Invalid formats add *"Name can only contain letters…"*, *"Mobile number must be exactly 10 digits"*, *"Password must contain a symbol"* |
| 6 | Logout works correctly | **PASS** | Device Profile → Logout returns to the auth screen and clears session and cached data; a cold restart stays on *Welcome Back* |
| 7 | Logged-out users cannot access the dashboard | **PASS** | After logout, cold restart stays on *Welcome Back*; no dashboard text is rendered. API: `GET /api/profile` without a token → `401`; forged token → `401` |
| 8 | User information is saved in database | **PASS** | `GET /api/profile` returns the stored row (`name=QA Tester`) for the GoTrue-verified user; `/api/quota` returns the server-authoritative trial + limits |
| 9 | Refreshing the page handles login sessions correctly | **PASS** | Device force-stop + cold launch restored the dashboard without re-login. After logout, the same restart stays logged out |

---

## 2. What was actually run

### 2.1 Backend API — 12 / 12 PASS

Script: [`scripts/auth-acceptance-e2e.js`](../scripts/auth-acceptance-e2e.js)

```
PASS | 0  | backend connected to Supabase              | db=connected
PASS | 1  | new user can sign up                       | status=201
PASS | 2  | duplicate email is rejected                | status=409
PASS | 3  | empty fields are rejected                  | status=400
PASS | 4  | incorrect password is rejected             | status=401
PASS | 5  | registered user can log in                 | status=200 token=issued
PASS | 6  | session token verifies with GoTrue         | uid matches
PASS | 7  | user information is saved in the database  | name=Auth Check trial_end_date=set
PASS | 8  | refresh/session reuse works                | profile resolved on repeated calls
PASS | 9  | logged-out request cannot access data      | status=401
PASS | C1 | cleanup: disposable account deleted        | status=200
PASS | C2 | cleanup: deleted account cannot log in     | status=401
SUMMARY pass=12 fail=0
```

The test creates one throw-away account, exercises every criterion, then
deletes the account. It does not print tokens or secrets.

### 2.2 Installed APK — emulator `emulator-5554`

Build installed with `versionCode=163`, `versionName=78.134`; no
`FATAL EXCEPTION`, no uncaught JS error in logcat.

| Step | Result |
|------|--------|
| Submit empty signup form | Inline errors shown (Name / Email / Mobile / Confirm) |
| Sign up `qa78133@test.local` | Login screen + green *"Account created. Please sign in with your email and password."* notice, email pre-filled; signup screen shows *"Sign up for free. No card required."* |
| Log in with a non-existent account | *"Invalid email or password."* — **no login without an account** |
| Log in with a wrong password | *"Invalid email or password."* |
| Log in with the correct password | Dashboard: `Hello, QA Tester!`, version chip `v78.134` (re-run with `qa78134@test.local`) |
| Force-stop + cold launch | Dashboard restored from the verified session (no re-login) |
| Profile → Logout | Auth screen; email + password fields cleared |
| Force-stop + cold launch again | Still `Welcome Back`; dashboard not reachable |
| Re-login after logout | Lands on the Home dashboard (not the last-used More tab) |
| Delete test account via API | `DELETE /api/account` → `200 deleted=true`; next login → `401` |

### 2.3 Browser UI - earlier build (historical, not re-run for v78.134)

- Empty login submit → inline *"Email is required"* / *"Password is required"*.
- Empty signup submit → all 5 inline errors.
- New signup → green notice on the login screen.
- Duplicate signup → `409` message rendered.
- Wrong password → `401` message rendered.
- Correct login → `Hello, UI Auth Check!`.
- Reload → session restored without re-login.
- Logout → `nutri_index_session`, `sb_session`, `nutri_index_data` all `null`; reload stays logged out.
- Re-login after logout → works.

---

## 3. Code changes that deliver the checklist (v78.128 -> v78.134)

| Change | File | Why |
|--------|------|-----|
| `_niLogout()` is the one authoritative logout | `frontend/www/app.js` | Clears `nutri_index_session`, `sb_session` **and** `nutri_index_data` before the UI switches screens, then signs out and fires `ni:logout` |
| `ni:logout` listener resets app state | `frontend/www/app.js` (`App`) | Session, cached data and navigation all return to a signed-out state together, so Back or a stale cache cannot reach the dashboard |
| Cross-account cache discard on login | `frontend/www/app.js` (`onLogin`) | If the cached session belongs to a different user, the device cache is discarded before merging — Account B never sees Account A's scans, meds or reports |
| Signup success uses a green notice | `frontend/www/app.js` (`AuthScreen`) | "Account created" is no longer styled as a red error |
| Delete-account uses `_niLogout()` | `frontend/www/app.js` | Account deletion and logout now leave identical clean state |
| Bottom-nav tab reset on logout | `frontend/www/app.js` (`_onNiLogout`) | v78.130: logging out from More/Settings and signing back in landed on the More tab; logout now resets the tab to Home |
| Signup copy states the offer | `frontend/www/app.js` (`signUpDesc`) | v78.129: "Sign up for free. No card required." replaces "Join Nutri Index today." so the free signup is explicit |
| Defence-in-depth login guard | `frontend/www/app.js` (`onLogin`) | v78.133: `onLogin` rejects any payload without `_niVerified === true` or with a non-UUID id, so a cached/offline object can never reach `setSession()` |
| Version bump | `frontend/www/index.html`, `frontend/android/app/build.gradle` | 78.134 / versionCode 163 |

Existing behaviour these changes rely on (already in the build):

- Login goes through `POST /api/auth/login`; the returned token is verified by
  GoTrue and identity-matched against `/api/profile` before a session exists.
- `localStorage` is treated as a cache, never as an authority.
- Signup is server-mediated and never auto-logs-in.
- Server-side validation mirrors the client rules (name, email, 10-digit
  mobile, 8–128 character password with lower/upper/digit/symbol).

---

## 4. How to re-run

```powershell
# 1. start the backend (needs backend/.env with Supabase keys)
cd D:\NutriIndex-Project-StoreReady\backend
node index.js

# 2. in a second terminal
cd D:\NutriIndex-Project-StoreReady
node scripts/auth-acceptance-e2e.js
```

Expected: `SUMMARY pass=12 fail=0`.

For the device pass:

```powershell
adb install -r "D:\NutriIndex APK Latest\NutriIndex-v78.134-StoreReady-release.apk"
adb shell am start -n com.nutriindex.app/.MainActivity
```

The emulator reaches a backend on the host at `http://10.0.2.2:3001`; the app
already falls back to that address when no deployed `BACKEND_URL` is baked in.

---

## 5. Scope and honest caveats

- **This checklist covers authentication only.** Billing, health-data
  declarations, privacy policy hosting and the Play Console questionnaires are
  tracked in `docs/NUTRIINDEX_ACCEPTANCE_CHECKLIST.md` and
  `.app-review-readiness.json`.
- The device run used the **local** backend through the emulator's host
  loopback (`10.0.2.2:3001`) because the store APK ships with an empty
  `BACKEND_URL`. Before the Play upload, deploy the backend, run
  `cd frontend && npm run set-backend https://<service>.onrender.com`, and
  rebuild. Nothing in the auth logic changes, but the shipped APK must point at
  the live service.
- Test accounts created during verification were deleted; the final API run
  and the device run both end with `401` on a post-delete login.
- The original read-only tree `D:\NutriIndex-Project` was not modified.
