import fs from 'fs';
import path from 'path';
import { claimAudioFocus, releaseAudioFocus } from './audioCoordinator';
import { mergeServerAndLocal, dedupeMessages } from './chatReconciliation';
import { isDonationPayment, normalizePaymentAmountInr, formatMonthlyDueDateLabel } from './paymentAmount';
import { formatNextPrayerCountdownUrdu } from './hijriFormat';
import { PRAYER_HERO_THEMES } from './prayerStorage';

describe('Phase 2 Core Experience Verification (WS01, WS03, WS04, WS05)', () => {
  describe('WS05 — Messaging Reconciliation, Outbox, RTDB & UI Controls', () => {
    it('preserves monotonic read_by, deleted_for_everyone, and higher delivery status across RTDB + Firestore merge', () => {
      const firestoreCopy = {
        id: 'm1',
        client_id: 'c1',
        text: 'Assalamu Alaikum',
        status: 'sent',
        read_by: ['u1'],
        deleted_for: [],
        deleted_for_everyone: false,
        reactions: { u2: '🤲' },
        created_at_ms: 1700000000000,
      };
      const rtdbStaleOrNewer = {
        id: 'm1',
        client_id: 'c1',
        text: 'Assalamu Alaikum',
        status: 'seen',
        read_by: ['u1', 'u2'],
        deleted_for: ['u3'],
        deleted_for_everyone: false,
        reactions: {},
        created_at_ms: 1700000000000,
      };
      const merged = dedupeMessages(mergeServerAndLocal([rtdbStaleOrNewer], [firestoreCopy]));
      expect(merged).toHaveLength(1);
      expect(merged[0].status).toBe('seen');
      expect(merged[0].read_by).toEqual(['u1', 'u2']);
      expect(merged[0].deleted_for).toEqual(['u3']);
      expect(merged[0].reactions).toEqual({ u2: '🤲' });
    });

    it('preserves deleted_for_everyone even if stale snapshot still has original text', () => {
      const deletedCopy = {
        id: 'm2',
        deleted_for_everyone: true,
        is_deleted: true,
        text: '🚫 This message was deleted',
        created_at_ms: 1700000001000,
      };
      const staleCopy = {
        id: 'm2',
        deleted_for_everyone: false,
        is_deleted: false,
        text: 'Old text',
        media_url: 'https://example.com/file.pdf',
        created_at_ms: 1700000001000,
      };
      const merged = mergeServerAndLocal([staleCopy], [deletedCopy]);
      expect(merged[0].deleted_for_everyone).toBe(true);
      expect(merged[0].media_url).toBeUndefined();
      expect(merged[0].text).toBe('🚫 This message was deleted');
    });

    it('wires voice recording mic, clickable document attachment, bounded RTDB listener, and stops scroll hijack on loadMore', () => {
      const chatDetailSrc = fs.readFileSync(path.resolve(__dirname, '../app/chat/[id].tsx'), 'utf8');
      const chatsListSrc = fs.readFileSync(path.resolve(__dirname, '../app/(tabs)/chats.tsx'), 'utf8');
      const rtdbSrc = fs.readFileSync(path.resolve(__dirname, './realtimeChatService.ts'), 'utf8');
      const queryPerfSrc = fs.readFileSync(path.resolve(__dirname, './queryPerformance.ts'), 'utf8');

      expect(chatDetailSrc).toContain('startVoiceRecording');
      expect(chatDetailSrc).toContain('accessibilityLabel="Record voice note"');
      expect(chatDetailSrc).toContain('openDocumentAttachment');
      expect(chatDetailSrc).toContain('markRealtimeMessagesSeen');
      expect(chatDetailSrc).toContain('deleteRealtimeMessageForMe');
      expect(chatDetailSrc).toContain('unsendRealtimeMessageForEveryone');
      expect(chatDetailSrc).toContain('toggleRealtimeMessageReaction');
      expect(chatDetailSrc).toContain('lastTopMsgIdRef');
      expect(rtdbSrc).toContain('limitToLast(');
      expect(queryPerfSrc).toContain('existing.latestSnap');
      expect(queryPerfSrc).toContain('errorCallbacks');
      expect(chatsListSrc).toContain("isSeenByRecipients ? 'checkmark-done' : 'checkmark'");
      expect(chatsListSrc).not.toContain('name="checkmark-done"\n                          size={14}\n                          color={COLORS.primary}');
    });
  });

  describe('WS03 — Student Fees Normalization & Completed Receipts', () => {
    it('normalizes paise and large INR amounts without corrupting ₹15,000 donations or ₹50 fees', () => {
      expect(normalizePaymentAmountInr({ amount: 50000, amount_unit: 'paise' })).toBe(500);
      expect(normalizePaymentAmountInr({ amount: 15000, amount_unit: 'inr' })).toBe(15000);
      expect(normalizePaymentAmountInr({ amount: 5000, amount_rupees: 50 })).toBe(50);
      expect(normalizePaymentAmountInr({ amount: 50000, provider: 'razorpay' })).toBe(500);
      expect(isDonationPayment({ payment_domain: 'donation' })).toBe(true);
      expect(isDonationPayment({ payment_type: 'zakat' })).toBe(true);
      expect(isDonationPayment({ payment_domain: 'academic_fee' })).toBe(false);
      expect(formatMonthlyDueDateLabel(new Date(2026, 2, 1))).toContain('2026');
      expect(formatMonthlyDueDateLabel(new Date(2026, 2, 1), 15)).toContain('15');
      expect(formatMonthlyDueDateLabel(new Date(2026, 2, 1), 99)).toContain('5');
    });

    it('supports completed status receipts in payment-history.tsx', () => {
      const historySrc = fs.readFileSync(path.resolve(__dirname, '../app/payment-history.tsx'), 'utf8');
      expect(historySrc).toContain("completed: { bg: '#DCFCE7', text: '#166534', label: 'Completed' }");
      expect(historySrc).toContain("['succeeded', 'approved', 'verified', 'completed']");
    });
  });

  describe('WS04 — Prayer Times Hero Redesign, Asr/Shafaq & Accurate Countdown', () => {
    it('removes prayer_mosque_art.jpg from PrayerTimesHeroCard and supports all 10 official themes', () => {
      const heroSrc = fs.readFileSync(path.resolve(__dirname, '../components/dashboard/PrayerTimesHeroCard.tsx'), 'utf8');
      expect(heroSrc).not.toContain('prayer_mosque_art');
      expect(Object.keys(PRAYER_HERO_THEMES)).toEqual([
        'emerald',
        'ivory',
        'sapphire',
        'olive',
        'obsidian',
        'teal',
        'sand',
        'burgundy',
        'slate',
        'pearl',
      ]);
    });

    it('forwards asrFactor & shafaqType in both usePrayerSchedule and prayerAlarmService', () => {
      const hookSrc = fs.readFileSync(path.resolve(__dirname, '../hooks/usePrayerSchedule.ts'), 'utf8');
      const alarmSrc = fs.readFileSync(path.resolve(__dirname, './prayerAlarmService.ts'), 'utf8');
      const prayerSrc = fs.readFileSync(path.resolve(__dirname, './prayerTimes.ts'), 'utf8');
      expect(hookSrc).toContain('resolvePrayerCalculationSettings(prayerSettings)');
      expect(alarmSrc).toContain('resolvePrayerCalculationSettings(settings)');
      expect(prayerSrc).toContain('settings.asrFactor');
      expect(prayerSrc).toContain('settings.shafaqType');
    });

    it('renders sub-5m seconds countdown accurately without rounding drift', () => {
      const now = new Date(2026, 0, 1, 12, 0, 0);
      const twoMinTenSec = new Date(2026, 0, 1, 12, 2, 10);
      const tenMinThirty = new Date(2026, 0, 1, 12, 10, 30);
      expect(formatNextPrayerCountdownUrdu('Zuhr', twoMinTenSec, now)).toContain('2 منٹ 10 سیکنڈ');
      expect(formatNextPrayerCountdownUrdu('Asr', tenMinThirty, now)).toContain('10 منٹ');
    });
  });

  describe('WS01 — Quran Audio Coordinator, Compact Player & MiniPlayer Positioning', () => {
    it('stops conflicting audio sources when another source claims audio focus', async () => {
      const stopGlobal = jest.fn(async () => {});
      const stopQuran = jest.fn(async () => {});
      await claimAudioFocus('global', stopGlobal);
      await claimAudioFocus('quran_reader', stopQuran);
      expect(stopGlobal).toHaveBeenCalledTimes(1);
      expect(stopQuran).not.toHaveBeenCalled();

      const stopAzaan = jest.fn(async () => {});
      await claimAudioFocus('azaan', stopAzaan);
      expect(stopQuran).toHaveBeenCalledTimes(1);
      releaseAudioFocus('azaan');
    });

    it('implements compact 2-tier floating player, full-surah support, and overlap-safe GlobalAudioMiniPlayer', () => {
      const quranReaderSrc = fs.readFileSync(path.resolve(__dirname, '../app/quran-reader.tsx'), 'utf8');
      const miniPlayerSrc = fs.readFileSync(path.resolve(__dirname, '../components/audio/GlobalAudioMiniPlayer.tsx'), 'utf8');
      expect(quranReaderSrc).toContain('playingAyatNum !== null || isFullSurahPlaying || audioLoading');
      expect(quranReaderSrc).toContain('playGlobalTrack');
      expect(quranReaderSrc).toContain('shouldDuckAndroid: true');
      expect(miniPlayerSrc).toContain('isLiveBannerActive');
      expect(miniPlayerSrc).toContain("pathname?.startsWith('/quran-reader')");
    });
  });
});
