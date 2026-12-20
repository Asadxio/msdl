# SUFFAH — STAGED RELEASE RUNBOOK

**Project:** `madrasa-app-50d6c` (`com.madrasatussalikat.lilbanat`)  
**CRITICAL WARNING:** **ZERO commands in this runbook have been executed.** Every command is a templated procedure for an authorized owner/operator to run sequentially **only after `SUFFAH_PRODUCTION_PREFLIGHT_CHECKLIST.md` Gates A–F pass.** Never deploy all 58 functions at once or activate strict `firestore.rules` / `min_version_code` / `--revoke-tokens` out of order.

---

## Stage 1 — Confirm GCP Quota, Backups, IAM & Identity Baseline
1. Confirm `us-central1` CPU quota, Runtime SA (`TokenCreator` + `Secret Manager Secret Accessor`), and mandatory secrets per `SUFFAH_PRODUCTION_PREFLIGHT_CHECKLIST.md` Gates B & C.
2. Run pre-deployment Firestore backup export (`NOT EXECUTED`):
   ```powershell
   gcloud firestore export gs://<BACKUP_BUCKET>/pre-phase2-deploy-$(Get-Date -Format 'yyyyMMdd-HHmm') --project=madrasa-app-50d6c
   ```
3. Run read-only founder verification (`NOT EXECUTED`):
   ```powershell
   cd functions
   node scripts/manageSuperAdminClaims.js --verify --uid <FOUNDER_UID>
   ```
4. With explicit owner review, apply founder Custom Claims (and verify membership dry-run before `storage.rules` in Stage 3) (`NOT EXECUTED`):
   ```powershell
   node scripts/manageSuperAdminClaims.js --grant --uid <FOUNDER_UID> --org mslb-main --reason "Staged Phase 2 founder claims" --apply
   node scripts/auditAndNormalizeMemberships.js
   ```
   - **Checkpoint 1:** Firestore backup succeeded, Founder `emailVerified === true` and `super_admin: true` claim confirmed via `--verify`, and membership conflicts reviewed.

---

## Stage 2 — Deploy Additive Cloud Functions in Six Sequential Batches
> **STRICT DEPLOY RULE:** Deploy each batch one at a time from repo root. Wait for completion and check Cloud Functions logs for zero startup crashes before starting the next batch. **NEVER run a trailing `firebase deploy --only functions` or `functions:mslb-functions`** (would deploy all 58 concurrently, ~19.26+ vCPU overlap against `20 vCPU` quota). Build once first (`cd functions; npm run build`).

### Batch 1 — Auth, Claims & Admin User Management (`5` functions, Secrets: None)
```powershell
firebase deploy --project madrasa-app-50d6c --only functions:mslb-functions:syncUserCustomClaims,functions:mslb-functions:refreshMyPrivilegedClaims,functions:mslb-functions:adminManageUser,functions:mslb-functions:adminBulkUpdateUsersStatus,functions:mslb-functions:moderateUserAction
```
- **Verify:** Zero deploy errors; `v<=67` legacy users unaffected (additive callables).

### Batch 2 — RTDB Access Sync & Push Notifications (`5` functions, Secrets: None)
```powershell
firebase deploy --project madrasa-app-50d6c --only functions:mslb-functions:onChatWrittenSyncRtdb,functions:mslb-functions:onUserWrittenSyncRtdb,functions:mslb-functions:onMembershipWrittenSyncRtdb,functions:mslb-functions:syncMyChatRtdbAccess,functions:mslb-functions:sendNotification
```
- **Verify:** Must be live **before** Stage 3 `database.rules.json` deployment so RTDB `user_access` stays synchronized.

### Batch 3 — Signed Media, Attendance Batch & Account Privacy (`9` functions, Secrets: None / optional `PRIVACY_VERIFICATION_SECRET`)
```powershell
firebase deploy --project madrasa-app-50d6c --only functions:mslb-functions:getRecordingPlaybackUrl,functions:mslb-functions:getProtectedMediaUrl,functions:mslb-functions:setRecordingPublishState,functions:mslb-functions:deleteRecordingSecurely,functions:mslb-functions:markCourseAttendanceBatch,functions:mslb-functions:processAccountDeletion,functions:mslb-functions:submitSignedInDeletionRequest,functions:mslb-functions:initiatePublicDeletionVerification,functions:mslb-functions:verifyPublicDeletionRequest
```
- **Verify:** Test `getRecordingPlaybackUrl` / `getProtectedMediaUrl` smoke call with an approved test account; confirms `roles/iam.serviceAccountTokenCreator` works (no signing failure).

### Batch 4 — Commerce, Organizations & Agora (`15` functions, Secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `AGORA_CREDENTIALS_JSON`)
```powershell
firebase deploy --project madrasa-app-50d6c --only functions:mslb-functions:razorpayWebhook,functions:mslb-functions:createRazorpayOrder,functions:mslb-functions:verifyRazorpayPayment,functions:mslb-functions:submitPaymentReference,functions:mslb-functions:adminPaymentAction,functions:mslb-functions:adminRefundPayment,functions:mslb-functions:enrollInFreeCourse,functions:mslb-functions:createOrganization,functions:mslb-functions:updateOrganizationStatus,functions:mslb-functions:recordManualPayment,functions:mslb-functions:updateOrganizationSettings,functions:mslb-functions:bulkImportStudents,functions:mslb-functions:inviteUserToOrganization,functions:mslb-functions:submitMadrasaLead,functions:mslb-functions:generateAgoraToken
```
- **Verify:** Confirm Razorpay & Agora secret bindings attach cleanly (`~4.98 vCPU` peak overlap during batch); verify `/api/madrasa-lead` health if used.

### Batch 5 — AI Tutor, Quizzes, Certificates & Operations (`14` functions, Secrets: `GEMINI_API_KEY` + optional WhatsApp/SMTP)
```powershell
firebase deploy --project madrasa-app-50d6c --only functions:mslb-functions:askAITutor,functions:mslb-functions:generateAIFlashcards,functions:mslb-functions:generateAIQuiz,functions:mslb-functions:getQuizQuestions,functions:mslb-functions:getQuizCategoryCounts,functions:mslb-functions:submitQuiz,functions:mslb-functions:generateCertificate,functions:mslb-functions:deleteCourse,functions:mslb-functions:claimTeacherAccessCode,functions:mslb-functions:createOrganizationTeacher,functions:mslb-functions:createStatusCheck,functions:mslb-functions:reactToStatus,functions:mslb-functions:retryStudentWelcomeMessage,functions:mslb-functions:getWhatsAppProviderHealthCallable
```
- **Verify:** Smoke-check `getQuizCategoryCounts` / `getQuizQuestions` and `GEMINI_API_KEY` binding.

### Batch 6 — Firestore Event Triggers (`10` functions, Secrets: Optional WhatsApp/SMTP)
```powershell
firebase deploy --project madrasa-app-50d6c --only functions:mslb-functions:onUserCreatedWelcomeTrigger,functions:mslb-functions:onUserApprovalTrigger,functions:mslb-functions:onSubmissionWrittenTrigger,functions:mslb-functions:onLiveClassWrittenTrigger,functions:mslb-functions:onLessonWrittenTrigger,functions:mslb-functions:onAssignmentCreatedTrigger,functions:mslb-functions:onCertificateIssuedTrigger,functions:mslb-functions:onPaymentSubmittedNotifyAdminsTrigger,functions:mslb-functions:onPrivacyRequestCreatedAlertTrigger,functions:mslb-functions:onPendingStudentSignupNotifyAdminsTrigger
```
- **Checkpoint 2:** All 58 Cloud Functions active in `us-central1`, zero crash loops in Cloud Logging, `v<=67` clients still functioning normally.

---

## Stage 3 — Deploy RTDB Rules, Storage Rules & Firestore Indexes *(DO NOT Deploy `firestore.rules` Yet)*
> **PRECONDITION:** Run membership normalization apply (WITHOUT `--prune-legacy`) if Stage 1 dry-run found legacy colon-keyed memberships (`node functions/scripts/auditAndNormalizeMemberships.js --apply`) so active uploaders pass `storage.rules` org-membership checks!

```powershell
firebase deploy --project madrasa-app-50d6c --only database,storage,firestore:indexes
```
- **Checkpoint 3:** Verify in Firebase Console -> Firestore -> Indexes that all new composite indexes finish building (`Status: Enabled`) before testing `v68` client queries in Stage 5. Confirm existing `v67` clients still read Firestore normally (legacy `firestore.rules` untouched).

---

## Stage 4 — Build Updated Android Release (`versionCode >= 68`)
1. Bump `frontend/app.json` (`expo.version` e.g. `"1.0.28"`, `expo.android.versionCode: 68`) and synchronize `frontend/android/app/build.gradle` (`versionCode 68`, `versionName "1.0.28"`) if building locally or verify `eas.json` (`production.autoIncrement: true`).
2. Confirm Firebase App Check Android registration with Play App Signing SHA-256 is complete and enforcement is **OFF**.
3. Run EAS internal/production AAB build (`NOT EXECUTED`):
   ```powershell
   cd frontend
   eas build --platform android --profile production
   ```
- **Checkpoint 4:** Signed AAB produced with `versionCode >= 68`, `com.madrasatussalikat.lilbanat`, `@react-native-firebase/app-check@26.4.0` linked, App Check enforcement still OFF.

---

## Stage 5 — Internal Testing (`Play Console Internal Track`)
1. Upload AAB (`versionCode >= 68`) to **Google Play Console -> Testing -> Internal testing**.
2. Test end-to-end with **disposable test accounts** (Student, Teacher, Org Admin, Super Admin):
   - Sign in, email verification, `refreshMyPrivilegedClaims`.
   - Enroll in test course -> upload & play private audio/live-class recording (`getRecordingPlaybackUrl`, `getProtectedMediaUrl`).
   - Teacher attendance batch marking & aligned `attendance` queries (`organization_id`, `course_id`, `marked_by_uid`).
   - Org Admin user approval/suspension via `adminManageUser` (verify admin cannot elevate self to `super_admin`).
   - Enroll & test MFA on Founder / Super Admin account (optional `enforce_super_admin_mfa = true` ONLY after second factor verified).
   - AppLock & Taharat PIN flows (`expo-secure-store`).
- **Checkpoint 5:** Zero regressions across student/teacher/admin flows.

---

## Stage 6 — Verify Play Integrity & App Check on Certified Physical Device
1. Install Internal Testing build from Google Play Store onto a **Google Play-certified physical Android device**.
2. Inspect device logs / Firebase App Check console: confirm real `PlayIntegrity` token acquisition succeeds without `IntegrityServiceException` and calls to Firestore/Functions attach valid `X-Firebase-AppCheck` headers.
3. Confirm Firebase App Check backend enforcement remains **OFF**.
- **Checkpoint 6:** Certified hardware Play Integrity verification passed.

---

## Stage 7 — Controlled Rollout (`Play Console Staged Percentage`)
1. Promote tested AAB from Internal Testing to **Production -> Staged rollout** (recommended: `10% -> 25% -> 50% -> 100%` across 3–7 days).
2. Keep App Check **UNENFORCED** and legacy `firestore.rules` **ACTIVE** throughout staged rollout so `v<=67` users experience zero disruption.

---

## Stage 8 — Verify Client Adoption & Telemetry
1. Monitor **Play Console -> Statistics / Crashlytics** and **Firebase App Check -> APIs -> Request Metrics** for `7–14 days` (until `v>=68` reaches target adoption and Crashlytics crash-free rate stays >= 99.5%).
2. Confirm App Check `Verified` request percentage climbs cleanly alongside `v>=68` adoption.
- **Checkpoint 8:** Target rollout reached `100%` on Play Store and `v68+` is live across regions.

---

## Stage 9 — Run Attendance Migration in Dry-Run Mode
```powershell
cd functions
node scripts/auditAndMigrateAttendance.js
```
- Capture full JSON output (counts: `wouldMigrateCount`, `unmappableCount`, sample IDs) without modifying data.

---

## Stage 10 — Review Dry-Run Output & Approve `--apply` Separately
1. Owner reviews Stage 9 report: confirm deterministic mappings are accurate and review any `unmappableCount` rows.
2. With explicit Owner sign-off and a fresh Firestore export (`gcloud firestore export ...`), execute idempotent apply (`NOT EXECUTED`):
   ```powershell
   node scripts/auditAndMigrateAttendance.js --apply
   ```
- **WARNING (Client Writer Overlap):** Because `v<=67` is not yet blocked until Stage 11, any remaining `v<=67` user marking attendance between Stage 10 and Stage 11 could write a new legacy document. Handle that cleanly in Stage 11.5 below!

---

## Stage 11 — Enable `min_version_code >= 68` *(Only After Play Store 100% Adoption Evidence)*
1. Verify `versionCode >= 68` is downloadable for 100% of users on Google Play Store (no user locked out without an available update).
2. Update Firestore document `app_settings/version_control`:
   - `min_version_code: 68`
   - `min_version: "1.0.28"` *(matching released versionName)*
3. Wait 24–48 hours (and re-run **Stage 11.5 Catch-Up Guard**):
   ```powershell
   # Confirm zero post-Stage-10 v67 attendance rows slipped in before activating strict rules
   node scripts/auditAndMigrateAttendance.js
   # If any late mappable rows > 0 after v67 drain, run explicit owner-approved idempotent pass:
   # node scripts/auditAndMigrateAttendance.js --apply
   ```
- **Checkpoint 11:** Zero active `v<=67` attendance writers remain; post-cutover dry-run confirms `wouldMigrateCount === 0`.

---

## Stage 12 — Deploy Strict `firestore.rules`
**Preconditions ALL Verified (`[x]`):**
- Founder custom claims active (`--verify` passed).
- `auditAndNormalizeMemberships.js` normalized cleanly (keep `--prune-legacy` OFF for safety period).
- `firestore.indexes.json` live (`Enabled`).
- Stages 10 & 11.5 attendance migration completed.
- `min_version_code >= 68` active.

Deploy strict rules (`NOT EXECUTED`):
```powershell
firebase deploy --project madrasa-app-50d6c --only firestore:rules
```
- **Checkpoint 12:** Immediately smoke-test Student, Teacher (attendance list/create), Assistant Teacher, Org Admin (`adminManageUser`), and Super Admin on `v68+` production build. Keep `SUFFAH_PRODUCTION_ROLLBACK_PLAN.md` open during the first 2 hours.

---

## Stage 13 — Legacy Media Token Revocation & Final Enforcement *(Optional, Strictly Final)*
Execute ONLY after `v<=67` traffic is zero, all active media plays smoothly via `getRecordingPlaybackUrl` / `getProtectedMediaUrl`, Cloud Storage Object Versioning/backup is verified, and Owner explicitly approves irreversible revocation:
1. Run dry-run first (`NOT EXECUTED`):
   ```powershell
   cd functions
   node scripts/migrateLegacyMediaUrls.js
   ```
2. Run Firestore `file_url` cleanup WITHOUT token revocation first (`--apply` only — confirm 0 playback complaints for 24–48h) (`NOT EXECUTED`):
   ```powershell
   node scripts/migrateLegacyMediaUrls.js --apply
   ```
3. ONLY with separate explicit Owner authorization and verified GCS metadata backup, revoke legacy GCS download tokens (`NOT EXECUTED`):
   ```powershell
   node scripts/migrateLegacyMediaUrls.js --apply --revoke-tokens
   ```
4. **App Check Enforcement Decision (Separate Gate):** ONLY after 7–14 days of clean `v>=68` metrics (`Verified` requests approaching 100%, zero legitimate failures), consider toggling App Check enforcement per-service (starting with Callable Functions -> Storage -> Firestore/RTDB) in Firebase Console.
