# SUFFAH – MASTER QUALITY AUDIT REPORT (PHASE 0 – READ-ONLY)

**Application:** SUFFAH – Madrasatu-s-Salikat Lil Banat  
**Package ID:** `com.madrasatussalikat.lilbanat` (`version: "1.0.16"`, `android.versionCode` `51` in `frontend/app.json`, `53` in `frontend/android/app/build.gradle`)  
**Firebase Project:** `madrasa-app-50d6c`  
**Audit Mode:** STRICT READ-ONLY (Zero source, rule, dependency, DB, or Git state modifications performed)  
**Audit Date:** 2026-12-03  

---

## 1. Executive Summary

This report documents the Phase 0 read-only architectural, security, functional, UI/UX, and reliability audit across all **13 requested workstreams** of the SUFFAH application.

**Headline Findings:**
1. **Immediate P0 Security & Functional Blockers Identified:**
   - **WS 12 (Attendance Mark All & Export):** *"One Tap Mark All"* (`writeBatch` chunk size `100` in `attendance.tsx`, `50` in `live-class/[id].tsx`) triggers Firestore's multi-document batch rule read limit (~20 `exists()`/`get()` evaluations per batch) and fails atomically on any single invalid/cross-org student row; additionally `assistant_teacher` is enabled in UI (`attendance.tsx:113`) but strictly blocked by `isApprovedTeacher()` (`firestore.rules:108-111`), and `sabaqDiary.ts` dual-sync (`marked_by: 'sabaq_diary'`) always fails rules (`['teacher', 'admin', 'live_class']`). **Attendance Export** fails due to a missing `(organization_id, date desc)` composite index in `firestore.indexes.json` (no fallback query) and unfiltered org-wide teacher queries rejected by `firestore.rules:2261`.
   - **WS 13 (Live Class Messaging):** Co-teachers / `assistant_teacher` assigned via `assigned_courses` are blocked by `isLiveClassTeacherOrAdmin()` (`firestore.rules:1454`, which only checks `data.teacher_id == uid`); student self-delete writes `text` (`liveClassChat.ts:244-248`) while `firestore.rules:2740` strictly permits `['is_deleted', 'updated_at']` only; and legacy class join fallback mismatches strict `enrollments/{uid}:{courseId}` (`status == 'active'`) checks.
   - **WS 08 (Dars Audio & Recordings):** Long-lived unauthenticated `getDownloadURL` bearer tokens stored in `recordings.file_url` bypass enrollment, unpublishing, Purdah, and deletion controls (`recordings.tsx` even exposes `"Open Externally"`); `recordings.tsx:737` omits `item.storage_path` on delete and `admin/manage-academics.tsx:1174` calls a Firestore-only stub (`classRecording.ts:468-505`), orphaning Cloud Storage files; `storage.rules:300-309` ignores `is_published`/`is_deleted` and `organization_memberships.status`, and any org teacher/moderator can overwrite/delete other teachers' storage objects.
   - **WS 05 (User Messaging):** `database.rules.json` grants `.read: "auth != null"` across `status`, `typing`, `messages`, and `conversations` and allows unverified/cross-tenant users to forge/overwrite RTDB conversations; client read receipts, deletes, and reactions mutate Firestore only while RTDB snapshot reconciliation (`chatReconciliation.ts`) overwrites them back with stale RTDB data.
   - **WS 06 (Quiz & Certificate):** `submitQuiz.ts` never writes quiz certificates to `certificate_verifications`, causing **100% of quiz-earned certificates to fail online Sanad verification** (`verify-sanad.tsx`); `certificate.tsx` falls back to `score || 10` / `percentage || 100` and hardcoded Annual Marksheet mock grades; `"Download PDF"` writes `.html` and `"Save Image"` writes `.svg` (using blank signature lines and an external QR API).
   - **WS 07 (Nearby Masjids):** Google Maps/Places API is not called at all (`masjidFinderService.ts` hits OSM Overpass mirrors + Nominatim), short-circuits on HTTP 200 empty arrays without trying mirrors/fallback, and falls back to **Makkah coordinates** when location is denied; meanwhile an unrestricted Google Maps API key is hardcoded in `app.json` and `AndroidManifest.xml`.
   - **WS 09 (Taharat Tracker):** Hanafi Fiqh implementation contains serious calculation bugs: manually logged `istihaza` is reclassified as `haiz` (erroneously exempting Salah), `MIN_TUHR_HOURS` (360h / 15 days) is never enforced, `nifas` Ghusl forecast uses `habit.haizDays` (7d instead of 40d), `saveTaharatHabit` is never wired, `PIN` lock in `taharatStorage.ts` is unmounted in UI, and `expo-notifications` trigger omits required `SchedulableTriggerInputTypes.DATE`.
   - **WS 10 (Community Testimonials):** The three undeletable testimonials (`curated_1`, `curated_2`, `curated_3`) are **not database records**—they are hardcoded in `CURATED_COMMUNITY_TESTIMONIALS` (`frontend/app/(tabs)/about.tsx:117-145`) and conditionally injected whenever Firestore `/feedback` has 0 docs; tapping Delete shows an Alert (`line 881`) without updating state, storage, or Firestore.
   - **WS 11 (Settings Center):** Over **15 displayed toggles/pickers** in `frontend/app/settings.tsx` write to dead AsyncStorage keys (`settings_notif_sound`, `settings_notif_vibration`, `settings_notif_quiet`, `settings_prayer_method`, `settings_prayer_madhab`, `settings_azan_sound`, `settings_prayer_notifications`, `settings_font_size`, `settings_large_text`, `settings_reduce_motion`, `settings_auto_resume`, `settings_auto_play`, `settings_wifi_only`, `settings_remember_pdf`, `settings_hide_sensitive`), Replay Tutorial is disabled in `_layout.tsx:445`, and App Lock PIN verification on disable defaults back to `'1234'` after app restart!

**Non-Code Assets / Policy Notes:**
- Two official crest/logo assets exist (`frontend/assets/images/mslb_logo.png` 1024×1024, `emblem_pure.png` 454×485, plus `logo_clean_transparent.png` 828×922). No Arabic/Urdu `.ttf`/`.otf` font files exist under `frontend/assets/fonts/` (only `SpaceMono-Regular.ttf`).
- **9 Historically Protected Files** (Section 4C) include `frontend/app/(tabs)/about.tsx` (directly implicated in WS 10) and `frontend/app/quran.tsx` (implicated in WS 01) and `frontend/constants/theme.ts` (WS 11). Explicit owner approval is flagged before modifying any protected file.

---

## 2. Current Git State

Observed directly from Git at audit start (`2026-12-03`):
- `git branch --show-current`: `release-candidate`
- `git rev-parse HEAD`: `e7b534c005699183b499d54f07a22f8c189d57cc` (`perf(home): isolate prayer timer ticks and clean legacy scripts`)
- `git status --short`: clean (no uncommitted modifications)
- `git diff --stat`: empty
- `git diff --cached --stat`: empty

---

## 3. Verified Technology Stack

| Layer | Verified Technology & Version / Config | Source |
|---|---|---|
| Mobile Framework | Expo `~54.0.35`, React `19.1.0`, React Native `0.81.5`, Expo Router `~6.0.24`, Hermes JS Engine | `frontend/package.json`, `frontend/app.json` |
| Native Media / Share / FS | `expo-av ~16.0.8`, `expo-sharing ~14.0.8`, `expo-file-system ~19.0.23`, `expo-notifications ~0.32.16`, `expo-location ~19.0.7`, `expo-image ~3.0.11` | `frontend/package.json` |
| Missing Share/Capture Deps | `react-native-view-shot`, `expo-print`, `expo-media-library` are **NOT** installed | `frontend/package.json` |
| Live Audio | `react-native-agora ^4.6.4` (+ `agora-token ^2.0.7` present in `frontend/package.json`) | `frontend/package.json` |
| Maps | `react-native-maps 1.20.1` (installed, unused by `nearby-masjids.tsx`) | `frontend/package.json`, `frontend/app.json` |
| Firebase Client | `firebase ^12.15.0` (Auth, Firestore, Storage, Functions `us-central1`, RTDB) | `frontend/lib/firebase.ts` |
| Cloud Functions | Firebase Functions v2 (`firebase-functions ^7.3.2`, `firebase-admin ^14.3.0`, Node.js `22`, `cpu: gcf_gen1`, `region: us-central1`), `pdfkit ^0.19.1`, `razorpay ^2.9.8`, `@google/genai ^2.21.0` | `functions/package.json`, `functions/src/index.ts`, `firebase.json` |
| Rules & Hosting | `firestore.rules` (3,224 lines), `storage.rules` (403 lines), `database.rules.json` (33 lines), `firestore.indexes.json`, Hosting public `web/` | `firebase.json` |
| Fonts | `frontend/assets/fonts/SpaceMono-Regular.ttf` only (zero Arabic/Urdu `.ttf`/`.otf` fonts) | `frontend/assets/fonts/` |

*(Note: `frontend/app.json` has `versionCode: 51`, while `frontend/android/app/build.gradle:95` sets `versionCode 53` and `versionName "1.0.16"`.)*

---

## 4. Current Architecture Overview

- **Multi-Tenant Hybrid Backend:**
  - Primary data in **Cloud Firestore** scoped by `organization_id` (`DEFAULT_ORGANIZATION_ID = 'mslb-main'`) and `organization_memberships/{orgId}:{uid}` / `{orgId}_{uid}`.
  - Live presence, typing indicators, and primary chat write/stream path use **Firebase Realtime Database** (`databaseURL: https://madrasa-app-50d6c-default-rtdb.firebaseio.com`), paired with asynchronous Firestore archival in `chat/[id].tsx`.
  - Binary files in **Firebase Cloud Storage** using unauthenticated long-lived `getDownloadURL` URLs persisted in Firestore fields (`file_url`, `media_url`, `audio_url`).
  - Privileged flows (AI Tutor/Quiz/Flashcards, Razorpay orders/webhooks, course certificates, course deletion, privacy account deletion, welcome notifications, notifications dispatch) execute in **Cloud Functions v2** (`functions/src/index.ts`).
- **Audio Subsystems (Fragmented):**
  1. `GlobalAudioContext.tsx` + `GlobalAudioMiniPlayer.tsx` (used by `islamic-radio.tsx`, `recordings.tsx` partial stop-only, `six-kalmas.tsx`).
  2. Standalone `Audio.Sound` in `quran-reader.tsx` (local unmount cleanup, no global navigation persistence).
  3. Standalone `Audio.Sound` + `Audio.Recording` in `recordings.tsx`, `course/[id].tsx`, `classRecording.ts`, and `azaanAudioService.ts`.
  4. Agora RTC engine (`agoraVoice.ts`) in `live-class/[id].tsx`.
- **Global RTL Posture:** `frontend/app/_layout.tsx:480-481` explicitly enforces `I18nManager.allowRTL(false); I18nManager.forceRTL(false);`.

---

## 5. Relevant File Inventory

- **Core App Shell & Config:** `frontend/package.json`, `frontend/app.json`, `frontend/android/app/build.gradle`, `frontend/android/app/src/main/AndroidManifest.xml`, `frontend/app/_layout.tsx`, `frontend/app/(tabs)/_layout.tsx`, `frontend/constants/theme.ts` (**PROTECTED**).
- **Rules & Indexes:** `firestore.rules`, `storage.rules`, `database.rules.json`, `firestore.indexes.json`.
- **Functions:** `functions/src/index.ts`, `functions/src/config/secrets.ts`, `functions/src/quiz/submitQuiz.ts`, `functions/src/certificates/generateCertificate.ts`, `functions/src/payments/createRazorpayOrder.ts`, `functions/src/privacy/processAccountDeletion.ts`.
- **WS 01 (Quran Audio):** `frontend/app/quran.tsx` (**PROTECTED**), `frontend/app/quran-reader.tsx`, `frontend/app/islamic-radio.tsx`, `frontend/context/GlobalAudioContext.tsx`, `frontend/components/audio/GlobalAudioMiniPlayer.tsx`, `frontend/components/LiveClassFloatingBanner.tsx`, `frontend/components/ui/ReadingControlsSheet.tsx`, `frontend/lib/quranStorage.ts`, `frontend/lib/quranExtrasService.ts`, `frontend/lib/quranAudioDownloader.ts`, `frontend/lib/mediaNotificationManager.ts`.
- **WS 02 (Share Studio):** `frontend/assets/images/{mslb_logo.png,emblem_pure.png,logo_clean_transparent.png,islamic_geometric_pattern.svg}`, `frontend/lib/mslbLogoBase64.ts`, plus 22+ `Share.share` / `Sharing.shareAsync` / `whatsapp://` call sites.
- **WS 03 (Fees):** `frontend/app/(tabs)/index.tsx`, `frontend/components/dashboard/StudentFeeDueCard.tsx`, `frontend/app/payment.tsx`, `frontend/app/payment-history.tsx`, `frontend/lib/quickAccessData.ts`, `frontend/app/more/index.tsx` (**PROTECTED**).
- **WS 04 (Prayer Times):** `frontend/components/dashboard/LivePrayerSection.tsx`, `frontend/components/dashboard/PrayerTimesHeroCard.tsx`, `frontend/hooks/usePrayerSchedule.ts`, `frontend/lib/prayerStorage.ts`, `frontend/lib/prayerTimes.ts`, `frontend/lib/prayerAlarmService.ts`, `frontend/lib/hijriFormat.ts`, `frontend/app/prayer-times.tsx`, `frontend/assets/images/prayer_mosque_art.jpg`.
- **WS 05 (User Messaging):** `frontend/app/(tabs)/chats.tsx`, `frontend/app/chat/[id].tsx`, `frontend/lib/realtimeChatService.ts`, `frontend/lib/chatReconciliation.ts`, `frontend/lib/queryPerformance.ts`, `frontend/hooks/usePresence.ts`.
- **WS 06 (Quiz & Certs):** `frontend/app/(tabs)/quiz.tsx`, `frontend/app/(tabs)/certificate.tsx`, `frontend/app/verify-sanad.tsx`, `frontend/components/IslamicCertificateModal.tsx`, `frontend/components/AnnualResultSheetModal.tsx`, `frontend/lib/certificateImageGenerator.ts`, `frontend/lib/quizCertificate.ts`, `frontend/lib/sanadVerification.ts`.
- **WS 07 (Nearby Masjids):** `frontend/app/nearby-masjids.tsx`, `frontend/lib/masjidFinderService.ts`, `frontend/lib/prayerStorage.ts`.
- **WS 08 (Dars Recordings):** `frontend/app/recordings.tsx`, `frontend/app/live-class/[id].tsx`, `frontend/app/course/[id].tsx`, `frontend/app/admin/manage-academics.tsx`, `frontend/lib/classRecording.ts`, `frontend/lib/classRecordingCloud.ts`, `frontend/lib/offlineAudioCache.ts`.
- **WS 09 (Taharat Tracker):** `frontend/app/taharat-tracker.tsx`, `frontend/lib/taharatCalculator.ts`, `frontend/lib/taharatCalculator.test.ts`, `frontend/lib/taharatStorage.ts`, `frontend/lib/taharatNotifications.ts`.
- **WS 10 (Testimonials):** `frontend/app/(tabs)/about.tsx` (**PROTECTED**).
- **WS 11 (Settings):** `frontend/app/settings.tsx`, `frontend/context/ThemeContext.tsx`, `frontend/context/LanguageContext.tsx`, `frontend/context/TutorialContext.tsx`, `frontend/lib/appLock.ts`, `frontend/lib/notificationCenter.ts`, `frontend/lib/scheduledDailyNotifications.ts`, `frontend/lib/azaanAudioService.ts`, `frontend/lib/prayerAlarmService.ts`, `frontend/lib/storageCleaner.ts`, `frontend/lib/sessionStorageCleanup.ts`.
- **WS 12 (Attendance):** `frontend/app/(tabs)/attendance.tsx`, `frontend/app/sabaq-diary.tsx`, `frontend/lib/sabaqDiary.ts`, `frontend/lib/adminExportService.ts`, `frontend/lib/officialCourses.ts`.
- **WS 13 (Live Class Messaging):** `frontend/app/live-class/[id].tsx`, `frontend/components/live/LiveClassChatDrawer.tsx`, `frontend/lib/liveClassChat.ts`, `frontend/lib/liveClasses.ts`, `frontend/lib/liveClassParticipants.ts`, `frontend/lib/enrollments.ts`.

---

## 6 & 7 & 8 & 9 & 10. Workstream-by-Workstream Findings, Root Causes, Severities & Proposed Solutions

---

### WORKSTREAM 01 – Quran Audio Player Compact Redesign
- **Severity:** **P2 (High UX / Audio Collision)**
- **Classifications:**
  - *Confirmed defect:* `quran-reader.tsx` `floatingPlayer` width crowding/clipping on 360–390dp phones; `GlobalAudioMiniPlayer` bottom-bar overlap on Android (`bottom: 56` vs tab bar `68`); `quran-reader.tsx` stops on navigate away (`unmount cleanup`); audio collision between `quran-reader.tsx`, `GlobalAudioContext`, and `recordings.tsx`; `playFullSurahAudio` omits Android audio ducking/earpiece flags; `resumeCandidate` ignores saved `positionMillis` & `selectedQari`; `quran.tsx` `ReadingControlsSheet` edits `ThemeContext.readingPreferences` while `quran-reader.tsx` reads separate `quranStorage` keys.
  - *Existing feature working correctly:* `GlobalAudioContext.tsx` background audio & cross-screen playback works for Radio/Recordings/Six Kalmas; `quranStorage.ts` saves ayat speed & offset metadata; `TafsirBottomSheet` and `QariPickerModal` handle `insets.bottom` properly.
- **Root Causes:**
  1. `frontend/app/quran-reader.tsx:991-1157, 1387` packs **8 non-wrapping horizontal controls** (~318dp minimum width) inside ~293dp inner width on a 360dp screen (`floatingInfo` gets crushed/clipped; 28×28/32×32 targets violate 44dp min).
  2. `quran-reader.tsx:991` renders `floatingPlayer` only when `playingAyatNum !== null`, hiding controls during full-surah playback without `ayahTimings`.
  3. `GlobalAudioMiniPlayer.tsx:85` uses fixed `bottom: insets.bottom + 56`, which is 12dp *below* the 68dp Android tab bar (`(tabs)/_layout.tsx:64`) and shares `zIndex: 9998` with `LiveClassFloatingBanner.tsx:65`.
  4. `quran-reader.tsx:216-228` owns a screen-local `Audio.Sound` instead of delegating to `GlobalAudioContext` (which persists across routes in `_layout.tsx:682`).
  5. `quranAudioDownloader.ts:93` only downloads the single Urdu translation archive URL regardless of `selectedQari`.
- **Exact Files Requiring Changes:**
  - `frontend/app/quran-reader.tsx`
  - `frontend/context/GlobalAudioContext.tsx`
  - `frontend/components/audio/GlobalAudioMiniPlayer.tsx`
  - `frontend/components/LiveClassFloatingBanner.tsx` (coordinate bottom offset / stacking)
  - `frontend/lib/quranStorage.ts` & `frontend/lib/quranAudioDownloader.ts`
  - *(Protected file alert: `frontend/app/quran.tsx` is affected ONLY if unifying `ReadingControlsSheet` -> `quranStorage`, or we can bridge `ThemeContext.readingPreferences` inside `quran-reader.tsx` without touching `quran.tsx`!)*
- **Proposed Implementation:**
  1. Redesign `floatingPlayer` in `quran-reader.tsx` (or unify into a compact Quran-aware bar inside `GlobalAudioMiniPlayer` + compact `quran-reader.tsx` 2-tier layout: compact top metadata + progress thin bar, bottom primary transport row Prev/Play-Pause/Next + secondary overflow/compact pills for Speed/Hifz/Auto/Bookmark >= 44dp touch targets).
  2. Route `quran-reader.tsx` playback through an expanded `GlobalAudioContext` (or shared `audioCoordinator`) so navigation preserves playback state and stops conflicting players (`recordings.tsx`, `azaanAudioService`, `GlobalAudioContext`) mutually exclusively.
  3. Restore `positionMillis` + `qariId` on resume, pass full `shouldDuckAndroid` & `playThroughEarpieceAndroid` flags in `playFullSurahAudio`, and position `GlobalAudioMiniPlayer` dynamically via safe-area + active route awareness (`useSegments()` to distinguish tab vs stack routes and avoid `LiveClassFloatingBanner`).
  4. Read `ThemeContext.readingPreferences` as fallback/sync in `quran-reader.tsx` so protected `quran.tsx` does not need edits.

---

### WORKSTREAM 02 – Universal Share Studio
- **Severity:** **P2 (Major Feature Enhancement)**
- **Classifications:**
  - *Confirmed defect / gap:* 22+ screens use ad-hoc `Share.share` plain text or `whatsapp://send?text=...`; PNG image card sharing does **not** exist (`certificateImageGenerator.ts` exports `.svg` or `.html`); capture libraries (`react-native-view-shot`, `expo-media-library`) are not installed; no Arabic/Urdu custom fonts are bundled.
  - *Existing feature working correctly:* `expo-sharing ~14.0.8` and `expo-file-system ~19.0.23` are installed and working for file sharing; official assets (`mslb_logo.png`, `logo_clean_transparent.png`, `emblem_pure.png`, `islamic_geometric_pattern.svg`) exist.
- **Exact Assets Located:**
  - `frontend/assets/images/logo_clean_transparent.png` (828×922, transparent crest — ideal for studio overlays)
  - `frontend/assets/images/mslb_logo.png` (1024×1024 official circular seal/logo)
  - `frontend/assets/images/emblem_pure.png` (454×485)
  - `frontend/assets/images/islamic_geometric_pattern.svg` (200×200 vector pattern)
- **External Packages Needed (Requires Explicit Approval per Section 8):**
  - `react-native-view-shot` (capturing styled RN card view as high-res `.png` locally at 2x–3x pixelRatio)
  - Optional: `expo-media-library` (if "Save PNG to Gallery" alongside Android Share Sheet is desired)
  - Optional bundled Arabic/Urdu `.ttf` fonts (e.g., Amiri / Noto Naskh Arabic / Noto Nastaliq Urdu) for consistent PNG rendering across Android OEMs.
- **Exact Files Requiring Changes:**
  - New shared module: `frontend/components/share/UniversalShareStudioModal.tsx`, `frontend/components/share/ShareCardCanvas.tsx`, `frontend/lib/shareStudio.ts`, `frontend/lib/shareStudioTemplates.ts`
  - Existing integrations (gradual adoption preserving text share fallback): `quran-reader.tsx`, `quran.tsx` *(protected — avoid or keep trigger wrapper minimal upon approval)*, `hadith/[book].tsx`, `duas/index.tsx`, `duas/[category].tsx`, `DailyWisdomCard.tsx`, `SpiritualMomentsRow.tsx`, `fatawa/[id].tsx`, `(tabs)/quiz.tsx`, `(tabs)/certificate.tsx`, `course/[id].tsx`, `AnnualResultSheetModal.tsx`, `IslamicCertificateModal.tsx`, `verify-sanad.tsx`.
- **Proposed Implementation:**
  - Single reusable `<UniversalShareStudioModal visible content={ShareableContent} onClose />` accepting typed payloads (`quran | hadith | dua | education | course | achievement | quiz_result | certificate | generic`).
  - Dual-mode export: **Formatted Text Share** (preserving Arabic/Urdu/English + source + Suffah attribution via `Share.share` / WhatsApp quick action) and **High-Res PNG Image Share** (`react-native-view-shot` `captureRef` -> temp `.png` in `FileSystem.cacheDirectory` -> `Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png' })` with cleanup on close).
  - Full studio customization drawer: Emerald/Gold/Ivory/Night/Parchment templates, background colors/patterns (`islamic_geometric_pattern.svg` / curated art), font family/size/color/alignment, layout modes, logo positioning (top/bottom/watermark using real `logo_clean_transparent.png` / `mslb_logo.png`), attribution toggle, Reset to Default, live scaled preview.

---

### WORKSTREAM 03 – Student Dashboard Monthly Fee Due
- **Severity:** **P1 (UX Clutter + Financial Calculation Integrity Bug)**
- **Classifications:**
  - *Confirmed defect:* `StudentFeeDueCard` is displayed prominently on Home (`index.tsx:329-336`); `StudentFeeDueCard.tsx:51-83` counts **donations** toward monthly tuition fee paid status; `payment.tsx:774-844` ("1-Tap Quick Monthly Fee Pay") displays `monthlyFeeVal` but charges `currentTotalAmount` (which can be ₹0 for a free course or another course's fee); paise/INR heuristic `amount > 10000 ? amount/100 : amount` displays ₹50/₹100 in paise as ₹5,000/₹10,000; `"Fee paid · Receipts"` routes to `/payment` instead of `/payment-history`; `StudentFeeDueCard` lacks `useFocusEffect` refresh; `index.tsx` vs `payment.tsx` vs `createRazorpayOrder.ts` read conflicting fee config fields (`monthly_fee` vs `standard_fee` vs `fees_amount`).
- **Root Causes:**
  - `frontend/app/(tabs)/index.tsx:329-336` unconditionally mounts `<StudentFeeDueCard />` for students.
  - `StudentFeeDueCard.tsx:51-83` queries `payments where user_id == uid` without `where('payment_domain', '==', 'academic_fee')`.
  - `payment.tsx:683` and `payment-history.tsx:124,194,300` guess units via `amount > 10000` instead of checking `amount_paise` / `currency` / `gateway` fields.
- **Exact Files Requiring Changes:**
  - `frontend/app/(tabs)/index.tsx` (remove `<StudentFeeDueCard />` mount cleanly; keep Today Hero + Learning + Prayer + Quick Access)
  - `frontend/components/dashboard/StudentFeeDueCard.tsx` (deprecate/remove or update any unit test referencing it, `phase3_redesign_verification.test.tsx:549-572`)
  - `frontend/app/payment.tsx` & `frontend/app/payment-history.tsx` (unify monthly fee source, due-date display, outstanding balance summary, `payment_domain === 'academic_fee'` filter, exact `amount_paise` formatting, and `'completed'` status color)
  - `frontend/lib/quickAccessData.ts` (keep `/payment` and optionally add/clarify `/payment-history` link from Fees section)
  - *(Protected file note: `frontend/app/more/index.tsx:128` already routes to `/payment`; no edit needed unless user wants an extra `/payment-history` row).*
- **Proposed Implementation:**
  1. Remove `StudentFeeDueCard` from `frontend/app/(tabs)/index.tsx` (preserving Quick Access `"Pay Fees"` and `more/index.tsx` navigation to `/payment`).
  2. Consolidate outstanding balance, due date (e.g., 10th of current billing month or org `fee_due_day`), payment status (`academic_fee` only, statuses `['succeeded', 'approved', 'completed', 'verified']`), and receipt history cleanly inside `/payment` and `/payment-history`, with direct 1-tap navigation between them.
  3. Fix `payment.tsx` 1-Tap Monthly Pay so its charged amount matches its displayed `monthlyFeeVal` cleanly, and replace the `> 10000` heuristic with explicit `amount_paise != null ? amount_paise / 100 : amount` logic (supporting legacy Razorpay paise docs).
  4. Update `frontend/lib/phase3_redesign_verification.test.tsx` test expectations (requires test update approval when removing card from Home).

---

### WORKSTREAM 04 – Prayer Times Home Section Redesign
- **Severity:** **P2 (Visual Polish + Calculation Consistency Bug)**
- **Classifications:**
  - *Confirmed defect:* Uses `prayer_mosque_art.jpg` (655 KB bitmap overlay); **`usePrayerSchedule.ts:60-62` and `prayerAlarmService.ts:134-136` ignore `asrFactor` and `shafaqType`** (causing Hanafi users to see Shafi Asr times on Home & alarms while `prayer-times.tsx` shows Hanafi!); defaults to Makkah (`21.4225, 39.8262`) even when location is unavailable, risking misleading times; `LivePrayerSection` ticks 1Hz in the last 5 minutes even though `urduCountdown` only shows minutes (`Math.round` instead of `Math.floor`).
  - *Existing feature working correctly:* `LivePrayerSection` (`e7b534c`) isolates timer state from `index.tsx`; `subscribeToPrayerSettings` syncs saved preferences across screens.
- **Exact Files Requiring Changes:**
  - `frontend/components/dashboard/PrayerTimesHeroCard.tsx`
  - `frontend/components/dashboard/LivePrayerSection.tsx`
  - `frontend/hooks/usePrayerSchedule.ts`
  - `frontend/lib/prayerStorage.ts` (add persisted Prayer Card appearance preference: theme palette, compact/expanded timeline, show Urdu countdown / progress bar, custom preset)
  - `frontend/lib/prayerAlarmService.ts` (fix missing `asrFactor` & `shafaqType` pass-through)
  - `frontend/lib/hijriFormat.ts`
  - `frontend/components/dashboard/dashboard.test.ts` (`:72-76` asserts `prayer_mosque_art.jpg` exists — keep image asset in repo or update test upon approval so `dashboard.test.ts` keeps passing cleanly).
- **Proposed Implementation:**
  1. Remove `prayer_mosque_art.jpg` from `PrayerTimesHeroCard.tsx` (keep file in `assets/images/` until `dashboard.test.ts` is updated, avoiding surprise test failures) and introduce a pure color/surface architectural design with selectable themes (e.g., Emerald Sanctuary, Warm Ivory Classic, Midnight Gold, Minimalist Slate) stored in `prayerStorage` and customizable via a clean gear/palette sheet right on the card (plus Settings).
  2. Fix `usePrayerSchedule.ts` & `prayerAlarmService.ts` to merge `asrFactor` and `shafaqType` identically to `prayer-times.tsx`, show a clear empty/location-prompt card when `isLocationUnavailable` is true instead of silent Makkah times, and tick at sensible minute boundaries (or show `mm:ss` when `<5 min` if desired, otherwise `60s`/`15s`).

---

### WORKSTREAM 05 – WhatsApp-Style User Messaging
- **Severity:** **P0 (Security in `database.rules.json`) + P1 (Sync/UX Defects)**
- **Classifications:**
  - *Confirmed defect:*
    1. **P0 Critical Security (`database.rules.json:1-33`):** `messages/.read: "auth != null"`, `conversations/.read: "auth != null"`, `conversations/$chatId/.write: "auth != null"`, `typing/.read: "auth != null"`, `status/.read: "auth != null"`, plus `messages/$chatId/$messageId/.write` allows spoofing `sender_id` on new writes and lacks participant/org/approval/blocked checks.
    2. **Split-brain state (`chat/[id].tsx` + `chatReconciliation.ts`):** Read receipts, `deleteForMe`, `unsendForEveryone`, and `toggleReaction` only update Firestore, while RTDB snapshots overwrite them back; `unsendForEveryone` leaks `media_url`/`media_name`.
    3. **Sort / Unread / Tick bugs (`chats.tsx` + `_layout.tsx`):** Failed Firestore archival leaves `chats.updated_at` & `unread_counts` frozen even though RTDB sent the message; `chats.tsx:956-963` always renders a blue double-tick regardless of delivery/seen state; broadcast chats don't clear unread for non-admins; tab badge sums hidden/archived chats and misses broadcasts.
    4. **`subscribeDeduped` bug (`queryPerformance.ts:17-41`):** Reusing an active subscription doesn't emit the latest snapshot to the new caller and drops `onError`.
    5. **Composer & Attachment gaps (`chat/[id].tsx`):** Voice recording handler exists (`line 1531`) without a button in composer/modal; document cards (`lines 551-570`) have no `onPress` download handler; `messages.length` `scrollToOffset(0)` hijacks scroll position on `loadMore` pagination; RTDB `subscribeToRealtimeMessages` fetches unbounded history without `limitToLast`; search only filters client-loaded top 20 docs.
- **Exact Files Requiring Changes:**
  - `database.rules.json` + sync helper / Cloud Function (or enforce `participants/$uid` mirror in RTDB so RTDB rules can verify participant membership + `approved` status!)
  - `frontend/lib/realtimeChatService.ts`, `frontend/lib/chatReconciliation.ts`, `frontend/lib/queryPerformance.ts`
  - `frontend/app/(tabs)/chats.tsx`, `frontend/app/chat/[id].tsx`, `frontend/app/(tabs)/_layout.tsx`
- **Proposed Implementation:**
  1. **Lock down `database.rules.json`:** Mirror chat `participants/{uid}: true` and `organization_id` (populated from approved Firestore chat metadata or Cloud Function / strict validated participant paths) + add `.validate` rules enforcing `newData.child('sender_id').val() === auth.uid` on message creation and preventing cross-chat/non-participant reads/writes. *(Verify emulator RTDB tests + negative auth tests!)*
  2. Fix dual-store reconciliation: sync read receipts, reactions, and soft-delete (`unsend` clearing `media_url`/`media_name`) consistently across RTDB & Firestore (or use Firestore subcollection/Cloud Function trigger cleanly without dual-write drift), compute accurate `last_message_status` ticks (`pending` / `sent` / `delivered` / `seen` / `failed`), and fix `subscribeDeduped` immediate snapshot replay + error fan-out.
  3. Fix `chat/[id].tsx` pagination scroll preservation (`onContentSizeChange`/only auto-scroll on new *newest* message ID), add `limitToLast` on RTDB listener + server/indexed pagination, wire the missing voice-note button & document tap-to-open/download handler, and fix unread counters for hidden/archived/broadcast chats.

---

### WORKSTREAM 06 – Quiz Results & Official Certificate
- **Severity:** **P0 (Verification Failure + Hardcoded Mock Scores) + P1 (Layout/Signatures/Export)**
- **Classifications:**
  - *Confirmed defect:*
    1. **Quiz certificates always fail `/verify-sanad`:** `functions/src/quiz/submitQuiz.ts:243-260` never writes to `certificate_verifications`.
    2. **Pass/threshold contradiction:** `submitQuiz.ts:177` stores `passed: percentage >= 50` while `submitQuiz.ts:227` and `quiz.tsx:320,447,771,905` require `60%`.
    3. **Broken `retryMistakes` & Last-Question timer (`quiz.tsx:294-314, 649-663`):** Retrying only missed questions still submits to `submitQuiz` which divides score by *all* category questions; timer at `0` on final question loops back to `30` without submitting.
    4. **Hardcoded fake scores & grades:** `certificate.tsx:54-81` (`annualResultData` completely hardcoded), `certificate.tsx:211-223` (`cert.score || 10`, `cert.percentage || 100`), `certificate.tsx:266-268` (`newlyCreatedCert`), `AnnualResultSheetModal.tsx:245` (hardcoded `'PASSED'`).
    5. **Unwanted Signature Lines & Broken Seal/QR:** Blank signature lines (`"Academic Directorate"`, `"ناظمِ تعلیمات / صدر مدرس"`) violate `"Do NOT add any signature"` requirement; seal is text/CSS instead of official `mslb_logo.png`; QR relies on third-party HTTP service `api.qrserver.com`.
    6. **Export & Layout Defects:** `shareCertificatePngFile` outputs `.html`, `shareCertificateImageFile` outputs `.svg`, `pdfkit` backend generator (`generateCertificate.ts:104-127`) produces 7 bare text lines with zero frame/logo/seal; fixed `<rect x="230" width="340">` & un-shrunk `detailValue` risk overflow/clipping; typo `"TALİBAH NAME"` (`AnnualResultSheetModal.tsx:152`).
- **Exact Files Requiring Changes:**
  - `functions/src/quiz/submitQuiz.ts` (align pass threshold or document clearly, write `certificate_verifications` atomically on quiz cert issuance, support scoped mistake retry or separate local practice mode)
  - `functions/src/certificates/generateCertificate.ts` (upgrade PDF layout cleanly using `mslb_logo.png`, bordered institutional layout, NO signature line, genuine data)
  - `frontend/app/(tabs)/quiz.tsx`, `frontend/app/(tabs)/certificate.tsx`, `frontend/app/verify-sanad.tsx`
  - `frontend/components/IslamicCertificateModal.tsx`, `frontend/components/AnnualResultSheetModal.tsx`
  - `frontend/lib/certificateImageGenerator.ts`, `frontend/lib/quizCertificate.ts`, `frontend/lib/sanadVerification.ts`
- **Proposed Implementation:**
  1. Remove ALL signature lines/titles (`"Academic Directorate"`, `"صدر مدرس"`) from modals, SVG/HTML generators, and PDFs per explicit rule. Use real existing `mslb_logo.png` + institutional gold seal badge (and `logo_clean_transparent.png`).
  2. Fix `submitQuiz.ts` to write verified records to `certificate_verifications` (`serial_id` + `certificate_id`), unify `passThreshold` (60% vs 50% — recommend 60% consistently with certificate issuance, confirm with owner), fix last-question timeout auto-submit, and make `"Retry Mistakes"` a local practice mode (or grade strictly on submitted question IDs) without corrupting official marks.
  3. Remove all mock `annualResultData` / `|| 10` / `|| 100` fallbacks in `certificate.tsx` & `AnnualResultSheetModal.tsx`—compute dynamically from real `quiz_results`, `enrollments`, `attendance`, and `courses` (hiding Score section when displaying a Course Completion certificate that has no quiz score).
  4. Replace `.html`/`.svg` certificate exports with real high-res PNG capture (`react-native-view-shot`, shared via WS 02 canvas architecture) + A4 landscape PDF generation (`expo-print` or upgraded server `generateCertificate` PDF), generate QR offline via pure-JS QR matrix library or SVG path (no external leak to `api.qrserver.com`), and add `flexShrink: 1` / responsive font scaling for short/long names & courses + RTL Urdu/Arabic alignment (`writingDirection: 'rtl'`).

---

### WORKSTREAM 07 – Nearby Masjids: Google Maps & Places Integration
- **Severity:** **P1 (Feature Returns Empty/Wrong Results + Hardcoded API Key Risk)**
- **Classifications:**
  - *Confirmed defect:* Does not use `react-native-maps` or Google Places API despite `react-native-maps` being installed; queries OSM Overpass + Nominatim directly; short-circuits at `masjidFinderService.ts:196` on HTTP 200 `elements: []` without checking other mirrors or Nominatim; drops `relation` mosques & `building=mosque`; silent location fallback (`DEFAULT_PRAYER_SETTINGS`) shows Makkah masjids (`21.4225, 39.8262`) if GPS is off and prayer settings weren't saved; treats `0` lat/lon as falsy; unrestricted Google Maps key `AIzaSy...` hardcoded in `app.json:57` & `AndroidManifest.xml:57`.
- **Exact Files Requiring Changes:**
  - New Cloud Function (recommended secure proxy): `functions/src/places/searchNearbyMasjids.ts` + `functions/src/index.ts` + `functions/src/config/secrets.ts` (`GOOGLE_PLACES_API_KEY`)
  - `frontend/lib/masjidFinderService.ts`, `frontend/app/nearby-masjids.tsx`
  - `frontend/app.json`, `frontend/android/app/src/main/AndroidManifest.xml` (restrict Maps SDK key by package `com.madrasatussalikat.lilbanat` + SHA-1 fingerprint; move `googleMaps.apiKey` out of source defaults via build env where appropriate; note `.env.example` documentation)
- **External API & Billing Approval Required:**
  - Google Places API (`Nearby Search` / `Place Details`) requires enabling **Places API (New)** / billing in GCP project `madrasa-app-50d6c`, setting an Android-restricted SDK key for `react-native-maps` (`MapView`), and storing a separate **Server-restricted Places API key** in Firebase Secret Manager (`GOOGLE_PLACES_API_KEY`) accessed only through an authenticated, rate-limited, geo-cached Cloud Function proxy.
- **Proposed Implementation:**
  1. **Without paid API immediately (or as fallback):** Fix `masjidFinderService.ts:196` empty-array short-circuit, broaden Overpass tag matching (`relation`, `building=mosque`), handle `lat === 0` properly, stop silent Makkah fallback (show explicit `"Enable Location or Pick City"` CTA with `Linking.openSettings()`), and add real `MapView` (`react-native-maps`) toggle alongside List View + search + radius selector (`1km/3km/5km/10km`).
  2. **With Owner Approval for Google Places API:** Deploy `searchNearbyMasjids` Cloud Function proxy with Firebase Auth check, 6h Firestore/memory geo-cell caching (`gridCell`), field masks (controlling cost: Basic/Contact fields only), returning genuine Masjid Name, Address, Distance, Lat/Lng, Phone, Website, Opening Hours (when available), plus Google Maps Directions deep link, and OSM fallback if quota reached.

---

### WORKSTREAM 08 – Dars Audio & Recording System Complete Audit
- **Severity:** **P0 (Storage Bypass / Unauthenticated Bearer URLs / Orphaned Files) + P1 (Data Loss & Tenant Rule Gaps)**
- **Classifications:**
  - *Confirmed defect:*
    1. **P0 (`classRecordingCloud.ts:233,255`, `recordings.tsx:461,1131`):** `getDownloadURL` tokens persisted in `recordings.file_url` remain permanently readable without Firebase Auth even after unpublishing, unenrollment, or deletion; UI exposes `"Open Externally"`.
    2. **P0 (`recordings.tsx:737`, `classRecordingCloud.ts:416-437`, `classRecording.ts:468-505`):** Delete leaks Storage objects (`recordings.tsx:737` omits `storage_path`; `admin/manage-academics.tsx:1174` calls `classRecording.ts` which never deletes Storage and returns `storageDeleted: true`!).
    3. **P0 (`storage.rules:20-56, 300-309`):** `storage.rules` reads ignore `is_published` & `is_deleted`, `isTenantMember` ignores `organization_memberships.status`, `moderator` has teacher write/delete powers in Storage, any org teacher can overwrite/delete other teachers' files, and `isApprovedVerifiedUser` (`status == 'approved'`) rejects `'active'` users.
    4. **P1 (`recordings.tsx:225-228`, `course/[id].tsx:270-291`, `firestore.rules:1688-1784`):** Student `list` queries fail `allow read` when drafts/deleted docs exist; `course/[id].tsx` lacks client publish/deleted filters and opens `.m4a` in a broken `<WebView>`; `canReadRecordingData:1700` allows drafts missing `is_published`; `canUpdateRecording` lets `teacher_id` mutate and lets cross-tenant `course_id` be attached on update; `audio_lessons` rules lack enrollment check.
    5. **P1 (Local Safety & Consent):** `stopAndSaveRecording` (`classRecording.ts:190-249`) waits for a network `getDoc` before copying `tempUri`, causing local audio loss offline and conflicting with `live-class/[id].tsx:440-446` unmount cleanup; global `catalog.json` leaks local Purdah files between teachers on shared devices; `offlineAudioCache.ts` (`mslb_recordings/`) is never cleared on logout/unenrollment; Agora & `Audio.Recording` collide on `Audio.setAudioModeAsync`; `recordings.tsx:861-864` states *"never uploaded to the cloud"* directly contradicting `"Upload"`/`"Save & Publish to Cloud"` buttons.
  - *Existing feature working correctly:* Local recording UI preserves pause/resume/discard + explicit manual `"Save Locally Only"` vs `"Save & Publish to Cloud"`; `recordings.tsx` defaults cloud upload to `is_published: false` (private draft) and stops `GlobalAudioContext` before playback.
- **Exact Files Requiring Changes:**
  - `storage.rules`, `firestore.rules`
  - New/updated Cloud Function (`functions/src/recordings/recordingMedia.ts` for signed read URLs / verified Storage cleanup on delete/unpublish)
  - `frontend/lib/classRecording.ts`, `frontend/lib/classRecordingCloud.ts`, `frontend/lib/offlineAudioCache.ts`, `frontend/lib/sessionStorageCleanup.ts`, `frontend/lib/storageCleaner.ts`
  - `frontend/app/recordings.tsx`, `frontend/app/live-class/[id].tsx`, `frontend/app/course/[id].tsx`, `frontend/app/admin/manage-academics.tsx`
  - Tests: `functions/tests/phase79_recordings_real_emulator.test.js`, `frontend/lib/classRecordingCloud.test.ts`
- **Proposed Implementation:**
  1. Tighten `firestore.rules` (`teacher_id` immutable, strict `'is_published' in data && data.is_published == true` + `status == 'published'` + `is_deleted == false`, `courseMatchesOrg` on update, TLS `https://` URLs, `audio_lessons` enrollment check, optional co-teacher `assigned_teachers` consistency) and `storage.rules` (`status == 'active'` membership validation, remove `moderator` upload/delete, restrict teacher write/delete to own/assigned course & matching `courses/{courseId}.organization_id`, require recording doc published/non-deleted for student read).
  2. Replace permanent `getDownloadURL` exposure + `"Open Externally"` with short-lived callable Cloud Function playback URLs (using Cloud Storage signed URLs or server-verified download-token rotation on unpublish/delete) and enforce atomic Firestore+Storage cleanup via Cloud Function / verified transaction order (Storage delete *before* Firestore doc delete).
  3. Fix local safety: copy `tempUri` to `LOCAL_RECORDINGS_DIR` **before** network calls; scope `catalog.json` by `uid` (`catalog_${uid}.json`); wipe `mslb_recordings/` offline cache on logout/org-switch/unenrollment; wire `recoverLocalRecordingsFromDisk` with `activeOrgId`; fix `course/[id].tsx` playback using `Audio.Sound` + `offlineAudioCache`; coordinate `Audio.setAudioModeAsync` cleanly across `agoraVoice` & `GlobalAudioContext`; align Purdah privacy banners and add a real `is_recording` indicator on `live_classes/{classId}` so students know when recording is active.

---

### WORKSTREAM 09 – Taharat & Purity Tracker Complete Audit
- **Severity:** **P1 (Religious Fiqh Calculation Bugs + Broken Reminders / Unused PIN)**
- **Fiqh Methodology Observed:** **Hanafi Fiqh** (`HANAFI_FIQH_RULES` in `frontend/lib/taharatCalculator.ts:30-35`, citing *Bahishti Zewar*, *Al-Hidayah*, *Nur al-Idah*, *Mukhtasar al-Quduri*, *Radd al-Muhtar*). Thresholds: `MIN_HAIZ_HOURS = 72` (3d 3n), `MAX_HAIZ_HOURS = 240` (10d 10n), `MIN_TUHR_HOURS = 360` (15d 15n), `MAX_NIFAS_HOURS = 960` (40d 40n).
- **Classifications:**
  - *Confirmed defect:*
    1. Manually logged `istihaza` is forced through `latest.type === 'nifas' ? 'nifas' : 'haiz'` (`taharatCalculator.ts:140`), marking user **Salah exempt** as `haiz`!
    2. `habit.haizDays` (7) is used to compute **Nifas** expected Ghusl date (`taharatCalculator.ts:142`) instead of `habit.nifasDays` (40).
    3. `MIN_TUHR_HOURS` (360h / 15 days) is defined (`line 33`) and **never enforced** — bleeding <15 days after prior Hayd end is misclassified as a valid new Hayd.
    4. `saveTaharatHabit` (`taharatStorage.ts:103`) is never exposed in `taharat-tracker.tsx`; habit stays hardcoded `{ haizDays: 7, tuhrDays: 21, nifasDays: 40 }`.
    5. Exceeding max 10d / 40d reclassifies the **entire** bleed as `istihaza` instead of attributing up to the established `habit` (`adah`) as Hayd/Nifas and only the remainder as Istihadha (*requires qualified Alim/Mufti confirmation for edge cases!*).
    6. No date/time picker when starting or ending cycles (forces `new Date()`), `ms` arithmetic shifts across DST, `expo-notifications` trigger (`taharatNotifications.ts:75`) omits `type: SchedulableTriggerInputTypes.DATE`, deleting an active cycle fails to cancel Ghusl reminder, Qadha `+1` works when `qadhaTotal === 0`, and PIN lock in `taharatStorage.ts` is unmounted + plaintext.
    7. UI responsive bugs: 5-column `namazRowGrid` clips on narrow widths, `typeSelectorRow` lacks wrap, Log modal lacks `KeyboardAvoidingView`/`ScrollView`, ignores `ThemeContext` dark mode.
  - *Existing feature working correctly:* AsyncStorage local-first privacy storage (nothing sensitive uploaded to public Firestore); Qadha fasting counter persists; Fiqh reference tab links to `/fatawa`.
- **Exact Files Requiring Changes:**
  - `frontend/lib/taharatCalculator.ts`, `frontend/lib/taharatCalculator.test.ts`
  - `frontend/lib/taharatStorage.ts`, `frontend/lib/taharatNotifications.ts`
  - `frontend/app/taharat-tracker.tsx`
- **Scholarly Review Flag:** Before modifying Hanafi *Mu'tadabihah* / *Mubtadi'ah* rules (`>10d Hayd` / `>40d Nifas` reversion to established habit `adah` vs 10d/40d cap, and `<15d Tuhr` Fasid overlap calculations), confirm exact jurisprudential specification with Suffah's Dar-ul-Iftaa Mufti/teacher board.
- **Proposed Implementation:** Fix `istihaza` pass-through, `nifasDays` Ghusl forecast, calendar-day/timezone-safe helpers, custom start/end date-time picker, editable habit settings modal, `MIN_TUHR_HOURS` clean-period warning + rule, `SchedulableTriggerInputTypes.DATE` trigger fix, active-cycle reminder cancellation on delete, `expo-secure-store`/hashed PIN lock gate UI (optional toggle), responsive 2-row Prayer Checklist & keyboard-safe modal, plus comprehensive boundary/DST/leap-year unit tests.

---

### WORKSTREAM 10 – Community Testimonials
- **Severity:** **P1 (Broken Admin Action + Protected File Coordination)**
- **Classifications:**
  - *Confirmed defect:*
    - **Location & Exact IDs of the 3 Non-Deletable Testimonials:** Hardcoded in `CURATED_COMMUNITY_TESTIMONIALS` at **`frontend/app/(tabs)/about.tsx:117-145`** with IDs `'curated_1'` (*Fatima Zahra*), `'curated_2'` (*Ayesha Siddiqua*), and `'curated_3'` (*Zainab Bano*). **Zero** matching records exist in Firestore, backend, or scripts.
    - **Why Deletion Fails:**
      1. `about.tsx:880-881`: `if (id.startsWith('curated_')) { Alert.alert('Notice', 'Sample template item removed from view.'); }` performs **no** state/storage/Firestore change.
      2. `about.tsx:536-538`: Whenever `liveItems.length === 0` for `mslb-main`, `CURATED_COMMUNITY_TESTIMONIALS` is injected unconditionally into the displayed list.
      3. Secondary defect: `firestore.indexes.json` lacks `(organization_id, created_at desc)` on `feedback`, forcing `about.tsx:680-697` to run its unordered fallback query.
  - *Existing feature working correctly:* Firestore `deleteDoc(doc(db, 'feedback', id))` and `firestore.rules:2804-2821` work properly for real Firestore `/feedback` documents.
- **Backup & Recovery Note:** Because these 3 records are hardcoded client templates (not production Firestore documents), no production data is at risk during audit. When approved, we can persist admin dismissal/hidden IDs in `app_settings/platform` (or `organizations/{orgId}` setting) + AsyncStorage, OR cleanly remove hardcoded fake samples / allow seeding/deleting them in Firestore `/feedback` with soft-delete/archive backup so admins have true CRUD + restore!
- **Protected-File Alert (Section 4C):** `frontend/app/(tabs)/about.tsx` is a **Historically Protected File**. Fix requires owner approval to edit `about.tsx` (lines ~117-145, 536-538, 838-894) and optionally `firestore.indexes.json` (adding index on `feedback`).

---

### WORKSTREAM 11 – Complete Settings Center Audit
- **Severity:** **P1 (15+ Non-Functional Settings Controls + App Lock PIN Restart Bypass)**
- **Classifications:**
  - *Confirmed defect:*
    1. **App Lock Security Defect (`settings.tsx:315,387,424,1525`):** `settings.tsx` reads `settings_app_pin` (never saved) instead of `@mslb_app_lock_pin` (`appLock.ts`), causing `appPin` to revert to `'1234'` on every restart and allowing `'1234'` to disable App Lock instead of the user's real PIN!
    2. **15 Dead / Disconnected Controls (`settings.tsx`):** `NOTIF_SOUND_KEY`, `NOTIF_VIBRATION_KEY`, `NOTIF_QUIET_KEY`, `LARGE_TEXT_PREF_KEY`, `REDUCE_MOTION_PREF_KEY`, `PRAYER_METHOD_KEY`, `PRAYER_MADHAB_KEY`, `AZAN_SOUND_KEY`, `PRAYER_NOTIF_KEY`, `ISLAMIC_REMINDER_TIME_KEY`, `AUTO_RESUME_KEY`, `AUTO_PLAY_KEY`, `WIFI_ONLY_KEY`, `REMEMBER_PDF_KEY`, `HIDE_SENSITIVE_KEY`, plus `Replay Tutorial` (`TutorialContext` disabled in `_layout.tsx:445`) and Admin `onClearCache` fake Alert.
    3. **Unapplied Font Scale (`ThemeContext.tsx:115-119`):** `fontScale` (`0.85..1.3`) is saved & updated in context, but **zero** components consume `fontScale`.
    4. **Partial Dark Mode:** `settings.tsx` itself and core tabs (`index.tsx`, `quran.tsx`, `payment.tsx`) ignore `useTheme().colors`.
    5. **Missing Reset & Missing Real Controls:** No `"Reset All Settings to Default"`, no Account Management link/section, no Qari/Quran audio speed link, missing `attendance` notification channel toggle.
  - *Existing feature working correctly:* Campus switcher, Teacher Code modal, Master Notifications & 5 Firestore channels, 6 Islamic Reminders (triggering `scheduledDailyNotifications.ts`), Storage Cleaner, Data Privacy navigation, Language Switcher, Support Desk.
- **Exact Files Requiring Changes:**
  - `frontend/app/settings.tsx`
  - `frontend/lib/appLock.ts`, `frontend/context/ThemeContext.tsx`
  - `frontend/lib/notificationCenter.ts`, `frontend/lib/scheduledDailyNotifications.ts`, `frontend/lib/pushNotifications.ts`
  - `frontend/lib/prayerStorage.ts`, `frontend/lib/prayerAlarmService.ts`, `frontend/lib/azaanAudioService.ts`
  - `frontend/app/_layout.tsx` (sync notification channel sound/vibration/quiet hours + App Lock sync)
  - *(Protected file note: `frontend/constants/theme.ts` and `frontend/app/(tabs)/about.tsx` remain untouched unless approved; theme styling flows cleanly via `ThemeContext.colors`.)*
- **Proposed Implementation:**
  1. Fix App Lock PIN verification on disable to call `verifyAppPin(nextPin)` (`appLock.ts`) and keep PIN authoritative inside `appLock.ts` only.
  2. Wire Prayer Method, Madhab (`asrFactor`), Prayer Notifications (`@msdl_prayer_alarms_config`), and Azan Sound (`@suffah_azaan_preferences_v1`) directly to the real `prayerStorage` / `prayerAlarmService` / `azaanAudioService` stores (eliminating split keys!).
  3. Wire Notification Sound, Vibration, Quiet Hours, and Reminder Time to `notificationCenter` (Firestore `user_notification_settings`) + `scheduledDailyNotifications` + `pushNotifications` handler.
  4. Apply `useTheme().colors` to `settings.tsx` itself (fixing dark mode), propagate `fontScale` (or remove duplicate `Large Text` toggle in favor of `Font Size` backed by `ThemeContext`), remove or implement `Learning Preferences` & `Reduce Motion` / `Hide Sensitive` truthfully (zero fake toggles!), fix `onClearCache` to invoke real `storageCleaner`, add `Reset to Defaults`, and link Account/Profile + Quran Audio prefs cleanly.

---

### WORKSTREAM 12 – Attendance Register Permission & Export Bugs
- **Severity:** **P0 (Core Teacher Workflow Blocked — `Missing or insufficient permissions` + Failed Export)**
- **Classifications:**
  - *Confirmed defect:*
    - **A. One Tap Mark All Root Causes (`attendance.tsx:370-436`, `live-class/[id].tsx:683-737`, `firestore.rules:1399-1428, 2262-2263`):**
      1. **Firestore Batch Cross-Document Rule Limit:** `handleMarkAllPresent` writes up to `CHUNK_SIZE = 100` docs (and Live Class `50`) in one `writeBatch`. Each doc invokes `isValidAttendanceRecord()` + `isTenantTeacherOrAdmin` + `userDocExists` + `userDoc` + `userBelongsToOrg` (multiple `exists`/`get` reads). Across a batch commit, Firestore rejects batches exceeding **20 total cross-document rule accesses**—or whenever **1** student in the batch fails `role == 'student'` / `status` / `userBelongsToOrg`—failing the entire batch with `Missing or insufficient permissions`.
      2. **`assistant_teacher` Role Excluded (`attendance.tsx:113` vs `firestore.rules:108-111`):** UI grants `assistant_teacher` full marking/export rights (`canMark`), while rules require `isApprovedTeacher()` (`role == 'teacher'` strictly), guaranteeing `Missing or insufficient permissions` for assistant teachers.
      3. **Catalog / Org Mismatch (`officialCourses.ts`):** Custom-org marking against default catalog course (`organization_id: 'mslb-main'`) causes `requestOrgId() == 'mslb-main'`, failing teacher/student org membership checks; merge-updates on existing docs with mismatched `organization_id` also fail `requestOrgId() == resourceOrgId()`.
      4. **Sabaq Diary Dual-Sync (`sabaqDiary.ts:175-189`):** Writes `marked_by: 'sabaq_diary'` (rejected by `firestore.rules:1415`) and omits `marked_at`.
    - **B. Attendance Export Root Causes (`adminExportService.ts:34-117, 227-279`, `attendance.tsx:546`):**
      1. **Missing Composite Index (`firestore.indexes.json:734-780`):** Queries `where('organization_id', '==', targetOrgId), orderBy('date', 'desc')` without a `(organization_id, date)` index and with zero fallback try/catch.
      2. **Teacher Unfiltered Read Rejected (`firestore.rules:2261`):** Export queries all org attendance without `course_id` or `marked_by_uid`; Firestore rejects non-admin org-wide `list` queries with `Missing or insufficient permissions` (and `assistant_teacher` is blocked completely).
      3. **Data & Share Gaps:** Missing `organization_id` legacy `mslb-main` users omitted from user lookup (`line 45`); silent `limit(3000)` / `limit(5000)` truncation; `Share.share` fallback loses file/CSV content when `Sharing.isAvailableAsync()` is false.
- **Exact Files Requiring Changes:**
  - `firestore.rules` (add `'assistant_teacher'` where appropriate / keep `isTenantTeacherOrAdmin` consistent + enforce `isTeacherAssignedToCourse` cleanly; review `sabaq_diary` in `marked_by`; optimize attendance batch rule document reads via custom claims or small sequential/Cloud Function batching)
  - `firestore.indexes.json` (add `(organization_id, date desc)` on `attendance`)
  - Optional Cloud Function (`functions/src/attendance/markBatchAttendance.ts` — safest way to mark 100+ students in one authoritative server call while preserving strict teacher/course/org checks without hitting client batch rule limits!)
  - `frontend/app/(tabs)/attendance.tsx`, `frontend/app/live-class/[id].tsx`, `frontend/lib/adminExportService.ts`, `frontend/lib/sabaqDiary.ts`, `frontend/app/admin/analytics.tsx`
- **Proposed Implementation:**
  1. **Rules + Backend/Batch Fix:** Standardize `isApprovedTeacherOrAssistant()` cleanly (`roleOf(uid) in ['teacher', 'assistant_teacher']`) gated by `isTeacherAssignedToCourse(course_id)` + `isTenantTeacherOrAdmin(orgId)`; allow `'sabaq_diary'` + supply `marked_at` in `sabaqDiary.ts`; either execute multi-student `Mark All` via an authenticated **Cloud Function** (`markCourseAttendanceBatch` verifying course ownership/assignment + org + student enrollment once per course, zero client rule-read blowup) OR reduce client batching cleanly (e.g., per-student safe upsert or <=4 docs/batch) while filtering strictly to org-verified enrolled students and preserving existing history.
  2. **Export Fix:** Add `(organization_id, date desc)` index to `firestore.indexes.json`; scope teacher/assistant exports cleanly to assigned `course_id`s / `marked_by_uid` (or via server-verified export helper for authorized teachers/admins); handle empty & paginated >5,000-row datasets cleanly with explicit row counts, BOM UTF-8 for Urdu/Arabic names in Excel, and fallback error feedback.

---

### WORKSTREAM 13 – Live Class In-App Messaging Permission Bug
- **Severity:** **P0 (Core Live Class Messaging Broken — `Missing or insufficient permissions`)**
- **Classifications:**
  - *Confirmed defect:*
    1. **Co-Teacher & `assistant_teacher` Blocked (`live-class/[id].tsx:199-201` vs `firestore.rules:1454`):** UI sets `isTeacher = true` for `assigned_courses` co-teachers/assistants, allowing them to send when `chat_enabled == false`, toggle `is_announcement`, pin/unpin, mute students, or delete messages — but `isLiveClassTeacherOrAdmin()` (`firestore.rules:1454`) requires `data.teacher_id == request.auth.uid`, rejecting every co-teacher/assistant action with `Missing or insufficient permissions`!
    2. **Student Self-Delete Blocked (`liveClassChat.ts:244-248` vs `firestore.rules:2740`):** Client writes `['is_deleted', 'text', 'updated_at']` on soft delete, while rules strictly restrict self-update to `affectedKeys().hasOnly(['is_deleted', 'updated_at'])`.
    3. **Student Enrollment & Verification Mismatch (`liveClasses.ts:115` vs `firestore.rules:1467-1475, 1531-1536`):** Legacy fallback allows joining UI without `enrollments/{uid}:{courseId}`, while Firestore rules block message read/write unless exact `{uid}:{courseId}` active doc + `email_verified == true` exist.
    4. **Org Hydration / Mismatch (`live-class/[id].tsx:2227` vs `firestore.rules:2708`):** `liveClassOrgId` mismatch between `activeOrgId` fallback and `liveClass.organization_id` rejects create before `liveClass` hydrates.
    5. **Unread Badge Cap Bug (`live-class/[id].tsx:179-187`):** `messages.length - lastSeenCount` stops incrementing once chat hits `limit(50)`, plus dual listeners between `live-class/[id].tsx` and `LiveClassChatDrawer.tsx`.
  - *Existing feature working correctly:* Chat mute (`chat_enabled`, `muted_chat_uids`) and Agora microphone mute (`agoraVoice.setMute`, `audio_muted_all`, `participants.force_muted`) are properly isolated; `enrollments/{uid}:{courseId}` colon format is consistent across client & rules.
- **Exact Files Requiring Changes:**
  - `firestore.rules` (`isLiveClassTeacherOrAdmin`: include `isTeacherAssignedToCourse(data.get('course_id', ''))` safely alongside `isTenantTeacherOrAdmin(docOrgId(data))`; keep `hasActiveEnrollmentForCourse` & `organization_id` isolation strict; verify positive + negative emulator tests!)
  - `frontend/lib/liveClassChat.ts` (fix student self-soft-delete payload to `{ is_deleted: true, updated_at: serverTimestamp() }` and render redacted text in UI when `is_deleted === true`; require hydrated `liveClass.organization_id` on send)
  - `frontend/components/live/LiveClassChatDrawer.tsx`, `frontend/app/live-class/[id].tsx` (single shared message listener or deduped state, accurate unread tracking by latest message ID/timestamp instead of capped `.length`, explicit clear error banner if enrollment/mute blocks posting)
- **Proposed Implementation:** Align `isLiveClassTeacherOrAdmin` with assigned course teachers (within same org), fix student soft-delete key compliance, remove stale legacy join fallback mismatch or surface actionable `"Enrollment required"` notice, and consolidate the live chat `onSnapshot` listener + unread counter.

---

## 11. Firebase Security Implications Summary

| Area | Current Security Risk | Required Rule / Server Fix |
|---|---|---|
| **RTDB (`database.rules.json`)** | **P0 Critical:** Any signed-in user across any org can read/write `messages`, `conversations`, `typing`, `status` across all chats | Participant + org + approved user scoping on all 4 RTDB nodes + `.validate` rules + emulator negative tests |
| **Storage (`storage.rules` & Dars URLs)** | **P0 Critical:** `getDownloadURL` tokens bypass auth/enrollment/unpublish/delete; `storage.rules` skips `is_published`/`is_deleted`, suspended membership check, and teacher ownership; delete leaks storage blobs | Tighten `storage.rules` + revoke/sign playback URLs via Cloud Function (`functions/`) + atomic Storage-before-Firestore delete |
| **Firestore (`firestore.rules`)** | **P0/P1:** Attendance `assistant_teacher` mismatch & 20-read batch cap; Live class co-teacher mismatch; Recording `teacher_id` mutability + `(!('is_published' in data))` draft exposure + `audio_lessons` missing enrollment gate | Surgical rules updates with **mandatory Firebase Emulator positive & negative tests**; never use `if true` |
| **Client Secrets & Keys** | Google Maps API key (`AIzaSy...`) hardcoded in `app.json` & `AndroidManifest.xml`; `frontend/.env` contains `EXPO_PUBLIC_AGORA_APP_CERTIFICATE` (dev env) | Restrict Android Maps SDK key by package + SHA-1; keep Places Web Service key strictly in Firebase Secret Manager (`GOOGLE_PLACES_API_KEY`) behind callable proxy; keep Agora secrets out of client builds |
| **External Leak in Sanad QR** | `sanadVerification.ts:31` sends serial IDs to `api.qrserver.com` | Generate QR code locally offline |

---

## 12. External API & Infrastructure Requirements (Approval Required)

1. **Google Places API (New) / Maps SDK (`WS 07`):** Requires GCP billing verification + enabled Places API + restricted Android SDK key + new Secret `GOOGLE_PLACES_API_KEY` in Firebase Secret Manager (`functions/src/config/secrets.ts`). *(Alternative: enhanced zero-cost OSM Overpass/Nominatim fix + `react-native-maps` MapView works immediately while Places API approval is pending.)*
2. **New npm Packages (`WS 02`, `WS 06`):** `react-native-view-shot` (mandatory for Share Studio PNG export & Certificate PNG export), optional `expo-print` (if client-side PDF print alongside server `pdfkit` PDF is wanted), optional `expo-media-library` (save to gallery), optional pure-JS QR matrix package (for offline Sanad QR), plus optional Arabic/Urdu `.ttf` fonts.
3. **New/Updated Firebase Indexes (`firestore.indexes.json`):** `attendance` (`organization_id`, `date desc`), `feedback` (`organization_id`, `created_at desc`), and any new `recordings` composite index (`organization_id`, `course_id`, `is_published`, `is_deleted`).
4. **New/Updated Cloud Functions (`functions/`):** `markCourseAttendanceBatch` (WS 12), `recordingMedia` signed/revoked access + cascade delete (WS 08), `searchNearbyMasjids` proxy (WS 07), `submitQuiz.ts` `certificate_verifications` write + threshold fix (WS 06), `generateCertificate.ts` PDF redesign (WS 06).

---

## 13. Dependencies, Protected Files & Blockers

- **Protected Files Conflict (Section 4C):**
  - `frontend/app/(tabs)/about.tsx` (WS 10 testimonials cannot be properly fixed/removed without touching `about.tsx` OR hiding via CSS/props — editing `about.tsx` cleanly requires explicit approval).
  - `frontend/app/quran.tsx` (WS 01 reading settings sync — avoidable by syncing `ThemeContext.readingPreferences` inside `quran-reader.tsx` unless user approves touching `quran.tsx`).
  - `frontend/constants/theme.ts` (WS 11 — keep untouched; drive dark/light & fontScale via `ThemeContext.tsx`).
  - `frontend/app/more/index.tsx` (WS 03 — already links to `/payment`, keep untouched unless `/payment-history` link is wanted).
- **Scholarly / Policy Decisions Needed:**
  - **WS 06:** Confirm official quiz pass percentage (`60%` matching certificate issuance vs `50%`).
  - **WS 09:** Confirm Hanafi Fiqh Mufti review policy on `>10d` Hayd / `>40d` Nifas reversion to `habit` vs Istihadha and `<15d` Tuhr Fasid rules before changing calculator math.
  - **WS 10:** Confirm whether `curated_1..3` should be completely removed, moved to an optional empty-state banner, or persisted in Firestore `/feedback` / org settings with admin restore capability.

---

## 14 & 15. Phased Implementation Plan & Testing Strategy

Recommended order (aligned with Section 5, adjusted only where dependencies dictate):

- **PHASE 1 – Critical Functional & Security Bugs (Highest Priority):**
  - **WS 12:** Fix Attendance `1-Tap Mark All` (`assistant_teacher` rule + course-scoped batch Cloud Function or bounded batching + `sabaqDiary.ts` fix) and Attendance Export (missing index + teacher-scoped export + CSV share fallback).
  - **WS 13:** Fix Live Class Messaging (`isLiveClassTeacherOrAdmin` co-teacher rule + student self-soft-delete payload + `organization_id` hydration + unread cap + single listener).
  - **WS 10:** Resolve 3 non-deletable curated testimonials in `about.tsx` (pending protected-file approval) + `feedback` index.
  - **WS 08:** Fix Dars Recording security (`storage.rules`, `firestore.rules`, delete Storage cleanup, signed/revoked playback URLs, local file safety & per-teacher `catalog_${uid}.json`, Purdah banner consistency).
  - **Tests:** Firebase Emulator tests (`firestore.rules`, `storage.rules`) with positive + negative cross-tenant/student/draft cases, Jest unit/integration tests, `tsc --noEmit`.
- **PHASE 2 – Core Experience & Realtime Security:**
  - **WS 05:** Secure `database.rules.json` + fix chat RTDB/Firestore reconciliation, unread counts, pagination scroll/limit, document tap download, voice note button, `subscribeDeduped` replay.
  - **WS 03:** Remove `StudentFeeDueCard` from Student Home + unify `/payment` & `/payment-history` calculations (`payment_domain == 'academic_fee'`, exact paise/INR formatting, 1-Tap fee match, due date).
  - **WS 04:** Redesign `PrayerTimesHeroCard` without background image + customizable themes + fix `usePrayerSchedule.ts` & `prayerAlarmService.ts` missing `asrFactor`/`shafaqType` & Makkah location fallback.
  - **WS 01:** Compact `quran-reader.tsx` player + route via `GlobalAudioContext` + audio mutual-exclusion coordinator + fix `GlobalAudioMiniPlayer` Android tab overlap & `positionMillis`/`qariId` resume.
  - **Tests:** RTDB/Firestore emulator tests, Jest suites (`dashboard.test.ts`, `phase3_redesign_verification.test.tsx`, new prayer/fee/chat tests), `tsc --noEmit`.
- **PHASE 3 – Academic Accuracy & Settings Truthfulness:**
  - **WS 06:** Fix `submitQuiz.ts` `certificate_verifications` + threshold alignment + `retryMistakes` + last-question timer; strip mock scores/signatures from `certificate.tsx`, `IslamicCertificateModal`, `AnnualResultSheetModal`, `certificateImageGenerator`, and server `generateCertificate.ts` PDF; offline QR; responsive overflow/RTL fixes.
  - **WS 09:** After Mufti/owner sign-off on Hanafi rules: fix `istihaza`, `nifasDays`, `MIN_TUHR_HOURS`, habit editor, custom date/time picker, DST-safe math, `SchedulableTriggerInputTypes.DATE`, SecureStore PIN gate, responsive grid.
  - **WS 11:** Audit-backed rebuild of `settings.tsx`: fix App Lock `'1234'` PIN bypass, remove/implement all 15 dead keys cleanly, wire Prayer/Azan/Notification/FontScale/DarkMode settings to real stores, add Reset to Defaults.
  - **Tests:** Expanded `taharatCalculator.test.ts` (leap year/DST/Tuhr/Nifas/Istihaza), certificate/quiz Jest & Functions tests, Settings persistence tests.
- **PHASE 4 – Sharing Studio & Location Services:**
  - **WS 02:** *(Requires `react-native-view-shot` approval)* Build `UniversalShareStudioModal` + templates + `logo_clean_transparent.png`/`mslb_logo.png` + text & high-res PNG export, wire across Quran, Hadith, Duas, Wisdom, Fatwa, Quiz, Courses, Certificates.
  - **WS 07:** Fix Overpass empty short-circuit + broad tags + `MapView` (`react-native-maps`) + real location error state; *(if Places API billing approved)* deploy `searchNearbyMasjids` Cloud Function proxy with Secret Manager & geo-cell cache.
- **PHASE 5 – Integrated Regression, Device & Release Readiness:**
  - Full `tsc --noEmit`, Jest suite, Functions tests, Backend `pytest`, Firebase Emulator security suite, responsive/RTL verification, and **physical Android verification across all 3 connected device form factors (`V2321`, `V2140`, `RMX3762`)**.

*(Testing Classification Policy per Section 6: All findings in this Phase 0 document were verified via **static code review** of current `release-candidate` @ `e7b534c`. No automated suites, emulator runs, or production mutations were triggered during Phase 0 itself.)*

---

## 16. Risks & Rollback Plan

- **Security-Rule Regression Risk:** Changing `firestore.rules`, `storage.rules`, or `database.rules.json` can break legacy client builds (`versionCode <= 53`). **Mitigation:** Test every rule change against the Firebase Emulator Suite (`npm test` + negative tests) AND keep backward-compatible support for `mslb-main` default users during transition; deploy rules independently only on explicit approval.
- **Audio Coordination Regression Risk:** Migrating `quran-reader.tsx` into `GlobalAudioContext` touches Quran Hifz loops & Tafsir audio behavior. **Rollback:** Keep changes isolated to small branch commits per phase so any single workstream can be `git revert`-ed cleanly without affecting unrelated modules.
- **Fiqh Ruling Risk (WS 09):** Changing Hayd/Nifas/Tuhr thresholds without scholarly confirmation risks religious inaccuracy. **Mitigation:** Document and confirm edge cases before changing calculation branches.
- **Protected-File Conflict Risk:** `about.tsx`, `quran.tsx`, `theme.ts`, `more/index.tsx` are preserved untouched until explicit user approval.

---

## 17. Items Requiring Explicit Owner Approval Before Phase 1

1. **Approve Phase 1 Start:** Confirm proceeding with Phase 1 (WS 12, WS 13, WS 10, WS 08) locally + emulator tests (no production deploy/push until reviewed).
2. **Protected File Permission (WS 10):** Approve editing protected file `frontend/app/(tabs)/about.tsx` to remove/make deletable `curated_1`, `curated_2`, `curated_3` (or confirm desired handling: remove completely vs persist dismissal vs move to editable Firestore feedback with backup).
3. **WS 06 Quiz Pass Threshold:** Confirm single authoritative pass mark (`60%` everywhere vs `50%`).
4. **WS 09 Hanafi Fiqh Edge Cases:** Confirm desired handling when bleeding exceeds 10d Hayd / 40d Nifas (revert to user's `habit` `adah` vs Istihadha) and `<15d` Tuhr validation.
5. **Dependencies & External APIs (for Phases 2–4):**
   - Approve installing `react-native-view-shot` (and optionally `expo-print` / `expo-media-library` + offline QR package + Arabic/Urdu font `.ttf` assets) for WS 02 & WS 06.
   - Approve whether to use zero-cost **OSM Overpass/Nominatim fixes + `react-native-maps`** only OR enable **Google Places API (New)** behind a Firebase Secret Manager Cloud Function proxy for WS 07 (plus rotating/restricting the Maps key in `app.json` / `AndroidManifest.xml`).
   - Confirm updating `phase3_redesign_verification.test.tsx` (WS 03 card removal) and `dashboard.test.ts` (WS 04 background artwork removal) cleanly when those phases run.
