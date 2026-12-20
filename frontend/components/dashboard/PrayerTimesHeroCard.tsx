import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  I18nManager,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SHADOWS, SPACING } from '@/constants/theme';
import { PrayerTime } from '@/lib/prayerTimes';
import { PRAYER_HERO_THEMES, type PrayerHeroThemeId } from '@/lib/prayerStorage';
import { useLanguage } from '@/context/LanguageContext';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';
import {
  computeRemainingMs,
  formatCountdownHms,
  INITIAL_LIVE_TIMER_STATE,
  loadLivePrayerTimerState,
  pauseLivePrayerTimer,
  resumeLivePrayerTimer,
  startLivePrayerTimer,
  stopLivePrayerTimer,
  type LivePrayerTimerState,
} from '@/lib/livePrayerTimerService';
import { triggerLightHaptic } from '@/lib/motion';

interface PrayerTimesHeroCardProps {
  city?: string;
  state?: string;
  isLocationUnavailable?: boolean;
  currentPrayer: PrayerTime | null;
  nextPrayer: PrayerTime | null;
  progressRatio: number;
  urduCountdown?: string;
  prayers?: PrayerTime[];
  now: Date;
  formatTime: (d: Date) => string;
  themeId?: PrayerHeroThemeId;
  onSelectTheme?: (themeId: PrayerHeroThemeId) => void;
  noHorizontalMargin?: boolean;
}

export function PrayerTimesHeroCard({
  city,
  state,
  isLocationUnavailable,
  currentPrayer,
  nextPrayer,
  progressRatio,
  urduCountdown,
  prayers = [],
  now,
  formatTime,
  themeId = 'emerald',
  onSelectTheme,
  noHorizontalMargin,
}: PrayerTimesHeroCardProps) {
  const router = useRouter();
  const { t, isRTL, isNastaliq } = useLanguage();
  const { width, fontScale } = useWindowDimensions();
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [liveTimer, setLiveTimer] = useState<LivePrayerTimerState>(INITIAL_LIVE_TIMER_STATE);
  const theme = PRAYER_HERO_THEMES[themeId] || PRAYER_HERO_THEMES.emerald;
  const isLightTheme = theme.id === 'ivory';
  const rtlActive = isRTL || Boolean(I18nManager?.isRTL);
  const forwardChevron = rtlActive ? 'chevron-back' : 'chevron-forward';
  const isNarrow = width < 390 || fontScale >= 1.2;

  const refreshTimerState = useCallback(async () => {
    const loaded = await loadLivePrayerTimerState(Date.now());
    setLiveTimer(loaded);
  }, []);

  useEffect(() => {
    void refreshTimerState();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshTimerState();
      }
    });
    return () => {
      sub.remove();
    };
  }, [refreshTimerState]);

  const activeRemainingMs = computeRemainingMs(liveTimer, now.getTime());

  useEffect(() => {
    if (liveTimer.status === 'running' && activeRemainingMs <= 0) {
      void stopLivePrayerTimer().then(setLiveTimer);
    }
  }, [activeRemainingMs, liveTimer.status]);

  const nextPrayerLabel = nextPrayer ? (nextPrayer.name === 'Zuhr' ? 'Dhuhr' : nextPrayer.name) : '';
  const currentPrayerLabel = currentPrayer
    ? currentPrayer.name === 'Zuhr'
      ? 'Dhuhr'
      : currentPrayer.name
    : '';
  const nextCountdownMs = nextPrayer ? Math.max(0, nextPrayer.time.getTime() - now.getTime()) : 0;

  const handleStartLiveTimer = async () => {
    if (!nextPrayer) return;
    triggerLightHaptic();
    const res = await startLivePrayerTimer(nextPrayerLabel, nextPrayer.time.getTime());
    if (!res.ok) {
      if (res.reason === 'permission_denied') {
        Alert.alert(
          'Notification Permission Needed',
          'Allow notifications in device settings to keep the prayer countdown visible outside the app.'
        );
      }
      return;
    }
    setLiveTimer(res.state);
  };

  const handlePauseOrResume = async () => {
    triggerLightHaptic();
    const updated =
      liveTimer.status === 'running'
        ? await pauseLivePrayerTimer()
        : await resumeLivePrayerTimer();
    setLiveTimer(updated);
  };

  const handleStopLiveTimer = async () => {
    triggerLightHaptic();
    const cleared = await stopLivePrayerTimer();
    setLiveTimer(cleared);
  };

  // 5 Daily Fard Prayers
  const fardPrayerNames = ['Fajr', 'Zuhr', 'Asr', 'Maghrib', 'Isha'];
  const dailyPrayers = fardPrayerNames.map((name) => {
    const match = prayers.find((p) => p.name === name);
    return {
      name,
      time: match?.time,
      isCurrent: currentPrayer?.name === name,
      isNext: nextPrayer?.name === name,
      isPast: match?.time
        ? match.time.getTime() < now.getTime() && currentPrayer?.name !== name
        : false,
    };
  });

  const locationDisplay = city
    ? `${city}${state && state !== 'Permission needed' ? `, ${state}` : ''}`
    : 'Location Setting';
  const highContrastAccent = isLightTheme ? theme.accent : '#FDE68A';

  return (
    <View
      style={[
        styles.cardContainer,
        noHorizontalMargin && { marginHorizontal: 0, marginTop: 0 },
        { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
      ]}
    >
      <View style={[styles.topAccentBar, { backgroundColor: theme.accent }]} />

      <View style={styles.contentWrap}>
        {/* Header Row: City + Compact Actions */}
        <View style={styles.headerRow}>
          <View style={styles.locationCol}>
            <View style={styles.titleRow}>
              <Ionicons name="time" size={14} color={theme.accent} />
              <Text style={[styles.cardTitle, { color: theme.accent }]} numberOfLines={1}>
                {t('home.prayerTimes', 'PRAYER TIMES').toUpperCase()}
              </Text>
            </View>

            {isLocationUnavailable ? (
              <TouchableOpacity
                style={[
                  styles.locationPromptBadge,
                  { backgroundColor: theme.pillBg, borderColor: theme.borderColor },
                ]}
                onPress={() => router.push('/prayer-times')}
                accessibilityRole="button"
                accessibilityLabel="Enable Location or Select City"
                activeOpacity={0.8}
              >
                <Ionicons name="location" size={12} color={theme.accent} />
                <Text style={[styles.locationPromptText, { color: theme.accent }]}>
                  Select City • Enable
                </Text>
              </TouchableOpacity>
            ) : (
              <Text style={[styles.locationText, { color: theme.textMuted }]} numberOfLines={1}>
                {locationDisplay}
              </Text>
            )}
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[
                styles.iconPillBtn,
                { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
              ]}
              onPress={() => setShowThemePicker((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel="Customize Prayer Card Theme"
              accessibilityState={{ expanded: showThemePicker }}
              activeOpacity={0.8}
            >
              <Ionicons name="color-palette-outline" size={16} color={theme.accent} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.iconPillBtn,
                { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
              ]}
              onPress={() => router.push('/azaan-audio' as any)}
              accessibilityRole="button"
              accessibilityLabel="Azaan Audio & Notifications"
              activeOpacity={0.8}
            >
              <Ionicons name="notifications-outline" size={16} color={theme.accent} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.viewAllBtn,
                { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
              ]}
              onPress={() => router.push('/prayer-times')}
              accessibilityRole="button"
              accessibilityLabel="View All Prayer Times and Compass"
              activeOpacity={0.8}
            >
              <Text style={[styles.viewAllText, { color: theme.accent }]}>Times</Text>
              <Ionicons name={forwardChevron} size={14} color={theme.accent} />
            </TouchableOpacity>
          </View>
        </View>

        {showThemePicker && (
          <View
            style={[
              styles.themePickerRow,
              { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
            ]}
          >
            {(Object.keys(PRAYER_HERO_THEMES) as PrayerHeroThemeId[]).map((tid) => {
              const cfg = PRAYER_HERO_THEMES[tid];
              const selected = theme.id === tid;
              return (
                <TouchableOpacity
                  key={tid}
                  style={[
                    styles.themeChip,
                    selected && { backgroundColor: theme.activeBg, borderColor: theme.accent },
                  ]}
                  onPress={() => {
                    onSelectTheme?.(tid);
                    setShowThemePicker(false);
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${cfg.label || tid} prayer card theme`}
                  accessibilityState={{ selected }}
                >
                  <View
                    style={[
                      styles.themeSwatch,
                      { backgroundColor: cfg.cardBg, borderColor: cfg.accent },
                    ]}
                  />
                  <Text
                    style={[styles.themeChipLabel, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {cfg.label.split(' ')[1] || cfg.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Next-Prayer Prominent Hero Focus */}
        {!isLocationUnavailable && currentPrayer && nextPrayer ? (
          <>
            <View
              style={[
                styles.nextHeroPanel,
                { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
              ]}
            >
              <View style={styles.nextHeroTopRow}>
                <View style={styles.nextHeroMain}>
                  <Text style={[styles.nextEyebrow, { color: highContrastAccent }]}>
                    {t('home.nextPrayer', 'Next Prayer').toUpperCase()}
                  </Text>
                  <View style={styles.nextTitleLine}>
                    <Text style={[styles.nextName, { color: theme.textPrimary }]} numberOfLines={1}>
                      {nextPrayerLabel}
                    </Text>
                    <Text
                      style={[
                        styles.nextTime,
                        { color: highContrastAccent },
                      ]}
                      numberOfLines={1}
                    >
                      {formatTime(nextPrayer.time)}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={[
                    styles.countdownPill,
                    { backgroundColor: theme.pillBg, borderColor: theme.borderColor },
                  ]}
                  onPress={() => router.push('/prayer-times')}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`Next prayer ${nextPrayerLabel} in ${formatCountdownHms(nextCountdownMs)}`}
                >
                  <Ionicons name="hourglass-outline" size={14} color={highContrastAccent} />
                  <Text
                    style={[styles.countdownPillText, { color: highContrastAccent }]}
                    numberOfLines={1}
                  >
                    {formatCountdownHms(nextCountdownMs)}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.currentMetaRow}>
                <Text style={[styles.currentMetaText, { color: theme.textMuted }]} numberOfLines={1}>
                  {`${t('home.currentPrayer', 'Current')}: ${currentPrayerLabel} (${formatTime(currentPrayer.time)})`}
                </Text>

                {liveTimer.status === 'idle' ? (
                  <TouchableOpacity
                    style={[
                      styles.pinTimerPill,
                      { backgroundColor: theme.pillBg, borderColor: theme.borderColor },
                    ]}
                    onPress={() => {
                      void handleStartLiveTimer();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Start ongoing countdown notification for ${nextPrayerLabel}`}
                  >
                    <Ionicons name="notifications-outline" size={13} color={highContrastAccent} />
                    <Text style={[styles.pinTimerText, { color: highContrastAccent }]}>
                      {t('home.pinTimer', 'Pin Timer')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {!!urduCountdown && (
                <Text
                  style={[
                    styles.urduCountdownNote,
                    {
                      color: theme.textMuted,
                      fontFamily: isNastaliq ? SUFFAH_FONT_FAMILIES.urduRegular : undefined,
                    },
                  ]}
                  numberOfLines={2}
                >
                  {urduCountdown}
                </Text>
              )}
            </View>

            {/* Prayer Window Progress */}
            <View style={[styles.progressTrack, { backgroundColor: theme.surfaceBg }]}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(100, Math.max(0, progressRatio * 100))}%`,
                    backgroundColor: theme.accent,
                  },
                ]}
              />
            </View>

            {/* Expanded Live Timer Controls ONLY when running or paused */}
            {liveTimer.status !== 'idle' && (
              <View
                style={[
                  styles.liveTimerRow,
                  { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
                ]}
              >
                <View style={styles.liveTimerLeft}>
                  <Ionicons
                    name={liveTimer.status === 'running' ? 'timer' : 'pause-circle-outline'}
                    size={16}
                    color={highContrastAccent}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.liveTimerTitle, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      {`${liveTimer.label}: ${formatCountdownHms(activeRemainingMs)}`}
                    </Text>
                    <Text style={[styles.liveTimerSub, { color: theme.textMuted }]} numberOfLines={1}>
                      {liveTimer.status === 'running'
                        ? 'Active on Lock Screen & Notification bar'
                        : 'Timer paused'}
                    </Text>
                  </View>
                </View>

                <View style={styles.liveTimerActionGroup}>
                  <TouchableOpacity
                    style={[
                      styles.liveTimerMiniBtn,
                      { backgroundColor: theme.pillBg, borderColor: theme.borderColor },
                    ]}
                    onPress={() => {
                      void handlePauseOrResume();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={
                      liveTimer.status === 'running'
                        ? 'Pause countdown timer'
                        : 'Resume countdown timer'
                    }
                  >
                    <Ionicons
                      name={liveTimer.status === 'running' ? 'pause' : 'play'}
                      size={16}
                      color={highContrastAccent}
                    />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.liveTimerMiniBtn,
                      { backgroundColor: theme.pillBg, borderColor: theme.borderColor },
                    ]}
                    onPress={() => {
                      void handleStopLiveTimer();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Stop countdown timer"
                  >
                    <Ionicons name="stop" size={16} color={highContrastAccent} />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* 5 Daily Prayers Timeline (Scrollable on 360dp / large fontScale, equal width otherwise) */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.timelineRow}
            >
              {dailyPrayers.map((dp) => {
                const highlight = dp.isNext || dp.isCurrent;
                return (
                  <View
                    key={dp.name}
                    style={[
                      styles.timelineItem,
                      isNarrow && styles.timelineItemNarrow,
                      { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
                      dp.isNext && { backgroundColor: theme.activeBg, borderColor: theme.accent },
                      dp.isCurrent &&
                        !dp.isNext && { borderColor: theme.borderColor, borderWidth: 1.5 },
                      dp.isPast && styles.timelineItemPast,
                    ]}
                  >
                    <Text
                      style={[
                        styles.timelineName,
                        { color: highlight ? theme.textPrimary : theme.textMuted },
                      ]}
                      numberOfLines={1}
                    >
                      {dp.name === 'Zuhr' ? 'Dhuhr' : dp.name}
                    </Text>
                    <Text
                      style={[
                        styles.timelineTime,
                        { color: dp.isNext ? highContrastAccent : theme.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {dp.time ? formatTime(dp.time) : '--:--'}
                    </Text>
                    {dp.isNext && (
                      <View style={[styles.currentDot, { backgroundColor: theme.accent }]} />
                    )}
                  </View>
                );
              })}
            </ScrollView>
          </>
        ) : (
          <View style={[styles.fallbackBox, { backgroundColor: theme.surfaceBg }]}>
            <Text style={[styles.fallbackText, { color: theme.textMuted }]}>
              Enable location or select your city in settings to see accurate prayer times and adhan
              reminders.
            </Text>
            <TouchableOpacity
              style={[styles.fallbackBtn, { backgroundColor: theme.accent }]}
              onPress={() => router.push('/prayer-times')}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Select City for Prayer Times"
            >
              <Text style={[styles.fallbackBtnText, { color: theme.btnText }]}>Select City</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#043C32',
    borderRadius: 20,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(198, 161, 91, 0.3)',
    ...SHADOWS.premiumCard,
  },
  topAccentBar: {
    height: 3,
    width: '100%',
    opacity: 0.9,
  },
  contentWrap: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  locationCol: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  locationText: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  locationPromptBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 36,
    borderRadius: 12,
    marginTop: 4,
    alignSelf: 'flex-start',
    borderWidth: 1,
  },
  locationPromptText: {
    fontSize: 12,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconPillBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 12,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
  },
  viewAllText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  themePickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  themeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  themeSwatch: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.5,
  },
  themeChipLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  nextHeroPanel: {
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    gap: 8,
  },
  nextHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  nextHeroMain: {
    flex: 1,
    minWidth: 140,
  },
  nextEyebrow: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  nextTitleLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  nextName: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  nextTime: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  countdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
  },
  countdownPillText: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  currentMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  currentMetaText: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  pinTimerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 36,
    borderRadius: 10,
    borderWidth: 1,
  },
  pinTimerText: {
    fontSize: 12,
    fontWeight: '700',
  },
  urduCountdownNote: {
    fontSize: 12.5,
    lineHeight: 20,
    fontWeight: '600',
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    marginTop: 10,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  liveTimerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 8,
    gap: 8,
  },
  liveTimerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveTimerTitle: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  liveTimerSub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  liveTimerActionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveTimerMiniBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineRow: {
    flexDirection: 'row',
    flexGrow: 1,
    marginTop: 10,
    gap: 6,
  },
  timelineItem: {
    flex: 1,
    minWidth: 62,
    alignItems: 'center',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderWidth: 1,
  },
  timelineItemNarrow: {
    flex: 0,
    minWidth: 74,
  },
  timelineItemPast: {
    opacity: 0.65,
  },
  timelineName: {
    fontSize: 12,
    fontWeight: '700',
  },
  timelineTime: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  currentDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 4,
  },
  fallbackBox: {
    borderRadius: 14,
    padding: SPACING.md,
    alignItems: 'center',
  },
  fallbackText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  fallbackBtn: {
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 12,
  },
  fallbackBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
