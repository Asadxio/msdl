# SUFFAH — Screen-by-Screen Redesign Blueprint (Phase 9)

Implementation-level specification covering every major SUFFAH screen using the proposed **Design System (`SUFFAH_DESIGN_SYSTEM_PROPOSAL.md`)**.

---

## 1. App Shell & Tab Architecture (`(tabs)/_layout.tsx`, `more/index.tsx`)
1. **Existing Assessment:** `12` `<Tabs.Screen>` declarations (`7` hidden via `href: null`), plus `more/index.tsx` cramming 46+ links across 5 sections + duplicate wrapper folders (`more/attendance`, `more/quiz`, `more/library`, `more/teachers`).
2. **Problems:** Unpredictable back-navigation stack; users struggle to distinguish daily tools from enrolled academics; duplicated routes (`Start a Madrasa` twice in `more/index.tsx`).
3. **Proposed Layout:** Clean **5-tab shell** (`Home`, `Learn`, `Deen Hub`, `Connect`, `Account`). `Learn` hosts clean segmented sub-tabs (`Courses`, `Timetable`, `Assignments`, `Attendance`, `Sabaq`); `Connect` cleanly links `Chats` + `Live Classes` + `Announcements`; `Account` separates personal Student Profile + Fees + Settings + Institutional Info cleanly. Remove `href: null` hidden tabs and delete duplicate `more/*` wrapper shims.
4. **Component Hierarchy:** `Tabs` -> `TabBarIcon` (`Ionicons`, active Emerald fill + subtle top/bottom gold hairline) + persistent `GlobalAudioMiniPlayer` docked cleanly above the tab bar.
5. **Typography:** `tabLabel` `11.5px` Bold (`PlusJakartaSans-Bold`), single-word labels, `maxFontSizeMultiplier={1.2}`.
6. **Colors:** Surface `bgElevated`, active `emeraldPrimary` (light) / `goldBright` (dark), inactive `textMuted`, border `borderSubtle`.
7. **Spacing:** Bar height `62dp + insets.bottom`, icon container `minWidth: 52, minHeight: 44`.
8. **Interactions:** Haptic light tick on tab switch (`reduceMotion` respected); tapping active tab scrolls active list to top.
9. **Loading / Empty / Error:** N/A (badge counts degrade silently to `0` on network loss without banner spam).
10. **Accessibility:** `accessibilityRole="tab"`, `accessibilityState={{ selected }}`, explicit badge announcements (`"3 unread messages"`).
11. **Technical Changes:** Replace `(tabs)/_layout.tsx` listeners with deduped shared store; convert orphan `more/*` routes into stack routes or clean `<Redirect />`; move non-tab routes (`notifications`, `library`, `quiz`, `certificate`, `progress`, `attendance`, `teachers`) to root stack cleanly.
12. **Acceptance Criteria:** Zero `href: null` tabs; zero duplicate links inside navigation drawer; deterministic `goBackOrReplace` across every screen.

---

## 2. Home Dashboard (`(tabs)/index.tsx`)
1. **Existing Assessment:** `1,347` lines stacking 5 overlapping cards (`PremiumWelcome`, `StudentTodayHero`, `LivePrayerSection`, `StudentLearningCard`, `QuickAccessGrid`), static `COLORS`, no Dark Mode.
2. **Problems:** Vertical fatigue before reaching Today's Next Action; duplicated Hijri date across welcome & prayer cards; inconsistent card borders/elevations.
3. **Proposed Layout:**
   - **Top Compact Identity Bar:** Org emblem + greeting + Hijri Date + Notification bell (unread dot) + Quick Search.
   - **Primary Priority Card:** Contextual — *If Live Class Active* → **"Join Live Class Now"** emerald card; *Else* → **Today's Next Step** (Next Timetable Slot / Pending Assignment / Continue Last Lesson).
   - **Compact Prayer & Daily Ayah Row:** `LivePrayerSection` (concise 1-card countdown + today's schedule strip).
   - **My Active Courses (Horizontal Snap Carousel, 2.2 cards peek):** Max 3 active courses + `"All Courses →"`.
   - **Quick Hub (4 concise tiles):** `Quran`, `Timetable`, `Sabaq Diary`, `Pay Fees` *(if due)*.
4. **Component Hierarchy:** `ScrollView (RefreshControl)` -> `HomeHeader` -> `NextActionBanner` -> `LivePrayerSection` -> `ActiveCoursesCarousel` -> `QuickUtilityGrid`.
5. **Typography:** `pageTitle` (`22px`) greeting, `sectionTitle` (`17px`), `caption` (`12.5px`) metadata.
6. **Colors:** Full `useTheme()` compliance (`bgCanvas`, `bgElevated`, `emeraldDeep` for Priority/Prayer Hero only).
7. **Spacing:** `paddingHorizontal: 16`, section gap `20`, card padding `16`.
8. **Interactions:** Pull-to-refresh re-fetches timetable/enrollments cleanly; fee banner only shown when unpaid fee exists.
9. **Loading State:** `SkeletonCard` matching exact heights of Priority Card, Prayer Card, and Course Cards (zero layout jump).
10. **Empty State:** If unenrolled in courses, render `"Explore Madrasa Courses"` card instead of empty carousel.
11. **Error State:** Non-blocking inline `RetryBanner` preserving cached offline cards.
12. **Accessibility:** Ordered reading hierarchy (`header` role, explicit action labels).
13. **Technical Changes:** Decompose into `HomeStudentView` (`< 250` lines), `StaffHomeDashboard` (`AdminDashboard` / `TeacherDashboard` modularized); migrate off monolithic `DataContext`.
14. **Acceptance Criteria:** Student lands on Next Class/Lesson above the fold on 6" phones (`<= 1` scroll away from Prayer + Courses); full Dark Mode parity.

---

## 3. Daily Deen Hub (`guest-tools.tsx` + 23 Free Tool Screens)
1. **Existing Assessment:** `LivePrayerSection` + `DailyWisdomCard` added at top (`v67`), followed by long vertical tool list (`ToolScreenShell` inconsistent across 23 child routes).
2. **Problems:** Vertical scrolling through 23 flat rows on repeat visits; no Pinned/Recent tools; child screens (`zakat.tsx`, `wirasat.tsx`, `six-kalmas.tsx`, `prayer-times.tsx`) have inconsistent header/card chrome.
3. **Proposed Layout:** Header (`Suffah Daily Deen` + subtle `Join / Start Madrasa` pill) -> **Pinned Favorites Strip (4 horizontal chips: Quran, Qibla, Tasbeeh, Quiz)** -> `LivePrayerSection` -> `DailyWisdomCard` -> **3 Collapsible/Accordion Tool Categories** (`Quran & Ilm`, `Ibadat & Salah`, `Private Trackers & Zakat`) -> Sticky-clean subtle bottom Madrasa Invite card.
4. **Component Hierarchy:** `ToolScreenShell` standardized across all 23 routes -> `AppHeader` -> screen content -> optional `AppButton` footer.
5. **Typography:** `arabicQuran` / `urduBody` bundled fonts for Kalmas, Duas, Hadiths, Asma-ul-Husna.
6. **Colors:** Unified `useTheme()` Dark/Light parity (`bgElevated` rows, `emeraldTint` icon badges).
7. **Spacing:** `16px` gutter, `10px` row gap, `56dp` minimum row height.
8. **Interactions:** Tapping any tool pushes cleanly with `goBackOrReplace(router, '/guest-tools')` safe guest return.
9. **Loading / Empty / Error:** Instant offline render from bundled JSON/SQLite assets (zero network spinners for core Quran starter/Kalmas/Duas/Calculators).
10. **Accessibility:** `accessibilityRole="button"`, clear announcements for counters (`"SubhanAllah: 33 of 33"`).
11. **Technical Changes:** Extract shared `ToolHeader` & `ToolSectionCard`; unify Qibla, Prayer, Masjids, Tasbeeh under `useTheme()`.
12. **Acceptance Criteria:** First-time guest reaches Quran, Prayer, or Qibla in **1 tap**; returning Back never touches `/auth/login`.

---

## 4. Quran Reader (`quran.tsx` & `quran-reader.tsx`)
1. **Existing Assessment:** `1,789` lines inside `quran-reader.tsx`; non-virtualized `ScrollView`; system serif fallback; standalone `expo-av` Audio overlapping `GlobalAudioContext`; Roman Urdu hits Blogger RSS (`quranApi.ts:36`).
2. **Problems:** Frame drops on long Surahs (*Al-Baqarah*); sub-optimal diacritic rendering on older Android phones; audio player disconnects when navigating away.
3. **Proposed Layout:**
   - **Clean Distraction-Free Top Bar:** Back + Surah Name (`Arabic + English`) + Audio Download status + Quick Reading Settings cog (`Aa`, Hifz Loop, Tafsir toggle, Theme).
   - **Virtualized Ayat List (`FlashList`):** Clean alternating Warm Ivory / subtle hairline rows showing Arabic (`AmiriQuran` / IndoPak, adjustable `20–36px`), optional Roman transliteration, optional Urdu/English meaning, and subtle inline toolbar (`Play Ayat`, `Bookmark`, `Tafsir`, `Share`).
   - **Persistent Mini Audio Controller:** Docked cleanly at bottom (`Play/Pause`, Qari selector, `1x–2x` speed, Hifz repeat `1x/3x/∞`).
4. **Component Hierarchy:** `Screen` -> `AppHeader` -> `FlashList<QuranAyat>` (`AyatRow` memoized) -> `ReadingControlsSheet` + `TafsirBottomSheet` -> unified `GlobalAudioPlayerBar`.
5. **Typography:** Bundled `AmiriQuran-Regular.ttf` (`lineHeight: 1.9x`), `NotoNastaliqUrdu-Regular.ttf` (`lineHeight: 2.25x`), `writingDirection: 'rtl'` explicit per Arabic/Urdu text block.
6. **Colors:** Reading modes: *Warm Paper* (`#FBF7EE`), *Crisp White* (`#FFFFFF`), *Sepia* (`#F4ECD8`), *Night Emerald* (`#061410`) with highlighted active audio ayat border (`emeraldPrimary` / `goldBright`).
7. **Spacing:** Generous vertical breathing room between ayats (`16dp` padding, `12dp` between Arabic & translation).
8. **Interactions:** Jump-to-Ayat pill -> `flashListRef.current?.scrollToIndex`; swipe/tap Hifz reveal hides translation until tapped cleanly.
9. **Loading / Empty / Error:** `SkeletonAyatRows` during remote fetch; instant fallback to `STARTER_SURAHS` / cached JSON when offline + `"Retry Download"` banner.
10. **Accessibility:** Each ayat announced cleanly (`"Surah 2 Ayah 255"`), `44×44dp` bookmark/audio hitSlop.
11. **Technical Changes:** Migrate `ScrollView` -> `@shopify/flash-list`; migrate `expo-av` -> `expo-audio` via `GlobalAudioContext`; host Roman Urdu dataset on versioned Firebase Hosting/CDN JSON instead of Blogspot scraper.
12. **Acceptance Criteria:** Smooth 60 FPS scroll through Surah *Al-Baqarah*; audio continues smoothly across navigation; crisp harakat on Android 8–15.

---

## 5. Courses Catalog & Course Detail (`(tabs)/courses.tsx`, `course/[id].tsx`)
1. **Existing Assessment:** `course/[id].tsx` is `3,180` lines; `courses.tsx` displays hardcoded Unsplash/MSLB URLs (`getCourseImage`), un-themed `COLORS`, verbose status tags (`"ENROLLMENT REQUIRED"`).
2. **Problems:** Visual clutter on course cards; admin syllabus management, student lessons, recordings, and assignments all crammed into one monolithic detail screen.
3. **Proposed Layout:**
   - **Catalog:** Search + 3 compact filter chips (`All`, `Enrolled`, `Available`) -> clean 1-col (phone) / 2-col (tablet) cards using local vector-style category banners (`expo-image`), Teacher avatar, Schedule pill, compact Progress bar (`%`).
   - **Course Detail:** Collapsing Emerald Header -> **4 Segmented Tabs** (`Syllabus & Lessons`, `Recordings`, `Assignments`, `Details & Fee`). Admin/Teacher toggle enables clean inline `+ Add Module / Lesson` FAB without polluting student view.
4. **Component Hierarchy:** `CourseDetailScreen` (`< 250` lines) -> `CourseHeader` -> `SegmentedTabs` -> `<SyllabusTab />`, `<RecordingsTab />`, `<AssignmentsTab />`, `<CourseInfoTab />`.
5. **Typography / Colors / Spacing:** Semantic `useTheme()`, `StatusPill`, `16px` padding, compact `14px` cards.
6. **Interactions:** Tap lesson opens structured reader / audio / quiz with optimistic `markLessonComplete` toast feedback.
7. **Loading / Empty / Error:** Card skeletons (`3` rows), contextual empty states (`"Teacher hasn't added lessons yet"`), Retry on Firestore query failure.
8. **Accessibility:** Progress bar exposes `accessibilityValue={{ min: 0, max: 100, now: pct }}`.
9. **Technical Changes:** Replace `getCourseImage` external Unsplash URLs with local bundled category illustrations; split `course/[id].tsx` into 4 sub-components + React Query course hook.
10. **Acceptance Criteria:** Every file in course module `< 400` lines; zero external dead CDN image requests; instant filter & tab switching.

---

## 6. Live Classroom & Recordings (`live-class/[id].tsx`, `recordings.tsx`)
1. **Existing Assessment:** `live-class/[id].tsx` is `3,651` lines; `recordings.tsx` is `2,414` lines using deprecated `expo-av`; unauthenticated tokenized download URLs exposed.
2. **Problems:** Massive hook/state coupling makes debugging Agora/recording/Purdah shield states risky; legacy `Open Externally` audio URL leaks risk Purdah compliance.
3. **Proposed Layout:**
   - **Live Class Stage:** Top Purdah Status Pill (`"Audio-Only · Camera Locked · Numbers Masked"`) -> Active Speaker Stage / Tajweed Board / Synchronized Mushaf View switcher -> Bottom Dock (`Mic Toggle / Raise Hand`, `Chat Drawer`, `Host Controls / Record` for teacher, `Leave`).
   - **Recordings:** Clean Date/Course filter bar -> List cards with Offline Cached badge (`Play`, `Download Offline`, Speed chip) feeding the unified `GlobalAudioContext` mini-player.
4. **Component Hierarchy:** `LiveClassShell` -> `useAgoraSession()` hook + `useClassModeration()` hook + `ClassroomStage` + `ClassroomDock` + `LiveClassChatDrawer`.
5. **Typography / Colors / Spacing:** High-contrast dark emerald stage (`#06281E` canvas even in light mode for focus), clear red `REC` pulse indicator for host, large `56dp` circular Mic control.
6. **Interactions:** Haptic feedback on mic mute/unmute; non-blocking toast (`"Ustaadha granted your microphone"`) instead of modal Alerts.
7. **Loading / Empty / Error:** `"Connecting to encrypted audio room…"` progress + clean `"Reconnect Audio"` recovery button if Agora drops (`voiceStatus === 'disconnected'`).
8. **Accessibility:** Live region (`accessibilityLiveRegion="polite"`) announcing mic grant/mute changes; explicit TalkBack labels on host mute-all controls.
9. **Technical Changes:** Decompose into headless hooks; enforce `getRecordingPlaybackUrl` short-lived signed access & remove raw `"Open Externally"` link for Purdah safety; migrate `expo-av` recording/playback to `expo-audio`.
10. **Acceptance Criteria:** Screen file `< 450` lines; audio stays uninterrupted during Mushaf/Chat switches; `0` raw storage download tokens exposed in recordings UI.

---

## 7. Messaging (`(tabs)/chats.tsx`, `chat/[id].tsx`)
1. **Existing Assessment:** `chat/[id].tsx` (`3,234` lines) mixes RTDB streams, Firestore meta, offline queue, `expo-av` voice notes, and RN `Image`.
2. **Problems:** Hardcoded light colors; laggy media previews without `expo-image`; dual-layer sync complexity.
3. **Proposed Layout:** Standard Messaging shell: Search + Category filter (`All`, `Courses`, `Direct`) in `chats.tsx` -> In `chat/[id].tsx`: Compact Header (Name, Online/Typing status, Mute/Report menu) -> Inverted `FlashList` message stream -> Voice/Doc/Image composer with reply banner preview.
4. **Component Hierarchy:** `ChatListScreen` (`FlashList`), `ChatRoomScreen` -> `MessageBubble` + `VoiceMessageBubble` (`expo-audio`) + `ChatComposer`.
5. **Typography / Colors / Spacing:** Sent bubble `emeraldPrimary` (light) / `#0E4D3A` (dark) with white text; received `bgElevated` with `borderSubtle`; timestamp `11px` `textMuted`.
6. **Interactions:** Swipe-to-reply gesture preserved; non-blocking retry chip on failed offline queued messages.
7. **Loading / Empty / Error:** Skeleton message bubbles + `"Reconnecting live chat…"` sticky top status pill (already exists via `NetworkStatusBanner` — make consistent).
8. **Accessibility:** Message bubble labels include sender, time, and status (`"Delivered"` / `"Seen"`).
9. **Technical Changes:** Modularize `chat/[id].tsx`; swap `FlatList` -> `FlashList`, `Image` -> `expo-image`, `expo-av` -> `expo-audio`.
10. **Acceptance Criteria:** Smooth scroll on 500+ message rooms; Dark Mode readable bubbles (`>= 4.5:1`); voice notes use single global audio focus coordinator.

---

## 8. Attendance, Sabaq Diary & Timetable (`attendance.tsx`, `sabaq-diary.tsx`, `timetable.tsx`)
1. **Existing Assessment:** Separate `1,833`-line `attendance.tsx`, `1,502`-line `sabaq-diary.tsx`, plus new `timetable.tsx`. Attendance Mark All historically hit batch-size limits when chunking poorly; `assistant_teacher` permission parity needed care.
2. **Proposed Layout:** Unified **Academics Ops** tabs for teachers (`Today's Schedule`, `Quick Attendance`, `Sabaq Diary`) and **My Routine** view for students (`Weekly Nizam-ul-Awqat`, `Holidays`, `My Attendance %`, `Hifz Log`).
3. **Component Hierarchy:** Segmented date/course picker -> Batch student rows (`Present / Absent` pill toggle or `Sabaq / Sabqi / Manzil` 3-line drawer) -> Single Cloud Function `markCourseAttendanceBatch` save CTA.
4. **Loading / Empty / Error / A11y / Technical:** Clear inline conflict indicator on duplicate marks, server-chunked batch callable always preferred over direct multi-doc client `writeBatch`.
5. **Acceptance Criteria:** Marking a 60-student class succeeds reliably via server batching without hitting Firestore rule read limits; student views timetable + attendance in one flow.

---

## 9. Quizzes & Certificates / Sanad Verification (`quiz.tsx`, `certificate.tsx`, `verify-sanad.tsx`)
1. **Existing Assessment:** `certificate.tsx` (`1,136` lines) uses offscreen SVG/PNG rasterizer; quiz submission runs securely via `submitQuiz.ts` Cloud Function.
2. **Proposed Layout:**
   - **Quiz:** Topic cards with Best Score + Completion badge -> Clean exam timer screen -> Instant Scorecard + link to Certificate if earned.
   - **Certificates:** Earned Official Sanad Cards (`Verified QR Code` badge + `Verify Online` link + `Download PDF / Share`) + Annual Marksheet card computed cleanly from real Firestore records (zero hardcoded fallback marks!).
3. **Technical / Accessibility:** Replace client SVG raster hacks with server-rendered downloadable PDFs or deterministic `react-native-view-shot` capture; high-contrast progress & `accessibilityLabel` on quiz options (`"Option A: ..."`).

---

## 10. Fees & Payments (`payment.tsx`, `payment-history.tsx`)
1. **Existing Assessment:** `3,109` lines inside `payment.tsx`; enforces Direct UPI + Bank Transfer (`NEFT/IMPS + IFSC`) for all orgs (`₹0` fee cut) and Razorpay restricted strictly to `mslb-main`.
2. **Proposed Layout:** **3-step progressive checkout card** instead of `3,109`-line scroll dump:
   - Step 1: Select Domain (`Course / Admission Fee` OR `Sadaqah / Zakat Donation` if configured) & Course/Amount.
   - Step 2: Choose Payment Rail (`Direct UPI App`, `Bank Transfer NEFT/IMPS + Copy IFSC`, or `Online Card/NetBanking` for MSLB only) with subtle QR/Account box.
   - Step 3: Paste UTR / Attach Receipt Screenshot -> Status Tracker (`Pending Admin Verification` -> `Receipt Ready`).
3. **Loading / Empty / Error / Accessibility / Technical:** Keep `upiLoading` strict guard (never show fallback UPI while org loading!), refactor into `<PayCourseTab />`, `<PayDonationTab />`, `<UtrSubmissionSheet />`, `<PaymentHistoryList />`; use non-blocking Toast on `"Copied UPI / IFSC"`.
4. **Acceptance Criteria:** Payment flow fits comfortably inside modular `< 400`-line files; zero MSLB UPI flash during cold load; 100% UTR submission reliability.

---

## 11. Admin Console (`AdminDashboard.tsx`, `manage-academics.tsx`, `users.tsx`, `organization-settings.tsx`, `organizations.tsx`)
1. **Existing Assessment:** `AdminDashboard.tsx` uses hardcoded `THEME` and static `Dimensions`; `manage-academics.tsx` is `2,985` lines; `users.tsx` is `1,073` lines.
2. **Proposed Layout:**
   - **Admin Home:** Pending Actions Alert Bar (`X Pending Students`, `Y Pending Fee Proofs`, `Z Privacy Requests`) -> 4 Responsive KPI Tiles (`useWindowDimensions`) -> 6 Primary Ops Tiles (`Users`, `Courses & Syllabus`, `Timetable`, `Payments`, `Notifications`, `Madrasa Settings`) -> Quick 30s Urdu/Hindi Help banner.
   - **Decomposed Sub-screens:** Split `manage-academics.tsx` cleanly into `CoursesManager`, `TeachersManager`, `LessonsManager`, `RecordingsManager`.
3. **Loading / Empty / Error / Accessibility / Technical:** Skeleton KPI tiles, cursor-paginated `FlashList` for Users & Payments, `AppInput` validation, full `useTheme()` compliance.
4. **Acceptance Criteria:** Tablet/Foldable split layouts adapt smoothly on orientation change; `islamic-content.tsx` conditional Hook bug fixed cleanly.

---

## 12. Profile, Madrasa Info & Settings (Splitting `about.tsx` + Fixing `settings.tsx`)
1. **Existing Assessment:** `(tabs)/about.tsx` is `3,758` lines mixing Profile + Institutional About + Donations + Feedback; `settings.tsx` is `2,338` lines with historical dead toggles/PIN storage issues.
2. **Proposed Layout:**
   - **Tab 5 (`Account & Profile`):** Clean Student/User Card (Avatar, Role, Gender Space badge, Campus Code/Switch Org, Enrolled Count) -> `My Fees & Receipts`, `My Certificates`, `App Settings`, `About Madrasa & Donations`, `Support / WhatsApp`, `Sign Out`.
   - **Settings (Clean 4 Groups):** `Appearance & Language` (`Theme` + `Font Scale` + `Reduce Motion` + `App Language`), `Notifications` (only genuinely wired channels + `Quiet Hours` synced to server/alarm scheduler!), `Security & Storage` (`App Lock` powered by `expo-secure-store` + `Offline Audio Cache` cleaner), `Privacy & Legal` (`Data Export`, `Account Deletion`, `Policies`).
3. **Technical Changes:** Split `about.tsx` cleanly (`AccountTab` `< 300` lines + `/madrasa-about` dedicated screen); eliminate all unwired `AsyncStorage` toggles in `settings.tsx`; migrate `appLock.ts` to `expo-secure-store`.
4. **Acceptance Criteria:** Zero non-functional toggles in Settings; user profile reachable in 1 tap on Tab 5 without scrolling past institutional brochure walls.
