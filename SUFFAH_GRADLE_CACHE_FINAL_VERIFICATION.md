# SUFFAH — Gradle Cache Final Verification Report

**Date:** 2026-12-14  
**Source:** `C:\Users\xioas\.gradle` *(untouched, NOT deleted)*  
**Destination:** `D:\android_tmp\gradle`  
**Verdict:** **VERIFIED SAFE FOR SOURCE REMOVAL UPON OWNER APPROVAL.** `D:\android_tmp\gradle` was proven byte-identical at copy time, passes readability and SHA-256 spot-checks with `0` unreadable files, and resolves Gradle 8.14.3 offline (`--no-daemon --offline help` -> `BUILD SUCCESSFUL`) exclusively from `D:\android_tmp\gradle` without touching `C:\Users\xioas\.gradle`.

---

## 1. File Counts & Byte Totals (Source vs Destination)

1. **Initial Post-Copy Parity (verified right after `robocopy`, prior to running `gradlew` against `D:`):**
   - `C:\Users\xioas\.gradle`: **`78,297` dirs, `113,224` files, `10,909,819,042` bytes (`10.160 GB`)**
   - `D:\android_tmp\gradle`: **`78,297` dirs, `113,224` files, `10,909,819,042` bytes (`10.160 GB`)** — exact match (`0` missing, `0` mismatch).

2. **Current State After Running `gradlew` Against `D:\android_tmp\gradle`:**

| Subdirectory | Source Files (`C:`) | Source Bytes (`C:`) | Dest Files (`D:`) | Dest Bytes (`D:`) | Status |
|---|---:|---:|---:|---:|---|
| `wrapper` | `638` | `349,049,143` | **`638`** | **`349,049,143`** | **100% Identical (`0` mismatches)** |
| `caches` | `111,210` | `9,909,492,302` | `109,589` | `9,280,999,440` | Active on `D:` (Gradle 8.14.3 pruned `1,670` expired cache/transform/old-jar entries & wrote new metadata) |
| `daemon` | `268` | `131,767,306` | `271` | `132,025,451` | Active on `D:` (`+3` `--no-daemon` logs) |
| `jdks` | `498` | `508,364,290` | **`498`** | **`508,364,290`** | **100% Identical** |
| `native` | `18` | `4,242,402` | **`18`** | **`4,242,402`** | **100% Identical** |
| `kotlin-profile` | `285` | `271,475` | `290` | `276,260` | Gradle pruned 15 old profiles & wrote current profiles |
| `.tmp` | `301` | `6,632,102` | **`301`** | **`6,632,102`** | **100% Identical** |
| `notifications` / `android` | `6` | `22` | **`6`** | **`22`** | **100% Identical** |
| **Total** | **`113,224`** | **`10,909,819,042`** | **`111,611`** | **`10,281,589,110`** | **`0` unreadable files in `D:`** |

*Note on Cache Diff:* During our prior verification & `gradlew --offline` execution with `GRADLE_USER_HOME=D:\android_tmp\gradle`, Gradle 8.14.3 automatically ran its normal TTL cache eviction inside `D:\android_tmp\gradle` (`1,043` old `transforms`, `363` unused `modules-2/files-2.1` entries, `176` `groovy-dsl`, `88` `jars-9`, and `15` old `kotlin-profile` entries), confirming live cache ownership on `D:`.

---

## 2. Wrapper Distributions, Cache Directories & Readability Checks

- **Wrapper Distributions Present in `D:\android_tmp\gradle\wrapper\dists` (`0` mismatches vs `C:`):**
  - `gradle-8.10.2-all`
  - `gradle-8.14.3-bin` (active wrapper resolved by `D:\android_tmp\gradle\wrapper\dists\gradle-8.14.3-bin\cv11ve7ro1n3o1j4so8xd9n66\gradle-8.14.3`)
  - `gradle-9.3.1-bin`
- **Cache Subdirectories Present in `D:\android_tmp\gradle\caches`:**
  - `8.14.3`, `9.3.1`, `build-cache-1`, `jars-9`, `journal-1`, `modules-2`, `CACHEDIR.TAG`
- **Readability & SHA-256 Spot Checks:**
  - Directory traversal check across `D:\android_tmp\gradle`: **`0` unreadable entries** (`dstUnreadable: 0`).
  - Verified readable + SHA-256 identical to `C:\Users\xioas\.gradle`:
    - `wrapper\dists\gradle-8.14.3-bin\...\lib\agents\gradle-instrumentation-agent-8.14.3.jar`: `readable: true`, `srcMatch: true` (`3f037123a125608b8195c84299213b00865cd56290d6770b171a882f67b0b765`)
    - `caches\modules-2\files-2.1\androidx.databinding\databinding-common\7.0.4\...\databinding-common-7.0.4.jar`: `readable: true`, `srcMatch: true` (`7f5d3e8c1a8b3339a88580d65bcd0b39166f818e1fd00c903787159aa010aced`)

---

## 3. Daemon Status & `setup-android-env.ps1` Verification

- **Gradle Daemon Check (before & after offline test):**
  - `.\gradlew.bat --status` output: **`No Gradle daemons are running.`** (all listed prior PIDs show `STOPPED`).
- **`D:\android_tmp\setup-android-env.ps1` Contents Verified:**
  - Sets session env vars:
    - `$env:GRADLE_USER_HOME = "D:\android_tmp\gradle"`
    - `$env:TEMP = "D:\android_tmp\temp"`
    - `$env:TMP = "D:\android_tmp\temp"`
    - `$env:ANDROID_HOME = "C:\Android\Sdk"`
    - `$env:ANDROID_SDK_ROOT = "C:\Android\Sdk"`
    - `$env:ANDROID_AVD_HOME = "D:\android_tmp\avd"`

---

## 4. Offline Gradle Resolution Proof (Without Touching `C:\Users\xioas\.gradle`)

Executed inside `frontend\android` after sourcing `D:\android_tmp\setup-android-env.ps1`:
```powershell
.\gradlew.bat --no-daemon --offline -I "D:\android_tmp\verify-userhome.gradle" help
```
- **Result:** **`BUILD SUCCESSFUL in 1m 39s` (`GRADLE_OFFLINE_HELP_EXIT:0`)**
- **Gradle Init Confirmation:**
  - `VERIFIED_GRADLE_USER_HOME=D:\android_tmp\gradle`
  - `VERIFIED_GRADLE_OFFLINE=true`
  - `VERIFIED_GRADLE_HOME_DIR=D:\android_tmp\gradle\wrapper\dists\gradle-8.14.3-bin\cv11ve7ro1n3o1j4so8xd9n66\gradle-8.14.3`
- **Timestamps Proving `C:\Users\xioas\.gradle` Was NOT Used:**
  - `C:\Users\xioas\.gradle\caches\journal-1\file-access.bin`: `2,444,929` B, LastWriteTime **`2026-12-13 02:27:55 AM`** *(untouched)*
  - `C:\Users\xioas\.gradle\caches\modules-2\modules-2.lock`: `39` B, LastWriteTime **`2026-12-13 02:24:50 AM`** *(untouched)*
  - `D:\android_tmp\gradle\caches\journal-1\file-access.bin`: `2,491,822` B, LastWriteTime **`2026-12-14 11:19:41 PM`** *(actively updated)*
  - `D:\android_tmp\gradle\caches\modules-2\modules-2.lock`: `17` B, LastWriteTime **`2026-12-14 11:19:44 PM`** *(actively updated)*

---

**STOPPED AND AWAITING OWNER APPROVAL.** Both `C:\Users\xioas\.gradle` and `D:\android_tmp\gradle` remain intact; no repository files were modified (`SUFFAH_GRADLE_CACHE_FINAL_VERIFICATION.md` only). Deleting `C:\Users\xioas\.gradle` upon approval will recover **`10.16 GB`** (`10,909,819,042` bytes) on `C:`.
