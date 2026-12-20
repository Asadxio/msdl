import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native', () => ({
  StyleSheet: {
    create: (styles: Record<string, any>) => styles,
    absoluteFillObject: {},
    hairlineWidth: 0.5,
  },
  Platform: {
    OS: 'android',
    select: (map: Record<string, any>) => map.android ?? map.default,
  },
  I18nManager: { isRTL: false },
  useWindowDimensions: () => ({ width: 360, height: 800, scale: 2, fontScale: 1 }),
  View: 'View',
  Text: 'Text',
  TextInput: 'TextInput',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  TouchableOpacity: 'TouchableOpacity',
  Alert: { alert: jest.fn() },
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  selectionAsync: jest.fn().mockResolvedValue(undefined),
  notificationAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn().mockResolvedValue(true),
}));

jest.mock('expo-image', () => ({
  Image: 'Image',
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: null, profile: null }),
}));

jest.mock('@/lib/firebase', () => ({
  auth: {},
  db: {},
  functions: {},
  storage: {},
}));

jest.mock('@/components/share/UniversalShareStudioModal', () => ({
  UniversalShareStudioModal: () => null,
}));

jest.mock('@/components/dashboard/LivePrayerSection', () => ({
  LivePrayerSection: () => null,
}));

import {
  DEEN_HUB_SECTIONS,
  PINNED_DEEN_FAVORITES,
  PINNED_TOOL_IDS,
  PREVIEW_LIMIT_PER_CATEGORY,
  TOTAL_DEEN_HUB_TOOLS,
  getVisibleSectionTools,
  resolveCanonicalQuizRoute,
} from './DeenHubView';
import { parseDailyWisdomContent } from '@/components/dashboard/DailyWisdomCard';
import { DAILY_WISDOM } from '@/constants/wisdomData';
import { ALL_QUICK_ACCESS_SERVICES } from '@/lib/quickAccessData';
import { getUrduFontFamily, translations } from '@/context/LanguageContext';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';
import { DARK_SEMANTIC_COLORS, LIGHT_SEMANTIC_COLORS } from '@/theme/designSystem';

const FRONTEND_ROOT = path.resolve(__dirname, '../..');

function readFrontend(relPath: string): string {
  return fs.readFileSync(path.join(FRONTEND_ROOT, relPath), 'utf8');
}

describe('Home & Deen Hub UX Refinement Regression Suite', () => {
  describe('Deen Hub Information Architecture & Dynamic Counts', () => {
    it('organizes all 23 unique tools across the 4 exact semantic categories', () => {
      expect(DEEN_HUB_SECTIONS.map((s) => s.key)).toEqual([
        'daily_essentials',
        'islamic_learning',
        'daily_practice',
        'community_education',
      ]);
      expect(DEEN_HUB_SECTIONS.map((s) => s.heading)).toEqual([
        'Daily Essentials',
        'Islamic Learning',
        'Daily Practice',
        'Community & Education',
      ]);

      const allTools = DEEN_HUB_SECTIONS.flatMap((s) => s.items);
      const uniqueIds = new Set(allTools.map((t) => t.id));
      expect(TOTAL_DEEN_HUB_TOOLS).toBe(23);
      expect(allTools).toHaveLength(23);
      expect(uniqueIds.size).toBe(23);
      allTools.forEach((tool) => {
        expect(tool.route.startsWith('/')).toBe(true);
      });
    });

    it('excludes pinned favorites from default collapsed previews to avoid repetition', () => {
      for (const sec of DEEN_HUB_SECTIONS) {
        const { visibleItems, hiddenCount } = getVisibleSectionTools(sec, {
          selectedCategory: 'all',
          queryText: '',
          isExpanded: false,
        });
        expect(visibleItems.length).toBeLessThanOrEqual(PREVIEW_LIMIT_PER_CATEGORY);
        visibleItems.forEach((item) => {
          expect(PINNED_TOOL_IDS.has(item.id)).toBe(false);
        });
        expect(visibleItems.length + hiddenCount).toBe(sec.items.length);
      }
    });

    it('reveals all matching items when expanded, filtered by category, or searching', () => {
      const learning = DEEN_HUB_SECTIONS.find((s) => s.key === 'islamic_learning')!;
      expect(
        getVisibleSectionTools(learning, {
          selectedCategory: 'all',
          queryText: '',
          isExpanded: true,
        }).visibleItems
      ).toHaveLength(learning.items.length);

      expect(
        getVisibleSectionTools(learning, {
          selectedCategory: 'islamic_learning',
          queryText: '',
          isExpanded: false,
        }).visibleItems
      ).toHaveLength(learning.items.length);

      expect(
        getVisibleSectionTools(learning, {
          selectedCategory: 'all',
          queryText: 'hadith',
          isExpanded: false,
        }).visibleItems
      ).toHaveLength(learning.items.length);
    });

    it('uses canonical routes and removes duplicate bottom guest CTA', () => {
      expect(resolveCanonicalQuizRoute(false)).toBe('/guest-quiz');
      expect(resolveCanonicalQuizRoute(true)).toBe('/(tabs)/quiz');
      expect(PINNED_DEEN_FAVORITES.find((f) => f.id === 'quran-reader')?.route).toBe('/quran-reader');
      expect(PINNED_DEEN_FAVORITES.find((f) => f.id === 'guest-quiz')?.route).toBe('/guest-quiz');

      const hubSrc = readFrontend('components/deen/DeenHubView.tsx');
      expect(hubSrc).not.toContain('Browse Madrasas & Enroll in Courses');
      expect(hubSrc).toContain("t('deenHub.resetFilters'");
      expect(hubSrc).toContain('accessibilityLiveRegion="polite"');
    });
  });

  describe('Daily Ayah vs Hadith Content Identity', () => {
    it('classifies every Quran entry in DAILY_WISDOM to /quran-reader with exact surah and ayat', () => {
      expect(DAILY_WISDOM.length).toBeGreaterThan(0);
      for (const item of DAILY_WISDOM) {
        const parsed = parseDailyWisdomContent(item.reference);
        expect(parsed.kind).toBe('quran_ayah');
        expect(parsed.surahNumber).toBeGreaterThanOrEqual(1);
        expect(parsed.surahNumber).toBeLessThanOrEqual(114);
        expect(parsed.ayahNumber).toBeGreaterThanOrEqual(1);
        expect(parsed.actionRoute).toBe(
          `/quran-reader?surah=${parsed.surahNumber}&ayat=${parsed.ayahNumber}`
        );
      }
    });

    it('routes Hadith references to /hadith', () => {
      expect(parseDailyWisdomContent('Sahih Bukhari 1')).toEqual({
        kind: 'hadith_or_quote',
        actionRoute: '/hadith',
      });
      expect(parseDailyWisdomContent('Sunan Ibn Majah')).toEqual({
        kind: 'hadith_or_quote',
        actionRoute: '/hadith',
      });
    });
  });

  describe('Purdah Icon, Quick Access Deduplication & Bundled Fonts', () => {
    it('uses radio-outline instead of videocam-outline for audio-only Live Classes', () => {
      const liveClassSvc = ALL_QUICK_ACCESS_SERVICES.find((s) => s.name === 'Live Classes');
      expect(liveClassSvc?.icon).toBe('radio-outline');
      expect(readFrontend('components/dashboard/PremiumWelcomeCard.tsx')).not.toContain('videocam');
    });

    it('keeps only one View all services button in QuickAccessGrid', () => {
      const src = readFrontend('components/dashboard/QuickAccessGrid.tsx');
      expect((src.match(/router\.push\('\/more'\)/g) || [])).toHaveLength(1);
    });

    it('uses bundled NotoNastaliqUrdu font in getUrduFontFamily and AmiriQuran on Home/Deen/Wisdom', () => {
      expect(getUrduFontFamily()).toBe(SUFFAH_FONT_FAMILIES.urduRegular);
      expect(readFrontend('components/dashboard/DailyWisdomCard.tsx')).toContain(
        'SUFFAH_FONT_FAMILIES.quranArabic'
      );
      expect(readFrontend('components/deen/DeenHubView.tsx')).toContain(
        'SUFFAH_FONT_FAMILIES.quranArabic'
      );
      expect(readFrontend('app/(tabs)/index.tsx')).toContain('SUFFAH_FONT_FAMILIES.quranArabic');
      expect(readFrontend('app/(tabs)/index.tsx')).toContain('<DailyWisdomCard');
      expect(readFrontend('app/(tabs)/index.tsx')).toContain('{islamicGreeting}');
    });
  });

  describe('Dark Mode Tokens, Accessibility & 6-Locale Parity', () => {
    it('uses semantic design tokens and never disables font scaling across modified screens', () => {
      const files = [
        'app/(tabs)/index.tsx',
        'app/(tabs)/_layout.tsx',
        'components/deen/DeenHubView.tsx',
        'components/dashboard/DailyWisdomCard.tsx',
        'components/dashboard/QuickAccessGrid.tsx',
        'components/dashboard/PremiumWelcomeCard.tsx',
        'components/dashboard/StudentLearningCard.tsx',
        'components/dashboard/StudentTodayHeroCard.tsx',
      ];
      for (const rel of files) {
        const src = readFrontend(rel);
        expect(src).toContain('useDesignTokens');
        expect(src).not.toContain('allowFontScaling={false}');
      }
      expect(LIGHT_SEMANTIC_COLORS.goldText).toBe('#8A631A');
      expect(DARK_SEMANTIC_COLORS.goldText).toBe('#FCD34D');
      expect(readFrontend('app/(tabs)/_layout.tsx')).toContain(
        'isDark ? colors.goldBright : colors.primary'
      );
    });

    it('maintains 100% recursive key parity across all 6 locales including new home & deenHub keys', () => {
      const collectKeys = (obj: Record<string, any>, prefix = ''): string[] =>
        Object.entries(obj)
          .flatMap(([k, v]) =>
            v && typeof v === 'object' && !Array.isArray(v)
              ? collectKeys(v, prefix ? `${prefix}.${k}` : k)
              : [prefix ? `${prefix}.${k}` : k]
          )
          .sort();

      const enKeys = collectKeys(translations.en as Record<string, any>);
      expect(enKeys).toContain('home.dailyAyah');
      expect(enKeys).toContain('home.readSurah');
      expect(enKeys).toContain('deenHub.catDailyEssentials');
      expect(enKeys).toContain('deenHub.catIslamicLearning');
      expect(enKeys).toContain('deenHub.catDailyPractice');
      expect(enKeys).toContain('deenHub.catCommunityEducation');

      for (const lang of ['ur', 'roman_ur', 'ar', 'kn', 'hi'] as const) {
        expect(collectKeys(translations[lang] as Record<string, any>)).toEqual(enKeys);
      }
    });
  });
});
