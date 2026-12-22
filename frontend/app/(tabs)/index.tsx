import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Animated, I18nManager, Platform, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import { COLORS, RADIUS, SPACING, SHADOWS } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';
import { androidStatusBarBg } from '@/lib/statusBar';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { DAILY_WISDOM, MOTIVATIONAL_QUOTES } from '@/constants/wisdomData';
import { AdminDashboard } from '@/components/admin/AdminDashboard';
import { useActiveOrganization } from '@/lib/tenantContext';
import { getStudentRoleTitle } from '@/lib/studentLabels';
import { TeacherDashboard } from '@/components/teacher/TeacherDashboard';
import { useLanguage } from '@/context/LanguageContext';
import { LanguageSwitcherSheet } from '@/components/LanguageSwitcherSheet';
import { StudentLearningCard } from '@/components/dashboard/StudentLearningCard';
import { PremiumWelcomeCard } from '@/components/dashboard/PremiumWelcomeCard';
import { StudentTodayHeroCard } from '@/components/dashboard/StudentTodayHeroCard';
import { DailyWisdomCard } from '@/components/dashboard/DailyWisdomCard';
import { LivePrayerSection } from '@/components/dashboard/LivePrayerSection';
import { QuickAccessGrid } from '@/components/dashboard/QuickAccessGrid';
import { buildTodaysJourneyChecklist, computeDashboardStats } from '@/lib/studentDashboardHelpers';
import { ROUTES } from '@/lib/routes';
import { formatHijri } from '@/lib/hijriFormat';
import { formatClock, resolveCityTimeZone } from '@/lib/prayerTimes';
import { usePrayerSchedule } from '@/hooks/usePrayerSchedule';

interface StaffHomeDashboardProps {
  kind: 'admin' | 'teacher';
  profile: any;
  user: any;
  hijriDate: string;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
}

const StaffHomeDashboard = React.memo(function StaffHomeDashboard({
  kind,
  profile,
  user,
  hijriDate,
  onRefresh,
  refreshing,
}: StaffHomeDashboardProps) {
  const { prayerSettings, currentPrayer, nextPrayer } = usePrayerSchedule({ liveTick: false });
  const activeTimeZone = resolveCityTimeZone(prayerSettings || undefined);
  const formatCityTime = useCallback(
    (d: Date) => formatClock(d, activeTimeZone),
    [activeTimeZone]
  );

  if (kind === 'admin') {
    return (
      <AdminDashboard
        profile={profile}
        user={user}
        hijriDate={hijriDate}
        currentPrayer={currentPrayer}
        nextPrayer={nextPrayer}
        formatTime={formatCityTime}
        onRefresh={onRefresh}
        refreshing={refreshing}
      />
    );
  }

  return (
    <TeacherDashboard
      profile={profile}
      user={user}
      hijriDate={hijriDate}
      currentPrayer={currentPrayer}
      nextPrayer={nextPrayer}
      formatTime={formatCityTime}
      onRefresh={onRefresh}
      refreshing={refreshing}
    />
  );
});

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { activeOrg } = useActiveOrganization();
  const { profile, user } = useAuth();
  const { 
    courses,
    loading: dataLoading,
    getResumeLearning, 
    getCourseProgress,
    lessonProgress,
    isEnrolledInCourse,
    refetch,
    refetchLearning,
  } = useData();

  const { languageName, t, isRTL } = useLanguage();
  const { colors, isDark } = useDesignTokens();
  const rtlActive = isRTL || Boolean(I18nManager?.isRTL);
  const forwardChevron = rtlActive ? 'chevron-back' : 'chevron-forward';
  const heroBg = isDark ? colors.emeraldDeep : '#043C32';
  const [langSheetVisible, setLangSheetVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isPrayerScheduleReady, setIsPrayerScheduleReady] = useState(false);
  const [badgeCount, setBadgeCount] = useState(0);

  // Animation ref for subtle footer fade-in
  const fadeAnim = useRef(new Animated.Value(0)).current;
  // Blinking badge pulse animation for pending lesson
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      refetch();
      await refetchLearning();
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    Notifications.getBadgeCountAsync().then(count => setBadgeCount(count)).catch(() => {});

    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 1000,
      useNativeDriver: true,
    }).start();

    // Pulse animation for pending lesson indicator (blinking dot)
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 0.3, duration: 700, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
      ])
    ).start();
  }, [fadeAnim, pulseAnim]);

  const randomQuote = useMemo(() => MOTIVATIONAL_QUOTES[Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length)], []);

  const todayWisdom = useMemo(() => {
    const now = new Date();
    const startOfYear = new Date(now.getFullYear(), 0, 0);
    const dayOfYear = Math.floor((now.getTime() - startOfYear.getTime()) / 86_400_000);
    return DAILY_WISDOM[dayOfYear % DAILY_WISDOM.length];
  }, []);

  const hijriDate = useMemo(() => formatHijri(new Date()), []);

  const resume = useMemo(() => getResumeLearning(), [getResumeLearning]);
  const activeCourseProgress = useMemo(() => {
    if (!resume) return null;
    return getCourseProgress(resume.courseId);
  }, [resume, getCourseProgress]);
  
  // Calculate verified academic statistics scoped to enrolled courses via shared helper
  const { quizAttemptsCount } = useMemo(
    () =>
      computeDashboardStats({
        lessonProgress,
        courses,
        getCourseProgress,
        role: profile?.role,
        isEnrolledInCourse,
      }),
    [lessonProgress, courses, getCourseProgress, profile?.role, isEnrolledInCourse]
  );

  // Generate dynamic Today's Goal summary count for compact Progress link
  const checklistItems = useMemo(
    () =>
      buildTodaysJourneyChecklist({
        resume,
        lessonProgress,
        quizAttemptsCount,
        hasPrayerWindow: isPrayerScheduleReady,
      }),
    [resume, lessonProgress, quizAttemptsCount, isPrayerScheduleReady]
  );
  const completedGoalsCount = checklistItems.filter((item) => item.completed).length;

  // 1.1 — Time-based Islamic greeting
  const islamicGreeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour >= 4 && hour < 7)  return 'صُبْحُكَ خَيْر'; // Fajr/Subah: Good Morning
    if (hour >= 7 && hour < 12) return 'السَّلَامُ عَلَيْكُم'; // Morning greeting
    if (hour >= 12 && hour < 15) return 'مَرْحَبًا';          // Zuhr: Welcome
    if (hour >= 15 && hour < 19) return 'مَسَاءُ الخَيْر';   // Asr/Sham: Good Evening
    if (hour >= 19 && hour < 22) return 'مَسَاءُ النُّور';   // Maghrib/Isha
    return 'لَيْلَةٌ مُبَارَكَة';                           // Late night: Blessed night
  }, []);

  // 1.2 — Is current lesson still pending (not completed)?
  const isLessonPending = !!resume && !(lessonProgress[resume.lessonId]?.completed);

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin' || profile?.founder;
  if (isAdmin) {
    return (
      <StaffHomeDashboard
        kind="admin"
        profile={profile}
        user={user}
        hijriDate={hijriDate}
        onRefresh={onRefresh}
        refreshing={refreshing}
      />
    );
  }

  const isTeacher = profile?.role === 'teacher' || profile?.role === 'assistant_teacher';
  if (isTeacher) {
    return (
      <StaffHomeDashboard
        kind="teacher"
        profile={profile}
        user={user}
        hijriDate={hijriDate}
        onRefresh={onRefresh}
        refreshing={refreshing}
      />
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle="light-content" backgroundColor={androidStatusBarBg(heroBg)} />
      <View style={{ height: insets.top, backgroundColor: heroBg }} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 64 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={isDark ? colors.goldBright : COLORS.primary} />
        }
      >
        {/* Section 1: Institutional Header with Architectural Background */}
        <View style={[styles.heroSection, { backgroundColor: heroBg }]}>
          <Image
            source={require('@/assets/images/islamic_header_bg.jpg')}
            style={styles.heroBackgroundImage}
            contentFit="cover"
          />
          <View style={[styles.heroOverlay, { backgroundColor: heroBg }]} />

          <View style={[styles.heroContent, { paddingTop: SPACING.xs }]}>
            {/* Top Navigation Row */}
            <View style={styles.headerActionsRow}>
              {/* 1-Tap Language Quick Switcher */}
              <TouchableOpacity
                onPress={() => setLangSheetVisible(true)}
                style={styles.langPillBtn}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Change Language"
                activeOpacity={0.8}
              >
                <Ionicons name="globe-outline" size={14} color="#D8C28A" />
                <Text style={styles.langPillText}>{languageName}</Text>
                <Ionicons name="chevron-down" size={12} color="#D8C28A" />
              </TouchableOpacity>

              <View style={{ flex: 1 }} />

              <TouchableOpacity 
                onPress={() => router.push('/search')} 
                style={styles.headerActionBtn}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Search"
              >
                <Ionicons name="search-outline" size={18} color="#FFFFFF" />
              </TouchableOpacity>

              <TouchableOpacity 
                onPress={() => router.push('/(tabs)/notifications')} 
                style={styles.headerActionBtn}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Notifications"
              >
                <Ionicons name="notifications-outline" size={18} color="#FFFFFF" />
                {badgeCount > 0 && (
                  <View style={styles.badgeDot}>
                    <Text style={styles.badgeDotText}>{badgeCount > 9 ? '9+' : badgeCount}</Text>
                  </View>
                )}
              </TouchableOpacity>

              <TouchableOpacity 
                onPress={() => router.push('/settings')} 
                style={styles.headerActionBtn}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Settings"
              >
                <Ionicons name="settings-outline" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            {/* Bismillah */}
            <Text style={styles.bismillah}>بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ</Text>

            {/* Dynamic Greeting & Subtitle */}
            <View style={styles.greetingBox}>
              <Text style={styles.arabicGreeting}>{islamicGreeting}</Text>
              <Text style={styles.greetingTitle} numberOfLines={1}>
                {profile?.name ? profile.name.split(' ')[0] : getStudentRoleTitle(profile?.gender, activeOrg?.id)}
              </Text>
              <Text style={styles.greetingSubtitle}>
                {t('home.readyLearning', "Ready for today's learning?")} • {hijriDate}
              </Text>
            </View>

            {/* Institutional Campus Switcher / Tagline */}
            <TouchableOpacity
              style={styles.taglineRow}
              onPress={() => router.push('/select-madrasa')}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Current Madrasa: ${activeOrg?.name || 'Suffah Digital Madrasa'}. Tap to switch campus.`}
            >
              <View style={styles.goldLine} />
              <Ionicons name="business-outline" size={13} color="#C6A15B" />
              <Text style={styles.tagline} numberOfLines={1}>
                {activeOrg?.name ? activeOrg.name.toUpperCase() : 'SUFFAH DIGITAL MADRASA'}
              </Text>
              <Ionicons name={forwardChevron} size={12} color="#C6A15B" />
              <View style={styles.goldLine} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Section 2: Premium In-App Welcome Card (keeps current show/dismiss behaviour) */}
        {(!profile?.role || profile?.role === 'student') && (
          <PremiumWelcomeCard
            profile={profile}
            onExplore={() => router.push('/(tabs)/courses')}
          />
        )}

        {/* Section 3: Today's Sabaq / Active Live Class Hero Card */}
        {(!profile?.role || profile?.role === 'student') && (
          <StudentTodayHeroCard />
        )}

        {/* Section 4: Compact Prayer Times Card */}
        <LivePrayerSection onScheduleReadyChange={setIsPrayerScheduleReady} />

        {/* Section 6: Continue Learning (streamlined card) */}
        <StudentLearningCard
          profile={profile}
          resumeCourseName={resume?.courseName}
          totalLessons={activeCourseProgress?.totalLessons}
          lessonsDone={activeCourseProgress?.lessonsDone}
          completionPercent={activeCourseProgress?.completionPercent}
          coursesCount={courses?.length}
          resume={resume}
          isLessonPending={isLessonPending}
          dataLoading={dataLoading}
          pulseAnim={pulseAnim}
        />

        {/* Section 6b: Compact Daily Ayah Card (Amiri Quran + Read Surah + Copy + Share) */}
        <DailyWisdomCard
          arabic={todayWisdom.arabic}
          translation={todayWisdom.translation}
          reference={todayWisdom.reference}
          compact
        />

        {/* Section 7: 8 Quick Access Shortcuts (includes Smart Tasbeeh -> /tasbeeh) + single "View all" to /more */}
        <QuickAccessGrid />

        {/* Section 8: Compact link to Progress screen (Today's Journey + Statistics) */}
        <TouchableOpacity
          style={[styles.progressLinkCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => router.push('/(tabs)/progress')}
          accessibilityRole="button"
          accessibilityLabel="View Today's Journey and Progress Analytics"
          activeOpacity={0.75}
        >
          <View style={[styles.progressLinkIcon, { backgroundColor: colors.emeraldTint }]}>
            <Ionicons name="stats-chart" size={16} color={isDark ? colors.goldBright : colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.progressLinkTitle, { color: colors.textMain }]}>
              {t('home.todaysGoals', "Today's Goals")} ({completedGoalsCount}/{checklistItems.length}) &amp; Progress
            </Text>
            <Text style={[styles.progressLinkSub, { color: colors.textMuted }]}>
              View checklist, streak, attendance &amp; stats
            </Text>
          </View>
          <Ionicons name={forwardChevron} size={16} color={isDark ? colors.goldBright : colors.primary} />
        </TouchableOpacity>

        {/* Section 8b: Weekly Madrasa Timetable & Holidays */}
        <TouchableOpacity
          style={[styles.progressLinkCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => router.push(ROUTES.timetable)}
          accessibilityRole="button"
          accessibilityLabel="Open Weekly Madrasa Timetable and Holidays"
          activeOpacity={0.75}
        >
          <View style={[styles.progressLinkIcon, { backgroundColor: isDark ? colors.emeraldTint : colors.successBg }]}>
            <Ionicons name="calendar-clear-outline" size={16} color={isDark ? colors.goldBright : colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.progressLinkTitle, { color: colors.textMain }]}>
              {t('home.timetableHolidays', 'Weekly Timetable & Holidays')}
            </Text>
            <Text style={[styles.progressLinkSub, { color: colors.textMuted }]}>
              View daily class timings, teachers &amp; campus holidays
            </Text>
          </View>
          <Ionicons name={forwardChevron} size={16} color={isDark ? colors.goldBright : colors.primary} />
        </TouchableOpacity>

        {/* Section 12: Clean Elegant Footer */}
        <Animated.View style={[styles.footerContainer, { opacity: fadeAnim }]}>
          <View style={styles.footerDivider} />
          <Text style={[styles.ornamentText, { color: colors.goldText }]}>❁ ❖ ❁</Text>
          <Text style={[styles.footerQuote, { color: colors.textSecondary }]}>&quot;{randomQuote.text}&quot;</Text>
        </Animated.View>

      </ScrollView>

      {/* 1-Tap Language Switcher Modal Sheet */}
      <LanguageSwitcherSheet
        visible={langSheetVisible}
        onClose={() => setLangSheetVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  heroSection: {
    backgroundColor: '#043C32',
    position: 'relative',
    overflow: 'hidden',
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    paddingBottom: 22,
    ...SHADOWS.header,
  },
  heroBackgroundImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
    opacity: 0.38,
  },
  heroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#043C32',
    opacity: 0.55,
  },
  heroContent: {
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    width: '100%',
  },
  greetingBox: {
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 4,
  },
  arabicGreeting: {
    fontSize: 20,
    color: '#FFFFFF',
    textAlign: 'center',
    writingDirection: 'rtl',
    lineHeight: 36,
    fontFamily: SUFFAH_FONT_FAMILIES.quranArabic,
  },
  greetingTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
    textAlign: 'center',
    marginTop: 2,
  },
  greetingSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#D8C28A',
    marginTop: 3,
    textAlign: 'center',
  },
  headerActionsRow: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  langPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.4)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 48,
    borderRadius: RADIUS.full,
    gap: 5,
  },
  langPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  headerActionBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDot: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: COLORS.error,
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#043C32',
  },
  badgeDotText: {
    color: COLORS.surface,
    fontSize: 9,
    fontWeight: '800',
  },
  bismillah: {
    fontSize: 18,
    color: '#D8C28A',
    marginBottom: 4,
    textAlign: 'center',
    writingDirection: 'rtl',
    lineHeight: 34,
    fontFamily: SUFFAH_FONT_FAMILIES.quranArabic,
  },
  madrasaName: {
    fontSize: 22,
    color: COLORS.surface,
    fontWeight: '800',
    marginTop: 2,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  madrasaArabic: {
    fontSize: 19,
    color: COLORS.secondaryLight,
    marginTop: 4,
    fontWeight: '600',
    lineHeight: 30,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif',
  },
  taglineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    minHeight: 48,
    gap: 10,
  },
  goldLine: {
    height: 1,
    width: 28,
    backgroundColor: '#C6A15B',
    opacity: 0.6,
  },
  tagline: {
    color: '#D8C28A',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.9,
    flexShrink: 1,
  },
  welcomeCard: {
    backgroundColor: COLORS.surface,
    marginHorizontal: SPACING.lg,
    marginTop: -20,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...SHADOWS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  welcomeInfo: {
    flex: 1,
    alignItems: 'flex-start',
    paddingRight: SPACING.md,
  },
  welcomeBackText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  userName: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textMain,
    marginTop: 4,
    letterSpacing: -0.4,
  },
  roleBadge: {
    backgroundColor: 'rgba(200, 168, 78, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    marginTop: 6,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.3)',
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.goldText,
    letterSpacing: 0.8,
  },
  avatarCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: COLORS.secondary,
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.surface,
  },
  sectionContainer: {
    paddingHorizontal: SPACING.lg,
    marginTop: SPACING.lg,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textMain,
    marginBottom: 12,
    letterSpacing: -0.3,
  },
  wisdomCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  arabicTextLarge: {
    fontSize: 21,
    color: COLORS.textMain,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 10,
    lineHeight: 34,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif',
  },
  translationText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
    textAlign: 'center',
    marginBottom: 8,
    lineHeight: 20,
  },
  referenceText: {
    fontSize: 11,
    color: COLORS.secondary,
    fontWeight: '700',
  },
  twoColumnGrid: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    gap: SPACING.sm,
  },
  gridCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    ...SHADOWS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  arabicTextMedium: {
    fontSize: 16,
    color: COLORS.textMain,
    textAlign: 'right',
    marginBottom: 6,
    lineHeight: 26,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif',
  },
  translationTextSmall: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 17,
    marginBottom: 6,
  },
  referenceTextSmall: {
    fontSize: 10,
    color: COLORS.secondary,
    fontWeight: '700',
  },
  prayerCard: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    ...SHADOWS.card,
  },
  prayerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  prayerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.surface,
  },
  prayerLocation: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.75)',
    fontWeight: '600',
    marginTop: 3,
  },
  locationPromptBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(200, 168, 78, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    marginTop: 6,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.4)',
  },
  locationPromptText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.secondaryLight,
  },
  glassBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    minHeight: 36,
  },
  glassBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.surface,
  },
  prayerContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  prayerInfoCol: {
    flex: 1,
  },
  prayerLabel: {
    fontSize: 10,
    color: COLORS.secondaryLight,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  prayerName: {
    fontSize: 20,
    color: COLORS.surface,
    fontWeight: '800',
    marginTop: 2,
  },
  prayerTime: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '700',
    marginTop: 2,
  },
  prayerDivider: {
    width: 1,
    height: 40,
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginHorizontal: SPACING.md,
  },
  progressTrack: {
    height: 5,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 3,
    marginTop: 14,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.secondary,
    borderRadius: 3,
  },
  prayerCountdownBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0, 46, 35, 0.85)',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 12,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.4)',
    gap: 8,
  },
  prayerCountdownText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FDE68A',
    flex: 1,
    textAlign: 'center',
  },
  prayerFallbackBox: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginTop: 6,
  },
  prayerFallbackText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  islamicGridRow: {
    flexDirection: 'row',
    gap: 8,
  },
  islamicGridCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  islamicIconWrap: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  islamicGridTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMain,
    textAlign: 'center',
  },
  islamicGridSub: {
    fontSize: 10,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 2,
  },
  calendarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  calendarTextCol: {
    flex: 1,
  },
  hijriTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textMain,
  },
  gregorianSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
    marginTop: 2,
  },
  continueCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: SPACING.lg,
    ...SHADOWS.premiumCard,
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  continueHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  resumeIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#075B49',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumeTextCol: {
    flex: 1,
  },
  resumeCourseName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#17332C',
  },
  resumeLessonName: {
    fontSize: 12,
    color: '#71817B',
    marginTop: 2,
  },
  progressBarContainer: {
    marginBottom: SPACING.md,
  },
  progressTrackBar: {
    height: 6,
    backgroundColor: '#E7E4DA',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFillBar: {
    height: '100%',
    backgroundColor: '#075B49',
    borderRadius: 3,
  },
  progressPercentText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#71817B',
    marginTop: 4,
    textAlign: 'right',
  },
  continueBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: '#F0ECE1',
  },
  continueBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#075B49',
  },
  emptyLearningCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: SPACING.lg,
    alignItems: 'center',
    ...SHADOWS.premiumCard,
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  emptyLearningIconBox: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FCFBF7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: '#EFECE2',
  },
  emptyLearningTextCol: {
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  emptyLearningTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#17332C',
  },
  emptyLearningSubtitle: {
    fontSize: 12,
    color: '#71817B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
    paddingHorizontal: SPACING.sm,
  },
  exploreBtn: {
    backgroundColor: '#075B49',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
    borderRadius: 14,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exploreBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  checklistCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    ...SHADOWS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  checklistItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    minHeight: 56,
    gap: SPACING.sm,
  },
  checklistItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  checkboxCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxCircleDone: {
    backgroundColor: COLORS.primary,
  },
  checklistTextCol: {
    flex: 1,
  },
  checklistTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  checklistTitleDone: {
    textDecorationLine: 'line-through',
    color: COLORS.textSecondary,
  },
  checklistSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  quickAccessGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  quickAccessItem: {
    width: '48%',
    minHeight: 56,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 10,
    ...SHADOWS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quickAccessIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickAccessText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  statCard: {
    flex: 1,
    minHeight: 96,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  statIcon: {
    marginBottom: 4,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.primary,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 2,
    textAlign: 'center',
  },
  homeSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    gap: 10,
    ...SHADOWS.card,
  },
  homeSearchPlaceholder: {
    flex: 1,
    fontSize: 13,
    color: '#71817B',
    fontWeight: '500',
  },
  searchPillBadge: {
    backgroundColor: '#075B49',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  searchPillBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  footerContainer: {
    marginTop: 36,
    marginBottom: 20,
    paddingHorizontal: SPACING.xl,
    alignItems: 'center',
  },
  footerDivider: {
    width: 48,
    height: 1,
    backgroundColor: 'rgba(200, 168, 78, 0.4)',
    marginBottom: 12,
  },
  ornamentText: {
    fontSize: 13,
    color: COLORS.secondary,
    marginBottom: 8,
    letterSpacing: 3,
  },
  footerQuote: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
    fontStyle: 'italic',
    lineHeight: 19,
    marginBottom: 8,
  },
  websiteFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    marginBottom: 14,
    ...SHADOWS.card,
  },
  websiteFooterBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  footerInstitutionText: {
    fontSize: 10,
    color: COLORS.textSecondary,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  // ── R1 FIX: Skeleton styles ──────────────────────────────────────────────
  skeletonContinueCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  skeletonIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surfaceAlt,
  },
  skeletonTextCol: {
    flex: 1,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceAlt,
  },
  // ── Home Screen Improvements ─────────────────────────────────────────────
  // 1.1 Islamic Greeting
  islamicGreetingText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.secondary,
    letterSpacing: 0.3,
    marginBottom: 2,
    writingDirection: 'rtl',
  },
  // 1.2 Pending lesson badge styles
  resumeIconWrapper: {
    position: 'relative',
    width: 44,
    height: 44,
  },
  pendingPulseDot: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#F59E0B', // amber — "pending" warning color
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
  pendingLessonLabel: {
    fontSize: 10,
    color: '#D97706',
    fontWeight: '600',
    marginTop: 2,
  },
  // 1.3 Daily Wisdom WhatsApp share button
  wisdomShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(37,211,102,0.10)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(37,211,102,0.25)',
  },
  wisdomShareBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#128C7E',
    writingDirection: 'rtl',
  },
  progressLinkCard: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.lg,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    ...SHADOWS.card,
  },
  progressLinkIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressLinkTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#17332C',
  },
  progressLinkSub: {
    fontSize: 12,
    color: '#71817B',
    marginTop: 1,
  },
});
