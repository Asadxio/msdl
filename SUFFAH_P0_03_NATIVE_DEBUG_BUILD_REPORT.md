# SUFFAH — P0-03 Native Debug Build Report

**Date:** 2026-12-14  
**Scope:** Isolated Gradle relocation (`D:\android_tmp\gradle`), external build output redirection (`D:\android_tmp\build`), pre-build gate verification, and `assembleDebug -PreactNativeArchitectures=x86_64`.  
**Overall Outcome:**
- **Gradle Cache Relocation (`C:\Users\xioas\.gradle` -> `D:\android_tmp\gradle`):** **COMPLETED & VERIFIED**
- **Cross-Drive Build Output Redirection (`D:\android_tmp\build`):** **UNSUCCESSFUL (`Path.relativize()` cross-drive root error in `@react-native/gradle-plugin`)**
- **Debug APK Build (`assembleDebug`):** **STOPPED / FAILED at `:react-native-agora:generateCodegenSchemaFromJavaScript` (no new APK produced)**
- **Emulator / 13 Runtime Tests:** **NOT EXECUTED** (stopped per Phase 2/4 rules)

---

## 1. Phase-by-Phase Results

### Phase 1 — Gradle Cache Relocation (`COMPLETED`)
1. Inspected Gradle daemons (`.\gradlew.bat --status`: `No Gradle daemons are running`, 4 historical `STOPPED` entries) and executed `.\gradlew.bat --stop`.
2. Copied `C:\Users\xioas\.gradle` -> `D:\android_tmp\gradle` via `robocopy /E /R:2 /W:1 /NP /MT:8` (`ROBOCOPY_EXIT:1`, `0` failed, `0` mismatched).
3. Verified exact tree parity between source and destination:
   - Source (`C:\Users\xioas\.gradle`): **`78,297` dirs, `113,224` files, `10,909,819,042` bytes (`10.160 GB`)**
   - Destination (`D:\android_tmp\gradle`): **`78,297` dirs, `113,224` files, `10,909,819,042` bytes (`10.160 GB`)**
4. Preserved original `C:\Users\xioas\.gradle` untouched.
5. Loaded `D:\android_tmp\setup-android-env.ps1` and confirmed Gradle resolved `GRADLE_USER_HOME=D:\android_tmp\gradle`.

### Phase 2 — Build Output Isolation (`UNSUCCESSFUL — Stopped Per Rule 7`)
1. Inspected `39` autolinked Android modules (`expo-av` and `expo-modules-core` use CMake `externalNativeBuild`).
2. Prepared external Gradle init script `D:\android_tmp\redirect-build.gradle` (zero repository source or Gradle config files edited).
3. **Configuration Check #1 (redirecting all projects including root `:`):** Failed during `:app` evaluation because `settings.gradle` writes `frontend/android/build/generated/autolinking/autolinking.json` on `C:`, while `:app` searched redirected root `D:\android_tmp\build\root\generated\autolinking\autolinking.json`.
4. **Configuration Check #2 (redirecting `proj.path != ':'` across `21` subprojects to `D:\android_tmp\build\*`, `APP_BUILD_DIR=D:\android_tmp\build\app`):** Passed `.\gradlew.bat --no-daemon -I "D:\android_tmp\redirect-build.gradle" help` (`BUILD SUCCESSFUL`), confirming `:expo` configured `expo-crypto (15.0.9)`, `expo-secure-store (15.0.8)`, and `expo-local-authentication (17.0.9)`.
5. **Cross-Drive Limitation Hit During Build Execution:** React Native New Architecture Codegen (`@react-native/gradle-plugin`) invokes `java.nio.file.Path.relativize()` between a library module's `layout.buildDirectory` (`D:\android_tmp\build\react-native-agora\...`) and its `node_modules` source directory (`C:\...\node_modules\react-native-agora\android`). On Windows, `C:\` and `D:\` have distinct filesystem roots, causing build failure before CMake/DEX compilation.

### Phase 3 — Pre-Build Checks (`PASSED`)
- `C:` free space: **`9.71 GB`** (`10,429,550,592` bytes, `>= 8 GB` threshold satisfied)
- `D:` free space: **`53.25 GB`** (`57,177,325,568` bytes after `10.16 GB` Gradle cache copy)
- Java: `OpenJDK 17.0.21.1+2-LTS`
- Android SDK / NDK / Keystore: `platforms\android-36 = True`, `ndk\27.1.12297006 = True`, `debug.keystore = True`
- Baseline APK/AAB SHA-256 checksums recorded (see Phase 5 table below).

### Phase 4 — Build (`FAILED / STOPPED`)
- Command executed:
  ```powershell
  .\gradlew.bat --no-daemon -I "D:\android_tmp\redirect-build.gradle" assembleDebug -PreactNativeArchitectures=x86_64 --info
  ```
- Complete log saved: `D:\android_tmp\gradle_assembleDebug.log`
- Outcome: **`BUILD FAILED in 1m 18s`** (`ASSEMBLE_DEBUG_EXIT:1`):
  ```
  Execution failed for task ':react-native-agora:generateCodegenSchemaFromJavaScript'.
  > this and base files have different roots:
  D:\android_tmp\build\react-native-agora\generated\source\codegen\schema.json and
  C:\Users\xioas\.gemini\antigravity\scratch\msdl\frontend\node_modules\react-native-agora\android.
  ```
- New debug APK in `D:\android_tmp\build\app\outputs\apk\debug\app-debug.apk`: **Not created** (`Exists: False`).
- Neither `assembleRelease` nor `bundleRelease` was executed.

### Phase 5 — Post-Build Integrity (`VERIFIED INTACT`)

| Preserved Artifact | Size (Bytes) | Modified Timestamp | SHA-256 (Verified Identical Before & After) |
|---|---:|---|---|
| `frontend\android\app\build\outputs\apk\debug\app-debug.apk` | `267,471,782` | `2026-12-03 20:05:49` | `B361CB100083A400761DD140A2E461B800520A2FF29312E39D142C8D24D0FBBB` |
| `frontend\android\app\build\outputs\apk\release\app-release.apk` | `219,365,302` | `2026-12-07 18:54:32` | `8689C7BD94AF64CC4D350C3CA78C2F4C3B20AD434E11504EBF8006D22AE1506E` |
| `frontend\android\app\build\outputs\bundle\release\app-release.aab` | `122,290,547` | `2026-12-13 02:31:33` | `4625F9E9A31E5BC8BE41A1956E0E0E84EA1443443BB5F812B035C9D5E9EA6AAB` |

- **Git Working Tree:** Unchanged across all source and Gradle configuration files (`D:\android_tmp\redirect-build.gradle` and `D:\android_tmp\gradle_assembleDebug.log` reside outside the repository; only this report was added in repo root).
- **Remaining Disk Space:**
  - **`C:`:** **`9.71 GB`** (`10,425,622,528` bytes free)
  - **`D:`:** **`53.26 GB`** (`57,185,546,240` bytes free)

---

## 2. Native Modules Status

- **Gradle Configuration Time (`gradlew help`):** Confirmed `:expo` resolved `expo-crypto (15.0.9)`, `expo-secure-store (15.0.8)`, and `expo-local-authentication (17.0.9)` from `frontend\node_modules`.
- **Packaged APK Native `.so` / AAR Verification:** **NOT VERIFIED** because `assembleDebug` halted prior to compilation/packaging due to the cross-drive Codegen error.

---

## 3. Remaining Blockers & Recommended Next Step

- **Blocker:** Redirecting React Native library subprojects across Windows drive letters (`C:\...\node_modules\...` -> `D:\android_tmp\build\...`) is incompatible with `@react-native/gradle-plugin`'s `Path.relativize()` requirement on Windows.
- **Recommended Owner-Approved Next Options (choose one):**
  1. **Approve removing original `C:\Users\xioas\.gradle` (`10.16 GB`, now 100% verified copied to `D:\android_tmp\gradle`)** -> lifts `C:` free space to **`~19.87 GB`**, then back up `app-debug.apk` to `D:\android_tmp\apk_backup\app-debug-2026-12-03.apk` and run `.\gradlew.bat --no-daemon assembleDebug -PreactNativeArchitectures=x86_64` on `C:` using `GRADLE_USER_HOME=D:\android_tmp\gradle` and `TEMP/TMP=D:\android_tmp\temp` (keeping `app-release.apk` and `app-release.aab` untouched).
  2. **Test `:app`-only build redirection (`proj.path == ':app'`)** while leaving library subprojects on `C:`, after backing up `app-debug.apk` (note: still requires testing whether `:app`'s own RN bundle/CMake tasks accept `D:` or also call `Path.relativize()`).

---

**STOPPED AFTER REPORT CREATION.** No emulator booted; no runtime tests executed.
