# SUFFAH – Phase 2 Implementation Report (Core Experience & Realtime Systems)

**Branch:** `remediation/master-quality`  
**Scope:** Workstream 05 (Complete User Messaging), Workstream 03 (Student Fees Cleanup), Workstream 04 (Prayer Times Redesign), and Workstream 01 (Quran Audio Player Compact Redesign).  
**Production Safety:** Zero GitHub push, zero Firebase deployment, zero production data mutation.

---

## 1. Workstream 05 – User Messaging & Realtime Synchronization

- **RTDB Rules ([`database.rules.json`](database.rules.json)):**
  - Enabled participant-scoped child writes (`read_by/$uid`, `status` delivered/seen, `deleted_for/$uid`, `reactions/$uid`) validated against `chat_access/$chatId/participants/$uid === true`.
  - Updated `$messageId` `.validate` rule so `sender_id` remains immutable after creation while allowing authorized participants to update their own `read_by`, `deleted_for`, and `reactions` sub-nodes.
- **Query Deduping ([`frontend/lib/queryPerformance.ts`](frontend/lib/queryPerformance.ts)):**
  - Cached `latestSnap` per subscription key for immediate replay to subsequent subscribers and broadcast errors across all `errorCallbacks`.
- **Realtime Service & Reconciliation ([`frontend/lib/realtimeChatService.ts`](frontend/lib/realtimeChatService.ts), [`frontend/lib/chatReconciliation.ts`](frontend/lib/chatReconciliation.ts), [`frontend/lib/chatReliability.ts`](frontend/lib/chatReliability.ts)):**
  - Bounded `subscribeToRealtimeMessages` via `orderByChild('created_at')` + `limitToLast(50)`.
  - Added `markRealtimeMessagesSeen`, `deleteRealtimeMessageForMe`, `unsendRealtimeMessageForEveryone`, and `toggleRealtimeMessageReaction`.
  - Upgraded `mergeServerAndLocal` with monotonic merging of `read_by`, `deleted_for`, `deleted_for_everyone`/`is_deleted`, status precedence, and reactions so Firestore and RTDB streams never overwrite newer state.
  - Extended `QueueItem` with `organization_id`, `reply_to`, `reply_snippet`, and `mime_type`.
- **Chat Thread & Chat List ([`frontend/app/chat/[id].tsx`](frontend/app/chat/[id].tsx), [`frontend/app/(tabs)/chats.tsx`](frontend/app/(tabs)/chats.tsx)):**
  - Synced seen receipts (`status: 'seen'`, `read_by`), `deleteForMe`, `unsendForEveryone` (clearing `media_url`/`media_name`), and reactions to both Firestore and RTDB.
  - Added microphone record button and active recording bar (`0:XX / 0:30`, cancel, send) to composer.
  - Made document attachment cards pressable (`openDocumentAttachment` via `Linking.openURL`).
  - Fixed `flushOutbox` metadata (`organization_id`, parent `chats/{id}` unread/last_message updates) and deferred `completeItem` until Firestore archival completes.
  - Replaced `[messages.length]` `scrollToOffset(0)` with `lastTopMsgIdRef` comparison so `loadMore` pagination preserves scroll position.
  - Replaced hardcoded primary double-check ticks on `chats.tsx` with actual participant `unread_counts`-based delivery/seen state and added local broadcast read tracking (`AsyncStorage`) so non-admins clear broadcast badges upon viewing.

---

## 2. Workstream 03 – Student Fees Cleanup & Payment Accuracy

- Created [`frontend/lib/paymentAmount.ts`](frontend/lib/paymentAmount.ts) with `isDonationPayment`, `normalizePaymentAmountInr`, and `formatMonthlyDueDateLabel`.
- Removed `<StudentFeeDueCard />` from [`frontend/app/(tabs)/index.tsx`](frontend/app/(tabs)/index.tsx) and moved its placement inside [`frontend/app/payment.tsx`](frontend/app/payment.tsx) (`step === 1 && activeDomain === "academic_fee"`).
- Fixed [`frontend/components/dashboard/StudentFeeDueCard.tsx`](frontend/components/dashboard/StudentFeeDueCard.tsx) so donations no longer falsely mark academic monthly fees as paid, and added explicit due-date display (`formatMonthlyDueDateLabel`).
- Updated [`frontend/app/payment.tsx`](frontend/app/payment.tsx) so the 1-Tap Monthly Fee card passes `monthlyFeeVal` consistently (instead of unintended `currentTotalAmount`), writes explicit `amount_unit: "paise"` + `amount_rupees`, and uses `normalizePaymentAmountInr` & `isDonationPayment`.
- Updated [`frontend/app/payment-history.tsx`](frontend/app/payment-history.tsx) to include `'completed'` status colors/receipts/totals and replace `amount > 10000` division heuristics with `normalizePaymentAmountInr`.

---

## 3. Workstream 04 – Prayer Times Redesign & Accuracy

- Updated [`frontend/lib/prayerStorage.ts`](frontend/lib/prayerStorage.ts) with 4 customizable card themes (`PRAYER_HERO_THEMES`: `emerald`, `ivory`, `sapphire`, `olive`), persisted via `heroTheme` and `savePrayerHeroTheme`.
- Redesigned [`frontend/components/dashboard/PrayerTimesHeroCard.tsx`](frontend/components/dashboard/PrayerTimesHeroCard.tsx) & [`frontend/components/dashboard/LivePrayerSection.tsx`](frontend/components/dashboard/LivePrayerSection.tsx) to remove `prayer_mosque_art.jpg` from the card, render clean architectural surface themes with an inline palette selector, and avoid showing default Makkah times as local when `isLocationUnavailable` is true.
- Updated [`frontend/hooks/usePrayerSchedule.ts`](frontend/hooks/usePrayerSchedule.ts) and [`frontend/lib/prayerAlarmService.ts`](frontend/lib/prayerAlarmService.ts) to forward both `asrFactor` and `shafaqType` into prayer time calculations.
- Fixed [`frontend/lib/hijriFormat.ts`](frontend/lib/hijriFormat.ts) (`formatNextPrayerCountdownUrdu`) to use floored time calculations with seconds under 5 minutes instead of rounded minutes.
- Added Card Surface Theme switcher inside [`frontend/app/prayer-times.tsx`](frontend/app/prayer-times.tsx).

---

## 4. Workstream 01 – Quran Audio Player Compact Redesign

- Created [`frontend/lib/audioCoordinator.ts`](frontend/lib/audioCoordinator.ts) (`claimAudioFocus`, `releaseAudioFocus`) and wired mutual exclusion across [`frontend/context/GlobalAudioContext.tsx`](frontend/context/GlobalAudioContext.tsx), [`frontend/app/quran-reader.tsx`](frontend/app/quran-reader.tsx), [`frontend/lib/azaanAudioService.ts`](frontend/lib/azaanAudioService.ts), [`frontend/app/recordings.tsx`](frontend/app/recordings.tsx), and [`frontend/app/course/[id].tsx`](frontend/app/course/[id].tsx).
- Added `initialPositionMs` support to `GlobalAudioContext.playTrack` and persisted `qariId` + `isFullSurah` in [`frontend/lib/quranStorage.ts`](frontend/lib/quranStorage.ts).
- Redesigned the in-reader floating audio player in [`frontend/app/quran-reader.tsx`](frontend/app/quran-reader.tsx) into a compact 2-tier layout (no horizontal overflow/clipping), enabled player controls during full-surah playback without ayah timings, fixed resume position & Qari restoration, added Android ducking/speaker flags to `playFullSurahAudio`, synced `ThemeContext.readingPreferences`, and handed off playing audio to `GlobalAudioContext` on navigation away.
- Updated [`frontend/components/audio/GlobalAudioMiniPlayer.tsx`](frontend/components/audio/GlobalAudioMiniPlayer.tsx) for compact height, >=44dp hitSlop controls, and dynamic tab-bar & `LiveClassFloatingBanner` clearance.
