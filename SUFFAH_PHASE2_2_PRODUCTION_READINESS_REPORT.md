# SUFFAH — PHASE 2.2 PRODUCTION READINESS REPORT

**Product:** SUFFAH (`Madrasatu-s-Salikat Lil Banat`)  
**Android Package / iOS Scheme:** `com.madrasatussalikat.lilbanat` / `madars-tus-salikat-lilbanat`  
**Repository:** `Asadxio/msdl`  
**Firebase Project:** `madrasa-app-50d6c` ([.firebaserc](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/.firebaserc))  
**Prepared:** `2026-12-16`  
**Overall Readiness Status:** **`BLOCKED` / `OWNER ACTION REQUIRED`** — Cloud Functions and unit/emulator security gates are locally verified, **but production deployment is blocked** until the owner completes Claim minting & MFA verification, fixes `firebase-admin` v14 imports in 3 CLI/migration scripts (`manageSuperAdminClaims.js`, `auditAndNormalizeMemberships.js`, `migrateLegacyMediaUrls.js`), confirms GCP vCPU quota / Service Account IAM roles, releases an updated mobile binary, and follows the ordered cutover sequence below.

> **Strict Non-Production Execution Confirmation:** Zero commands were executed against production Firebase (`madrasa-app-50d6c`), Google Cloud IAM/Secret Manager, Google Play Console, EAS Build, or Git remote. All rehearsal checks ran strictly on local Firebase Emulators (`5001`, `8080`, `9000`, `9099`, `9199`) and local `node`/`frontend`/`android` tooling.

---

## Itemized Readiness Classification Matrix

| Area | Item | Classification | Basis |
|---|---|---|---|
| **Task 1 — Deployment Inventory** | Complete export/config/secrets/native/hosting inventory (`58` functions, rules, Hosting, EAS) | **PASS** | Verified directly from `functions/lib/index.js`, `firebase.json`, `frontend/app.json`, `frontend/eas.json`, `frontend/package.json`, `web/`, and `secrets.ts`. |
| **Task 2 — Backward Compatibility** | Admin user management, bulk status, moderation, App Check (`enforced=false`), `teacherCredentials` fallback | **PASS** | Existing `firestore.rules` protections kept intact during staged rollout; `App Check` enforcement OFF; `teacherCredentials` retains fallback for pre-v2 clients. |
| **Task 2 — Backward Compatibility** | Legacy `mslb-main` non-super-admin `attendance` list queries & scrubbed `file_url` playback on old APKs | **PARTIAL PASS** | Deploying `firestore.rules` immediately tightens `attendance` `allow list` (`resource.data.organization_id is string` + teacher course/`marked_by_uid`), which will reject unaligned `isDefaultOrg` queries on old client APKs (`versionCode <= 67`) and `TeacherDashboard.tsx`/`about.tsx`. Legacy media URL scrubbing + `--revoke-tokens` MUST wait for client upgrade adoption. |
| **Task 3 — Functions Rehearsal** | All `58` Cloud Functions (`43` callable, `2` HTTP, `13` Firestore triggers, `0` scheduled) boot in local Functions Emulator | **PASS** | `firebase-tools emulators:exec --only functions` initialized all 45 HTTP/callable endpoints + 13 event triggers (`exit 0`). |
| **Task 3 — Functions Quota & Pre-Checks** | Regional `us-central1` vCPU headroom (`58 * 0.166 = 9.63` base vCPU vs documented `20 vCPU` quota) & `Service Account Token Creator` IAM | **OWNER ACTION REQUIRED** | Function count grew from `26` (`~4.3` vCPU) to `58` (`~9.63` vCPU base at 1 instance, >`20` if concurrent revisions/scaling spike). Staged deploy groups & IAM check required. |
| **Task 4 — Custom Claims CLI** | `functions/scripts/manageSuperAdminClaims.js` compatibility with `functions/node_modules/firebase-admin` (`^14.3.0`) | **FAIL** | Live check proved `require('firebase-admin')` in v14 exports `apps=undefined, auth=undefined, firestore=undefined, FieldValue=undefined`. Running `manageSuperAdminClaims.js` standalone will crash with `TypeError` until converted to modular `firebase-admin/*` imports. |
| **Task 4 — MFA & Founder Readiness** | Founder UID verification, email verification check, MFA enrollment, and `enforce_super_admin_mfa` policy | **OWNER ACTION REQUIRED** | Cannot be checked autonomously without production credentials; must verify BEFORE rules deploy. |
| **Task 5 — Attendance Migration Script** | `functions/scripts/auditAndMigrateAttendance.js` | **PASS** | Already uses modular `firebase-admin/app` + `firebase-admin/firestore`; verified dry-run, apply, and idempotency (`3/3` PASS on emulator). *(Production audit NOT executed.)* |
| **Task 5 — Membership & Media Scripts** | `functions/scripts/auditAndNormalizeMemberships.js` & `functions/scripts/migrateLegacyMediaUrls.js` CLI execution under `firebase-admin@14.3.0` | **FAIL** | Both files still use `require('firebase-admin')` (`admin.apps`, `admin.firestore()`, `admin.storage()`, `admin.firestore.FieldValue`), which are `undefined` under installed `firebase-admin@14.3.0` (test suite masked this by injecting modular `db` and passing `apply: false`). Must update to modular `firebase-admin/*` imports before running against staging/production. |
| **Task 6 — App Check Readiness** | Native SDK + JS `CustomProvider` bridge + Play Store/App Attest Console registration | **BLOCKED** / **OWNER ACTION REQUIRED** | Code & Android native linking PASS; hardware Play Integrity (`IntegrityServiceException -14` on emulator) requires Play-certified device + Play App Signing SHA-256 registration + 7–14 day monitoring BEFORE enabling enforcement. |
| **Task 7 — Rollback & Incident Plan** | Rules, Functions, client APK, and migration rollback procedures | **PASS** | Documented non-destructive cutover order, Console rule history/Git rollback, function revision pinning, and irreversibility guards (`--revoke-tokens`, `--prune-legacy`). |

---

## 1. Deployment Inventory

### A. Project & Configuration Summary
- **Firebase Project (`default`):** `madrasa-app-50d6c` ([.firebaserc](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/.firebaserc))
- **Cloud Functions Runtime & Global Options:** `codebase: "mslb-functions"`, `runtime: "nodejs22"` ([firebase.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/firebase.json#L75-L88)), `region: "us-central1"`, `cpu: "gcf_gen1"` (`0.166 vCPU`), `maxInstances: 10` ([functions/src/index.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/src/index.ts#L8-L12)).
- **Hosting:** Static public folder `web/` ([firebase.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/firebase.json#L12-L74)) with 21 files/dirs (`index.html`, `join.html`, `verify-redirect.html`, `privacy-policy.html`, `account-deletion.html`, `verify-sanad.html`, `terms-of-service.html`, SEO pages, `.well-known/`, `media/`, `screenshots/`) and `/api/madrasa-lead` rewrite to `submitMadrasaLead` (`us-central1`). Note `*.apk` and `*.mp4` are ignored in `firebase.json` hosting config (`L18-19`).
- **Security Rules & Indexes:**
  - Firestore Rules & Composite Indexes: [firestore.rules](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/firestore.rules), [firestore.indexes.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/firestore.indexes.json)
  - Storage Rules: [storage.rules](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/storage.rules)
  - Realtime Database Rules: [database.rules.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/database.rules.json)
- **Mobile App (`frontend`):**
  - App Identity: `Suffah: Digital Madrasa - صُفَّة`, package `com.madrasatussalikat.lilbanat`, `version: "1.0.27"`, Android `versionCode: 67`, `minSdk: 24`, `compileSdk/targetSdk: 36`, `allowBackup: false`, `jsEngine: hermes`, `updates.runtimeVersion.policy: "appVersion"` ([frontend/app.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app.json)).
  - EAS Build Profiles ([frontend/eas.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/eas.json)): `development` (internal dev client), `preview` (`staging`), `production` (`autoIncrement: true`), `production-apk` (`apk`).
  - Core Security Native Dependencies ([frontend/package.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/package.json)): `expo ~54.0.35`, `react-native 0.81.5`, `firebase ^12.15.0`, `@react-native-firebase/app ^26.4.0`, `@react-native-firebase/crashlytics ^26.4.0`, `@react-native-firebase/app-check 26.4.0`, `expo-secure-store ~15.0.8`, `expo-crypto ~15.0.9`.

### B. Complete Exported Cloud Functions Inventory (`58` Total)

Observed directly from compiled `functions/lib/index.js` (`58` exports — all `platform: "gcfv2"`, `region: ["us-central1"]`, `cpu: "gcf_gen1"`, `maxInstances: 10`):

1. **Callable Functions (`43`):**
   - **Auth / Claims / User Admin (`8`):**
     - `syncUserCustomClaims` *(new since HEAD)*
     - `refreshMyPrivilegedClaims` *(new since HEAD)*
     - `adminManageUser` *(new since HEAD)*
     - `adminBulkUpdateUsersStatus` *(new since HEAD)*
     - `moderateUserAction` *(new since HEAD)*
     - `processAccountDeletion` *(modified)* — uses optional `PRIVACY_VERIFICATION_SECRET`, `SMTP_*` env/Secret Manager
     - `submitSignedInDeletionRequest` *(modified)*
     - `initiatePublicDeletionVerification`, `verifyPublicDeletionRequest` *(modified)* — uses optional `PRIVACY_VERIFICATION_SECRET`, `SMTP_*`
     *(Correction: total Auth/Claims/User Admin + Privacy = `9`: 5 auth/admin + 4 privacy.)*
   - **Recordings & Protected Media (`4`):**
     - `getRecordingPlaybackUrl` *(modified)*
     - `getProtectedMediaUrl` *(new since HEAD)*
     - `setRecordingPublishState` *(modified)*
     - `deleteRecordingSecurely` *(modified)*
   - **RTDB Sync Callable (`1`):** `syncMyChatRtdbAccess` *(modified)*
   - **Payments & Enrollment (`7`):**
     - `createRazorpayOrder` *(secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`)*
     - `verifyRazorpayPayment` *(secret: `RAZORPAY_KEY_SECRET`)*
     - `adminRefundPayment` *(secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`)*
     - `adminPaymentAction`, `enrollInFreeCourse`, `submitPaymentReference` *(deprecated tombstone)*
     *(Correction: 6 callable payment functions + 1 HTTPS `razorpayWebhook` below = 7 payment functions total.)*
   - **AI Services (`3`):** `askAITutor`, `generateAIFlashcards`, `generateAIQuiz` *(secret: `GEMINI_API_KEY`)*
   - **Live Audio (`1`):** `generateAgoraToken` *(secret: `AGORA_CREDENTIALS_JSON`)*
   - **Academics, Quizzes, Certificates, Attendance, Status (`7`):**
     - `getQuizQuestions`, `getQuizCategoryCounts`, `submitQuiz`, `generateCertificate`, `deleteCourse`, `markCourseAttendanceBatch`, `createStatusCheck`, `reactToStatus` *(8 total)*
   - **Organizations & Teachers (`8`):**
     - `createOrganization`, `updateOrganizationStatus`, `recordManualPayment`, `updateOrganizationSettings`, `bulkImportStudents`, `inviteUserToOrganization`, `claimTeacherAccessCode`, `createOrganizationTeacher`
   - **Notifications & Onboarding (`3`):** `sendNotification`, `retryStudentWelcomeMessage`, `getWhatsAppProviderHealthCallable` *(optional WhatsApp secrets via `process.env` — decoupled so missing secrets do not fail deployment)*

   *Count verification:* `9 (Auth/User/Privacy) + 4 (Media) + 1 (RTDB) + 6 (Payments Callable) + 3 (AI) + 1 (Agora) + 8 (Academics/Status) + 8 (Org/Teacher) + 3 (Notif/Onboarding) = 43 callables`.

2. **HTTPS Request Functions (`2`):**
   - `razorpayWebhook` *(secret: `RAZORPAY_KEY_SECRET`)* — payment webhook
   - `submitMadrasaLead` — Hosting `/api/madrasa-lead` backend

3. **Firestore Event Triggers (`13`, `google.cloud.firestore.document.v1.*`):**
   - **Notifications (`10`):** `onUserCreatedWelcomeTrigger` (`created`), `onUserApprovalTrigger` (`updated`), `onSubmissionWrittenTrigger` (`written`), `onLiveClassWrittenTrigger` (`written`), `onLessonWrittenTrigger` (`written`), `onAssignmentCreatedTrigger` (`written`), `onCertificateIssuedTrigger` (`written`), `onPaymentSubmittedNotifyAdminsTrigger` (`written`), `onPrivacyRequestCreatedAlertTrigger` (`created`), `onPendingStudentSignupNotifyAdminsTrigger` (`created`)
   - **RTDB Access Synchronization (`3`):** `onChatWrittenSyncRtdb` (`written`), `onUserWrittenSyncRtdb` (`written`), `onMembershipWrittenSyncRtdb` *(`written`, new since HEAD)*

4. **Scheduled Functions (`0`):** None configured.

### C. Required Secrets & Optional Secret Manager Parameters (`functions/src/config/secrets.ts`)
- **Mandatory Secret Manager Bindings (`defineSecret` — fail deployment if absent in GCP Secret Manager):**
  - `RAZORPAY_KEY_ID` (`createRazorpayOrder`, `adminRefundPayment`)
  - `RAZORPAY_KEY_SECRET` (`razorpayWebhook`, `createRazorpayOrder`, `verifyRazorpayPayment`, `adminRefundPayment`)
  - `GEMINI_API_KEY` (`askAITutor`, `generateAIFlashcards`, `generateAIQuiz`)
  - `AGORA_CREDENTIALS_JSON` (`generateAgoraToken`)
- **Optional Secret Accessors (`defineOptionalSecret` -> `process.env` / runtime config; decoupled from deploy manifest):**
  - Email Verification (`publicVerification.ts` / `emailDeliveryService.ts`): `PRIVACY_VERIFICATION_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
  - WhatsApp/SMS (disabled until configured): `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `SMS_GATEWAY_API_KEY`, `SELF_HOSTED_WHATSAPP_URL`, `SELF_HOSTED_WHATSAPP_API_KEY` (`RESEND_API_KEY` is an unused placeholder)

---

## 2. Backward Compatibility Matrix (`Task 2`)

Evaluates installed production clients (`versionCode <= 67` before Phase 2/2.1 client rollout) vs new client builds during a staged backend-first deployment:

| Flow | Old Installed Client Behavior | Backend / Rules Compatibility During Staged Rollout | Safe to Deploy Functions Before Client Update? | Action Required to Maintain Compatibility |
|---|---|---|---|---|
| **User status / role / approval (Admin)** | Calls direct Firestore `updateDoc(doc(db, 'users', uid), ...)` | **COMPATIBLE** *(while `firestore.rules` retains `isTenantAdmin(...) && isValidUserUpdateByAdmin()` and admin has `emailVerified == true`)* | **YES** (`adminManageUser`, `adminBulkUpdateUsersStatus` additive) | Keep `isValidUserUpdateByAdmin()` in `firestore.rules` until minimum supported `versionCode` retires old clients; verify all active admins have `emailVerified: true`. |
| **Moderation (`warn`/`mute`/`suspend`)** | Calls `addDoc(moderation_actions)` + `updateDoc(users/{uid})` | **COMPATIBLE** *(when verified moderator/admin acts within org under preserved `firestore.rules`)* | **YES** (`moderateUserAction` additive) | Keep existing moderation Firestore rule branches until updated client ships. |
| **Custom Claims / Founder Login** | Reads `users/{uid}` (`role`, `status`); new clients also call `refreshMyPrivilegedClaims` | **COMPATIBLE** *(for `emailVerified === true` accounts)* | **YES** (`syncUserCustomClaims`, `refreshMyPrivilegedClaims` additive) | Pre-verify/mint super-admin claims (`manageSuperAdminClaims.js`) and confirm `emailVerified === true` BEFORE deploying tightened `firestore.rules`/`storage.rules`. |
| **Recording Playback & Protected Media** | Old clients read legacy `recordings.file_url` or call `getDownloadURL` directly; new clients call `getRecordingPlaybackUrl` / `getProtectedMediaUrl` (with fallback in `teacherCredentials.ts:158`) | **COMPATIBLE UNTIL MIGRATION**: Safe as long as legacy `file_url` & download tokens are **not** scrubbed yet. Once `migrateLegacyMediaUrls.js --apply --revoke-tokens` runs, old clients relying on `file_url` break. | **YES** (`getProtectedMediaUrl` additive; `getRecordingPlaybackUrl` extracts Storage paths cleanly) | Defer `migrateLegacyMediaUrls.js --apply --revoke-tokens` until Play Console adoption > target cutoff / `versionCheck.ts` `min_version_code` bump. |
| **Attendance List (`attendance` collection)** | Old `mslb-main` APKs run `where('date', '==', ...)` **without** `organization_id` (and `TeacherDashboard.tsx` / `about.tsx` still omit `organization_id` in `isDefaultOrg` branch!) | **BREAKING ON RULES DEPLOY FOR OLD CLIENTS & DASHBOARD COUNTS**: New `attendance` `allow list` (`firestore.rules:1669-1680`) requires `organization_id is string` (and `course_id`/`marked_by_uid` for non-super-admin teachers). Unupdated `mslb-main` teacher/admin screens hit `PERMISSION_DENIED` on `allow list` unless updated. | Functions (`markCourseAttendanceBatch`): **YES**. Rules (`firestore.rules`): **WARNING — breaks un-scoped old `attendance` list queries** | Release updated APK (with aligned `teacherAcademics.ts` + `attendance.tsx`, plus align `TeacherDashboard.tsx` / `about.tsx` `isDefaultOrg` attendance counts) and run `auditAndMigrateAttendance.js` **before** enforcing strict client cutoff. |
| **RTDB Chat & Presence (`database.rules.json`)** | Old clients write `/messages`, `/typing`, `/conversations`, `/status`; new clients also invoke `syncMyChatRtdbAccess` | **COMPATIBLE** *(rule checks `(!root.child('user_access').child(auth.uid).exists() \|\| ...approved === true)`, so users without `user_access` yet do not fail, while synced suspended users are blocked immediately)* | **YES** (`onMembershipWrittenSyncRtdb` + `onUserWrittenSyncRtdb` additive) | Deploy Functions first so triggers populate `user_access` / `chat_access` before deploying `database.rules.json`. |
| **Firebase App Check** | Old clients send zero App Check header | **COMPATIBLE WHILE ENFORCEMENT OFF** | **YES** (`enforcedInBackend: false`) | Keep Firebase Console App Check enforcement **OFF** until new Play Integrity build reaches ~95%+ adoption & 7–14 days clean Console telemetry. |

---

## 3. Cloud Functions Deployment Rehearsal (`Task 3`)

### Local Functions Emulator Rehearsal Result
- Executed: `firebase-tools emulators:exec --project madrasa-app-50d6c --only functions` with test env bindings for the 4 mandatory secrets (`exit 0`).
- **Observed Outcome (`PASS`):**
  - All `58` exports loaded cleanly from `functions/lib/index.js` (`us-central1`, `gcfv2`).
  - All `45` HTTP/callable endpoints bound cleanly on `127.0.0.1:5001`.
  - All `13` Firestore triggers registered cleanly (`onUserCreatedWelcomeTrigger`, `onUserApprovalTrigger`, `onSubmissionWrittenTrigger`, `onLiveClassWrittenTrigger`, `onLessonWrittenTrigger`, `onAssignmentCreatedTrigger`, `onCertificateIssuedTrigger`, `onPaymentSubmittedNotifyAdminsTrigger`, `onPrivacyRequestCreatedAlertTrigger`, `onPendingStudentSignupNotifyAdminsTrigger`, `onChatWrittenSyncRtdb`, `onUserWrittenSyncRtdb`, `onMembershipWrittenSyncRtdb`).
  - Local environment diagnostics noted: global `node@26` vs `engines.node: "22"`, and `firebase-functions` upgrade notice (non-blocking; deployment target in `firebase.json` remains `nodejs22`).

### Deployment Classification & Dependency Matrix
1. **New Cloud Functions (`7`):** `getProtectedMediaUrl`, `onMembershipWrittenSyncRtdb`, `syncUserCustomClaims`, `refreshMyPrivilegedClaims`, `adminManageUser`, `adminBulkUpdateUsersStatus`, `moderateUserAction`.
2. **Modified Cloud Functions:** Payment/order validation (`createRazorpayOrder`, etc.), account deletion & public verification (`processAccountDeletion`, etc.), media access (`getRecordingPlaybackUrl`, `setRecordingPublishState`, `deleteRecordingSecurely`), RTDB sync (`onUserWrittenSyncRtdb`, `syncMyChatRtdbAccess`), quizzes/AI (`aiGateway`), lead capture (`submitMadrasaLead`).
3. **Required GCP IAM Permissions on Runtime Service Account:**
   - Default Cloud Functions / Cloud Run runtime SA (`madrasa-app-50d6c@appspot.gserviceaccount.com` / compute default SA) **MUST** hold **`roles/iam.serviceAccountTokenCreator`** so GCS V4 `getSignedUrl()` works in production (`getRecordingPlaybackUrl`, `getProtectedMediaUrl` intentionally fail closed without it).
   - Standard Firebase Admin Firestore, Auth, RTDB, Storage read/write roles + `Secret Manager Secret Accessor` (`roles/secretmanager.secretAccessor`) on the 4 mandatory secrets (+ `PRIVACY_VERIFICATION_SECRET` & `SMTP_*` if configured).
4. **Potential Deployment Conflict — Regional vCPU Quota:**
   - `functions/src/index.ts` documents `cpu: "gcf_gen1"` (`0.166 vCPU`) with a `20 vCPU` regional quota (`us-central1`). With **`58` functions** (up from `26`), single-instance footprint is `9.628 vCPU`; deploying all 58 simultaneously or spiking `maxInstances: 10` can hit concurrent Cloud Run revision / Eventarc / vCPU limits during rollout.
   - **Mitigation:** Verify `us-central1` Cloud Run/Functions CPU quota in GCP Console and deploy functions in **logical batches** (`Auth/Claims/User Admin` -> `RTDB Sync/Media` -> `Payments/AI/Agora/Core`) during the deploy window.

---

## 4. Custom Claims & MFA Readiness (`Task 4`)

Reviewed [manageSuperAdminClaims.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/manageSuperAdminClaims.js) and [customClaims.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/src/auth/customClaims.ts):

- **Critical Script Bug Found (`FAIL` under `firebase-admin@14.3.0`):**
  - `manageSuperAdminClaims.js` imports `const admin = require('firebase-admin');` and invokes `admin.apps`, `admin.auth()`, `admin.firestore()`, and `admin.firestore.FieldValue.serverTimestamp()`.
  - Direct verification against installed `functions/node_modules/firebase-admin` (`14.3.0`) printed: `apps= undefined firestore= undefined FieldValue= undefined auth= undefined`.
  - **Consequence:** Running `node functions/scripts/manageSuperAdminClaims.js --verify` or `--grant --apply` under the current `functions` dependency tree will immediately fail with `TypeError` until refactored to `firebase-admin/app`, `firebase-admin/auth`, and `firebase-admin/firestore` (just like [auditAndMigrateAttendance.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/auditAndMigrateAttendance.js)).
- **Pre-Deployment Verification Checklist (Do NOT execute yet — `OWNER ACTION REQUIRED` after CLI script fix):**
  1. Identify all founder / `super_admin` UIDs and emails (`AuthContext.tsx` / Firestore `users` where `role == 'super_admin'`).
  2. Verify `user.emailVerified === true` and `!user.disabled` in Firebase Auth (`--verify` refuses unverified accounts).
  3. Verify `customClaims.super_admin === true`, `customClaims.role === 'super_admin'`, and `claims_version === 2` alongside Firestore `users/{uid}.role == 'super_admin'` and active/approved `status`.
  4. Verify emergency **break-glass recovery** workflow (`--break-glass --email <recovery> --reason "..." --apply` writes `admin_logs` audit doc) and confirm at least **two** verified recovery/founder `super_admin` accounts exist (preserving last-super-admin protection in `syncUserCustomClaims` & `adminManageUser`).
  5. Confirm `multiFactor.enrolledFactors.length >= 1` for every `super_admin` and test MFA login BEFORE creating `app_settings/security_policy { enforce_super_admin_mfa: true }` (currently **OFF**).

---

## 5. Data Migration Readiness (`Task 5`)

| Script | Purpose & Scope | Dry-Run & Idempotency | Conflict / Safety Guards | `firebase-admin` v14 CLI Status | Estimated Read/Write & Ordering Gate |
|---|---|---|---|---|---|
| [auditAndNormalizeMemberships.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/auditAndNormalizeMemberships.js) | Normalizes legacy `{org}:{uid}` membership docs to canonical `{org}_{uid}` | Dry-run default (`apply: false`); idempotent copy with `{ merge: true }` | Skips and reports mismatched `role`/`status` under `conflictsDetected`; never deletes legacy unless `--prune-legacy` | **`FAIL` for standalone CLI** (`admin.apps`, `admin.firestore()`, `FieldValue` undefined in v14; dry-run works only when injected `db`) | Scans entire `organization_memberships` collection (1 read/doc; 1 write per un-normalized doc). **Run BEFORE `firestore.rules` deploy** (keep `--prune-legacy` OFF initially). |
| [auditAndMigrateAttendance.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/auditAndMigrateAttendance.js) | Backfills deterministic missing `organization_id` / `course_id` on `attendance` (esp. `mslb-main`) | Dry-run default (`apply: false`); strictly idempotent (`alreadyValid` skipped) | Never guesses conflicting or course-less records (`unmappableCount`); never overwrites existing valid refs; reports ID-only examples | **`PASS`** (already modular `firebase-admin/app` + `firebase-admin/firestore`; **3/3** emulator tests pass) | Preloads `organizations`, `courses`, `users`, `live_classes`, `enrollments`, `attendance` + batched updates (`<=400/batch`). **Run dry-run right after Functions deploy + client release**; apply after manual review of `unmappable` & `crossOrgCourseMismatches`. |
| [migrateLegacyMediaUrls.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/migrateLegacyMediaUrls.js) | Extracts `storage_path` from legacy tokenized `file_url` on `recordings` and scrubs `file_url` / revokes tokens | Dry-run default (`apply: false`); skips docs already having `storage_path` + empty `file_url` | Flags un-derivable external URLs as `legacy_url_review: true`; `--revoke-tokens` separated behind explicit flag | **`FAIL` for standalone CLI** (`admin.apps`, `admin.firestore()`, `admin.storage()`, `FieldValue` undefined in v14) | Scans `recordings` (1 read/doc; 1 Firestore update + optional 1 Storage `setMetadata` per migrated doc). **Wait until minimum app version enforces `getRecordingPlaybackUrl` BEFORE `--apply` / `--revoke-tokens`!** |

- **Backup Requirement (Mandatory Before Any `--apply`):** Trigger an on-demand Managed Firestore Export (`gcloud firestore export gs://<backup-bucket>/<pre-migration-snapshot>`) BEFORE executing `--apply` on any of the three scripts.

---

## 6. App Check Release Readiness (`Task 6`)

- **Android (Play Integrity):**
  - Package `@react-native-firebase/app-check@26.4.0` installed and natively compiled (`GRADLE_EXIT=0`).
  - Firebase JS SDK `CustomProvider` bridge live in [appCheck.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/appCheck.ts) using `[DEFAULT]` Firebase app (`google-services.json`, no duplicate init, no hardcoded debug token).
  - **Requirements (`OWNER ACTION REQUIRED`):** Obtain **Play App Signing SHA-256 certificate fingerprint** from Google Play Console (`Setup -> App integrity -> App signing`), register Android app `com.madrasatussalikat.lilbanat` in Firebase Console -> **App Check -> Play Integrity** with that SHA-256 + internal upload key SHA-256 if testing internal APKs, and link Cloud Project to Play Integrity API in Play Console.
- **iOS (App Attest / DeviceCheck):**
  - Plugin `"@react-native-firebase/app-check"` is registered in [app.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app.json#L115) (`appAttestWithDeviceCheckFallback` configured in `appCheck.ts`).
  - Register Apple Team ID + App Attest in Firebase Console -> App Check prior to iOS EAS build (`pod install` / EAS prebuild will run `withFirebaseAppDelegate`).
- **Debug Tokens (Local Dev Only):**
  - Local emulator/dev verification uses `EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN` strictly when `__DEV__` is true; generate per-developer debug secret in Firebase Console -> App Check -> Manage debug tokens and **never commit** to `.env` in Git or production EAS profiles.
- **Monitoring & Enforcement Prerequisites:**
  - Because existing Play Store users (`versionCode <= 67`) lack `@react-native-firebase/app-check`, **keep backend enforcement OFF** (`enforcedInBackend: false`).
  - After shipping a new mobile release (`versionCode > 67`), monitor Firebase Console -> App Check **Request Metrics** (Firestore, Storage, RTDB, Cloud Functions) for **7–14 days** until verified traffic approaches target threshold and legacy version adoption falls below cutoff (then raise `versionCheck` `min_version_code` BEFORE toggling enforcement per service).

---

## 7. Rollback & Incident Plan (`Task 7`)

| Component | Rollback Procedure | Data Loss / Irreversibility Risk |
|---|---|---|
| **Cloud Functions** | Deploy previous Git commit/tag (`git checkout <pre-phase2-tag> -- functions && npm run build && firebase deploy --only functions:mslb-functions`) OR route traffic back to prior Cloud Run revision in GCP Console -> Cloud Run -> Revisions (`madrasa-app-50d6c`). | **Reversible** cleanly within minutes (newly added callables aren't called by old clients). |
| **Firestore / Storage / RTDB Rules** | Restore exact previous rules revision via **Firebase Console -> Rules -> History (1-click restore)** OR redeploy from last clean Git tag. | **Reversible instantly**; zero data deleted by rules rollback. |
| **Mobile App Release (`com.madrasatussalikat.lilbanat`)** | Pause staged Play Console rollout immediately; bump `latest_version` / promote prior release or ship OTA (`eas update`) for JS-only fixes (`runtimeVersion` policy `appVersion` isolates binary native changes). | Cannot force downgrade already-installed binaries — hence staged 5%->20%->50%->100% Play Console rollout + keeping App Check & rules backward-compatible first. |
| **Attendance Migration (`auditAndMigrateAttendance.js`)** | Query `where('migrated_from_legacy_attendance', '==', true)` and restore from pre-migration Firestore backup export (`gcloud firestore import`) or clear stamped fields via inverse script. | **Reversible** using pre-migration export (existing valid fields were never overwritten). |
| **Membership Migration (`auditAndNormalizeMemberships.js`)** | While `--prune-legacy` is **NOT** used, original `{org}:{uid}` docs remain intact; rollback can inspect/remove `{org}_{uid}` copies (`migrated_from_id` field present) or restore snapshot. | **`--prune-legacy` is IRREVERSIBLE** without Firestore backup; do NOT run until post-cutover stability is proven. |
| **Media Migration (`migrateLegacyMediaUrls.js`)** | Scrubbing Firestore `file_url` is reversible from Firestore backup (`storage_path` preserved); **HOWEVER**, clearing `firebaseStorageDownloadTokens` (`--revoke-tokens`) mints new tokens if re-enabled in Console, changing URLs permanently. | **`--revoke-tokens` breaks ALL old APKs using cached `?token=` URLs IRREVERSIBLY** — run last after minimum version enforcement! |
| **Custom Claims / MFA Policy** | Clear/revert claim via break-glass Admin CLI; delete or set `app_settings/security_policy.enforce_super_admin_mfa = false` directly in Firebase Console to restore super-admin RPC access during incident. | Immediately reversible via Firestore `app_settings/security_policy` / Admin SDK (users refresh ID token). |

---

## 8. Owner Actions Still Required

1. **Fix `firebase-admin` v14 imports in 3 CLI/migration scripts** (`manageSuperAdminClaims.js`, `auditAndNormalizeMemberships.js`, `migrateLegacyMediaUrls.js`) and re-verify `--verify` / dry-run against local emulators before running on production.
2. **Verify Founder Accounts & Mint Super-Admin Custom Claims (`OD-12`)** with email verification confirmed (`emailVerified === true`) and at least one backup recovery `super_admin`.
3. **Confirm GCP Quotas & IAM:** Check `us-central1` vCPU quota (`>= 20–40 vCPUs` recommended for `58` Cloud Functions v2 instances) and confirm `roles/iam.serviceAccountTokenCreator` + `Secret Manager Secret Accessor` on runtime SA; confirm `PRIVACY_VERIFICATION_SECRET` and `SMTP_*` (and optional WhatsApp secrets if needed) in Secret Manager.
4. **Take Pre-Cutover Firestore Backup Export** before running any migration `--apply` command.
5. **Register App Check in Firebase Console & Link Play Integrity** (Play App Signing SHA-256 + iOS App Attest).
6. **Verify Explicit Course Fees (`OD-04`) & Revoke Old Google Maps API Key (`OD-11`)** in Google Cloud Console.

---

## 9. Production Blockers

1. **`FAIL` in 3 Production Admin/Migration CLI Scripts (`firebase-admin@14.3.0`):** `manageSuperAdminClaims.js`, `auditAndNormalizeMemberships.js`, and `migrateLegacyMediaUrls.js` fail when invoked directly because `require('firebase-admin')` in v14 lacks `.apps` / `.auth()` / `.firestore()` / `.FieldValue`.
2. **Physical Hardware Play Integrity Verification (`BLOCKED`):** Emulator `google_apis` returned `IntegrityServiceException -14`; requires Play Store-signed build + Console SHA-256 registration before enabling App Check enforcement.
3. **Attendance Query Alignment on `TeacherDashboard.tsx` / `about.tsx` & Legacy APKs:** `firestore.rules` `attendance allow list` rejects queries omitting `organization_id` (affecting `TeacherDashboard.tsx` / `about.tsx` `isDefaultOrg` count queries and old `mslb-main` APKs) unless aligned prior to final rules cutover.
4. **Super-Admin Claims + `Service Account Token Creator` IAM Not Yet Applied in Production:** Must precede `firestore.rules` / `storage.rules` / Functions cutover.

---

## 10. Recommended Staged Rollout Plan

1. **Stage 0 (Pre-Deploy Engineering & Backup):** Fix modular `firebase-admin/*` imports in the 3 CLI scripts, align `TeacherDashboard.tsx`/`about.tsx` `attendance` counts if desired, export full Firestore backup snapshot, verify GCP IAM (`serviceAccountTokenCreator`) + secrets + `us-central1` CPU quota.
2. **Stage 1 (Identity & Dry-Run Audits):** Verify founder `emailVerified` + mint Super-Admin Custom Claims (`manageSuperAdminClaims.js --verify` -> `--grant --apply`); run `auditAndNormalizeMemberships.js` & `auditAndMigrateAttendance.js` in **dry-run**; resolve conflicts & apply safe membership normalization (`--apply`, NO `--prune-legacy`).
3. **Stage 2 (Backend Functions First):** Deploy Cloud Functions (`mslb-functions`) in clean functional groups, run smoke tests on `refreshMyPrivilegedClaims`, `adminManageUser`, `getRecordingPlaybackUrl`, `getProtectedMediaUrl`, and verify RTDB `user_access` synchronization.
4. **Stage 3 (Database, Storage & Firestore Rules):** Deploy `database.rules.json` -> `firestore.rules` -> `storage.rules` sequentially, monitoring Firebase Crashlytics & rules deny metrics (note: coordinate `firestore.rules` attendance tightening with client rollout).
5. **Stage 4 (Staged Mobile Release via Play Console):** Build updated Android bundle (`eas build --platform android --profile production`) -> internal test (verify Play Integrity tokens in Firebase Console App Check metrics on real device!) -> staged Play Store rollout (`5% -> 20% -> 50% -> 100%`).
6. **Stage 5 (Post-Adoption Hardening):** Enforce minimum `versionCode` in remote config (`versionCheck.ts`) -> run `auditAndMigrateAttendance.js --apply` (for reviewed records) -> run `migrateLegacyMediaUrls.js --apply` then `--revoke-tokens` -> revoke legacy Google Maps API key (`OD-11`) -> enroll MFA & enable `enforce_super_admin_mfa` (`OD-12`) -> after 7–14 days clean App Check telemetry, enable App Check enforcement per service.

---

## 11. Exact Future Deployment Commands (`NOT EXECUTED`)

> **WARNING: ALL COMMANDS BELOW ARE REFERENCE RUNBOOK COMMANDS ONLY AND WERE `NOT EXECUTED` IN THIS SESSION.**

### Stage 0 — Pre-Deployment Backup & Check (`NOT EXECUTED`)
```powershell
# [NOT EXECUTED] Export production Firestore backup before any claims/rules/migration work
gcloud config set project madrasa-app-50d6c
gcloud firestore export gs://madrasa-app-50d6c-backups/pre-phase2-cutover-$(Get-Date -Format 'yyyyMMdd-HHmm')
```

### Stage 1 — Claims Verification & Membership Audit (`NOT EXECUTED` — Requires fixing firebase-admin v14 imports in scripts first!)
```powershell
# [NOT EXECUTED] Inspect founder verification, claims, and MFA enrollment first
node functions/scripts/manageSuperAdminClaims.js --verify --email <founder-email>
node functions/scripts/manageSuperAdminClaims.js --grant --email <founder-email> --dry-run
node functions/scripts/manageSuperAdminClaims.js --grant --email <founder-email> --apply

# [NOT EXECUTED] Dry-run membership & attendance audits
node functions/scripts/auditAndNormalizeMemberships.js
node functions/scripts/auditAndMigrateAttendance.js
```

### Stage 2 — Cloud Functions Deployment (`NOT EXECUTED` — Batched to respect 20 vCPU quota)
```powershell
# [NOT EXECUTED] Build cleanly first
Set-Location functions
npm run build

# [NOT EXECUTED] Deploy Auth/User Admin/RTDB & Media groups first, then Payments/AI/Remaining
firebase deploy --project madrasa-app-50d6c --only "functions:syncUserCustomClaims,functions:refreshMyPrivilegedClaims,functions:adminManageUser,functions:adminBulkUpdateUsersStatus,functions:moderateUserAction,functions:syncMyChatRtdbAccess,functions:onUserWrittenSyncRtdb,functions:onMembershipWrittenSyncRtdb,functions:onChatWrittenSyncRtdb"
firebase deploy --project madrasa-app-50d6c --only "functions:getRecordingPlaybackUrl,functions:getProtectedMediaUrl,functions:setRecordingPublishState,functions:deleteRecordingSecurely,functions:markCourseAttendanceBatch,functions:processAccountDeletion,functions:submitSignedInDeletionRequest,functions:initiatePublicDeletionVerification,functions:verifyPublicDeletionRequest"
firebase deploy --project madrasa-app-50d6c --only functions:mslb-functions
```

### Stage 3 — Security Rules & Indexes Cutover (`NOT EXECUTED`)
```powershell
# [NOT EXECUTED] Deploy in order AFTER Cloud Functions are live
firebase deploy --project madrasa-app-50d6c --only database
firebase deploy --project madrasa-app-50d6c --only firestore:indexes
firebase deploy --project madrasa-app-50d6c --only firestore:rules
firebase deploy --project madrasa-app-50d6c --only storage
```

### Stage 4 & 5 — Mobile Build & Post-Adoption Migrations (`NOT EXECUTED`)
```powershell
# [NOT EXECUTED] Production Android AAB via EAS (internal testing first to verify Play Integrity)
Set-Location frontend
eas build --platform android --profile production

# [NOT EXECUTED] Post-client-adoption media scrub & token revocation (wait for min_version_code enforcement!)
node functions/scripts/migrateLegacyMediaUrls.js
node functions/scripts/migrateLegacyMediaUrls.js --apply
node functions/scripts/migrateLegacyMediaUrls.js --apply --revoke-tokens
```
