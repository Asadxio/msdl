# SUFFAH P0-03 Native Android PIN Runtime Verification Report

**Task:** SUFFAH Task 5 / P0-03 Native Android SecureStore & PIN Migration Verification (Testing-Only)  
**Date:** 2026-12-15  
**Target Branch / Working Tree:** Read-only verification against existing workspace (zero source code, build, Firebase, or Git modifications performed)  
**Final Verdict:** **PARTIAL PASS**

---

## 1. Test Environment & App Version

| Property | Observed Value |
| :--- | :--- |
| **Application Package** | `com.madrasatussalikat.lilbanat` |
| **Version** | `versionName=1.0.27`, `versionCode=67`, `minSdk=24`, `targetSdk=36` |
| **Build Artifact** | `frontend/android/app/build/outputs/apk/debug/app-debug.apk` (`255,790,737` bytes, SHA-256 `8E1026FE60862F0939363E37EB3D9C89C58451DE24EC8F5B889603D298BBE7F4`) |
| **Android Manifest / Package Flags** | `android:allowBackup="false"` (`flags=[ DEBUGGABLE HAS_CODE ALLOW_CLEAR_USER_DATA ]`; `ALLOW_BACKUP` absent) |
| **Crypto / Secure Storage Libraries** | `expo-secure-store ~15.0.8`, `expo-crypto ~15.0.9`, `crypto-js` PBKDF2-HMAC-SHA256 (`10,000` iterations in `frontend/lib/pinSecurity.ts`) |
| **Android Emulator** | `suffah_p0_03_test` (`emulator-5554`), Pixel 5, Android 14 (API 34, `x86_64`), Google APIs, `-gpu swiftshader_indirect`, stored under `D:\android_tmp\avd` |
| **JS Runtime / Bundler** | Hermes (`fabric:true` New Architecture), Expo Metro Bundler on `http://localhost:8081` over `adb reverse tcp:8081 tcp:8081` |
| **Firebase Target in App Code** | `madrasa-app-50d6c` (`frontend/lib/firebase.ts`; no Auth/Firestore emulator flag configured) |
| **Latest Verification Date** | 2026-12-15 (Emulator UI + `run-as` storage inspection + targeted read-only Jest suites) |

> **Privacy & Secret Hygiene:** Zero real student/teacher accounts or production credentials were used. Only disposable test PINs and synthetic test hashes were used in the isolated emulator sandbox. Actual PIN strings, random salts, derived PBKDF2 hashes, and legacy SHA-256 hash strings are intentionally omitted from this report.

---

## 2. Test Case Matrix (13 Planned Cases)

| ID | Category | Test Case | Status | Verification Layer | Notes / Blocking Reason |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Test 1** | A. AppLock PIN | Create disposable AppLock PIN and verify setup | **BLOCKED** | Emulator UI blocked; **PASS** in mocked Jest | `/settings` requires signed-in Firebase user (`navigationGuard.ts` redirects unauthenticated guest to `/auth/login`); `firebase.ts` connects strictly to production `madrasa-app-50d6c`. |
| **Test 2** | A. AppLock PIN | Lock application and verify correct PIN unlocks it | **BLOCKED** | Emulator UI blocked; **PASS** in mocked Jest | `_layout.tsx` gates `AppLockModal` mount and foreground resume checks behind `if (user?.uid)`. |
| **Test 3** | A. AppLock PIN | Enter incorrect AppLock PIN and verify rejection | **BLOCKED** | Emulator UI blocked; **PASS** in mocked Jest | Blocked on unmodified emulator UI by same auth requirement as Tests 1–2. |
| **Test 4** | A. AppLock PIN | Enter 5 incorrect attempts and verify 30-second lockout | **BLOCKED** | Emulator UI blocked; **PASS** in mocked Jest | Blocked on unmodified emulator UI by auth requirement. |
| **Test 5** | A. AppLock PIN | Force-stop and reopen app; verify lockout state persists | **BLOCKED** | Emulator UI blocked; **PASS** in mocked Jest | Blocked on unmodified emulator UI by auth requirement (shared persistent lockout engine exercised natively via Taharat PIN in Test 13). |
| **Test 6** | A. AppLock PIN | Verify cooldown expires and correct PIN works afterward | **BLOCKED** | Emulator UI blocked; **PASS** in mocked Jest | Blocked on unmodified emulator UI by auth requirement. |
| **Test 7** | B. Taharat PIN | Create separate disposable Taharat PIN, verify setup, wrong-PIN rejection, 5-attempt 30s lockout, and post-cooldown unlock | **PASS** | Live Android 14 Emulator UI + Native Storage (`SecureStore.xml` & `RKStorage`) | Full end-to-end UI + Android Keystore + SQLite proof observed on `emulator-5554`. |
| **Test 8** | B. Taharat PIN | Verify Taharat PIN and AppLock PIN operate independently | **BLOCKED** | Partial live emulator isolation **PASS**; dual-PIN UI blocked; **PASS** in mocked Jest | Active Taharat PIN + lockout + migration left AppLock keys (`@mslb_app_lock_enabled`, `mslb_app_lock_pin_v2`) absent and normal `.MainActivity` boot opened `/guest-tools` without triggering `AppLockModal`. Creating an active AppLock PIN simultaneously on UI is blocked by Test 1 auth constraint. |
| **Test 9** | C. SecureStore | Test SecureStore unavailable behavior; verify fail-closed without silent downgrade to AsyncStorage | **BLOCKED** | Emulator blocked; **PASS** in mocked Jest | On stock Android 14 Google APIs API 34 (`emulator-5554`), `SecureStore.isAvailableAsync()` returns `true`; source code modification is forbidden in this testing-only task. |
| **Test 10** | C. SecureStore | Verify legacy PIN migration using a disposable legacy test record | **PASS** | Live Android 14 Emulator UI + Native Storage | Seeded legacy SHA-256 record `@msdl_taharat_security_pin` in `RKStorage` triggered lock modal, accepted disposable legacy PIN, unlocked UI, and wrote `key_v1-msdl_taharat_pin_v2` to `SecureStore.xml`. |
| **Test 11** | C. SecureStore | Verify old legacy record deleted only after new SecureStore record written and read back | **PASS** | Live Android 14 Emulator UI + Native Storage (write-failure branch via Jest) | Wrong PIN preserved `@msdl_taharat_security_pin` (`length=71`) and created no `v2` record; verified unlock wrote `key_v1-msdl_taharat_pin_v2` + `@msdl_taharat_pin_configured` (`true`) and removed `@msdl_taharat_security_pin`. Exact write-error abort path covered in mocked Jest. |
| **Test 12** | C. SecureStore | Simulate interrupted or failed migration and verify legacy/recovery behavior without permanent lockout | **PASS** | Live Android 14 Emulator UI + Native Storage (post-write interruption); Failed-write & corrupted-record paths in Jest | Seeded leftover `@msdl_taharat_security_pin` alongside existing `key_v1-msdl_taharat_pin_v2` in `SecureStore.xml`; app did not lock out, unlocked via `v2`, and automatically deleted the stale legacy key from `RKStorage`. |
| **Test 13** | D. Persistence | Restart emulator/app and verify PIN credentials and lockout state behave as expected | **PASS** | Live Android 14 Emulator UI + Native Storage (with debug cold-boot timing limitation noted) | `key_v1-msdl_taharat_pin_v2` survived both `am force-stop` and full emulator reboot (`emu kill` -> cold boot `sys.boot_completed=1`) and unlocked `/taharat-tracker`. `key_v1-msdl_taharat_lockout_v2` persisted across `am force-stop` in `SecureStore.xml` and cleared only after clean unlock. Mid-cooldown (`<30s`) UI re-check across cold Metro boot is constrained by `~18.6s–77.9s` debug cold-boot duration. |

---

## 3. Observed Runtime & Storage Evidence

### 3.1 Baseline Before Taharat PIN Creation
- **`shared_prefs/` (`run-as com.madrasatussalikat.lilbanat ls -la shared_prefs`):** No `SecureStore.xml` file present initially.
- **Taharat Screen Access (`/taharat-tracker`):** Accessible in guest mode (`navigationGuard.ts` public utility route) with Habit & Privacy Settings modal openable via the gear button (`content-desc="Taharat habit and privacy PIN settings"`).

### 3.2 Test 7 — Disposable Taharat PIN Creation, Lock Gate, Wrong PIN, 5-Attempt 30s Lockout & Recovery
1. **Creation (`Save Habit & Privacy`):**
   - UI confirmation alert observed: `"Saved"` — `"Your habit profile & privacy settings have been updated."`
   - `shared_prefs/SecureStore.xml` created (`682` bytes) containing encrypted Keystore entry: `key_v1-msdl_taharat_pin_v2`.
   - `databases/RKStorage` (`catalystLocalStorage` via `/system/bin/sqlite3`): `@msdl_taharat_pin_configured` (length `4`, `"true"`); **no** `@msdl_taharat_security_pin` legacy secret key created.
2. **Cold Launch Lock Gate (`am force-stop` + deep link `madars-tus-salikat-lilbanat://taharat-tracker`):**
   - Screen immediately presented non-dismissible bottom sheet: `"Taharat Tracker Locked"` / `"Enter your private PIN to view health records:"`.
3. **Wrong PIN & 5-Attempt Lockout (spaced `18s` per attempt after PBKDF2 timing discovery):**
   - Wrong disposable PIN rejected with UI error: `"Incorrect PIN. Please try again."`
   - `SecureStore.xml` persisted lockout state entry `key_v1-msdl_taharat_lockout_v2` alongside `key_v1-msdl_taharat_pin_v2`.
   - At 5 cumulative failed attempts, UI displayed lockout countdown message: `"Too many failed attempts. Please wait 4s."`
4. **Cooldown Expiry & Clean Unlock:**
   - Entering the correct disposable Taharat PIN after cooldown unlocked `/taharat-tracker` cleanly (showing `Purity Status`, `Daily Prayer Checklist`, and `Past Cycle Records:`).
   - Post-unlock `SecureStore.xml` inspection showed `key_v1-msdl_taharat_pin_v2` retained and `key_v1-msdl_taharat_lockout_v2` automatically deleted.
5. **PIN Disable (`Disable Privacy PIN`):**
   - Alert observed: `"PIN Removed"` — `"Taharat tracker PIN lock disabled."`
   - Both `SecureStore.xml` entries (`key_v1-msdl_taharat_pin_v2`) and `@msdl_taharat_pin_configured` in `RKStorage` were removed cleanly.

### 3.3 Tests 10 & 11 — Legacy Static-Salted SHA-256 PIN Migration & Delayed Cleanup
1. **Disposable Legacy Seed (after `am force-stop`, with empty `SecureStore.xml`):**
   - Inserted `@msdl_taharat_security_pin` (length `71`, `sha256:` + hex digest of disposable test PIN) into `databases/RKStorage`, with `@msdl_taharat_pin_configured` removed.
   - Launching `/taharat-tracker` automatically displayed `"Taharat Tracker Locked"`.
2. **Wrong PIN Preservation Check (Test 11a):**
   - Entered wrong PIN -> UI showed `"Incorrect PIN. Please try again."`
   - Post-failure inspection confirmed:
     - `RKStorage`: `@msdl_taharat_security_pin|71` **remained intact** (`@msdl_taharat_pin_configured` absent).
     - `SecureStore.xml`: only `key_v1-msdl_taharat_lockout_v2` written; **`key_v1-msdl_taharat_pin_v2` was NOT created**.
3. **Correct Legacy PIN Migration & Post-Verification Cleanup (Tests 10 & 11b):**
   - Entered `<disposable legacy PIN B>` -> UI unlocked cleanly to `/taharat-tracker`.
   - Post-unlock inspection confirmed:
     - `SecureStore.xml`: `key_v1-msdl_taharat_pin_v2` **created** (and lockout cleared).
     - `RKStorage`: `@msdl_taharat_security_pin` **deleted**, and `@msdl_taharat_pin_configured|4` **written**.

### 3.4 Tests 12 & 13 — Interrupted Migration Recovery, Emulator Reboot Persistence & Isolation
1. **Interrupted Migration Setup (Test 12):**
   - Simulated post-write / pre-cleanup interruption after `am force-stop`: `key_v1-msdl_taharat_pin_v2` present in `SecureStore.xml` while stale `@msdl_taharat_security_pin|71` remained in `RKStorage`.
2. **Full Android 14 Emulator Reboot (Test 13):**
   - Executed clean emulator shutdown (`adb -s emulator-5554 emu kill`) and fresh AVD cold boot (`sys.boot_completed=1`).
   - Verified `SecureStore.xml` retained `key_v1-msdl_taharat_pin_v2` and `RKStorage` retained `@msdl_taharat_pin_configured|4` and the leftover `@msdl_taharat_security_pin|71`.
3. **Guest Normal Launch Isolation Check (Test 8 partial):**
   - Normal launch of `com.madrasatussalikat.lilbanat/.MainActivity` post-reboot routed to `/guest-tools` (`elapsedMs: 18626` / `36175`) without prompting for AppLock, and `@mslb_app_lock_enabled` / `mslb_app_lock_pin_v2` remained absent.
4. **Interrupted Migration Self-Healing Verification (Test 12):**
   - Navigated to `/taharat-tracker`, entered `<disposable legacy PIN B>` -> unlocked cleanly without permanent lockout.
   - Post-unlock SQLite check confirmed stale `@msdl_taharat_security_pin` was **automatically deleted**, leaving only `@msdl_taharat_pin_configured|4` in `RKStorage` and `key_v1-msdl_taharat_pin_v2` in `SecureStore.xml`.

### 3.5 Security Observations (`adb logcat`, Storage & Backup Policy)
- **Zero Secrets in Logs:** Scanning `adb logcat -d` across `ReactNative`, `alikat`, `Expo`, and `SecureStore` tags for the disposable test PIN digits, `"suffah_pin_v2"`, `"suffah_taharat_pin_v2"`, and `"pbkdf2"` returned **0 matches**.
- **No Plaintext / Hash Leakage in AsyncStorage:** When PINs are created or migrated, `RKStorage` holds only the non-secret boolean sentinel `@msdl_taharat_pin_configured = "true"`; verification material and lockout state live exclusively inside Keystore-backed `shared_prefs/SecureStore.xml`.
- **Android Auto-Backup Policy:** `AndroidManifest.xml` explicitly specifies `android:allowBackup="false"`, confirmed at runtime via `dumpsys package com.madrasatussalikat.lilbanat` (`ALLOW_BACKUP` flag absent). `pinSecurity.ts` writes `SecureStore` items with `SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`.

---

## 4. Runtime Issues, Performance Findings & Unexpected Behavior

1. **JS-Thread Blocking & ANR Under Rapid PBKDF2 Attempts (VERIFIED RUNTIME FINDING — HIGH PRIORITY FOR UX/PERF):**
   - `frontend/lib/pinSecurity.ts` derives PIN hashes synchronously on the JS thread via `CryptoJS.PBKDF2(..., iterations: 10_000, hasher: CryptoJS.algo.SHA256)`.
   - On the debug Hermes `x86_64` emulator, a **single** `verifyTaharatPin()` invocation blocked completion for **>10 seconds** (observable UI error rendering did not finish within a 10s wait window, requiring ~18s tap spacing).
   - When multiple unlock taps were injected within 2.5–7s intervals (or while app startup was still completing), queued synchronous JS execution triggered Android's 5-second input-dispatching ANR dialog (`"Suffah isn't responding"` / `ActivityManager: ANR in com.madrasatussalikat.lilbanat`).
   - *Recommendation (outside this testing-only task):* Guard the Unlock button with a loading/disabled state while verifying, and evaluate native PBKDF2 (e.g., native module / WebCrypto / tuned iteration benchmarking on low-end ARM/release Hermes builds) so verification stays responsive (`<250ms`).
2. **Debug Metro Cold-Boot Latency vs 30s Lockout Window:**
   - Debug cold boots over Metro ranged from `18.6s` to `77.9s` (`Navigation complete` in `logcat`), making mid-cooldown (`<30s`) UI re-testing after `am force-stop` impractical during slow dev cold launches (though `key_v1-msdl_taharat_lockout_v2` persistence across `am force-stop` was directly confirmed in `SecureStore.xml`).
3. **Environment / Offline Log Noise (Non-PIN Related):**
   - Expected offline/debug messages appeared in `logcat`/LogBox due to emulator offline state and debug config: `@firebase/firestore` backend unreachable after 10s, `[Telemetry] Failed to write telemetry error: [FirebaseError: Missing or insufficient permissions.]`, `Missing apiBaseUrl for env=production`, and Android `System UI isn't responding` after a 10-hour host PC sleep cycle (resolved by clean emulator reboot).
   - One UI automation observation: `uiautomator dump --compressed` returned `ERROR: null root node returned by UiTestAutomationBridge` on screens with active Reanimated loops or focused EditText cursors, so UI verification combined `screencap -p` inspection, logcat telemetry, and static `uiautomator` dumps.

---

## 5. Verification Layer Breakdown

| Verification Type | What Was Verified | Evidence |
| :--- | :--- | :--- |
| **Real Emulator UI Interaction (`emulator-5554`)** | Taharat PIN creation modal (`Save Habit & Privacy`), `Taharat Tracker Locked` gate on launch, `"Incorrect PIN. Please try again."`, 5th-attempt `"Too many failed attempts. Please wait 4s."`, post-cooldown unlock, `Disable Privacy PIN`, legacy-triggered lock modal, wrong-PIN rejection on legacy record, legacy unlock migration, guest normal-boot isolation, and post-reboot + interrupted-migration unlock. | Live ADB interactions & pulled PNG screenshots in `D:\android_tmp\` + `logcat` events. |
| **Native Storage & System Inspection (`run-as` / `adb`)** | `shared_prefs/SecureStore.xml` entry presence/removal (`key_v1-msdl_taharat_pin_v2`, `key_v1-msdl_taharat_lockout_v2`), SQLite `databases/RKStorage` row inspection (`@msdl_taharat_pin_configured`, `@msdl_taharat_security_pin`), `dumpsys package` flags (`allowBackup=false`), and `logcat` 0-match secret scan across `am force-stop` and full emulator reboot. | Executed directly via `run-as com.madrasatussalikat.lilbanat /system/bin/sqlite3` and `cat shared_prefs/SecureStore.xml`. |
| **Automated Jest Unit Tests (Mocked Native Modules)** | All AppLock PIN lifecycle & lockout cases (Tests 1–6), AppLock/Taharat cross-store isolation (Test 8), `SecureStore` unavailable / read-back verification / failed write branches (Tests 9, 11 write-error, 12 write-fail & corrupted v2 fallback), and clock-tampering defenses. | Fresh targeted Jest run on 2026-12-15 (`npx jest lib/appLock.test.ts lib/taharatStorage.test.ts --verbose`): **2/2 suites passed, 28/28 tests passed** (`lib/taharatStorage.test.ts`: 7 passed; `lib/appLock.test.ts`: 21 passed). *(Historical full-suite baseline previously reported prior to native verification: 89/89 suites, 790/790 tests).* |

---

## 6. Limitations

1. **Production-Only Firebase Target:** Because `frontend/lib/firebase.ts` points directly to `madrasa-app-50d6c` without an Auth/Firestore emulator toggle, no test account could be registered or signed in safely without touching production Firebase. This blocked live UI execution of AppLock Tests 1–6 and the active-AppLock side of Test 8.
2. **Stock Android 14 Keystore Environment:** `SecureStore.isAvailableAsync()` cannot be forced to `false` on an unmodified Android 14 API 34 emulator without modifying source code (`Test 9`).
3. **Debug Bundle vs 30s Lockout Window:** Measuring exact remaining seconds (`<30s`) immediately after `am force-stop` + cold Metro restart is obscured when debug cold boot exceeds ~30s; lockout countdown persistence should also be sanity-checked on a fast release/AOT ARM64 test device if needed.

---

## 7. Next Recommended Steps (Subject to Owner Approval)

1. Proceed with **no production deployment** until P0/P1 priorities are reviewed.
2. Open a small targeted remediation / performance task to:
   - Prevent double-submission (disable `Unlock` with spinner during PIN verification) and benchmark/optimize PBKDF2-HMAC-SHA256 execution time on real Android release builds vs `crypto-js` pure-JS `10,000` rounds so low-end devices never approach ANR thresholds.
   - Optionally add a dev-only Firebase Auth Emulator toggle or staging project config if interactive authenticated AppLock E2E testing on emulator is desired later.
