import React, { useMemo, useState } from 'react';
import {
  I18nManager,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBackOrReplace } from '@/lib/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { formatHijri } from '@/lib/hijriFormat';
import { LivePrayerSection } from '@/components/dashboard/LivePrayerSection';
import { DailyWisdomCard } from '@/components/dashboard/DailyWisdomCard';
import { DAILY_WISDOM } from '@/constants/wisdomData';
import { useDesignTokens } from '@/theme/designSystem';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';

export type HubTool = {
  id: string;
  title: string;
  sub: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  route: string;
};

export type HubCategoryKey =
  | 'daily_essentials'
  | 'islamic_learning'
  | 'daily_practice'
  | 'community_education';

export type HubSection = {
  key: HubCategoryKey;
  labelKey: string;
  shortLabel: string;
  heading: string;
  items: HubTool[];
};

export const PREVIEW_LIMIT_PER_CATEGORY = 3;

export function resolveCanonicalQuizRoute(isAuthenticated: boolean): string {
  return isAuthenticated ? '/(tabs)/quiz' : '/guest-quiz';
}

export const PINNED_DEEN_FAVORITES: HubTool[] = [
  {
    id: 'quran-reader',
    title: 'Quran',
    sub: 'Read & Listen',
    icon: 'book',
    color: '#075B49',
    route: '/quran-reader',
  },
  {
    id: 'qibla',
    title: 'Qibla',
    sub: 'Compass',
    icon: 'compass',
    color: '#B45309',
    route: '/qibla',
  },
  {
    id: 'tasbeeh',
    title: 'Tasbeeh',
    sub: 'Dhikr',
    icon: 'finger-print',
    color: '#059669',
    route: '/tasbeeh',
  },
  {
    id: 'guest-quiz',
    title: 'Quiz',
    sub: 'Self-Test',
    icon: 'help-circle',
    color: '#D97706',
    route: '/guest-quiz',
  },
];

export const PINNED_TOOL_IDS = new Set(PINNED_DEEN_FAVORITES.map((fav) => fav.id));

/**
 * All 26 Deen Hub tools organized into 4 semantic categories (zero features removed):
 * - Daily Essentials (4)
 * - Islamic Learning (9)
 * - Daily Practice (8)
 * - Community & Education (5)
 */
export const DEEN_HUB_SECTIONS: HubSection[] = [
  {
    key: 'daily_essentials',
    labelKey: 'deenHub.catDailyEssentials',
    shortLabel: 'Daily Essentials',
    heading: 'Daily Essentials',
    items: [
      {
        id: 'prayer',
        title: 'Prayer Times & Alarms',
        sub: 'Accurate local Salah schedule, Sehri/Iftar & Makruh times',
        icon: 'time-outline',
        color: '#0284C7',
        route: '/prayer-times',
      },
      {
        id: 'qibla',
        title: 'Qibla Compass',
        sub: 'Live Kaaba direction & distance finder',
        icon: 'compass-outline',
        color: '#B45309',
        route: '/qibla',
      },
      {
        id: 'quran-reader',
        title: 'Quran Karim',
        sub: 'Arabic, Roman Urdu & Urdu translation with offline Surahs',
        icon: 'book-outline',
        color: '#075B49',
        route: '/quran-reader',
      },
      {
        id: 'tasbeeh',
        title: 'Digital Tasbeeh',
        sub: 'SubhanAllah, Alhamdulillah, Allahu Akbar & custom Dhikr',
        icon: 'finger-print-outline',
        color: '#059669',
        route: '/tasbeeh',
      },
    ],
  },
  {
    key: 'islamic_learning',
    labelKey: 'deenHub.catIslamicLearning',
    shortLabel: 'Islamic Learning',
    heading: 'Islamic Learning',
    items: [
      {
        id: 'quran-tracker',
        title: 'Quran Khatam & Tracker',
        sub: 'Track daily Para/Surah reading & Khatam progress',
        icon: 'bookmark-outline',
        color: '#075B49',
        route: '/quran',
      },
      {
        id: 'hadith',
        title: 'Hadith Library',
        sub: 'Sahih Bukhari, Muslim, Abu Dawud, Tirmidhi & more',
        icon: 'library-outline',
        color: '#7C3AED',
        route: '/hadith',
      },
      {
        id: 'guest-quiz',
        title: 'Islamic Practice Quiz',
        sub: 'Self-test Wudu, Salah, Zakat & Seerah offline anytime',
        icon: 'help-circle-outline',
        color: '#D97706',
        route: '/guest-quiz',
      },
      {
        id: 'flashcards',
        title: 'Islamic Flashcards',
        sub: 'Memorize Duas, Hadiths & Fiqh essentials at your own pace',
        icon: 'layers-outline',
        color: '#0D9488',
        route: '/flashcards',
      },
      {
        id: 'kalmas',
        title: 'Six Kalmas',
        sub: 'Arabic text, transliteration, Urdu & English meanings',
        icon: 'star-outline',
        color: '#B45309',
        route: '/six-kalmas',
      },
      {
        id: 'asma',
        title: 'Asma-ul-Husna',
        sub: '99 Beautiful Names of Allah with meanings & audio',
        icon: 'sparkles-outline',
        color: '#059669',
        route: '/asma-ul-husna',
      },
      {
        id: 'asma-nabi',
        title: 'Asma-un-Nabi (ﷺ) & Seerah Timeline',
        sub: '99 Blessed Names & Makki / Madani life milestones',
        icon: 'ribbon-outline',
        color: '#B45309',
        route: '/asma-un-nabi',
      },
      {
        id: 'hadeeth-enc',
        title: 'HadeethEnc Sharh & Verification',
        sub: 'Authentic Hadith grades & explanations in Ur/Hi/Kn/En/Ar',
        icon: 'shield-checkmark-outline',
        color: '#075B49',
        route: '/hadeeth-enc',
      },
      {
        id: 'islamhouse-library',
        title: 'IslamHouse Global Library',
        sub: 'Verified PDFs, articles, fatwas & audio in 5 languages',
        icon: 'globe-outline',
        color: '#0F766E',
        route: '/islamhouse-library',
      },
    ],
  },
  {
    key: 'daily_practice',
    labelKey: 'deenHub.catDailyPractice',
    shortLabel: 'Daily Practice',
    heading: 'Daily Practice',
    items: [
      {
        id: 'duas',
        title: 'Hisn al-Muslim Duas',
        sub: 'Authentic daily Masnoon supplications with repeat counter',
        icon: 'heart-outline',
        color: '#DB2777',
        route: '/duas',
      },
      {
        id: 'salah-guide',
        title: 'Salah Step Guide',
        sub: "Step-by-step visual & audio prayer guide (Hanafi & Shafi'i)",
        icon: 'body-outline',
        color: '#4F46E5',
        route: '/salah-guide',
      },
      {
        id: 'azaan',
        title: 'Azaan Audio Collection',
        sub: 'Makkah, Madinah, Al-Aqsa & Alafasy Azaans',
        icon: 'mic-outline',
        color: '#EA580C',
        route: '/azaan-audio',
      },
      {
        id: 'radio',
        title: 'Live Islamic Radio (24/7)',
        sub: 'Stream Haramain, Urdu Quran translation & reciters',
        icon: 'radio-outline',
        color: '#059669',
        route: '/islamic-radio',
      },
      {
        id: 'calendar',
        title: 'Hijri Calendar & Islamic Dates',
        sub: 'Moon phases, fasting reminders & blessed Islamic dates',
        icon: 'calendar-number-outline',
        color: '#7C3AED',
        route: '/islamic-calendar',
      },
      {
        id: 'muhasabah',
        title: 'Muhasabah & Sadaqah Journal',
        sub: 'Private daily self-accountability & charity log',
        icon: 'heart-circle-outline',
        color: '#075B49',
        route: '/muhasabah',
      },
      {
        id: 'taharat',
        title: 'Taharat Tracker (100% Private)',
        sub: 'On-device private Islamic purity & Fiqh cycle tracker',
        icon: 'water-outline',
        color: '#DB2777',
        route: '/taharat-tracker',
      },
      {
        id: 'masjids',
        title: 'Nearby Masjids & Halal Compass',
        sub: 'Find nearby mosques & halal places around you',
        icon: 'location-outline',
        color: '#0F766E',
        route: '/nearby-masjids',
      },
    ],
  },
  {
    key: 'community_education',
    labelKey: 'deenHub.catCommunityEducation',
    shortLabel: 'Community & Education',
    heading: 'Community & Education',
    items: [
      {
        id: 'islamic-dash',
        title: 'Daily Ibadat Dashboard',
        sub: 'All daily Sunnah & reflection habits in one place',
        icon: 'apps-outline',
        color: '#075B49',
        route: '/islamic-dashboard',
      },
      {
        id: 'zakat',
        title: 'Zakat & Nisab Calculator',
        sub: 'Calculate Zakat at 2.5% with live Gold/Silver Nisab',
        icon: 'calculator-outline',
        color: '#D97706',
        route: '/zakat',
      },
      {
        id: 'wirasat',
        title: 'Wirasat (Mirath) Calculator',
        sub: "Qur'anic Islamic inheritance share guide",
        icon: 'pie-chart-outline',
        color: '#4F46E5',
        route: '/wirasat',
      },
      {
        id: 'umrah',
        title: 'Umrah & Hajj Guide + Tawaf Counter',
        sub: 'Step-by-step Makkah/Madinah rituals & 7-round counter',
        icon: 'cube-outline',
        color: '#059669',
        route: '/umrah-hajj',
      },
      {
        id: 'halal-checker',
        title: 'Halal E-Number & Barcode Checker',
        sub: 'Check E-numbers offline or Open Food Facts barcode (no camera)',
        icon: 'nutrition-outline',
        color: '#075B49',
        route: '/halal-checker',
      },
    ],
  },
];

export const TOTAL_DEEN_HUB_TOOLS = DEEN_HUB_SECTIONS.reduce(
  (sum, sec) => sum + sec.items.length,
  0
);

export function getVisibleSectionTools(
  section: HubSection,
  opts: {
    selectedCategory: 'all' | HubCategoryKey;
    queryText: string;
    isExpanded: boolean;
  }
): { visibleItems: HubTool[]; hiddenCount: number } {
  const q = opts.queryText.trim().toLowerCase();
  if (q.length > 0 || opts.selectedCategory !== 'all' || opts.isExpanded) {
    return { visibleItems: section.items, hiddenCount: 0 };
  }
  // In default collapsed preview, omit tools already shown in PINNED_DEEN_FAVORITES.
  const nonPinned = section.items.filter((item) => !PINNED_TOOL_IDS.has(item.id));
  const visibleItems = nonPinned.slice(0, PREVIEW_LIMIT_PER_CATEGORY);
  const hiddenCount = Math.max(0, section.items.length - visibleItems.length);
  return { visibleItems, hiddenCount };
}

export interface DeenHubViewProps {
  insideTabs?: boolean;
}

export function DeenHubView({ insideTabs = false }: DeenHubViewProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const { t, isRTL, isNastaliq } = useLanguage();
  const { colors, radius, typography, spacing, isDark } = useDesignTokens();
  const { width, fontScale } = useWindowDimensions();

  const [selectedCategory, setSelectedCategory] = useState<'all' | HubCategoryKey>('all');
  const [queryText, setQueryText] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<Partial<Record<HubCategoryKey, boolean>>>({});

  const rtlActive = isRTL || Boolean(I18nManager?.isRTL);
  const forwardChevron = rtlActive ? 'chevron-back' : 'chevron-forward';
  const backIcon = rtlActive ? 'arrow-forward' : 'arrow-back';
  const twoColFavs = width < 390 || fontScale >= 1.2;
  const isLargeFont = fontScale >= 1.2;
  const fontScaleKey = Math.round(fontScale * 100);
  const primaryAccent = isDark ? colors.goldBright : colors.primary;
  const canonicalQuizRoute = resolveCanonicalQuizRoute(Boolean(user));

  const hijriToday = formatHijri(new Date());
  const todayWisdom = useMemo(() => {
    const now = new Date();
    const startOfYear = new Date(now.getFullYear(), 0, 0);
    const dayOfYear = Math.floor((now.getTime() - startOfYear.getTime()) / 86_400_000);
    return DAILY_WISDOM[dayOfYear % DAILY_WISDOM.length];
  }, []);

  const filteredSections = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return DEEN_HUB_SECTIONS.filter(
      (sec) => selectedCategory === 'all' || sec.key === selectedCategory
    )
      .map((sec) => ({
        ...sec,
        items: q
          ? sec.items.filter(
              (item) =>
                item.title.toLowerCase().includes(q) || item.sub.toLowerCase().includes(q)
            )
          : sec.items,
      }))
      .filter((sec) => sec.items.length > 0);
  }, [queryText, selectedCategory]);

  const matchedCount = useMemo(
    () => filteredSections.reduce((sum, sec) => sum + sec.items.length, 0),
    [filteredSections]
  );

  const toggleExpanded = (key: HubCategoryKey) => {
    setExpandedCategories((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const resolveToolRoute = (tool: HubTool) =>
    tool.id === 'guest-quiz' ? canonicalQuizRoute : tool.route;

  return (
    <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
      <View
        key={`deen-hdr-${fontScaleKey}`}
        style={[
          styles.header,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        {!insideTabs && (router.canGoBack() || user) ? (
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: colors.surfaceAlt }]}
            onPress={() => goBackOrReplace(router, user ? '/auth/pending' : '/select-madrasa')}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name={backIcon} size={22} color={colors.textMain} />
          </TouchableOpacity>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[typography.h3, { color: colors.textMain }]} numberOfLines={1}>
            {t('deenHub.title', 'Suffah Daily Deen Hub')} • صُـفَّـة
          </Text>
          <Text
            style={[
              styles.headerSub,
              {
                color: colors.textMuted,
                fontFamily: isNastaliq ? SUFFAH_FONT_FAMILIES.urduRegular : undefined,
              },
            ]}
            numberOfLines={1}
          >
            {hijriToday} • {TOTAL_DEEN_HUB_TOOLS} {t('deenHub.toolsSubtitle', 'Daily Islamic Tools')}
          </Text>
        </View>
        {!user ? (
          <TouchableOpacity
            style={[
              styles.loginPill,
              { backgroundColor: isDark ? colors.emeraldTint : colors.successBg, borderColor: primaryAccent },
            ]}
            onPress={() => router.push('/auth/login')}
            accessibilityRole="button"
            accessibilityLabel={t('deenHub.login', 'Login')}
          >
            <Ionicons name="log-in-outline" size={16} color={primaryAccent} />
            <Text style={[styles.loginPillText, { color: primaryAccent }]}>
              {t('deenHub.login', 'Login')}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          {
            padding: spacing.md,
            paddingBottom: (insideTabs ? 96 : 42) + insets.bottom,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <LivePrayerSection noHorizontalMargin />

        {/* Pinned Quick Favorites (responsive 2x2 on 360dp / large fontScale) */}
        <View
          key={`deen-fav-${fontScaleKey}`}
          style={[styles.favGrid, twoColFavs && styles.favGridWrap]}
        >
          {PINNED_DEEN_FAVORITES.map((fav) => (
            <Pressable
              key={fav.id}
              onPress={() => router.push(resolveToolRoute(fav) as any)}
              accessibilityRole="button"
              accessibilityLabel={`${fav.title} — ${fav.sub}`}
              style={({ pressed }) => [
                styles.favCard,
                twoColFavs && styles.favCardTwoCol,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={[styles.favIconWrap, { backgroundColor: fav.color + '18' }]}>
                <Ionicons name={fav.icon} size={20} color={isDark ? colors.goldBright : fav.color} />
              </View>
              <Text
                style={[styles.favTitle, { color: colors.textMain }]}
                numberOfLines={isLargeFont ? 2 : 1}
              >
                {fav.title}
              </Text>
              <Text
                style={[styles.favSub, { color: colors.textMuted }]}
                numberOfLines={isLargeFont ? 2 : 1}
              >
                {fav.sub}
              </Text>
            </Pressable>
          ))}
        </View>

        <DailyWisdomCard
          arabic={todayWisdom.arabic}
          translation={todayWisdom.translation}
          reference={todayWisdom.reference}
          noHorizontalMargin
        />

        {/* Single Guest Hero CTA (removed duplicate bottom CTA) */}
        {!user ? (
          <View
            style={[
              styles.heroCard,
              {
                marginTop: spacing.md,
                backgroundColor: colors.emeraldDeep,
                borderColor: colors.secondary,
                borderRadius: radius.lg,
              },
            ]}
          >
            <Text style={[styles.heroArabic, { color: colors.goldBright }]}>
              خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ
            </Text>
            <Text style={styles.heroText}>
              Use all {TOTAL_DEEN_HUB_TOOLS} daily Quran, Namaz, Qibla, Hadith, Zakat &amp; self-learning tools completely free — no account or madrasa admission required. Join live Ustaadh courses anytime.
            </Text>
            <View style={styles.heroActionRow}>
              <TouchableOpacity
                style={[styles.heroActionPrimary, { backgroundColor: colors.goldBright }]}
                onPress={() => router.push('/select-madrasa')}
                accessibilityRole="button"
                accessibilityLabel={t('deenHub.joinCourses', 'Join courses or madrasa')}
              >
                <Ionicons name="school-outline" size={16} color={colors.emeraldDeep} />
                <Text
                  style={[styles.heroActionPrimaryText, { color: colors.emeraldDeep }]}
                  numberOfLines={1}
                >
                  {t('deenHub.joinCourses', 'Join Courses / Madrasa')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.heroActionSecondary, { borderColor: colors.goldBright }]}
                onPress={() => router.push('/register-madrasa')}
                accessibilityRole="button"
                accessibilityLabel={t('deenHub.startMadrasa', 'Start your own madrasa')}
              >
                <Ionicons name="add-circle-outline" size={16} color={colors.goldBright} />
                <Text
                  style={[styles.heroActionSecondaryText, { color: colors.goldBright }]}
                  numberOfLines={1}
                >
                  {t('deenHub.startMadrasa', 'Start Madrasa')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* Search + 4-Category Filter Bar */}
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.md,
              marginTop: spacing.md,
            },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            value={queryText}
            onChangeText={setQueryText}
            placeholder={t('deenHub.searchPlaceholder', 'Search Quran, Qibla, Zakat, Duas, Trackers...')}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Search Islamic tools"
            style={[
              styles.searchInput,
              { color: colors.textMain, textAlign: rtlActive ? 'right' : 'left' },
            ]}
          />
          {queryText.length > 0 ? (
            <Pressable
              onPress={() => setQueryText('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              style={styles.clearBtn}
            >
              <Ionicons name="close-circle" size={20} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {[
            {
              key: 'all' as const,
              label: `${t('deenHub.all', 'All')} (${TOTAL_DEEN_HUB_TOOLS})`,
            },
            ...DEEN_HUB_SECTIONS.map((s) => ({
              key: s.key,
              label: `${t(s.labelKey, s.shortLabel)} (${s.items.length})`,
            })),
          ].map((chip) => {
            const active = selectedCategory === chip.key;
            return (
              <Pressable
                key={chip.key}
                onPress={() => setSelectedCategory(chip.key)}
                accessibilityRole="button"
                accessibilityLabel={`Filter Deen Hub tools by ${chip.label}`}
                accessibilityState={{ selected: active }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: radius.full,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? colors.onPrimary : colors.textMain },
                  ]}
                  numberOfLines={1}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {(queryText.trim().length > 0 || selectedCategory !== 'all') && (
          <Text
            style={[styles.liveCountText, { color: colors.textMuted }]}
            accessibilityLiveRegion="polite"
          >
            {matchedCount} {matchedCount === 1 ? 'tool' : 'tools'} found
          </Text>
        )}

        {filteredSections.length === 0 ? (
          <View
            style={[
              styles.emptyStateBox,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.md,
              },
            ]}
          >
            <Ionicons name="search-outline" size={28} color={colors.textMuted} />
            <Text style={[styles.emptyStateTitle, { color: colors.textMain }]}>
              {t('deenHub.noMatches', 'No tools match your search.')}
            </Text>
            <TouchableOpacity
              style={[
                styles.resetBtn,
                { backgroundColor: colors.primary, borderRadius: radius.md },
              ]}
              onPress={() => {
                setQueryText('');
                setSelectedCategory('all');
              }}
              accessibilityRole="button"
              accessibilityLabel={t('deenHub.resetFilters', 'Reset Filters')}
            >
              <Text style={styles.resetBtnText}>
                {t('deenHub.resetFilters', 'Reset Filters')}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          filteredSections.map((section) => {
            const isExpanded = Boolean(expandedCategories[section.key]);
            const { visibleItems, hiddenCount } = getVisibleSectionTools(section, {
              selectedCategory,
              queryText,
              isExpanded,
            });
            const canToggle =
              queryText.trim().length === 0 &&
              selectedCategory === 'all' &&
              (hiddenCount > 0 || isExpanded);
            const localizedHeading = t(section.labelKey, section.heading);

            return (
              <View key={section.key} style={styles.sectionBlock}>
                <View style={styles.sectionHeaderRow}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      {
                        color: primaryAccent,
                        fontFamily: isNastaliq ? SUFFAH_FONT_FAMILIES.urduRegular : undefined,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {localizedHeading} ({section.items.length})
                  </Text>

                  {canToggle ? (
                    <TouchableOpacity
                      style={styles.sectionToggleBtn}
                      onPress={() => toggleExpanded(section.key)}
                      accessibilityRole="button"
                      accessibilityLabel={
                        isExpanded
                          ? `${t('deenHub.showLess', 'Show less')} ${localizedHeading}`
                          : `${t('deenHub.viewAll', 'View all')} ${localizedHeading} (${section.items.length})`
                      }
                      accessibilityState={{ expanded: isExpanded }}
                    >
                      <Text style={[styles.sectionToggleText, { color: primaryAccent }]}>
                        {isExpanded
                          ? t('deenHub.showLess', 'Show less')
                          : `${t('deenHub.viewAll', 'View all')} (${section.items.length})`}
                      </Text>
                      <Ionicons
                        name={isExpanded ? 'chevron-up' : forwardChevron}
                        size={14}
                        color={primaryAccent}
                      />
                    </TouchableOpacity>
                  ) : null}
                </View>

                {visibleItems.map((tool) => (
                  <TouchableOpacity
                    key={tool.id}
                    style={[
                      styles.toolCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        borderRadius: radius.md,
                      },
                    ]}
                    activeOpacity={0.82}
                    accessibilityRole="button"
                    accessibilityLabel={`${tool.title}: ${tool.sub}`}
                    onPress={() => router.push(resolveToolRoute(tool) as any)}
                  >
                    <View style={[styles.iconBox, { backgroundColor: tool.color + '18' }]}>
                      <Ionicons
                        name={tool.icon}
                        size={22}
                        color={isDark ? colors.goldBright : tool.color}
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.toolTitle, { color: colors.textMain }]}>
                        {tool.title}
                      </Text>
                      <Text style={[styles.toolSub, { color: colors.textMuted }]}>
                        {tool.sub}
                      </Text>
                    </View>
                    <Ionicons name={forwardChevron} size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                ))}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSub: { fontSize: 12, marginTop: 1 },
  loginPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 14,
    minHeight: 44,
    borderRadius: 999,
    flexShrink: 0,
  },
  loginPillText: { fontSize: 13, fontWeight: '800' },
  body: {},
  favGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    marginBottom: 4,
  },
  favGridWrap: {
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  favCard: {
    flex: 1,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    minHeight: 84,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  favCardTwoCol: {
    flex: 0,
    width: '48.5%',
  },
  favIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favTitle: { fontSize: 13, fontWeight: '800', textAlign: 'center' },
  favSub: { fontSize: 12, fontWeight: '500', textAlign: 'center' },
  heroCard: {
    padding: 16,
    borderWidth: 1.5,
    marginBottom: 8,
  },
  heroArabic: {
    fontSize: 20,
    lineHeight: 38,
    textAlign: 'center',
    marginBottom: 6,
    writingDirection: 'rtl',
    fontFamily: SUFFAH_FONT_FAMILIES.quranArabic,
  },
  heroText: {
    color: '#E7E4DA',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 12,
  },
  heroActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heroActionPrimary: {
    flex: 1,
    minWidth: 160,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  heroActionPrimaryText: { fontWeight: '800', fontSize: 13 },
  heroActionSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  heroActionSecondaryText: { fontWeight: '800', fontSize: 13 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    minHeight: 48,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 8 },
  clearBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    gap: 8,
    paddingVertical: 12,
  },
  filterChip: {
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
    borderWidth: 1,
  },
  filterChipText: { fontSize: 13, fontWeight: '700' },
  liveCountText: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  emptyStateBox: {
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  emptyStateTitle: {
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  resetBtn: {
    paddingHorizontal: 18,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  sectionBlock: { marginBottom: 14, gap: 8 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', flex: 1 },
  sectionToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 44,
    paddingHorizontal: 6,
  },
  sectionToggleText: { fontSize: 12.5, fontWeight: '700' },
  toolCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    minHeight: 68,
    borderWidth: 1,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolTitle: { fontSize: 14.5, fontWeight: '800' },
  toolSub: { fontSize: 12.5, marginTop: 2, lineHeight: 17 },
});
