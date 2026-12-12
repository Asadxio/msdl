import React, { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SHADOWS, SPACING } from '@/constants/theme';
import { PrayerTime } from '@/lib/prayerTimes';
import { PRAYER_HERO_THEMES, type PrayerHeroThemeId } from '@/lib/prayerStorage';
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
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [liveTimer, setLiveTimer] = useState<LivePrayerTimerState>(INITIAL_LIVE_TIMER_STATE);
  const theme = PRAYER_HERO_THEMES[themeId] || PRAYER_HERO_THEMES.emerald;
  const isLightTheme = theme.id === 'ivory';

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
      isPast: match?.time ? match.time.getTime() < now.getTime() && currentPrayer?.name !== name : false,
    };
  });

  const locationDisplay = city ? `${city}${state && state !== 'Permission needed' ? `, ${state}` : ''}` : 'Location Setting';

  return (
    <View
      style={[
        styles.cardContainer,
        noHorizontalMargin && { marginHorizontal: 0, marginTop: 0 },
        { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
      ]}
    >
      {/* Clean Architectural Top Accent Border (Replaces Mosque Artwork Bitmap) */}
      <View style={[styles.topAccentBar, { backgroundColor: theme.accent }]} />

      {/* Content */}
      <View style={styles.contentWrap}>
        {/* Header Row */}
        <View style={styles.headerRow}>
          <View style={styles.locationCol}>
            <View style={styles.titleRow}>
              <Ionicons name="time" size={16} color={theme.accent} />
              <Text style={[styles.cardTitle, { color: theme.accent }]}>PRAYER TIMES</Text>
            </View>

            {isLocationUnavailable ? (
              <TouchableOpacity
                style={[styles.locationPromptBadge, { backgroundColor: theme.pillBg, borderColor: theme.borderColor }]}
                onPress={() => router.push('/prayer-times')}
                hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel="Enable Location or Select City"
                activeOpacity={0.8}
              >
                <Ionicons name="location" size={12} color={theme.accent} />
                <Text style={[styles.locationPromptText, { color: theme.accent }]}>Select City • Enable</Text>
              </TouchableOpacity>
            ) : (
              <Text style={[styles.locationText, { color: theme.textMuted }]} numberOfLines={1}>
                {locationDisplay}
              </Text>
            )}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TouchableOpacity
              style={[styles.viewAllBtn, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}
              onPress={() => setShowThemePicker((prev) => !prev)}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Customize Prayer Card Theme"
              activeOpacity={0.8}
            >
              <Ionicons name="color-palette-outline" size={14} color={theme.accent} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.viewAllBtn, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}
              onPress={() => router.push('/azaan-audio' as any)}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Azaan Audio & Notifications"
              activeOpacity={0.8}
            >
              <Ionicons name="notifications-outline" size={13} color={theme.accent} />
              <Text style={[styles.viewAllText, { color: theme.accent }]}>Azaan</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.viewAllBtn, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}
              onPress={() => router.push('/prayer-times')}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="View All Prayer Times and Compass"
              activeOpacity={0.8}
            >
              <Text style={[styles.viewAllText, { color: theme.accent }]}>Times</Text>
              <Ionicons name="chevron-forward" size={14} color={theme.accent} />
            </TouchableOpacity>
          </View>
        </View>

        {showThemePicker && (
          <View style={[styles.themePickerRow, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}>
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
                >
                  <View style={[styles.themeSwatch, { backgroundColor: cfg.cardBg, borderColor: cfg.accent }]} />
                  <Text style={[styles.themeChipLabel, { color: theme.textPrimary }]} numberOfLines={1}>
                    {cfg.label.split(' ')[1] || cfg.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Current & Next Prayer Focus */}
        {!isLocationUnavailable && currentPrayer && nextPrayer ? (
          <>
            <View style={[styles.prayerFocusRow, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}>
              {/* Current */}
              <View style={styles.focusCol}>
                <Text style={[styles.focusLabel, { color: theme.accent }]}>CURRENT PRAYER</Text>
                <Text style={[styles.focusName, { color: theme.textPrimary }]}>{currentPrayer.name === 'Zuhr' ? 'Dhuhr' : currentPrayer.name}</Text>
                <Text style={[styles.focusTime, { color: theme.textMuted }]}>{formatTime(currentPrayer.time)}</Text>
              </View>

              <View style={[styles.focusDivider, { backgroundColor: theme.borderColor }]} />

              {/* Next */}
              <View style={styles.focusCol}>
                <Text style={[styles.focusLabel, { color: theme.accent }]}>NEXT PRAYER</Text>
                <Text style={[styles.focusName, { color: theme.textPrimary }]}>{nextPrayer.name === 'Zuhr' ? 'Dhuhr' : nextPrayer.name}</Text>
                <Text style={[styles.focusTime, { color: theme.textMuted }]}>{formatTime(nextPrayer.time)}</Text>
              </View>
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

            {/* Urdu Countdown Banner */}
            {!!urduCountdown && (
              <TouchableOpacity
                style={[styles.countdownBanner, { backgroundColor: theme.pillBg, borderColor: theme.borderColor }]}
                onPress={() => router.push('/prayer-times')}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="View prayer countdown schedule"
              >
                <Ionicons name="hourglass-outline" size={14} color={theme.accent} />
                <Text style={[styles.countdownText, { color: isLightTheme ? theme.accent : '#FDE68A' }]}>{urduCountdown}</Text>
                <Ionicons name="chevron-forward" size={12} color={theme.accent} />
              </TouchableOpacity>
            )}

            {/* Background Ongoing Notification Countdown Controls (#9) */}
            <View style={[styles.liveTimerRow, { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor }]}>
              <View style={styles.liveTimerLeft}>
                <Ionicons
                  name={liveTimer.status === 'running' ? 'timer' : liveTimer.status === 'paused' ? 'pause-circle-outline' : 'notifications-outline'}
                  size={15}
                  color={theme.accent}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.liveTimerTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                    {liveTimer.status === 'idle'
                      ? `Live ${nextPrayerLabel} Countdown`
                      : `${liveTimer.label}: ${formatCountdownHms(activeRemainingMs)}`}
                  </Text>
                  <Text style={[styles.liveTimerSub, { color: theme.textMuted }]} numberOfLines={1}>
                    {liveTimer.status === 'running'
                      ? 'Active on Lock Screen & Notification bar'
                      : liveTimer.status === 'paused'
                        ? 'Timer paused'
                        : 'Pin countdown outside app'}
                  </Text>
                </View>
              </View>

              {liveTimer.status === 'idle' ? (
                <TouchableOpacity
                  style={[styles.liveTimerBtn, { backgroundColor: theme.accent }]}
                  onPress={() => {
                    void handleStartLiveTimer();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Start ongoing countdown notification for ${nextPrayerLabel}`}
                >
                  <Text style={[styles.liveTimerBtnTxt, { color: theme.btnText }]}>Start</Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.liveTimerActionGroup}>
                  <TouchableOpacity
                    style={[styles.liveTimerMiniBtn, { backgroundColor: theme.pillBg, borderColor: theme.borderColor }]}
                    onPress={() => {
                      void handlePauseOrResume();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={liveTimer.status === 'running' ? 'Pause countdown timer' : 'Resume countdown timer'}
                  >
                    <Ionicons
                      name={liveTimer.status === 'running' ? 'pause' : 'play'}
                      size={13}
                      color={theme.accent}
                    />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.liveTimerMiniBtn, { backgroundColor: theme.pillBg, borderColor: theme.borderColor }]}
                    onPress={() => {
                      void handleStopLiveTimer();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Stop countdown timer"
                  >
                    <Ionicons name="stop" size={13} color={theme.accent} />
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* 5 Daily Prayers Timeline */}
            <View style={styles.timelineRow}>
              {dailyPrayers.map((dp) => (
                <View
                  key={dp.name}
                  style={[
                    styles.timelineItem,
                    { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
                    dp.isCurrent && { backgroundColor: theme.activeBg, borderColor: theme.accent },
                    dp.isPast && styles.timelineItemPast,
                  ]}
                >
                  <Text
                    style={[
                      styles.timelineName,
                      { color: dp.isCurrent ? theme.textPrimary : theme.textMuted },
                    ]}
                    numberOfLines={1}
                  >
                    {dp.name === 'Zuhr' ? 'Dhuhr' : dp.name}
                  </Text>
                  <Text
                    style={[
                      styles.timelineTime,
                      { color: dp.isCurrent ? (isLightTheme ? theme.accent : '#FDE68A') : theme.textPrimary },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit={true}
                  >
                    {dp.time ? formatTime(dp.time) : '--:--'}
                  </Text>
                  {dp.isCurrent && <View style={[styles.currentDot, { backgroundColor: theme.accent }]} />}
                </View>
              ))}
            </View>
          </>
        ) : (
          <View style={[styles.fallbackBox, { backgroundColor: theme.surfaceBg }]}>
            <Text style={[styles.fallbackText, { color: theme.textMuted }]}>
              Enable location or select your city in settings to see accurate prayer times and adhan reminders.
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
    marginTop: SPACING.lg,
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
    paddingHorizontal: 8,
    paddingVertical: 5,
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
    fontSize: 11,
    fontWeight: '700',
  },
  contentWrap: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  locationCol: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#C6A15B',
    letterSpacing: 1.2,
  },
  locationText: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '600',
    marginTop: 2,
  },
  locationPromptBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(198, 161, 91, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    marginTop: 4,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(198, 161, 91, 0.4)',
  },
  locationPromptText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#D8C28A',
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#D8C28A',
  },
  prayerFocusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(198, 161, 91, 0.2)',
  },
  focusCol: {
    flex: 1,
  },
  focusLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#D8C28A',
    letterSpacing: 0.8,
  },
  focusName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 1,
  },
  focusTime: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.85)',
    marginTop: 1,
  },
  focusDivider: {
    width: 1,
    height: 30,
    backgroundColor: 'rgba(255,255,255,0.15)',
    marginHorizontal: 10,
  },
  progressTrack: {
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 2,
    marginTop: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#C6A15B',
    borderRadius: 2,
  },
  countdownBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(7, 91, 73, 0.5)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 48,
    marginTop: 8,
    borderWidth: 1,
    borderColor: 'rgba(198, 161, 91, 0.3)',
  },
  countdownText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FDE68A',
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 6,
  },
  liveTimerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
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
    fontSize: 12,
    fontWeight: '800',
  },
  liveTimerSub: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 1,
  },
  liveTimerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  liveTimerBtnTxt: {
    fontSize: 11,
    fontWeight: '800',
  },
  liveTimerActionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveTimerMiniBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 4,
  },
  timelineItem: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  timelineItemCurrent: {
    backgroundColor: 'rgba(198, 161, 91, 0.25)',
    borderColor: '#C6A15B',
  },
  timelineItemPast: {
    opacity: 0.65,
  },
  timelineName: {
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.75)',
  },
  timelineNameCurrent: {
    color: '#FFFFFF',
  },
  timelineTime: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
    marginTop: 2,
  },
  timelineTimeCurrent: {
    color: '#FDE68A',
  },
  currentDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#C6A15B',
    marginTop: 4,
  },
  fallbackBox: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 14,
    padding: SPACING.md,
    alignItems: 'center',
  },
  fallbackText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.85)',
    textAlign: 'center',
    lineHeight: 20,
  },
  fallbackBtn: {
    marginTop: 10,
    backgroundColor: '#C6A15B',
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 12,
  },
  fallbackBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#043C32',
  },
});
