# SUFFAH – Phase 3 Implementation Report (WS06, WS09, WS11)

**Branch:** `remediation/master-quality`  
**Scope:** Workstream 06 (Certificates, Quiz Results, Offline QR & Annual Academic Sheet), Workstream 09 (Taharat & Purity Tracker), Workstream 11 (Settings Center & App Lock Hardening)  

---

## 1. Workstream 06 – Certificates, Quizzes & Offline QR

### Implemented Changes
1. **Offline ISO-18004 QR Code Generator (`frontend/lib/qrGenerator.ts`)**
   - Built an offline Byte-mode QR code generator (versions 1–6) producing crisp SVG markup (`generateQrSvg`) and UTF-8 SVG data URIs (`generateQrSvgDataUri`), completely eliminating external `api.qrserver.com` network calls.
   - Wired `generateQrSvgDataUri` into [sanadVerification.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/sanadVerification.ts) (`getSanadQrCodeUrl`) and [payment.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/payment.tsx) (UPI QR display).

2. **Offscreen High-Resolution PNG Export (`frontend/lib/canvasPngExport.ts`, `frontend/components/OffscreenPngRasterizer.tsx`)**
   - Added WebView HTML Canvas SVG-to-PNG rasterization (`buildSvgRasterizerHtml`, `OffscreenPngRasterizer`) and native cache-directory sharing via `expo-file-system` + `expo-sharing` (`sharePngBase64File`).
   - Wired into [IslamicCertificateModal.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/components/IslamicCertificateModal.tsx) and [certificateImageGenerator.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/certificateImageGenerator.ts).

3. **Unified 60% Passing Threshold & Verification Ledger**
   - Unified passing grade threshold to `60%` (`QUIZ_PASS_THRESHOLD_PERCENT = 60` in [quizCertificate.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/quizCertificate.ts) and [submitQuiz.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/src/quiz/submitQuiz.ts)).
   - Updated [submitQuiz.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/src/quiz/submitQuiz.ts) to persist public verification records in `certificate_verifications/${certificateId}` on passing quizzes (`>= 60%`).
   - Fixed [quiz.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/(tabs)/quiz.tsx) `retryMistakes` mode to grade locally against `practiceAnswerKeyRef` without overwriting official attempts via `submitQuiz`, fixed last-question timer expiry auto-submit, and aligned passing indicator copy to `60%`.

4. **Removal of Signature Lines & Hardcoded Fake Academic Data**
   - Removed all signature lines and manual titles (`Academic Directorate`, `Head of Academic Examinations`) from [certificateImageGenerator.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/certificateImageGenerator.ts), [IslamicCertificateModal.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/components/IslamicCertificateModal.tsx), [AnnualResultSheetModal.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/components/AnnualResultSheetModal.tsx), and [generateCertificate.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/src/certificates/generateCertificate.ts).
   - Removed synthetic defaults (`Fatima Bint Abdullah`, `MSLB-2025-882`, `item.total || 10`, `annualResultData?.percentage || 100`) and hydrated [certificate.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/(tabs)/certificate.tsx) + [AnnualResultSheetModal.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/components/AnnualResultSheetModal.tsx) from genuine `quiz_results` records.

---

## 2. Workstream 09 – Taharat & Purity Tracker

### Implemented Changes
1. **Calculation & Edge-Case Fixes ([taharatCalculator.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/taharatCalculator.ts))**
   - Prevented `NaN` propagation on invalid date strings (`calculateHoursBetween`, `getCurrentPurityStatus`).
   - Used DST-safe UTC calendar math for cycle day counts.
   - Separated Nifas expected Ghusl forecast (`habit.nifasDays || 40`) from Haiz habit days and omitted misleading expected Ghusl forecast dates when an active entry is explicitly `istihaza`.
   - Documented untouched Hanafi Fiqh boundaries for Mufti / scholar sign-off in [SUFFAH_TAHARAT_SCHOLARLY_REVIEW_REQUIRED.md](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/SUFFAH_TAHARAT_SCHOLARLY_REVIEW_REQUIRED.md).

2. **Privacy PIN Hashing & Notification Fixes ([taharatStorage.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/taharatStorage.ts), [taharatNotifications.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/taharatNotifications.ts))**
   - Upgraded Taharat privacy PIN persistence (`TAHARAT_PIN_STORAGE_KEY`) to salted SHA-256 (`sha256:...`) via `crypto-js/sha256` with seamless upgrade of any legacy plaintext PIN on verification.
   - Configured Android notification channel `taharat_reminders` and `SchedulableTriggerInputTypes.DATE` with invalid-date guards.

3. **Tracker UI & Data Safety ([taharat-tracker.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/taharat-tracker.tsx))**
   - Wired habit configuration (`saveTaharatHabit`), privacy PIN lock gate modal (`verifyTaharatPin`), and PIN update (`setTaharatPin`).
   - Added custom `YYYY-MM-DD HH:mm` start & optional end date inputs inside `KeyboardAvoidingView`/`ScrollView` modals.
   - Restored `handleEndCycle` using `endActiveCycle(activeCycle.id, ...)` + `cancelGhuslReminder()`, cancelled active Ghusl reminders on cycle deletion, blocked Qadha `+1` increments when `qadhaTotal <= 0`, and made the 5-prayer checklist responsive.

---

## 3. Workstream 11 – Settings Center & App Lock Security

### Implemented Changes
1. **App Lock PIN Security ([appLock.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/appLock.ts))**
   - Hashed App Lock PINs with salted SHA-256 (`sha256:...` stored in `@mslb_app_lock_pin`), automatically migrating legacy plaintext PINs upon successful `verifyAppPin`.

2. **Settings Center Wiring ([settings.tsx](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/app/settings.tsx))**
   - Removed the hardcoded `'1234'` PIN state and disconnected `settings_app_pin` / `settings_app_lock_enabled` keys; wired disable (`enter`) and change (`verify_change`) PIN flows directly to `verifyAppPin` with `isLockedOut()` / `getRemainingLockoutSeconds()` lockout enforcement.
   - Connected Prayer Calculation Method and Madhab (`Hanafi` 2x / `Shafi` 1x) directly to [prayerStorage.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/prayerStorage.ts) (`savePrayerSettings`), Azan Sound to [azaanAudioService.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/azaanAudioService.ts) (`saveAzaanPreferences`), and Prayer Notifications to [prayerAlarmService.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/prayerAlarmService.ts) (`savePrayerAlarmsConfig` + `scheduleOfflinePrayerAlarms`).
   - Added the missing `Attendance Alerts` channel toggle and synced `notifSound`, `notifVibration`, and `notifQuiet` with [notificationCenter.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/notificationCenter.ts) (`updateNotificationPreferences`) and [scheduledDailyNotifications.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/lib/scheduledDailyNotifications.ts).
   - Wired `Large Text Mode` to `setFontSizeScale`, applied `useTheme().colors` across sections and modals for dark mode compatibility, removed unbacked placeholder switches, connected cache clearing (both user & admin) to `clearAppCacheDirectory()`, and added **Reset All Preferences to Default**.
