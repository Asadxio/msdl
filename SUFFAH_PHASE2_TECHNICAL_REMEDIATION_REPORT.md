# SUFFAH — PHASE 2 TECHNICAL REMEDIATION REPORT

**Product:** SUFFAH (`Madrasatu-s-Salikat Lil Banat`, Android Package: `com.madrasatussalikat.lilbanat`)  
**Repository:** `Asadxio/msdl`  
**Firebase Project:** `madrasa-app-50d6c`  
**Frontend Stack:** Expo SDK 54 (`~54.0.35`), React Native `0.81.5`, Firebase JS SDK v12 (`^12.15.0`)  
**Backend Stack:** Firebase Cloud Functions v2 (`firebase-functions ^7.3.2`, Node 22)  
**Overall Gate Decision:** **NOT PRODUCTION-READY** — Technical code remediation and emulator/unit regressions succeeded (`91/91` Jest suites, `9/9` Firebase Emulator suites), **but production deployment and Play/App Store release remain BLOCKED on pending owner console actions, App Check native rebuild/monitoring, and ordered backend-first cutover.**

---

## Classification Summary

| Finding / Task | Classification | Basis |
|---|---|---|
| **Task 1 — `FT61-04` Attendance Query & Client Alignment** | **PASS** | Split `attendance` `allow read` into `allow get` + static-analyzable `allow list`; aligned `teacherAcademics.ts` and `attendance.tsx`; `phase61` (`54/54`) and `ATT-LIST-01..06` (`6/6`) pass on real Firebase Emulators. *(Residual UI note on non-critical count listeners documented in §8.)* |
| **Task 2 — Firestore `users/{uid}` `allow update` 1,000-Expression Diagnostic** | **PARTIAL PASS** | Investigated & simplified `canUpdateUserDocument`, `isCallerSuperAdmin`, and optional field validators (`optStr`/`optNullStr`/`optBool`, etc.). Functional security **PASSES** (`RBAC-04`, `RBAC-05` allow valid updates with 0 warnings and fail-closed deny escalation/tampering), **but the 1,000-expression emulator diagnostic still fires on rejected `users/{uid}` updates** due to Firestore's combined rule-evaluation budget across admin + self validation branches (~33-key whitelist + nested role/org checks). |
| **Task 3 — App Check `CustomProvider` Bridge** | **PASS** *(Native Device Attestation: BLOCKED pending native rebuild & Play Integrity setup)* | Verified compatibility, installed `@react-native-firebase/app-check@26.4.0` (exact match to `@react-native-firebase/app@^26.4.0`), added config plugin to `frontend/app.json`, validated `npx expo config --type public`, and implemented Firebase JS SDK v12 `CustomProvider` bridge in `frontend/lib/appCheck.ts` with 9/9 Jest checks passing and `enforcedInBackend: false`. Live Play Integrity / App Attest hardware verification requires native APK/IPA rebuild and Firebase Console registration. |
| **Task 4 — Signed Media URL Security & Revocable Proxy Evaluation** | **PASS** *(Architectural 15-min bearer window documented)* | Audited `getRecordingPlaybackUrl`, `getProtectedMediaUrl`, and `extractFirebaseStoragePath` across all 9 criteria; documented the <=15-minute V4 signed URL revocation gap, Cloud Functions v2 32 MB vs 200 MB file constraint, and feasible upgrade path. |
| **Task 5 — Complete Regression Testing** | **PASS** | Frontend `tsc` (`0`), targeted ESLint (`0` errors), Expo public config (`0`), full Jest (`91/91` suites, `805/805` tests), Functions `build` (`0`), Functions `lint --quiet` (`0`), and all `9/9` Firebase Emulator suites exited `0`. |

---

## 1. Original Issues

From `SUFFAH_PHASE2_FINAL_CLOSURE_REPORT.md`:

1. **`FT61-04` Attendance Query Rejection (`firestore.rules` + `phase61_functional_truth.test.js`):** Static Firestore `list` query evaluation rejected valid teacher/assistant-teacher `attendance` list queries due to helper wrappers (`docOrgId`, `.get(..., '')`), misaligning rules, client queries, and test fixtures.
2. **Firestore 1,000-Expression Evaluation Warning (`firestore.rules` `users/{uid} allow update`):** Combined admin update, self update, founder/super-admin escalation guards, and 33-field schema validation exceeded Firestore's 1,000-expression evaluation limit when updates fell through to denial.
3. **Firebase App Check Native-to-JS Bridge Gap:** `@react-native-firebase/app-check` was not installed and Firebase JS SDK v12 (`@firebase/app-check@0.13.0`) on React Native lacked a `CustomProvider` bridging Play Integrity / App Attest tokens from native RNFB.
4. **Signed Media URL Verification & Proxy Evaluation (`recordingAccess.ts`):** Required end-to-end review of authorization, multi-tenant isolation, enrollment/ownership validation, path traversal prevention, expiration, legacy URL extraction, the 15-minute bearer URL limitation, and revocable media proxy feasibility.

---

## 2. Root Causes

1. **Task 1 (`FT61-04`):** Firestore's static query analyzer for `allow list` rules only proves constraints directly satisfied by query filters when the rule inspects concrete document fields (`resource.data.organization_id is string`, `resource.data.course_id is string`) rather than helper calls using Map `.get(key, default)` fallbacks (`docOrgId(resource.data)`, `resource.data.get('course_id', '')`). Additionally, `phase61_functional_truth.test.js` fixture `course_a1` did not stamp `assigned_teachers`, and client queries in `frontend/lib/teacherAcademics.ts` and `frontend/app/(tabs)/attendance.tsx` omitted `organization_id` (and for teachers in `attendance.tsx`, `course_id`/`marked_by_uid`) needed to pass strict tenant-isolated `allow list` evaluation.
2. **Task 2 (`users/{uid}` `allow update`):** Firestore enforces an aggregate **1,000-expression runtime ceiling** across all `allow update` predicates evaluated for a document write. Allowed writes short-circuit early with zero warnings, whereas **denied writes** (such as `RBAC-04` admin self-escalation or `RBAC-05` student `role`/`founder`/`status` tampering) must evaluate through every `||` branch (`isTenantAdmin(...)` + `isValidUserUpdateByAdmin()` with a 33-key whitelist and 28 scalar/timestamp validators + 4 `isValidSelfUserUpdate(uid)` branches including the 19-key pending completion check) before returning `false`. Empirical testing confirmed that splitting `allow update` into two separate rule statements still accumulates against the same 1,000-expression budget.
3. **Task 3 (App Check `CustomProvider`):** Without `@react-native-firebase/app-check` installed and bridged via Firebase JS SDK `CustomProvider`, native mobile builds lacked Play Integrity (Android) / App Attest (iOS) token forwarding to `firebase/firestore`, `firebase/functions`, `firebase/storage`, and `firebase/database` JS v12 clients. Furthermore:
   - `@react-native-firebase/app-check@26.4.0` uses RNFB v22+ modular exports (`ReactNativeFirebaseAppCheckProvider`, `initializeAppCheck`, `getToken`) rather than a default callable function.
   - Setting `globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN` on native causes `@firebase/app-check@0.13.0` to bypass `CustomProvider` and attempt a Web `/exchangeDebugToken` request.
   - Dynamic `await import('firebase/app-check')` fails inside Node Jest VMs lacking `--experimental-vm-modules`; `require('firebase/app-check')` works cleanly across Metro, Hermes, Node, and Jest.
4. **Task 4 (Signed Media URLs):** GCS V4 signed URLs (`X-Goog-Expires=900`, 15 minutes) are stateless bearer tokens once minted and cannot be individually revoked prior to expiry unless the backing Storage object is deleted or overwritten. Proxying whole media files through Cloud Functions v2 HTTP endpoints hits Cloud Functions' **32 MB response ceiling** vs `storage.rules`'s **200 MB (`209,715,200` bytes) audio recording limit**.

---

## 3. Files Changed

| File | Change Summary |
|---|---|
| [firestore.rules](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/firestore.rules) | Split `match /attendance/{attendanceId}` `allow read` (`L1665-1689`) into `allow get` + static-analyzable `allow list`; added `isCallerSuperAdmin()` (`L408`) and simplified optional scalar/timestamp validators (`optStr`, `optNullStr`, `optOrgStr`, `optTs`, `optNullTs`, `optBool` around `L167-190`) + unified `canUpdateUserDocument(uid)` (`L1536-1542`). |
| [teacherAcademics.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/teacherAcademics.ts) | Updated `fetchTeacherStudentRoster()` attendance query (`L433-453`) to resolve `resolveTeacherCourseOrgId(scope, cid)`, include `where('organization_id', '==', orgId)`, and batch `where('course_id', 'in', chunk)` in chunks of 10 so teacher attendance queries satisfy `allow list`. |
| [attendance.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/(tabs)/attendance.tsx) | Updated history `onSnapshot` query (`L204-229` & dependency array `L260`) to pass `where('organization_id', '==', currentOrg)` for admins and scope non-admin teachers by `where('organization_id', '==', currentOrg)` + `where('course_id', '==', selectedCourseId)` (or `where('marked_by_uid', '==', user.uid)` while course filter initializes). |
| [package.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/package.json) | Added exact dependency `"@react-native-firebase/app-check": "26.4.0"` matching existing `@react-native-firebase/app` & `@react-native-firebase/crashlytics` (`^26.4.0`). |
| [package-lock.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/package-lock.json) | Lockfile updated deterministically for `@react-native-firebase/app-check@26.4.0` (1 package added, zero unintended upgrades). |
| [app.json](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app.json) | Added `"@react-native-firebase/app-check"` Expo config plugin after `"@react-native-firebase/crashlytics"` (`L113-116`). |
| [appCheck.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/appCheck.ts) | Implemented `decodeAppCheckJwtExpMs()` and native-first `@react-native-firebase/app-check` initialization bridged to Firebase JS SDK v12 `CustomProvider`, preserving single `[DEFAULT]` app reuse, env-only dev debug tokens, retry on `provider-not-ready`, and `enforcedInBackend: false`. |
| [phase2_security_hardening.test.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/phase2_security_hardening.test.ts) | Added Section 6 unit tests covering `decodeAppCheckJwtExpMs()`, native-before-JS init order, Play Integrity / App Attest selection without hardcoded debug tokens, `provider-not-ready` retry, `already-initialized` idempotency, and empty-token rejection. |
| [phase2_enterprise_security.test.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/tests/phase2_enterprise_security.test.js) | Added `ATT-LIST-01`..`ATT-LIST-06` and extended `RBAC-04`/`RBAC-05` emulator assertions. |
| [phase61_functional_truth.test.js](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/tests/phase61_functional_truth.test.js) | Updated `course_a1` fixture (`setupFixtures`) to include `teacher_id: TEACHER_A.uid` and `assigned_teachers: [TEACHER_A.uid, ASSISTANT_TEACHER_A.uid]`. |

---

## 4. Exact Implementations

### Task 1 — `FT61-04` Attendance Query & Client Alignment
- **`firestore.rules` (`match /attendance/{attendanceId}`, `L1665-1689`):**
  - `allow get:` preserved existing per-document access (`student` own `user_id`, `isTenantAdmin(resourceOrgId())`, or `isTenantTeacherOrAdmin(resourceOrgId())` with course assignment / `marked_by_uid`).
  - `allow list:` requires `isSuperAdmin()`, OR `(isSignedIn() && resource.data.user_id == request.auth.uid)`, OR `(resource.data.organization_id is string && (isTenantAdmin(resource.data.organization_id) || (isTenantTeacherOrAdmin(resource.data.organization_id) && (resource.data.marked_by_uid == request.auth.uid || (resource.data.course_id is string && resource.data.course_id.size() > 0 && isTeacherAssignedToCourse(resource.data.course_id))))))`.
- **Client alignment:**
  - `fetchTeacherStudentRoster()` (`frontend/lib/teacherAcademics.ts`) groups course IDs per resolved org (`resolveTeacherCourseOrgId`) and queries `where('organization_id', '==', orgId), where('course_id', 'in', chunk), limit(500)`.
  - `AttendanceScreen` (`frontend/app/(tabs)/attendance.tsx`) queries `where('organization_id', '==', currentOrg), where('date', '==', selectedDate), orderBy('marked_at', 'desc'), limit(600)` for admins, and scopes teachers to `organization_id` + `course_id` (when selected) or `organization_id` + `marked_by_uid` (before course selection stabilizes).

### Task 2 — `users/{uid}` `allow update` Expression Investigation
- Inspected all combined branches in `match /users/{uid}` (`L1493-1545`): `canUpdateUserDocument(uid)` combining `isTenantAdmin(userOrgId(uid)) && isValidUserUpdateByAdmin()` OR `isValidSelfUserUpdate(uid)`.
- Preserved every privilege-escalation guard (`founder` immutability, blocking non-super-admin promotion to `admin`/`super_admin`, blocking admins from modifying their own role or founder users, self-update role/status/founder immutability).
- Added `isCallerSuperAdmin()` (`L408`) so `isValidUserUpdateByAdmin()` checks verified custom claims/founder authority without repeating full `isTenantAdmin` status predicates, and compacted `optStr`/`optNullStr`/`optOrgStr`/`optTs`/`optNullTs`/`optBool` (`L167-190`) using `.get(k, null)`.
- Verified empirically against the Firestore Emulator (`phase2_enterprise_security.test.js`):
  - **Allowed writes** (`RBAC-04` admin approving/suspending an Org A student; `RBAC-05` student updating own `avatar`): **ALLOW with 0 expression-limit warnings**.
  - **Denied writes** (`RBAC-04` admin setting `{ role: 'super_admin' }` / `{ founder: true }`; `RBAC-05` student setting `{ role: 'admin' }` / `{ founder: true }` / `{ status: 'suspended' }`): **DENY cleanly via fail-closed ceiling**, still logging `Unable to evaluate the expression as the maximum of 1000 expressions to evaluate has been reached. for 'update' @ L1542` because falling through both `isValidUserUpdateByAdmin()` (33 keys, 28 field validators) and `isValidSelfUserUpdate()` still crosses 1,000 AST/evaluation steps.
  - Per safety rules, no field validation or escalation guard was weakened merely to silence the denial diagnostic.

### Task 3 — App Check `CustomProvider` Bridge
- Verified compatibility across Expo SDK `~54.0.35`, React Native `0.81.5`, `@react-native-firebase/app@^26.4.0`, `@react-native-firebase/crashlytics@^26.4.0`, and `@firebase/app-check@0.13.0` (`firebase@^12.15.0`). `@react-native-firebase/app-check@26.4.0` peer dependencies (`expo: >=47.0.0`, `@react-native-firebase/app: 26.4.0`) matched cleanly and required zero additional dependencies.
- Added `"@react-native-firebase/app-check"` to `frontend/app.json` `"plugins"` and validated Expo config generation (`npx expo config --type public` -> exit `0`).
- Implemented native-to-JS bridge in `frontend/lib/appCheck.ts`:
  1. Confirms `@react-native-firebase/app-check` and the native `[DEFAULT]` `@react-native-firebase/app` instance (`getApps()` / `getApp()`, never creating a duplicate Firebase app).
  2. Configures `ReactNativeFirebaseAppCheckProvider` with `'playIntegrity'` on Android and `'appAttestWithDeviceCheckFallback'` on iOS (`'debug'` ONLY when `__DEV__` and `process.env.EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN` are set; never hardcoded in source).
  3. Initializes RNFB App Check first (`initializeAppCheck(rnfbApp, { provider, isTokenAutoRefreshEnabled: true })`).
  4. Registers Firebase JS SDK `CustomProvider` (`firebase/app-check`) delegating `getToken()` to RNFB `getToken(rnAppCheckInstance, false)`, retrying once (150 ms) on transient `appCheck/provider-not-ready`, decoding JWT `exp` via pure-JS `decodeAppCheckJwtExpMs()` (55-minute fallback for opaque tokens), handling `appCheck/already-initialized` idempotently, and never setting `globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN` on native.
  5. Preserves Web `ReCaptchaV3Provider` path and keeps `enforcedInBackend: false`.

### Task 4 — Signed Media URL Audit (`functions/src/recordings/recordingAccess.ts`)
Verified directly against `functions/src/recordings/recordingAccess.ts` (`L58-480`):

- **User authentication & tenant membership:** Both `getRecordingPlaybackUrl` (`L120-144`), `getProtectedMediaUrl` (`L215-319`), `setRecordingPublishState` (`L348-376`), and `deleteRecordingSecurely` (`L428-454`) enforce `requireAuthenticatedUser(request)` and resolve tenant isolation via `assertTenantMember(caller.uid, caller.email, orgId, allowedRoles, { emailVerified, customClaims })`.
  - *Observed nuance (`credential` self-read, `L295-302`):* When `mediaType === "credential"` and `resourceId === caller.uid`, the caller bypasses `assertTenantMember` and can still read their own uploaded teacher credential if authenticated; cross-user credential reads strictly require `assertTenantMember(..., ["admin", "super_admin"], authContext)`.
- **Course enrollment:** `getRecordingPlaybackUrl` (`L166-180`) checks canonical `enrollments/{caller.uid}:{courseId}` (`status === "active"`) for non-admin/non-teacher callers; unpublished (`!isPublished`) recordings are blocked unless admin, recording owner (`rec.teacher_id`), or co-teacher (`isAssignedTeacherForCourse`); soft-deleted recordings (`rec.is_deleted === true || rec.status === "deleted"`) are hidden from everyone except admins.
- **Recording / Submission / Payment Proof / Chat ownership & path validation:**
  - `getProtectedMediaUrl` rejects `..` traversal (`L220`), strips leading slashes, enforces resource-specific prefixes (`chat_media/${resourceId}/`, `teacher_credentials/${resourceId}/`), validates chat participant list / submission owner or course-teacher or admin / payment owner or admin, and matches recorded `storage_path`/`file_path`/`proof_path` or scoped user prefixes before calling `mintShortLivedSignedReadUrl`.
  - `mintShortLivedSignedReadUrl` (`L78-112`) checks `file.exists()` and mints 15-minute V4 read signed URLs (`expiresAtMs = Date.now() + 15 * 60 * 1000`), failing closed in production (`internalError`) if `getSignedUrl` throws (emulator fallback only runs when `isRunningInEmulator()` is true).
- **Legacy Firebase URL handling (`L58-76`, `L182-194`):** `extractFirebaseStoragePath()` validates `firebasestorage.googleapis.com` / `.firebasestorage.app` hostnames and `/o/` object paths before minting a short-lived 15-minute V4 signed URL instead of returning static download-token links. *(Note: non-Firebase external legacy URLs still return `mode: "legacy_external_url"` with a warning log at `L192-193` until migrated.)*

#### Remaining 15-Minute Bearer URL Limitation & Media Proxy Feasibility
- **Limitation:** Once minted, a GCS V4 signed URL remains valid at Google Cloud Storage until `expiresAtMs` (up to 15 minutes), even if the user is suspended, unenrolled, or the recording is unpublished 30 seconds later (`setRecordingPublishState` revokes legacy `firebaseStorageDownloadTokens`, not live V4 signatures).
- **Why a Cloud Functions v2 HTTP proxy is NOT recommended as a drop-in replacement:**
  1. **32 MB payload ceiling vs 200 MB recordings:** `storage.rules` (`L117`) allows recordings up to `209,715,200` bytes (200 MB), whereas Firebase Cloud Functions v2 / non-streaming HTTP responses cap at 32 MB.
  2. **Seeking / HTTP Range incompatibility cost:** `expo-av` issues multiple `Range: bytes=...` HTTP 206 requests during audio buffering and scrubbing; routing every byte-range request through a Cloud Function multiplies Auth/Firestore read verification calls, cold-start latency spikes, Cloud Run vCPU billing, and egress overhead.
  3. **Safe future architecture if sub-minute revocation is required:** Keep short-lived GCS V4 signed URLs (optionally reducing recording playback TTL from 15 min to **5 min**), or serve Purdah-critical long lectures as chunked encrypted HLS segments (`< 1 MB` per `.ts` segment) with short-lived segment/key authorization rather than proxying monolithic 200 MB audio blobs through Cloud Functions.

---

## 5. Security Impact

- Closed potential `allow list` static evaluation failures (`FT61-04`) for assistant teachers and teachers in both Firestore rules and client queries (`teacherAcademics.ts`, `attendance.tsx`) **without weakening tenant isolation or course assignment checks**.
- Preserved all privilege-escalation defenses, field whitelists, and fail-closed denial behavior on `users/{uid}` `allow update` (and documented why suppressing the 1,000-expression rejection warning via rule relaxation would be unsafe).
- Closed the native App Check gap at code and Expo plugin level so Android Play Integrity and iOS App Attest tokens can be forwarded seamlessly through Firebase JS SDK v12 `CustomProvider` without hardcoded debug tokens or backend enforcement lockouts.

---

## 6. Tests Executed

| Layer | Command | Scope |
|---|---|---|
| Frontend TypeScript | `npx tsc --noEmit` (in `frontend/`) | Full frontend TypeScript check |
| Frontend Targeted ESLint | `npx eslint lib/appCheck.ts lib/phase2_security_hardening.test.ts lib/teacherAcademics.ts "app/(tabs)/attendance.tsx"` | All modified frontend source & test files |
| Expo Config Validation | `npx expo config --type public` (in `frontend/`) | Resolved Expo SDK 54 plugin & native config graph |
| Frontend Full Jest | `npx jest --silent` (in `frontend/`) | Complete frontend unit & security test suite |
| Functions Build | `npm run build` (in `functions/`) | Full Cloud Functions TypeScript compilation (`tsc`) |
| Functions Lint | `npm run lint -- --quiet` (in `functions/`) | Full Cloud Functions TS & JS ESLint check |
| Firebase Emulators (9 suites) | `firebase-tools emulators:exec --project madrasa-app-50d6c --only auth,firestore,database,storage` | Live local Auth (`9099`), Firestore (`8080`), RTDB (`9000`), Storage (`9199`) emulators |

---

## 7. Test Results

### Build, Config, Lint & Jest
- **Frontend `tsc --noEmit`:** **PASS** (`exit 0`)
- **Frontend targeted ESLint:** **PASS** (`exit 0` — `0 errors`, `16 warnings`: pre-existing unused-var/exhaustive-deps warnings plus `@typescript-eslint/no-require-imports` on dynamic/test `require()` calls)
- **Expo public config (`npx expo config --type public`):** **PASS** (`exit 0`)
- **Frontend full Jest (`npx jest --silent`):** **PASS** — **91/91 suites passed, 805/805 tests passed, 0 failed, 0 skipped** (includes 9/9 tests in `lib/phase2_security_hardening.test.ts` and `lib/phase70b_teacher_workflow.test.ts`)
- **Functions `npm run build`:** **PASS** (`exit 0`)
- **Functions `npm run lint -- --quiet`:** **PASS** (`exit 0`)

### Real Firebase Emulator Suites (`OVERALL_EMU_EXIT=0`)
1. `tests/phase2_enterprise_security.test.js`: **PASS** — `19 PASSED | 0 FAILED` (`EXIT=0`, includes `ATT-LIST-01..06` and `RBAC-01..05`)
2. `tests/phase53_1_emulator_suite.test.js`: **PASS** — `25 PASSED | 0 FAILED` (`EXIT=0`)
3. `tests/phase61_functional_truth.test.js`: **PASS** — `54 PASSED | 0 FAILED (TOTAL 54)` (`EXIT=0`)
4. `tests/phase_master_p1_emulator_security.test.js`: **PASS** — `17 PASSED | 0 FAILED` (`EXIT=0`)
5. `tests/phase_master_p2_rtdb_emulator.test.js`: **PASS** — `4 PASSED | 0 FAILED` (`EXIT=0`)
6. `tests/phase79_recordings_real_emulator.test.js`: **PASS** — `33 PASSED | 0 FAILED` (`EXIT=0`)
7. `tests/account_deletion_lifecycle.test.js`: **PASS** — `24/24 ASSERTIONS PASSED` (`EXIT=0`; live Auth `9099` + Firestore `8080` emulators with `MockStorageBucket` fault-injection harness)
8. `tests/processAccountDeletion_security.test.js`: **PASS** — `Guard 1..6` all `[PASS]` (`EXIT=0`)
9. `tests/public_account_deletion_verification.test.js`: **PASS** — `5/5 PASSED` (`EXIT=0`)

---

## 8. Remaining Limitations

1. **Firestore 1,000-Expression Rejection Diagnostic on `users/{uid}` `allow update`:** Allowed admin/self writes succeed with `0` warnings, while denied writes evaluate all combined branches down to `false` and trigger the 1,000-expression ceiling message (`L1542`). Safe long-term elimination requires moving admin user-status/role/moderation writes to an Admin SDK Cloud Function so `firestore.rules` `users/{uid} allow update` only needs self-profile validation.
2. **Legacy Non-Super-Admin `mslb-main` Dashboard Count Queries:** `TeacherDashboard.tsx` (`L329-343`), `about.tsx` (`L468-471`), and `AdminDashboard.tsx` / `analytics.tsx` retain `isDefaultOrg` legacy `attendance` queries omitting `organization_id` / `course_id` to support historical untagged `mslb-main` records; non-super-admin callers in `attendance` `allow list` require `organization_id` (and for teachers, `course_id` or `marked_by_uid`). Backfilling `organization_id: 'mslb-main'` on legacy attendance docs will allow uniform `where('organization_id', '==', ...)` filtering everywhere.
3. **15-Minute V4 Signed URL Window & External Legacy URLs:** V4 signed URLs remain usable for up to 15 minutes until expiration, and unmigrated non-Firebase external `file_url` recordings still resolve via `legacy_external_url`.
4. **Native Device Play Integrity / App Attest Runtime Verification:** Jest tests verify the JS-to-RNFB `CustomProvider` bridge with mocks; actual Google Play Integrity / Apple App Attest token minting on physical/emulator native binaries is **NOT YET TESTED** because native prebuild/ASM binary regeneration and Firebase Console App Check app registration have not been run.

---

## 9. Dependencies Added or Changed

| Package | Version | Scope | Notes |
|---|---|---|---|
| `@react-native-firebase/app-check` | `26.4.0` (exact) | `frontend/package.json`, `frontend/package-lock.json` | Matches existing `@react-native-firebase/app@^26.4.0` and `@react-native-firebase/crashlytics@^26.4.0`; `peerDependencies`: `expo >= 47.0.0`, `@react-native-firebase/app: 26.4.0`; added `1` package with zero transitive bloat. |

---

## 10. Owner Actions Still Pending

Carried forward from `SUFFAH_PHASE2_OWNER_ACTION_REQUIRED.md`:

1. **OD-12 — Mint Super Admin Custom Claims BEFORE Deploying Tightened Rules:**
   Run `node functions/scripts/manageSuperAdminClaims.js --verify --email <founder-email>` and `--grant --email <founder-email> --apply` (keep break-glass workflow ready).
2. **OD-12 — Enroll MFA & Activate Policy Flag Carefully:**
   Enable SMS/TOTP MFA in Firebase Console, enroll founder/super-admin second factors, verify sign-in, and only then set `app_settings/security_policy.enforce_super_admin_mfa = true`.
3. **OD-11 — Revoke / Restrict Exposed Google Maps API Key:**
   Revoke or strictly restrict the old `AIzaSy...` key in Google Cloud Console (`madrasa-app-50d6c`).
4. **Section 6 — Register & Monitor Firebase App Check Before Enforcing:**
   Rebuild native Android/iOS binaries so `@react-native-firebase/app-check@26.4.0` native code is linked, register Play Integrity (Play App Signing SHA-256) and App Attest in Firebase Console, monitor verified requests for **7-14 days**, and only then enable enforcement.
5. **Sections 2 & 5 — Run Dry-Run Data Migrations:**
   Run `node functions/scripts/auditAndNormalizeMemberships.js` and `node functions/scripts/migrateLegacyMediaUrls.js` in dry-run first; apply `--revoke-tokens` ONLY after active clients adopt `getRecordingPlaybackUrl` / `getProtectedMediaUrl`.
6. **OD-04 — Audit Non-MSLB Explicit Course Fees:** Ensure non-`mslb-main` paid courses define explicit positive fee fields in Firestore.
7. **Section 2 — Verify Service Account Token Creator IAM:** Confirm Cloud Functions runtime SA holds `roles/iam.serviceAccountTokenCreator` so production GCS V4 `getSignedUrl()` succeeds.

---

## 11. Production Deployment Blockers

1. **Custom Claims Not Yet Minted in Production (`madrasa-app-50d6c`):** Deploying `firestore.rules` / `storage.rules` prior to minting super-admin custom claims could impact founder admin tooling if fallback claims aren't live.
2. **Strict Deployment Cutover Sequence Required:** Per `SUFFAH_PHASE2_PRODUCTION_DEPLOYMENT_CHECKLIST.md`, Cloud Functions must deploy **before** `database.rules.json`, `firestore.rules`, and `storage.rules`, and **before** any legacy token revocation.
3. **Cloud Functions SA `roles/iam.serviceAccountTokenCreator` Verification:** Required in production before `getRecordingPlaybackUrl` / `getProtectedMediaUrl` can mint V4 signed URLs (production code intentionally fails closed without it).
4. **Native Client Rebuild Required for Play Integrity App Check & Maps Removal:** Existing store binaries do not yet contain `@react-native-firebase/app-check@26.4.0` native linking or updated `AndroidManifest.xml`/`app.json`.
5. **App Check Enforcement Must Remain OFF Until Console Registration & Monitoring Complete:** Enforcing App Check in Firebase Console prematurely would lock out installed users and un-rebuilt clients.
