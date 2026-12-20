# SUFFAH — PHASE 2 ENTERPRISE SECURITY REMEDIATION REPORT
**Project:** SUFFAH — Madrasatu-s-Salikat Lil Banat (`com.madrasatussalikat.lilbanat`, Firebase Project `madrasa-app-50d6c`)  
**Repository:** `Asadxio/msdl`  
**Phase Status:** Implementation & Local Verification Complete (Zero Production Deployments Executed)  
**Prerequisite Baseline:** `SUFFAH_PHASE2_SECURITY_BASELINE_REPORT.md`

---

## Executive Summary

Phase 2 remediated the critical access-control, media-privacy, real-time authorization, multi-tenant isolation, logging, and account-deletion gaps identified during reconnaissance—strictly respecting **Section 12 Production Safety Boundaries** (no Firebase rules/Functions deployments, no production data edits, no App Check enforcement activation, no key rotations, no Git pushes, and no Play Store releases) and all **Owner Decisions (OD-01..OD-12)**.

All prior uncommitted working-tree changes (QW-02, P0-01, P0-03) remain preserved alongside Phase 2 changes.

---

## Domain-by-Domain Remediation Summary

### 1. Founder Privilege, Admin RBAC & MFA Readiness (Section 1 & OD-12)
- **What Changed:**
  - **Server Custom Claims (`functions/src/auth/customClaims.ts` NEW, exported in `functions/src/index.ts`):**
    - `syncUserCustomClaims`: Super-admin callable requiring verified email; writes `super_admin` and `role` Custom Claims, enforces last-super-admin protection, revokes refresh tokens on demotion (`revokeRefreshTokens`), and records `admin_logs`.
    - `refreshMyPrivilegedClaims`: Server-authoritative caller sync deriving claims strictly from Firestore `users/{uid}` (never accepts client-supplied roles).
  - **CLI Claim Provisioning & Break-Glass Tool (`functions/scripts/manageSuperAdminClaims.js` NEW):**
    - Dry-run-by-default Admin SDK tool supporting `--verify`, `--grant`, `--revoke`, and `--break-glass` (with immutable `admin_logs` audit entries).
  - **Cloud Functions Auth Guard (`functions/src/auth/verifyAuth.ts`, `functions/src/shared/tenantAuth.ts`):**
    - Removed hardcoded `sumraftm@gmail.com` super-admin shortcut in `verifyAuth.ts`.
    - Requires `email_verified == true` for privileged roles (`super_admin`, `admin`, `teacher`, `assistant_teacher`, `moderator`).
    - Reads Custom Claims (`token.super_admin === true && token.role === 'super_admin' && token.email_verified === true`) while still validating active non-suspended status in Firestore `users/{uid}` (`suspended`, `deactivated`, `rejected`, `deleted` blocked; optional `{ allowSuspended: true }` preserved strictly for self-deletion/privacy access).
    - Added `requireSuperAdminUser(request, { requireMfa })` inspecting `token.firebase.sign_in_second_factor` when `options.requireMfa` or `app_settings/security_policy.enforce_super_admin_mfa` is enabled.
    - Deprecated `isSuperAdminEmail` in `tenantAuth.ts`; updated `assertTenantMember` with `TenantAuthContext` so cross-tenant `super_admin` access requires verified claims or verified active Firestore `role === 'super_admin'` (never raw unverified email strings).
  - **Firestore & Storage Rules (`firestore.rules`, `storage.rules`):**
    - Removed hardcoded UIDs (`UYRU5CPF9jTf5FktUSVdRrxng7h2`, `qtdrDkqcHXSMDZpJe0YeWq1fBtJ2`) and unverified founder email bypasses.
    - Added `hasSuperAdminClaim()`, `hasVerifiedMfa()`, `hasSuperAdminClaimToken()`, and email-verified enforcement on `isVerified()`, `isSuperAdmin()`, `isFounder()`, `isOwner()`, `isAdmin()`, and `isTeacherOrAdmin()` in `firestore.rules` and `storage.rules`.
    - Optimized helper AST expansion (`isTenantOrgAccess`, `isTenantCreatorOrAdmin`, `memberOk`, `isLiveClassTeacherOrAdmin`, `canManageAudioLesson`) to resolve 1,000-expression AST overflows on `recordings`, `audio_lessons`, `live_classes`, and `chats`.
  - **Frontend RBAC (`frontend/lib/founderPolicy.ts`, `rbac.ts`, `navigationGuard.ts`, `frontend/context/AuthContext.tsx`, `frontend/app/_layout.tsx`):**
    - Removed client-side Firestore self-healing writes (`{ role: 'super_admin', founder: true }`) in `AuthContext.tsx`.
    - Exposed `customClaims`, `hasSuperAdminClaim`, `hasMfaEnrolled`, and `refreshClaims()` (calling `refreshMyPrivilegedClaims`) on `AuthContext`.
    - Enforced `hasSuperAdminAuthority()` requiring verified status + claims/server role in `navigationGuard.ts`, `rbac.ts`, and `_layout.tsx`.

### 2. Recordings & Media Privacy / Purdah Controls (Section 2 & OD-06)
- **What Changed:**
  - **Short-Lived Authorized Media Access (`functions/src/recordings/recordingAccess.ts`, `functions/src/index.ts`):**
    - Hardened `getRecordingPlaybackUrl` to verify authentication, tenant membership, enrollment/teacher/admin authorization, `is_published`, and non-deleted state, failing closed in production when V4 `getSignedUrl` signing fails instead of falling back to stored `rec.file_url` (emulator fallback restricted exclusively to Firebase Emulator runtime).
    - Added `getProtectedMediaUrl` callable covering `chat_media`, `submission`, `credential`, and `payment_proof`, issuing short-lived 15-minute V4 signed URLs.
  - **Client Purdah & Path-Only References (`frontend/lib/classRecordingCloud.ts`, `frontend/app/recordings.tsx`, `frontend/app/chat/[id].tsx`, `frontend/lib/realtimeChatService.ts`, `frontend/lib/teacherCredentials.ts`):**
    - Stopped calling `getDownloadURL` on recording upload/publish (`file_url: ''`, `storage_path` authoritative).
    - Made `resolveAuthenticatedRecordingPlaybackUrl` fail closed (only local `file://` URIs permitted without a Cloud Function response).
    - Removed `safeOpenExternal` / external `Linking` fallback in `recordings.tsx` to preserve in-app Purdah streaming controls (OD-06).
    - Added `media_path` tracking and `getProtectedMediaUrl` resolution for chat documents and teacher credentials (`chat/[id].tsx`, `realtimeChatService.ts`, `teacherCredentials.ts`, plus `media_path` in `firestore.rules` `hasValidMessageKeys`).
  - **Legacy URL Remediation Script (`functions/scripts/migrateLegacyMediaUrls.js` NEW):**
    - Dry-run-by-default script scanning legacy `?alt=media&token=` URLs, scrubbing `file_url`, and optionally revoking download tokens via `--revoke-tokens`.

### 3. Firebase Storage Security (`storage.rules`) (Section 3)
- **What Changed:**
  - Fixed `isCredentialReviewAdmin()` to `isAdmin()` only (eliminating peer-teacher read/delete access to other teachers' credentials).
  - Added `isAssignedCourseTeacher(courseId)` and tightened write/delete ownership across `/course_materials/`, `/audio_lessons/`, `/recordings/{classId}/{fileName}`, and `/organizations/{orgId}/courses/{courseId}/recordings/...` so a teacher cannot overwrite or delete another teacher's files.
  - Tightened `canReadCourseStorage`, `canReadChatMedia` (`isApprovedVerifiedUser()` + `isTenantMember(chatOrg)`), `/organizations/{orgId}/library/`, `/organizations/{orgId}/status_updates/`, and `/teacher_credentials/` (`isVerified()`).

### 4. Realtime Database Security & Synchronous Revocation (`database.rules.json`, `functions/src/notifications/rtdbAccessSync.ts`) (Section 4)
- **What Changed:**
  - `database.rules.json`: Added `root.child('user_access').child(auth.uid).child('approved').val() === true` and matching tenant org verification (`user_access/{uid}/org === chat_access/{chatId}/organization_id`) across `chat_access`, `typing`, `messages` (including `read_by`, `status`, `deleted_for`, `reactions`), and `conversations`.
  - `rtdbAccessSync.ts` & `index.ts`:
    - Added `syncUserChatsRtdbParticipation` to strip or restore `chat_access/*/participants/{uid}` and force offline presence when suspended.
    - Added `onMembershipWrittenSyncRtdb` Firestore trigger on `organization_memberships/{membershipId}`.
    - Hardened `syncMyChatRtdbAccess` callable to verify `assertTenantMember` before granting `user_access/{uid}/approved = true`.

### 5. Multi-Tenant Organization Isolation & Canonical Memberships (Section 5 & OD-04)
- **What Changed:**
  - Replaced display-name `.includes()` substring teacher matching with strict UID / `user_uid` / `teacher_id` / explicit ID assignment checks in `frontend/context/DataContext.tsx`, `frontend/lib/enrollments.ts`, `frontend/components/teacher/TeacherDashboard.tsx`, `frontend/app/(tabs)/attendance.tsx`, `frontend/app/live-class/index.tsx`, and `frontend/app/course/[id].tsx`. `filterTeacherAssignedCourses` returns `[]` cleanly when no teacher/UID is present.
  - Fixed `firestore.rules` `verifiedUserHasOrgAccess` (`L193` originally, now `memberOk`-backed) so staff roles require explicit membership or explicit `u.organization_id == org` rather than inheriting `'mslb-main'` when blank; required explicit `organization_id` on `courses` create.
  - Enforced `assertTenantMember` on `courseOrg` in `functions/src/payments/createRazorpayOrder.ts`, preventing non-MSLB organizations from inheriting `STANDARD_COURSE_FEES` or `app_settings/platform.fees_amount` defaults (while preserving existing `mslb-main` fees per OD-04); isolated `enrollStudent` defaults in `DataContext.tsx`.
  - Unified new membership writes in `functions/src/organizations/organizationService.ts` to canonical `${orgId}_${uid}` and created `functions/scripts/auditAndNormalizeMemberships.js` (dry-run default) to audit/normalize legacy `{org}:{uid}` documents without data loss.

### 6. Firebase App Check Readiness (Section 6)
- **What Changed:**
  - Created `frontend/lib/appCheck.ts` and wired `initializeSuffahAppCheck(app)` in `frontend/lib/firebase.ts`.
  - Supports Web ReCaptchaV3 and `@react-native-firebase/app-check` (Play Integrity on Android / App Attest on iOS when installed); `__DEV__` debug token is accepted only from `EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN` environment variable and never hardcoded or committed.
  - Kept `enforcedInBackend: false` until Firebase Console registration, native plugin installation, and monitoring are completed.

### 7. Unused Google Maps Dependency & API Key Removal (Section 7 & OD-11)
- **What Changed:**
  - Confirmed zero runtime imports of `react-native-maps` (`masjidFinderService.ts` uses OpenStreetMap Nominatim/Overpass).
  - Uninstalled `react-native-maps` from `frontend/package.json` and `frontend/package-lock.json` (`npm uninstall react-native-maps --offline --no-audit --no-fund`).
  - Removed embedded Google Maps API key (`AIzaSy... [REDACTED]`), `googleMaps` config block, and `com.google.android.geo.API_KEY` metadata from `frontend/app.json` and `frontend/android/app/src/main/AndroidManifest.xml`.

### 8. Centralized PII & Secret Log Redaction (Section 8)
- **What Changed:**
  - Created `frontend/lib/logSanitizer.ts` (and `frontend/lib/logSanitizer.test.ts`) to redact emails, phone numbers, JWT/bearer tokens, API keys, signed/download URL tokens, payment references, and mask UIDs in production builds.
  - Updated `frontend/lib/logger.ts`, `frontend/lib/startup.ts`, `frontend/lib/firestoreDebug.ts`, `frontend/lib/telemetry.ts`, `frontend/lib/crashlytics.ts`, and `frontend/app/auth/pending.tsx`; wired `installProductionLogGuard()` in `frontend/app/_layout.tsx` and stopped persisting `user_email` into `telemetry_errors`.

### 9. Cloud Functions Payments, Agora, AI & Account Deletion (Sections 9 & 10)
- **What Changed:**
  - Verified existing Razorpay HMAC (`crypto.timingSafeEqual`), replay protection, server-side Agora credentials/tenant checks, and AI Gateway limits remain intact.
  - Removed deprecated client export `submitPaymentReference` from `frontend/lib/razorpayFunctions.ts` while retaining the server tombstone (`functions/src/payments/submitPaymentReference.ts`) so legacy APK callers receive an explicit discontinuation error and deployment inventory contracts (`phase74_1`) stay valid.
  - Fixed `functions/src/config/admin.ts` (`getDatabaseWithUrl(resolvedDatabaseUrl, defaultApp)`) resolving the baseline `Can't determine Firebase Database URL` failure when default app lacks `databaseURL`.
  - Hardened `functions/src/privacy/processAccountDeletion.ts`: permitted `{ allowSuspended: true }` for authenticated self-deletion requests, enforced recent `authTimeSeconds` (15-minute window) for direct self-deletion, protected against deleting the last `super_admin`, expanded Storage cleanup prefixes (`teacher_credentials/`, org-partitioned `status_updates/`, `feature_suggestions/`, `payment_proofs/`), added atomic `organization_memberships` deletion, and purged RTDB `user_access/{uid}`, `status/{uid}`, and `chat_access/*/participants/{uid}`.
  - Added clean `process.exit(0)` termination handlers to `functions/tests/processAccountDeletion_security.test.js` and `functions/tests/account_deletion_lifecycle.test.js` so gRPC/Firebase listeners do not hang Node processes on exit.

---

## Remaining Known Limitations (Not Hidden)

1. **`firestore.rules` `users/{uid}` `allow update` AST Complexity:** On `RBAC-04` (Org A Admin attempting disallowed self-escalation `{ role: 'super_admin' }`), `users/{uid}` `allow update` still triggers an emulator `maximum of 1000 expressions` evaluation error (which fails closed / denies, so `RBAC-04` passes). Splitting `users/{uid}` update validation paths further is recommended prior to P2/P3 UI expansion.
2. **Pre-existing Legacy Test Suite Divergences (Intentionally Not Weakened):**
   - `phase53_1_emulator_suite.test.js` (`RULE-05`: Tenant A Admin deleting a `courses` doc directly in Firestore): Intentionally denied by Phase 74 (`allow delete: if false` in favor of `deleteCourse` Cloud Function); 24/25 pass.
   - `phase61_functional_truth.test.js` (47/54 pass): Remaining 7 failures reflect legacy test fixture omissions or superseded security rules (`FT61-04` attendance `list` missing `organization_id` constraint; `FT61-13`/`15`/`41` fixture docs omitting `organization_id` while attaching to `darul-ilm` `course_a1`; `FT61-26` quiz doc missing required `question`/`options`/`correct_answer` fields; `FT61-42`/`43` direct client certificate create intentionally blocked in favor of server-only `generateCertificate`). All 1,000-expression AST errors introduced earlier on `live_classes`, `audio_lessons`, `notifications`, and `chats` in `phase61` are eliminated.
   - `account_deletion_lifecycle.test.js`: Tests 1–10 pass (real Auth & Firestore emulators), then Test 11 fails due to pre-existing fixture drift (L335 hashes `'testsalt:123456'` with plain SHA-256 whereas `publicVerification.ts` uses keyed HMAC-SHA256 with `PRIVACY_VERIFICATION_SECRET`).
3. **App Check Production Enforcement:** Client scaffold is ready; native enforcement requires owner installation of `@react-native-firebase/app-check`, Play Integrity / App Attest Console registration, and telemetry monitoring first (`SUFFAH_PHASE2_OWNER_ACTION_REQUIRED.md`).

---

## Rollback Instructions

1. All Phase 2 changes live exclusively in the local Git working tree (zero remote pushes or Firebase deployments executed).
2. Inspect individual file diffs before reverting any module:
   `git diff -- <path>`
3. To revert a specific file without disturbing other workstreams (QW-02, P0-01, P0-03), restore only that file or inspect patch hunks selectively (`git checkout -p -- <path>`). Never run bulk `git reset --hard` or `git clean`.
4. If Cloud Functions build artifacts (`functions/lib/`) need refreshing after reverting any `functions/src/` file, run `npm --prefix functions run build`.
