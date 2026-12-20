import fs from 'fs';
import path from 'path';

// Mock React Native & Expo dependencies cleanly for the Node Jest preset.
jest.mock('react-native', () => ({
  Animated: {
    Value: jest.fn(() => ({ setValue: jest.fn() })),
    View: 'Animated.View',
    loop: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })),
    sequence: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })),
    timing: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })),
  },
  I18nManager: { isRTL: false },
  Platform: { OS: 'android', select: (obj: Record<string, unknown>) => obj.android ?? obj.default },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: <T,>(styles: T): T => styles },
  Text: 'Text',
  TextInput: 'TextInput',
  TouchableOpacity: 'TouchableOpacity',
  View: 'View',
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/context/ThemeContext', () => ({
  useTheme: () => ({ isDark: false, reduceMotion: false, colors: {} }),
}));
jest.mock('@/theme/designSystem', () => ({
  useDesignTokens: () => ({
    isDark: false,
    colors: {
      primary: '#075B49',
      onPrimary: '#FFFFFF',
      goldText: '#8A631A',
      goldBright: '#D8C28A',
      goldBorder: '#E5CE95',
      emeraldTint: 'rgba(7,91,73,0.08)',
      surface: '#FFFFFF',
      surfaceAlt: '#F2EFE8',
      border: '#E2E8E4',
      textMain: '#12332A',
      textMuted: '#60736B',
      error: '#DC2626',
      errorBg: '#FEF2F2',
      success: '#059669',
      successBg: '#ECFDF5',
      warning: '#B45309',
      info: '#1D4ED8',
    },
    radius: { sm: 6, md: 10, lg: 16, xl: 20, full: 999 },
  }),
}));

import { sanitizeOtpValue, distributeOtpPaste } from './OtpCodeInput';
import { clampProgressPercent, formatProgressAccessibilityText } from './ProgressIndicator';
import { resolveSegmentedActiveIndex } from './SegmentedControl';
import { computeChartBarRatio, buildChartAccessibilitySummary } from './AccessibleBarChart';
import {
  buildMonthMatrix,
  formatMonthYearLabel,
  summarizeDayEventTypes,
} from '@/components/calendar/AcademicMonthCalendar';
import { translations, type Language } from '@/context/LanguageContext';

const FRONTEND_ROOT = path.resolve(__dirname, '../..');

function readFrontend(relPath: string): string {
  return fs.readFileSync(path.join(FRONTEND_ROOT, relPath), 'utf8');
}

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const key of Object.keys(obj).sort()) {
    const val = obj[key];
    const full = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      keys.push(...collectKeys(val as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  }
  return keys;
}

describe('ExpoKit Six-Component SUFFAH Integration', () => {
  describe('1. Zero react-native-svg & no duplicate KitProvider', () => {
    const newFiles = [
      'components/ui/SkeletonShimmer.tsx',
      'components/ui/OtpCodeInput.tsx',
      'components/ui/ProgressIndicator.tsx',
      'components/ui/SegmentedControl.tsx',
      'components/ui/AccessibleBarChart.tsx',
      'components/calendar/AcademicMonthCalendar.tsx',
    ];

    it('uses pure React Native primitives without react-native-svg or KitProvider', () => {
      for (const rel of newFiles) {
        const src = readFrontend(rel);
        expect(src).not.toMatch(/from\s+['"]react-native-svg['"]/);
        expect(src).not.toMatch(/import\s+.*KitProvider/);
        expect(src).not.toContain('allowFontScaling={false}');
      }
    });
  });

  describe('2. Skeleton Loaders', () => {
    it('exports all layout-matched skeletons and honors reduceMotion', () => {
      const skelSrc = readFrontend('components/ui/SkeletonShimmer.tsx');
      expect(skelSrc).toContain('reduceMotion');
      expect(skelSrc).toContain('LibraryBookCardSkeleton');
      expect(skelSrc).toContain('CourseDetailSkeleton');
      expect(skelSrc).toContain('DashboardHeroSkeleton');
      expect(skelSrc).toContain('AdminMetricsSkeleton');
      expect(skelSrc).toContain('accessibilityElementsHidden');
    });

    it('wires skeletons into Home/Student, Courses, Course Detail, Library, and Admin', () => {
      expect(readFrontend('components/dashboard/StudentLearningCard.tsx')).toContain('DashboardHeroSkeleton');
      expect(readFrontend('app/(tabs)/courses.tsx')).toContain('CourseCardSkeleton');
      expect(readFrontend('app/course/[id].tsx')).toContain('CourseDetailSkeleton');
      expect(readFrontend('app/(tabs)/library.tsx')).toContain('LibraryBookCardSkeleton');
      expect(readFrontend('components/admin/AdminDashboard.tsx')).toContain('AdminMetricsSkeleton');
    });
  });

  describe('3. OTP / PIN Code Input', () => {
    it('sanitizes pasted text, preserves digits only, and enforces bounds', () => {
      expect(sanitizeOtpValue(' 12-34 56! ', 6)).toBe('123456');
      expect(sanitizeOtpValue('9876543210', 6)).toBe('987654');
      expect(sanitizeOtpValue('abc', 4)).toBe('');
      expect(distributeOtpPaste('OTP: 482-910', 6)).toEqual(['4', '8', '2', '9', '1', '0']);
    });

    it('locks numeric digit order to LTR, exposes sms-otp hints, and preserves variable-length Taharat PIN', () => {
      const otpSrc = readFrontend('components/ui/OtpCodeInput.tsx');
      expect(otpSrc).toContain("direction: 'ltr'");
      expect(otpSrc).toContain('sms-otp');
      expect(otpSrc).toContain('oneTimeCode');
      expect(otpSrc).toContain('minHeight: 48');

      const taharatSrc = readFrontend('app/taharat-tracker.tsx');
      expect(taharatSrc).toContain('OtpCodeInput');
      expect(taharatSrc).toContain('maxLength={12}');
      expect(taharatSrc).toContain('verifyTaharatPin');
    });
  });

  describe('4. Progress Indicators', () => {
    it('clamps progress percentages safely against invalid/overflowing inputs', () => {
      expect(clampProgressPercent(4, 8)).toBe(50);
      expect(clampProgressPercent(120, 100)).toBe(100);
      expect(clampProgressPercent(-5, 100)).toBe(0);
      expect(clampProgressPercent(5, 0)).toBe(5);
      expect(clampProgressPercent(Number.NaN, 10)).toBe(0);
      expect(formatProgressAccessibilityText('Tajweed', 3, 4)).toBe('Tajweed: 75%');
    });

    it('integrates ProgressIndicator into Course, Lesson, Student, Quiz, and Progress screens', () => {
      expect(readFrontend('components/course/CourseOverviewTab.tsx')).toContain('ProgressIndicator');
      expect(readFrontend('components/course/CourseCurriculumTab.tsx')).toContain('ProgressIndicator');
      expect(readFrontend('components/dashboard/StudentLearningCard.tsx')).toContain('ProgressIndicator');
      expect(readFrontend('app/(tabs)/courses.tsx')).toContain('ProgressIndicator');
      expect(readFrontend('app/guest-quiz.tsx')).toContain('ProgressIndicator');
      expect(readFrontend('app/(tabs)/quiz.tsx')).toContain('ProgressIndicator');
      expect(readFrontend('app/(tabs)/progress.tsx')).toContain('ProgressIndicator');
    });
  });

  describe('5. Segmented Controls', () => {
    it('resolves active index safely and enforces >= 44dp touch targets', () => {
      const options = [
        { value: 'all', label: 'All' },
        { value: 'popular', label: 'Popular' },
        { value: 'recommended', label: 'Recommended' },
      ] as const;
      expect(resolveSegmentedActiveIndex(options, 'popular')).toBe(1);
      expect(resolveSegmentedActiveIndex(options, 'missing' as never)).toBe(-1);

      const segSrc = readFrontend('components/ui/SegmentedControl.tsx');
      expect(segSrc).toContain('minHeight: 44');
      expect(segSrc).toContain('accessibilityRole="tablist"');
      expect(segSrc).toContain('accessibilityRole="tab"');
      expect(segSrc).toContain('I18nManager?.isRTL');
    });

    it('upgrades Courses, Library, Recordings, Timetable, and Analytics filters', () => {
      expect(readFrontend('app/(tabs)/courses.tsx')).toContain('SegmentedControl');
      expect(readFrontend('app/(tabs)/library.tsx')).toContain('SegmentedControl');
      expect(readFrontend('components/recordings/RecordingsFilterBar.tsx')).toContain('SegmentedControl');
      expect(readFrontend('app/timetable.tsx')).toContain('SegmentedControl');
      expect(readFrontend('app/admin/analytics.tsx')).toContain('SegmentedControl');
    });
  });

  describe('6. Accessible Admin Charts', () => {
    it('computes safe bar ratios and screen-reader summaries for zero/empty/valid datasets', () => {
      expect(computeChartBarRatio(25, 100)).toBe(0.25);
      expect(computeChartBarRatio(0, 0)).toBe(0);
      expect(computeChartBarRatio(-10, 50)).toBe(0);
      expect(computeChartBarRatio(Number.NaN, 50)).toBe(0);

      expect(buildChartAccessibilitySummary('Attendance', [])).toBe('Attendance: No data available.');
      expect(
        buildChartAccessibilitySummary('Attendance', [
          { key: 'p', label: 'Present', value: 0 },
        ]),
      ).toBe('Attendance: All values are zero.');
      expect(
        buildChartAccessibilitySummary('Attendance', [
          { key: 'p', label: 'Present', value: 18 },
          { key: 'a', label: 'Absent', value: 2 },
        ]),
      ).toBe('Attendance. Present 18, Absent 2.');
    });

    it('wires verified charts into AdminDashboard and Admin Analytics without fabricating admissions/exam data', () => {
      const dashSrc = readFrontend('components/admin/AdminDashboard.tsx');
      const analyticsSrc = readFrontend('app/admin/analytics.tsx');
      expect(dashSrc).toContain('AccessibleBarChart');
      expect(dashSrc).toContain('admin-overview-chart');
      expect(dashSrc).toContain('admin-course-dist-chart');
      expect(analyticsSrc).toContain('analytics-users-chart');
      expect(analyticsSrc).toContain('analytics-attendance-chart');
      expect(analyticsSrc).toContain('analytics-revenue-chart');
    });
  });

  describe('7. Academic Month Calendar & 6-Locale Parity', () => {
    it('builds a deterministic 42-cell month matrix with accurate month boundaries', () => {
      const cells = buildMonthMatrix(2026, 11); // December 2026
      expect(cells).toHaveLength(42);
      const inMonth = cells.filter((c) => c.inCurrentMonth);
      expect(inMonth).toHaveLength(31);
      expect(inMonth[0].isoDate).toBe('2026-12-01');
      expect(inMonth[30].isoDate).toBe('2026-12-31');
      // Dec 1, 2026 is Tuesday -> 2 leading days from November
      expect(cells[0].inCurrentMonth).toBe(false);
      expect(cells[2].isoDate).toBe('2026-12-01');
    });

    it('formats month labels for all 6 locales and deduplicates event indicator types', () => {
      const locales: Language[] = ['en', 'ur', 'roman_ur', 'ar', 'kn', 'hi'];
      for (const lang of locales) {
        const label = formatMonthYearLabel(2026, 11, lang);
        expect(label).toContain('2026');
        expect(label.length).toBeGreaterThan(6);
      }

      const types = summarizeDayEventTypes([
        { id: '1', date: '2026-12-21', title: 'A', subtitle: '', type: 'class', sortMinutes: 1 },
        { id: '2', date: '2026-12-21', title: 'B', subtitle: '', type: 'class', sortMinutes: 2 },
        { id: '3', date: '2026-12-21', title: 'C', subtitle: '', type: 'exam', sortMinutes: 3 },
      ]);
      expect(types).toEqual(['class', 'exam']);
    });

    it('keeps 100% recursive key parity across all 6 locales including calendar keys', () => {
      const baseKeys = collectKeys(translations.en as Record<string, unknown>);
      expect(baseKeys).toContain('calendar.prevMonth');
      expect(baseKeys).toContain('calendar.noEventsForDate');
      const locales: Language[] = ['ur', 'roman_ur', 'ar', 'kn', 'hi'];
      for (const lang of locales) {
        expect(collectKeys(translations[lang] as Record<string, unknown>)).toEqual(baseKeys);
      }
    });

    it('integrates AcademicMonthCalendar inside timetable Calendar tab with RTL & 44dp controls', () => {
      const calSrc = readFrontend('components/calendar/AcademicMonthCalendar.tsx');
      expect(calSrc).toContain('width: 44');
      expect(calSrc).toContain('minHeight: 44');
      expect(calSrc).toContain('I18nManager?.isRTL');
      expect(readFrontend('app/timetable.tsx')).toContain('AcademicMonthCalendar');
    });
  });
});
