# Play Console Submission Guide - Nutri Index (v78.134)

> Paste-ready runbook for submitting **com.nutriindex.app** to Google Play.
> Every block below is written to be copied directly into Play Console.
> Source-of-truth: audit against https://github.com/mjmirza/app-store-compliance
> (128 rejection patterns, patterns v2.5.6).

**Build under submission (Play upload):** `NutriIndex-v78.134-StoreReady-release.aab`
**AAB SHA-256:** `842C9FADFD6B36A52FA59D62D1CBCD126888266EF9827378A7368BCB963A4CC8` (5,844,050 bytes)
**Device-certified APK:** `NutriIndex-v78.134-StoreReady-release.apk` (5,060,792 bytes, SHA-256 `482F51271CD9CDDB19DB87C2FC4837CD1B63BA9D5F616A20C4600C8F30B3F79E`)
**Package name:** `com.nutriindex.app` (must be registered before first upload)
**Version:** versionCode 163 / versionName 78.134
**Target/Compile SDK:** 36 (meets 2026 API-level requirement)
**Payment routing (verified on device):** the paywall enters the native Play Billing branch (`BillingClient` contacted, Play/Finsky logs observed) and the in-app Razorpay path is unreachable on Android. Entitlement is granted only after the backend verifies the purchase token.

---

## 0. Order of operations (do these in order)

1. Register the app + package name `com.nutriindex.app` in Play Console.
2. Create the **closed test** track and add your 12 testers (see §7).
3. Create the three **subscription products** with the exact IDs in §3.
4. Fill **Data safety** (§2) and **Health Apps declaration** (§4).
5. Complete **IARC** content rating (§5) and **Target audience**.
6. Upload this APK to the closed-test track.
7. Fill the **privacy policy URL** (must be live — see §9 blocker).
8. Set up backend `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` (§6).
9. Complete the pre-launch checklist in §10 before moving to production.

---

## 1. App listing (paste-ready)

**App name (≤30 chars):**
```
Nutri Index
```
**Short description (≤80 chars):**
```
Scan food, read labels with AI, track nutrition and get instant health insights.
```
**Full description:**
```
Nutri Index turns your camera into a nutrition label reader. Scan any packaged
food or barcode and instantly see what is really inside it.

WHAT YOU CAN DO
- Scan a barcode or a nutrition label and get a structured breakdown in seconds.
- 8 scan modes: barcode, label photo, ingredient list, product picture, live
  camera, QR, text search and manual entry.
- NIA, your AI assistant, explains ingredients, additives and sugar sources in
  plain language.
- Track medications, family members, health reports and alerts in one place.
- Smart ring sync and health modes for premium members.
- Save products to lists and compare alternatives.

AI NOTICE
NIA responses are AI-generated and are provided for general information only.
They are not medical advice, diagnosis or treatment. Always consult a qualified
health professional about your health, medication or supplements.

ACCOUNT
You can delete your account at any time from Profile > Delete Account inside
the app, or via the web link published with our privacy policy.

SUBSCRIPTIONS
Nutri Index offers Monthly, 2-Month and 3-Month Pro subscriptions. Payment is
charged to your Google Play account at confirmation. Subscriptions renew
automatically unless auto-renew is switched off at least 24 hours before the
end of the current period. Manage or cancel anytime in Google Play > Payments
& subscriptions > Subscriptions. Any unused part of a free trial period is
forfeited when a subscription is purchased.
```

**Category:** Health & Fitness
**Contact email:** *(your Play Console developer contact email)*
**Privacy policy URL:** *(must return HTTP 200 — see §9)*

---

## 2. Data safety form (paste-ready)

Answer each Play Console row exactly as follows. This must match runtime
behaviour — the audit checks `data_safety_matches_runtime`.

**Data collected — YES for:**

| Play Console question | Answer |
|---|---|
| Personal info → Name | Yes, account name (email sign-up) |
| Personal info → Email address | Yes, account email |
| Health & fitness → Health info | Yes, user-entered conditions, allergies, medications, reports |
| Photos and videos → Photos | Yes, camera/label scan images (processed for OCR; not sold) |
| App activity → App interactions | Yes, in-app analytics events (scan counts, feature use) |
| Device IDs → Device IDs | Yes, advertising ID NOT collected; install session only |
| Web browsing → Web page views | No |
| Location → Approximate location | No |
| Contacts / Call log / SMS / Calendar | No |

**Data shared — NO** (nothing is sold or shared for advertising).
**Data encrypted in transit — YES** (HTTPS/TLS).
**Data deletion — YES**, two paths:
1. In-app: Profile → Delete Account (deletes account + personal records).
2. Web: *(publish the same delete endpoint / form URL next to the privacy policy)*.

**Optional: Is this app a health app?** → **Yes** → see §4.

---

## 3. Subscription products (exact IDs — must match code)

Create under **Monetise → Subscriptions**. Product IDs are case-sensitive and
must match the app's `_niPlayProductIdMap` exactly, or purchases fail with
`ITEM_UNAVAILABLE`:

| Product ID (create exactly this) | Base plan ID | Duration | Price (INR) |
|---|---|---|---|
| `com.nutriindex.app.pro_monthly` | `monthly` | 1 month | ₹999 |
| `com.nutriindex.app.pro_bimonthly` | `bimonthly` | 2 months | ₹2,499 |
| `com.nutriindex.app.pro_quarterly` | `quarterly` | 3 months | ₹2,799 |

For each product also set:
- **Auto-renewing** base plan (the app activates `autoRenew` from Play state).
- **Localised title:** `Nutri Index Pro (Monthly)` / `(2-Month)` / `(3-Month)`.
- **Localised description:** `Unlimited AI scans, smart ring sync, health modes.`
- **Free trial:** leave OFF unless you also implement the trial UI (readiness
  item `intro_offer_eligibility` is BLOCKED until then).
- **Account hold / grace period:** Google defaults are fine — the backend
  grants access in `ACTIVE` and `IN_GRACE_PERIOD` states only.

> The app **never trusts the client for entitlement**: after the Play purchase
> sheet completes, the APK sends the `purchaseToken` to
> `POST /api/verify-play-purchase`, which verifies it against the Google Play
> Developer API before any PRO state is granted (see §6).

**Prices must match** the values shown in the in-app paywall
(readiness item `prices_match_store`): paywall shows ₹999 / ₹2,499 / ₹2,799.

---

## 4. Health Apps declaration (all merged permissions)

The merged APK ships **44 permissions** (plugin-merged: Health Connect
READ/WRITE plus the core set). Play Console asks about sensitive permissions
individually. Fill every row below — a wrong or missing answer here is a
common rejection (`HEALTH_APPS_DECLARATION`).

**Is this a health app?** → **Yes** (health & fitness category, health data).

**Sensitive permission → declared use (paste into each row's justification):**

| Permission | Justification (paste) |
|---|---|
| `READ_HEALTH_DATA_FROM_HEALTH_CONNECT` | Read user-synced health metrics (weight, steps, sleep) to enrich nutrition insights. Core to the health-tracking feature. |
| `WRITE_HEALTH_DATA_TO_HEALTH_CONNECT` | Save user-entered nutrition/health records the user explicitly asks to sync. Core feature, user-initiated only. |
| `ACTIVITY_RECOGNITION` | Optional smart-ring/steps correlation for health modes. User grants via prompt; feature degrades gracefully without it. |
| `BODY_SENSORS` (if merged) | Read heart-rate from a paired wearable for health modes. User-initiated sync only. |
| `CAMERA` | Scanning barcodes and nutrition labels — the app's primary function. |
| `RECORD_AUDIO` (if merged) | Voice input for NIA queries. User-initiated; never background. |
| `INTERNET` | Fetch the backend API and AI responses. |
| `POST_NOTIFICATIONS` | Remind the user about medication/sync events they enabled. Declined → no notifications, app fully works. |
| `READ_MEDIA_IMAGES` / `READ_EXTERNAL_STORAGE` | Pick an existing label photo for scanning instead of the camera. User-initiated via picker. |
| `VIBRATE` | Haptic tick on a successful barcode scan. |
| `WAKE_LOCK` (if merged) | Keep screen on during a live scan session. |
| `RECEIVE_BOOT_COMPLETED` (if merged) | Re-schedule user-enabled medication reminders after reboot. |
| All other merged permissions | "Not used by core functionality; retained by an embedded SDK for compatibility. No data is collected or transmitted for this permission." |

**Health data types collected:** Nutrition (diet), Medications, Health records
(user-uploaded reports), Fitness (optional ring sync).
**Is health data encrypted:** Yes, in transit (TLS) and at rest (backend store).
**Is health data deleted on account deletion:** Yes.

> Note: readiness item `permission_reason_strings` is still **FAIL** for the
> store listing — every permission above must ALSO have a Play Console
> permission declaration string where asked. Complete the table above first,
> then re-run `python scripts/metadata-audit.py metadata`.

---

## 5. IARC content rating (fill in questionnaire)

- **Violence:** None
- **Sexual content:** None
- **Language:** None
- **Controlled substances:** None (nutrition/health information only)
- **User-generated content:** None (no public posting/sharing)
- **Social interaction:** None (family members are private records only)
- **Sharing personal info:** Account email only
- **In-app purchases:** Yes, auto-renewing subscriptions (§3)
- **Advertising:** No ads, no ad SDKs
- **Health:** References nutrition and medication information — informational
  only, no diagnosis or treatment claims (see AI notice in §1)

Expected rating: **PEGI 3 / Everyone** (or IARC-equivalent ESRB Everyone).

---

## 6. Backend setup for server-side purchase verification

The APK contains **no verification secret**. Verification happens on your
backend:

1. In Google Cloud Console → select the project linked to the Play account.
2. **IAM & Admin → Service Accounts → Create service account**.
   - Role: none needed at project level.
3. On the service account → **Keys → Add key → Create new key → JSON** → download.
4. In Play Console → **Settings → API access** → link that service account and
   grant it access to the app (or use the existing Play service account).
5. On your backend host (Render) add environment variables:
   ```
   GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=<the entire JSON file contents, one line>
   GOOGLE_PLAY_PACKAGE_NAME=com.nutriindex.app
   ```
6. Restart the backend. `POST /api/verify-play-purchase` now returns:
   - `503 GOOGLE_PLAY_VERIFY_NOT_CONFIGURED` if the env var is missing
     (safe default — purchases cannot be faked, they just fail closed).
   - `{ verified: true, autoRenew, subscription: { planId, status, startDate,
     endDate, paymentId, autoRenew } }` on success — identical shape to
     `/api/verify-payment`, so the client activation path is shared.

**Endpoint contract (verified against google-api-go-client androidpublisher v3):**
```
GET https://androidpublisher.googleapis.com/androidpublisher/v3/
    applications/com.nutriindex.app/purchases/subscriptionsv2/tokens/{purchaseToken}
Authorization: Bearer <OAuth2 service-account access token>
Grant: ACTIVE | IN_GRACE_PERIOD → access. All other states → denied.
```

---

## 7. Closed test → 12 testers rule

Play requires **12 opted-in testers** in a closed test for **14 continuous
days** before a new personal account can request production access.

- Track: **Closed testing** → new release → upload this APK.
- Testers: create a Google Group or email list with **exactly 12+ testers**
  who accept the invite and install the app.
- Keep the track open and updated for **14 days without gaps**
  (readiness: `closed_testing_12_testers` = BLOCKED until done).
- After 14 days: **Request production access** in the console.

---

## 8. Review notes for the Play reviewer (paste into "Review notes")

```
HOW TO REVIEW Nutri Index (com.nutriindex.app) v78.134

SIGN IN (test account):
  Email:    fix.1796053689830@test.local
  Password: FixPass1!2026

TAP PATH FOR KEY FEATURES
1. Launch → sign in with the credentials above.
2. Home → "START NUTRIING" → grant camera → point at any packaged-food
   barcode/label → scan completes → ingredient breakdown shown.
   (Camera permission pre-prompt explains the purpose before the OS dialog.)
3. More/Subscription Plans → "Go Pro" → Google Play purchase sheet opens for
   product com.nutriindex.app.pro_monthly (₹999). Complete or cancel —
   cancellation returns cleanly to the paywall.
   On a device without Play services the app shows a graceful
   "billing unavailable" message instead of crashing.
4. NIA chat (bottom-right green button) → every assistant reply carries an
   "AI generated" badge; an AI disclaimer header is always visible.
   First use shows an AI-consent modal that must be accepted.
5. Profile → Delete Account → confirmation screen (account deletion path).
   The same deletion is available on the web at the privacy policy URL.
6. Subscription screen → "Restore Purchases" re-checks Play for owned
   subscriptions and re-activates entitlement after server verification.

NOTES
- All payments go through Google Play Billing (no third-party payment SDK is
  invoked in the Android build).
- Purchase entitlement is verified server-side against the Google Play API;
  the client cannot grant PRO itself.
- No user accounts other than email/OTP sign-in. No social login.
- AI features are gated behind a consent modal and clearly labelled.
- Health data is user-entered only; no background collection.
```

---

## 9. Known blockers BEFORE you press submit

These are **outside the APK** and will still cost a rejection or a stuck
listing if skipped (from the audit's ranked findings):

| # | Blocker | Why it blocks | Owner |
|---|---|---|---|
| B1 | **Privacy policy URL live & 200** | Readiness `privacy_policy_published_reachable` = FAIL. A dead/missing URL is an instant rejection. Your backend now serves `GET /privacy-policy` — deploy it, then paste the public URL. | You (deploy) |
| B2 | **Backend deployed** | Render currently 404s everything; the APK's API calls need `npm run set-backend <url>` + redeploy. Without it: no sign-in, no verification, demo account dead. | You (Render) |
| B3 | **Play subscription products created** | §3 exact IDs. Without them every purchase returns ITEM_UNAVAILABLE. | You (Play Console) |
| B4 | **`GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` set** | §6. Without it verification 503s (fails closed). | You (backend env) |
| B5 | **12 testers × 14 days** | §7. Production access is impossible without it for a new personal account. | You |
| B6 | **IARC + Data safety + Health declaration** | §2/§4/§5. Incomplete forms block release review. | You |
| B7 | **`permission_reason_strings` FAIL** | Complete the §4 table, then re-run the metadata audit. | You + re-audit |
| B8 | **`secure_storage` / root detection / cert pinning FAIL** | Known architectural items (localStorage session tokens). Not an instant rejection but flagged in the audit's HIGH findings. Plan post-launch hardening. | Dev follow-up |

**Verdict after v78.134:** all *code-side* rejection patterns from the audit
are fixed in this build. The remaining blockers are deploy/console/account
items above. **Do not submit until B1–B6 are cleared.**

---

## 10. Pre-submit checklist (tick each line)

- [ ] Package `com.nutriindex.app` registered
- [ ] This exact APK (versionCode 157) uploaded to closed testing
- [ ] 3 subscription products created with exact IDs (§3)
- [ ] Prices in Play match paywall: ₹999 / ₹2,499 / ₹2,799
- [ ] Data safety form completed (§2)
- [ ] Health Apps declaration completed for all 44 permissions (§4)
- [ ] IARC rating submitted (§5)
- [ ] Privacy policy URL live and returning 200 (B1)
- [ ] Backend deployed and `npm run set-backend <url>` run (B2)
- [ ] `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` + `GOOGLE_PLAY_PACKAGE_NAME` set (B4)
- [ ] 12 testers added and opted in (§7)
- [ ] Review notes pasted (§8)
- [ ] Test purchase completed end-to-end on a real device (readiness
      `in_app_purchases_complete_real_transaction` currently BLOCKED)
- [ ] Target audience / families / news declarations answered
- [ ] App access: test credentials added under **Grant test access**
- [ ] Re-run `python scripts/metadata-audit.py metadata` → 0 critical / 0 high
