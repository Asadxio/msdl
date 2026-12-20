# SUFFAH Release Notes

## Release `1.0.29` (`versionCode 69`) — `com.madrasatussalikat.lilbanat`

> Confirmed via live Google Play Console inspection on 2026-12-20: highest uploaded `versionCode` across all tracks (`Production: 67 / 1.0.27`, `Internal testing: 68 / 1.0.28`, `Closed - Alpha: 56 / 1.0.16`) is **`68`**. Next valid `versionCode` is **`69`**.

### Play Store Release Notes (User-Facing)
- Refined Home and Daily Deen Hub with clearer Next Prayer prominence, compact Daily Ayah with Copy & Share, and organized tool categories.
- Added smooth layout-matched loading skeletons across Home, Courses, Library, Course Details, and Admin Dashboard.
- Added an interactive Academic Month Calendar with timetable, live class, exam, holiday, and assignment indicators in all 6 languages with RTL support.
- Upgraded course, lesson, quiz, and goal progress bars plus filter controls for better readability, dark mode contrast, and accessibility (`>= 44dp` touch targets).
- Improved private Taharat PIN entry and added verified institution/analytics charts on the Admin Dashboard.
- Strengthened security, PIN storage (`SecureStore` + async native PBKDF2), offline audio/video modernization, and TalkBack accessibility coverage.

### Technical Changelog (Since `02e958c`)
- **UI & Design System:** Phase A/B/C Home & Daily Deen Hub refinement; bundled `Amiri Quran`, `Noto Nastaliq Urdu`, `Plus Jakarta Sans`, and `Cormorant Garamond`; WCAG AA-safe `goldText` tokens; zero `allowFontScaling={false}` runtime overrides.
- **Six Zero-Dependency UI Capabilities:**
  - `SkeletonShimmer.tsx` (`reduceMotion`, theme tokens, 4 layout-matched skeletons)
  - `OtpCodeInput.tsx` (single-input paste/autofill, LTR digit lock, masked variable-length PIN support)
  - `ProgressIndicator.tsx` & `ProgressSteps` (RTL-aware, `progressbar` semantics)
  - `SegmentedControl.tsx` (`>= 44dp`, equal/scrollable modes, `tablist`/`tab` roles)
  - `AccessibleBarChart.tsx` (pure RN horizontal/stacked bars, TalkBack summaries, zero fabricated metrics)
  - `AcademicMonthCalendar.tsx` (42-cell month grid, 6-locale labels, RTL chevrons)
- **Media & Offline:** `expo-audio` / `expo-video` migration; `expo-image` migration; protected signed chat/recording media URL cache (`Phase A/B`).
- **Security & Hardening:** Hardware-backed `SecureStore` + native `suffah-pin-kdf` Kotlin/Swift module; strict Gradle release signing (zero fallback passwords or debug fallback); hardened `AndroidManifest.xml` permissions (`CAMERA`, `SYSTEM_ALERT_WINDOW`, `READ_MEDIA_*` removed; scoped storage capped); tenant-scoped live-class/attendance queries; admin user-management Cloud Functions; Firestore/Storage/RTDB rule hardening; `agoraTokenGenerator` removed.
- **Localization:** Full 6-locale recursive key parity (`en`, `ur`, `roman_ur`, `ar`, `kn`, `hi`) including `calendar.*` keys.
- **CI/CD:** Secret-free `.github/workflows/ci.yml` covering frontend (`tsc`, `eslint`, `jest`), Functions (`build`, `eslint src`, all 68 unit suites), and Firebase Emulator (`28` suites, Node 22, JDK 21).
- **Repo Hygiene Fix:** Fixed `frontend/.gitignore` (`android/` → `/android/`, `ios/` → `/ios/`) so `frontend/modules/suffah-pin-kdf/{android,ios}` native sources are tracked while `frontend/android/`, `modules/**/android/build/`, keystores, and build outputs remain ignored.

### Deployment & Rollback Summary
- **Backend/Rules:** Previously deployed separately under Phases 3.4–3.7B; **no Firebase production deployment is executed in this release preparation**.
- **Rollback Plan:** Preserve previous APK/AAB backups (`D:\android_tmp\apk_backup\`, v68 AAB `43F9C605...`, v68 APK `8CB5822B...` & `750305CC...`). On Play Console, halt staged rollout immediately if crash/ANR spikes occur and retain the prior healthy release bundle; see [SUFFAH_PRODUCTION_ROLLBACK_PLAN.md](./SUFFAH_PRODUCTION_ROLLBACK_PLAN.md).
