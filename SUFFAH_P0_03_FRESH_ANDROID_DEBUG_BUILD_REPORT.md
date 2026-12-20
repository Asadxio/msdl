# SUFFAH — P0-03 Fresh Android Debug Build Report

**Date:** 2026-12-14  
**App:** SUFFAH — Madrasatu-s-Salikat Lil Banat (`com.madrasatussalikat.lilbanat`)  
**Build Type:** Internal Debug APK ONLY (`assembleDebug`)  
**Overall Result:** **PASS (`BUILD SUCCESSFUL in 11m 36s`)** — Fresh debug APK built with `expo-secure-store (15.0.8)` and `expo-crypto (15.0.9)` verified in APK bytecode; all pre-existing release artifacts preserved untouched. Runtime emulator tests **NOT EXECUTED** (`STOP` instruction).

---

## 1. Verification Matrix (`PASS` / `FAIL` / `NOT VERIFIED`)

| # | Check | Status | Observed Evidence |
|---|---|---|---|
| 1 | Load `D:\android_tmp\setup-android-env.ps1` & confirm `GRADLE_USER_HOME` | **PASS** | `GRADLE_USER_HOME=D:\android_tmp\gradle`, `TEMP=D:\android_tmp\temp`, `TMP=D:\android_tmp\temp`, `ANDROID_HOME=C:\Android\Sdk` |
| 2 | Confirm no Gradle daemon running (before & after) | **PASS** | `.\gradlew.bat --status` -> `No Gradle daemons are running.` |
| 3 | Pre-build `C:` disk space (`>= 10 GB` required) | **PASS** | `15.02 GB` (`16,131,661,824` B) free on `C:`; `53.89 GB` free on `D:` |
| 4 | Android SDK, NDK `27.1`, Java 17 & `debug.keystore` | **PASS** | `OpenJDK 17.0.21.1+2-LTS`, `platforms\android-36 = True`, `ndk\27.1.12297006 = True`, `app\debug.keystore = True` |
| 5 | Back up existing Dec 3 `app-debug.apk` to `D:\android_tmp\apk_backup` | **PASS** | `D:\android_tmp\apk_backup\app-debug-2026-12-03.apk` (`267,471,782` B, SHA-256 `B361CB100083A400761DD140A2E461B800520A2FF29312E39D142C8D24D0FBBB`) |
| 6 | Exclude failed cross-drive `redirect-build.gradle`; build on `C:` project dir with `D:` cache & TEMP | **PASS** | Executed `.\gradlew.bat --no-daemon assembleDebug -PreactNativeArchitectures=x86_64` -> `BUILD SUCCESSFUL in 11m 36s` (`729 actionable tasks: 133 executed, 596 up-to-date`, `BUILD_EXIT:0`; full log `D:\android_tmp\gradle_fresh_assembleDebug.log`) |
| 7 | Fresh debug APK exists & checksum recorded | **PASS** | `frontend\android\app\build\outputs\apk\debug\app-debug.apk` (`255,790,737` B / `243.94 MB`, `2026-12-14 23:41:44`, SHA-256 `8E1026FE60862F0939363E37EB3D9C89C58451DE24EC8F5B889603D298BBE7F4`) |
| 8 | Package name & version verification (`aapt2 dump badging`) | **PASS** | `package: name='com.madrasatussalikat.lilbanat' versionCode='67' versionName='1.0.27'`, `targetSdkVersion:'36'`, `USE_FINGERPRINT`, `USE_BIOMETRIC` |
| 9 | Native architectures packaged (`arm64-v8a`, `x86_64`) | **PASS** | `native-code: 'arm64-v8a' 'x86_64'`; `APK_LIB_ABIS=arm64-v8a, x86_64` |
| 10 | Native `expo-secure-store` & `expo-crypto` packaged in APK | **PASS** | `:expo` autolinked `expo-crypto (15.0.9)` & `expo-secure-store (15.0.8)`; DEX inspection found `Lexpo/modules/securestore/` and `Lexpo/modules/crypto/` in `classes7.dex`, `classes17.dex`, `classes21.dex` (across `23` DEX files) |
| 11 | Post-build disk safety (`>= 3 GB` free on `C:`) | **PASS** | **`C:` `15.27 GB`** (`16,401,391,616` B) free; **`D:` `53.20 GB`** (`57,125,433,344` B) free |
| 12 | Release APK & Release AAB unchanged | **PASS** | Identical sizes, timestamps & SHA-256 before/after (Section 2) |
| 13 | Source code working tree unchanged | **PASS** | `82` tracked modified files unchanged from pre-build state; zero edits to source, dependencies, or production config |
| 14 | Runtime Keystore, PBKDF2 migration & 13 PIN tests on Android emulator/device | **NOT VERIFIED** | Not run in this checkpoint (`STOP` before booting emulator or running PIN tests; note `HAS_BUNDLE=False`, so debug APK loads JS via Metro `adb reverse tcp:8081 tcp:8081` + `npx expo start`) |

---

## 2. Preserved Artifact Integrity (Before vs After Build)

| Artifact | Status | Size (Bytes) | Modified Time | SHA-256 Checksum |
|---|---|---:|---|---|
| **New Debug APK:** `frontend\android\app\build\outputs\apk\debug\app-debug.apk` | **Newly Built** | `255,790,737` | `2026-12-14 23:41:44` | `8E1026FE60862F0939363E37EB3D9C89C58451DE24EC8F5B889603D298BBE7F4` |
| **Backup Old Debug APK:** `D:\android_tmp\apk_backup\app-debug-2026-12-03.apk` | **Preserved Backup** | `267,471,782` | `2026-12-03 20:05:49` | `B361CB100083A400761DD140A2E461B800520A2FF29312E39D142C8D24D0FBBB` |
| **Release APK:** `frontend\android\app\build\outputs\apk\release\app-release.apk` | **Unchanged** | `219,365,302` | `2026-12-07 18:54:32` | `8689C7BD94AF64CC4D350C3CA78C2F4C3B20AD434E11504EBF8006D22AE1506E` |
| **Release AAB:** `frontend\android\app\build\outputs\bundle\release\app-release.aab` | **Unchanged** | `122,290,547` | `2026-12-13 02:31:33` | `4625F9E9A31E5BC8BE41A1956E0E0E84EA1443443BB5F812B035C9D5E9EA6AAB` |

---

## 3. Notes for Next Verification Stage (Emulator & Runtime PIN Tests)

- Because `assembleDebug` builds a standard React Native debug APK (`HAS_BUNDLE=False`), Metro bundler must be running (`npx expo start --port 8081`) with `adb reverse tcp:8081 tcp:8081` when launching on the isolated `D:\android_tmp\avd` test emulator.
- On-device runtime checks (Android Keystore `EncryptedSharedPreferences` read-back, `adb logcat` secret check, `force-stop` lockout survival, and legacy `AsyncStorage` migration) remain **NOT VERIFIED** until the emulator stage runs.

**STOPPED AFTER PRODUCING REPORT.**
