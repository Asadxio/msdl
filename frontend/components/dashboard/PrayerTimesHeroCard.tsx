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
import { Image } from 'expo-image';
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
import { CityPickerModal } from '@/components/prayer/CityPickerModal';

const DARK_OFFICIAL_BG = require('@/assets/images/islamic_header_bg.jpg');
const LIGHT_OFFICIAL_BG = require('@/assets/images/official_ivory_arabesque_bg.jpg');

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
  const [showCityPicker, setShowCityPicker] = useState(false);
  const [liveTimer, setLiveTimer] = useState<LivePrayerTimerState>(INITIAL_LIVE_TIMER_STATE);
  const theme = PRAYER_HERO_THEMES[themeId] || PRAYER_HERO_THEMES.emerald;
  const isLightTheme = Boolean(theme.isLight);
  const rtlActive = isRTL || Boolean(I18nManager?.isRTL);
  const forwardChevron = rtlActive ? 'chevron-back' : 'chevron-forward';
  const isNarrow = width < 390 || fontScale >= 1.2;
  const isLargeFont = fontScale >= 1.15;
  const fontScaleKey = Math.round(fontScale * 100);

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
          'Allow notifications in device settings to keep the prayer countdown visible outside the app.',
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
    : 'Select City';
  const highContrastAccent = isLightTheme ? theme.accent : theme.accentSoft;

  return (
    <View
      style={[
        styles.cardContainer,
        noHorizontalMargin && { marginHorizontal: 0, marginTop: 0 },
        { backgroundColor: theme.cardBg, borderColor: theme.borderColor },
      ]}
    >
      {/* Official Subtle Architectural / Arabesque Background (Zero Embedded Text) */}
      <Image
        source={isLightTheme ? LIGHT_OFFICIAL_BG : DARK_OFFICIAL_BG}
        style={[
          StyleSheet.absoluteFillObject,
          { opacity: isLightTheme ? 0.65 : 0.42 },
        ]}
        contentFit="cover"
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFillObject, { backgroundColor: theme.scrimColor }]}
      />
      <View style={[styles.topAccentBar, { backgroundColor: theme.accent }]} />

      <View key={`hero-fs-${fontScaleKey}`} style={styles.contentWrap}>
        {/* Top Row: Title + Compact Controls; City Pill gets full breathing room on narrow screens */}
        <View style={[styles.headerRow, isNarrow && styles.headerRowNarrow]}>
          <View style={styles.locationCol}>
            <View style={styles.titleRow}>
              <Ionicons name="time-outline" size={13} color={highContrastAccent} />
              <Text style={[styles.cardTitle, { color: highContrastAccent }]} numberOfLines={1}>
                {t('home.prayerTimes', 'PRAYER TIMES').toUpperCase()}
              </Text>
            </View>

            {!isNarrow && (
              <TouchableOpacity
                testID="hero-select-city-btn"
                style={[
                  styles.locationPillBtn,
                  {
                    backgroundColor: isLocationUnavailable ? theme.accent : theme.pillBg,
                    borderColor: isLocationUnavailable ? theme.accent : theme.borderColor,
                  },
                ]}
                onPress={() => {
                  triggerLightHaptic();
                  setShowCityPicker(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={
                  isLocationUnavailable
                    ? 'Select City for Prayer Times'
                    : `Change city. Current city ${locationDisplay}`
                }
                activeOpacity={0.85}
              >
                <Ionicons
                  name="location"
                  size={13}
                  color={isLocationUnavailable ? theme.btnText : highContrastAccent}
                />
                <Text
                  style={[
                    styles.locationPillText,
                    { color: isLocationUnavailable ? theme.btnText : theme.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {isLocationUnavailable ? 'Select City' : locationDisplay}
                </Text>
                <Ionicons
                  name="chevron-down"
                  size={13}
                  color={isLocationUnavailable ? theme.btnText : highContrastAccent}
                />
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              testID="hero-theme-toggle-btn"
              style={[
                styles.iconPillBtn,
                {
                  backgroundColor: showThemePicker ? theme.activeBg : theme.surfaceBg,
                  borderColor: showThemePicker ? theme.accent : theme.borderColor,
                },
              ]}
              onPress={() => setShowThemePicker((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel="Customize Prayer Card Theme"
              accessibilityState={{ expanded: showThemePicker }}
              activeOpacity={0.8}
            >
              <Ionicons name="color-palette-outline" size={16} color={highContrastAccent} />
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
              <Ionicons name="notifications-outline" size={16} color={highContrastAccent} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.viewAllBtn,
                { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
              ]}
              onPress={() => router.push('/prayer-times')}
              accessibilityRole="button"
              accessibilityLabel="View All Prayer Times and Schedule"
              activeOpacity={0.8}
            >
              <Text style={[styles.viewAllText, { color: highContrastAccent }]}>Times</Text>
              <Ionicons name={forwardChevron} size={14} color={highContrastAccent} />
            </TouchableOpacity>
          </View>
        </View>

        {isNarrow && (
          <TouchableOpacity
            testID="hero-select-city-btn"
            style={[
              styles.locationPillBtn,
              styles.locationPillBtnNarrow,
              {
                backgroundColor: isLocationUnavailable ? theme.accent : theme.pillBg,
                borderColor: isLocationUnavailable ? theme.accent : theme.borderColor,
              },
            ]}
            onPress={() => {
              triggerLightHaptic();
              setShowCityPicker(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={
              isLocationUnavailable
                ? 'Select City for Prayer Times'
                : `Change city. Current city ${locationDisplay}`
            }
            activeOpacity={0.85}
          >
            <Ionicons
              name="location"
              size={14}
              color={isLocationUnavailable ? theme.btnText : highContrastAccent}
            />
            <Text
              style={[
                styles.locationPillText,
                { color: isLocationUnavailable ? theme.btnText : theme.textPrimary },
              ]}
              numberOfLines={1}
            >
              {isLocationUnavailable ? 'Select City' : locationDisplay}
            </Text>
            <Ionicons
              name="chevron-down"
              size={14}
              color={isLocationUnavailable ? theme.btnText : highContrastAccent}
            />
          </TouchableOpacity>
        )}

        {/* Scrollable 10-Theme Official Gallery */}
        {showThemePicker && (
          <View
            testID="hero-theme-gallery"
            style={[
              styles.themeDrawer,
              { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
            ]}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.themeScrollContent}
            >
              {(Object.keys(PRAYER_HERO_THEMES) as PrayerHeroThemeId[]).map((tid) => {
                const cfg = PRAYER_HERO_THEMES[tid];
                const selected = theme.id === tid;
                return (
                  <TouchableOpacity
                    key={tid}
                    style={[
                      styles.themeChip,
                      {
                        backgroundColor: selected ? theme.activeBg : 'transparent',
                        borderColor: selected ? theme.accent : theme.borderColor,
                      },
                    ]}
                    onPress={() => {
                      triggerLightHaptic();
                      onSelectTheme?.(tid);
                    }}
                    activeOpacity={0.8}
                    accessibilityRole="radio"
                    accessibilityLabel={`Select ${cfg.label} theme`}
                    accessibilityState={{ selected }}
                  >
                    <View
                      style={[
                        styles.themeSwatch,
                        { backgroundColor: cfg.cardBg, borderColor: cfg.accent },
                      ]}
                    >
                      {selected ? (
                        <Ionicons
                          name="checkmark"
                          size={12}
                          color={cfg.isLight ? cfg.accent : cfg.accentSoft}
                        />
                      ) : null}
                    </View>
                    <Text
                      style={[styles.themeChipLabel, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      {cfg.shortLabel}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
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
                      style={[styles.nextTime, { color: highContrastAccent }]}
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

            {/* 5 Daily Prayers Timeline */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.timelineRow, isNarrow && styles.timelineRowNarrow]}
            >
              {dailyPrayers.map((dp) => {
                const highlight = dp.isNext || dp.isCurrent;
                return (
                  <View
                    key={dp.name}
                    style={[
                      styles.timelineItem,
                      isNarrow && styles.timelineItemNarrow,
                      isLargeFont && styles.timelineItemLargeFont,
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
                        isNarrow && styles.timelineNameNarrow,
                        { color: highlight ? theme.textPrimary : theme.textMuted },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {dp.name === 'Zuhr' ? 'Dhuhr' : dp.name}
                    </Text>
                    <Text
                      style={[
                        styles.timelineTime,
                        isNarrow && styles.timelineTimeNarrow,
                        { color: dp.isNext ? highContrastAccent : theme.textPrimary },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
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
          <View
            style={[
              styles.fallbackBox,
              { backgroundColor: theme.surfaceBg, borderColor: theme.borderColor },
            ]}
          >
            <Text style={[styles.fallbackText, { color: theme.textMuted }]}>
              Choose your city above or enable GPS for instant, accurate local prayer timings and
              Qibla direction.
            </Text>
          </View>
        )}
      </View>

      <CityPickerModal
        visible={showCityPicker}
        onClose={() => setShowCityPicker(false)}
        activeCity={isLocationUnavailable ? undefined : city}
        themeId={theme.id}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#053328',
    borderRadius: 20,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.28)',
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
  headerRowNarrow: {
    marginBottom: 8,
  },
  locationCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  locationPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    minHeight: 36,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '100%',
  },
  locationPillBtnNarrow: {
    minHeight: 40,
    paddingHorizontal: 13,
    marginBottom: 10,
  },
  locationPillText: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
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
    flexShrink: 0,
  },
  viewAllText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  themeDrawer: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 8,
    marginBottom: 10,
  },
  themeScrollContent: {
    paddingHorizontal: 8,
    gap: 8,
    alignItems: 'center',
  },
  themeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
  },
  themeSwatch: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeChipLabel: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  nextHeroPanel: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 6,
    marginBottom: 10,
  },
  nextHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  nextHeroMain: {
    flex: 1,
    minWidth: 0,
  },
  nextEyebrow: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1,
  },
  nextTitleLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  nextName: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  nextTime: {
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  countdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 36,
    flexShrink: 0,
  },
  countdownPillText: {
    fontSize: 12.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  currentMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  currentMetaText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  pinTimerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 32,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  pinTimerText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  urduCountdownNote: {
    fontSize: 12,
    lineHeight: 20,
    textAlign: 'left',
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 10,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  liveTimerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  liveTimerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveTimerTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  liveTimerSub: {
    fontSize: 11,
    marginTop: 1,
  },
  liveTimerActionGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  liveTimerMiniBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineRow: {
    flexDirection: 'row',
    gap: 6,
    flexGrow: 1,
  },
  timelineRowNarrow: {
    gap: 4,
  },
  timelineItem: {
    flex: 1,
    minWidth: 60,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 8,
    alignItems: 'center',
    gap: 2,
  },
  timelineItemNarrow: {
    minWidth: 55,
    paddingHorizontal: 3,
    paddingVertical: 7,
  },
  timelineItemLargeFont: {
    minWidth: 78,
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  timelineItemPast: {
    opacity: 0.56,
  },
  timelineName: {
    fontSize: 11,
    fontWeight: '700',
  },
  timelineNameNarrow: {
    fontSize: 10.5,
  },
  timelineTime: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  timelineTimeNarrow: {
    fontSize: 10,
  },
  currentDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 2,
  },
  fallbackBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  fallbackText: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
});
