# SUFFAH — Task 2 (`QW-02`): Non-Destructive Dependency & Repository Verification Report

**Date:** 2026-12-14 · **Branch:** `main` (`02e958c`) · **Mode:** Non-destructive investigation & verified-dead-code cleanup only.

---

## 1. Initial Git Status (Captured Before Task 2 Changes)

```text
 M frontend/app/admin/islamic-content.tsx
 M frontend/components/admin/AdminDashboard.tsx
 M frontend/lib/quranStarterSurahs.ts
?? SUFFAH_COMPLETE_PRODUCT_AUDIT.md
?? SUFFAH_DESIGN_SYSTEM_PROPOSAL.md
?? SUFFAH_FEATURE_GAP_ANALYSIS.md
?? SUFFAH_OWNER_DECISIONS.md
?? SUFFAH_PERFORMANCE_ACCESSIBILITY_AUDIT.md
?? SUFFAH_SCREEN_BY_SCREEN_REDESIGN_BLUEPRINT.md
?? SUFFAH_SECURITY_PRIVACY_AUDIT.md
?? SUFFAH_TECHNOLOGY_ARCHITECTURE_AUDIT.md
?? SUFFAH_TRANSFORMATION_ROADMAP.md
?? SUFFAH_UI_UX_AUDIT.md
?? play_store_assets/screenshots/window_dump.xml
```
All prior Task 1 edits, audit docs, and owner's untracked `window_dump.xml` were preserved untouched.

---

## 2. Dependency-by-Dependency Findings

| Target | Version & Location | Runtime Code Usage | Test Usage | Config / Native Usage | Action Taken |
|---|---|---|---|---|---|
| `@google/genai` | `^2.21.0` in `frontend/package.json` (`^2.21.0` separately in `functions/package.json`) | **None** in `frontend/` (Cloud Functions `functions/src/ai/aiGateway.ts` runs Gemini server-side) | `functions/tests/p01_final_production_ai_verification.test.js:59-64` explicitly **bans** `@google/genai` imports in `frontend/lib` | None | **REMOVED** from `frontend/package.json` & `frontend/package-lock.json` (`functions/` untouched) |
| `agora-token` | `^2.0.7` in `frontend/package.json` | **None** in runtime routes/libs (`agoraVoice.ts` calls server Cloud Function `generateAgoraToken`; `functions/src/live/generateAgoraToken.ts` uses `node:crypto` + `node:zlib`) | `frontend/lib/agoraTokenGenerator.test.ts:3` only (`require('agora-token/src/AccessToken2')` to verify dead client generator) | None | **REMOVED** from `frontend/package.json` & `frontend/package-lock.json` along with dead `agoraTokenGenerator.ts` + `agoraTokenGenerator.test.ts` |
| `react-native-maps` | `1.20.1` in `frontend/package.json` | **None** in runtime UI (`nearby-masjids.tsx` renders `WebView` + Leaflet + OSM tiles) | `frontend/lib/phase_master_p4_share_maps.test.ts:260` asserts `nearby-masjids.tsx` must **not** import `react-native-maps` | **ACTIVE Config/Manifest Ref:** `frontend/app.json:58-61` (`android.config.googleMaps.apiKey`) & `frontend/android/app/src/main/AndroidManifest.xml:57` (`com.google.android.geo.API_KEY`) | **DELIBERATELY RETAINED** per strict safety rules until coordinated `app.json` + `AndroidManifest.xml` prebuild & key restriction/revocation under `OD-11` |

---

## 3. Evidence for Every Package Removal
- **`@google/genai` (Frontend only):** Full repository regex scan across `frontend/app`, `frontend/components`, `frontend/lib`, `frontend/context`, `frontend/hooks`, `frontend/constants`, `frontend/android`, `frontend/app.json`, and `.github/` confirmed **zero** client imports or config references. Server AI continues using `functions/package.json` `@google/genai`.
- **`agora-token` (Frontend only):** Confirmed zero runtime imports in `frontend/` and zero backend imports (`functions/src/live/generateAgoraToken.ts` builds Token007 natively). Uninstalled cleanly via `npm uninstall @google/genai agora-token` (`131` packages removed cleanly; Expo `~54.0.35`, React Native `0.81.5`, TypeScript `~5.9.3` unchanged).

---

## 4. Full List of 24 Orphan Candidates & Reference Analysis
*Per Task 2 rules, **only** `agoraTokenGenerator` was removed; the remaining 23 files remain untouched for owner-approved cleanup later.*

| # | Candidate File | Runtime Import Refs | Test File Refs | Non-Frontend Word/Ref Hits | Status After Task 2 |
|---|---|---|---|---|---|
| 1 | `frontend/lib/agoraTokenGenerator.ts` | **None** (`0`) | `agoraTokenGenerator.test.ts` only | None | **REMOVED** (with its test) |
| 2 | `frontend/lib/ai/aiMonitor.ts` | Imported by `ai/requestManager.ts` only (isolated dead chain) | None | None | **Retained** |
| 3 | `frontend/lib/ai/lmsAssistant.ts` | None | None | None | **Retained** |
| 4 | `frontend/lib/ai/requestManager.ts` | Imported by `ai/lmsAssistant.ts` only (isolated dead chain) | None | None | **Retained** |
| 5 | `frontend/lib/appHealth.ts` | None | None | None | **Retained** |
| 6 | `frontend/lib/backgroundTasks.ts` | None | None | None | **Retained** |
| 7 | `frontend/lib/callTelemetry.ts` | None | None | None | **Retained** |
| 8 | `frontend/lib/healthMonitor.ts` | None | None | None | **Retained** |
| 9 | `frontend/lib/liveAnalytics.ts` | None | None | None | **Retained** |
| 10 | `frontend/lib/liveClassObservability.ts` | None | None | None | **Retained** |
| 11 | `frontend/lib/liveClassRecoveryCache.ts` | None | None | None | **Retained** |
| 12 | `frontend/lib/liveClassReliability.ts` | None | None | None | **Retained** |
| 13 | `frontend/lib/lmsAnalytics.ts` | None | None | None | **Retained** |
| 14 | **`frontend/lib/moderation.ts`** | **ACTIVE:** Imported by `frontend/app/admin/moderation.tsx` & `frontend/lib/moderationOps.ts`! *(Earlier naive count missed indirect/`moderationOps` usage — verified live!)* | `moderation.test.ts`, `moderationOps.test.ts` | Moderation naming in backend/scripts | **Retained (ACTIVE LIVE MODULE — NOT AN ORPHAN)** |
| 15 | `frontend/lib/offlineSyncEngine.ts` | None | None | None | **Retained** |
| 16 | `frontend/lib/otaUpdates.ts` | None (`0` UI routes import it) | `frontend/lib/otaUpdates.test.ts` (`2` unit tests) | None | **Retained** |
| 17 | `frontend/lib/pushFunctions.ts` | None | None | None | **Retained** |
| 18 | `frontend/lib/pushTransport.ts` | None | None | None | **Retained** |
| 19 | `frontend/lib/realtimeEngine.ts` | None | None | None | **Retained** |
| 20 | `frontend/lib/referral.ts` | None (`app/referral/index.tsx` just redirects to `/more`; `routes.ts` holds route string `'/referral'`) | `frontend/lib/referral.test.ts` (`5` unit tests) | None | **Retained** |
| 21 | `frontend/lib/reliabilityMonitor.ts` | None | None | None | **Retained** |
| 22 | `frontend/lib/securityHardening.ts` | None | None | None | **Retained** |
| 23 | `frontend/lib/teacherCredentials.ts` | None | None | None | **Retained** |
| 24 | `frontend/lib/teacherReconciliation.ts` | None | None | None | **Retained** |

*(Correction vs prior initial scan: checking explicit imports proved **`frontend/lib/moderation.ts` is NOT dead** — it is imported directly by `admin/moderation.tsx` and `moderationOps.ts`. Conversely, `otaUpdates.ts`, `referral.ts`, and the isolated `ai/{aiMonitor,requestManager,lmsAssistant}.ts` triad have zero runtime callers while `otaUpdates.test.ts` and `referral.test.ts` test them.)*

---

## 5. `agoraTokenGenerator` Investigation & Decision
- **Findings:** `frontend/lib/agoraTokenGenerator.ts` (`245` lines) implemented client-side Agora Token007 generation accepting `appCertificate` directly in JS. Live audio (`frontend/lib/agoraVoice.ts` + `frontend/app/live-class/[id].tsx`) already migrated to server-side token minting via Firebase Callable `generateAgoraToken` (`functions/src/live/generateAgoraToken.ts`).
- **Verification:** Global search confirmed only `frontend/lib/agoraTokenGenerator.test.ts` imported `generateAgoraRtcToken` and `agora-token/src/AccessToken2`.
- **Decision:** Conclusively dead and removed alongside `frontend/lib/agoraTokenGenerator.test.ts` and `"agora-token"`.

---

## 6. `backend/`, APK & Historical `.md` Backup Reference Analysis
*None deleted or archived during Task 2.*
- **`backend/` Directory & Python Files (`123` `.py` files):**
  - **STILL COUPLED TO TESTS & SCRIPTS:**
    - `frontend/lib/p0LaunchFixes.test.ts:15` reads `../../backend/server.py` synchronously in Jest!
    - `.github/workflows/build-apk.yml:49-51` still writes `msdl-backend.onrender.com` into `.env` during CI APK workflow!
    - `frontend/scripts/*` (`cleanup_test_data.js`, `fix_categories.js`, `import_quiz2.js`, `seed_*`) and root `scripts/*` (`audit_firebase_only_feasibility.py`, `test_local_server_*.py`, `verify_mongodb_and_server.py`) reference `backend/`.
  - Therefore `backend/` **cannot** be removed cleanly without updating `p0LaunchFixes.test.ts` and `.github/workflows/build-apk.yml` plus confirming Render deprecation (`OD-10`).
- **Root APKs (`mslb-release-v50.apk`, `suffah-release-v50.apk`):** `0` active code/test/workflow references (`apkHits: []`). Safe to remove **after** confirming local/off-repo backup copy (`OD-10`).
- **Historical Root Markdown Reports:** `45` historical audit/phase `.md` files in repo root alongside the `10` new Phase 0–10 audit docs + `README.md` (`55` total pre-Task 2). Safe to archive to `docs/archive/` once approved.

---

## 7. Root vs Frontend Package Conflict Analysis
- **Root `package.json`** contains `"expo": "^56.0.12"`, `"typescript": "~6.0.3"`, `"@types/react": "~19.2.14"`, `"firebase-admin": "^14.1.0"`, `"node-pty": "^1.1.0"`, `"@playwright/test": "^1.63.0"`, plus `"test:e2e"`/`"test:playwright"` scripts. Root also has its own `package-lock.json` (`rootPkgLock: true`).
- **`frontend/package.json`** is the actual app manifest (`expo: "~54.0.35"`, `react: "19.1.0"`, `react-native: "0.81.5"`, `typescript: "~5.9.3"`) used by `.github/workflows/ci.yml`, `.github/workflows/build-apk.yml`, and Android Gradle autolinking.
- **Risk:** Tools invoked at repository root (`npx tsc`, `npx expo`) may resolve wrong Expo v56 / TS v6 packages instead of `frontend/`'s Expo 54 / TS 5.9. Both root and frontend remain isolated cleanly right now; root `package.json` cleanup belongs to future workspace consolidation after verifying Playwright E2E runner needs (`playwright.config.ts`).

---

## 8. Exact Changed & Removed Files in Task 2
- **Removed:**
  1. `frontend/lib/agoraTokenGenerator.ts` (Deleted)
  2. `frontend/lib/agoraTokenGenerator.test.ts` (Deleted — tested only the removed generator & `agora-token`)
- **Modified:**
  3. `frontend/package.json` (Removed `@google/genai` and `agora-token` only; `react-native-maps` and all major versions untouched)
  4. `frontend/package-lock.json` (Synced lockfile cleanly via `npm uninstall`; `131` packages removed)
- **Created:**
  5. `SUFFAH_QW02_DEPENDENCY_AND_REPOSITORY_AUDIT.md` (This report)

---

## 9. Commands Executed & Verified Results

| Command | Result | Exact Evidence |
|---|---|---|
| `git status --short` (before) | Pass | Captured clean baseline incl. Task 1 edits + 10 docs + `window_dump.xml` |
| `node qw02_verify.js` / `node qw02_summary.js` | Pass | Verified refs across `app`, `components`, `lib`, `functions`, `android`, `.github`, `scripts` |
| `npm uninstall @google/genai agora-token` (`frontend/`) | **PASS (exit 0)** | Removed 131 packages cleanly; diff confirms only those 2 deps removed |
| `npx tsc --noEmit` (`frontend/`) | **PASS (`TSC_EXIT: 0`)** | 0 type errors |
| `npx eslint lib/agoraVoice.ts` | **PASS (`LINT_TARGET_EXIT: 0`)** | 0 errors (7 pre-existing warnings) |
| `npm ls --depth=0 \| Select-String "UNMET\|missing\|invalid\|extraneous"` | **PASS (`NPM_LS_EXIT: 0`)** | Zero unmet/invalid/missing dependencies |
| `npm ci --dry-run` (`frontend/`) | **PASS (`NPM_CI_DRYRUN_EXIT: 0`)** | Lockfile strictly consistent (`up to date in 3s`) |
| `npx jest --no-coverage --maxWorkers=2` (`frontend/`) | **PASS (`JEST_EXIT: 0`)** | **`88/88` suites, `771/771` tests** (`22.31s`; 3 tests removed alongside dead `agoraTokenGenerator.test.ts`) |
| `node tests/p01_final_production_ai_verification.test.js` (`functions/`) | **PASS (`P01_EXIT: 0`)** | **15/15** (`SEC-01..03`, `AUTH`, `RBAC`, `RATE`, `VAL`, `SHARIAH` passed; note `LIVE-01..03` skipped live API call cleanly because `GEMINI_API_KEY` env var is absent locally) |
| `node tests/batch3_agora_and_ai_limits.test.js` (`functions/`) | **PASS (`BATCH3_EXIT: 0`)** | **4/4 passed** |
| `git status --short` (after) | Pass | Only Task 2 expected files (`D agoraTokenGenerator*`, `M package*.json`) added to working tree |

---

## 10. Remaining Risks & Owner-Approval Items
1. **`react-native-maps` + Maps API Key (`OD-11`):** Removing `react-native-maps` cleanly requires an approved follow-up to remove `android.config.googleMaps` in `frontend/app.json`, update/re-prebuild `frontend/android/app/src/main/AndroidManifest.xml`, and restrict/revoke the embedded Google Maps API key in Cloud Console.
2. **`backend/` & Legacy `.github/workflows/build-apk.yml` (`OD-10`):** Cannot remove `backend/` until `frontend/lib/p0LaunchFixes.test.ts` stops reading `../../backend/server.py` and `build-apk.yml` stops writing `msdl-backend.onrender.com` URLs.
3. **`frontend/lib/` Orphan Set (`22` truly unreferenced libs):** Notice `moderation.ts` is **active** (`admin/moderation.tsx`, `moderationOps.ts`), while `otaUpdates.ts`, `referral.ts`, `ai/{aiMonitor,requestManager,lmsAssistant}.ts`, and the `17` health/engine/sync telemetry stubs have no active screen callers. Recommend separate cleanup PR once `otaUpdates.test.ts` / `referral.test.ts` fate is confirmed.
4. **Root `package.json` Expo v56 Conflict:** Retain Playwright runner capability while deciding whether to scope Playwright cleanly out of mismatched `expo ^56` / `typescript ~6` deps.

---

### Rollback Instructions (Task 2 Only)
```powershell
Set-Location C:\Users\xioas\.gemini\antigravity\scratch\msdl
git restore -- frontend/lib/agoraTokenGenerator.ts frontend/lib/agoraTokenGenerator.test.ts frontend/package.json frontend/package-lock.json
Set-Location frontend
npm ci
```
