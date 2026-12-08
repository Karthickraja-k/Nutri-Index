# Notes for Review — Nutri Index (com.nutriindex.app)

Paste the six sections below into **App Store Connect → App Review Information → Notes for Review**
and into the **Play Console → Setup → App content → App access** / review notes field.
Every box that says `[BLOCKED]` must be filled in before upload — a reviewer who cannot
get past login rejects under Apple 2.1 and Play's broken-experience rule.

---

## 1. Purpose of the app

Nutri Index scans a packaged food product by barcode or label photo and returns a
0-100 nutrition score, a plain-language ingredient breakdown, allergen alerts matched
to the user's health profile, and better alternatives in the same category. It also
contains a health profile, health modes (gym / pregnancy / kids), scan history and an
AI assistant ("NIA") that answers questions about the user's own scans.

It is an informational tool and is explicitly labelled in-app as not medical advice.

---

## 2. Demo account and tap path

`[BLOCKED]` — a dedicated reviewer account must exist and be confirmed working on the
day of submission. Do not reuse an internal test account that may be disabled.

```
Email:    [BLOCKED — create a dedicated reviewer account]
Password: [BLOCKED]
```

Verified tap path once signed in:

1. First launch → sign-in screen. Use the credentials above (email + password).
2. Dashboard → bottom bar **Scan** → allow camera (an explanation screen appears first;
   tapping **Cancel** still allows photo upload and manual barcode entry).
3. Scan or upload a product photo → wait for the score screen.
4. Bottom bar **More** → **FAQ**, **Scoring Methodology**, **About**, **Contact**.
5. Bottom bar **More** (or profile icon) → **My Profile** → **Privacy Policy**,
   **Terms & Conditions**, **Delete Account**, **Logout**.
6. **My Profile → Subscription Plans** shows the Pro plan and pricing.

Backend required for sign-in, quota and payments:
`[BLOCKED — set the production BACKEND_URL with `npm run set-backend <https-url>` before building]`
The release build must not ship with an empty `BACKEND_URL`.

---

## 3. Features behind login / payment that need explaining

- **Health Connect** — the app reads steps, heart rate, sleep, oxygen saturation,
  body temperature, active/total calories and heart-rate variability to populate the
  smart-ring panel. Nothing is written back. A rationale screen is shown before the
  system prompt; declining keeps every other feature working.
- **AI analysis (NIA)** — a consent modal names the provider category and the exact
  data sent (label images, extracted label text, health conditions, allergies, diet
  preferences) before anything leaves the device. Declining disables AI only.
- **Subscriptions** — a free trial then a Pro plan. Cancellation is self-service in
  the store account settings, matching the wording on the paywall.

---

## 4. External services

- Supabase (authentication, database)
- Razorpay `[BLOCKED — payments are currently routed to a web checkout. If the app
  sells digital goods on Google Play, they must move to Play Billing, and on the App
  Store to StoreKit, before submission. See the audit report.]`
- AI processing provider `[BLOCKED — confirm the live provider and whether it is
  declared in the privacy labels / Data Safety form]`

---

## 5. Regional differences

No region-specific behaviour. The app is not geo-restricted and does not change
content by storefront.

---

## 6. Regulated-industry documentation

Not a medical device, not a clinical tool. In-app disclaimers state that scores and
AI output are informational and not a diagnosis. If the listing makes any health
claim beyond that, attach the supporting basis here.

---

## Store-specific extras

**Apple**
- `ITSAppUsesNonExemptEncryption` must be set in Info.plist (HTTPS-only → answer NO).
  Without it every build stalls in *Missing Compliance*.
- Privacy Nutrition Labels must match runtime collection: name, email, health
  conditions, allergies, diet, scan history, photos, device identifiers.
- `[BLOCKED]` There is currently **no iOS target** in this project. An Xcode project,
  `PrivacyInfo.xcprivacy`, usage-description keys and an export-compliance answer are
  all required before any App Store submission.

**Google Play**
- Data Safety form must declare: health data (conditions, allergies), photos, app
  activity (scan history), and that data is encrypted in transit.
- Health Connect permissions require the **Health Apps Declaration** plus a
  core-function justification per permission and a dedicated health privacy policy.
- `[BLOCKED]` New personal developer accounts need 12 testers over 14 consecutive
  days of closed testing before production access.
- `[BLOCKED]` Register `com.nutriindex.app` for Android developer verification.
