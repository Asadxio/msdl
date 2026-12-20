# SUFFAH — P0-03 Android Environment Preparation Report

**Date:** 2026-12-14  
**Objective:** Prepare an isolated, non-destructive Android build & emulator workspace on `D:\android_tmp` without altering production config, source code, existing APKs/AAB, or the existing `mslb_test_phone` AVD.  
**Status:** Preparation & environment validation complete (`STOP` before building or testing as instructed).

---

## 1. Environment & Disk Inspection Summary

| Resource | Path / Location | Observed Size / Capacity | Status |
|---|---|---|---|
| System Drive `C:` | `C:\` | `198.42 GB` used / **`1.65 GB` free** | Tight headroom for in-place `C:` builds |
| Workspace Drive `D:` | `D:\` | `211.32 GB` used / **`63.68 GB` free** | Sufficient free space |
| Android SDK | `C:\Android\Sdk` (referenced in `frontend/android/local.properties`) | `platforms/android-34`, `android-36`, `build-tools` `34/35/36`, `ndk` `26/27`, `system-images/android-34/google_apis/x86_64`, `cmdline-tools/latest` | Verified accessible |
| Emulator Acceleration | `C:\Android\Sdk\emulator\emulator.exe -accel-check` | `WHPX(10.0.26300) is installed and usable` | Verified |
| ADB CLI | `C:\Android\Sdk\platform-tools\adb.exe` | `Version 37.0.0-14910828` (ADB `1.0.41`) | Verified; 0 devices attached |
| Default User Gradle Cache | `C:\Users\xioas\.gradle` | `10,404.4 MB` (`~10.4 GB`) | Left untouched on `C:` |
| Project Android Build Output | `frontend\android\app\build` | `4,940.1 MB` (`~4.9 GB`, includes existing `app-debug.apk`, `app-release.apk`, `app-release.aab`) | Left untouched on `C:` |
| Default User AVD | `C:\Users\xioas\.android\avd\mslb_test_phone.avd` | `7,068.3 MB` (`~7.1 GB`; `android-34` `google_apis/x86_64` `pixel_5`) | Left untouched on `C:` |
| Default Temp | `C:\Users\xioas\AppData\Local\Temp` | Shared on `C:` | Session-redirected to `D:` |

---

## 2. Completed Preparation

1. **Created & Verified Writable `D:\android_tmp` Layout (`63.68 GB` free):**
   - `D:\android_tmp\gradle` — target `GRADLE_USER_HOME` (writability test: `True`)
   - `D:\android_tmp\temp` — target `TEMP` and `TMP` (writability test: `True`)
   - `D:\android_tmp\avd` — target `ANDROID_AVD_HOME` for clean D:-backed AVD creation (writability test: `True`)
   - `D:\android_tmp\apk_backup` — safe off-`C:` staging backup directory for the Dec 3 `app-debug.apk` prior to any debug rebuild (writability test: `True`)
2. **Prepared Reusable Session Environment Script:**
   - Created `D:\android_tmp\setup-android-env.ps1` configuring the PowerShell session with:
     - `GRADLE_USER_HOME=D:\android_tmp\gradle`
     - `TEMP=D:\android_tmp\temp`
     - `TMP=D:\android_tmp\temp`
     - `ANDROID_HOME=C:\Android\Sdk`
     - `ANDROID_SDK_ROOT=C:\Android\Sdk`
     - `ANDROID_AVD_HOME=D:\android_tmp\avd`
   - Verified via tool execution inside PowerShell (`adb version`, `emulator -accel-check`, and `avdmanager.bat list target` / `list device -c` for `pixel_5` and `android-34`).
   - *(Note: System/User Windows registry environment variables were NOT permanently overwritten; the script applies cleanly per PowerShell session.)*
3. **Evaluated Safe AVD Strategy (`D:\android_tmp\avd`):**
   - **Recommended approach: Create a fresh test AVD directly on `D:\android_tmp\avd` (e.g., `suffah_p0_03_test`) rather than moving or deleting `mslb_test_phone`.**
   - Reasons:
     1. Moving `mslb_test_phone.avd` (`7,068.3 MB`) risks modifying existing emulator user data and drags `4.2+ GB` of old app/QCOW2 state into security migration tests.
     2. Keeping `C:\Users\xioas\.android\avd\mslb_test_phone*` untouched guarantees zero data loss, while `ANDROID_AVD_HOME=D:\android_tmp\avd` + `avdmanager.bat create avd` with `-k "system-images;android-34;google_apis;x86_64"` and `-d "pixel_5"` spawns a clean Android 34 (`google_apis`, `x86_64`) image with all `userdata.img`/snapshot growth stored exclusively on `D:`.

---

## 3. Remaining Blockers

1. **Project `build/` Output Location Remains on `C:` (`1.65 GB` free):**
   - Redirecting `GRADLE_USER_HOME`, `TEMP`, `TMP`, and `ANDROID_AVD_HOME` keeps Gradle dependency caches (`~10 GB`), temp files, and AVD disk images off `C:`.
   - However, Gradle still outputs compiled intermediates into `C:\Users\xioas\.gemini\antigravity\scratch\msdl\frontend\android\app\build` (currently `4,940.1 MB`) and `node_modules\*\android\build`. With `1.65 GB` free on `C:`, adding a fresh debug APK build for `expo-secure-store` + `expo-crypto` + `x86_64` native outputs may come close to or exceed `1.65 GB` free on `C:` unless at least `3–5 GB` more is freed on `C:` before running `.\gradlew.bat assembleDebug` (or `frontend\android` project build intermediates are pruned/moved separately with owner approval).
2. **Cold Gradle Dependency Download on First `D:\android_tmp\gradle` Run:**
   - Because `D:\android_tmp\gradle` starts empty to avoid deleting `C:\Users\xioas\.gradle`, the first Gradle invocation will download wrapper/dependencies onto `D:` cleanly (`63.68 GB` free) unless the owner chooses to copy `C:\Users\xioas\.gradle` to `D:\android_tmp\gradle`.
3. **Zero Active Build / Device Verification Yet:**
   - Deliberately did NOT create the AVD yet, did NOT build Gradle, did NOT touch `app-debug.apk`/`app-release.apk`/`app-release.aab`, and did NOT boot an emulator (`STOP` rule).

---

## 4. Files & Configurations Changed

- **Repository files modified/created:** **None** except this report (`SUFFAH_P0_03_ANDROID_ENVIRONMENT_PREPARATION_REPORT.md`). Zero edits to `frontend/`, `functions/`, `app.json`, `eas.json`, `build.gradle`, dependencies, Firebase config, or signing files.
- **Outside repository (`D:\android_tmp\`):**
  - Created directories: `D:\android_tmp\gradle`, `D:\android_tmp\temp`, `D:\android_tmp\avd`, `D:\android_tmp\apk_backup`
  - Created session env script: `D:\android_tmp\setup-android-env.ps1`
- **Preserved untouched:**
  - `C:\Users\xioas\.android\avd\mslb_test_phone.ini` and `mslb_test_phone.avd` (`7,068.3 MB`)
  - `frontend/android/app/build/outputs/apk/debug/app-debug.apk`
  - `frontend/android/app/build/outputs/apk/release/app-release.apk`
  - `frontend/android/app/build/outputs/bundle/release/app-release.aab`

---

## 5. Exact Commands for the Next Stage (When Ready to Build & Verify)

Run these sequentially in a PowerShell window (once comfortable with `C:` headroom for `frontend\android\app\build`):

```powershell
# 1. Load D:\android_tmp session environment variables
. "D:\android_tmp\setup-android-env.ps1"

# 2. Back up existing Dec 3 debug APK off C: before running assembleDebug
Copy-Item `
  "C:\Users\xioas\.gemini\antigravity\scratch\msdl\frontend\android\app\build\outputs\apk\debug\app-debug.apk" `
  "D:\android_tmp\apk_backup\app-debug-2026-12-03.apk" -Force

# 3. Create clean test AVD on D:\android_tmp\avd (leaves mslb_test_phone untouched)
echo no | & "$env:ANDROID_HOME\cmdline-tools\latest\bin\avdmanager.bat" create avd `
  -n "suffah_p0_03_test" `
  -k "system-images;android-34;google_apis;x86_64" `
  -d "pixel_5" `
  -p "D:\android_tmp\avd\suffah_p0_03_test.avd"

# 4. Build debug APK locally (release APK/AAB remain untouched)
Set-Location "C:\Users\xioas\.gemini\antigravity\scratch\msdl\frontend\android"
.\gradlew.bat assembleDebug -PreactNativeArchitectures=x86_64

# 5. Boot D:-backed test AVD and verify installation + Metro connection
Start-Process "$env:ANDROID_HOME\emulator\emulator.exe" -ArgumentList "-avd", "suffah_p0_03_test", "-no-snapshot-save"
& "$env:ANDROID_HOME\platform-tools\adb.exe" wait-for-device
& "$env:ANDROID_HOME\platform-tools\adb.exe" reverse tcp:8081 tcp:8081
& "$env:ANDROID_HOME\platform-tools\adb.exe" install -r "app\build\outputs\apk\debug\app-debug.apk"

# 6. Start Metro bundler in frontend (separate terminal / background daemon)
Set-Location "C:\Users\xioas\.gemini\antigravity\scratch\msdl\frontend"
npx expo start --port 8081
```
