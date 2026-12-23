import React, { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { EducationalNoticeBanner } from '@/components/deen/EducationalNoticeBanner';
import { RADIUS, SPACING } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { goBackOrReplace } from '@/lib/navigation';
import {
  DEFAULT_PRAYER_SETTINGS,
  loadPrayerSettings,
  type PrayerSettings,
} from '@/lib/prayerStorage';
import { resolvePrayerCalculationSettings } from '@/lib/prayerTimes';
import { getHijriDateParts, getSunnahFastingDays } from '@/lib/islamicCalendarService';
import {
  buildThirtyDayFastingSchedule,
  createDefaultRamadanState,
  cycleFastingDayStatus,
  getNextFastingCountdown,
  loadRamadanTrackerState,
  saveRamadanTrackerState,
  summarizeRamadanProgress,
  type FastingDayStatus,
  type RamadanTrackerState,
} from '@/lib/ramadanService';

function fmtCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`;
}

const STATUS_STYLE_MAP: Record<FastingDayStatus, { label: string; bg: string; fg: string }> = {
  pending: { label: '—', bg: 'rgba(138, 128, 108, 0.12)', fg: '#52645D' },
  fasted: { label: '✓', bg: '#059669', fg: '#FFFFFF' },
  missed: { label: '✕', bg: '#DC2626', fg: '#FFFFFF' },
  excused: { label: 'E', bg: '#D97706', fg: '#FFFFFF' },
};

export default function RamadanHubScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const [prayerSettings, setPrayerSettings] = useState<PrayerSettings>(DEFAULT_PRAYER_SETTINGS);
  const [tracker, setTracker] = useState<RamadanTrackerState>(() => createDefaultRamadanState());
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [activeTab, setActiveTab] = useState<'tracker' | 'timetable' | 'sunnah'>('tracker');

  useEffect(() => {
    let alive = true;
    Promise.all([loadPrayerSettings(), loadRamadanTrackerState()]).then(([ps, tr]) => {
      if (!alive) return;
      setPrayerSettings(ps);
      setTracker(tr);
      setHydrated(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void saveRamadanTrackerState(tracker);
  }, [tracker, hydrated]);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const calcSettings = useMemo(
    () => resolvePrayerCalculationSettings(prayerSettings),
    [prayerSettings],
  );
  const hijriToday = useMemo(() => getHijriDateParts(now), [now]);
  const countdown = useMemo(
    () =>
      getNextFastingCountdown(
        now,
        prayerSettings.latitude,
        prayerSettings.longitude,
        calcSettings,
        prayerSettings.altitude,
      ),
    [now, prayerSettings, calcSettings],
  );
  const summary = useMemo(() => summarizeRamadanProgress(tracker), [tracker]);
  const schedule30 = useMemo(
    () =>
      activeTab === 'timetable'
        ? buildThirtyDayFastingSchedule(
            now,
            prayerSettings.latitude,
            prayerSettings.longitude,
            calcSettings,
            prayerSettings.altitude,
          )
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTab, prayerSettings.latitude, prayerSettings.longitude, calcSettings],
  );
  const sunnahDays = useMemo(() => getSunnahFastingDays(now, 0, 30).slice(0, 8), [now]);

  const cardBg = isDark ? colors.surface : '#FFFFFF';
  const borderCol = isDark ? colors.border : 'rgba(15,23,42,0.08)';
  const accent = isDark ? '#34D399' : '#075B49';
  const goldAccent = isDark ? '#FDE047' : '#8A631A';

  const handleToggleDay = (day: number) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    setTracker((prev) => {
      const current = prev.dayStatuses[day] || 'pending';
      const next = cycleFastingDayStatus(current);
      return {
        ...prev,
        dayStatuses: { ...prev.dayStatuses, [day]: next },
      };
    });
  };

  const handleToggleTaraweeh = (day: number) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    setTracker((prev) => {
      const has = prev.taraweehDays.includes(day);
      return {
        ...prev,
        taraweehDays: has
          ? prev.taraweehDays.filter((d) => d !== day)
          : [...prev.taraweehDays, day],
      };
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader
        tone="surface"
        title="Ramadan & Fasting"
        subtitle={`${hijriToday.formattedWithAH} • ${prayerSettings.city}`}
        onBack={() => goBackOrReplace(router, '/islamic-calendar')}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <EducationalNoticeBanner topic="Ramadan, Sehri/Iftar & fasting guidance" compact />

        {/* Live Sehri / Iftar Countdown Hero */}
        <View style={[styles.heroCard, { backgroundColor: isDark ? '#064E3B' : '#075B49' }]}>
          <Text style={styles.heroEyebrow}>
            {hijriToday.month === 9 ? `RAMADAN DAY ${hijriToday.day}` : 'FASTING TIMES TODAY'}
          </Text>
          <Text style={styles.heroTarget}>{countdown.targetLabel}</Text>
          <Text style={styles.heroCountdown}>{fmtCountdown(countdown.remainingMs)}</Text>
          <View style={styles.heroTimesRow}>
            <View style={styles.heroTimeCol}>
              <Text style={styles.heroTimeLbl}>SEHRI ENDS</Text>
              <Text style={styles.heroTimeVal}>{countdown.sehriLabel}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroTimeCol}>
              <Text style={styles.heroTimeLbl}>IFTAR</Text>
              <Text style={styles.heroTimeVal}>{countdown.iftarLabel}</Text>
            </View>
          </View>
        </View>

        {/* Segmented Tabs */}
        <View style={[styles.tabRow, { backgroundColor: cardBg, borderColor: borderCol }]} accessibilityRole="tablist">
          {([
            { id: 'tracker' as const, label: '30-Day Tracker' },
            { id: 'timetable' as const, label: '30-Day Times' },
            { id: 'sunnah' as const, label: 'Sunnah Fasts' },
          ]).map((tab) => {
            const sel = activeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                onPress={() => setActiveTab(tab.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: sel }}
                style={[
                  styles.tabBtn,
                  sel && { backgroundColor: accent },
                ]}
              >
                <Text style={[styles.tabTxt, { color: sel ? '#FFFFFF' : colors.textMuted }]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {activeTab === 'tracker' && (
          <>
            {/* Summary Metrics */}
            <View style={styles.metricsRow}>
              {[
                { label: 'Fasted', value: `${summary.fasted}/30`, color: '#059669' },
                { label: 'Taraweeh', value: `${summary.taraweeh}/30`, color: goldAccent },
                { label: 'Missed', value: String(summary.missed), color: '#DC2626' },
                { label: 'Excused', value: String(summary.excused), color: '#D97706' },
              ].map((m) => (
                <View key={m.label} style={[styles.metricTile, { backgroundColor: cardBg, borderColor: borderCol }]}>
                  <Text style={[styles.metricVal, { color: m.color }]}>{m.value}</Text>
                  <Text style={[styles.metricLbl, { color: colors.textMuted }]}>{m.label}</Text>
                </View>
              ))}
            </View>

            {/* 30-Day Fasting Grid */}
            <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderCol }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                30-Day Fasting Log ({tracker.hijriYear} AH)
              </Text>
              <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                Tap a day to cycle: Pending → Fasted (✓) → Missed (✕) → Excused (E)
              </Text>
              <View style={styles.dayGrid}>
                {Array.from({ length: 30 }, (_, i) => i + 1).map((day) => {
                  const status: FastingDayStatus = tracker.dayStatuses[day] || 'pending';
                  const st = STATUS_STYLE_MAP[status];
                  return (
                    <TouchableOpacity
                      key={day}
                      onPress={() => handleToggleDay(day)}
                      accessibilityRole="button"
                      accessibilityLabel={`Ramadan day ${day}, status ${status}. Tap to cycle.`}
                      style={[styles.dayCell, { backgroundColor: st.bg, borderColor: borderCol }]}
                    >
                      <Text style={[styles.dayNum, { color: status === 'pending' ? colors.text : st.fg }]}>
                        {day}
                      </Text>
                      <Text style={[styles.dayMark, { color: st.fg }]}>{st.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Daily Quran Goal & Qaza Fast Counter */}
            <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderCol, gap: 12 }]}>
              <View style={styles.counterRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>Quran Pages Today</Text>
                  <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                    {tracker.quranPagesReadToday} / {tracker.dailyQuranPagesTarget} pages ({summary.quranPercent}%)
                  </Text>
                </View>
                <View style={styles.counterBtns}>
                  <TouchableOpacity
                    style={[styles.roundBtn, { borderColor: borderCol }]}
                    onPress={() =>
                      setTracker((p) => ({
                        ...p,
                        quranPagesReadToday: Math.max(0, p.quranPagesReadToday - 1),
                      }))
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Decrease Quran pages read today"
                  >
                    <Ionicons name="remove" size={16} color={colors.text} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.roundBtn, { backgroundColor: accent, borderColor: accent }]}
                    onPress={() =>
                      setTracker((p) => ({
                        ...p,
                        quranPagesReadToday: Math.min(604, p.quranPagesReadToday + 1),
                      }))
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Increase Quran pages read today"
                  >
                    <Ionicons name="add" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: borderCol }]}>
                <View style={[styles.progressFill, { width: `${summary.quranPercent}%`, backgroundColor: accent }]} />
              </View>

              <View style={[styles.counterRow, { paddingTop: 6, borderTopWidth: 1, borderTopColor: borderCol }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>Qaza Fasts Pending</Text>
                  <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                    Missed obligatory fasts remaining to make up
                  </Text>
                </View>
                <View style={styles.counterBtns}>
                  <TouchableOpacity
                    style={[styles.roundBtn, { borderColor: borderCol }]}
                    onPress={() =>
                      setTracker((p) => ({
                        ...p,
                        qazaFastsPending: Math.max(0, p.qazaFastsPending - 1),
                      }))
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Decrease pending Qaza fasts"
                  >
                    <Ionicons name="remove" size={16} color={colors.text} />
                  </TouchableOpacity>
                  <Text style={[styles.qazaVal, { color: goldAccent }]}>{tracker.qazaFastsPending}</Text>
                  <TouchableOpacity
                    style={[styles.roundBtn, { backgroundColor: accent, borderColor: accent }]}
                    onPress={() =>
                      setTracker((p) => ({
                        ...p,
                        qazaFastsPending: p.qazaFastsPending + 1,
                      }))
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Increase pending Qaza fasts"
                  >
                    <Ionicons name="add" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Taraweeh Checklist */}
            <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderCol }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Taraweeh Checklist ({summary.taraweeh}/30 nights)
              </Text>
              <View style={styles.taraweehGrid}>
                {Array.from({ length: 30 }, (_, i) => i + 1).map((day) => {
                  const done = tracker.taraweehDays.includes(day);
                  return (
                    <TouchableOpacity
                      key={day}
                      onPress={() => handleToggleTaraweeh(day)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: done }}
                      accessibilityLabel={`Taraweeh night ${day}`}
                      style={[
                        styles.taraweehCell,
                        {
                          backgroundColor: done ? '#C6A15B' : isDark ? colors.surfaceAlt : '#EFECE4',
                          borderColor: done ? '#C6A15B' : borderCol,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: done ? '#052B22' : colors.textMuted }}>
                        {day}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </>
        )}

        {activeTab === 'timetable' && (
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderCol }]}>
            <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 8 }]}>
              Next 30 Days — Sehri &amp; Iftar ({prayerSettings.city})
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ minWidth: 326 }}>
                <View style={[styles.tableRow, { backgroundColor: isDark ? colors.surfaceAlt : '#EFECE4', borderRadius: 8 }]}>
                  <Text style={[styles.tableHdr, { width: 34, color: accent }]}>Day</Text>
                  <Text style={[styles.tableHdr, { width: 88, color: accent }]}>Date</Text>
                  <Text style={[styles.tableHdr, { width: 74, textAlign: 'center', color: accent }]}>Sehri</Text>
                  <Text style={[styles.tableHdr, { width: 74, textAlign: 'center', color: accent }]}>Iftar</Text>
                  <Text style={[styles.tableHdr, { width: 56, textAlign: 'right', color: accent }]}>Dur.</Text>
                </View>
                {schedule30.map((row) => (
                  <View key={row.dayNumber} style={[styles.tableRow, { borderBottomWidth: 1, borderBottomColor: borderCol }]}>
                    <Text style={[styles.tableCell, { width: 34, fontWeight: '800', color: goldAccent }]}>
                      {row.dayNumber}
                    </Text>
                    <Text style={[styles.tableCell, { width: 88, color: colors.text }]} numberOfLines={1}>{row.dateLabel}</Text>
                    <Text style={[styles.tableCell, { width: 74, textAlign: 'center', color: colors.textMuted }]}>
                      {row.sehriEnd}
                    </Text>
                    <Text style={[styles.tableCell, { width: 74, textAlign: 'center', fontWeight: '700', color: colors.text }]}>
                      {row.iftarTime}
                    </Text>
                    <Text style={[styles.tableCell, { width: 56, textAlign: 'right', color: colors.textMuted }]}>
                      {row.fastDurationLabel}
                    </Text>
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        )}

        {activeTab === 'sunnah' && (
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderCol, gap: 10 }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Upcoming Sunnah Fasting Days
            </Text>
            <Text style={[styles.cardSub, { color: colors.textMuted }]}>
              Mondays, Thursdays, and Ayyam al-Bid (13th, 14th, 15th of the lunar month) — confirm exact Hijri start with local moon-sighting.
            </Text>
            {sunnahDays.map((item) => (
              <View
                key={item.id}
                style={[styles.sunnahRow, { borderColor: borderCol, backgroundColor: isDark ? colors.surfaceAlt : '#F8FAF9' }]}
              >
                <Ionicons name="moon-outline" size={18} color={goldAccent} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.sunnahTitle, { color: colors.text }]}>{item.title}</Text>
                  <Text style={[styles.sunnahSub, { color: colors.textMuted }]}>
                    {item.gregorianShort} · {item.hijriLabel}
                  </Text>
                </View>
                <Text style={[styles.sunnahBadge, { color: accent }]}>
                  {item.daysRemaining === 0
                    ? 'Today'
                    : item.daysRemaining === 1
                    ? 'Tomorrow'
                    : `In ${item.daysRemaining}d`}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.md, gap: 12 },
  heroCard: { borderRadius: 20, padding: 18, alignItems: 'center', gap: 6 },
  heroEyebrow: { color: '#EAD48F', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  heroTarget: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  heroCountdown: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', fontVariant: ['tabular-nums'] },
  heroTimesRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, width: '100%', paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.18)' },
  heroTimeCol: { flex: 1, alignItems: 'center', gap: 2 },
  heroDivider: { width: 1, height: 32, backgroundColor: 'rgba(255,255,255,0.2)' },
  heroTimeLbl: { color: 'rgba(255,255,255,0.72)', fontSize: 10, fontWeight: '700', letterSpacing: 0.7 },
  heroTimeVal: { color: '#EAD48F', fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  tabRow: { flexDirection: 'row', borderRadius: 14, borderWidth: 1, padding: 4, gap: 4 },
  tabBtn: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tabTxt: { fontSize: 11.5, fontWeight: '800' },
  metricsRow: { flexDirection: 'row', gap: 8 },
  metricTile: { flex: 1, borderRadius: 14, borderWidth: 1, paddingVertical: 10, alignItems: 'center', gap: 2 },
  metricVal: { fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] },
  metricLbl: { fontSize: 10.5, fontWeight: '600' },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 8 },
  cardTitle: { fontSize: 14.5, fontWeight: '800' },
  cardSub: { fontSize: 12, lineHeight: 17 },
  dayGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  dayCell: { width: '14.8%', minHeight: 46, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  dayNum: { fontSize: 11.5, fontWeight: '800' },
  dayMark: { fontSize: 11, fontWeight: '900' },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  counterBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  roundBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  qazaVal: { minWidth: 26, textAlign: 'center', fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  taraweehGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  taraweehCell: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 6 },
  tableHdr: { fontSize: 11, fontWeight: '800' },
  tableCell: { fontSize: 11.5, fontVariant: ['tabular-nums'] },
  sunnahRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: RADIUS.md, padding: 12 },
  sunnahTitle: { fontSize: 13.5, fontWeight: '700' },
  sunnahSub: { fontSize: 11.5, marginTop: 2 },
  sunnahBadge: { fontSize: 11, fontWeight: '800' },
});
