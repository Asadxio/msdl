# SUFFAH — PRODUCTION ROLLBACK & INCIDENT RESPONSE PLAN

**Project:** `madrasa-app-50d6c` (`com.madrasatussalikat.lilbanat`)  
**Principle:** Stabilize user access immediately using the fastest non-destructive toggle before diagnosing root cause. Never drop backups, never execute `--prune-legacy` or `--revoke-tokens` during an incident, and keep `enforce_super_admin_mfa` / `App Check` / `min_version_code` independently reversible.

---

## 1. Incident Severity Triggers & Immediate Triage

| Severity | Trigger Condition | Immediate First Response |
| :--- | :--- | :--- |
| **SEV-1 (Critical Auth / Lockout)** | Legitimate Super Admin / Org Admin locked out after Claims/MFA change, OR widespread `permission-denied` after strict `firestore.rules` cutover | Revert `firestore.rules` in Console History (60s) AND/OR set `app_settings/security_policy.enforce_super_admin_mfa = false`; run break-glass/verify script if super-admin claim stripped. |
| **SEV-1 (Client Mass Lockout / Crash)** | `v68+` crashes on launch OR `min_version_code >= 68` blocks users who cannot download update OR App Check blocks valid devices | Halt Play Console rollout, set `app_settings/version_control.min_version_code = 67`, toggle App Check **Unenforce** in Firebase Console. |
| **SEV-2 (Media / Storage Breakage)** | Recording playback fails across `v68+` (`internal` signing error) OR `storage.rules` blocks valid uploads | Verify Runtime SA `roles/iam.serviceAccountTokenCreator`; revert `storage.rules` via Firebase Console History; halt `migrateLegacyMediaUrls.js`. |
| **SEV-2 (Function Regression)** | Specific Cloud Function batch throws `500` / trigger errors / Razorpay webhook failures | Re-deploy previous known-good Git commit for only the affected batch (do NOT run global 58-function deploy). |

---

## 2. Component-by-Component Rollback Procedures

### 2.1 App Check Enforcement *(Instant — < 15 seconds)*
- **Action:** Open **Firebase Console -> Build -> App Check -> APIs** -> switch affected service (**Cloud Firestore**, **Cloud Storage**, **Cloud Functions**, **Realtime Database**) back to **Unenforced**.
- **Rollback Characteristics:** Instant, zero redeploy needed, preserves client tokens for telemetry.

### 2.2 Minimum Client Version Force-Update (`min_version_code`) *(Instant — < 15 seconds)*
- **Action:** Open **Firebase Console -> Firestore Database -> `app_settings/version_control`** -> update `min_version_code` from `68` back to `67` (and `min_version` to `"1.0.27"`).
- **Notes:** `frontend/lib/versionCheck.ts` fetches `app_settings/version_control` dynamically on app start; offline clients already fail open.

### 2.3 Super-Admin MFA Policy Enforcement & Founder Claims Recovery *(Fast)*
- **If MFA blocks legitimate founder login/callable execution:**
  1. Update Firestore **`app_settings/security_policy`** -> set `enforce_super_admin_mfa: false` (allows verified email + `super_admin` claims while MFA enrollment is repaired).
- **If founder custom claims were accidentally revoked or mismatched (`manageSuperAdminClaims.js`):**
  1. First inspect (`NOT EXECUTED`):
     ```powershell
     cd functions
     node scripts/manageSuperAdminClaims.js --verify --uid <FOUNDER_UID>
     ```
  2. Restore via break-glass or explicit grant (`NOT EXECUTED`):
     ```powershell
     node scripts/manageSuperAdminClaims.js --break-glass --uid <BACKUP_FOUNDER_UID> --org mslb-main --reason "Emergency incident recovery" --apply
     # Or restore primary founder:
     node scripts/manageSuperAdminClaims.js --grant --uid <FOUNDER_UID> --org mslb-main --reason "Restore primary founder claims" --apply
     ```
  3. Founder signs out and signs back in (or invokes `refreshMyPrivilegedClaims`) to mint fresh ID token claims.
- **Note:** `syncUserCustomClaims` automatically blocks demoting the last remaining active `super_admin`.

### 2.4 Strict `firestore.rules`, `storage.rules` & `database.rules.json` *(Fast — < 1 minute)*
- **Fastest Option (Firebase Console):**
  - **Firestore / Storage / RTDB -> Rules -> Version History -> Select pre-Phase-2 deployment revision -> Restore / Publish.**
- **Git-Tag CLI Option (`NOT EXECUTED`):**
  ```powershell
  # Check out pre-phase2 git tag in a clean temporary worktree (preserve current work)
  git worktree add ../msdl-rollback pre-phase2-deploy-<YYYYMMDD>
  cd ../msdl-rollback
  firebase deploy --project madrasa-app-50d6c --only firestore:rules
  # Or storage / database as needed:
  # firebase deploy --project madrasa-app-50d6c --only storage
  # firebase deploy --project madrasa-app-50d6c --only database
  ```
- **Caveat:** If `database.rules.json` caused RTDB denial due to stale `user_access`, either restore `database.rules.json` OR trigger `syncMyChatRtdbAccess` / inspect Group 2 triggers.

### 2.5 Cloud Functions (6-Batch Isolated Rollback)
Never roll back all 58 functions in one command (risks `us-central1` quota breach). Identify the faulty batch and deploy ONLY that batch from the pre-Phase-2 Git tag worktree (or Cloud Run revision traffic routing!):
- **Fastest Zero-Build Option (Google Cloud Run Revision Rollback):**
  1. Open **GCP Console -> Cloud Run (`us-central1`)** -> click the failing function service (v2 functions are Cloud Run services).
  2. Go to **Revisions** tab -> select the prior healthy revision -> **Manage Traffic -> 100%** to previous revision -> **Save**. *(Routes traffic back in seconds without recompiling or hitting Cloud Build CPU limits!)*
- **CLI Batch Redeploy (`NOT EXECUTED`):**
  Deploy ONLY the specific faulty function name(s) from the clean pre-release Git worktree:
  ```powershell
  firebase deploy --project madrasa-app-50d6c --only functions:mslb-functions:<comma_separated_affected_functions>
  ```

### 2.6 Android Mobile App Release (Google Play Console)
- **During Staged Rollout (< 100%):** Google Play Console -> **Production -> Manage track -> Halt rollout** (immediately stops new devices from receiving `v68`).
- **After 100% Rollout:** Google Play does **not** permit downgrading `versionCode` in-place. Must either:
  1. Hotfix `frontend/` -> bump to **`versionCode: 69`** -> release to Play Production, OR
  2. Disable forced updates via `app_settings/version_control.min_version_code = 67` if a quick client workaround exists, OR
  3. Use `expo-updates` OTA **ONLY** for pure JS/TS fixes (never for native module or App Check native configuration fixes, because `app.json` uses `runtimeVersion.policy: "appVersion"` so JS bundles are tied to matching native `version`!).

---

## 3. Data Migration Rollback & Irreversibility Boundaries

| Operation | Rollback Method | Data Loss / Irreversibility Risk |
| :--- | :--- | :--- |
| **`auditAndNormalizeMemberships.js --apply`** *(without `--prune-legacy`)* | **SAFE:** Canonical `{orgId}_{uid}` docs coexist alongside preserved `{orgId}:{uid}` docs. Revert by deleting newly stamped normalized docs ONLY from pre-apply Firestore export diff if ever needed; existing data intact. | **Reversible / Low Risk** (so long as `--prune-legacy` was NOT used). |
| **`auditAndNormalizeMemberships.js --apply --prune-legacy`** | **BACKUP-DEPENDENT:** Deleted `{orgId}:{uid}` documents are gone; must restore `organization_memberships` collection from `gs://<BACKUP_BUCKET>/pre-phase2-deploy-*`. | **IRREVERSIBLE WITHOUT EXPORT BACKUP.** |
| **`auditAndMigrateAttendance.js --apply`** | Documents updated in-place contain `migrated_from_legacy_attendance: true` & `migrated_at`. Restore original `organization_id` / `course_id` state from pre-migration `gcloud firestore export` if deterministic mapping discrepancy is found. | **Reversible with Export Backup** (adds missing valid IDs; never overwrites valid values). |
| **`migrateLegacyMediaUrls.js --apply`** *(without `--revoke-tokens`)* | **BACKUP-DEPENDENT:** Clearing `file_url: ""` breaks any `v<=67` bearer-URL fallback reader. Restore Firestore docs from pre-migration export (underlying GCS tokens are still intact!). | **Requires Firestore Backup** for `file_url` strings if reverted to `v<=67`. |
| **`migrateLegacyMediaUrls.js --apply --revoke-tokens`** | **PERMANENTLY IRREVERSIBLE FOR COPIED URLS:** Revoking/rotating `firebaseStorageDownloadTokens` invalidates all historic tokenized HTTPS URLs forever. Even restoring Firestore `file_url` from export will fail unless matching GCS object metadata tokens were backed up or regenerated cleanly for `getRecordingPlaybackUrl` / `getProtectedMediaUrl`. | **STRICTLY IRREVERSIBLE.** Never run until `v<=67` is retired, backups verified, and Owner approves explicitly. |

### Emergency Firestore Collection Restore (`NOT EXECUTED` — Reference Only)
```powershell
# Restoring specific collections requires exact collection-ids to limit blast radius:
gcloud firestore import gs://<BACKUP_BUCKET>/pre-phase2-deploy-<TIMESTAMP> --collection-ids=attendance,organization_memberships --project=madrasa-app-50d6c
```
*(Always confirm scope with Owner before running any `gcloud firestore import`, as document state modified after the export timestamp in restored collections will be overwritten.)*
