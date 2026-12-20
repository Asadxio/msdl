# SUFFAH — P0-03 Safe Disk Recovery & Relocation Audit

**Date:** 2026-12-14  
**Scope:** Non-destructive read-only disk recovery & relocation audit of `C:` (`198.42 GB` used / **`1.65 GB` free**) for `P0-03` Native Android Verification (`D:` has **`63.68 GB` free**).  
**Safety Compliance:** Zero files deleted, moved, overwritten, or modified. Zero cleanup tools, registry changes, Gradle builds, or emulators run.

---

## 1. Executive Summary

- **Current State:** `C:` has **`1.65 GB`** free (`198.42 GB` used); `D:` has **`63.68 GB`** free.
- **Total Safe / Approvable Recoverable Space on `C:`:**
  - **Tier 1 (`SAFE TO CLEAN` / Low-Risk Temp & Cache):** **`~10.8 GB – 15.7 GB`** (npm cache, user temp, Windows Update download cache, crash dumps, old Electron pending updaters).
  - **Tier 2 (`REQUIRES OWNER APPROVAL` / Relocatable or Rebuildable Dev Caches):** **`~16.2 GB – 19.2 GB`** (relocating `C:\Users\xioas\.gradle` **`10.16 GB`** to `D:\android_tmp\gradle`, pruning/relocating duplicate `AppData\Local\Android\Sdk` **`1.06 GB`** + unused NDK `26.1` **`1.95 GB`**, and optional cleanup of `frontend\android\app\build\intermediates` **`4.13 GB`** while keeping `outputs\` **`664.0 MB`** untouched).
  - **Combined Potential Recovery on `C:`:** **`~27 GB – 34.9 GB`** without touching a single personal document, codebase file, signing key, final APK/AAB, or existing AVD.

---

## 2. Candidate Classification & Measured Sizes

### Category A — `SAFE TO CLEAN` (Disposable Caches, Temp, Dumps, Updaters)

| # | Exact Path | Measured Size | Files | Recoverable | Method & Risk |
|---|---|---:|---:|---:|---|
| 1 | `C:\Users\xioas\AppData\Local\npm-cache` | **`9.85 GB`** (`10,087.5 MB`) | `182,196` | **`~9.85 GB`** | **Safest high-yield win.** Either `npm cache clean --force` OR relocate cache target (`npm config set cache D:\android_tmp\npm-cache`) + remove `C:` cache. **Risk: Very Low** (packages re-fetch from npm registry only on future installs; existing `node_modules` unaffected). |
| 2 | `C:\Windows\SoftwareDistribution\Download` | **`4.91 GB`** (`5,031.0 MB`) | `223,378` | **`~4.91 GB`** | Windows Update staged installer cache. **Risk: Low** (requires elevated Admin prompt & stopping/restarting `wuauserv` service, or Windows Disk Cleanup `Update Cleanup`; Windows re-downloads any needed future update). |
| 3 | `C:\Windows\Logs` | **`476.2 MB`** | `48` | **`~450 MB`** | Windows CBS / DISM / setup logs. Clear via Admin Disk Cleanup or removing rotated `.log`/`.cab` archives (**not** active locked CBS files). **Risk: Low**. |
| 4 | `C:\Users\xioas\AppData\Local\Temp` | **`201.3 MB`** | `10,616` | **`~180 MB`** | User temporary files (`TEMP` already session-redirected to `D:\android_tmp\temp`). Active locked handles can be skipped cleanly. **Risk: Low**. |
| 5 | `C:\Users\xioas\AppData\Local\CrashDumps` | **`88.1 MB`** | `10` | **`88.1 MB`** | Local user-mode crash dump `.dmp` files. Disposable unless actively debugging a native desktop crash. **Risk: Low**. |
| 6 | Pending Electron app updaters (`*-updater\pending`):<br>• `AppData\Local\kimi-desktop-updater\pending` (`449.4 MB`)<br>• `AppData\Local\recordly-updater\pending` (`221.9 MB`)<br>• `AppData\Local\antigravity-updater\pending` (`168.6 MB`)<br>• `AppData\Local\klingai-updater\pending` (`97.5 MB`) | **`937.4 MB`** (`pending` subdirs; `1.86 GB` total parent updater dirs) | — | **`~937 MB`** | Unapplied/cached desktop update installer binaries in `pending\`. **Risk: Low** (apps re-download updates automatically if needed; close apps before removing). |
| 7 | `C:\Users\xioas\.android\cache` | **`5.8 MB`** | `76` | **`5.8 MB`** | Android emulator/SDK HTTP cache. **Risk: Negligible**. |

*Subtotal (`SAFE TO CLEAN`): **`~15.5 GB – 16.4 GB`** (even items `1 + 4 + 5` alone with zero admin elevation recover **`~10.1 GB`**!).*

---

### Category B — `REQUIRES OWNER APPROVAL` (Relocatable Dev Caches & Rebuildable Toolchains)

| # | Exact Path | Measured Size | Files | Strategy (Relocate vs Clean) | Risk & Impact Notes |
|---|---|---:|---:|---|---|---|
| 8 | `C:\Users\xioas\.gradle`<br>Breakdown:<br>• `caches`: `9.23 GB` (`9,450.3 MB`)<br>• `wrapper`: `332.9 MB`<br>• `daemon`: `125.7 MB`<br>• `native`: `4.0 MB` | **`10.16 GB`** (`10,404.2 MB`) | `112,074+` | **Relocate to `D:\android_tmp\gradle`** (`robocopy` verify + remove `C:` copy), **NOT delete**. | **Low Risk if copied cleanly** (stop any Gradle daemons first via `.\gradlew --stop`). Keeps all existing downloaded Gradle distributions/JARs intact on `D:` (`63.68 GB` free) so the next Android build stays offline/fast while freeing `10.16 GB` on `C:`. |
| 9 | `C:\Users\xioas\.gemini\antigravity\scratch\msdl\frontend\android\app\build\intermediates` | **`4.13 GB`** (`4,232.8 MB`) | `5,442` | **Owner approval to clean or keep.** (Note: contains `intermediates\intermediary_bundle\release\...` alongside DEX/CMake `.so` build cache, while final `outputs\` = `664.0 MB` holds `app-debug.apk`, `app-release.apk`, `app-release.aab` separately.) | **Medium Risk / Slow Rebuild:** Cleaning frees `4.13 GB` on `C:` immediately without touching `outputs/` (`app-release.apk`, `app-release.aab`, `app-debug.apk`), **but** forces a full CMake/Hermes clean compile on the next native build. Prefer redirecting future builds to `D:` (Section 4) if keeping `C:` untouched. |
| 10 | `C:\Android\Sdk\ndk\26.1.10909125` | **`1.95 GB`** (`1,998.0 MB`) | — | Remove via Android Studio SDK Manager (`NDK 27.1.12297006` `2.20 GB` is active for Expo SDK 54 / RN 0.81). | **Low–Medium Risk:** Only remove if no older Expo SDK 51–53 project on this PC pins NDK `26.1.10909125`. |
| 11 | `C:\Users\xioas\AppData\Local\Android\Sdk` | **`1.06 GB`** (`1,086.8 MB`) | — | Duplicate partial SDK folder (`platforms` absent; active SDK per `local.properties` is `C:\Android\Sdk`). | **Low–Medium Risk:** Verify no external IDE (Android Studio) still points to `%LOCALAPPDATA%\Android\Sdk` before relocating/removing. |
| 12 | `C:\Users\xioas\AppData\Local\ms-playwright` | **`1.87 GB`** (`1,914.4 MB`) | — | Relocate (`PLAYWRIGHT_BROWSERS_PATH=D:\...`) or uninstall/re-install only if browser automation isn't actively needed. | **Low Risk:** Reinstallable via `npx playwright install`, though breaks local Playwright scripts until reinstalled or pointed to new path. |
| 13 | `C:\Users\xioas\AppData\Local\pip` (`335.0 MB`) + `C:\Users\xioas\AppData\Local\uv` (`396.9 MB`) | **`731.9 MB`** | `13,767` | Prune (`pip cache purge` / `uv cache clean`) or relocate cache env vars to `D:`. | **Low Risk:** Python download/wheel caches only; active virtualenvs stay intact. |

---

### Category C — `DO NOT TOUCH` (Critical Workspace, Personal Data, Credentials, Preserved Artifacts)

| Exact Path | Measured Size | Why Preserved |
|---|---:|---|
| `C:\Users\xioas\.gemini` (`antigravity` `24.30 GB` + `antigravity-ide` `13.07 GB`) | **`36.97 GB`** | Contains active repository workspace (`scratch\msdl`), Git history, uncommitted work, conversation brain/artifacts, and IDE runtime. |
| `C:\Users\xioas\AppData\Local\Google\Chrome` | **`10.04 GB`** | Active browser profiles, cookies, Play Console / Firebase sessions. |
| `C:\Users\xioas\.android\avd\mslb_test_phone.avd` (and `.ini`) | **`6.90 GB`** (`7,068.3 MB`) | Existing AVD explicitly protected by project constraints. |
| `...\msdl\frontend\android\app\build\outputs` | **`664.0 MB`** | Contains preserved `app-debug.apk` (`267.5 MB`), `app-release.apk` (`219.4 MB`), `app-release.aab` (`122.3 MB`). |
| `C:\Android\Sdk\ndk\27.1.12297006` & `system-images\android-34` | **`2.20 GB`** + **`4.16 GB`** | Actively required by `suffah_p0_03_test` (`android-34/google_apis/x86_64`) and Expo SDK 54 NDK builds. |
| `C:\Users\xioas\{OneDrive, Documents, Downloads, Recordly, .codex, .copilot, awscli}` | **`~9.0 GB`** | Personal user files, desktop tools, and CLI credentials. |
| `C:\Users\xioas\AppData\Local\Google\{Cloud SDK, DriveFS}` | **`1.09 GB`** | Active `gcloud`/`firebase` CLI & Drive sync state. |
| `...\msdl\frontend\android\{app\release.keystore, app\debug.keystore, google-services.json, gradle.properties, local.properties}` | `< 5 MB` | Signing credentials, Firebase config, and project settings. |

---

## 3. Cache Relocation Assessment (`C:` -> `D:\android_tmp`)

| Cache | Can Relocate Without Deletion? | Assessment |
|---|---|---|
| **Gradle User Home (`C:\Users\xioas\.gradle`, `10.16 GB`)** | **Yes** | Copy `C:\Users\xioas\.gradle\{caches,wrapper,daemon,native}` to `D:\android_tmp\gradle` while daemons are stopped (`.\gradlew --stop`), verify byte count, then remove `C:\Users\xioas\.gradle`. Works immediately with `GRADLE_USER_HOME=D:\android_tmp\gradle` already configured in `D:\android_tmp\setup-android-env.ps1`. |
| **npm Cache (`Local\npm-cache`, `9.85 GB`)** | **Yes (or Clean)** | Cleaning via `npm cache clean --force` is instantaneous and safer than copying `182,196` files; future installs can use `D:\android_tmp\npm-cache` if desired via session `npm_config_cache`. |
| **Metro / Temp Caches (`Local\Temp\metro-*`, `201.3 MB`)** | **Already Redirected** | Session `TEMP=D:\android_tmp\temp` and `TMP=D:\android_tmp\temp` automatically send new Metro/Hermes temp files to `D:`. Existing `Local\Temp` files can simply be cleaned. |
| **AVD Data (`mslb_test_phone.avd`)** | **Do Not Move Original** | Best practice: leave `C:\Users\xioas\.android\avd\mslb_test_phone*` intact and create the clean test AVD (`suffah_p0_03_test`) directly under `ANDROID_AVD_HOME=D:\android_tmp\avd`. |

---

## 4. Android Project Build Output Redirection Analysis (Requirement 4)

**Question:** Can `frontend\android` Gradle build outputs be redirected to `D:` without modifying source code or losing existing `C:` APKs/AAB?

- **Mechanism (Zero Repo/Source Edits):** Gradle supports an external `--init-script D:\android_tmp\redirect-build.gradle` (located outside the git repo on `D:`) that redirects project `layout.buildDirectory` (including `:app` and autolinked RN/Expo Android subprojects) to `D:\android_tmp\build\<project.name>`.
- **Impact on Existing Builds:**
  - `frontend\android\app\build\outputs\apk\debug\app-debug.apk`, `outputs\apk\release\app-release.apk`, and `outputs\bundle\release\app-release.aab` on `C:` are **completely untouched** and never overwritten.
- **Technical Caveats (Must Be Verified During Build Stage):**
  1. In Expo SDK 54 / RN `0.81` (`frontend\android\app\build.gradle`), `@react-native/gradle-plugin` uses `layout.buildDirectory` cleanly for codegen/Hermes, **but** third-party native modules using CMake/NDK externalNativeBuild (`app/.cxx` or `node_modules/*/android/.cxx`) can still write small CMake cache metadata beside module folders, and React Native plugins must resolve relative paths via `buildDir` rather than literal `"build/"`.
  2. Therefore, `--init-script` build redirection is **feasible and preserves existing `C:` APKs/AAB**, **provided** we run a quick dry/debug check AND still recommend freeing `~10–15 GB` on `C:` (via Tier 1 `npm-cache` + relocating `.gradle` to `D:`) so Windows and Gradle never operate near `1.65 GB` free!

---

## 5. Recommended Safe Cleanup Order (Awaiting Owner Approval)

1. **Step 1 (Zero-Risk, No Admin Required — recovers `~10.1 GB` on `C:`):**
   - Clear npm download cache (`npm cache clean --force` -> frees `~9.85 GB`) or redirect npm cache.
   - Delete stale user temp files in `C:\Users\xioas\AppData\Local\Temp` (`~180 MB`) and `CrashDumps` (`88.1 MB`).
   - Optionally clear closed Electron `*-updater\pending` installer binaries (`~937 MB`).
2. **Step 2 (Relocation — recovers another `~10.16 GB` on `C:` while keeping warm build caches):**
   - Stop any idle Gradle daemons, copy `C:\Users\xioas\.gradle` -> `D:\android_tmp\gradle`, verify integrity, and remove `C:\Users\xioas\.gradle`.
3. **Step 3 (Optional Windows Admin Cleanup — recovers `~5.3 GB` more on `C:`):**
   - Run Windows Disk Cleanup / `SoftwareDistribution\Download` (`4.91 GB`) + old `Windows\Logs` (`~450 MB`).
4. **Step 4 (Next Build Stage Once `>= 15 GB` Is Free on `C:`):**
   - Keep `frontend\android\app\build\outputs` untouched (`app-release.apk`, `app-release.aab`, `app-debug.apk`), optionally test Gradle `--init-script` to `D:\android_tmp\build`, create clean `suffah_p0_03_test` AVD on `D:\android_tmp\avd`, and execute `P0-03` native verification.

---

**STOPPED AFTER REPORT CREATION.** Awaiting owner approval before cleaning or relocating any directory.
