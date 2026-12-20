# SUFFAH — PHASE 2 PRODUCTION DEPLOYMENT CHECKLIST
**Project:** SUFFAH — Madrasatu-s-Salikat Lil Banat (`com.madrasatussalikat.lilbanat`, Firebase Project `madrasa-app-50d6c`)  
**Policy:** Follow this sequence strictly when ready to roll out Phase 2. **Do NOT skip pre-deployment verification or deploy out of order.**

---

## Phase A — Pre-Deployment Prerequisites (Must Be Completed BEFORE Any Deploy)

- [ ] **A1. Owner Approval & IAM Check:** Confirm the Cloud Functions runtime service account in `madrasa-app-50d6c` has `roles/iam.serviceAccountTokenCreator` so `getRecordingPlaybackUrl` and `getProtectedMediaUrl` V4 `getSignedUrl()` calls succeed without falling back.
- [ ] **A2. Mint Custom Claims First:** Run `node functions/scripts/manageSuperAdminClaims.js --verify` and `--grant --apply` for every founder / `super_admin` UID **before** deploying `firestore.rules` and `storage.rules` so super-admin Console/app access never depends on legacy hardcoded UIDs/emails.
- [ ] **A3. Verify Super Admin Email Verification:** Confirm all founder/super-admin, org admin, and teacher accounts in Firebase Auth have `emailVerified === true`.
- [ ] **A4. Explicit Fees Audit (OD-04):** Verify every active paid course document across all organizations has explicit fee fields in Firestore (and non-`mslb-main` paid courses do not rely on omitted defaults).
- [ ] **A5. Fresh Prebuild Verification (Android):** Because `react-native-maps` was uninstalled and `AndroidManifest.xml` / `app.json` updated, run a local/EAS clean Android native verification build (`assembleRelease` / `bundleRelease` dry validation in dedicated release window) to verify native dependency alignment and Masjid Finder navigation.

---

## Phase B — Backend Deployment Order (Safe Cutover Sequence)

Deploy **backend code BEFORE tightening storage/database rules** so older and newly added callables (`refreshMyPrivilegedClaims`, `syncUserCustomClaims`, `getProtectedMediaUrl`, updated `onMembershipWrittenSyncRtdb`, updated `verifyAuth`) are live first:

1. [ ] **B1. Deploy Cloud Functions First:**
   - Includes `syncUserCustomClaims`, `refreshMyPrivilegedClaims`, `getProtectedMediaUrl`, hardened `getRecordingPlaybackUrl`, hardened `createRazorpayOrder`, updated `rtdbAccessSync` triggers (`onUserWrittenSyncRtdb`, `onMembershipWrittenSyncRtdb`, `syncMyChatRtdbAccess`), and hardened `processAccountDeletion`.
   - Smoke-test `refreshMyPrivilegedClaims`, `getRecordingPlaybackUrl`, and `getProtectedMediaUrl` with a test student, test teacher, and super-admin account.
2. [ ] **B2. Sync RTDB `user_access` & `chat_access` State:**
   - Ensure active users have valid `user_access/{uid}` (`approved: true`, `org`) before enabling the stricter `database.rules.json` checks (verify `syncMyChatRtdbAccess` succeeds on client resume and existing suspended users have `approved: false`).
3. [ ] **B3. Deploy `database.rules.json`:**
   - Verify active chat participants can send/read messages, typing indicators, reactions, and read receipts, and verify a suspended test user is blocked immediately.
4. [ ] **B4. Deploy `firestore.rules`:**
   - Verify unauthenticated denial, student enrollment reads, teacher course content writes, org-admin isolation, and verified super-admin cross-org access.
5. [ ] **B5. Deploy `storage.rules`:**
   - Verify enrolled student playback works via `getRecordingPlaybackUrl`, suspended users cannot access `chat_media`, and Teacher A2 cannot overwrite/delete Teacher A1 credentials or recordings.

---

## Phase C — App Release, Data Migrations & Post-Deploy Controls

1. [ ] **C1. Publish Updated Mobile Client (`com.madrasatussalikat.lilbanat`):**
   - Release updated Android build containing `classRecordingCloud.ts` (`storage_path`-only publishing + fail-closed playback), Purdah `recordings.tsx`, `getProtectedMediaUrl` chat/credential resolution, `AuthContext` claims/MFA state, log sanitization, and removed `react-native-maps` / Maps API key.
2. [ ] **C2. Dry-Run Data Cleanup Audits (Wait for Client Adoption First):**
   - Run `node functions/scripts/auditAndNormalizeMemberships.js` (dry-run), review any conflicting `{org}:{uid}` vs `{org}_{uid}` pairs, then run `--apply` if clean.
   - Run `node functions/scripts/migrateLegacyMediaUrls.js` (dry-run), then `--apply` (wait until minimum supported app version enforces `getRecordingPlaybackUrl` / `getProtectedMediaUrl` before adding `--revoke-tokens`).
3. [ ] **C3. Google Maps Key & Optional MFA / App Check Rollout:**
   - Revoke or restrict the old Google Maps API key in Google Cloud Console (OD-11).
   - Enable `app_settings/security_policy.enforce_super_admin_mfa = true` **only after** testing enrolled second-factor sign-in for all founders/super-admins.
   - Complete Firebase Console App Check registration + native `@react-native-firebase/app-check` integration + monitoring window before toggling App Check enforcement.

---

## Phase D — Rollback Readiness

- Keep previous rules versions (`firestore.rules`, `storage.rules`, `database.rules.json`) tagged in Git and in Firebase Console Rules History for 1-click rollback if any production edge case triggers unexpected `PERMISSION_DENIED`.
- Keep Cloud Function revisions selectable in Google Cloud Run / Cloud Functions revision history.
- Never run `--revoke-tokens` on Storage files or delete legacy `{org}:{uid}` membership docs until rollback window closes safely.
