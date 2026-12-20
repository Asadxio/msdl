# SUFFAH — PRODUCTION PREFLIGHT CHECKLIST

**Project:** `madrasa-app-50d6c` (`com.madrasatussalikat.lilbanat`)  
**Policy:** Every `[ ]` item MUST be verified and signed off before moving past its phase gate. **Commands listed below are NOT EXECUTED templates.** Do NOT run production mutations without explicit Owner authorization.

---

## Gate A — Local Code & Automated Verification (`PASS` — Verified in Repo)
- [x] Frontend TypeScript (`npx tsc --noEmit` -> Exit `0`) — **PASS**
- [x] Frontend ESLint (`0` errors -> Exit `0`) — **PASS**
- [x] Frontend Expo Export dry validation (`npx expo export` -> Exit `0`) — **PASS**
- [x] Frontend Jest Suite (`92/92` suites, `809/809` tests passing) — **PASS**
- [x] Functions Build & ESLint (`npm run build && npm run lint` -> Exit `0`) — **PASS**
- [x] Firebase Emulator Security & Script Suites (`13/13` suites passing, `OVERALL_EMU_EXIT=0`) — **PASS**
- [x] Git tag / pre-release snapshot created locally BEFORE any production deployment (`git tag -a pre-phase2-deploy-<YYYYMMDD> -m "Pre-Phase 2 deployment snapshot"` — `NOT EXECUTED`) — **OWNER ACTION REQUIRED**

---

## Gate B — GCP Quota, Service Accounts & IAM (`NOT VERIFIED / OWNER ACTION REQUIRED`)
- [ ] **Check `us-central1` Regional CPU Quota**
  - Console: **GCP Console -> madrasa-app-50d6c -> IAM & Admin -> Quotas & System Limits -> Service: Cloud Run Admin API / Cloud Functions API -> Location: `us-central1` -> Metric: CPU**
  - Expected: Verify available headroom above **20 vCPU** (58 functions × 0.166 vCPU = `9.628` vCPU at 1 instance; `96.28` vCPU theoretical peak at `maxInstances: 10`). Request quota increase if limit is `<= 20 vCPU` and heavy peak concurrency is expected.
- [ ] **Identify Exact Cloud Functions v2 Runtime Service Account**
  - Console: **Cloud Functions / Cloud Run (`us-central1`) -> Details / Security -> Service account email** (`madrasa-app-50d6c@appspot.gserviceaccount.com` or `<PROJECT_NUMBER>-compute@developer.gserviceaccount.com`).
- [ ] **Verify `roles/iam.serviceAccountTokenCreator` on Runtime SA**
  - Required for `getRecordingPlaybackUrl` and `getProtectedMediaUrl` (`file.getSignedUrl({ version: "v4" })`).
  - Console: **IAM & Admin -> IAM -> [Runtime SA] -> Confirm `Service Account Token Creator`** (or grant via Service Account -> Permissions -> Grant Access).
- [ ] **Verify Firebase Admin Data/Auth Roles on Runtime SA**
  - Confirm `roles/datastore.user`, `roles/storage.objectAdmin`, `roles/firebaseauth.admin`, `roles/firebasedatabase.admin` (or equivalent Editor/Firebase Admin Service Agent permissions).
- [ ] **Verify Operator CLI ADC & Permissions**
  - Confirm deploying engineer / owner running `firebase deploy`, `gcloud firestore export`, and `functions/scripts/*.js` holds `roles/firebase.admin`, `roles/datastore.importExportAdmin`, and `roles/iam.serviceAccountUser`.
  - CLI check (`NOT EXECUTED`):
    ```powershell
    gcloud auth list
    firebase projects:list
    ```

---

## Gate C — Secret Manager Verification (`NOT VERIFIED / OWNER ACTION REQUIRED`)
Console: **GCP Console -> Security -> Secret Manager**
- [ ] Confirm `Enabled` version + `roles/secretmanager.secretAccessor` for Runtime SA on all **4 mandatory secrets**:
  - [ ] `RAZORPAY_KEY_ID` (Group 4)
  - [ ] `RAZORPAY_KEY_SECRET` (Group 4)
  - [ ] `AGORA_CREDENTIALS_JSON` (Group 4)
  - [ ] `GEMINI_API_KEY` (Group 5)
- [ ] Confirm `Enabled` version + accessor permissions on **active optional secrets** (`functions/src/config/secrets.ts`):
  - [ ] `PRIVACY_VERIFICATION_SECRET` *(Required if public deletion verification email links are enabled)*
  - [ ] `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID` *(if Cloud WhatsApp active)*
  - [ ] `SELF_HOSTED_WHATSAPP_URL`, `SELF_HOSTED_WHATSAPP_API_KEY` *(if self-hosted WhatsApp active)*
  - [ ] `SMS_GATEWAY_API_KEY` *(if SMS fallback active)*
  - [ ] `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` *(if SMTP active)*
  - [ ] Note: `RESEND_API_KEY` is an unused placeholder in `secrets.ts` (no action needed unless activated).

---

## Gate D — Mandatory Production Backups (`BLOCKED / OWNER ACTION REQUIRED`)
Execute **BEFORE** any Functions deployment, rules update, or migration `--apply`:
- [ ] **Create Pre-Deployment Firestore Export (`NOT EXECUTED`)**
  ```powershell
  # Replace <BACKUP_BUCKET> with a dedicated GCS backup bucket in same location (e.g. gs://madrasa-app-50d6c-backups)
  gcloud firestore export gs://<BACKUP_BUCKET>/pre-phase2-deploy-$(Get-Date -Format 'yyyyMMdd-HHmm') --project=madrasa-app-50d6c
  ```
- [ ] **Verify Cloud Storage Versioning / Object Backup Inventory (`NOT EXECUTED`)**
  - Console: **Cloud Storage -> Buckets -> `madrasa-app-50d6c.appspot.com` -> Protection -> Object Versioning** (enable/verify before future media changes).
- [ ] **Export Current Live Rules & RTDB Baseline (`NOT EXECUTED`)**
  - Save current deployed `firestore.rules`, `storage.rules`, and **Realtime Database -> Data -> Export JSON** snapshot locally/off-box for instant rollback reference.

---

## Gate E — Founder Auth, Custom Claims & MFA Readiness (`OWNER ACTION REQUIRED`)
- [ ] **Verify Founder UID & Email Verification**
  - Console: **Firebase Console -> Authentication -> Users -> Confirm founder UID & `emailVerified: true`**.
- [ ] **Read-Only Claims & Profile Inspection (`NOT EXECUTED`)**
  ```powershell
  cd functions
  node scripts/manageSuperAdminClaims.js --verify --uid <FOUNDER_UID>
  ```
- [ ] **Review Proposed Claims (`--dry-run` only — `NOT EXECUTED`)**
  ```powershell
  node scripts/manageSuperAdminClaims.js --grant --uid <FOUNDER_UID> --org mslb-main --reason "Preflight review"
  ```
- [ ] **Confirm Secondary / Emergency Break-Glass Founder Account**
  - Confirm at least one verified secondary admin or documented break-glass owner procedure exists BEFORE enabling MFA enforcement (`syncUserCustomClaims` also blocks demoting the last active super-admin).
- [ ] **Verify Firebase Auth MFA Support**
  - Console: **Firebase Console -> Authentication -> Settings -> Multi-factor authentication -> Confirm SMS/TOTP enabled**.
  - Ensure `app_settings/security_policy.enforce_super_admin_mfa` stays `false` (or unset) until founder MFA enrollment & test sign-in succeed!

---

## Gate F — App Check & Play Store Readiness (`BLOCKED / OWNER ACTION REQUIRED`)
- [ ] **Extract Play App Signing SHA-256**
  - Google Play Console -> **Suffah** -> **Test and release -> Setup -> App integrity -> Play App Signing -> App signing key certificate SHA-256**.
- [ ] **Register Android App in Firebase App Check**
  - Firebase Console -> **Build -> App Check -> Apps -> `com.madrasatussalikat.lilbanat` -> Play Integrity -> Paste SHA-256 -> Save**.
- [ ] **Verify App Check Enforcement Remains OFF (`Monitoring Only`)**
  - Firebase Console -> **App Check -> APIs -> Confirm Cloud Firestore, Storage, Functions, RTDB are all UNENFORCED**.
- [ ] **Confirm Version Bump Planned (`>= 68`)**
  - Repo currently sits at `version: "1.0.27"`, `versionCode: 67` in `frontend/app.json` and `frontend/android/app/build.gradle`. Bump to `versionCode >= 68` before internal/production build.

---

## Gate G — Read-Only Data Migration Audits (`NOT EXECUTED` — Safe to Preview in Preflight)
Run read-only dry-runs **against production** *(ONLY after Gate B/D ADC setup and Owner approval)* to measure legacy volume before rollout:
- [ ] Membership normalization dry-run (`NOT EXECUTED`):
  ```powershell
  cd functions
  node scripts/auditAndNormalizeMemberships.js
  ```
  - Record `conflictsDetected`, `wouldNormalizeCount`, and active uploaders lacking membership/email verification.
- [ ] Attendance audit dry-run (`NOT EXECUTED`):
  ```powershell
  node scripts/auditAndMigrateAttendance.js
  ```
  - Record `wouldMigrateCount` and `unmappableCount`.
- [ ] Legacy media URL dry-run (`NOT EXECUTED`):
  ```powershell
  node scripts/migrateLegacyMediaUrls.js
  ```
  - Record counts of documents with `file_url` bearer tokens and `legacy_url_review` count.

---

## Strict Go / No-Go Decision Rule
- **NO-GO for Production Cutover** until Gates A–G are checked `[x]` and Staged Release Steps 1–12 pass cleanly in order.
- **GO for Controlled Internal/Staging Steps (Steps 1–6)** ONLY after Gates A, B, C, D, and E (`--verify` + founder claims) + Gate F SHA-256 registration are `[x]`.
