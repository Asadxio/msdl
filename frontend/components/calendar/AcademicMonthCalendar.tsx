import React, { useMemo } from 'react';
import {
  I18nManager,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage, type Language } from '@/context/LanguageContext';
import { useDesignTokens } from '@/theme/designSystem';
import type { AcademicCalendarEvent, AcademicCalendarEventType } from '@/lib/academicCalendar';
import { getLocalIsoDate } from '@/lib/timetable';

export interface CalendarMonthCell {
  isoDate: string;
  day: number;
  inCurrentMonth: boolean;
}

const MONTH_NAMES: Record<Language, readonly string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  roman_ur: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ur: ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'],
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  kn: ['ಜನವರಿ', 'ಫೆಬ್ರವರಿ', 'ಮಾರ್ಚ್', 'ಏಪ್ರಿಲ್', 'ಮೇ', 'ಜೂನ್', 'ಜುಲೈ', 'ಆಗಸ್ಟ್', 'ಸೆಪ್ಟೆಂಬರ್', 'ಅಕ್ಟೋಬರ್', 'ನವೆಂಬರ್', 'ಡಿಸೆಂಬರ್'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
};

const WEEKDAY_SHORT: Record<Language, readonly string[]> = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  roman_ur: ['Itw', 'Pir', 'Mgl', 'Bud', 'Jum', 'Jma', 'Hft'],
  ur: ['اتو', 'پیر', 'منگل', 'بدھ', 'جمعہ', 'جمعرات', 'ہفتہ'],
  ar: ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'],
  kn: ['ಭಾನು', 'ಸೋಮ', 'ಮಂಗಳ', 'ಬುಧ', 'ಗುರು', 'ಶುಕ್ರ', 'ಶನಿ'],
  hi: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'],
};

/**
 * Fix Urdu weekday order strictly: Sunday -> Saturday.
 */
const SAFE_WEEKDAY_SHORT: Record<Language, readonly string[]> = {
  ...WEEKDAY_SHORT,
  ur: ['اتو', 'پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ'],
};

/**
 * Builds a deterministic 42-cell (6x7) month grid starting on Sunday.
 */
export function buildMonthMatrix(year: number, monthIndex: number): CalendarMonthCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startOffset = firstOfMonth.getDay();
  const gridStart = new Date(year, monthIndex, 1 - startOffset);

  const cells: CalendarMonthCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    cells.push({
      isoDate: getLocalIsoDate(d),
      day: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex && d.getFullYear() === year,
    });
  }
  return cells;
}

/**
 * Returns a localized "Month YYYY" label for any supported SUFFAH locale.
 */
export function formatMonthYearLabel(
  year: number,
  monthIndex: number,
  language: Language = 'en',
): string {
  const safeMonth = ((monthIndex % 12) + 12) % 12;
  const names = MONTH_NAMES[language] ?? MONTH_NAMES.en;
  return `${names[safeMonth]} ${year}`;
}

/**
 * Summarizes event types present on a given ISO date for dot indicators & TalkBack.
 */
export function summarizeDayEventTypes(
  events: readonly AcademicCalendarEvent[],
): AcademicCalendarEventType[] {
  const seen = new Set<AcademicCalendarEventType>();
  for (const ev of events) seen.add(ev.type);
  return Array.from(seen);
}

export interface AcademicMonthCalendarProps {
  year: number;
  monthIndex: number;
  selectedDate: string | null;
  todayIso?: string;
  eventsByDate: Record<string, AcademicCalendarEvent[]>;
  onSelectDate: (isoDate: string) => void;
  onChangeMonth: (delta: -1 | 1) => void;
  onJumpToday: () => void;
  onClearSelection?: () => void;
  testID?: string;
}

/**
 * Accessible, zero-dependency Academic Month Calendar integrating timetable classes,
 * live Dars, holidays, exams, and assignments across all six SUFFAH locales & RTL.
 */
export const AcademicMonthCalendar: React.FC<AcademicMonthCalendarProps> = ({
  year,
  monthIndex,
  selectedDate,
  todayIso,
  eventsByDate,
  onSelectDate,
  onChangeMonth,
  onJumpToday,
  onClearSelection,
  testID,
}) => {
  const { language, isRTL, t } = useLanguage();
  const { colors, isDark, radius } = useDesignTokens();
  const effectiveRtl = isRTL || Boolean(I18nManager?.isRTL);
  const currentTodayIso = todayIso ?? getLocalIsoDate(new Date());

  const cells = useMemo(() => buildMonthMatrix(year, monthIndex), [year, monthIndex]);
  const weekdays = SAFE_WEEKDAY_SHORT[language] ?? SAFE_WEEKDAY_SHORT.en;
  const monthLabel = formatMonthYearLabel(year, monthIndex, language);

  const typeColors: Record<AcademicCalendarEventType, string> = useMemo(
    () => ({
      live_class: colors.error,
      exam: colors.warning,
      holiday: isDark ? colors.goldBright : colors.goldText,
      assignment: colors.info,
      class: isDark ? '#34D399' : colors.primary,
      hijri: colors.goldText,
    }),
    [colors, isDark],
  );

  const prevIcon = effectiveRtl ? 'chevron-forward' : 'chevron-back';
  const nextIcon = effectiveRtl ? 'chevron-back' : 'chevron-forward';

  return (
    <View
      testID={testID}
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.lg,
        },
      ]}
    >
      {/* Header Row */}
      <View
        style={[
          styles.headerRow,
          { flexDirection: effectiveRtl ? 'row-reverse' : 'row' },
        ]}
      >
        <TouchableOpacity
          testID="calendar-prev-month"
          onPress={() => onChangeMonth(-1)}
          accessibilityRole="button"
          accessibilityLabel={t('calendar.prevMonth', 'Previous month')}
          style={[styles.navBtn, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, borderRadius: radius.md }]}
        >
          <Ionicons name={prevIcon} size={18} color={colors.textMain} />
        </TouchableOpacity>

        <View style={styles.titleCol}>
          <Text style={[styles.monthTitle, { color: colors.textMain }]} numberOfLines={1}>
            {monthLabel}
          </Text>
        </View>

        <TouchableOpacity
          testID="calendar-today-btn"
          onPress={onJumpToday}
          accessibilityRole="button"
          accessibilityLabel={t('calendar.today', 'Today')}
          style={[styles.todayBtn, { backgroundColor: colors.emeraldTint, borderRadius: radius.md }]}
        >
          <Text style={[styles.todayBtnText, { color: isDark ? colors.goldBright : colors.primary }]}>
            {t('calendar.today', 'Today')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="calendar-next-month"
          onPress={() => onChangeMonth(1)}
          accessibilityRole="button"
          accessibilityLabel={t('calendar.nextMonth', 'Next month')}
          style={[styles.navBtn, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, borderRadius: radius.md }]}
        >
          <Ionicons name={nextIcon} size={18} color={colors.textMain} />
        </TouchableOpacity>
      </View>

      {/* Weekday Labels */}
      <View
        style={[
          styles.weekdayRow,
          { flexDirection: effectiveRtl ? 'row-reverse' : 'row' },
        ]}
      >
        {weekdays.map((wd) => (
          <Text key={wd} style={[styles.weekdayText, { color: colors.textMuted }]}>
            {wd}
          </Text>
        ))}
      </View>

      {/* 6x7 Day Cells */}
      <View style={styles.grid}>
        {[0, 1, 2, 3, 4, 5].map((weekIdx) => (
          <View
            key={String(weekIdx)}
            style={[
              styles.weekRow,
              { flexDirection: effectiveRtl ? 'row-reverse' : 'row' },
            ]}
          >
            {cells.slice(weekIdx * 7, weekIdx * 7 + 7).map((cell) => {
              const dayEvents = eventsByDate[cell.isoDate] ?? [];
              const types = summarizeDayEventTypes(dayEvents);
              const isSelected = selectedDate === cell.isoDate;
              const isToday = cell.isoDate === currentTodayIso;
              const typeSummary = types.map((tp) => tp.replace('_', ' ')).join(', ');
              const a11yLabel =
                dayEvents.length > 0
                  ? `${cell.isoDate}, ${dayEvents.length} ${t('calendar.events', 'events')}: ${typeSummary}`
                  : `${cell.isoDate}${isToday ? `, ${t('calendar.today', 'Today')}` : ''}`;

              return (
                <TouchableOpacity
                  key={cell.isoDate}
                  onPress={() => onSelectDate(cell.isoDate)}
                  accessibilityRole="button"
                  accessibilityLabel={a11yLabel}
                  accessibilityState={{ selected: isSelected }}
                  style={[
                    styles.dayCell,
                    {
                      borderRadius: radius.md,
                      backgroundColor: isSelected
                        ? colors.primary
                        : isToday
                          ? colors.emeraldTint
                          : 'transparent',
                      borderColor: isToday && !isSelected ? colors.goldBorder : 'transparent',
                      borderWidth: isToday && !isSelected ? 1 : 0,
                      opacity: cell.inCurrentMonth ? 1 : 0.38,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayNumber,
                      {
                        color: isSelected
                          ? colors.onPrimary
                          : isToday
                            ? isDark
                              ? colors.goldBright
                              : colors.primary
                            : colors.textMain,
                        fontWeight: isSelected || isToday ? '800' : '600',
                      },
                    ]}
                  >
                    {cell.day}
                  </Text>
                  <View style={styles.dotsRow}>
                    {types.slice(0, 3).map((tp) => (
                      <View
                        key={tp}
                        style={[
                          styles.dot,
                          {
                            backgroundColor: isSelected ? colors.goldBright : typeColors[tp],
                          },
                        ]}
                      />
                    ))}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>

      {/* Legend + Optional Clear Filter */}
      <View
        style={[
          styles.legendBar,
          { borderTopColor: colors.border, flexDirection: effectiveRtl ? 'row-reverse' : 'row' },
        ]}
      >
        <View style={styles.legendItems}>
          {([
            ['class', t('calendar.typeClass', 'Class')],
            ['live_class', t('calendar.typeLive', 'Live')],
            ['exam', t('calendar.typeExam', 'Exam')],
            ['holiday', t('calendar.typeHoliday', 'Holiday')],
            ['assignment', t('calendar.typeTask', 'Task')],
          ] as [AcademicCalendarEventType, string][]).map(([tp, lbl]) => (
            <View key={tp} style={styles.legendChip}>
              <View style={[styles.legendDot, { backgroundColor: typeColors[tp] }]} />
              <Text style={[styles.legendText, { color: colors.textMuted }]}>{lbl}</Text>
            </View>
          ))}
        </View>
        {selectedDate && onClearSelection ? (
          <TouchableOpacity
            onPress={onClearSelection}
            accessibilityRole="button"
            accessibilityLabel={t('calendar.showAll', 'Show all')}
            style={styles.showAllBtn}
          >
            <Text style={[styles.showAllText, { color: isDark ? colors.goldBright : colors.primary }]}>
              {t('calendar.showAll', 'Show all')}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
    gap: 10,
  },
  headerRow: {
    alignItems: 'center',
    gap: 6,
  },
  navBtn: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  monthTitle: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  todayBtn: {
    minHeight: 44,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  weekdayRow: {
    alignItems: 'center',
  },
  weekdayText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
  },
  grid: {
    gap: 4,
  },
  weekRow: {
    alignItems: 'center',
    gap: 2,
  },
  dayCell: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 4,
  },
  dayNumber: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 5,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  legendBar: {
    borderTopWidth: 1,
    paddingTop: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  legendItems: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    flex: 1,
  },
  legendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  showAllBtn: {
    minHeight: 44,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  showAllText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
});
