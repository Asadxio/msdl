# SUFFAH — Security, Privacy & Reliability Audit (Phase 5)

*Zero secrets or private keys are included in this report. Findings reflect strictly verified files.*

---

## 1. Authentication, Identity & Access Control

### 1.1 Hardcoded Founder Allowlists
- `ARCHITECTURAL RISK`: Founder emails (`sumraftm@gmail.com`, `xioasad@gmail.com`) and founder UIDs (`UYRU5CPF9jTf5FktUSVdRrxng7h2`, `qtdrDkqcHXSMDZpJe0YeWq1fBtJ2`) grant elevated `isOwner()` / `isFounder()` / `isSuperAdmin()` bypasses directly inside:
  - `firestore.rules:28-42` (even bypassing email verification requirement in `isVerified()`!)
  - `storage.rules:12,29`
  - `frontend/lib/founderPolicy.ts`
- **Risk:** Compromising either founder email grants unrevoked cross-tenant super-admin access without requiring `organization_memberships` or custom Auth claims (`request.auth.token.super_admin`). Recommend migrating to **Firebase Custom Claims + MFA (`enrolledFactors`)** while keeping an emergency break-glass claim.

### 1.2 Local App Lock Security (`frontend/lib/appLock.ts`)
- **`VERIFIED DEFECT` — Weak Client PIN Hashing & Unencrypted Storage (`appLock.ts:15-17,158-163`):**
  - The 4-digit PIN is hashed via **one single fast round** of `SHA256('suffah_app_lock_v1:' + pin)` and stored inside plain **`AsyncStorage`** (unencrypted Android SQLite/SharedPreferences). Because only `10,000` possible 4-digit PINs exist, an attacker with local backup or ADB debug access cracks the PIN in **< 1 millisecond**.
- **`VERIFIED DEFECT` — Bypassable Lockout State (`appLock.ts:47-51,257-264`):**
  - `_failedAttempts` and `_lockoutUntil` exist solely in JavaScript RAM; force-closing the app resets the 5-attempt lockout immediately.
- **Same weakness in `taharatStorage.ts`:** Must inspect/migrate both App Lock and Taharat PIN storage to **`expo-secure-store`** (Android Keystore) + persisted monotonic lockout timestamps.

---

## 2. Multi-Tenant Organization Isolation & RBAC

### Strengths
- `firestore.rules` (`2,570` lines) enforces strict helper functions (`verifiedUserHasOrgAccess`, `isMemberOfOrg`, `resourceOrgId()`, `requestOrgId()`), preventing custom-org users from falling back implicitly into `'mslb-main'`.
- `batch6_launch_safeguards.test.js` verified org creation limits and tenant-scoped admin push notifications (`onPendingStudentSignupNotifyAdminsTrigger`).

### Weaknesses & Gaps
- **`ARCHITECTURAL RISK` — Dual Membership Key Fan-out (`org:uid` & `org_uid`):** Rules check both `organization_memberships/{org}:{uid}` and `{org}_{uid}` (`firestore.rules:181-205`, `storage.rules:37-49`), wasting rule-evaluation reads (`exists/get` cap = `20` per batch/request) and complicating batch mutations (`writeBatch` in attendance/live-class). Standardize via one-time migration to a single canonical ID (`{org}_{uid}`).
- **`ARCHITECTURAL RISK` — Teacher Roster Name Heuristic (`DataContext.tsx:425-429`):**
  `teachers.find((t) => t.id === user?.uid || (profile?.name && t.name?.toLowerCase().includes(profile.name.toLowerCase())))` — substring matching on display names risks mis-associating two teachers with overlapping names in `enrolledCourses` UI if `user_uid` wasn't backfilled! Prefer strict `t.user_uid === user.uid || t.id === user.uid`.
- **`VERIFIED DEFECT` — Client Fallback Still Mentions Hardcoded MSLB Payment ID/Fees in Edge Paths:** `payment.tsx:68` retains `madrasatussalikat@icici` strictly guarded behind `isMslbOrg`, and `DataContext.tsx:73-80` returns `500` default for unknown courses inside `mslb-main`. Non-MSLB orgs safely return `0` / empty UPI when not configured, though hardcoded business defaults should move cleanly to org Firestore documents.

---

## 3. Cloud Storage, RTDB & Media Privacy

- **`VERIFIED DEFECT` — Long-Lived Unauthenticated `getDownloadURL` Tokens (`storage.rules` vs Firestore):**
  - When audio recordings, chat attachments (`chat/[id].tsx:18`), or assignment files upload to Cloud Storage, client code persists tokenized `https://firebasestorage.googleapis.com/...&token=...` URLs into Firestore documents. Anyone with the URL can download or forward the file indefinitely even **after**:
    - a student is suspended/unenrolled,
    - a teacher marks a Purdah sister's recording `is_published: false`, or
    - the document is soft-deleted (until Cloud Function explicitly cleans Storage).
  - Historical `getRecordingPlaybackUrl` (`functions/src/recordings/recordingAccess.ts`) moved playback toward server-authorized URLs, but legacy URLs and chat/submission URLs remain tokenized.
- **RTDB Chat Security (`database.rules.json`):**
  - Tightened properly vs historical wildcard issues: `chat_access/{chatId}/participants/{uid}` gating covers `messages`, `typing`, and `conversations`, while `status/{uid}` enforces same-org approved membership (`user_access/{auth.uid}/org === user_access/{$uid}/org`).
  - `ARCHITECTURAL RISK`: RTDB read/write correctness depends on asynchronous Cloud Function sync (`rtdbAccessSync.ts` syncing Firestore `/chats` & `/users` into `/chat_access` and `/user_access`). Delayed triggers after user suspension create a brief stale-permission window unless `status: 'suspended'` revocation explicitly deletes `user_access/{uid}` synchronously.

---

## 4. Cloud Functions, AI Gateway, Agora & Payments

- **Payments (`createRazorpayOrder.ts`, `razorpayWebhook.ts`, `verifyRazorpayPayment.ts`):**
  - **Strong:** Strict server-side HMAC-SHA256 `crypto.timingSafeEqual` verification in `razorpayWebhook.ts:82-89`, replay deduplication, zero exposure of `RAZORPAY_KEY_SECRET`, MSLB-only Razorpay server enforcement + verified unit tests (`paymentFunctions.test.js`, `verifyRazorpayPayment.test.js` pass).
  - **`VERIFIED DEFECT`:** Legacy deprecated `submitPaymentReference.ts` still deployed in `index.ts`. Remove dead export cleanly.
- **Agora Live Audio (`generateAgoraToken.ts`, `batch3_agora_and_ai_limits.test.js`):**
  - **Strong:** Server-generated AccessToken007 with Secret Manager `AGORA_CREDENTIALS_JSON`, tenant & operational org validation (`assertOrgOperational`, `assertTenantMember`), verified pass (`batch3_agora_and_ai_limits.test.js`).
  - **`ARCHITECTURAL RISK`:** Dead `frontend/lib/agoraTokenGenerator.ts` + unused `agora-token` package remain inside the frontend workspace. Remove both to guarantee zero accidental client certificate bundling.
- **AI Gateway (`aiGateway.ts`):**
  - **Strong:** Authenticated callers only, Secret Manager `GEMINI_API_KEY`, per-UID per-minute/per-day Firestore transactions (`8/min, 150/day` tutor) + org-wide daily budget (`2000/day`).
  - Clean unused `@google/genai` out of `frontend/package.json` (`genaiClientRefs: []`).
- **Privacy & Account Deletion (`processAccountDeletion.ts`, `submitSignedInDeletionRequest.ts`):**
  - **Strong:** Anonymizes PII, deletes push tokens/presence/profiles, preserves statutory financial rows, requires signed-in credential or email proof.
  - **`NEEDS RUNTIME VERIFICATION`:** `processAccountDeletion_security.test.js` and `account_deletion_lifecycle.test.js` could not run without a local Firebase Emulator Suite instance (`127.0.0.1:8080`).

---

## 5. Client API Key Exposure & Sensitive Data Handling

- **`VERIFIED DEFECT` — Unrestricted Google Maps Key Pattern (`frontend/app.json:60`):**
  - Google Maps API key is embedded in `app.json` (`android.config.googleMaps.apiKey`), even though `masjidFinderService.ts` actually uses **OSM Overpass + Nominatim** (`masjidFinderService.ts:75-99`) and `react-native-maps` is **unused** (`unusedFrontendDepsCandidate`). Removing unused `react-native-maps` and the key — OR restricting the key strictly to Android package + upload/app signing SHA-1 in Google Cloud Console — eliminates unnecessary billing/quota exposure.
- **`firebaseConfig` (`frontend/lib/firebase.ts:13-21`):** Standard public Firebase client identifiers (safe when Firestore/Storage/RTDB/App Check rules hold; recommend enabling **Firebase App Check (Play Integrity API)** on Android for Functions/Firestore/Storage abuse prevention!).
- **Logging Hygiene:** **`193`** `console.log`/`warn`/`error` calls in UI screens/components risk leaking email/UID/debug state in logcat (`auth`, `chat`, `crash`). Enforce production log stripping/redaction.
- **Female & Minor Student Safety (Purdah):** Student contacts masked in live classes; camera capture omitted from live streams (`permissions` blocked `READ_MEDIA_IMAGES`/`READ_MEDIA_VIDEO` in `app.json:46-49`, though `expo-camera ~17.0.10` dependency + `Settings` media pickers still exist for documents/profile/receipt proofs — keep camera permission strictly gated away from live audio classes).
- **Taharat Tracker (`taharat-tracker.tsx`):** Strictly on-device (`AsyncStorage`); however, **no OS backup exclusion** warning clarifies that Android `allowBackup: false` (`app.json:63`) protects local app data cleanly — good! Still upgrade PIN protection to `expo-secure-store`.

---

## 6. Backup, Disaster Recovery & Data Retention
- **`ARCHITECTURAL RISK` — No Automated Firestore Export Schedule Verified in Repo:** Found zero Terraform/GCP Scheduler scripts or Cloud Scheduler config in repository automating daily managed Firestore exports (`gcloud firestore export`) to a versioned Cloud Storage backup bucket. Without scheduled exports + PITR (Point-in-Time Recovery), accidental bulk admin deletions or corrupt migrations cannot be cleanly rolled back.
