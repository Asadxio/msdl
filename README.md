# SUFFAH — Digital Madrasa Platform (`صُفَّة`)

Official repository for **SUFFAH** (*Madrasa Tus Salikat Lil Banat*), an Islamic education and daily Deen platform built with Expo SDK 54, React Native 0.81.5, Expo Router, and Firebase.

- **Android Package:** `com.madrasatussalikat.lilbanat`
- **Current Release Candidate:** `1.0.29` (`versionCode 69`) — Production on Play Store currently `1.0.27` (`67`), Internal Testing `1.0.28` (`68`)
- **Firebase Project:** `madrasa-app-50d6c`
- **Website:** https://suffah.nooreharam.com

---

## Core Architecture

| Layer | Technology | Directory |
| --- | --- | --- |
| Mobile App | Expo SDK 54, React Native 0.81.5, TypeScript 5.9, Expo Router, Hermes, New Architecture | `frontend/` |
| Native Local Module | PBKDF2-HMAC-SHA256 async PIN KDF (Kotlin + Swift) | `frontend/modules/suffah-pin-kdf/` |
| Backend | Firebase Cloud Functions v2 (Node.js 22, TypeScript) | `functions/` |
| Security & Data | Firestore, Realtime Database, Cloud Storage, Firebase Auth, App Check | `firestore.rules`, `database.rules.json`, `storage.rules`, `firestore.indexes.json` |
| CI/CD | GitHub Actions (secret-free frontend, backend unit & emulator suites) | `.github/workflows/ci.yml` |

### Key Capabilities
- **Dual Identity Shell:** Guest Daily Deen Hub (`23` Islamic tools, offline practice quiz, prayer times, Qibla, Hijri calendar) + authenticated multi-tenant Madrasa LMS (`Student`, `Teacher`, `Admin`, `Super Admin`).
- **Audio-Only Purdah Live Classes:** Real-time audio sessions via Agora with strict privacy restrictions.
- **Six Locales & RTL:** English (`en`), Urdu (`ur` with `Noto Nastaliq Urdu`), Roman Urdu (`roman_ur`), Arabic (`ar` with `Amiri Quran`), Kannada (`kn`), and Hindi (`hi`) with 100% recursive key parity.
- **Unified Design System:** Emerald green, gold, and ivory palette with full Light/Dark semantic tokens (`frontend/theme/designSystem.ts`) and WCAG AA-safe contrast.
- **Zero-Dependency UI Primitives:** Layout-matched skeletons (`reduceMotion`-aware), paste-safe `OtpCodeInput`, accessible `ProgressIndicator`, `>= 44dp` `SegmentedControl`, pure-RN `AccessibleBarChart`, and `AcademicMonthCalendar`.
- **Hardened Security:** Hardware-backed `expo-secure-store` + async native PBKDF2 PIN verification (`suffah-pin-kdf`), persistent lockout, tenant-scoped Firestore/Storage/RTDB rules, protected signed chat/recording media URLs, and strict release signing (no fallback passwords or debug signing for release).

---

## Local Development

### Prerequisites
- Node.js `20+` (frontend) and `22` (Functions)
- Java `17` (Android Gradle) and Java `21` (Firebase Emulator Suite)
- Android SDK (`compileSdk 36`, `build-tools 36.0.0`, NDK `27.1.12297006`)

### Frontend Setup & Verification
```bash
cd frontend
npm ci
npx tsc --noEmit
npx eslint --quiet .
npx jest --no-coverage --ci
```

### Cloud Functions Setup & Verification
```bash
cd functions
npm ci
npm run build
npx eslint --quiet --ext .ts src
node scripts/runTests.js --suite unit
```

### Firebase Emulator Suite
From repo root (with Java 21 active):
```bash
firebase emulators:exec --project madrasa-app-50d6c --only auth,firestore,database,storage "node functions/scripts/runTests.js --suite emulator"
```

---

## Android Release Build (Local Gradle)

Release signing reads strictly from gitignored `frontend/android/app/keystore.properties` (requires `RELEASE_STORE_FILE`, `RELEASE_STORE_PASSWORD`, `RELEASE_KEY_ALIAS`, `RELEASE_KEY_PASSWORD`) and never falls back to debug keys.

```powershell
# PowerShell (Windows)
$env:JAVA_HOME = 'C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot'
Set-Location frontend\android
.\gradlew.bat --no-daemon assembleRelease   # Signed APK
.\gradlew.bat --no-daemon bundleRelease     # Signed Play Store AAB
```

**Never commit:** `*.keystore`, `*.jks`, `keystore.properties`, `*.apk`, `*.aab`, service-account JSONs, or private `.env` secrets.

---

## Release & Governance Documentation
- [SUFFAH_TRANSFORMATION_ROADMAP.md](./SUFFAH_TRANSFORMATION_ROADMAP.md)
- [SUFFAH_EXPOKIT_SIX_COMPONENT_INTEGRATION_REPORT.md](./SUFFAH_EXPOKIT_SIX_COMPONENT_INTEGRATION_REPORT.md)
- [SUFFAH_PRODUCTION_ROLLBACK_PLAN.md](./SUFFAH_PRODUCTION_ROLLBACK_PLAN.md)
- [SUFFAH_STAGED_RELEASE_RUNBOOK.md](./SUFFAH_STAGED_RELEASE_RUNBOOK.md)
- [RELEASE_NOTES.md](./RELEASE_NOTES.md)
