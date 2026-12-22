import { ScreenRefreshControl, ScalePressable } from '@/components/ui';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import React, { useMemo, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';

import { COLORS, SHADOWS, SPACING, TYPOGRAPHY, RADIUS } from '@/constants/theme';
import { androidStatusBarBg } from '@/lib/statusBar';
import { useAuth } from '@/context/AuthContext';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { useHiddenOwnerTrigger } from '@/lib/ownerGate';
import { useActiveOrganization } from '@/lib/tenantContext';
import { useData } from '@/context/DataContext';
import { DAILY_WISDOM, MASNOON_DUAS, HADITHS } from '@/constants/wisdomData';
import { TeacherAccessCodeModal } from '@/components/teacher/TeacherAccessCodeModal';
import { DailyWisdomCard } from '@/components/dashboard/DailyWisdomCard';
import { SpiritualMomentsRow } from '@/components/dashboard/SpiritualMomentsRow';

/* ─────────────────────────────────── Types ──────────────────────────────── */

type MenuItem = {
  label: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  route?: string;
  onPress?: () => void;
  colorBg?: string;
  colorIcon?: string;
  disabled?: boolean;
  superAdminOnly?: boolean;
};

type MenuSection = {
  title: string;
  emoji: string;
  colorBg: string;
  colorIcon: string;
  adminOnly?: boolean;
  items: MenuItem[];
};

/* ─────────────────────────────── Quick Actions ─────────────────────────── */

type QuickAction = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  route: string;
  bg: string;
  fg: string;
};

const QUICK_ACTIONS: QuickAction[] = [
  { label: 'Prayer', icon: 'time-outline', route: '/prayer-times', bg: '#ECFDF5', fg: '#059669' },
  { label: 'Qibla', icon: 'compass-outline', route: '/qibla', bg: '#FEF3C7', fg: '#D97706' },
  { label: 'Calendar', icon: 'calendar-number-outline', route: '/islamic-calendar', bg: '#F5F3FF', fg: '#7C3AED' },
  { label: 'Tasbeeh', icon: 'finger-print-outline', route: '/tasbeeh', bg: '#EEF2FF', fg: '#4F46E5' },
  { label: 'Taharat', icon: 'water-outline', route: '/taharat-tracker', bg: '#FDF2F8', fg: '#DB2777' },
  { label: 'Sabaq Diary', icon: 'journal-outline', route: '/sabaq-diary', bg: '#ECFDF5', fg: '#075B49' },
  { label: 'Dar-ul-Iftaa', icon: 'ribbon-outline', route: '/fatawa', bg: '#FEF3C7', fg: '#D97706' },
  { label: 'Library', icon: 'library-outline', route: '/(tabs)/library', bg: '#F0FDF4', fg: '#16A34A' },
];

/* ─────────────────────────────── Menu Sections ─────────────────────────── */

const MENU_SECTIONS: MenuSection[] = [
  {
    title: 'Padhai',
    emoji: '📚',
    colorBg: '#EEF2FF',
    colorIcon: '#4F46E5',
    items: [
      { label: 'My Courses', subtitle: 'Your enrolled courses & syllabus', icon: 'school-outline', route: '/(tabs)/courses', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'Timetable & Holidays', subtitle: 'Weekly class timings & campus holidays', icon: 'calendar-clear-outline', route: '/timetable', colorBg: '#ECFDF5', colorIcon: '#075B49' },
      { label: 'Live Classes', subtitle: 'Join live & upcoming Dars', icon: 'videocam-outline', route: '/live-class', colorBg: '#FEF2F2', colorIcon: '#DC2626' },
      { label: 'Quiz', subtitle: 'Test & revise interactive quizzes', icon: 'help-circle-outline', route: '/(tabs)/quiz', colorBg: '#FEF3C7', colorIcon: '#D97706' },
      { label: 'Library', subtitle: 'Islamic books & digital kutubkhana', icon: 'library-outline', route: '/(tabs)/library', colorBg: '#F0FDF4', colorIcon: '#16A34A' },
      { label: 'Dars Audio (Recordings)', subtitle: 'Listen to saved lesson recordings', icon: 'headset-outline', route: '/recordings', colorBg: '#EEF2FF', colorIcon: '#4F46E5' },
      { label: 'Progress & Quiz Analytics', subtitle: 'Daily goals, study streak & performance', icon: 'stats-chart-outline', route: '/(tabs)/progress', colorBg: '#EEF2FF', colorIcon: '#4F46E5' },
      { label: 'Certificates & Sanad', subtitle: 'View your earned sanads & certificates', icon: 'ribbon-outline', route: '/(tabs)/certificate', colorBg: '#F5F3FF', colorIcon: '#7C3AED' },
      { label: 'Verify Sanad Online', subtitle: 'Verify official certificate online', icon: 'shield-checkmark-outline', route: '/verify-sanad', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'Islamic Flashcards', subtitle: 'Memorize Duas, Hadiths & Fiqh rules', icon: 'layers-outline', route: '/flashcards', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'Sabaq, Sabqi & Manzil Diary', subtitle: 'Daily Hifz & Dars evaluations with WhatsApp reports', icon: 'journal-outline', route: '/sabaq-diary', colorBg: '#ECFDF5', colorIcon: '#075B49' },
      { label: 'AI Sabaq Assistant', subtitle: '24/7 Islamic study & vocabulary assistant', icon: 'sparkles-outline', route: '/ai-assistant', colorBg: '#F0FDF4', colorIcon: '#16A34A' },
      { label: 'Attendance', subtitle: 'Track your attendance', icon: 'calendar-outline', route: '/(tabs)/attendance', colorBg: '#ECFDF5', colorIcon: '#10B981' },
      { label: 'Teachers', subtitle: 'Meet your teachers', icon: 'people-outline', route: '/(tabs)/teachers', colorBg: '#F7F5EF', colorIcon: '#71817B' },
    ]
  },
  {
    title: 'Ibadat',
    emoji: '🕌',
    colorBg: '#ECFDF5',
    colorIcon: '#059669',
    items: [
      { label: 'The Holy Quran (Roman Urdu)', subtitle: 'Read, Khatam & Hifz tracker — exclusive Roman Urdu!', icon: 'book-outline', route: '/quran', colorBg: '#FFF7ED', colorIcon: '#C6A15B' },
      { label: 'Duas & Azkar (Hisn al-Muslim)', subtitle: 'Masnoon supplications with repeat counter & authentic citations', icon: 'heart-outline', route: '/duas', colorBg: '#FEF3C7', colorIcon: '#D97706' },
      { label: 'Hadith Library (Kutub as-Sittah)', subtitle: 'Bukhari, Muslim, Abu Dawud, Tirmidhi & more with Urdu/Eng', icon: 'library-outline', route: '/hadith', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'Qibla Finder', subtitle: 'Accurate Kaaba direction compass', icon: 'compass-outline', route: '/qibla', colorBg: '#FEF3C7', colorIcon: '#D97706' },
      { label: 'Smart Tasbeeh', subtitle: 'Digital Dhikr counter & targets', icon: 'finger-print-outline', route: '/tasbeeh', colorBg: '#EEF2FF', colorIcon: '#4F46E5' },
      { label: 'Hijri Calendar', subtitle: 'Islamic dates, fasting alerts & events', icon: 'calendar-number-outline', route: '/islamic-calendar', colorBg: '#F5F3FF', colorIcon: '#7C3AED' },
      { label: 'Prayer Times', subtitle: 'Daily Salah timings & schedule', icon: 'time-outline', route: '/prayer-times', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'Azaan & Prayer Audio', subtitle: 'Makkah, Madinah, Al-Aqsa & Alafasy Azaans & prayer alerts', icon: 'mic-outline', route: '/azaan-audio', colorBg: '#FFF7ED', colorIcon: '#EA580C' },
    ]
  },
  {
    title: 'Seekhein',
    emoji: '📖',
    colorBg: '#FEF3C7',
    colorIcon: '#B45309',
    items: [
      { label: 'Salah Guide & Step Player', subtitle: "Step-by-step visual & audio prayer tutorial (Hanafi & Shafi'i)", icon: 'body-outline', route: '/salah-guide', colorBg: '#EEF2FF', colorIcon: '#4F46E5' },
      { label: 'Six Kalmas (6 Foundations)', subtitle: 'Arabic text, transliteration, Urdu & English meanings', icon: 'shield-checkmark-outline', route: '/six-kalmas', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'Asma-ul-Husna (99 Names)', subtitle: '99 Beautiful Names of Allah, meanings, reflections & audio', icon: 'sparkles-outline', route: '/asma-ul-husna', colorBg: '#F0FDF4', colorIcon: '#16A34A' },
      { label: 'Asma-un-Nabi (ﷺ) & Seerah Timeline', subtitle: '99 Blessed Names of Prophet ﷺ & Makki/Madani milestones', icon: 'star-outline', route: '/asma-un-nabi', colorBg: '#FEF3C7', colorIcon: '#B45309' },
      { label: 'Zakat & Nisab Calculator', subtitle: 'Gold & Silver Nisab threshold calculator at 2.5%', icon: 'calculator-outline', route: '/zakat', colorBg: '#FEF3C7', colorIcon: '#D97706' },
      { label: 'Wirasat (Mirath) Inheritance Guide', subtitle: 'Qur’anic inheritance shares calculator & quick guide', icon: 'pie-chart-outline', route: '/wirasat', colorBg: '#EEF2FF', colorIcon: '#4F46E5' },
      { label: 'Umrah & Hajj Guide + Tawaf Counter', subtitle: 'Step-by-step Makkah/Madinah guide & live 7-round counter', icon: 'cube-outline', route: '/umrah-hajj', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'Dar-ul-Iftaa (Fatwa Library)', subtitle: 'Private Islamic questions & official fatwa library', icon: 'ribbon-outline', route: '/fatawa', colorBg: '#FEF3C7', colorIcon: '#D97706' },
    ]
  },
  {
    title: 'Aur',
    emoji: '✨',
    colorBg: '#F7F5EF',
    colorIcon: '#71817B',
    items: [
      { label: 'Live Islamic Radio (24/7)', subtitle: 'Stream Haramain, Urdu Translation & Famous Reciters live', icon: 'radio-outline', route: '/islamic-radio', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'Nearby Masjids & Halal Compass', subtitle: 'GPS mosque & halal food locator with map directions', icon: 'location-outline', route: '/nearby-masjids', colorBg: '#CCFBF1', colorIcon: '#0F766E' },
      { label: 'Muhasabah & Sadaqah Journal', subtitle: 'Daily deeds accountability & private charity log', icon: 'heart-circle-outline', route: '/muhasabah', colorBg: '#ECFDF5', colorIcon: '#075B49' },
      { label: 'Taharat & Purity Tracker', subtitle: '100% Private Islamic purity & habit tracker', icon: 'water-outline', route: '/taharat-tracker', colorBg: '#FDF2F8', colorIcon: '#DB2777' },
      { label: 'Pay Fees & Payments', subtitle: 'Course fees, receipts and platform support', icon: 'card-outline', route: '/payment', colorBg: '#FEF3C7', colorIcon: '#D97706' },
      { label: 'Applications', subtitle: 'Islamic tools and features', icon: 'apps-outline', route: '/more/applications' },
      { label: 'Announcements', subtitle: 'Live status and announcements', icon: 'megaphone-outline', route: '/status', colorBg: '#FFF7ED', colorIcon: '#EA580C' },
      { label: 'Settings', subtitle: 'App preferences and account', icon: 'settings-outline', route: '/settings' },
      { label: 'Start a Madrasa', subtitle: 'Onboard a new digital Islamic campus', icon: 'add-circle-outline', route: '/register-madrasa', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'Switch Madrasa / Campus', subtitle: 'Browse directory or switch institution', icon: 'business-outline', route: '/select-madrasa', colorBg: '#F0FDF4', colorIcon: '#16A34A' },
      { label: 'Privacy Policy', subtitle: 'Review your privacy rights', icon: 'shield-checkmark-outline', route: '/privacy', colorBg: '#F5F3FF', colorIcon: '#8B5CF6' },
      { label: 'Terms & Conditions', subtitle: 'View app terms', icon: 'document-text-outline', route: '/terms', colorBg: '#F5F3FF', colorIcon: '#8B5CF6' },
      { label: 'Community Guidelines', subtitle: 'Respectful behavior rules', icon: 'people-outline', route: '/community-guidelines' },
      { label: 'Data & Privacy Controls', subtitle: 'Manage your data settings', icon: 'lock-closed-outline', route: '/data-privacy', colorBg: '#F5F3FF', colorIcon: '#8B5CF6' },
    ]
  },
  {
    title: 'Admin Controls',
    emoji: '🛡️',
    colorBg: '#FFF1F2',
    colorIcon: '#E11D48',
    adminOnly: true,
    items: [
      { label: 'Manage Quiz Questions', subtitle: 'View, edit & delete Firestore quiz questions', icon: 'list-outline', route: '/admin/manage-quizzes', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'AI Auto-Quiz Maker', subtitle: 'Generate Islamic exams in 5 seconds', icon: 'sparkles-outline', route: '/admin/ai-quiz-maker', colorBg: '#FEF3C7', colorIcon: '#D97706' },
      { label: 'Manage Academics', subtitle: 'Admin controls for academics', icon: 'school-outline', route: '/admin/manage-academics' },
      { label: 'Madrasa Settings', subtitle: 'Institutional profile, branding & support', icon: 'settings-outline', route: '/admin/organization-settings', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'Madrasa Organizations', subtitle: 'Platform-wide multi-tenant governance', icon: 'business-outline', route: '/admin/organizations', colorBg: '#F5F3FF', colorIcon: '#7C3AED', superAdminOnly: true },
      { label: 'Admin Payments', subtitle: 'Admin billing tools', icon: 'card-outline', route: '/admin/payments' },
      { label: 'Admin Users', subtitle: 'Manage registered users', icon: 'people-circle-outline', route: '/admin/users' },
      { label: 'Start a Madrasa', subtitle: 'Onboard a new Islamic institution', icon: 'add-circle-outline', route: '/onboarding/start-madrasa', colorBg: '#ECFDF5', colorIcon: '#059669' },
      { label: 'Analytics Dashboard', subtitle: 'Platform-wide metrics and reports', icon: 'bar-chart-outline', route: '/admin/analytics', superAdminOnly: true },
      { label: 'Moderation Queue', subtitle: 'Review flagged content and reports', icon: 'flag-outline', route: '/admin/moderation', superAdminOnly: true },
      { label: 'Security Dashboard', subtitle: 'Monitor security events and access', icon: 'shield-outline', route: '/admin/security', superAdminOnly: true },
      { label: 'Live Telemetry & Errors', subtitle: 'Real-time crash & error stream', icon: 'pulse-outline', route: '/admin/telemetry', colorBg: '#FEF2F2', colorIcon: '#DC2626', superAdminOnly: true },
      { label: 'Privacy Requests', subtitle: 'Review user data requests', icon: 'document-lock-outline', route: '/admin/privacy-requests', superAdminOnly: true },
      { label: 'Send Push Notifications', subtitle: 'Broadcast messages to users', icon: 'notifications-outline', route: '/admin/send-push' },
      { label: 'Islamic Content Console', subtitle: 'Review & audit Hadiths, Duas, audio & cache', icon: 'shield-checkmark-outline', route: '/admin/islamic-content', colorBg: '#ECFDF5', colorIcon: '#059669', superAdminOnly: true },
    ]
  }
];

/* ────────────────────────────── Main Component ─────────────────────────── */

export default function MoreLandingScreen() {
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth >= 768;
  const availableContentWidth = Math.max(0, windowWidth - 32); // content has paddingHorizontal: 16 (32dp total)

  // Stats Grid: 2 columns on mobile, 4 columns on tablet
  const statCols = isTablet ? 4 : 2;
  const statGap = 12;
  const statCardWidth = Math.floor((availableContentWidth - ((statCols - 1) * statGap)) / statCols);

  // Quick Actions Grid: 4 columns on mobile & tablet => balanced 4 x 2 grid for 8 services
  const quickCols = 4;
  const quickGap = 10;
  const quickItemWidth = Math.floor((availableContentWidth - ((quickCols - 1) * quickGap)) / quickCols);

  const { activeOrg } = useActiveOrganization();
  const insets = useSafeAreaInsets();
  const { profile, user, customClaims } = useAuth();
  const { lessonProgress, courses, books } = useData();

  const quizzesCompleted = useMemo(() => {
    if (!lessonProgress) return 0;
    return Object.values(lessonProgress).filter(p => p.quizCompleted).length;
  }, [lessonProgress]);
  const totalCourses = useMemo(() => Array.isArray(courses) ? courses.length : 0, [courses]);
  const totalBooks = useMemo(() => Array.isArray(books) ? books.length : 0, [books]);
  const isSuperAdmin = hasSuperAdminAuthority({
    emailVerified: user?.emailVerified,
    customClaims,
    profileRole: profile?.role,
    profileStatus: profile?.status,
  });
  const isAdmin = isSuperAdmin || profile?.role === 'admin';
  const [teacherCodeModalVisible, setTeacherCodeModalVisible] = useState(false);
  const handleHiddenOwnerTap = useHiddenOwnerTrigger({
    allowed: isSuperAdmin,
    onUnlock: () => router.push('/admin/organizations'),
  });

  const { refreshing, onRefresh } = usePullToRefresh(async () => {
    await new Promise(r => setTimeout(r, 500));
  });

  const initials = useMemo(() => {
    const name = profile?.name || user?.displayName || 'Student';
    return name.substring(0, 2).toUpperCase();
  }, [profile?.name, user?.displayName]);

  const memberSince = useMemo(() => {
    if (user?.metadata?.creationTime) {
      return new Date(user.metadata.creationTime).toLocaleDateString(undefined, { year: 'numeric', month: 'short' });
    }
    return 'Recently';
  }, [user?.metadata?.creationTime]);

  const lessonsCompleted = useMemo(() => {
    if (!lessonProgress) return 0;
    return Object.values(lessonProgress).filter(p => p.completed).length;
  }, [lessonProgress]);
  
  const appVersion = Constants.expoConfig?.version || '1.0.0';
  const dailyWisdom = useMemo(() => DAILY_WISDOM[new Date().getDate() % DAILY_WISDOM.length], []);
  const dailyDua = useMemo(() => MASNOON_DUAS[new Date().getDate() % MASNOON_DUAS.length], []);
  const dailyHadith = useMemo(() => HADITHS[new Date().getDate() % HADITHS.length], []);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" backgroundColor={androidStatusBarBg('#F7F5EF')} />
      <ScrollView 
        style={styles.container} 
        contentContainerStyle={[styles.content, { paddingTop: 16, paddingBottom: insets.bottom + 40 }]} 
        showsVerticalScrollIndicator={false} 
        refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
      {/* ─── Header ─── */}
      <View style={styles.header}>
        <Text style={styles.title}>Student Services</Text>
        <Text style={styles.subtitle}>Everything you need for learning, student services, and account management.</Text>
      </View>

      {/* ─── 👤 Profile Card ─── */}
      <ScalePressable 
        style={styles.profileCard} 
        onPress={() => router.push('/settings')} 
        accessibilityRole="button" 
        accessibilityLabel="View Profile and Settings"
      >
        <View style={styles.profileAvatar}>
          <Text style={styles.profileInitials}>{initials}</Text>
        </View>
        <View style={styles.profileInfo}>
          <Text style={styles.profileGreeting}>AS-SALAMU ALAYKUM ✨</Text>
          <Text style={styles.profileName} numberOfLines={1}>{profile?.name || user?.displayName || 'Student'}</Text>
          <View style={styles.profileBadges}>
            <View style={styles.roleBadge}>
              <Text style={styles.roleText}>{profile?.role ? profile.role.charAt(0).toUpperCase() + profile.role.slice(1) : 'Student'}</Text>
            </View>
          </View>
          <Text style={styles.profileEmail} numberOfLines={1}>{user?.email || profile?.email}</Text>
          <Text style={styles.profileMeta}>Member since {memberSince}</Text>
        </View>
        <View style={styles.profileChevron}>
          <Ionicons name="chevron-forward" size={20} color={COLORS.textMuted} />
        </View>
      </ScalePressable>

      {/* ─── Stats Card ─── */}
      <View style={styles.statsGrid}>
        <ScalePressable style={[styles.statCard, { width: statCardWidth }]} accessibilityRole="summary" accessibilityLabel={`Courses Available: ${totalCourses}`}>
          <View style={[styles.statIconContainer, { backgroundColor: '#EEF2FF' }]}>
            <Ionicons name="book" size={22} color="#4F46E5" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.statValue}>{totalCourses}</Text>
            <Text style={styles.statLabel} numberOfLines={1}>Courses</Text>
          </View>
        </ScalePressable>
        <ScalePressable style={[styles.statCard, { width: statCardWidth }]} accessibilityRole="summary" accessibilityLabel={`Lessons Done: ${lessonsCompleted}`}>
          <View style={[styles.statIconContainer, { backgroundColor: '#ECFDF5' }]}>
            <Ionicons name="checkmark-circle" size={22} color="#10B981" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.statValue}>{lessonsCompleted}</Text>
            <Text style={styles.statLabel} numberOfLines={1}>Lessons</Text>
          </View>
        </ScalePressable>
        <ScalePressable style={[styles.statCard, { width: statCardWidth }]} accessibilityRole="summary" accessibilityLabel={`Quizzes Done: ${quizzesCompleted}`}>
          <View style={[styles.statIconContainer, { backgroundColor: '#FEF3C7' }]}>
            <Ionicons name="help-circle" size={22} color="#D97706" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.statValue}>{quizzesCompleted}</Text>
            <Text style={styles.statLabel} numberOfLines={1}>Quizzes</Text>
          </View>
        </ScalePressable>
        <ScalePressable style={[styles.statCard, { width: statCardWidth }]} accessibilityRole="summary" accessibilityLabel={`Library Books: ${totalBooks}`}>
          <View style={[styles.statIconContainer, { backgroundColor: '#F5F3FF' }]}>
            <Ionicons name="library" size={22} color="#7C3AED" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.statValue}>{totalBooks}</Text>
            <Text style={styles.statLabel} numberOfLines={1}>Library Books</Text>
          </View>
        </ScalePressable>
      </View>

      {/* ─── ⚡ Quick Actions Grid ─── */}
      <View style={styles.sectionBlock}>
        <Text style={styles.sectionTitle}>⚡  QUICK ACTIONS</Text>
        <View style={styles.quickGrid}>
          {QUICK_ACTIONS.map((action) => (
            <ScalePressable
              key={action.label}
              style={[styles.quickItem, { width: quickItemWidth }]}
              onPress={() => router.push(action.route as any)}
              accessibilityRole="button"
              accessibilityLabel={action.label}
            >
              <View style={[styles.quickIconContainer, { backgroundColor: action.bg }]}>
                <Ionicons name={action.icon} size={24} color={action.fg} />
              </View>
              <Text style={styles.quickLabel} numberOfLines={2}>{action.label}</Text>
            </ScalePressable>
          ))}
        </View>
      </View>

      {/* ─── Faculty Access Banner (students only — prevent staff/admin role downgrade) ─── */}
      {!isAdmin && profile?.role !== 'teacher' && profile?.role !== 'assistant_teacher' && profile?.role !== 'moderator' && (
        <ScalePressable
          style={styles.facultyQuickCard}
          onPress={() => setTeacherCodeModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Enter Teacher Code"
        >
          <View style={styles.facultyCardIcon}>
            <Ionicons name="key" size={22} color="#D97706" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.facultyCardTitle}>Enter Teacher Code / استاد کوڈ</Text>
            <Text style={styles.facultyCardSub}>
              Activate your Ustaadha/Teacher account & courses
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#D97706" />
        </ScalePressable>
      )}

      {/* ─── Menu Sections ─── */}
      {MENU_SECTIONS.filter(s => s.adminOnly ? isAdmin : true).map((section) => (
        <View key={section.title} style={styles.sectionBlock}>
          <Text style={styles.sectionTitle}>{section.emoji}  {section.title.toUpperCase()}</Text>
          <View style={styles.sectionList}>
            {section.items
              .filter((item) => !item.superAdminOnly || isSuperAdmin)
              .map((item) => (
              <ScalePressable
                key={item.label}
                style={styles.rowCard}
                onPress={() => {
                  if (item.onPress) item.onPress();
                  else if (item.route) router.push(item.route as any);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${item.label}, ${item.subtitle}`}
                disabled={item.disabled}
              >
                <View style={[styles.rowIconContainer, { backgroundColor: item.colorBg || section.colorBg }]}>
                  <Ionicons name={item.icon} size={22} color={item.colorIcon || section.colorIcon} />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowLabel}>{item.label}</Text>
                  <Text style={styles.rowSubtitle}>{item.subtitle}</Text>
                </View>
                <View style={styles.rowChevronContainer}>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
                </View>
              </ScalePressable>
            ))}
          </View>
          {section.title === 'Ibadat' && (
            <View style={{ marginTop: 12 }}>
              <DailyWisdomCard
                arabic={dailyWisdom.arabic}
                translation={dailyWisdom.translation}
                reference={dailyWisdom.reference}
                noHorizontalMargin={true}
              />
              <SpiritualMomentsRow
                dua={dailyDua}
                hadith={dailyHadith}
                noHorizontalMargin={true}
              />
            </View>
          )}
        </View>
      ))}

      {/* ─── Footer ─── */}
      <Pressable style={styles.footer} onPress={handleHiddenOwnerTap} accessibilityRole="text" accessibilityLabel={`Suffah app version ${appVersion || ''}`.trim()}>
        <Text style={styles.footerHeart}>Made with ❤️ for Islamic Education</Text>
        <Text style={styles.footerTitle}>{activeOrg?.name ? `${activeOrg.name} • Suffah` : 'Suffah: Digital Madrasa Portal'}</Text>
        {appVersion && <Text style={styles.footerVersion}>Version {appVersion}</Text>}
      </Pressable>

      <TeacherAccessCodeModal
        visible={teacherCodeModalVisible}
        onClose={() => setTeacherCodeModalVisible(false)}
      />
      </ScrollView>
    </SafeAreaView>
  );
}

/* ────────────────────────────────── Styles ──────────────────────────────── */

const CARD_RADIUS = 20;
const CARD_BORDER = 'rgba(15, 23, 42, 0.06)';
const CARD_SHADOW_OPACITY = 0.05;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F5EF' },
  content: { paddingHorizontal: 16 },

  /* Header */
  header: { marginBottom: 24 },
  title: { ...TYPOGRAPHY.title, fontSize: 24, color: '#17332C', letterSpacing: -0.4, fontWeight: '800', marginBottom: 4 },
  subtitle: { ...TYPOGRAPHY.body, fontSize: 14, color: '#71817B', lineHeight: 20 },
  
  /* Faculty Quick Card */
  facultyQuickCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#FCD34D',
    borderRadius: CARD_RADIUS,
    padding: 16,
    marginBottom: 24,
    gap: 12,
    ...SHADOWS.card,
  },
  facultyCardIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  facultyCardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#92400E',
    marginBottom: 2,
  },
  facultyCardSub: {
    fontSize: 12,
    color: '#78350F',
    lineHeight: 16,
  },
  
  /* Profile Card */
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 20,
    marginBottom: 24,
    ...SHADOWS.card,
    shadowOpacity: 0.06,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    minHeight: 112,
  },
  profileAvatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#1B4332',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  profileInitials: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  profileInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  profileGreeting: {
    fontSize: 12,
    fontWeight: '700',
    color: '#10B981',
    marginBottom: 4,
    letterSpacing: 0.6,
  },
  profileName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#17332C',
    marginBottom: 6,
    letterSpacing: -0.3,
  },
  profileBadges: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  roleBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  roleText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#075B49',
    textTransform: 'uppercase',
  },
  profileEmail: {
    fontSize: 14,
    fontWeight: '500',
    color: '#71817B',
    marginBottom: 4,
  },
  profileMeta: {
    fontSize: 12,
    color: '#71817B',
    fontWeight: '400',
  },
  profileChevron: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F0ECE1',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },

  /* Stats Grid (Modern Horizontal/2x2 Compact Cards) */
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 24,
  },
  statCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...SHADOWS.card,
    shadowOpacity: CARD_SHADOW_OPACITY,
    borderWidth: 1,
    borderColor: CARD_BORDER,
  },
  statIconContainer: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#17332C',
    lineHeight: 24,
  },
  statLabel: {
    fontSize: 12,
    color: '#71817B',
    fontWeight: '600',
    lineHeight: 16,
  },

  /* Quick Actions Grid (4 Columns, balanced square cards) */
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  quickItem: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    ...SHADOWS.card,
    shadowOpacity: 0.04,
  },
  quickIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  quickLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    textAlign: 'center',
  },

  /* Section Blocks */
  sectionBlock: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#71817B',
    marginBottom: 12,
    marginLeft: 4,
    letterSpacing: 1.0,
    textTransform: 'uppercase',
  },
  sectionList: {
    gap: 12,
  },

  /* Row Cards */
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: CARD_RADIUS,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: CARD_BORDER,
    ...SHADOWS.card,
    shadowOpacity: CARD_SHADOW_OPACITY,
    minHeight: 72,
  },
  rowIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowContent: { 
    flex: 1,
    justifyContent: 'center',
  },
  rowLabel: { 
    fontSize: 14, 
    fontWeight: '700', 
    color: '#17332C',
    marginBottom: 4,
  },
  rowSubtitle: { 
    fontSize: 12, 
    color: '#71817B',
    fontWeight: '400',
  },
  rowChevronContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F7F5EF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Footer */
  footer: {
    alignItems: 'center',
    marginTop: 16,
    paddingVertical: 24,
    borderTopWidth: 1,
    borderTopColor: 'rgba(15, 23, 42, 0.06)',
  },
  footerHeart: {
    fontSize: 13,
    fontWeight: '600',
    color: '#71817B',
    marginBottom: 8,
  },
  footerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#94A3B8',
    marginBottom: 4,
  },
  footerVersion: {
    fontSize: 12,
    color: '#E7E4DA',
  },
});

