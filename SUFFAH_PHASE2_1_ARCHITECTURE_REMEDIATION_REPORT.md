# SUFFAH — PHASE 2.1 ARCHITECTURE REMEDIATION REPORT

**Product:** SUFFAH (`Madrasatu-s-Salikat Lil Banat`, Android Package: `com.madrasatussalikat.lilbanat`)  
**Repository:** `Asadxio/msdl`  
**Firebase Project:** `madrasa-app-50d6c`  
**Stack:** Expo SDK `~54.0.35`, React Native `0.81.5`, Firebase JS SDK v12 (`^12.15.0`), Firebase Cloud Functions v2 (`Node 22`)  
**Safety Confirmation:** **Zero** production deployments, **zero** production Firebase/Firestore/RTDB edits, **zero** production migrations executed, **zero** Git pushes, **zero** Play Store/App Store releases, existing uncommitted user changes preserved, and existing `firestore.rules` user protections preserved.

---

## Task Classification Summary

| Task | Verdict | Summary |
|---|---|---|
| **Task 1 — Admin User-Management Cloud Functions** | **PASS** | Implemented `adminManageUser`, `adminBulkUpdateUsersStatus`, and `moderateUserAction` (`functions/src/users/manageUserAdmin.ts`), migrated primary admin/moderation frontend callers, preserved `firestore.rules` protections and student self-profile updates, and verified **18/18** assertions on real Firebase Auth + Firestore Emulators (`manageUserAdmin_security.test.js`). *(Remaining follow-up: deploy Functions before optionally simplifying client-admin branches in `firestore.rules` later.)* |
| **Task 2 — Legacy Attendance Migration Script** | **PASS** | Created deterministic, dry-run-by-default `functions/scripts/auditAndMigrateAttendance.js` (zero guessing on conflicting/missing signals, never overwrites valid existing fields, idempotent `--apply`) and verified **3/3** emulator tests (`auditAndMigrateAttendance.test.js`: `MIG-01..03`). *(Production data migration NOT executed per strict safety rules.)* |
| **Task 3 — Native App Check Verification** | **PARTIAL PASS** | Built updated Android debug APK (`GRADLE_EXIT=0`, release APK/AAB SHA-256 unchanged), verified `:react-native-firebase_app-check@26.4.0` autolinking and Play Integrity provider initialization on `suffah_p0_03_test` (`google_apis` Android 14 x86_64 emulator: `[DEFAULT]/playIntegrity/null`, single Firebase `[DEFAULT]` init, no hardcoded debug token), and observed JS SDK `CustomProvider` delegating `getToken` to native provider. Hardware Play Integrity token issuance itself returned `IntegrityServiceException -14` (*The Play Store needs to be updated*) on the uncertified `google_apis` emulator image — real hardware Play Integrity verdict issuance remains **BLOCKED** pending Play-certified device + Firebase Console SHA-256 registration. |
| **Task 4 — Signed Media URL & HLS Review** | **PASS** | Completed architecture, playback-buffering, security, and cost evaluation comparing 5-min vs 15-min V4 signed URLs and chunked encrypted HLS for long Purdah recordings, with a non-breaking migration plan that preserves all existing recordings. No unapproved media architecture rewrite performed. |
| **Task 5 — Full Regression** | **PASS** | Frontend `tsc` (`0`), targeted ESLint (`0` errors), Expo public config (`0`), full Jest (**91/91 suites, 805/805 tests**), Functions `build` (`0`), Functions `lint` (`0`), and **12/12** Firebase Emulator & Cloud Functions contract suites exited `0` (`OVERALL_EMU_EXIT=0`). |

---

## 1. Findings & Root Causes

1. **Direct Client Admin Writes & `users/{uid}` Rules Complexity (`Task 1`):**
   - Previously, `frontend/app/admin/users.tsx`, `frontend/lib/adminOps.ts`, `frontend/lib/moderation.ts`, and `frontend/lib/moderationOps.ts` mutated `users/{uid}` status, roles, approvals, and moderation fields directly from the client SDK, forcing `firestore.rules` `users/{uid} allow update` to validate a 33-key admin schema alongside 4 student self-update branches (driving the 1,000-expression rejection diagnostic identified in Phase 2).
   - Moving these operations to authenticated Admin SDK Cloud Functions centralizes role hierarchy, Custom Claims synchronization, refresh token revocation on suspension/demotion, membership sync (`organization_memberships/{org}_{uid}`), `public_profiles` sync, and PII-free audit logging on the server while keeping `firestore.rules` defenses intact during staged rollout.
2. **Legacy Attendance Records Missing `organization_id` / `course_id` (`Task 2`):**
   - Under tightened `attendance` `allow list` rules (requiring explicit `organization_id` and `course_id` or `marked_by_uid`), historical `mslb-main` attendance documents written without `organization_id` or `course_id` need deterministic audit/backfill without blindly guessing course ownership when a student belongs to multiple courses or when cross-org references conflict.
3. **Native App Check Linking vs Emulator Play Integrity Attestation (`Task 3`):**
   - Mocked Jest tests only validate the JS `CustomProvider` delegation logic. Real Android builds must prove native TurboModule compilation, `ReactNativeFirebaseAppCheck` autolinking, single `[DEFAULT]` `FirebaseApp` boot initialization, absence of hardcoded debug tokens, and runtime delegation from `@firebase/app-check` `CustomProvider` into `RNFBAppCheck`.
   - On an API 34 `google_apis` x86_64 emulator image (no certified Google Play Store binary or Play App Signing distribution), Play Integrity natively initializes cleanly (`[DEFAULT]/playIntegrity/null`) and fails softly with `IntegrityServiceException -14` when backend App Check enforcement is disabled (`enforcedInBackend: false`).
4. **Short-Lived Audio Playback & 5-Min vs 15-Min V4 URLs (`Task 4`):**
   - Inspection of [recordings.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/recordings.tsx#L476-L499) and [classRecordingCloud.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/classRecordingCloud.ts#L352-L371) shows `resolveAuthenticatedRecordingPlaybackUrl` returns only `data.url` (discarding `expiresAtMs`), and `Audio.Sound.createAsync({ uri: playUri })` starts playback with a single static URL without mid-stream URL refresh/re-seek logic. Because ExoPlayer streams long `.m4a` lectures (up to 200 MB per [storage.rules](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/storage.rules#L117)) incrementally via HTTP `Range` requests, simply cutting V4 TTL to 5 minutes would break seek/resume mid-lecture with HTTP `403` once elapsed time passes 5 minutes.

---

## 2. Files Changed

| File | Change Type | Purpose |
|---|---|---|
| [manageUserAdmin.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/src/users/manageUserAdmin.ts) | Created | Implements `adminManageUser`, `adminBulkUpdateUsersStatus`, and `moderateUserAction` (plus testable `execute*` helpers) with strict auth, claim/email/tenant verification, escalation prevention, PII-free `admin_logs`, `role_transition_audit_logs`, `moderation_actions`, membership sync, and token revocation. |
| [index.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/src/index.ts#L107-L112) | Modified | Exports `adminManageUser`, `adminBulkUpdateUsersStatus`, and `moderateUserAction`. |
| [adminOps.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/adminOps.ts) | Modified | Routes `updateUserRoleSecure` and `bulkUpdateUserStatus` through `httpsCallable(functions, 'adminManageUser' | 'adminBulkUpdateUsersStatus')` instead of direct `users/{uid}` Firestore writes. |
| [moderation.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/moderation.ts) | Modified | Routes `applyModerationAction` through `httpsCallable(functions, 'moderateUserAction')`. |
| [moderationOps.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/moderationOps.ts) | Modified | Routes `applyModerationDecision` through `httpsCallable(functions, 'moderateUserAction')` (preserving `reportId` & `severity` report updates server-side). |
| [users.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/admin/users.tsx#L207-L240) | Modified | Routes `updateUser()` through `httpsCallable(functions, 'adminManageUser')` while preserving existing teacher profile creation flow (`teachers/{uid}`), course bulk-enroll, and UI filters. |
| [manageUserAdmin_security.test.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/tests/manageUserAdmin_security.test.js) | Created | 18-case real Auth + Firestore Emulator integration suite covering authorized & unauthorized admin, super-admin, MFA, bulk, moderator, self-escalation, cross-org, and student self-profile update scenarios. |
| [auditAndMigrateAttendance.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/auditAndMigrateAttendance.js) | Created | Non-destructive, idempotent dry-run/apply legacy attendance audit & migration script (using modular `firebase-admin/app` + `firebase-admin/firestore` imports). |
| [auditAndMigrateAttendance.test.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/tests/auditAndMigrateAttendance.test.js) | Created | 3-scenario real Firestore Emulator test suite validating dry-run accuracy, conflict preservation, non-overwriting of existing valid values, `--apply`, and re-run idempotency. |

*(Preserved prior Phase 2 files intact: `firestore.rules`, `frontend/app.json`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/lib/appCheck.ts`, `frontend/lib/phase2_security_hardening.test.ts`, `frontend/lib/teacherAcademics.ts`, `frontend/app/(tabs)/attendance.tsx`.)*

---

## 3. Security Changes (`Task 1`)

- **Caller & Verified Identity Checks:** `adminManageUser` and `adminBulkUpdateUsersStatus` require `requireAdminUser()` (blocking unauthenticated, unverified email, suspended, deactivated, deleted callers and downgrading unverified staff); `moderateUserAction` requires `requireAuthenticatedUser()` + active `moderator` / `admin` / `super_admin` tenant role with verified email.
- **Tenant Membership & Scope Isolation:** Every callable invokes `assertTenantMember(..., targetOrgId, allowedRoles, authContext)` verifying organization operational status and active membership. Non-`super_admin` admins cannot target users in another organization or reassign an already-stamped user across organizations.
- **Privilege Escalation & Self-Escalation Defenses:**
  - `founder` field writes are unconditionally rejected (`permission-denied`).
  - Only verified `super_admin` (and MFA-verified when `app_settings/security_policy.enforce_super_admin_mfa === true`) may assign `admin`/`super_admin`, modify existing `admin`/`super_admin`/`founder` users, or override bulk status on admins/founders.
  - Self-role modification and self-status mutation are rejected (`permission-denied`), and last active `super_admin` demotion is blocked.
  - Moderators cannot target staff (`moderator`, `admin`, `super_admin`) or execute `suspend_user` / `permanent_ban` / `permanent_suspension`; admins cannot moderate other admins or super-admins.
- **Server-Side Validation & Sync:** Strict whitelisting of payload keys, status/role/action enums, `name` (`1..120` chars), `teacher_id` (`<= 40`), `photo_url` (`""` or `https://...`), and `durationMinutes` (`0..525600`). Atomically updates `users`, `public_profiles`, `organization_memberships`, syncs Firebase Auth Custom Claims & revokes refresh tokens upon suspension/ban/privilege change, and logs PII-free entries in `admin_logs`, `role_transition_audit_logs`, and `moderation_actions`.
- **Defense in Depth Preserved:** Existing `firestore.rules` user protections were **not removed or weakened**, and legitimate student self-profile updates (`avatar`, etc.) were re-verified as **PASS** (`MUA-18`) against `firestore.rules`.

---

## 4. Migration Dry-Run Design & Emulator Results (`Task 2`)

- Script: [auditAndMigrateAttendance.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/auditAndMigrateAttendance.js) (Dry-run by default; `--apply` required to write; **not executed against production**).
- **Safe Non-Guessing Rules:**
  - Never overwrites valid existing `organization_id` or `course_id`.
  - Flags invalid `organization_id` (`!orgIds.has(rawOrg)`), invalid `course_id` (`!coursesMap.has(rawCourse)`), and cross-org course mismatches (`course.explicitOrg !== rawOrg`) with redacted ID-only examples (no student email/phone).
  - Derives missing `course_id` **only** via an existing valid `live_classes/{live_class_id}.course_id` reference matching the org; records missing `course_id` without a live class remain **unmappable** (never guessed).
  - Derives missing `organization_id` **only** when non-empty explicit signals from `courses`, `enrollments`, `live_classes`, and `users` agree on **exactly one** valid organization ID; conflicting or absent signals are recorded under `unmappableCount`.
- **Verified Emulator Results (`auditAndMigrateAttendance.test.js` — 3/3 PASS):**
  - `MIG-01` (Dry-run on 7 seeded records incl. `mslb-main`, live-class-backed, conflicting cross-org, missing-course-only, and invalid refs): reported `totalScanned: 7`, `alreadyValid: 1`, `missingOrganizationId: 4`, `missingCourseId: 2`, `invalidOrganizationRefs: 1`, `invalidCourseRefs: 1`, `wouldMigrateCount: 2`, `safelyMigratedCount: 0`, `unmappableCount: 4`, with **0 Firestore writes**.
  - `MIG-02` (Apply): migrated only the 2 deterministic records cleanly (`safelyMigratedCount: 2`), stamped `migrated_from_legacy_attendance: true`, left valid/conflicting/invalid docs untouched.
  - `MIG-03` (Idempotent re-run): reported `alreadyValid: 3`, `wouldMigrateCount: 0`, `safelyMigratedCount: 0`, `unmappableCount: 4`.

---

## 5. Native App Check Build & Verification (`Task 3`)

### Build Verification
- **Command:** `.\gradlew.bat --no-daemon assembleDebug -PreactNativeArchitectures=x86_64` using JDK 17 (`jdk-17.0.21.103-hotspot`) and `D:\android_tmp` caches/temp.
- **Result:** **PASS (`GRADLE_EXIT=0`, 760 tasks, `6m 5s`)**
  - Linked module: `:react-native-firebase_app-check` v`26.4.0` (Firebase BoM `34.18.0`, package `io.invertase.firebase.appcheck`) autolinked cleanly via React Native / Expo Autolinking (`INTROSPECT_EXIT=0`).
  - Fresh debug APK: `frontend/android/app/build/outputs/apk/debug/app-debug.apk` (`263,720,105` bytes, `12/16/2026 01:47:06`, SHA-256 `3F0D210F415D7377E6EF888AC7B9D486437B6078071356861654E94E3D82B771`).
  - Protected release artifacts verified **UNTOUCHED**:
    - `app-release.apk` (`219,365,302` bytes, SHA-256 `8689C7BD94AF64CC4D350C3CA78C2F4C3B20AD434E11504EBF8006D22AE1506E`)
    - `app-release.aab` (`122,290,547` bytes, SHA-256 `4625F9E9A31E5BC8BE41A1956E0E0E84EA1443443BB5F812B035C9D5E9EA6AAB`)

### Mocked Jest vs Real Native Emulator Verification

| Check | Verification Layer | Observed Evidence | Status |
|---|---|---|---|
| **Native module linking** | Gradle build + Android 14 emulator (`emulator-5554`) | `D/RNFBAppCheck(3434): isAppCheckCollectionEnabled via RNFBMeta: true`; `INSTALL_EXIT=0`, `pidof = 3434` running without crashes. | **Verified Natively** |
| **No duplicate Firebase init** | Android 14 emulator logcat | `FirebaseInitProvider(3434): FirebaseApp initialization successful` + `D/ReactNativeFirebaseApp(3434): received application context.` once; zero duplicate-app exceptions. | **Verified Natively** |
| **Play Integrity provider init & no hardcoded debug token** | Android 14 emulator logcat | `D/RNFBAppCheck(3434): configureProvider - appName/providerName/debugToken: [DEFAULT]/playIntegrity/null`. | **Verified Natively** |
| **JS SDK `CustomProvider` -> native delegation** | Both Jest (`phase2_security_hardening.test.ts`) **and** Emulator logcat | Jest verifies exact init ordering + JWT `exp` decoding + `provider-not-ready` retry. Live emulator logcat confirms JS triggered native `getToken`: `D/RNFBAppCheck(3434): getToken appName/forceRefresh: [DEFAULT]/false` -> `Provider::getToken - delegating to native provider`. | **Delegation Verified Natively; Payload Tested via Jest** |
| **End-to-end Play Integrity token issuance & auto-refresh** | Emulator `suffah_p0_03_test` (`google_apis` API 34, non-Play-Store build) | `E/RNFBAppCheck(3434): RNFB: Unknown error while fetching AppCheck token com.google.android.play.core.integrity.IntegrityServiceException: -14: Integrity API error (-14): The Play Store needs to be updated.` App continues cleanly with backend enforcement OFF (`enforcedInBackend: false`). | **BLOCKED on Physical Play Store Device + Console Registration** |

---

## 6. Signed Media URL & HLS Architectural Review (`Task 4`)

Reviewed against [recordingAccess.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/src/recordings/recordingAccess.ts#L58-L480), [classRecordingCloud.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/classRecordingCloud.ts#L180-L410), [recordings.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/recordings.tsx#L455-L525), and [storage.rules](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/storage.rules#L114-L119):

### A. Reducing Signed URL TTL from 15 Minutes to 5 Minutes
- **Current State:** `mintShortLivedSignedReadUrl` (`recordingAccess.ts:88`) issues a 15-minute GCS V4 signed URL (`expiresAtMs = Date.now() + 15 * 60 * 1000`). On the client (`classRecordingCloud.ts:352-371`), `resolveAuthenticatedRecordingPlaybackUrl()` discards `expiresAtMs` and returns only the URL string to `Audio.Sound.createAsync({ uri: playUri })` without expiry tracking or mid-session URL renewal.
- **Practicality Assessment (WITHOUT client refresh changes):** **NOT practical right now** for Dars recordings (often 30–90 minutes, up to 200 MB `.m4a` allowed by `storage.rules:117`). ExoPlayer (`expo-av`) reads progressive audio via HTTP `Range` requests rather than buffering an entire large `.m4a` file immediately; pausing for >5 minutes, slow-network streaming past minute 5, or seeking forward/backward via `handleSeekByRatio` triggers new HTTP `Range` fetches that will fail with **HTTP 403** once the 5-minute signature expires.
- **Safe Threshold:**
  - Keep **15 minutes** for long-form lecture streaming until the mobile player tracks `expiresAtMs` and transparently refreshes expired signed URLs (`getRecordingPlaybackUrl` -> reload at saved `positionMillis`), OR keeps downloaded offline playback sandboxed via `offlineAudioCache.ts`.
  - **Chat attachments / payment proofs / credentials (`getProtectedMediaUrl`):** Single-fetch downloads (images/PDFs <= 20 MB) finish in seconds, so shortening TTL from 15 minutes to **5 minutes** for `getProtectedMediaUrl` *only* is immediately practical in a follow-up with negligible UX risk (separate from recordings).

### B. Chunked Encrypted HLS Suitability for Long Purdah-Sensitive Recordings
- **Why HLS fits strict Purdah audio control better than monolithic `.m4a` V4 URLs:**
  - Splitting a lecture into short **6–10 second encrypted MPEG-TS/fMP4 segments** (`AES-128` or `SAMPLE-AES` + `.m3u8` playlist) limits any compromised segment/key or short-lived URL (`60–120s` per key fetch) to seconds rather than exposing an entire downloadable `.m4a` file once a V4 signed URL leaks.
  - Because each `.ts` / `.m4s` segment is typically **< 200 KB–1 MB**, an authenticated Cloud Function / Cloud Run endpoint **can** safely authorize AES decryption key requests (tiny 16-byte response — instant enrollment/suspension revocation within one segment window!) while segments themselves stream from GCS/CDN.
- **Cost, Encoding & Operational Complexity Tradeoffs:**
  - **Encoding pipeline:** Requires an async Cloud Run / Transcoder API / FFmpeg worker triggered on upload (`organizations/{orgId}/courses/{courseId}/recordings/...`) converting uploaded `.m4a`/`.aac`/`.webm` blobs into segmented HLS + storing encryption keys in Secret Manager / Firestore-protected KMS store. Adds Transcoder/Cloud Run compute cost per minute ingested and `ffmpeg`/Transcoder failure-retry queue complexity.
  - **Storage & operations:** Multiplies GCS object count ~100x–500x per lecture (1 `.m4a` -> hundreds of `.ts` chunks + `.m3u8`), increases GCS Class A write & Class B read request operations per listen (plus deletion cleanup must delete whole prefix trees rather than 1 file in `deleteRecordingSecurely`), and impacts `offlineAudioCache.ts` (offline download currently saves one `.m4a` file via `FileSystem`, whereas offline HLS requires custom local HTTP/file playlist rewriting or dual artifact retention).
  - **Recommendation:** Do **not** migrate to HLS immediately while stabilizing Phase 2. Keep current app-sandboxed `.m4a` + V4 signed URLs (adding client-side `expiresAtMs` renewal before lowering recording TTL to 5 min), and revisit HLS AES-128 key-gating as an explicit Phase 3 media security enhancement if post-unpublish mid-playback revocation becomes a hard institutional requirement.

### C. Non-Breaking Migration Path Preserving Existing Recordings
1. Keep `recordings/{id}` schema supporting `storage_path` (monolithic `.m4a` fallback) alongside optional future `hls_manifest_path` + `delivery_mode: 'signed_m4a' | 'hls_v1'`.
2. Deploy background backfill transcode worker writing `hls_manifest_path` **only after** new `.m4a` -> HLS files verify cleanly, **never deleting original `storage_path`** until all active APK versions support HLS playback.
3. Have `getRecordingPlaybackUrl` inspect client `appVersion` / `supportedModes` and return HLS manifest/key URLs for updated clients while serving existing `mintShortLivedSignedReadUrl(storagePath)` for legacy records/clients until retirement.

---

## 7. Complete Regression Results (`Task 5`)

All checks below ran cleanly after the final edit to all source, script, and test files:

### Frontend Checks (`task-112408`)
- `npx tsc --noEmit`: **PASS** (`FE_TSC_EXIT=0`)
- Targeted ESLint (`appCheck.ts`, `phase2_security_hardening.test.ts`, `teacherAcademics.ts`, `adminOps.ts`, `moderation.ts`, `moderationOps.ts`, `app/(tabs)/attendance.tsx`, `app/admin/users.tsx`): **PASS** (`FE_ESLINT_EXIT=0`, `0 errors`, `19 warnings`)
- `npx expo config --type public`: **PASS** (`FE_EXPO_EXIT=0`)
- `npx jest --silent`: **PASS** — **91/91 suites passed, 805/805 tests passed, 0 failed, 0 skipped**

### Cloud Functions Build, Lint & Real Firebase Emulator Suites (`task-112435`)
- `npm run build` (`tsc`): **PASS** (`FN_BUILD_EXIT=0`)
- `npm run lint -- --quiet`: **PASS** (`FN_LINT_EXIT=0`)
- `firebase-tools emulators:exec --project madrasa-app-50d6c --only auth,firestore,database,storage`: **PASS (`OVERALL_EMU_EXIT=0`)**
  1. `tests/phase2_enterprise_security.test.js`: **PASS** — `19 PASSED | 0 FAILED` (`EXIT=0`) *(RBAC-01..05, ATT-LIST-01..06, RTDB-SUSP-01, Storage/Media/Auth/Migration checks; note RBAC-04/05 allowed writes PASS with 0 warnings and denied writes fail-closed with existing L1542 1,000-expression rejection diagnostic)*
  2. `tests/phase53_1_emulator_suite.test.js`: **PASS** — `25 PASSED | 0 FAILED` (`EXIT=0`)
  3. `tests/phase61_functional_truth.test.js`: **PASS** — `54 PASSED, 0 FAILED (TOTAL 54)` (`EXIT=0`)
  4. `tests/phase_master_p1_emulator_security.test.js`: **PASS** — `17 PASSED | 0 FAILED` (`EXIT=0`)
  5. `tests/phase_master_p2_rtdb_emulator.test.js`: **PASS** — `4 PASSED | 0 FAILED` (`EXIT=0`)
  6. `tests/phase79_recordings_real_emulator.test.js`: **PASS** — `33 PASSED | 0 FAILED` (`EXIT=0`)
  7. `tests/account_deletion_lifecycle.test.js`: **PASS** — `24/24 ASSERTIONS PASSED` (`EXIT=0`) *(real Auth + Firestore emulators + `MockStorageBucket` fault harness)*
  8. `tests/processAccountDeletion_security.test.js`: **PASS** — `Guard 1..6` all `[PASS]` (`EXIT=0`)
  9. `tests/public_account_deletion_verification.test.js`: **PASS** — `5/5 PASSED` (`EXIT=0`)
  10. `tests/manageUserAdmin_security.test.js`: **PASS** — `18/18 PASSED` (`EXIT=0`) *(MUA-01..18 covering new Admin/Moderation Cloud Functions + preserved student self-profile update)*
  11. `tests/auditAndMigrateAttendance.test.js`: **PASS** — `3/3 PASSED` (`EXIT=0`) *(MIG-01..03 dry-run, deterministic apply, and re-run idempotency)*
  12. `tests/phase74_1_cloud_functions_deployment_verification.test.js`: **PASS** — `7 PASSED | 0 FAILED` (`EXIT=0`)

---

## 8. Remaining Owner Actions

1. **Mint Custom Claims & Verify Founder Emails (`OD-12`) BEFORE Rules Deploy:** Run `manageSuperAdminClaims.js --verify` and `--grant --apply` for every super-admin/founder UID.
2. **Enroll MFA on Super-Admin Accounts Before Enabling Policy Flag (`OD-12`):** Enable MFA in Firebase Console, verify sign-in, then set `app_settings/security_policy.enforce_super_admin_mfa = true`.
3. **Register & Test App Check on Physical Certified Device (`Section 6`):** Build release/internal test binary with Play App Signing SHA-256 registered in Firebase Console -> App Check (Play Integrity Android, App Attest iOS), verify real token issuance in Console metrics for 7–14 days, and keep enforcement disabled until legacy binaries age out.
4. **Confirm Cloud Functions Runtime SA `roles/iam.serviceAccountTokenCreator`:** Required before `getRecordingPlaybackUrl` / `getProtectedMediaUrl` run in production.
5. **Run Dry-Run Data Audits Before Apply:** Run `auditAndNormalizeMemberships.js`, `auditAndMigrateAttendance.js`, and `migrateLegacyMediaUrls.js` in dry-run against staging/production backup snapshots, review `unmappable` / `conflictsDetected` examples manually, and run `--apply` only when approved (keeping `--revoke-tokens` deferred until updated mobile app adoption).
6. **Revoke / Restrict Old Google Maps API Key (`OD-11`) & Verify Non-MSLB Course Fees (`OD-04`).**

---

## 9. Remaining Production Blockers

1. **Cloud Functions Cutover Dependency:** Updated frontend screens (`admin/users.tsx`, `adminOps.ts`, `moderation.ts`, `moderationOps.ts`) now call `adminManageUser`, `adminBulkUpdateUsersStatus`, and `moderateUserAction` — therefore updated **Cloud Functions must be deployed BEFORE releasing any new mobile binary**, and existing `firestore.rules` remain in place for older clients until adoption completes.
2. **Physical-Device Play Integrity Attestation Pending:** Emulator `google_apis` returned `IntegrityServiceException -14` (outdated/uncertified Play Store); real token issuance requires Play-certified hardware + Console SHA-256 registration.
3. **Super-Admin Claims & IAM Role Pre-Checks:** `manageSuperAdminClaims.js --grant` and `roles/iam.serviceAccountTokenCreator` must be confirmed in `madrasa-app-50d6c` prior to deploying tightened rules/functions.
4. **Client-Side Signed URL Expiry Renewal Not Yet Implemented (If 5-Min Recording TTL Is Desired):** Keep recording V4 URL TTL at 15 minutes until client player auto-refreshes before `expiresAtMs`.
