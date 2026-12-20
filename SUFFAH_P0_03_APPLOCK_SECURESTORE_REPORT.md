# SUFFAH — P0-03 AppLock & Taharat PIN Secure Storage Hardening Report (Task 4)

**Date:** 2026-12-13  
**Task:** P0-03 — AppLock & Taharat PIN Secure Storage Hardening  
**Scope:** `frontend/lib/pinSecurity.ts`, `frontend/lib/appLock.ts`, `frontend/lib/taharatStorage.ts`, PIN UI callers (`AppLockModal.tsx`, `app/settings.tsx`, `app/taharat-tracker.tsx`), Expo SDK 54 native modules (`expo-secure-store ~15.0.8`, `expo-crypto ~15.0.9`), and Jest suites.  
**Status:** Code & unit-test validation complete (`89/89` Jest suites, `790/790` tests, `0` TS errors, `0` ESLint errors). Physical Android/iOS native keystore testing **NOT RUN**.

---

## 1. Initial Implementation Findings

Investigation of the codebase prior to editing confirmed all four audit findings and uncovered three additional edge-case risks:

1. **Weak Single-Round Static-Salted SHA-256 + Unencrypted `AsyncStorage`:**
   - `frontend/lib/appLock.ts` hashed 4-digit PINs using `SHA256('suffah_app_lock_v1:' + pin)` (one fast round, global static salt) and stored digests in plain `AsyncStorage` (`@mslb_app_lock_pin`).
   - `frontend/lib/taharatStorage.ts` hashed PINs identically with `CryptoJS.SHA256('suffah_taharat_pin_v2:' + pin)` and stored digests in plain `AsyncStorage` (`@msdl_taharat_security_pin`).
   - With `10,000` 4-digit combinations, both static-salted digests were offline crackable in `< 1 ms`.
2. **RAM-Only AppLock Lockout (`appLock.ts`):**
   - `_failedAttempts` (`MAX_FAILED_ATTEMPTS = 5`) and `_lockoutUntil` (`LOCKOUT_DURATION_MS = 30_000`) lived solely in JavaScript module variables. Force-closing and reopening the app reset the lockout counter immediately.
3. **Missing Brute-Force Lockout on Taharat PIN (`taharatStorage.ts`):**
   - `verifyTaharatPin` had no attempt tracking or lockout at all.
4. **Silent Failure & Fail-Open Gaps in Callers / Taharat:**
   - `taharatStorage.verifyTaharatPin()` returned `true` whenever `AsyncStorage.getItem` returned falsy; migrating to `SecureStore` without a presence/error check would risk failing open if `SecureStore.getItemAsync` threw an exception or `loadTaharatData()` only checked `AsyncStorage`.
   - `app/settings.tsx` called `setAppLockEnabled(true)` before checking whether `saveAppLockConfig()` succeeded, and `app/taharat-tracker.tsx` called `await setTaharatPin(...)` without error handling.
   - `crypto-js` `WordArray.random()` throws on Hermes when `globalThis.crypto` is unpolyfilled (`Native crypto module could not be used to get secure random number.`), requiring native CSPRNG (`expo-crypto`).

---

## 2. Files Modified & Added

- **Created:**
  - `frontend/lib/pinSecurity.ts` — Shared `expo-secure-store` wrapper, `expo-crypto` CSPRNG salt generator, PBKDF2-HMAC-SHA256 KDF, constant-time verifier, staged legacy migration engine, and persistent lockout manager.
  - `frontend/lib/taharatStorage.test.ts` — Dedicated unit tests for Taharat PIN storage, migration, fail-closed checks, persistent lockout, and AppLock independence.
  - `SUFFAH_P0_03_APPLOCK_SECURESTORE_REPORT.md` — This report.
- **Modified:**
  - `frontend/package.json` & `frontend/package-lock.json` — Added SDK 54-compatible `expo-secure-store` (`~15.0.8`) and `expo-crypto` (`~15.0.9`) via `npx expo install` (no unrelated upgrades).
  - `frontend/app.json` — Added `"expo-secure-store"` plugin entry (auto-configured by `npx expo install expo-secure-store`).
  - `frontend/lib/appLock.ts` — Migrated PIN verification/storage and lockout persistence to `pinSecurity.ts` + `SecureStore` (`mslb_app_lock_pin_v2`, `mslb_app_lock_lockout_v2`).
  - `frontend/lib/taharatStorage.ts` — Migrated Taharat PIN storage, `hasPin` detection, and persistent lockout to `SecureStore` (`msdl_taharat_pin_v2`, `msdl_taharat_lockout_v2`) + non-sensitive presence sentinel `@msdl_taharat_pin_configured`.
  - `frontend/components/AppLockModal.tsx` — Hydrates persistent lockout (`hydrateAppLockSecurityState()`) when opened so cooldown countdown survives app restarts.
  - `frontend/app/settings.tsx` — Hydrates lockout before verify/disable and checks `saveAppLockConfig()` result before flipping `appLockEnabled` state.
  - `frontend/app/taharat-tracker.tsx` — Handles `setTaharatPin` persistence errors safely and shows lockout countdown in `pinError`.
  - `frontend/lib/appLock.test.ts` & `frontend/lib/phase_master_p3_academic_settings.test.ts` — Updated SecureStore/Crypto mocks and added adversarial tests.

---

## 3. Secure Storage Architecture

- Installed Expo SDK 54 official modules: `expo-secure-store@~15.0.8` (Android Keystore-encrypted SharedPreferences / iOS Keychain) and `expo-crypto@~15.0.9`.
- Store options apply `keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` (matching Android `allowBackup: false` in `app.json`) so hardware-protected secrets stay non-exportable across backups.
- Separate SecureStore keys enforce strict domain isolation between AppLock (`mslb_app_lock_pin_v2`, `mslb_app_lock_lockout_v2`) and Taharat PIN (`msdl_taharat_pin_v2`, `msdl_taharat_lockout_v2`).
- Explicit `{ ok, value }` wrapper distinguishes missing keys (`value: null`) from SecureStore read/availability failures (`ok: false`). Neither `saveAppLockConfig` nor `setTaharatPin` ever downgrades new secrets to `AsyncStorage` when `SecureStore` fails.
- No PINs, salts, hashes, or raw SecureStore payloads are written to `console.*` or `logger`.

---

## 4. PIN Hashing / Key Derivation Approach

- **Algorithm:** `PBKDF2-HMAC-SHA256` (`CryptoJS.PBKDF2(..., { keySize: 256 / 32, iterations: 10000, hasher: CryptoJS.algo.SHA256 })`).
- **Benchmark:** Measured at `107 ms` in Node 22 V8 for `10,000` iterations (`64`-hex output), keeping interactive PIN entry responsive while raising brute-force cost by `10,000x` per attempt on top of hardware keystore encryption.
- **Per-Record Cryptographic Random Salt:** 16 bytes (`32` lowercase hex chars) generated via `ExpoCrypto.getRandomBytesAsync(16)` (backed by native OS CSPRNG; fallback only to `globalThis.crypto.getRandomValues`, **never** `Math.random()`).
- **Domain Separation:** Derived key input binds `suffah_pin_v2:${purpose}:${pin}` (`purpose` = `'app_lock'` or `'taharat_pin'`), guaranteeing identical PINs produce completely unrelated hashes across modules.
- **Constant-Time Verification:** Digests are compared via `timingSafeEqualHex()` to avoid short-circuit comparison.
- **Record Versioning & Tamper Bounds:** Stored JSON `{ v: 2, alg: 'pbkdf2-sha256', purpose, iter, salt, hash, createdAt }`; iteration counts read from storage are clamped strictly within `[1_000, 50_000]`.

---

## 5. Legacy Migration Procedure

Existing users with `sha256:...` or legacy plaintext PINs in `AsyncStorage` (`@mslb_app_lock_pin`, `@msdl_taharat_security_pin`) are upgraded seamlessly without losing or changing their PIN:

1. Check `SecureStore` first for a valid `v2` PBKDF2 record. If present and valid, verify against `SecureStore`; if an interrupted prior cleanup left the legacy `AsyncStorage` key behind, remove the leftover legacy key cleanly.
2. If no `v2` record exists in `SecureStore` (or `SecureStore` entry is corrupted while a legacy key still exists), verify the entered PIN using the legacy verifier (`sha256:` static-salted digest or legacy plaintext match).
3. On **wrong** PIN: increment persistent failed attempts and leave the legacy `AsyncStorage` key completely untouched.
4. On **correct** legacy PIN:
   - Derive a new 128-bit random salt and PBKDF2 `v2` record and write it to `SecureStore`.
   - Read back the written `SecureStore` record, parse it, and re-verify the entered PIN against it (`storeSecurePinRecord`).
   - **Only after** read-back verification succeeds, remove the legacy key from `AsyncStorage` (`AsyncStorage.removeItem`).
   - If `SecureStore` write or read-back fails (unavailable/interrupted), preserve the legacy record untouched and allow unlock so the user is never locked out.

---

## 6. Persistent Lockout Implementation

- **Policy Preserved:** `5` failed attempts trigger a `30`-second cooldown (`MAX_FAILED_ATTEMPTS = 5`, `LOCKOUT_DURATION_MS = 30 * 1000`), enforced uniformly for both AppLock PIN entry (`AppLockModal`, `Settings`) and Taharat PIN entry (`Taharat Tracker`).
- **Persistence:** Lockout state `{ failedAttempts, lockoutUntil, lastAttemptAt }` is persisted in `SecureStore` (`mslb_app_lock_lockout_v2`, `msdl_taharat_lockout_v2`).
- **Startup Hydration:** `isAppLockEnabled()`, `shouldLockOnResume()`, `loadTaharatData()`, `AppLockModal` mount, and Settings PIN verification hydrate persisted state from `SecureStore` so restarts do not reset attempts or active lockouts.
- **Defensive Bounds Against Corrupted Storage / Clock Changes:**
  - Unparseable/invalid lockout JSON resets cleanly to `{ failedAttempts: 0, lockoutUntil: 0, lastAttemptAt: 0 }` and rewrites storage (preventing permanent lockout).
  - If `lockoutUntil - now > LOCKOUT_DURATION_MS` (device clock jumped backward), `lockoutUntil` is clamped to `now + LOCKOUT_DURATION_MS` (`<= 30s`).
  - Future `lastAttemptAt > now + 5000` is clamped to `now`.
  - Expired lockouts (`now >= lockoutUntil`) clear automatically on hydration/check; successful PIN or biometric unlock resets persistent lockout state immediately.

---

## 7. Tests Added and Results

- **Targeted Security Suites (`3/3` suites, `39/39` tests passed — post-final edit):**
  - `lib/appLock.test.ts` (expanded): PBKDF2 storage in `SecureStore` with zero `AsyncStorage` secret residue, distinct random salts (`expo-crypto`), `SecureStore` unavailability & read-back verification failure handling, legacy `sha256:` & plaintext migration + wrong-PIN non-deletion, interrupted-migration self-heal, corrupted PIN & lockout JSON recovery, backward clock-jump clamping, persistent attempt counts & lockout surviving simulated restart (`__simulateAppRestartForTests`), successful verification/biometric failure reset, users with no PIN.
  - `lib/taharatStorage.test.ts` (new): no-PIN pass-through, `PBKDF2-SHA256` SecureStore save, `SecureStore` unavailable error rejection, fail-closed verification on `SecureStore` read error, legacy `sha256:` migration, persistent 5-attempt lockout surviving restart, AppLock and Taharat PIN cryptographic/lifecycle independence.
  - `lib/phase_master_p3_academic_settings.test.ts` (updated mocks & assertions): verified `SecureStore` PBKDF2-SHA256 persistence and legacy plaintext migration cleanup.
- **Full Frontend Jest Suite (`npx jest --no-coverage --maxWorkers=2`):**
  - **89/89 test suites passed, 790/790 tests passed, 0 failures, 0 skipped** (`27.557 s`).

---

## 8. TypeScript, ESLint & Compatibility Results

- **Frontend TypeScript (`npx tsc --noEmit`):** Exit `0` (**0 errors**).
- **Targeted ESLint (`npx eslint ... --quiet` across all 9 created/modified frontend files):** Exit `0` (**0 errors**; pre-existing warnings inside `settings.tsx`, `taharat-tracker.tsx`, `AppLockModal.tsx`, and test `import/first` were unchanged).
- **Expo Compatibility (`npx expo install --check` inside `frontend/`):** Confirmed `expo-secure-store (~15.0.8)` and `expo-crypto (~15.0.9)` match Expo SDK 54 cleanly (`CHECK_EXIT:1` reported only the 3 pre-existing minor patch mismatches on `expo`, `expo-constants`, and `expo-file-system`, which were intentionally left untouched).

---

## 9. Device Testing Status

- **Physical Android / iOS Device & Native Prebuild Runtime Testing:** **NOT RUN** in this checkpoint. All verification ran in Node (`jest` `testEnvironment: 'node'`) with mocked `AsyncStorage`, `expo-secure-store`, `expo-crypto`, and `expo-local-authentication`. A fresh native prebuild / EAS dev-client or internal test build is required to exercise `expo-secure-store` Android Keystore / `expo-crypto` native modules on hardware before production release.

---

## 10. Remaining Security Limitations

1. **4-Digit PIN Search Space:** Even with `10,000` iterations of PBKDF2-HMAC-SHA256 and `expo-secure-store` hardware backing, a `4`-digit PIN inherently has `10,000` combinations. Online guessing is blocked by persistent 30-second lockouts per 5 guesses; rooted/unlocked-device memory extraction remains an OS-level threat boundary.
2. **Expo Web Runtime:** `expo-secure-store` is unavailable on Web builds (`isAvailableAsync() === false`); AppLock PIN creation cleanly refuses insecure Web `AsyncStorage` fallback and directs mobile usage.
3. **Pure-JS PBKDF2 Ceiling:** Because Hermes/React Native lacks built-in WebCrypto `crypto.subtle.deriveBits` without an additional C++ JSI native crypto package, iterations are tuned to `10,000` (`~107 ms` in Node V8) to balance brute-force slowdown against mid-range Android UI responsiveness.

---

## 11. Rollback Instructions

To revert **only Task 4 (`P0-03`)** cleanly (preserving `QW-01`, `QW-02`, `P0-01`, `P0-01B`):

```powershell
Set-Location "C:\Users\xioas\.gemini\antigravity\scratch\msdl"
git restore -- `
  frontend/app.json `
  frontend/app/settings.tsx `
  frontend/app/taharat-tracker.tsx `
  frontend/components/AppLockModal.tsx `
  frontend/lib/appLock.ts `
  frontend/lib/appLock.test.ts `
  frontend/lib/taharatStorage.ts `
  frontend/lib/phase_master_p3_academic_settings.test.ts
Remove-Item "frontend/lib/taharatStorage.test.ts", "frontend/lib/pinSecurity.ts", "SUFFAH_P0_03_APPLOCK_SECURESTORE_REPORT.md"
```
Then remove `"expo-crypto"` and `"expo-secure-store"` from `frontend/package.json` and run `npm --prefix frontend install` to refresh `frontend/package-lock.json` without losing `QW-02`'s prior `@google/genai` / `agora-token` removals.
