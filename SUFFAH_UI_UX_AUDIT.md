# SUFFAH — UI/UX, Visual Identity & Navigation Audit (Phases 1 & 2)

---

## 1. Visual Identity & Coherence Evaluation

### What Works
- Core institutional color spirit — Deep Emerald + Warm Ivory + Antique Gold — conveys dignity and traditional madrasa heritage where applied consistently (`PrayerTimesHeroCard`, `DailyWisdomCard`, `PremiumWelcomeCard`).
- Audio-first, non-intrusive live classroom framing respects Purdah etiquette.

### Why It Feels Inconsistently Engineered
- **`DESIGN IMPROVEMENT` — 5 Competing Style Sources:** Screens import from `@/constants/theme` (`COLORS`, `138` files), `useTheme()` (`35` files), `@/theme/tokens` (`UX_*`, used selectively in `Button.tsx` and `SectionCard.tsx`), `AdminDashboard.tsx`'s inline `THEME` (`#005F46`), `(tabs)/about.tsx` local alias, plus **`6,291` inline hardcoded `#xxxxxx` hex strings**.
- **`VERIFIED DEFECT` — Broken Dark Mode Coverage:** `78%` of screens/components ignore `ThemeContext`. Switching Settings → Dark Mode leaves `(tabs)/index.tsx`, `(tabs)/courses.tsx`, `(tabs)/about.tsx`, `more/index.tsx`, `AdminDashboard.tsx`, `TeacherDashboard.tsx`, and `(tabs)/_layout.tsx` rendering bright white/ivory cards alongside dark-mode screens like `quran-reader.tsx` or `DailyWisdomCard.tsx`. `auth/signup.tsx:97` uses React Native `useColorScheme()` directly instead of `ThemeContext`, diverging from user preference.
- **`DESIGN IMPROVEMENT` — Over-decorated Containers:** Repeated thick gold borders (`borderColor: '#C8A84E'` / `'#D6B85A'`), high corner radii (`20–28px`), and competing drop shadows stack inside nested cards (`islamic-dashboard.tsx:79-88`, `about.tsx`, `more/index.tsx`), reducing content-to-chrome breathing room.
- **`DESIGN IMPROVEMENT` — 639 Blocking Native `Alert.alert` Popups vs 0 Toast Feedback:** Routine confirmations, copy actions, and validation hints freeze the entire UI with OS modal alerts.

---

## 2. Typography Audit (Multi-Script & Scaling)

| Script | Current Implementation | Verified Findings & Gaps | Severity |
|---|---|---|---|
| **English** | System Sans / Android `serif` (`theme.ts`); `SpaceMono-Regular.ttf` only asset in `frontend/assets/fonts/` | `VERIFIED DEFECT`: `design_guidelines.json` asks for `Playfair Display` + `Outfit` (and `TYPOGRAPHY` expects institutional authority), yet zero Latin display/UI fonts are bundled. | **High** |
| **Arabic (Quran & Duas)** | `'Amiri'` referenced twice in CSS (`fontFamily: 'Amiri'` twice in scan, `Geeza Pro` iOS / `serif` Android in `theme.ts:129-133`) | `VERIFIED DEFECT`: Zero `.ttf/.otf` Arabic font bundled in `frontend/assets/fonts/` (`fontsInAssets: ['SpaceMono-Regular.ttf']`). On Android OEMs (Xiaomi/Vivo/Realme), fallback system `serif` causes inconsistent tashkeel (harakat) stacking, overlapping maddah/shaddah, and awkward pause-mark rendering. | **Critical** |
| **Urdu** | `Platform.select({ ios: 'Noto Nastaliq Urdu', android: 'serif' })` (`theme.ts:141-145`) | `VERIFIED DEFECT`: Android falls back to generic Naskh system serif (`Roboto`/`Noto Naskh Arabic`), **not** Nastaliq. `lineHeight: 30` at `16px` (`1.87x`) is decent for Naskh but clips vertical Nastaliq ligature cascades if Noto Nastaliq is later loaded without `>= 2.2x` line-height. | **High** |
| **Kannada** | **None (`kannadaRefs: []`)** | `VERIFIED DEFECT`: Zero Kannada translations in `LanguageContext.tsx` (`'en' | 'ur' | 'roman_ur' | 'ar'`), zero `Noto Sans Kannada` font config, zero Kannada localization test coverage. | **High** |
| **RTL Posture** | `frontend/app/_layout.tsx:521-522` hardcodes `I18nManager.allowRTL(false); I18nManager.forceRTL(false);` | `ARCHITECTURAL RISK`: Even when selecting `'ur'` or `'ar'` in `LanguageContext`, global navigation/tab/header flex direction stays forced LTR; RTL text alignment is patched ad-hoc per `<Text>` with mixed `textAlign: 'right'`. | **High** |
| **Font Scaling** | `ThemeContext` defines `Small / Medium / Large / Extra Large`, `TYPOGRAPHY` ignores `fontScale` | `DESIGN IMPROVEMENT`: Most `StyleSheet.create` rules hardcode fixed `fontSize` & `height` (`card` / `actionCard` fixed heights risk clipping when OS accessibility `fontScale >= 1.3`). | **Medium** |

---

## 3. Layout & Reusable Components Audit

- **Responsive Breakpoints Broken at Runtime:** `AdminDashboard.tsx:82-83` captures `Dimensions.get('window')` once at module load instead of subscribing to `useWindowDimensions()` (unlike `more/index.tsx:175` and `courses.tsx`). Split-screen Android and tablet rotations stay stuck on initial width.
- **Component Duplication:**
  - `SectionCard` defined separately in `frontend/components/ui/SectionCard.tsx` AND inline in `(tabs)/about.tsx:128`.
  - `UIButton` (`components/ui/Button.tsx`) imports unused `UX_RADIUS`/`UX_SPACING` from `@/theme/tokens`, forces `minHeight: 56`, and sees low adoption compared to **`1,548` raw `<TouchableOpacity>`** instances vs only `38` `<ScalePressable>`.
  - `PremiumInput` lives inside `auth/signup.tsx:76` instead of `components/ui/`.
  - No unified Toast, Badge, BottomSheet, Dialog, or Avatar primitive; cards, skeletons, and headers are re-invented across `163` separate `StyleSheet.create` files.

---

## 4. Product Role UX & Information Architecture Audit (Phase 2)

### Student Journey
- **Friction:** After login/approval, `(tabs)` shows `Home`, `Courses`, `Chat`, `Live Dars`, `Profile` — yet `(tabs)/about.tsx` (`Profile` tab!) starts with institutional About / Vision / Mission + Donation cards + Fee status + Feedback (`3,758` lines), burying actual student profile/settings!
- **Discovery Overload:** `more/index.tsx` presents **8 Quick Actions + 46 menu rows** mixing Padhai, Ibadat, Seekhein, Legal, App Switcher, and Admin actions in one screen.

### Teacher / Ustaadha Journey
- `TeacherDashboard.tsx` (`2,712` lines) jams live classes, submissions, quiz grading, attendance count, Hadith quote, and self-profile modal into one scrollable component. Entering attendance (`attendance.tsx`, `1,833` lines) and Sabaq (`sabaq-diary.tsx`, `1,502` lines) requires switching disjoint screens rather than a unified batch-session workflow.

### Admin / Mudir Journey
- Core operations span **16 separate admin routes** (`admin/users`, `admin/manage-academics`, `admin/payments`, `admin/organization-settings`, `admin/organizations`, `admin/analytics`, `admin/privacy-requests`, etc.) with overlapping entry points (`/register-madrasa` vs `/onboarding/start-madrasa`). `AdminDashboard.tsx` (`1,085` lines) maintains its own hardcoded color tokens (`THEME`).

### Navigation Architecture Smells
- `VERIFIED DEFECT` — **12 Tab Definitions for 5 Visible Tabs:** `frontend/app/(tabs)/_layout.tsx:162-187` hides 7 screens via `href: null` (`notifications`, `teachers`, `library`, `quiz`, `attendance`, `progress`, `certificate`), producing unpredictable back-stack behavior when reached from `more/index.tsx`.
- `VERIFIED DEFECT` — **5 Pure Duplicate Wrapper Routes:** `more/attendance/index.tsx`, `more/teachers/index.tsx`, `more/quiz/index.tsx`, `more/library/index.tsx` re-export `(tabs)/*`; `more/applications/islamic-dashboard.tsx` duplicates `/islamic-dashboard`.
- `DESIGN IMPROVEMENT` — **3-to-4 Click Burying:** Weekly Timetable (`/timetable`), Payments (`/payment`), and Recordings (`/recordings`) sit deep in menus despite being daily-frequency screens.

---

## 5. Screen-by-Screen Visual Defect Register

| Screen / Group | Severity | Classification | Observed Evidence (`file:line` / Metrics) | Proposed Solution | Affected Files |
|---|---|---|---|---|---|
| **Admin Islamic Content** | **Critical** | `VERIFIED DEFECT` | Early `return null` at line `62` precedes `useCallback` (`164`) and `usePullToRefresh` (`176`); ESLint fails `react-hooks/rules-of-hooks`. | Move all hooks unconditionally above conditional returns. | `frontend/app/admin/islamic-content.tsx` |
| **Tab Bar & `/more` Shell** | **High** | `VERIFIED DEFECT` | `7` hidden `href: null` tabs (`_layout.tsx:180-186`), `46+` items in `more/index.tsx`, duplicate Start Madrasa links (`137` vs `159`), duplicate `more/*` shims. | Refactor to 5 clean tabs (`Home`, `Learn`, `Tools`, `Connect`, `Account`) + categorized Hubs; remove shims via typed redirects. | `frontend/app/(tabs)/_layout.tsx`, `frontend/app/more/*` |
| **Profile / About (`about.tsx`)** | **Critical** | `ARCHITECTURAL RISK` | `3,758`-line mega-file overloading the `Profile` tab with institutional brochure, donations, testimonials, and fee tools; ignores `useTheme()`. | Split into clean Student/Org `Profile` tab + dedicated `Madrasa Info & Support` screen; delete local `THEME`. | `frontend/app/(tabs)/about.tsx` |
| **Home Dashboard (`index.tsx`)** | **High** | `DESIGN IMPROVEMENT` | `1,347` lines, static `COLORS`, no Dark Mode support, multiple hero banners stacked (`PremiumWelcome` + `StudentTodayHero` + `LivePrayer` + `StudentLearning` + `QuickAccess`). | Merge welcome + today status into single crisp Hero + Next Class + Daily Prayer strip; connect `useTheme()`. | `frontend/app/(tabs)/index.tsx`, `frontend/components/dashboard/*` |
| **Courses Catalog (`courses.tsx`)** | **High** | `VERIFIED DEFECT` | Static `COLORS`, falls back to hardcoded Unsplash URLs via `getCourseImage(index)` (`theme.ts:380`), mixes RN `Image` with missing disk cache. | Use local bundled crisp Islamic pattern/course category illustrations (`expo-image`), `useTheme()`, skeleton states. | `frontend/app/(tabs)/courses.tsx`, `frontend/constants/theme.ts` |
| **Course Detail (`course/[id].tsx`)** | **High** | `ARCHITECTURAL RISK` | `3,180` lines mixing syllabus CRUD, lessons, recordings, PDFs, assignments, enrollment, and styling. | Extract Tabbed Course Workspace (`Overview`, `Lessons`, `Assignments`, `Recordings`) into modular components + React Query hooks. | `frontend/app/course/[id].tsx` |
| **Live Classroom (`live-class/[id].tsx`)** | **High** | `ARCHITECTURAL RISK` | `3,651` lines managing Agora RTC, Recording (`expo-av`), Tajweed board, Mushaf sync, chat drawer, participant moderation, and `writeBatch` attendance. | Extract dedicated headless hooks (`useAgoraSession`, `useClassRecording`, `useClassModeration`) and Purdah status banner. | `frontend/app/live-class/[id].tsx`, `frontend/components/classroom/*` |
| **Messaging (`chat/[id].tsx`, `chats.tsx`)** | **High** | `ARCHITECTURAL RISK` | `3,234` lines dual-writing RTDB + Firestore with custom offline queue, RN `Image`, `expo-av` inline voice player, static `COLORS`. | Unify message composer/bubble/media viewers, enforce `expo-image` & `expo-audio`, fix pagination & Dark Mode. | `frontend/app/chat/[id].tsx`, `frontend/app/(tabs)/chats.tsx` |
| **Quran Reader (`quran-reader.tsx`, `quran.tsx`)** | **Critical** | `VERIFIED DEFECT` | `1,789` lines using `ScrollView`/manual jump instead of `FlashList`, no bundled Uthmani/IndoPak Arabic font (`SpaceMono` only asset), standalone `expo-av` separate from `GlobalAudioContext`. | Bundle Uthmani/IndoPak + Urdu Nastaliq fonts, virtualize surahs with `FlashList`, unify audio player into `GlobalAudioContext`. | `frontend/app/quran-reader.tsx`, `frontend/app/quran.tsx`, `frontend/lib/quranApi.ts` |
| **Dars Recordings (`recordings.tsx`)** | **High** | `VERIFIED DEFECT` | `2,414` lines importing deprecated `expo-av`, duplicate playback speed/offline controls vs `GlobalAudioContext` mini-player. | Unify under single global `expo-audio` playback controller + compact list rows. | `frontend/app/recordings.tsx`, `frontend/context/GlobalAudioContext.tsx` |
| **Payments (`payment.tsx`)** | **High** | `ARCHITECTURAL RISK` | `3,109` lines handling Razorpay WebView, UPI intents, Bank/IFSC fallback, UTR proof upload, admin fee editor, receipts, history. | Decompose into Pay Flow (`UPI / Bank / Razorpay`), UTR Proof Sheet, History List, Admin Settings card. | `frontend/app/payment.tsx`, `frontend/app/payment-history.tsx` |
| **Settings (`settings.tsx`)** | **High** | `VERIFIED DEFECT` | `2,338` lines combining `useTheme()` partially with hardcoded `COLORS`; mixes dead/overlapping notification & font keys with live providers; PIN modal lacks SecureStore. | Rewire every preference directly to its active service or remove non-functional controls; enforce SecureStore for AppLock. | `frontend/app/settings.tsx`, `frontend/lib/appLock.ts` |
| **Teacher & Admin Dashboards** | **High** | `DESIGN IMPROVEMENT` | `TeacherDashboard.tsx` (`2,712` lines) & `AdminDashboard.tsx` (`1,085` lines with local `THEME` + module-scope `Dimensions.get('window')`). | Use shared `useTheme()` + `useWindowDimensions()` + modular KPI/Action cards. | `frontend/components/teacher/TeacherDashboard.tsx`, `frontend/components/admin/AdminDashboard.tsx` |
| **Certificates & Attendance** | **Medium** | `DESIGN IMPROVEMENT` | `(tabs)/certificate.tsx` (`1,136` lines, offscreen SVG rasterizer) and `attendance.tsx` (`1,833` lines) duplicate route entries via `/more/*`. | Standardize status pills, share pipeline (`react-native-view-shot` or server PDF download), single route entry. | `frontend/app/(tabs)/certificate.tsx`, `frontend/app/(tabs)/attendance.tsx` |
| **Guest Hub & Tools (23 routes)** | **Medium** | `DESIGN IMPROVEMENT` | `more` fallback fixed in `v67`, yet visual chrome varies drastically across `zakat.tsx`, `wirasat.tsx`, `qibla.tsx`, `taharat-tracker.tsx`, `six-kalmas.tsx`, `prayer-times.tsx`. | Apply unified `ToolScreenShell` (Header, Info Sheet, Primary Card, Bottom Action) across all utility tools. | `frontend/app/guest-tools.tsx`, `frontend/app/*.tsx` |
