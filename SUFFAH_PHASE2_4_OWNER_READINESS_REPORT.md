# SUFFAH — PHASE 2.4 OWNER READINESS & PRODUCTION PREFLIGHT AUDIT

**Project:** SUFFAH — Madrasatu-s-Salikat Lil Banat  
**Repository:** `Asadxio/msdl`  
**Firebase Project:** `madrasa-app-50d6c` (`https://madrasa-app-50d6c-default-rtdb.firebaseio.com`, bucket `madrasa-app-50d6c.appspot.com`)  
**Android Package:** `com.madrasatussalikat.lilbanat`  
**Current Mobile Version in Repo:** `1.0.27` (`versionCode: 67`)  
**Audit Type:** Read-Only Documentation & Production Preflight Audit (Zero Production Changes)  
**Overall Release Status:** **BLOCKED** *(Code and local/emulator verification pass; production GCP Console, Owner IAM/Claims/MFA, Play Console App Check registration, physical Play Integrity verification, and production backups remain external owner prerequisites.)*

---

## Executive Verdict Matrix

| Workstream / Gate | Classification | Verified Evidence / Blocking Reason |
| :--- | :--- | :--- |
| Repository Code, Tests & Security Rules (Phase 2.3 Baseline) | **PASS** | Frontend `tsc`, `eslint`, `expo export` (`EXIT=0`), Jest `92/92` suites (`809/809` tests); Functions `build`, `lint` (`EXIT=0`), Firebase Emulator `13/13` suites (`OVERALL_EMU_EXIT=0`). |
| Native App Check JS <-> Android Bridge Linking | **PASS** | `app-debug.apk` built (`GRADLE_EXIT=0`), linked `@react-native-firebase/app-check@26.4.0`, initialized single `[DEFAULT]` FirebaseApp + `playIntegrity` provider on API 34 emulator (`-14` API error expected on uncertified `google_apis` image). |
| GCP `us-central1` Regional CPU Quota (`58` Cloud Functions v2) | **NOT VERIFIED / OWNER ACTION REQUIRED** | Repo calculates `9.628` vCPU at 1 instance (`~19.26` vCPU concurrent rolling overlap; `96.28` vCPU ceiling at `maxInstances: 10`). Live GCP Console quota has not been checked. |
| Cloud Functions Runtime Service Account & IAM (`TokenCreator`, Secret Accessor) | **NOT VERIFIED / OWNER ACTION REQUIRED** | `getSignedUrl({ version: "v4" })` in `functions/src/recordings/recordingAccess.ts` requires `roles/iam.serviceAccountTokenCreator` on runtime SA; Secret Manager access requires `roles/secretmanager.secretAccessor`. Live IAM bindings unverified. |
| Production Backups (Firestore, Storage, Auth, RTDB) | **NOT VERIFIED / OWNER ACTION REQUIRED** | No `gcloud firestore export` or Storage/RTDB snapshot confirmed executed against `madrasa-app-50d6c`. |
| Founder Custom Claims Provisioning & Super-Admin MFA | **OWNER ACTION REQUIRED** | `manageSuperAdminClaims.js` & `enforce_super_admin_mfa` ready and tested in emulator; live founder UID `emailVerified`, claims, and MFA enrollment not yet executed in production. |
| Firebase App Check Play Integrity Registration & Certified Physical Device Test | **BLOCKED / OWNER ACTION REQUIRED** | Play App Signing SHA-256 not yet extracted/registered in Firebase Console; not tested on a Google Play-certified physical Android device; enforcement MUST stay `OFF`. |
| Production Release Readiness (`versionCode >= 68`, Migrations, Strict `firestore.rules`) | **BLOCKED** | Blocked until all GCP, Backup, Claims/MFA, App Check, Staged Rollout, and Migration gates pass in order. |
| **Owner-Controlled Staging / Internal Distribution Readiness** | **PASS (WITH PRECONDITIONS)** | Ready to deploy **additive** Functions (in 6 batches), indexes, `storage.rules` (after verifying uploader emails/memberships), and build internal APK/AAB **only into owner-authorized internal/staging tracks** — **NOT** broad production rollout or strict `firestore.rules`. |

---

## 1. Exact Files Inspected in Phase 2.4

- `firebase.json` (`mslb-functions` codebase, `nodejs22`, emulators, hosting rewrite `/api/madrasa-lead -> submitMadrasaLead`)
- `.firebaserc` (`projects.default = madrasa-app-50d6c`)
- `functions/src/index.ts` (all 58 exported Cloud Functions, `setGlobalOptions({ region: "us-central1", cpu: "gcf_gen1", maxInstances: 10 })`)
- `functions/src/config/secrets.ts` (4 mandatory secrets + 13 optional secrets including `RESEND_API_KEY` unused placeholder)
- `functions/src/config/admin.ts` (ADC init, RTDB URL, default Storage bucket)
- `functions/src/auth/verifyAuth.ts` (`requireAuthenticatedUser`, `requireAdminUser`, `requireSuperAdminUser`, `mfaVerified`, `app_settings/security_policy.enforce_super_admin_mfa`)
- `functions/src/auth/customClaims.ts` (`ALLOWED_CLAIM_ROLES`, `syncUserCustomClaims`, `refreshMyPrivilegedClaims`)
- `functions/src/users/manageUserAdmin.ts` (`assertSuperAdminPrivilege`, `safeSyncPrivilegedAuthState`, server-side role/status enforcement)
- `functions/src/shared/tenantAuth.ts` (`assertOrgOperational`, `assertTenantMember`)
- `functions/src/recordings/recordingAccess.ts` (`getRecordingPlaybackUrl`, `getProtectedMediaUrl`, 15-min V4 `getSignedUrl`)
- `functions/scripts/manageSuperAdminClaims.js` (`--verify`, `--grant`, `--revoke`, `--break-glass`, `--apply`)
- `functions/scripts/auditAndNormalizeMemberships.js` (dry-run default, `--apply`, `--prune-legacy`, conflict preservation)
- `functions/scripts/auditAndMigrateAttendance.js` (dry-run default, `--apply`, deterministic mapping only)
- `functions/scripts/migrateLegacyMediaUrls.js` (dry-run default, `--apply`, `--revoke-tokens` strict gating)
- `functions/package.json` (`firebase-admin@^14.3.0`, `firebase-functions@^7.3.2`)
- `firestore.rules` (`attendance`, `app_settings`, `organizations`, `organization_memberships`, `madrasa_leads`)
- `storage.rules` (`hasSuperAdminClaim`, `isApprovedVerifiedUser`, `isTenantMember`, `isTenantTeacherOrAdmin`)
- `database.rules.json` (`/user_access`, `/chat_access`, `/status`, `/typing`, `/messages`, `/conversations`)
- `firestore.indexes.json`
- `frontend/app.json`, `frontend/eas.json`, `frontend/package.json`
- `frontend/android/app/build.gradle`, `frontend/plugins/withReleaseOptimization.js`
- `frontend/lib/appCheck.ts`, `frontend/lib/versionCheck.ts`, `frontend/lib/founderPolicy.ts`, `frontend/context/AuthContext.tsx`

*Zero source files, rules, configurations, or dependencies were modified during Phase 2.4.*

---

## 2. Task 1 — GCP Readiness Audit

### 2.1 CPU Quota & Exact 58-Function Demand Analysis (`us-central1`)
> **Stale Code Comment Warning:** `functions/src/index.ts:5-6` contains an outdated comment referencing `"26 functions"` (~4.3 vCPU). Actual repository inspection confirms **58 exported Cloud Functions v2** (`11+` HTTPS callables/requests mapped cleanly across 11 `https.onCall` + HTTPS webhooks/endpoints, `19` Firestore `onDocument*` triggers, `1` RTDB `onValue*` trigger, `0` `onSchedule` functions; total `58` exports in `index.ts`).

Every function inherits `setGlobalOptions({ region: "us-central1", cpu: "gcf_gen1", maxInstances: 10 })` (`0.166 vCPU` per 256MB `gcf_gen1` instance):

| Metric | Calculation | vCPU Demand (`us-central1`) | Status vs Assumed `20 vCPU` Limit |
| :--- | :--- | :--- | :--- |
| Idle baseline (scale-to-zero) | `58 × 0 × 0.166` | `0.000 vCPU` | Within default |
| Steady single-instance across all 58 functions | `58 × 1 × 0.166` | `9.628 vCPU` | Fits `20 vCPU` if deployed in small batches |
| **Simultaneous deploy of all 58 functions (revision overlap)** | `2 × 58 × 0.166` + warm traffic | **`~19.256+ vCPU`** | **HIGH RISK — Likely to hit `20 vCPU` regional CPU quota during rollout** |
| **Theoretical peak (`maxInstances: 10` on all 58 functions)** | `58 × 10 × 0.166` | **`96.280 vCPU`** | **EXCEEDS `20 vCPU` by ~4.8x** |

**Mitigations:**
1. **NEVER** deploy `firebase deploy --only functions` or `functions:mslb-functions` globally after batching; deploy ONLY the 6 disjoint batches (`5`, `5`, `9`, `15`, `14`, `10` functions) sequentially, waiting for old revisions to drain between batches (`maximum batch concurrent vCPU ≈ 2 × 15 × 0.166 = 4.98 vCPU`).
2. Inspect and request a Cloud Run / Cloud Functions v2 CPU quota increase in `us-central1` if expected burst traffic approaches peak concurrency.

### 2.2 Required Runtime Service Accounts & IAM Roles
Cloud Functions v2 in Firebase deploys to Cloud Run under the project's runtime service account (typically `<PROJECT_NUMBER>-compute@developer.gserviceaccount.com` or `madrasa-app-50d6c@appspot.gserviceaccount.com`, depending on GCP/Firebase CLI provisioning).

| Required Principal / Identity | Required IAM Role(s) | Exact Codebase Dependency | Console Verification Status |
| :--- | :--- | :--- | :--- |
| **Cloud Functions v2 Runtime SA** | **`roles/iam.serviceAccountTokenCreator`** *(Self-impersonation / `iam.serviceAccounts.signBlob`)* | `functions/src/recordings/recordingAccess.ts`: `file.getSignedUrl({ version: "v4", action: "read", expires })` for 15-min V4 media URLs (`getRecordingPlaybackUrl`, `getProtectedMediaUrl`). Fails closed in production if missing! | **NOT VERIFIED / OWNER ACTION REQUIRED** |
| **Cloud Functions v2 Runtime SA** | **`roles/secretmanager.secretAccessor`** *(Project or per-secret level)* | `functions/src/config/secrets.ts`: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `GEMINI_API_KEY`, `AGORA_CREDENTIALS_JSON`, plus any configured optional secrets. | **NOT VERIFIED / OWNER ACTION REQUIRED** |
| **Cloud Functions v2 Runtime SA** | `roles/datastore.user`, `roles/storage.objectAdmin` (or `objectCreator`+`Viewer`), `roles/firebaseauth.admin`, `roles/firebasedatabase.admin` | `admin.ts`: Firestore CRUD/transactions, GCS media signing/deletion (`deleteRecordingSecurely`), Firebase Auth Custom Claims (`syncUserCustomClaims`, `adminManageUser`), RTDB sync triggers (`onChatWrittenSyncRtdb`, `onUserWrittenSyncRtdb`, `onMembershipWrittenSyncRtdb`). | **NOT VERIFIED / OWNER ACTION REQUIRED** |
| **Owner / Operator Account (for CLI scripts & deploys)** | `roles/firebase.admin` (or Owner/Editor + `roles/iam.serviceAccountUser` on runtime SA) + `roles/datastore.importExportAdmin` | Deploying Functions/Rules and executing `gcloud firestore export`, `manageSuperAdminClaims.js`, and migration scripts via ADC. | **NOT VERIFIED / OWNER ACTION REQUIRED** |

### 2.3 Secret Manager Audit (`functions/src/config/secrets.ts`)
- **Mandatory `defineSecret` (4 — Deployment BLOCKED if missing or ungranted):**
  1. `RAZORPAY_KEY_ID` (Group 4)
  2. `RAZORPAY_KEY_SECRET` (Group 4)
  3. `AGORA_CREDENTIALS_JSON` (Group 4)
  4. `GEMINI_API_KEY` (Group 5)
- **Optional `defineOptionalSecret` (13 — Verify existence only if used in production):**
  - WhatsApp / Messaging: `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `SMS_GATEWAY_API_KEY`, `SELF_HOSTED_WHATSAPP_URL`, `SELF_HOSTED_WHATSAPP_API_KEY`
  - Email / SMTP: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
  - Account Privacy: `PRIVACY_VERIFICATION_SECRET` *(Required if public email account-deletion verification links use HMAC tokens! Verify before using `initiatePublicDeletionVerification`)*
  - Placeholder: `RESEND_API_KEY` *(defined in `secrets.ts`, unused)*

### 2.4 Simultaneous Deployment & Revision Overlap Risks
- Deploying triggers (`onUserWrittenSyncRtdb`, `onMembershipWrittenSyncRtdb`, `onChatWrittenSyncRtdb`) concurrently with `razorpayWebhook` / `adminManageUser` increases cold-start & revision-overlap vCPU and risks mixed-version rule/schema execution.
- Deploying all 6 groups sequentially gives deterministic health checks between groups and avoids exceeding `20 vCPU`.

### 2.5 Exact Google Cloud Console Navigation Instructions (Owner Read-Only Checks)
1. **Verify Regional CPU Quota (`us-central1`):**
   - Open `https://console.cloud.google.com/` -> Select project **`madrasa-app-50d6c`**.
   - Left navigation: **IAM & Admin** -> **Quotas & System Limits**.
   - Filter by **Service:** `Cloud Run Admin API` *(and check `Cloud Functions API`)*, **Location:** `us-central1`, **Metric:** `CPU` / `CPUs per region`.
   - Record current limit and current usage (`NOT VERIFIED` until screenshot/value recorded).
2. **Identify Exact Runtime Service Account:**
   - **Cloud Functions** (or **Cloud Run** -> pick an existing function/service in `us-central1`) -> **Details / Security** tab -> copy the exact **Service account** email.
   - *(Note: If deploying v2 functions for the first time, check **IAM & Admin -> Service Accounts** for both `madrasa-app-50d6c@appspot.gserviceaccount.com` and `<PROJECT_NUMBER>-compute@developer.gserviceaccount.com`.)*
3. **Verify `TokenCreator` & Firebase Admin IAM Roles:**
   - **IAM & Admin** -> **IAM** -> check **Include Google-provided role grants** if needed.
   - Locate the Runtime Service Account -> verify **`Service Account Token Creator`** (`roles/iam.serviceAccountTokenCreator`) is present (or grant via Service Account -> **Permissions** -> **Grant Access** on the same SA principal).
   - Verify **`Secret Manager Secret Accessor`** (`roles/secretmanager.secretAccessor`).
4. **Verify Secret Manager Secrets:**
   - **Security** -> **Secret Manager** -> confirm versions exist and are `Enabled` for `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `AGORA_CREDENTIALS_JSON`, `GEMINI_API_KEY` (and `PRIVACY_VERIFICATION_SECRET` / WhatsApp / SMTP secrets if enabled).
   - Select each secret -> **Permissions** tab -> confirm Runtime SA has access (if not inherited from project IAM).
5. **Verify Backup Buckets & Firestore Export Readiness:**
   - **Firestore** -> **Import/Export** *(or **Backups / Schedules**)* -> verify backup bucket exists in same multi-region/region and schedule or manual pre-release export passes.
   - **Cloud Storage** -> **Buckets** -> verify versioning/lifecycle on `madrasa-app-50d6c.appspot.com` or snapshot backup bucket prior to any future `--revoke-tokens`.

---

## 3. Task 2 — Founder Custom Claims & Super-Admin MFA Readiness

### 3.1 Codebase Behavior Verified
- **`functions/src/auth/verifyAuth.ts`:**
  - `requireAuthenticatedUser` rejects `suspended`, `deactivated`, `rejected`, or `deleted` users; requires `token.email_verified === true` to preserve elevated privileges (`student` fallback otherwise).
  - Recognizes Custom Claims: `token.super_admin === true && token.role === 'super_admin'`.
  - Extracts `mfaVerified = Boolean(token?.firebase?.sign_in_second_factor)`.
  - `requireSuperAdminUser` reads `app_settings/security_policy` -> if `enforce_super_admin_mfa === true`, rejects calls where `!user.mfaVerified` with `permissionDeniedError`.
- **`functions/src/auth/customClaims.ts`:**
  - `ALLOWED_CLAIM_ROLES` governs valid claim roles (`student`, `teacher`, `assistant_teacher`, `admin`, `super_admin`).
  - `syncUserCustomClaims`: requires `requireSuperAdminUser`, checks target `authUser.emailVerified` for `admin`/`super_admin`, **blocks demoting the last active `super_admin`**, revokes refresh tokens upon privileged role change, and logs to `role_transition_audit_logs` + `admin_logs`.
  - `refreshMyPrivilegedClaims`: read-from-Firestore-only self-sync callable (accepts **no** client role input), requires `caller.emailVerified` and active/approved Firestore `users/{uid}` status.
- **`functions/src/users/manageUserAdmin.ts`:**
  - `assertSuperAdminPrivilege` independently verifies `actor.emailVerified && actor.role === "super_admin"` AND checks `app_settings/security_policy.enforce_super_admin_mfa === true`.
- **`functions/src/shared/tenantAuth.ts` & `frontend/lib/founderPolicy.ts`:**
  - Hardcoded email constants in `founderPolicy.ts` (`OWNER_EMAIL`, `FOUNDER_EMAILS`) and `tenantAuth.ts` (`isSuperAdminEmail`) are `@deprecated` and NOT relied on for backend security decisions; client UI uses `hasSuperAdminAuthority()` requiring verified email + claims OR verified server-written doc role, and `AuthContext.tsx` invokes `refreshMyPrivilegedClaims` and inspects `multiFactor(firebaseUser)?.enrolledFactors`.
- **`functions/scripts/manageSuperAdminClaims.js`:**
  - Migrated to modular `firebase-admin/app`, `auth`, `firestore` (verified in `cli_scripts_v14_emulator.test.js` `3/3 PASS`).
  - Defaults to `dry-run`; mutates state **ONLY** when `--apply` is explicitly passed.
  - Refuses `--grant` or `--break-glass` if `!authUser.emailVerified`.
  - Logs redacted UID (`uid.slice(0, 8)***`) — never prints tokens/passwords.

### 3.2 Safe 8-Step Owner Procedure *(DO NOT EXECUTE UNTIL DEPLOYMENT PREFLIGHT)*
1. **Identify Correct Founder UID:** Open **Firebase Console -> Authentication -> Users**, search founder email, copy exact **User UID** (`uid`). Verify UID matches `users/{uid}` in Firestore (`role: "super_admin"`, `status: "approved"` or `"active"`, `organization_id: "mslb-main"`).
2. **Confirm Verified Email:** Confirm `emailVerified === true` in Firebase Auth Console (or send/verify verification link in client before continuing; `manageSuperAdminClaims.js` refuses unverified accounts).
3. **Run Read-Only Verification (`NOT EXECUTED`):**
   ```powershell
   cd functions
   node scripts/manageSuperAdminClaims.js --verify --uid <FOUNDER_UID>
   ```
   Confirm `emailVerified: true`, Firestore `users/{uid}` state, current custom claims, and `mfaEnrolledFactorsCount`.
4. **Dry-Run & Review Proposed Custom Claims (`NOT EXECUTED`):**
   ```powershell
   node scripts/manageSuperAdminClaims.js --grant --uid <FOUNDER_UID> --org mslb-main --reason "Phase 2 founder custom claims migration"
   ```
   Verify output shows `mode: "dry-run"`, `wouldGrant: { role: "super_admin", super_admin: true, org_id: "mslb-main", claims_version: 2 }`. Also optionally dry-run a designated backup founder UID for emergency recovery (or verify `--break-glass` dry-run workflow).
5. **Grant Claims ONLY After Explicit Owner Approval (`NOT EXECUTED`):**
   ```powershell
   node scripts/manageSuperAdminClaims.js --grant --uid <FOUNDER_UID> --org mslb-main --reason "Owner-approved Phase 2 founder claim grant" --apply
   ```
6. **Verify Resulting Claims (`NOT EXECUTED`):**
   Re-run `--verify --uid <FOUNDER_UID>`, sign out and sign back in on the founder client (forcing ID token refresh), and confirm `AuthContext` reflects `hasSuperAdminClaim: true`.
7. **Enroll & Test MFA Before Enforcing Policy:**
   - Enable **SMS / TOTP Multi-Factor Authentication** under **Firebase Console -> Authentication -> Settings -> User actions / Multi-factor authentication** (Google Cloud Identity Platform upgrade may be required by Firebase Auth for MFA — **verify billing/enablement in Console**!).
   - Enroll at least **two** MFA factors or retain an enrolled backup factor / break-glass documented operator procedure on the founder account BEFORE creating/updating Firestore document `app_settings/security_policy` with `{ enforce_super_admin_mfa: true }`.
   - Test a super-admin callable (`syncUserCustomClaims` or `adminManageUser`) with a fresh MFA-authenticated session (`sign_in_second_factor` present in ID token).
   - **Only after confirmed success**, set `app_settings/security_policy.enforce_super_admin_mfa = true`.
8. **Confirm Non-Escalation Controls:**
   - Already proven in Firebase Emulator (`manageUserAdmin_security.test.js` `18/18 PASS`, `phase2_enterprise_security.test.js` `22/22 PASS`, `phase61` `54/54 PASS`). Post-deploy, confirm with a non-admin student test account that direct client writes to `users/{uid}.role` and callable invocations (`syncUserCustomClaims`, `adminManageUser`) return `permission-denied`.

---

## 4. Task 3 — App Check & Play Integrity Readiness

### 4.1 Verified Implementation State
- **`frontend/package.json`:** `"@react-native-firebase/app": "^26.4.0"`, `"@react-native-firebase/app-check": "26.4.0"`, `"firebase": "^12.15.0"`.
- **`frontend/app.json`:** `"package": "com.madrasatussalikat.lilbanat"`, `"version": "1.0.27"`, `"versionCode": 67`, plugins include `"@react-native-firebase/app"`, `"@react-native-firebase/app-check"`, `"@react-native-firebase/crashlytics"`, `"expo-secure-store"`.
- **`frontend/lib/appCheck.ts`:**
  - Uses existing `[DEFAULT]` `@react-native-firebase/app` instance (no duplicate `initializeApp`).
  - Configures `ReactNativeFirebaseAppCheckProvider`: Android `'playIntegrity'`, iOS `'appAttestWithDeviceCheckFallback'`, debug token ONLY when `__DEV__ && process.env.EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN`.
  - Bridges native `getToken()` to Firebase JS SDK `CustomProvider`.
  - Sets `enforcedInBackend: false`.
- **Native Verification Performed vs Missing:**
  - **Done (Task 3 / Phase 2.3):** Linked `:react-native-firebase_app-check@26.4.0` in debug APK and verified runtime bridge execution (`[DEFAULT]/playIntegrity/null` + JS `CustomProvider` -> native `getToken`) on API 34 emulator (`-14` `IntegrityServiceException` expected because emulator uses uncertified `google_apis` image).
  - **Missing (`BLOCKED` until Owner Action):** Valid SHA-256 registration in Firebase Console + Play Console link + physical Google Play-certified device verification.

### 4.2 Exact Owner Instructions (Pre-Enforcement)
1. **Locate Play App Signing SHA-256 Fingerprint:**
   - Open **Google Play Console** -> select **Suffah: Digital Madrasa** (`com.madrasatussalikat.lilbanat`).
   - Go to **Test and release** -> **Setup** -> **App integrity** -> **Play App Signing** (under *App signing key certificate*).
   - Copy the **SHA-256 certificate fingerprint**. *(If testing internal/local APKs signed with upload/debug keys before Play distribution, also note any upload/debug SHA-256 only for test builds — never ship debug tokens).*
2. **Register Android App in Firebase App Check:**
   - Open **Firebase Console** (`madrasa-app-50d6c`) -> **Build -> App Check** -> **Apps** tab.
   - Select Android app `com.madrasatussalikat.lilbanat` -> click **Register** -> choose **Play Integrity**.
   - Paste the **Play App Signing SHA-256 fingerprint**, verify package name `com.madrasatussalikat.lilbanat`, link to Google Cloud project `madrasa-app-50d6c` / Play Console if prompted, and set token TTL (default 1 hour).
   - **Verify Enforcement Remains UNENFORCED (Monitoring Only):** In Firebase Console -> **App Check -> APIs**, ensure **Cloud Firestore**, **Cloud Storage**, **Cloud Functions**, and **Realtime Database** show **Unenforced**.
3. **Build Updated Release Artifact (`versionCode >= 68`, `version >= 1.0.28`):**
   - Bump `version` & `versionCode` in `frontend/app.json` (and verify EAS `autoIncrement` or `frontend/android/app/build.gradle`) to **`versionCode >= 68`** BEFORE building internal release.
   - Build via EAS (`eas build --platform android --profile preview` for internal APK/testing, then `--profile production` for Play Internal Testing AAB).
4. **Test on Certified Physical Android Device (Play Store Internal Testing Track):**
   - Upload AAB to Play Console **Internal Testing** track and install on a physical Android device with certified Google Play Services / Play Store.
   - Verify no `IntegrityServiceException`, inspect logs (`initAppCheck()` succeeds), confirm real App Check token acquisition and successful course/recording/callable operations.
5. **Monitor Metrics Before Any Enforcement Decision:**
   - Check **Firebase Console -> App Check -> APIs** daily/weekly request breakdown (`Verified` vs `Unverified` vs `Outdated Client`).
   - Do **NOT** enable enforcement until active `versionCode <= 67` traffic drops near zero (via `min_version_code >= 68`) AND verified request ratio approaches 100% over 7–14 days.

---

## 5. Task 4 — Staged Release Plan & Dependency / Ordering Audit

### 5.1 Verification of the Required 13-Step Sequence
The owner-specified 13-step rollout order is **architecturally sound** for preserving `versionCode 67` compatibility, subject to **four critical dependency/ordering caveats** identified below:

| Step | Planned Action | Dependency Check & Potential Contradiction Analysis |
| :--- | :--- | :--- |
| **1** | Confirm GCP quota, backups, IAM & preflight *(+ Read-only Claims `--verify` & Dry-run audits)* | **PASS (Gate Prerequisite):** Must verify `us-central1` quota, `TokenCreator` IAM, Secret Manager, Firestore export backup, and founder UID `emailVerified` before touching production. |
| **2** | Deploy additive Functions in 6 disjoint batches (`Groups 1–6`) | **PASS:** Sequential batching caps peak deployment vCPU well below `20 vCPU`. **Rule:** Never append a full `functions:mslb-functions` re-deploy at the end. Must verify `Group 1` (`adminManageUser`, `syncUserCustomClaims`, `refreshMyPrivilegedClaims`) BEFORE `v68+` client testing. |
| **3** | Deploy `database.rules.json`, `storage.rules`, `firestore.indexes.json` | **PASS WITH PRECONDITION:** Group 2 triggers (`onUserWrittenSyncRtdb`, `onChatWrittenSyncRtdb`, `onMembershipWrittenSyncRtdb`) are already live from Step 2 before `database.rules.json` lands, and `firestore.indexes.json` MUST be live before Step 5 (`v68` client queries) and Step 12 (`firestore.rules`). **Precondition:** Verify active uploaders have verified emails & run safe membership normalization (`auditAndNormalizeMemberships.js --apply` WITHOUT `--prune-legacy`) prior to enforcing stricter `storage.rules` checks, because `storage.rules` rejects unverified/non-member Storage SDK writes immediately. **Founder Claims timing:** Granting Founder Custom Claims (`manageSuperAdminClaims.js --grant --apply`) should also run no later than Step 3 / before Step 5 so founder `v68` testing exercises real claims and Storage/Functions parity! |
| **4** | Build updated Android `versionCode >= 68` | **PASS:** Depends on `frontend/lib/appCheck.ts`, `attendanceQueries.ts`, `adminManageUser`, and bumped `versionCode >= 68`. |
| **5** | Perform internal testing | **PASS:** Tests new `v68` app against live additive Functions (Step 2), indexes/`storage.rules`/`database.rules` (Step 3), and founder claims. Existing `firestore.rules` still allow legacy `v<=67` traffic during internal testing. |
| **6** | Verify Play Integrity & App Check (physical device, enforcement OFF) | **PASS:** Play App Signing SHA-256 + Internal Testing AAB confirms real Play Integrity token acquisition before broad rollout. |
| **7** | Release `versionCode >= 68` to controlled user group (staged Play % rollout) | **PASS:** Keeps App Check unenforced and legacy `firestore.rules` in place so `v<=67` and `v>=68` coexist safely. |
| **8** | Verify client adoption & error telemetry | **PASS:** Monitor Crashlytics, App Check verified metrics, and version adoption prior to forcing updates. |
| **9** | Run attendance migration in dry-run mode (`auditAndMigrateAttendance.js`) | **SEE CONTRADICTION NOTE BELOW (Steps 9–12)** |
| **10** | Review dry-run output & approve `--apply` separately | **CRITICAL ORDERING GAP IDENTIFIED!** While `v<=67` clients are STILL live (between Step 10 and Step 11), `v<=67` users can write **new** attendance documents via legacy client paths lacking `organization_id` or `course_id`. If `--apply` only runs in Step 10 *before* Step 11 (`min_version_code >= 68`), late writes from `v<=67` before Step 11 could fail Step 12's strict `firestore.rules`! |
| **11** | Enable `app_settings/version_control.min_version_code >= 68` | **PASS (WITH FIX):** Wait for verified `v68+` store availability across target region before blocking `v<=67`. **REQUIRED INSERTION AFTER STEP 11:** Re-run `auditAndMigrateAttendance.js` dry-run (and one final idempotent `--apply` if any late `v67` records appeared, plus confirm zero remaining unmappable breaking records for active courses) **BEFORE Step 12**! |
| **12** | Deploy strict `firestore.rules` | **PASS ONLY AFTER:** (a) Founder claims `--grant --apply` verified, (b) `auditAndNormalizeMemberships.js --apply` verified, (c) `min_version_code >= 68` active & `v<=67` attendance traffic drained, AND (d) post-Step-11 attendance dry-run confirms 0 remaining fixable legacy rows! |
| **13** | Run `migrateLegacyMediaUrls.js` & consider `--revoke-tokens` | **ORDERING DETAIL IDENTIFIED:** Even `migrateLegacyMediaUrls.js --apply` *without* `--revoke-tokens` clears `file_url` (`""`) on Firestore documents! Clearing `file_url` earlier would break `v<=67` clients expecting direct HTTPS URLs. Keep **both** `migrateLegacyMediaUrls.js --apply` and `--revoke-tokens` in Step 13 strictly AFTER Step 11 (`min_version_code >= 68`), old-client retirement, GCS backup verification, and explicit owner sign-off. |

---

## 6. Task 5 — Irreversible Action Safety Matrix

| Operation | Exact Command / Setting | Preconditions | Required Owner Approval | Expected Impact | Rollback Possibility | Could Old Clients (`<=67`) Break? | Required Backup / Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`--revoke-tokens`** *(Media URLs)* | `node functions/scripts/migrateLegacyMediaUrls.js --apply --revoke-tokens` | Old `v<=67` retired; `v>=68` 99%+ adopted; all playback verified via `getRecordingPlaybackUrl` / `getProtectedMediaUrl`; `TokenCreator` IAM confirmed. | Written explicit Owner sign-off after dry-run review. | Clears `file_url` AND strips/rotates `firebaseStorageDownloadTokens` metadata on GCS objects. Existing copied bearer URLs fail permanently (`403`). | **IRREVERSIBLE** for old copied URLs. New V4 URLs or regenerating new random tokens only works for `v68+` callables; old URLs can never be restored identically. | **YES — TOTAL BREAKAGE** for any `<=67` client or external player relying on stored bearer URLs. | Full `gcloud firestore export` + GCS bucket metadata/object inventory backup (`gsutil ls -L` / bucket versioning) + `--apply` dry-run report. |
| **`--prune-legacy`** *(Memberships)* | `node functions/scripts/auditAndNormalizeMemberships.js --apply --prune-legacy` | Canonical `{orgId}_{uid}` docs verified; zero conflict skips; all callers upgraded to canonical format; observation period complete. | Separate Owner approval AFTER `--apply` (preserve mode) stabilizes. | **Permanently deletes** legacy colon-keyed `organization_memberships/{orgId}:{uid}` docs. | **DIFFICULT / PARTIAL** — requires restore from Firestore export backup; cannot undo without export import. | Low on functions (both checked), **MEDIUM/HIGH** on older direct rule/client queries expecting `{orgId}:{uid}`. | Pre-prune Firestore export (`gcloud firestore export`) covering `organization_memberships` + clean post-`--apply` audit JSON. |
| **Migration `--apply` flags** *(Attendance / Membership / Media without revoke)* | `auditAndMigrateAttendance.js --apply`, `auditAndNormalizeMemberships.js --apply`, `migrateLegacyMediaUrls.js --apply` | Read-only dry-run executed & inspected; `conflictsDetected` / `unmappableCount` reviewed; Firestore export completed. | Explicit Owner sign-off per script execution. | Mutates Firestore documents (`attendance`, `organization_memberships`, or clears `file_url` in recordings/chats/submissions). Attendance marks `migrated_from_legacy_attendance: true`. | **PARTIAL / SCRIPTED** via Firestore export restore or targeted revert script using pre-apply snapshot. (`migrateLegacyMediaUrls --apply` clears `file_url`, breaking bearer-URL consumers until restored from backup.) | **Attendance/Membership:** Minimal (adds canonical fields/docs). **Media `--apply`:** **YES** (`file_url` cleared breaks `<=67` legacy players). | Timestamped Firestore export + saved dry-run JSON stdout artifact. |
| **Custom Claims Grant / Revoke** | `manageSuperAdminClaims.js --grant/--revoke/--break-glass --apply` or `syncUserCustomClaims` | Target `emailVerified === true`; UID cross-checked against `users/{uid}`; at least 2 super-admins or break-glass path documented before revoking any super-admin. | Explicit Owner approval for `--grant` / `--revoke` / `--break-glass`. | Sets `{ role, super_admin, org_id, claims_version: 2 }` on Firebase Auth user; revokes refresh tokens when role privileges change (`syncUserCustomClaims`). | **REVERSIBLE** via `--revoke --apply` / `--grant --apply` + `refreshMyPrivilegedClaims`, though revoking wrong super-admin locks them out until another super-admin or Admin SDK script restores claims. | **NO**, provided `users/{uid}` stays synchronized (`v68` & `<=67` honor Auth claims/doc). | Screenshot/log of `--verify` BEFORE and AFTER + Firestore `users/{uid}` snapshot + `role_transition_audit_logs`. |
| **App Check Enforcement** | Firebase Console -> App Check -> APIs -> **Enforce** | Play App Signing SHA-256 registered; `v68+` certified device token tested; `min_version_code >= 68` enforced; 7–14 days metrics show ~100% verified requests. | Explicit Owner approval after 7–14 day metric review. | Firebase backend **rejects (`401`/`403`) every request** lacking a valid Play Integrity / App Attest token. | **INSTANT ROLLBACK** in Firebase Console (**Unenforce** toggle), though clients failing integrity remain blocked until unenforced. | **YES — 100% FATAL BREAKAGE** for ALL `versionCode <= 67` clients (no App Check bridge) and emulators/sideloaded unsigned builds. | 7–14 day Firebase App Check console metric screenshots showing <0.5% unverified traffic + adoption confirmation. |
| **Strict `firestore.rules` Deployment** | `firebase deploy --only firestore:rules` | Additive Functions live (Step 2); indexes live (Step 3); founder claims live; membership & post-`min_version_code` attendance migrations complete; `v<=67` drained. | Explicit Owner approval at Phase Gate before Step 12. | Enforces strict tenant isolation, `attendance` `organization_id`/`course_id`/`marked_by_uid` filters, strict `users` role/status protection via Cloud Functions. | **FAST ROLLBACK** via Firebase Console -> Firestore -> **Rules -> Version History** (or redeploy prior Git tag rules). | **YES — BREAKS `<=67`** on attendance list queries omitting `organization_id`/`course_id` and old client direct `users` admin writes (`adminManageUser` required). | Prior rules snapshot exported + `v68+` adoption >95% + clean post-v68 attendance dry-run log. |
| **Minimum Client Version (`min_version_code >= 68`)** | Firestore `app_settings/version_control` -> `min_version_code: 68` *(optional `min_version: "1.0.28"`)* | `versionCode >= 68` live & propagated on Google Play Production track for 100% of users (avoid locking users out before Play CDN serves update!). | Explicit Owner approval after checking Play Console rollout = 100% & live listing visible. | Blocking force-update modal in `VersionCheck` prevents `<=67` clients from proceeding until updated from Play Store. *(Offline clients fail open cleanly per `versionCheck.ts`.)* | **FAST ROLLBACK** by setting `min_version_code` back to `67` (or previous threshold) in Firestore Console. | **YES — INTENTIONAL BLOCK** of `<=67` until Play Store update completes; if set before Play Store serves `v68`, legitimate users are locked out! | Screenshot proving `versionCode >= 68` is 100% rolled out and downloadable on Google Play Store. |

---

## 7. Staging vs. Production Verdict

- **Can SUFFAH run a controlled Staging / Internal Test Release?**  
  **YES — READY AFTER OWNER PREFLIGHT CHECKS (GCP quota, Secret Manager, `TokenCreator` IAM, Founder verification).** Deploying additive Cloud Functions (in 6 sequential batches), indexes, `storage.rules` (post uploader-membership verification), and building an internal `versionCode >= 68` APK/AAB for Play Internal Testing / certified device Play Integrity testing can proceed safely **without** enabling `min_version_code >= 68`, App Check enforcement, strict `firestore.rules`, or `--revoke-tokens`.
- **Can SUFFAH cut over to Full Production Security Lockdown today?**  
  **NO — `BLOCKED`.** Production lockdown remains blocked on external owner Console verification, Play App Signing SHA-256 registration, certified physical device Play Integrity proof, founder claims/MFA enrollment, staged `v>=68` adoption, and migration dry-run/apply approvals.
