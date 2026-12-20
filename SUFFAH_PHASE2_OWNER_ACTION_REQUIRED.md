# SUFFAH — PHASE 2 OWNER ACTION REQUIRED
**Project:** SUFFAH — Madrasatu-s-Salikat Lil Banat (`com.madrasatussalikat.lilbanat`, Firebase Project `madrasa-app-50d6c`)  
**Scope:** Manual console approvals, secret/key actions, and phased data migrations that cannot and must not be executed autonomously without owner authorization.

---

## 1. Mint Server Custom Claims for Founder / Super Admin Accounts (OD-12)
Before removing Firestore `founder` fallback reliance or relying solely on claims, mint Custom Claims for authorized platform founders/super-admins using the new Admin CLI script:

```powershell
# Step 1: Inspect current claim & Firestore state (read-only)
node functions/scripts/manageSuperAdminClaims.js --verify --email <founder-email>

# Step 2: Dry-run claim grant
node functions/scripts/manageSuperAdminClaims.js --grant --email <founder-email>

# Step 3: Apply grant explicitly (requires GOOGLE_APPLICATION_CREDENTIALS or ADC for madrasa-app-50d6c)
node functions/scripts/manageSuperAdminClaims.js --grant --email <founder-email> --apply
```

- Affected user must sign out and back in (or call `refreshClaims()` via `AuthContext`) to receive the new ID token claims.
- Preserve emergency recovery via `--break-glass --email <recovery-email> --reason "<reason>" --apply` (every invocation logs an immutable audit entry in `admin_logs`).

---

## 2. Enroll MFA on Founder / Super Admin Accounts & Enable Policy Flag (OD-12)
1. Enable **Multi-Factor Authentication (SMS / TOTP)** in Firebase Console -> Authentication -> Sign-in method -> Multi-factor authentication for `madrasa-app-50d6c`.
2. Have every `super_admin` / founder enroll at least one second factor on their account and verify sign-in on a test session.
3. **Only after verifying enrolled MFA works cleanly**, create/update Firestore document `app_settings/security_policy` with `{ enforce_super_admin_mfa: true }` so `requireSuperAdminUser()` rejects non-MFA super-admin sessions on privileged Cloud Functions (`syncUserCustomClaims`, privileged deletion overrides, etc.).

---

## 3. Revoke / Restrict the Exposed Google Maps API Key in Google Cloud Console (OD-11)
- During Phase 2, `react-native-maps` and the embedded Google Maps API key were removed from `frontend/package.json`, `frontend/package-lock.json`, `frontend/app.json`, and `frontend/android/app/src/main/AndroidManifest.xml` (Masjid Finder uses OpenStreetMap Nominatim/Overpass).
- Because the previous key (`AIzaSy... [REDACTED]`) was present in prior APK builds and repository history:
  1. Open Google Cloud Console -> APIs & Services -> Credentials for `madrasa-app-50d6c`.
  2. Confirm whether billing or any external website relies on that specific key.
  3. **Delete/revoke** the key (recommended since `react-native-maps` is removed), or at minimum apply strict HTTP referrer / Android package (`com.madrasatussalikat.lilbanat`) + SHA-1 certificate + minimal API restrictions.

---

## 4. Register & Stage Firebase App Check (Section 6)
The client initialization scaffold (`frontend/lib/appCheck.ts`) is wired with enforcement **disabled**:
1. Register Android app (`com.madrasatussalikat.lilbanat`) in Firebase Console -> App Check using **Play Integrity** (add your Play App Signing SHA-256 fingerprint).
2. Register iOS app (if building iOS) with **App Attest** / DeviceCheck, and Web with **reCAPTCHA v3** (`EXPO_PUBLIC_APPCHECK_RECAPTCHA_SITE_KEY`).
3. When ready to include native Play Integrity in mobile builds, install the matching Expo-compatible `@react-native-firebase/app-check` version alongside `@react-native-firebase/app` (`^26.4.0`) and rebuild the native client.
4. For local debug builds only, set `EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN` locally (never commit or embed in production builds).
5. **Monitor verified request metrics in Firebase Console for at least 7–14 days before enabling App Check enforcement** on Firestore, Storage, RTDB, and Cloud Functions so older un-updated mobile APKs are not abruptly locked out.

---

## 5. Run Dry-Run Data Migrations Before Applying Cleanup (Sections 2 & 5)
Two dry-run-by-default Admin SDK migration scripts were added under `functions/scripts/`:

1. **Legacy Bearer Token Media Scrubbing (`migrateLegacyMediaUrls.js`):**
   ```powershell
   # Audit recordings/audio_lessons/chats containing legacy ?alt=media&token= URLs
   node functions/scripts/migrateLegacyMediaUrls.js

   # After reviewing audit output, scrub Firestore file_url fields:
   node functions/scripts/migrateLegacyMediaUrls.js --apply

   # After deploying updated mobile clients using storage_path + getProtectedMediaUrl/getRecordingPlaybackUrl:
   node functions/scripts/migrateLegacyMediaUrls.js --apply --revoke-tokens
   ```
   - **Critical Timing Note:** Wait until active students/teachers have updated past legacy app versions that depend on `file_url` before running `--revoke-tokens` in production!

2. **Membership Document Key Canonicalization (`auditAndNormalizeMemberships.js`):**
   ```powershell
   # Audit {org}:{uid} vs {org}_{uid} documents & conflicting statuses/roles
   node functions/scripts/auditAndNormalizeMemberships.js

   # Create canonical {org}_{uid} docs cleanly (non-destructive; keeps legacy docs unless --delete-legacy is reviewed & approved)
   node functions/scripts/auditAndNormalizeMemberships.js --apply
   ```

---

## 6. Course Fee Explicit Validation & Organization Rules (OD-04 & Section 5)
- Existing active `mslb-main` fees (`STANDARD_COURSE_FEES`, `₹100` admission / `₹500` fallback) were **not changed**.
- For any **non-`mslb-main`** institution onboarding paid courses, configure explicit positive `course_fee` / `fee` values on each `/courses/{courseId}` document in Firestore; `createRazorpayOrder` now fails closed (`failed-precondition`) if a non-`mslb-main` course has no explicit fee rather than silently inheriting MSLB defaults.

---

## 7. Legacy Client Sunset for `submitPaymentReference` (Section 9)
- Unused frontend client export `submitPaymentReference` was removed from `frontend/lib/razorpayFunctions.ts`.
- The backend callable `functions/src/payments/submitPaymentReference.ts` remains exported as a safe discontinuation tombstone returning an explicit upgrade-required error for older installed APK clients (`phase74_1` asserts this export). Remove the backend export only after retiring older app versions in Google Play Console.

---

## 8. Confirm Service Account Token Creator IAM for V4 Signed URLs (Section 2)
- `getRecordingPlaybackUrl` and `getProtectedMediaUrl` now fail closed in production if GCS V4 `getSignedUrl()` cannot sign URLs.
- Before deploying Cloud Functions + rules to production, verify that the Cloud Functions runtime service account (`madrasa-app-50d6c@appspot.gserviceaccount.com` / Cloud Run compute service account) holds the **`Service Account Token Creator`** (`roles/iam.serviceAccountTokenCreator`) IAM role so short-lived V4 signed URLs succeed for authorized playback and protected attachments.
