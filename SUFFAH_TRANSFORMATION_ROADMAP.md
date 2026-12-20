# SUFFAH — Prioritized Enterprise Transformation Roadmap (Phase 10)

Sequenced into **Quick Wins** (fast safety, lint & cleanup wins with minimal blast radius) and **P0 → P4 Milestones**. Every task requires strict automated tests + regression runs before merging.

---

## Quick Wins Track (Week 1 — High Impact, Low Risk)
- **T-QW-01 (`admin/islamic-content.tsx` Hook Crash Fix):** Move `useCallback` / `usePullToRefresh` above early `return null`. (`Effort: 0.5d`)
- **T-QW-02 (Clean Root Workspace & Unused Deps):** Remove stale root `package.json` Expo v56 pollution, archive `45` old `.md` reports into `docs/archive/`, remove `mslb-release-v50.apk` / `suffah-release-v50.apk` from workspace root, prune unused `@google/genai` & `agora-token` & `frontend/lib/agoraTokenGenerator.ts` (and unused `react-native-maps` unless map UI is adopted). (`Effort: 1d`)
- **T-QW-03 (Remove Dead Cloud Function Stub):** Delete deprecated `submitPaymentReference.ts` export from `functions/src/index.ts`. (`Effort: 0.5d`)
- **T-QW-04 (`AdminDashboard.tsx` Dynamic Breakpoints & Font BOM):** Replace static module-scope `Dimensions.get('window')` with `useWindowDimensions()`; strip UTF-8 BOM from `quranStarterSurahs.ts`. (`Effort: 0.5d`)

---

## P0 — Critical Security, Stability & CI/CD Gate Fixes (Weeks 1–3)

### P0-01 — Fix `react-hooks/rules-of-hooks` & Restore Clean Lint Gates (FE + BE)
- **Problem:** Frontend ESLint fails (`66` errors, `610` warnings, including 2 crash-risk Hook rule violations); Backend `functions` lint fails (`1,392` problems).
- **Proposed Solution:** Fix conditional hooks immediately; fix `no-unescaped-entities` / unused directives across frontend; align `functions/.eslintrc` + `tsconfig.eslint.json` so `npm run lint` exits `0` across CI.
- **Files Affected:** `frontend/app/admin/islamic-content.tsx`, top lint files (`azaan-audio/index.tsx`, `(tabs)/about.tsx`, `tasbeeh.tsx`), `functions/src/*`, `functions/.eslintrc.*`.
- **Dependencies:** None. **Risk:** Low. **Estimated Effort:** `3–4 days`.
- **Tests Required:** Zero errors on `expo lint` and `functions npm run lint`; full `tsc --noEmit` & Jest regression.
- **Acceptance Criteria:** CI fails on any `error`-level ESLint violation cleanly at `0` errors.

### P0-02 — Wire All `91` Backend Tests & Isolate Emulator Security Gate
- **Problem:** `35/91` test files in `functions/tests/` are excluded from `functions/package.json` `"test"` (including deletion lifecycle, Agora/AI limits, batch6 launch guards). Emulator tests hang if run without Emulator Suite.
- **Proposed Solution:** Split `"test:unit"` (all `68` pure Node/mocha suites) from `"test:emulator"` (`firebase emulators:exec` wrapping the `23` rules/emulator suites) and wire all `91` tests cleanly.
- **Files Affected:** `functions/package.json`, `.github/workflows/*` (if configured).
- **Dependencies:** Java/Firebase CLI in CI for emulator target. **Risk:** Low. **Estimated Effort:** `2 days`.
- **Tests Required:** All `68` unit suites + `23` emulator suites executed under isolated CI run.
- **Acceptance Criteria:** `0` unwired test files remain in `functions/tests/`.

### P0-03 — Harden App Lock & Taharat PIN Storage (`expo-secure-store`)
- **Problem:** `appLock.ts` (`SHA256` static salt) and `taharatStorage.ts` store 4-digit PIN hashes in unencrypted `AsyncStorage` (`< 1ms` brute-force), and lockout attempts live solely in JS RAM (bypassable via app restart).
- **Proposed Solution:** Add `expo-secure-store`, migrate PIN verification + per-user random salt + persisted lockout timestamp to Android Keystore-backed storage with seamless one-time migration for existing `AsyncStorage` users.
- **Files Affected:** `frontend/package.json`, `frontend/lib/appLock.ts`, `frontend/lib/taharatStorage.ts`, tests.
- **Dependencies:** Native dev client / prebuild test on Android. **Risk:** Medium (migration safety). **Estimated Effort:** `2–3 days`.
- **Tests Required:** Unit tests proving persisted lockout survives simulated session reload + legacy PIN upgrade works without locking existing users out.
- **Acceptance Criteria:** Zero PIN hashes saved in plaintext `AsyncStorage`.

### P0-04 — Restrict API Keys, Enable Firebase App Check & Close Purdah Storage Token Exposure
- **Problem:** Long-lived `getDownloadURL` tokens in `recordings`, `submissions`, and `chat` persist indefinitely; Google Maps key sits inside `app.json` despite unused `react-native-maps`; App Check not confirmed enabled.
- **Proposed Solution:** Enforce short-lived signed/streamed access (`getRecordingPlaybackUrl`) across all recording/submission players, strip `"Open Externally"` link for Purdah recordings, remove unused `react-native-maps`/key (or apply package+SHA-1 Cloud Console restrictions), and enable **Firebase App Check (Play Integrity)**.
- **Files Affected:** `frontend/app.json`, `frontend/app/recordings.tsx`, `frontend/lib/classRecordingCloud.ts`, `functions/src/recordings/recordingAccess.ts`, `storage.rules`.
- **Dependencies:** `OD-06`, Cloud Console API restriction. **Risk:** Medium (breaking legacy cached recording URLs if not migrated gracefully). **Estimated Effort:** `4–5 days`.
- **Tests Required:** Storage rules & recording access emulator tests + playback test on Android.
- **Acceptance Criteria:** Suspended/unenrolled students cannot replay private class recordings via previously copied URLs.

### P0-05 — Prune 24 Orphan Libraries & Automated Firestore Backup Policy
- **Problem:** `24` dead `.ts` files sit unreferenced inside `frontend/lib/` (including `agoraTokenGenerator.ts`), confusing maintainers; zero automated daily Firestore export pipeline verified in repository.
- **Proposed Solution:** Delete verified dead libraries after double-checking test imports; deploy scheduled Cloud Scheduler / `gcloud firestore export` job to versioned GCS bucket + PITR enablement.
- **Files Affected:** `frontend/lib/*` (24 orphan files), `deployment/` backup scripts/docs.
- **Dependencies:** GCS bucket & IAM permissions. **Risk:** Low. **Estimated Effort:** `2 days`.
- **Tests Required:** `tsc` + Jest + ESLint pass cleanly after orphan removal.
- **Acceptance Criteria:** Zero unreferenced dead engine/token generator files; daily Firestore backup verified in Cloud Console.

---

## P1 — Major Visual, Accessibility & UX Defect Fixes (Weeks 4–6)

### P1-01 — Unified Design System Tokens & Multi-Script Typography Bundling
- **Problem:** 5 conflicting styling sources (`theme.ts`, `tokens.ts`, `design_guidelines.json`, inline `THEME`, `6,291` inline hexes); Dark Mode works in only `35/177` UI files; only `SpaceMono-Regular.ttf` bundled (zero Arabic Uthmani/Urdu Nastaliq fonts); gold & muted text contrast fails WCAG AA 4.5:1.
- **Proposed Solution:** Implement single semantic `useDesignTokens()` (`#0B3D2E`, `#06281E`, Warm Ivory `#F7F5EF`, Gold border `#C6A15B` / contrast-safe text `#8A631A`), bundle `PlusJakartaSans`, `CormorantGaramond` (headings), `AmiriQuran` & `NotoNastaliqUrdu` via `expo-font`, delete local `THEME` objects & `emergentagent.com` URLs in `constants/theme.ts`.
- **Files Affected:** `frontend/constants/theme.ts`, `frontend/theme/tokens.ts`, `frontend/context/ThemeContext.tsx`, `frontend/assets/fonts/`, `frontend/app/_layout.tsx`.
- **Dependencies:** `OD-03`, `OD-08`. **Risk:** Low–Medium (layout shift on Nastaliq line heights). **Estimated Effort:** `1 week`.
- **Tests Required:** Theme contrast unit tests + visual verification on Light & Dark modes across Android small (`360dp`) & tablet (`840dp`).
- **Acceptance Criteria:** Consistent Light & Dark Mode contrast `>= 4.5:1` across design primitives; bundled Arabic & Urdu fonts render cleanly offline.

### P1-02 — Build Core Reusable UI Primitives & Eliminate `Alert.alert` Spam
- **Problem:** `163` custom `StyleSheet` files, duplicate `SectionCard`, `639` blocking `Alert.alert` calls, `0` global Toast feedback, `< 31%` TalkBack `accessibilityLabel` coverage.
- **Proposed Solution:** Complete `frontend/components/ui/` (`AppHeader`, `AppButton`, `AppCard`, `AppInput`, `StatusPill`, `ToastProvider`, `ConfirmSheet`, `SkeletonList`), enforce `44dp` minimum touch targets + `accessibilityLabel`/`accessibilityRole` lint check on core primitives.
- **Files Affected:** `frontend/components/ui/*`, `frontend/app/_layout.tsx` (mount `ToastProvider`).
- **Dependencies:** `P1-01`. **Risk:** Low. **Estimated Effort:** `1 week`.
- **Tests Required:** Component unit & accessibility role assertions.
- **Acceptance Criteria:** Non-destructive actions (Save, Copy UPI, Mark Complete) show calm Toasts; modal Alerts reserved solely for destructive confirmations or blocking errors.

### P1-03 — Consolidate Navigation Shell & Eliminate Duplicate Routes
- **Problem:** `7` hidden tabs (`href: null`) in `(tabs)/_layout.tsx`; `5` duplicate `more/*` wrapper routes; `46+` flat menu links in `more/index.tsx`; Profile tab overloaded with `(tabs)/about.tsx` (`3,758` lines).
- **Proposed Solution:** Clean **5-tab shell** (`Home`, `Learn`, `Deen Hub`, `Connect`, `Account`), delete duplicate `more/*` shims (`<Redirect>` for deep links if needed), split User Profile / Account from `Madrasa Info & Support`.
- **Files Affected:** `frontend/app/(tabs)/_layout.tsx`, `frontend/app/more/*`, `frontend/app/(tabs)/about.tsx` (split), `frontend/lib/navigationGuard.ts`.
- **Dependencies:** `P1-01`, `P1-02`, `OD-01`. **Risk:** Medium (deep-link & push route mapping). **Estimated Effort:** `1.5 weeks`.
- **Tests Required:** `navigation.test.ts`, `navigationGuard.test.ts`, notification deep-link routing tests.
- **Acceptance Criteria:** Zero `href: null` tabs; zero duplicate menu routes; every screen `< 1` back press ambiguity.

### P1-04 — Wire Notification Preferences End-to-End & Clean Settings
- **Problem:** Multiple `settings.tsx` toggles (`Sound`, `Vibration`, `Quiet Hours`, channel prefs) are fragmented or don't cleanly sync with server push / alarm schedules.
- **Proposed Solution:** Persist unified `NotificationPreferences` document cleanly in `users/{uid}/preferences/notifications`, enforce Quiet Hours & channel opt-outs inside `notificationTriggers.ts` and `prayerAlarmService.ts`, remove any unwired dummy UI rows.
- **Files Affected:** `frontend/app/settings.tsx`, `frontend/lib/notificationCenter.ts`, `functions/src/notifications/notificationTriggers.ts`.
- **Dependencies:** `P1-02`. **Risk:** Low. **Estimated Effort:** `1 week`.
- **Tests Required:** Preference persistence + cloud trigger opt-out unit test.
- **Acceptance Criteria:** Every single visible toggle in Settings produces a verifiable behavior change.

---

## P2 — Core Architecture Refactoring & Media Modernization (Weeks 7–11)

### P2-01 — Split `DataContext` & Adopt Typed Query Caching
- **Problem:** `1,391`-line `DataContext.tsx` triggers broad re-renders and mixes local courses/MSLB pricing defaults (`OFFICIAL_COURSE_FEES`) with global state.
- **Proposed Solution:** Decompose into domain query hooks (`useCourses`, `useCourseCurriculum`, `useEnrollments`, `useTeachers`, `useLibrary`) backed by `@tanstack/react-query` (or thin normalized store), deleting hardcoded fallback fees from client defaults.
- **Files Affected:** `frontend/context/DataContext.tsx`, `frontend/app/(tabs)/*`, `frontend/app/course/[id].tsx`, `functions/src/payments/createRazorpayOrder.ts`.
- **Dependencies:** `OD-04`. **Risk:** High (core data flow). **Estimated Effort:** `2 weeks`.
- **Tests Required:** Integration tests covering org-switch cache invalidation (multi-tenant isolation!) & course progress sync.
- **Acceptance Criteria:** Updating lesson progress re-renders only active course components; switching Madrasa cleanly purges prior org caches.

### P2-02 — Unify All 4 Audio Systems on `expo-audio` & `GlobalAudioContext`
- **Problem:** Deprecated `expo-av` runs across `quran-reader.tsx`, `recordings.tsx`, `live-class/[id].tsx`, `islamic-radio.tsx`, causing overlapping playback states and SDK upgrade risk.
- **Proposed Solution:** Migrate `expo-av` -> `expo-audio` inside a single `GlobalAudioContext` supporting Quran Ayah-timing sync, Dars speed (`0.75x–2x`), Live Radio, and lockscreen controls cleanly, while keeping recording safely encapsulated.
- **Files Affected:** `frontend/context/GlobalAudioContext.tsx`, `frontend/app/quran-reader.tsx`, `frontend/app/recordings.tsx`, `frontend/app/live-class/[id].tsx`, `frontend/lib/classRecording.ts`, `frontend/package.json`.
- **Dependencies:** Prebuild native audio testing. **Risk:** Medium–High. **Estimated Effort:** `1.5–2 weeks`.
- **Tests Required:** Manual Android foreground/background audio lockscreen + phone interruption QA.
- **Acceptance Criteria:** `expo-av` completely removed from `package.json`; switching from Quran to Recordings transitions audio cleanly with persistent MiniPlayer.

### P2-03 — Decompose Top 8 Mega-Screens & Upgrade Lists/Images (`FlashList` + `expo-image`)
- **Problem:** `8` screens exceed `2,300` lines each; `30` files use uncached RN `Image`; `0` screens use `FlashList`.
- **Proposed Solution:** Break `live-class/[id].tsx`, `chat/[id].tsx`, `course/[id].tsx`, `payment.tsx`, `admin/manage-academics.tsx`, `TeacherDashboard.tsx`, `about.tsx`, and `quran-reader.tsx` into `< 400`-line parent shells + focused feature modules; migrate long lists to `@shopify/flash-list` and images to `expo-image`.
- **Files Affected:** Top 8 monolithic screens + components + `frontend/package.json`.
- **Dependencies:** `P1-01`, `P1-02`, `P2-01`. **Risk:** Medium (touching core workflows). **Estimated Effort:** `2.5–3 weeks`.
- **Tests Required:** Full Jest suite + Maestro/Playwright UI smoke flows across Student/Teacher/Admin journeys.
- **Acceptance Criteria:** Zero screen files exceed `500` lines; smooth 60 FPS scroll on *Al-Baqarah* & 500-msg chat.

### P2-04 — Standardize Multi-Tenant Org Membership IDs & Self-Host Quran Roman Assets
- **Problem:** Dual `org:uid` / `org_uid` rule lookups burn Firestore rule read budget; `quranApi.ts` depends on external Blogspot RSS for Roman Urdu.
- **Proposed Solution:** Backfill all `organization_memberships` onto single canonical `{org}_{uid}` format, simplify `firestore.rules` & `storage.rules` helpers cleanly, and host immutable versioned Roman Urdu JSON on `suffah.nooreharam.com` CDN.
- **Files Affected:** `functions/scripts/*`, `firestore.rules`, `storage.rules`, `frontend/lib/quranApi.ts`.
- **Dependencies:** Careful dual-read -> migrate -> single-read rollout + full rules emulator suite. **Risk:** High (authz sensitive). **Estimated Effort:** `1 week`.
- **Tests Required:** All `23` Firebase Emulator security suites.
- **Acceptance Criteria:** Rule read count per write halved; zero dependency on `blogspot.com`.

---

## P3 — Product Differentiation & Institutional Workflows (Weeks 12–15)
- **P3-01 Unified Academic Calendar:** Merge `Timetable`, `Holidays`, `Assignments Due`, `Live Classes`, & `Hijri Events` cleanly. (`1.5 wks`)
- **P3-02 Teacher Assignment Grading & Structured Feedback Flow:** Full rubric marks/audio feedback + push alert on grade. (`1.5 wks`)
- **P3-03 Parent / Guardian Read-Only View (`if approved in OD-02`):** Read-only linked Hifz/Attendance/Fee dashboard without leaking class chat. (`2.5 wks`)
- **P3-04 Offline Download Manager & Global Library Search:** Manage cached Quran audio, Dars MP3s, and PDFs cleanly in one storage screen. (`1.5 wks`)

---

## P4 — Accessibility Certification, Localization & Growth (Weeks 16+)
- **P4-01 TalkBack / WCAG AA Audit Sweep & True RTL/Multilingual Support:** Resolve remaining `accessibilityLabel` gaps (`100%` coverage), optional Kannada (`kn`) / Hindi (`hi`) localization (`OD-03`), proper per-screen RTL (`ur`, `ar`).
- **P4-02 Cold-Start & Memory Profiling on Budget Android Hardware:** Baseline on 2–3GB RAM Android device (`adb systrace`), trim bundle size & startup TTI.
- **P4-03 Institutional Analytics & Funnel Observability:** Privacy-safe Crashlytics/Analytics conversion tracking (`Guest Daily Tools` → `Join Madrasa` → `Campus Created`) + automated Play Console internal/production CI workflow checks.


---

## Implementation Status Matrix (Updated 2026-12-20)

Latest verified local baseline (no final APK built, no production deploy):
- Frontend: `npx tsc --noEmit` (`0`), `npx eslint --quiet .` (`0`), `npx jest --no-coverage --ci` (**102/102 suites, 863/863 tests**)
- Backend: `npx eslint --quiet --ext .ts src` (`0`), `node scripts/runTests.js --suite unit` (**68/68 suites: 62 node, 6 mocha**), `firebase emulators:exec --project madrasa-app-50d6c --only auth,firestore,database,storage "node functions/scripts/runTests.js --suite emulator"` (**28/28 suites**)
- CI YAML (`.github/workflows/ci.yml`): secret-free (`permissions: contents: read`), validated with both `pyyaml` and `js-yaml`; `firebase.json` explicitly pins `"database": { "port": 9000 }`.

| ID | Track | Status | Evidence / Remaining Work |
|---|---|---|---|
| `T-QW-01` | Quick Win | **Completed (Verified)** | `admin/islamic-content.tsx` last hook line 146 before early `return null` (line 152); FE ESLint exits `0`. |
| `T-QW-02` | Quick Win | **Partial — Owner-Gated (`OD-10`)** | `agoraTokenGenerator.ts` removed; `react-native-maps` absent from `frontend/package.json` & `app.json`. Root `package.json`, `mslb-release-v50.apk`, `suffah-release-v50.apk`, and 59 `SUFFAH_*.md` preserved pending `OD-10`. |
| `T-QW-03` | Quick Win | **Owner-Dependent / Deferred** | `functions/src/index.ts:23` still exports `submitPaymentReference` (no external source callers); left intact pending explicit prod function removal sign-off. |
| `T-QW-04` | Quick Win | **Completed (Verified)** | Zero `Dimensions.get` in `AdminDashboard.tsx`; `quranStarterSurahs.ts` has no UTF-8 BOM (starts with `69 6D 70`). |
| `P0-01` | P0 | **Completed (FE & BE `src`) / Partial (`P0-01B`)** | `frontend` (`npx eslint --quiet .` -> `0`, after adding `/* global jest */` to `frontend/test/expoUpdatesMock.js`) and `functions/src` (`npx eslint --quiet --ext .ts src` -> `0`). Legacy CommonJS `functions/tests/*.js` & `scripts/*.js` keep `espree` warning-level style rules (`P0-01B`). |
| `P0-02` | P0 | **Completed (Verified)** | `functions/scripts/runTests.js` discovers all **96** `*.test.js` files (`68` unit + `28` emulator). `.github/workflows/ci.yml` runs all 68 unit suites and all 28 emulator suites (Node 22, Temurin JDK 21, `firebase-tools@15.28.2`, zero secrets). |
| `P0-03` | P0 | **Code Complete — Physical-Device QA Pending** | `pinSecurity.ts`, `appLock.ts`, `taharatStorage.ts`, `expo-secure-store` `~15.0.8`; Jest passes. Re-test on final physical Android build. |
| `P0-04` | P0 | **Partial — Owner / Deploy Dependent** | `protectedMediaCache.ts` + `useProtectedChatMediaUrl.ts` + `chat/[id].tsx` + `sessionStorageCleanup.ts` (Phase A/B) hardened; `appCheck.ts` added; Maps key removed from `app.json`. Pending owner: App Check Play Integrity registration/enforcement, strict `firestore.rules` deploy, Chat Media Phase C/D. |
| `P0-05` | P0 | **Partial — Owner-Dependent** | Dead `agoraTokenGenerator.ts` removed; remaining orphan review deferred for safety. Daily scheduled Firestore backup / PITR policy requires GCP owner setup (`madrasa-app-50d6c-firestore-backups-as1` exists from Phase 3.3). |
| `P1-01` | P1 | **Source Complete — Visual Device QA Pending** | `frontend/theme/fonts.ts` bundles `PlusJakartaSans`, `CormorantGaramond`, `AmiriQuran`, `NotoNastaliqUrdu` via `@expo-google-fonts/*`; zero `emergentagent` URLs in `theme.ts`. Pending Light/Dark & `360dp`/`840dp` device QA. |
| `P1-02` | P1 | **Partial — Primitives Complete** | `AppCard`, `AppHeader`, `ConfirmSheet`, `StatusPill`, `ToastProvider` implemented. `446` `Alert.alert` calls remain (confirmations, validation, errors, and security warnings intentionally kept). |
| `P1-03` | P1 | **Safe Compatibility Complete** | 5 duplicate `more/*` routes converted to `<Redirect>` shims. **8 `href: null` tabs** in `(tabs)/_layout.tsx` intentionally retained to avoid breaking active `/(tabs)/` callers without standalone routes. |
| `P1-04` | P1 | **Completed (Verified in Unit & Emulator)** | `functions/src/notifications/notificationPreferences.ts` + unit/rules tests (`notificationPreferences.test.js`, `notification_preferences_rules.test.js`, FE `notificationPreferences.test.ts`) PASS. Strict prod rules deploy pending owner release. |
| `P2-01` | P2 | **Partial — Owner-Dependent (`OD-04`)** | `DataContext.tsx` reduced to `599` lines with domain hooks in `frontend/hooks/data/`. `OFFICIAL_COURSE_FEES` (`DataContext.tsx:49,82`) kept pending `OD-04` live Firestore fee verification. |
| `P2-02` | P2 | **Migration Implemented — Physical-Device QA Pending** | `expo-audio@~1.1.1`, `expo-video@~3.0.16`, `audioEngine.ts` implemented & Jest-verified. `expo-av@~16.0.8` intentionally retained until physical Android audio/lockscreen/interruption QA passes. |
| `P2-03` | P2 | **Partial — Pending Scope / Device Decision** | 13 typed components extracted across top screens, though 9 files remain `1,702–3,234` lines (`about.tsx` `3,234`, `live-class/[id].tsx` `3,062`, `chat/[id].tsx` `2,897`, `settings.tsx` `2,556`, `TeacherDashboard.tsx` `2,502`, `manage-academics.tsx` `2,497`, `payment.tsx` `2,421`, `course/[id].tsx` `2,165`, `quran-reader.tsx` `1,702`). `expo-image` adopted; `@shopify/flash-list` intentionally NOT installed. |
| `P2-04` | P2 | **Partial — Owner-Dependent (`OD-08`)** | Legacy membership compatibility kept (`--prune-legacy` not run). `quranApi.ts` supports self-hosted Roman Urdu when configured, with `blogspot.com` fallback (line 273) pending `OD-08` licensing/hosting confirmation. |
| `P3-01` | P3 | **Code Complete — Device QA Pending** | `frontend/lib/academicCalendar.ts` + `academicCalendar.test.ts` PASS. |
| `P3-02` | P3 | **Code Complete — Device QA Pending** | `TeacherQuizFeedbackModal.tsx`, `TeacherQuizAssessmentsSection.tsx`, `courseMilestones.ts` + tests PASS. |
| `P3-03` | P3 | **Deferred (`OD-02`)** | Guardian Portal explicitly deferred to a future phase by owner decision `OD-02`. |
| `P3-04` | P3 | **Code Complete — Device QA Pending** | `offlineAudioCache.ts`, `offlineSyncEngine.ts`, `quranAudioDownloader.ts`, `app/search.tsx`, and `globalSearch.test.ts` PASS. |
| `P4-01` | P4 | **Source Complete — Device QA & `OD-07` Pending** | TalkBack source coverage `99.8%` (`1,618/1,621`; 3 intentional non-actionable/forwarding elements). `LanguageContext.tsx` supports 6 locales (`en`, `ur`, `roman_ur`, `ar`, `kn`, `hi`) at `53/53` leaf-key parity. Pending: real TalkBack/RTL device pass and Mufti/Alima review (`OD-07`). |
| `P4-02` | P4 | **Pending — Physical-Device QA** | Cold-start & memory profiling on 2–3 GB RAM Android device pending final APK build. |
| `P4-03` | P4 | **Partial — Secret-Free CI Complete; Owner Config Pending** | `telemetry.ts` hardened (`telemetry.test.ts` PASS); `.github/workflows/ci.yml` secret-free across `frontend`, `functions`, and `functions-emulator`. Pending owner: Play Console CI/Crashlytics setup, `OD-09` pricing/funnel policy, and updating legacy `.github/workflows/build-apk.yml` `.env` endpoints (`msdl-backend.onrender.com`). |
