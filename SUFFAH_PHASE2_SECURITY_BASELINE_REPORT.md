# SUFFAH — PHASE 2 SECURITY BASELINE REPORT
**Project:** SUFFAH — Madrasatu-s-Salikat Lil Banat (`com.madrasatussalikat.lilbanat`, Firebase Project `madrasa-app-50d6c`)  
**Repository / Branch at Reconnaissance:** `Asadxio/msdl` on `main` (`02e958c`), with preserved P0-01/QW-02/P0-03 local working tree modifications.  
**Report Purpose:** Authoritative pre-remediation security baseline captured during Section 0 reconnaissance before applying any Phase 2 code or rule changes.  

---

## 1. Baseline Tooling & Automated Verification Snapshot

| Check | Scope | Result | Notes / Evidence |
| :--- | :--- | :--- | :--- |
| Functions TypeScript (`npm run build`) | `functions/src/**/*.ts` | **PASS** (exit 0) | Clean compilation prior to Phase 2 edits |
| Functions ESLint (`npm run lint`) | `functions/src` + `tests` + `scripts` | **PASS** (0 errors, 14,513 warnings) | Exit 0 |
| Frontend TypeScript (`npx tsc --noEmit`) | `frontend/` | **PASS** (exit 0) | Clean prior to Phase 2 edits |
| Frontend Jest (`npx jest`) | Complete frontend unit/integration suite | **PASS** (89/89 suites, 792/792 tests) | Executed in 31.962s |
| Pure Node Functions Suites | `paymentFunctions`, `verifyRazorpayPayment`, `batch3_agora_and_ai_limits`, `quizFunctions`, `certificateTests`, `notificationTriggers` | **PASS** (6/6 exited 0) | Pure logic / simulated rules tests |
| Firebase Emulator Suite (with JDK 21) | `auth:9099`, `firestore:8080`, `database:9000`, `storage:9199` | **PARTIAL PASS** | Ran with session `JAVA_HOME` JDK 21.0.13.1:<br>- `phase_master_p1_emulator_security.test.js`: **17/17 PASS** (NOTE: Firestore emulator emitted `maximum of 1000 expressions` evaluation warning on `recordings` update `@ L1918`)<br>- `phase_master_p2_rtdb_emulator.test.js`: **4/4 PASS**<br>- `phase79_recordings_real_emulator.test.js`: **33/33 PASS** (also hit 1000-expression warning `@ L1918`)<br>- `processAccountDeletion_security.test.js`: **6/6 PASS**<br>- `account_deletion_lifecycle.test.js`: **FAILED at startup** (`database/invalid-argument: Can't determine Firebase Database URL` at `functions/lib/config/admin.js:34`) |

---

## 2. Section-by-Section Verified Baseline Findings

### Section 1 — Founder Privilege, Admin RBAC & MFA
- **VERIFIED DEFECT — Hardcoded Founder UIDs & Emails Without Custom Claims:**
  - `firestore.rules` (L28-40, L56-76): `isFounder()` and `isOwner()` grant unconditional privileges via hardcoded UIDs (`UYRU5CPF9jTf5FktUSVdRrxng7h2`, `qtdrDkqcHXSMDZpJe0YeWq1fBtJ2`) and unverified/lowercased email allowlist (`sumraftm@gmail.com`, `xioasad@gmail.com`). `isVerified()` bypasses `request.auth.token.email_verified == true` for `isOwner()` and `founder == true && role == 'super_admin'`. `request.auth.token.super_admin` Custom Claims are NOT checked.
  - `storage.rules` (L8-33, L408-413): `isVerified()`, `isSuperAdmin()`, and the `/organizations/{orgId}/{allPaths=**}` super-admin rule trust `request.auth.token.email in ['sumraftm@gmail.com', 'xioasad@gmail.com']` **without** requiring `request.auth.token.email_verified == true` or Firebase Custom Claims.
  - `functions/src/auth/verifyAuth.ts` (L42): Hardcodes unconditional `super_admin` return for `sumraftm@gmail.com` before checking Firestore or Custom Claims, and does not check `token.email_verified` or MFA (`firebase.sign_in_second_factor`).
  - `functions/src/shared/tenantAuth.ts` (L50): `isSuperAdminEmail()` hardcodes `sumraftm@gmail.com` and `xioasad@gmail.com` and `assertTenantMember()` grants automatic `super_admin` membership override solely by email string match.
  - `frontend/context/AuthContext.tsx` (L154-169, L442-453, L522-540) and `frontend/lib/founderPolicy.ts`, `frontend/lib/rbac.ts`, `frontend/lib/navigationGuard.ts`, `frontend/lib/notifications.ts`, `frontend/lib/adminLogs.ts`: Client code auto-elevates owner/founder emails in UI state and attempts client-side self-healing of `super_admin` / `founder: true` into Firestore.
- **VERIFIED DEFECT — Missing MFA Verification Check for Privileged Operations:**
  - Neither Cloud Functions (`verifyAuth.ts`) nor security rules (`firestore.rules`, `storage.rules`) currently verify `request.auth.token.firebase.sign_in_second_factor` or track MFA enrollment readiness.

### Section 2 — Recordings & Media Privacy (Long-Lived Bearer URLs & Purdah)
- **ALREADY REMEDIATED PARTIALLY:**
  - `functions/src/recordings/recordingAccess.ts` already implements `getRecordingPlaybackUrl` (checking auth, tenant membership, enrollment/teacher/admin role, `is_published`, `is_deleted`, and generating 15-minute V4 signed URLs via `file.getSignedUrl`) and `setRecordingPublishState` (revoking `firebaseStorageDownloadTokens: ""` on unpublish) + `deleteRecordingSecurely` (deleting Storage blob before Firestore doc).
- **VERIFIED DEFECTS STILL PRESENT:**
  - `functions/src/recordings/recordingAccess.ts` (L109-115, L130-137): When V4 signed URL signing fails (e.g., emulator or missing Service Account Token Creator IAM), `getRecordingPlaybackUrl` silently falls back to `rec.file_url` (`mode: "legacy_url"` / `"token_url"`), potentially serving unrevoked/long-lived bearer URLs without gating by production environment or minting/enforcing short-lived access.
  - `frontend/lib/classRecordingCloud.ts` (L234-239, L378-380, L420-421): Still calls `getDownloadURL` on publish (`publishImmediately` or fallback `publishCloudRecording`) and writes long-lived `file_url` into Firestore and AsyncStorage, and `resolveAuthenticatedRecordingPlaybackUrl` silently falls back to `fallbackUrl` if Cloud Functions throws non-permission/non-not-found errors (such as `unauthenticated` or network/unavailable!).
  - `frontend/app/recordings.tsx` (L590-606): Retains `safeOpenExternal` using `Linking.openURL(url)` on recording URLs (violates OD-06 In-App Streaming + App-Sandboxed Offline Only and Purdah non-export controls).
  - **Other Media `getDownloadURL` Exposure:**
    - `frontend/app/chat/[id].tsx` (L1413, L2091): Chat attachments (`chat_media/{chatId}/{userId}/{fileName}`) still upload and persist permanent `getDownloadURL` URLs directly into RTDB `messages`, and open documents via `Linking.openURL(item.media_url)`.
    - `frontend/lib/teacherAcademics.ts` (L381), `frontend/lib/teacherCredentials.ts` (L143), `frontend/lib/featureRequests.ts` (L152), `frontend/app/payment.tsx` (L396), `frontend/app/status.tsx` (L299), `frontend/app/admin/add-book.tsx` (L117), `frontend/components/admin/AdminCourseSyllabusModal.tsx` (L344): Store long-lived `getDownloadURL` URLs in Firestore documents instead of path-only + authorized short-lived resolution for sensitive private media.
  - **Existing Migration Script:** `functions/scripts/migrateRecordings.js` reconciles `organization_id`, NOT legacy `file_url` token URLs -> `storage_path`-only scrubbing/revocation.

### Section 3 — Firebase Storage Security (`storage.rules`)
- **VERIFIED DEFECTS:**
  - `storage.rules` (L29, L272-277, L292-304, L336-345, L408-413):
    1. `isVerified()` and `isSuperAdmin()` accept hardcoded founder emails without `email_verified` or Custom Claims.
    2. `/recordings/{classId}/{fileName}` (L292-300): Allows any approved teacher/admin in the org to create/overwrite **any** `classId` recording without verifying they own or teach that class/course; `live_classes` non-existence fallback allows creating `/recordings/{classId}/...` even without an owning `live_classes` record.
    3. `/organizations/{orgId}/courses/{courseId}/recordings/{classId}/{fileName}` (L336-344): Any teacher in `orgId` can `create, update` recordings for **any** course in that org (not restricted to assigned course teacher / live class teacher / org admin), and on `delete`, if `live_classes/{classId}` does not exist (`!firestore.exists(...)`), **any** teacher in `orgId` can delete another teacher's recording!
    4. `/course_materials/{courseId}/{fileName}` (L265): Any tenant teacher can write/overwrite materials in any course in the org (not scoped to assigned teacher).
    5. `/audio_lessons/{courseId}/{teacherId}/{fileName}` (L272-277): Same — any tenant teacher matching `{teacherId}` can write into any `courseId`, and `read` in `canReadCourseStorage(courseId)` does not enforce organization membership for enrolled students (if an enrollment doc exists across org changes) nor check `organization.status` suspension.
    6. `canReadChatMedia(chatId)` (check lines 35-160; requires hardening): Observed to lack `isApprovedVerifiedUser()` and `isMemberOfOrg(chatOrg)` checks against suspended users or removed org members (`L248-255`).
    7. `/organizations/{orgId}/library/{fileName}` (L364): `allow read: if isTenantMember(orgId);` does not verify `isApprovedVerifiedUser()` explicitly if `isTenantMember` relies on `isVerified` vs status.
    8. `firestore.rules` (L1918): `recordings` update hits the 1,000-expression limit under Firestore Rules evaluator during emulator tests.

### Section 4 — Realtime Database Security & Suspension Sync (`database.rules.json` & `rtdbAccessSync.ts`)
- **VERIFIED DEFECTS:**
  - `database.rules.json`:
    - `messages/$chatId` `.read` / `.write` (L40-44), `typing/$chatId` (L30-32), `conversations/$chatId` (L73-74), and nested `read_by`, `status`, `deleted_for`, `reactions` (L45-66) ONLY check `root.child('chat_access').child($chatId).child('participants').child(auth.uid).val() === true`.
    - **They do NOT check `root.child('user_access').child(auth.uid).child('approved').val() === true`** nor matching org (`root.child('user_access').child(auth.uid).child('org').val() === root.child('chat_access').child($chatId).child('organization_id').val()`)! Thus, when a user is suspended/deactivated (`users/{uid}.status = 'suspended'`) or their org membership is revoked (`organization_memberships`), `onUserWrittenSyncRtdb` sets `user_access/{uid}/approved = false`, **but `chat_access/$chatId/participants/$uid` remains `true`**, allowing the suspended user to continue reading/writing RTDB chat messages, typing indicators, reactions, and receipts!
  - `functions/src/notifications/rtdbAccessSync.ts`:
    - `onUserWrittenSyncRtdb` updates ONLY `user_access/{uid}` — it does NOT strip suspended/deactivated/deleted users from `chat_access/*/participants/{uid}` and there is NO Firestore trigger on `organization_memberships/{membershipId}` to revoke RTDB `user_access` / `chat_access` when a membership is suspended/revoked/deleted!
    - `syncMyChatRtdbAccess` (L109-114) unconditionally writes `approved: true` into `user_access/${caller.uid}` without checking if `caller` is suspended (`status === 'suspended'` is NOT rejected in `verifyAuth.ts` — L62 only rejects `'deactivated'` and `'rejected'`!! CRITICAL FINDING!) or whether the org membership is `suspended`/`revoked`!

### Section 5 — Multi-Tenant Organization Isolation
- **VERIFIED DEFECTS:**
  - Dual membership document keys (`{orgId}:{uid}` vs `{orgId}_{uid}`) across codebase:
    - `organizationService.ts` writes `${orgId}:${uid}` (`L177, L659`).
    - `createOrganizationTeacher.ts` writes `${orgId}_${targetUid}` (`L175`).
    - `firestore.rules`, `storage.rules`, `tenantAuth.ts`, `markCourseAttendanceBatch.ts`, `deleteCourse.ts` check both `:` and `_`.
  - `frontend/context/DataContext.tsx` (L424-431, L467-474, L73-81):
    - `enrolledCourses` for teachers (L425-429) still matches `teachers` records using display-name substring matching (`t.name?.toLowerCase().includes(profile.name.toLowerCase())`), allowing homonymous or partial-name collisions across teachers.
    - `frontend/lib/enrollments.ts` (L48-85): `filterTeacherAssignedCourses` matches by `teacher_name` substring (`c.teacher_name.toLowerCase().includes(teacherNameNorm)`) and allows unassigned fallback (`if (!teacher && !userUid) return courses;`).
    - `DataContext.tsx` `resolveOfficialCourseFee` (L73-80) hardcodes `mslb-main` fee tables (`500` INR default) for `mslb-main` when `explicitFee` is missing; `enrollStudent` (L472-474) persists hardcoded defaults (`admission_fee: 100`, `course_fee: 500`) if fields are omitted; `createRazorpayOrder.ts` (L88-113, L163-190) falls back to `STANDARD_COURSE_FEES` and `500` INR / `100` INR admission defaults without verifying whether the course belongs to a non-MSLB org! (Per OD-04, keep existing active fees intact; enforce org boundary / explicit fee validation cleanly.)
  - `frontend/app/course/[id].tsx` (L657-661) also matches teacher via `(course.teacher_name || "").includes(...)`.
  - `functions/src/auth/verifyAuth.ts` (L51, L59) defaults missing `users` docs or blank `organization_id` silently to `'mslb-main'`!

### Section 6 — Firebase App Check
- **VERIFIED GAP:**
  - Repo-wide search confirmed **zero** App Check references (`appCheck`, `app-check`, `@react-native-firebase/app-check`, `initializeAppCheck`) in `frontend/` and `functions/src/`.
  - `frontend/package.json` uses Firebase JS SDK v12 (`firebase: ^12.15.0`) + `@react-native-firebase/app: ^26.4.0` + `@react-native-firebase/crashlytics: ^26.4.0` (no `@react-native-firebase/app-check` package installed yet; Play Integrity / App Attest requires either native App Check plugin or custom JS App Check provider — must verify compatibility without breaking Expo prebuild/dependencies or enabling production enforcement).

### Section 7 — Google Maps API Key & `react-native-maps`
- **VERIFIED DEFECT:**
  - `frontend/package.json` L64 depends on `"react-native-maps": "1.20.1"`.
  - `frontend/app.json` L58-62 embeds `"googleMaps": { "apiKey": "AIzaSy..." }`.
  - `frontend/android/app/src/main/AndroidManifest.xml` L57 embeds `<meta-data android:name="com.google.android.geo.API_KEY" android:value="AIzaSy..."/>`.
  - Repo-wide search confirmed **zero** TypeScript/JS runtime imports or usages of `react-native-maps`, `MapView`, or `PROVIDER_GOOGLE` anywhere in `frontend/app`, `frontend/components`, `frontend/lib`, `frontend/services`, `frontend/context`. `masjidFinderService.ts` uses OpenStreetMap Nominatim/Overpass and external HTTPS links (`buildOsmMapUrl` / Google Maps URL intent).
  - Per OD-11, `react-native-maps` and the embedded Google Maps API key are unused and removable from app config/manifest/package once verified clean against all tests and build config (plus key restriction/revocation noted for Owner in Google Cloud Console).

### Section 8 — Logging & Personal Data Protection
- **VERIFIED DEFECT:**
  - Scan of frontend runtime files found **410 `console.(log|warn|error|info|debug)` occurrences** across UI screens and libs (top files: `frontend/app/auth/pending.tsx` [25], `frontend/lib/agoraVoice.ts` [22], `frontend/lib/scheduledDailyNotifications.ts` [21], `frontend/lib/pushNotifications.ts` [19], `frontend/app/(tabs)/quiz.tsx` [19], `frontend/app/admin/manage-academics.tsx` [11], `frontend/app/(tabs)/about.tsx` [10], plus `firestoreDebug.ts`, `startup.ts`, `crashlytics.ts`, `telemetry.ts`).
  - `frontend/lib/logger.ts` serializes raw `meta` via `JSON.stringify(payload)` with **no PII/secret redaction** (emails, phones, tokens, signed/download URLs, payment refs, message text can leak to device logs).
  - `frontend/lib/startup.ts` logs raw metadata unconditionally via `console.log`.
  - `frontend/lib/firestoreDebug.ts` logs `uid`, `path`, `query`, and raw `errorMessage` directly via `console.log` even in production.
  - `frontend/lib/telemetry.ts` (L125-130) writes `user_email`, `user_id`, and unredacted `message`/`stack_snippet` into Firestore `telemetry_errors`.

### Section 9 — Cloud Functions, Payments, Agora & AI Gateway
- **BASELINE STRENGTHS VERIFIED:**
  - `verifyRazorpayPayment.ts` and `razorpayWebhook.ts` enforce constant-time HMAC-SHA256 signature verification (`crypto.timingSafeEqual`), rawBody verification, and `payment_gateway_events` replay deduplication.
  - `generateAgoraToken.ts` keeps `AGORA_CREDENTIALS_JSON` in Firebase Secret Manager, enforces `assertOrgOperational` and `assertTenantMember`, and scopes channel names by org.
  - `aiGateway.ts` keeps Gemini key in Secret Manager and enforces per-UID + per-org daily/minute rate limits.
- **VERIFIED DEFECTS / CLEANUP ITEMS:**
  - `functions/src/auth/verifyAuth.ts` (L62) blocks `deactivated` and `rejected` users, **but does NOT block `suspended` users!** Suspended users can currently still invoke `generateAgoraToken`, `askAITutor`, `createRazorpayOrder`, `getRecordingPlaybackUrl`, etc. (note: `submitSignedInDeletionRequest` and `processAccountDeletion` for self-deletion should carefully evaluate suspended self-deletion vs blocked active features).
  - `functions/src/index.ts` L21, `functions/src/payments/submitPaymentReference.ts`, and `frontend/lib/razorpayFunctions.ts` L120-134 still export deprecated `submitPaymentReference` (which already throws `invalidArgumentError` unconditionally). Also `functions/tests/paymentPhase5Tests.test.js` and `functions/tests/phase74_1_cloud_functions_deployment_verification.test.js` reference it.
  - `functions/src/payments/createRazorpayOrder.ts` validates `courseSnap` exists, **but does NOT verify `assertTenantMember` for `courseOrg` / cross-tenant course enrollment** (only calls `requireAuthenticatedUser` without checking `courseData.organization_id === user.organization_id` or active membership!).

### Section 10 — Account Deletion & Privacy Lifecycle
- **BASELINE STRENGTHS & VERIFIED DEFECTS:**
  - `processAccountDeletion.ts` verifies ownership, cryptographic proof tokens for `public_web`, atomic claim lease, anonymizes `users/{uid}`, deletes `public_profiles`, `user_tokens`, `presence`, `user_notification_settings`, `compliance/legal_acceptance`, retains statutory `payments`, and records `admin_logs`.
  - **DEFECT 1 (Baseline Test Failure):** `account_deletion_lifecycle.test.js` fails at import time (`database/invalid-argument: Can't determine Firebase Database URL`) because `functions/src/config/admin.ts` initializes `getDatabase()` unconditionally even if the calling test harness initialized the default app without `databaseURL`.
  - **DEFECT 2 (Incomplete RTDB & Membership Cleanup):** `processAccountDeletion.ts` deletes Storage prefixes `users/`, `status_updates/`, `assignment_submissions/`, **but does NOT clean up RTDB `/status/{uid}`, `/user_access/{uid}`, or `organization_memberships` for `cleanTargetUid`, nor Storage `/organizations/{orgId}/...` user-scoped paths (like `status_updates`, `payment_proofs`, `feature_suggestions`, `teacher_credentials`).**
  - **DEFECT 3 (Privileged Self-Deletion Safety / Reauth):** `processAccountDeletion` trusts server `verifyAuth` session without enforcing recent auth (`auth_time`) check on direct in-app self-deletion or protecting against deleting the last `super_admin` without recovery. Also `submitSignedInDeletionRequest.ts` uses `db.collection(...)` directly and should stay aligned with email verification & tenant lookup.

---

## 3. Remediation Ordering Plan (Authorized Scope)
1. **Section 1:** Custom Claims (`super_admin`, `role`, `org_id`) + `email_verified` + MFA readiness checks across `firestore.rules`, `storage.rules`, `verifyAuth.ts`, `tenantAuth.ts`, `frontend/` + Claim Provisioning Migration Script (`dry-run` default) + Break-glass recovery design.
2. **Sections 4 & 9 auth gap:** Block `suspended` users in `verifyAuth.ts` (for operational callables while preserving controlled privacy/account recovery access) and enforce tenant membership in `createRazorpayOrder.ts`; harden `database.rules.json` + `rtdbAccessSync.ts` with membership trigger & synchronous chat participant revocation.
3. **Sections 2 & 3:** Harden `storage.rules` (least-privilege teacher ownership, chat media suspension/org isolation, library verification); fix `firestore.rules` 1000-expression ceiling on `recordings`; harden `recordingAccess.ts` & `classRecordingCloud.ts` & `recordings.tsx` (eliminate unauthenticated token URL fallbacks & `Linking.openURL` external leak on private recordings; add dry-run legacy URL scrubbing/migration script; align chat/assignment attachment resolution where safe).
4. **Section 5:** Enforce strict UID-based teacher course scoping in `DataContext.tsx` & `enrollments.ts`; guard cross-org default fee/MSLB fallbacks; add canonical `organization_memberships` audit/migration script (`dry-run` default).
5. **Sections 6, 7, 8, 9, 10:** Implement safe App Check init + Console docs; remove unused `react-native-maps` & Google Maps API key (`app.json`, `AndroidManifest.xml`, `package.json` + lockfile); implement centralized PII/secret redaction across `logger.ts`, `startup.ts`, `firestoreDebug.ts`, `telemetry.ts`, `crashlytics.ts`, and high-risk UI callers; review deprecated `submitPaymentReference` callers/tests; fix `admin.ts` + harden `processAccountDeletion.ts` RTDB/membership cleanup & tests.
6. **Section 11–14:** Run full verification (Frontend TypeScript, ESLint, Jest; Functions TypeScript, Lint, pure Node/Mocha suites; Real Firebase Emulators for Auth, Firestore, Storage, RTDB) and compile the remaining 4 deliverables.
