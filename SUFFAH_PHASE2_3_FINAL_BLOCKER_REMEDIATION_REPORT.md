# SUFFAH — PHASE 2.3 FINAL BLOCKER REMEDIATION REPORT

**Product:** SUFFAH (`Madrasatu-s-Salikat Lil Banat`, Android Package: `com.madrasatussalikat.lilbanat`)  
**Repository:** `Asadxio/msdl`  
**Firebase Project:** `madrasa-app-50d6c`  
**Execution Mode:** Non-destructive code remediation + Firebase Emulator verification (**zero** production Firebase commands, **zero** production data reads/writes, **zero** IAM/Custom Claims/App Check mutations, **zero** Git pushes or store releases; existing `firestore.rules` preserved without weakening).

---

## Overall Item Classification Summary

| Item | Classification | Basis |
|---|---|---|
| **Task 1 — Firebase Admin v14 CLI Migration (`manageSuperAdminClaims.js`, `auditAndNormalizeMemberships.js`, `migrateLegacyMediaUrls.js`)** | **PASS** | Migrated all 3 scripts to modular `firebase-admin/app`, `firebase-admin/auth`, `firebase-admin/firestore`, and `firebase-admin/storage` imports; verified standalone child-process CLI execution (no injected `db`) across all flags and safety guards in `cli_scripts_v14_emulator.test.js` (**3/3 PASS** on real emulators). |
| **Task 2 — Legacy Attendance Client Compatibility** | **PASS** | Created shared [attendanceQueries.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/attendanceQueries.ts) and aligned `TeacherDashboard.tsx`, `about.tsx`, `AdminDashboard.tsx`, `analytics.tsx`, and `attendance.tsx` (alongside previously aligned `teacherAcademics.ts` and `adminExportService.ts`); verified with Jest [attendanceQueries.test.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/attendanceQueries.test.ts) and `ATT-COMPAT-01..03` real emulator assertions. Historical untagged records are left to [auditAndMigrateAttendance.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/auditAndMigrateAttendance.js) with zero guesswork or rule weakening. |
| **Task 3 — Firestore Attendance Rules Backward Compatibility** | **PASS** *(Operational Gate: `BLOCKED` until new client + migration adopt)* | Documented exact incompatibility between tightened `firestore.rules` `attendance allow list` and `versionCode <= 67` clients, why strict `firestore.rules` must deploy **after** updated client rollout + `auditAndMigrateAttendance.js --apply` (unless a verified `super_admin` is acting). |
| **Task 4 — Cloud Functions Deployment Groups & CPU/Quota Analysis** | **PASS** *(Production quota check: `OWNER ACTION REQUIRED`)* | Mathematically verified `58` exports partition into `6` disjoint deployment groups (`5 + 5 + 9 + 15 + 14 + 10 = 58`, `0` missing, `0` duplicate, NO catch-all `functions:mslb-functions`); documented `9.628` vCPU single-instance baseline and `96.28` vCPU theoretical `maxInstances: 10` ceiling vs `20` vCPU default GCP quota note. |
| **Task 5 — Corrected Staged Deployment Sequence** | **PASS** | Reordered sequence: additive Cloud Functions first -> pre-adoption membership dry-run/normalization -> updated Android APK build & staged rollout + Play Integrity Console verification -> attendance migration dry-run/apply -> `firestore.rules` + `storage.rules` + `database.rules.json` -> post-adoption `min_version_code` gate + `--revoke-tokens` + MFA/App Check enforcement. |
| **Task 6 — Complete Regression** | **PASS** | Frontend `tsc --noEmit` (`0`), targeted ESLint (`0` errors), Expo public config (`0`), Jest (**92/92 suites, 809/809 tests passed**), Functions `build` (`0`), Functions `lint --quiet` (`0`), and **13/13** Firebase Emulator suites (`OVERALL_EMU_EXIT=0`). |
| **Production Readiness Gate** | **OWNER ACTION REQUIRED** / **BLOCKED** *(on external GCP/Play Console & claim setup)* | Code-level CLI and client attendance blockers are resolved; production cutover still awaits GCP backup export, quota/`Token Creator` IAM verification, founder claims/MFA setup, Play Console release & Play Integrity registration. |

---

## 1. Three Firebase Admin v14 CLI Migration Fixes (`Task 1`)

### Changes Implemented
1. **[manageSuperAdminClaims.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/manageSuperAdminClaims.js):**
   - Replaced `const admin = require('firebase-admin')` with modular `firebase-admin/app` (`initializeApp`, `getApps`, `getApp`), `firebase-admin/auth` (`getAuth`), and `firebase-admin/firestore` (`getFirestore`, `FieldValue`).
   - Preserved CLI args (`--verify`, `--grant`, `--revoke`, `--break-glass`, `--dry-run`, `--apply`, `--uid`, `--email`, `--org`, `--reason`), dry-run default (`apply: false`), email verification guard before granting claims, and PII-free redacted logging (`uid.slice(0, 8)***`).
2. **[auditAndNormalizeMemberships.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/auditAndNormalizeMemberships.js):**
   - Replaced `require('firebase-admin')` with `firebase-admin/app` and `firebase-admin/firestore` (`FieldValue.serverTimestamp()`).
   - Preserved dry-run default, conflict detection (`conflictsDetected`), idempotent `{ merge: true }` canonical writes (`{org}_{uid}`), and preservation of legacy `{org}:{uid}` documents unless `--prune-legacy` is explicitly passed alongside `--apply`.
3. **[migrateLegacyMediaUrls.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/migrateLegacyMediaUrls.js):**
   - Replaced `require('firebase-admin')` with `firebase-admin/app`, `firebase-admin/firestore` (`FieldValue.serverTimestamp()`), and `firebase-admin/storage` (`getStorage`).
   - Hardened CLI flag parsing so `const revokeTokens = Boolean(apply && requestedRevoke)`: passing `--revoke-tokens` without `--apply` prints a warning and leaves tokens intact in dry-run mode.

### Standalone CLI Emulator Verification ([cli_scripts_v14_emulator.test.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/tests/cli_scripts_v14_emulator.test.js))
Executed real child processes (`execFileSync('node', [scriptPath, ...])`, zero injected `db` or mocks) against local Auth (`9099`), Firestore (`8080`), and Storage (`9199`) Emulators:
- **`CLI-CLAIMS`:** Tested `--verify`, `--grant --dry-run`, and `--break-glass --dry-run`; verified exit `0`, verified email & unmigrated state detection, and confirmed zero `customClaims` or `admin_logs` writes in dry-run.
- **`CLI-MEM`:** Tested default dry-run (detecting 2 legacy colon docs, 1 canonical normalization, 1 status conflict), `--apply` (creating `org_cli_u_legacy_1`, preserving `org_cli:u_legacy_1` when `--prune-legacy` is absent, keeping `org_cli_u_conflict` `suspended`), and re-run idempotency (`To Normalize: 0`).
- **`CLI-MEDIA`:** Tested `--revoke-tokens` without `--apply` (dry-run ignored revocation), `--apply` without `--revoke-tokens` (extracted `storage_path`, scrubbed `file_url`, preserved Storage `firebaseStorageDownloadTokens: 'preserve-me-token'`), external URL handling (`rec_cli_ext_plain` untouched; tokenized external URL detected), resulting in **3/3 PASS**.

---

## 2. Attendance Client Compatibility Audit (`Task 2`)

Audited every `attendance` query in `frontend/`:

| File & Call Site | Prior Query Behavior | Issue Under Tightened Rules | Updated Behavior / Compatibility |
|---|---|---|---|
| [TeacherDashboard.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/components/teacher/TeacherDashboard.tsx#L329-L361) | `isDefaultOrg`: `where('date', '==', todayStr)`; non-default: `where('organization_id', '==', currentOrg), where('date', '==', todayStr)` | Omitted `organization_id` in `mslb-main`, and omitted `course_id`/`marked_by_uid` for non-admin teachers in all orgs. | Uses `buildScopedAttendanceConstraints({ role: 'teacher', organizationId: currentOrg, userUid: user.uid, assignedCourseIds, date: todayStr, maxLimit: 100 })` (`organization_id` + `course_id in [...]` or `marked_by_uid == uid`). |
| [about.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/(tabs)/about.tsx#L467-L485) | `isDefaultOrg`: `where('date', '==', todayStr)`; non-default: `where('organization_id', '==', targetOrg), where('date', '==', todayStr)` | Same teacher query gap (`missing organization_id` on `mslb-main`, missing `course_id`/`marked_by_uid`). | Resolves strict UID-assigned courses and delegates to `buildScopedAttendanceConstraints({ role: 'teacher', ... })`. |
| [AdminDashboard.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/components/admin/AdminDashboard.tsx#L259-L269) | `isDefaultOrg`: `where('date', '==', todayStr)` (no `organization_id`) | Non-`super_admin` `mslb-main` admins failed static `allow list` check (`resource.data.organization_id is string`). | Always includes `where('organization_id', '==', tenantId)` via `buildScopedAttendanceConstraints({ role: 'admin', organizationId: tenantId, date: todayStr })`. |
| [analytics.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/admin/analytics.tsx#L179-L189) | `isDefaultOrg`: `query(collection(db, 'attendance'), limit(2000))` (no `organization_id`) | Rejected for non-`super_admin` `mslb-main` admins. | Always scopes with `buildScopedAttendanceConstraints({ role: 'admin', organizationId: tenantId, maxLimit: 2000 })`. |
| [attendance.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/(tabs)/attendance.tsx#L204-L220) | Already aligned in Phase 2 (`admin` -> org+date; `teacher` -> org+course/marked_by+date; `student` -> user_id) | Duplicate manual query building. | Unified through shared `buildScopedAttendanceConstraints` helper ([attendanceQueries.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/attendanceQueries.ts)). |
| [teacherAcademics.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/teacherAcademics.ts#L433-L453) | Grouped per course org with `where('organization_id', '==', orgId), where('course_id', 'in', chunk)` | Compliant with rules. | Retained intact. |
| `certificate.tsx`, `progress.tsx` | Student queries filtering `where('user_id', '==', user.uid)` | Compliant (`resource.data.user_id == request.auth.uid`). | Retained intact. |

**Historical Untagged Records Policy:** Records lacking `organization_id` or `course_id` are NOT handled by relaxing security rules or inventing defaults on the client. Unmapped records are classified by [auditAndMigrateAttendance.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/scripts/auditAndMigrateAttendance.js) (`unmappableCount`), only deterministic records (`live_class_id` or unambiguous org signals) are backfilled via `--apply`, and unmappable rows require owner inspection.

---

## 3. Firestore Rules Backward Compatibility Findings (`Task 3`)

Inspected `match /attendance/{attendanceId}` ([firestore.rules](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/firestore.rules#L1665-L1689)):

- **`allow get` & `allow create/update/delete`:** Student own records, org admins (`isTenantAdmin`), and assigned/creator teachers (`isTeacherAssignedToCourse` / `marked_by_uid`) work as expected across both old and new clients when `organization_id` is stamped on writes.
- **`allow list` (`L1669-1680`) Constraint Impact on `versionCode <= 67` Clients:**
  - **`isSuperAdmin()`** bypasses `organization_id` filter checks (`mslb-main` founders using `super_admin` claims can still read legacy queries).
  - **Students** querying `where('user_id', '==', uid)` are **unaffected** (`L1670`).
  - **Org Admins & Teachers / Assistant Teachers on `versionCode <= 67` APKs:** Old clients in `mslb-main` run `where('date', '==', ...)` without `organization_id` (and old teachers query without `course_id`/`marked_by_uid`), which **FAILS** static `allow list` evaluation (`ATT-COMPAT-01` proven `DENY` in Firestore Emulator). Furthermore, any legacy attendance records missing `organization_id` will not match aligned client queries (`where('organization_id', '==', 'mslb-main')`) until `auditAndMigrateAttendance.js --apply` runs.
- **When Strict `firestore.rules` May Activate Safely:**
  1. **After** new binary (`versionCode >= 68`, containing `attendanceQueries.ts` + all Task 2 client alignments) is built, tested, and rolled out past `min_version_code >= 68` via remote version gate (`versionCheck.ts`), AND
  2. **After** `auditAndMigrateAttendance.js --apply` has backfilled deterministic historical `mslb-main` attendance documents (so zero legitimate recent records lack `organization_id`/`course_id`).

---

## 4. Corrected Cloud Functions Deployment Groups (`Task 4`)

### Full Codebase Trap Eliminated
Verified in [firebase.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/firebase.json#L75-L79): `"codebase": "mslb-functions"` encompasses all `58` exported functions. Using `--only functions:mslb-functions` at the end of a batched deployment **re-deploys all 58 functions at once**, defeating batching. All `6` groups below are strictly **disjoint and non-overlapping** (`5 + 5 + 9 + 15 + 14 + 10 = 58`, programmatically verified `MISSING=[]`).

| Group | Exports Covered | Secrets Required (`defineSecret`) | Cross-Group Dependencies & Order Rationale |
|---|---|---|---|
| **Group 1 — Identity, Claims, User Admin & Moderation (`5`)** | `syncUserCustomClaims`, `refreshMyPrivilegedClaims`, `adminManageUser`, `adminBulkUpdateUsersStatus`, `moderateUserAction` | *None* *(optional `enforce_super_admin_mfa` policy doc read from Firestore)* | Deploy **first**: Additive callables; new mobile clients (`versionCode >= 68`) require `adminManageUser`, `adminBulkUpdateUsersStatus`, `moderateUserAction`, and `refreshMyPrivilegedClaims`. No secrets blocker. |
| **Group 2 — RTDB Access Sync Triggers & Core Messaging (`5`)** | `onChatWrittenSyncRtdb`, `onUserWrittenSyncRtdb`, `onMembershipWrittenSyncRtdb`, `syncMyChatRtdbAccess`, `sendNotification` | *None* | Deploy **second (BEFORE `database.rules.json`)**: Populates `/user_access` & `/chat_access` before RTDB rules tighten; triggers fire automatically on subsequent user/membership updates from Group 1 or Group 4. |
| **Group 3 — Media Security, Attendance Batch & Account Privacy (`9`)** | `getRecordingPlaybackUrl`, `getProtectedMediaUrl`, `setRecordingPublishState`, `deleteRecordingSecurely`, `markCourseAttendanceBatch`, `processAccountDeletion`, `submitSignedInDeletionRequest`, `initiatePublicDeletionVerification`, `verifyPublicDeletionRequest` | *None mandatory* *(runtime SA needs `roles/iam.serviceAccountTokenCreator` for V4 signed URLs; optional `PRIVACY_VERIFICATION_SECRET` & `SMTP_*` env)* | Additive/hardened media (`getProtectedMediaUrl` + legacy URL path extraction) & privacy callables. Deploy before updated mobile app (`recordings.tsx` / `teacherCredentials.ts` / `attendance.tsx`) and **well before** `migrateLegacyMediaUrls.js --apply --revoke-tokens`. |
| **Group 4 — Payments, Organizations, Leads & Live Audio (`15`)** | `razorpayWebhook`, `createRazorpayOrder`, `verifyRazorpayPayment`, `submitPaymentReference`, `adminPaymentAction`, `adminRefundPayment`, `enrollInFreeCourse`, `createOrganization`, `updateOrganizationStatus`, `recordManualPayment`, `updateOrganizationSettings`, `bulkImportStudents`, `inviteUserToOrganization`, `submitMadrasaLead`, `generateAgoraToken` | **`RAZORPAY_KEY_ID`**, **`RAZORPAY_KEY_SECRET`**, **`AGORA_CREDENTIALS_JSON`** | Depends on verified Razorpay & Agora Secret Manager versions. Deploy together cleanly after Secrets audit; zero conflicts with Groups 1–3. |
| **Group 5 — AI, Quizzes, Certificates, Course Delete, Teacher Access & Status/Onboarding (`14`)** | `askAITutor`, `generateAIFlashcards`, `generateAIQuiz`, `getQuizQuestions`, `getQuizCategoryCounts`, `submitQuiz`, `generateCertificate`, `deleteCourse`, `claimTeacherAccessCode`, `createOrganizationTeacher`, `createStatusCheck`, `reactToStatus`, `retryStudentWelcomeMessage`, `getWhatsAppProviderHealthCallable` | **`GEMINI_API_KEY`** *(WhatsApp secrets optional/decoupled)* | Independent feature callables (`deleteCourse` must precede removing legacy course-delete tolerance in `phase53_1`/client). |
| **Group 6 — Event-Driven Notification Triggers (`10`)** | `onUserCreatedWelcomeTrigger`, `onUserApprovalTrigger`, `onSubmissionWrittenTrigger`, `onLiveClassWrittenTrigger`, `onLessonWrittenTrigger`, `onAssignmentCreatedTrigger`, `onCertificateIssuedTrigger`, `onPaymentSubmittedNotifyAdminsTrigger`, `onPrivacyRequestCreatedAlertTrigger`, `onPendingStudentSignupNotifyAdminsTrigger` | *None mandatory* *(optional `WHATSAPP_*` / `SMS_*`)* | Deploy **last** among functions: Pure Eventarc Firestore triggers reacting to domain writes across Groups 1–5. |

---

## 5. CPU & Regional Quota Analysis (`Task 4`)

Inspected [functions/src/index.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/src/index.ts#L8-L12): `setGlobalOptions({ region: "us-central1", cpu: "gcf_gen1", maxInstances: 10 })` with default 256 MB memory (`0.166 vCPU` per instance).

| Metric | Calculation | Value | Quota Risk Assessment |
|---|---|---|---|
| **Outdated Baseline Comment (`index.ts:5-6`)** | Assumed `26` functions × `0.166 vCPU` | `~4.32 vCPU` | **STALE:** Repository now exports **`58` functions**. |
| **Idle Baseline (`minInstances: 0`)** | `58 × 0 × 0.166` | `0.00 vCPU` | Zero idle billing/CPU. |
| **1 Active Container per Function (`58 × 1`)** | `58 × 0.166 vCPU` | **`9.628 vCPU`** | Safely under 20 vCPU *if* each function runs at `<= 1` instance, **EXCEPT** rolling deploys briefly hold old + new revisions concurrently (~`19.26 vCPU` if all deployed at once!). |
| **Max Configured Theoretical Ceiling (`maxInstances: 10`)** | `58 × 10 × 0.166 vCPU` | **`96.28 vCPU`** | **`OWNER ACTION REQUIRED`:** Default GCP `us-central1` Cloud Run / Cloud Functions regional CPU quota (`20 vCPU`) is **insufficient** if multiple functions scale near `maxInstances: 10` simultaneously (total configured cap `96.28 vCPU > 20 vCPU`). |
| **Mitigation** | Check actual `us-central1` Cloud Run CPU quota (`gcloud run` / GCP Quotas Console), deploy in the 6 batches above with short cooldowns, and either request a quota bump (`>= 40–100 vCPU`) or cap low-traffic background triggers (e.g., Group 6 triggers) to `maxInstances: 2–3`. | — | Prevents `RESOURCE_EXHAUSTED` / failed container scale-out or rollout stalls. |

---

## 6. Corrected Backward-Compatible Staged Deployment Sequence (`Task 5`)

Ordered strictly to guarantee **zero breakage for existing `versionCode <= 67` production installs**:

### Phase A — Non-Breaking Prerequisites & Backup (`OWNER ACTION REQUIRED`)
1. Export production Firestore backup snapshot (`gcloud firestore export`).
2. Verify GCP `us-central1` Cloud Run / Cloud Functions v2 CPU quota and runtime SA `roles/iam.serviceAccountTokenCreator` + `Secret Manager Secret Accessor` across `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `GEMINI_API_KEY`, `AGORA_CREDENTIALS_JSON`.
3. Verify all founder / `super_admin` emails (`emailVerified: true`), run fixed `manageSuperAdminClaims.js --verify` and `--grant --apply`, and test `auditAndNormalizeMemberships.js` (dry-run, then `--apply` WITHOUT `--prune-legacy`). **[Safe additive / pre-cutover identity alignment]**

### Phase B — Safe Additive Backend Rollout (0 Impact on Old `versionCode 67` Clients)
4. Deploy Cloud Functions in the **6 disjoint batches** (Groups 1 -> 2 -> 3 -> 4 -> 5 -> 6). **[Safe additive backend]**
5. Verify RTDB `user_access` & `chat_access` triggers are syncing active/suspended users; then deploy **`database.rules.json`** (retains fallback when `user_access` node hasn't been touched yet while blocking synced suspended users). **[Low-risk rules tightening]**
6. Deploy **`storage.rules`** (enforces least-privilege teacher/org/enrollment isolation; does not invalidate existing Firebase download tokens until Phase D). **[Moderate rules tightening]**
7. Deploy **`firestore.indexes.json`** so new composite indexes build cleanly before strict rule queries rely on them. **[Safe additive index build]**

### Phase C — Updated Mobile Release (`versionCode >= 68`) & Physical App Check Burn-In
8. Register Android Play App Signing SHA-256 + iOS App Attest in Firebase Console -> **App Check** (keep enforcement **OFF**). **[Owner Console action]**
9. Bump `frontend/app.json` (`version` & `versionCode: 68+`), build EAS `production` / `preview`, test internal release on **real Play-certified Android hardware** confirming App Check Play Integrity tokens + `adminManageUser` + `attendance` + `getRecordingPlaybackUrl` + `getProtectedMediaUrl` succeed cleanly.
10. Roll out updated binary via Google Play staged rollout (`5% -> 20% -> 50% -> 100%`).

### Phase D — Migration, Strict `firestore.rules` Activation & Final Enforcement (`Breaking for Legacy v67` — Gate Behind Client Adoption!)
11. Run `node functions/scripts/auditAndMigrateAttendance.js` (dry-run), review `unmappableCount` / `crossOrgCourseMismatches`, apply deterministic `mslb-main` backfills (`--apply`). **[Mutates attendance docs idempotently; reversible only via Phase A backup export]**
12. Raise remote config `versionCheck` `min_version_code` to retire `versionCode <= 67` unaligned attendance & raw-`file_url` clients. **[Hard client update gate]**
13. **NOW deploy strict `firestore.rules`** (tight `attendance allow list`, claims-backed `super_admin`, `deleteCourse` enforcement) — old clients are already gated out and deterministic historical attendance docs already have `organization_id` + `course_id`! **[Potentially breaking for pre-v68 clients — safely deferred until after Step 12]**
14. Run `migrateLegacyMediaUrls.js` (dry-run -> `--apply` -> **`--apply --revoke-tokens`**). **[IRREVERSIBLE for old APKs depending on legacy token URLs]**
15. Revoke legacy Google Maps API key in GCP Console (`OD-11`), confirm founder MFA enrollment & enable `app_settings/security_policy.enforce_super_admin_mfa = true` (`OD-12`), and after **7–14 days** clean App Check Console telemetry, enable App Check enforcement per service. **[Irreversible / high-impact enforcement]**

---

## 7. Complete Regression Results (`Task 6`)

All suites ran cleanly after the final code/test edit:

### Frontend Checks
- `npx tsc --noEmit`: **PASS** (`FE_TSC_EXIT=0`)
- Targeted ESLint (all 14 modified source/test files): **PASS** (`FE_ESLINT_EXIT=0`, `0 errors`)
- `npx expo config --type public`: **PASS** (`FE_EXPO_EXIT=0`)
- `npx jest --silent`: **PASS** — **92/92 suites passed, 809/809 tests passed, 0 failed, 0 skipped** (includes [attendanceQueries.test.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/attendanceQueries.test.ts), [phase2_security_hardening.test.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/phase2_security_hardening.test.ts), and `lib/phase70b_teacher_workflow.test.ts`)

### Functions & Real Firebase Emulator Suites (`OVERALL_EMU_EXIT=0`)
- `npm run build` (`tsc`): **PASS** (`FN_BUILD_EXIT=0`)
- `npm run lint -- --quiet`: **PASS** (`FN_LINT_EXIT=0`)
- `firebase-tools emulators:exec --project madrasa-app-50d6c --only auth,firestore,database,storage`:
  1. `tests/cli_scripts_v14_emulator.test.js`: **PASS (`3/3`)** — standalone child-process execution of `manageSuperAdminClaims.js`, `auditAndNormalizeMemberships.js`, `migrateLegacyMediaUrls.js`
  2. `tests/auditAndMigrateAttendance.test.js`: **PASS (`3/3`)** — `MIG-01..03`
  3. `tests/phase2_enterprise_security.test.js`: **PASS (`22 PASSED | 0 FAILED`)** — includes `ATT-LIST-01..06`, `ATT-COMPAT-01..03`, `RBAC-01..05`, `RTDB-SUSP-01`, Storage & Auth checks
  4. `tests/phase53_1_emulator_suite.test.js`: **PASS (`25 PASSED | 0 FAILED`)**
  5. `tests/phase61_functional_truth.test.js`: **PASS (`54 PASSED, 0 FAILED`)**
  6. `tests/phase_master_p1_emulator_security.test.js`: **PASS (`17 PASSED | 0 FAILED`)**
  7. `tests/phase_master_p2_rtdb_emulator.test.js`: **PASS (`4 PASSED | 0 FAILED`)**
  8. `tests/phase79_recordings_real_emulator.test.js`: **PASS (`33 PASSED | 0 FAILED`)**
  9. `tests/account_deletion_lifecycle.test.js`: **PASS (`24/24`)** *(real Auth + Firestore emulators + MockStorageBucket fault harness)*
  10. `tests/processAccountDeletion_security.test.js`: **PASS (`Guard 1..6`)**
  11. `tests/public_account_deletion_verification.test.js`: **PASS (`5/5`)**
  12. `tests/manageUserAdmin_security.test.js`: **PASS (`18/18`)** — new Admin & Moderation Cloud Functions + preserved student self-profile updates
  13. `tests/phase74_1_cloud_functions_deployment_verification.test.js`: **PASS (`7 PASSED | 0 FAILED`)**

---

## 8. Remaining Owner Actions & 9. Production Blockers

### Owner Actions Required (`OWNER ACTION REQUIRED`)
1. Verify/request GCP `us-central1` Cloud Functions / Cloud Run vCPU quota (`>= 40–100 vCPU` vs `96.28` max configured `maxInstances: 10` ceiling) and verify `roles/iam.serviceAccountTokenCreator` + Secret Manager access on the runtime SA.
2. Run Firestore pre-cutover backup export before applying any migration script.
3. Run `manageSuperAdminClaims.js --verify` and `--grant --apply` for all email-verified founder accounts; test break-glass recovery; enroll MFA factors prior to enabling `enforce_super_admin_mfa`.
4. Register Android Play App Signing SHA-256 & iOS App Attest in Firebase Console -> App Check, monitor for 7–14 days post-release before enabling enforcement.
5. Bump `frontend/app.json` (`versionCode >= 68`) for release build, test on physical device, execute staged rollout, update `versionCheck` `min_version_code`, audit `unmappableCount` attendance rows, revoke Maps API key (`OD-11`), and confirm non-MSLB course fees (`OD-04`).

### Production Blockers (`BLOCKED`)
- Physical-device Play Integrity attestation (cannot be verified on non-Play-Store emulator; awaits EAS internal/production build + SHA-256 registration).
- GCP Console quota, IAM Token Creator, Secret Manager values, and production Custom Claim provisioning have not been applied (strictly prohibited in this remediation task).

---

## 10. Exact Future Deployment Commands (`NOT EXECUTED`)

> **WARNING:** Every command below is for controlled future execution by the owner and was **`NOT EXECUTED`** in this task.

### Stage A — Backup, Claims & Pre-Cutover Membership Audit (`NOT EXECUTED`)
```powershell
# [NOT EXECUTED] 1. Pre-cutover Firestore backup
gcloud config set project madrasa-app-50d6c
gcloud firestore export gs://madrasa-app-50d6c-backups/pre-phase2-cutover-$(Get-Date -Format 'yyyyMMdd-HHmm')

# [NOT EXECUTED] 2. Founder claim verification & minting
node functions/scripts/manageSuperAdminClaims.js --verify --email <founder-email>
node functions/scripts/manageSuperAdminClaims.js --grant --email <founder-email> --dry-run
node functions/scripts/manageSuperAdminClaims.js --grant --email <founder-email> --apply

# [NOT EXECUTED] 3. Membership normalization (preserve legacy docs cleanly without --prune-legacy)
node functions/scripts/auditAndNormalizeMemberships.js
node functions/scripts/auditAndNormalizeMemberships.js --apply
```

### Stage B — Cloud Functions 6-Batch Deployment (Disjoint, No Full Codebase Redeploy) (`NOT EXECUTED`)
```powershell
# [NOT EXECUTED] Build functions first
Set-Location functions
npm run build

# [NOT EXECUTED] Group 1: Identity, Custom Claims, User Admin & Moderation (5)
firebase deploy --project madrasa-app-50d6c --only "functions:syncUserCustomClaims,functions:refreshMyPrivilegedClaims,functions:adminManageUser,functions:adminBulkUpdateUsersStatus,functions:moderateUserAction"

# [NOT EXECUTED] Group 2: RTDB Access Sync Triggers & Core Messaging (5)
firebase deploy --project madrasa-app-50d6c --only "functions:onChatWrittenSyncRtdb,functions:onUserWrittenSyncRtdb,functions:onMembershipWrittenSyncRtdb,functions:syncMyChatRtdbAccess,functions:sendNotification"

# [NOT EXECUTED] Group 3: Media Security, Attendance Batch & Account Privacy (9)
firebase deploy --project madrasa-app-50d6c --only "functions:getRecordingPlaybackUrl,functions:getProtectedMediaUrl,functions:setRecordingPublishState,functions:deleteRecordingSecurely,functions:markCourseAttendanceBatch,functions:processAccountDeletion,functions:submitSignedInDeletionRequest,functions:initiatePublicDeletionVerification,functions:verifyPublicDeletionRequest"

# [NOT EXECUTED] Group 4: Payments, Razorpay, Orgs, Leads & Agora (15)
firebase deploy --project madrasa-app-50d6c --only "functions:razorpayWebhook,functions:createRazorpayOrder,functions:verifyRazorpayPayment,functions:submitPaymentReference,functions:adminPaymentAction,functions:adminRefundPayment,functions:enrollInFreeCourse,functions:createOrganization,functions:updateOrganizationStatus,functions:recordManualPayment,functions:updateOrganizationSettings,functions:bulkImportStudents,functions:inviteUserToOrganization,functions:submitMadrasaLead,functions:generateAgoraToken"

# [NOT EXECUTED] Group 5: AI, Quizzes, Certificates, Course Delete, Teacher Access & Status/Onboarding (14)
firebase deploy --project madrasa-app-50d6c --only "functions:askAITutor,functions:generateAIFlashcards,functions:generateAIQuiz,functions:getQuizQuestions,functions:getQuizCategoryCounts,functions:submitQuiz,functions:generateCertificate,functions:deleteCourse,functions:claimTeacherAccessCode,functions:createOrganizationTeacher,functions:createStatusCheck,functions:reactToStatus,functions:retryStudentWelcomeMessage,functions:getWhatsAppProviderHealthCallable"

# [NOT EXECUTED] Group 6: Event-Driven Notification Triggers (10)
firebase deploy --project madrasa-app-50d6c --only "functions:onUserCreatedWelcomeTrigger,functions:onUserApprovalTrigger,functions:onSubmissionWrittenTrigger,functions:onLiveClassWrittenTrigger,functions:onLessonWrittenTrigger,functions:onAssignmentCreatedTrigger,functions:onCertificateIssuedTrigger,functions:onPaymentSubmittedNotifyAdminsTrigger,functions:onPrivacyRequestCreatedAlertTrigger,functions:onPendingStudentSignupNotifyAdminsTrigger"

# [NOT EXECUTED] Deploy RTDB rules, Storage rules, and Firestore composite indexes (safe before strict firestore.rules)
firebase deploy --project madrasa-app-50d6c --only database
firebase deploy --project madrasa-app-50d6c --only storage
firebase deploy --project madrasa-app-50d6c --only firestore:indexes
```

### Stage C & D — Mobile Rollout, Attendance Migration, Strict Firestore Rules & Media Revocation (`NOT EXECUTED`)
```powershell
# [NOT EXECUTED] Build updated Android release (after bumping versionCode >= 68 and registering Play App Signing SHA-256 in App Check)
Set-Location frontend
eas build --platform android --profile production

# [NOT EXECUTED] After staged Play Store adoption + setting min_version_code >= 68:
# Audit & backfill deterministic legacy attendance records, THEN deploy strict firestore.rules
node functions/scripts/auditAndMigrateAttendance.js
node functions/scripts/auditAndMigrateAttendance.js --apply
firebase deploy --project madrasa-app-50d6c --only firestore:rules

# [NOT EXECUTED] Finally scrub legacy tokenized media URLs and revoke static download tokens
node functions/scripts/migrateLegacyMediaUrls.js
node functions/scripts/migrateLegacyMediaUrls.js --apply
node functions/scripts/migrateLegacyMediaUrls.js --apply --revoke-tokens
```
