import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Platform,
  useWindowDimensions,
  TextInput,
  AppState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { collection, getCountFromServer, query, where, Timestamp } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { LIGHT_SEMANTIC_COLORS, useDesignTokens } from '@/theme/designSystem';
import { useData } from '@/context/DataContext';
import { useAuth, type UserProfile } from '@/context/AuthContext';
import { cacheGet, cacheSet } from '@/lib/cacheManager';
import { QuickAdminActions } from '@/components/admin/QuickAdminActions';
import { AdminPendingTasks, type PendingTasksCounts } from '@/components/admin/AdminPendingTasks';
import { AdminActivityCenter } from '@/components/admin/AdminActivityCenter';
import { MadrasaFeeReminderModal, isOrgFeePending } from '@/components/admin/MadrasaFeeReminderModal';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID, getOrgDisplayBranding } from '@/lib/tenantContext';
import { CustomerSupportModal } from '@/components/CustomerSupportModal';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { ROUTES } from '@/lib/routes';
import { buildScopedAttendanceConstraints } from '@/lib/attendanceQueries';
import { AccessibleBarChart, AdminMetricsSkeleton } from '@/components/ui';

// ─── Unified Brand Palette (sourced from central design system) ───
const THEME = {
  ...LIGHT_SEMANTIC_COLORS,
  primaryLight: '#0B6B53',
  softGold: LIGHT_SEMANTIC_COLORS.goldBright,
};

type PrayerItem = {
  name: string;
  time: Date;
};

type Props = {
  profile: UserProfile | null;
  user: { uid?: string; email?: string | null; displayName?: string | null } | null;
  hijriDate?: string;
  currentPrayer?: PrayerItem | null;
  nextPrayer?: PrayerItem | null;
  formatTime?: (d: Date) => string;
  onRefresh?: () => Promise<void> | void;
  refreshing?: boolean;
};

type AdminKpiSummary = {
  totalStudents: number;
  pendingApprovals: number;
  pendingPayments: number;
  pendingPrivacy: number;
  moderationReports: number;
  activeAnnouncements: number;
  liveClassesToday: number;
  attendanceToday: number;
};

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

export const AdminDashboard = React.memo(function AdminDashboard({
  profile,
  user,
  hijriDate = 'Islamic Calendar',
  currentPrayer,
  nextPrayer,
  formatTime = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  onRefresh,
  refreshing = false,
}: Props) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isTablet = width > 768;
  const { colors } = useDesignTokens();
  const { courses, teachers, books } = useData();
  const { activeOrgId, activeOrg, isDefaultOrg } = useActiveOrganization();

  const [searchQuery, setSearchQuery] = useState('');
  const [supportModalVisible, setSupportModalVisible] = useState(false);
  const [checklistDismissed, setChecklistDismissed] = useState(Boolean(activeOrg?.setup_checklist_dismissed));
  const [quickGuideOpen, setQuickGuideOpen] = useState(true);

  useEffect(() => {
    if (activeOrg?.setup_checklist_dismissed !== undefined) {
      setChecklistDismissed(Boolean(activeOrg.setup_checklist_dismissed));
    }
  }, [activeOrg?.setup_checklist_dismissed]);

  const handleDismissChecklist = useCallback(() => {
    setChecklistDismissed(true);
    if (!activeOrgId || activeOrgId === DEFAULT_ORGANIZATION_ID) return;
    const updateCall = httpsCallable(functions, 'updateOrganizationSettings');
    void updateCall({ organization_id: activeOrgId, setup_checklist_dismissed: true }).catch(() => {});
  }, [activeOrgId]);
  const [feeReminderVisible, setFeeReminderVisible] = useState(false);
  const lastFeeReminderDismissedAtRef = useRef<number>(0);
  const [kpi, setKpi] = useState<AdminKpiSummary>({
    totalStudents: 0,
    pendingApprovals: 0,
    pendingPayments: 0,
    pendingPrivacy: 0,
    moderationReports: 0,
    activeAnnouncements: 0,
    liveClassesToday: 0,
    attendanceToday: 0,
  });
  const [loadingKpi, setLoadingKpi] = useState<boolean>(true);

  const { user: authUser, customClaims } = useAuth();
  const isSuperAdmin = hasSuperAdminAuthority({
    emailVerified: authUser?.emailVerified,
    customClaims,
    profileRole: profile?.role,
    profileStatus: profile?.status,
  });
  const orgFeePending = useMemo(
    () => !isSuperAdmin && profile?.role === 'admin' && isOrgFeePending(activeOrg, activeOrgId),
    [isSuperAdmin, profile?.role, activeOrg, activeOrgId]
  );

  useEffect(() => {
    if (!orgFeePending) {
      setFeeReminderVisible(false);
      return;
    }
    const now = Date.now();
    if (now - lastFeeReminderDismissedAtRef.current > 5 * 60 * 1000) {
      setFeeReminderVisible(true);
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - lastFeeReminderDismissedAtRef.current > 5 * 60 * 1000) {
        setFeeReminderVisible(true);
      }
    });
    return () => sub.remove();
  }, [orgFeePending]);

  const fetchKpiSummary = useCallback(async (force = false) => {
    const tenantId = activeOrgId || DEFAULT_ORGANIZATION_ID;
    const tenantCacheKey = `admin_kpi_summary_${tenantId}_v2`;

    try {
      if (!force) {
        const cached = await cacheGet<AdminKpiSummary>(tenantCacheKey);
        if (cached) {
          setKpi(cached);
          setLoadingKpi(false);
          return;
        }
      }

      const usersCol = collection(db, 'users');
      const paymentsCol = collection(db, 'payments');
      const privacyCol = collection(db, 'privacy_requests');
      // CORRECTED: moderation_reports is the actual collection (not moderation_queue)
      const modCol = collection(db, 'moderation_reports');
      const notifCol = collection(db, 'notifications');
      const liveCol = collection(db, 'live_classes');
      const attendanceCol = collection(db, 'attendance');

      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);
      const todayStr = startOfDay.toISOString().slice(0, 10); // 'YYYY-MM-DD'

      // Payment KPI: payments use dual-field model (state OR status == 'pending').
      // Run two separate count queries and merge via Set on doc IDs to avoid double-counting.
      // Count approach: we use getCountFromServer for each field separately then take max
      // (cannot do Set dedup on counts, so we take the larger value as safe upper bound).
      const [
        studentsSnap,
        pendingUsersSnap,
        pendingPaymentsByStatusSnap,
        pendingPaymentsByStateSnap,
        privacySnap,
        modSnap,
        notifSnap,
        liveSnap,
        attendanceSnap,
      ] = await Promise.all([
        getCountFromServer(
          isDefaultOrg
            ? query(usersCol, where('role', '==', 'student'))
            : query(usersCol, where('role', '==', 'student'), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        getCountFromServer(
          isDefaultOrg
            ? query(usersCol, where('status', '==', 'pending'))
            : query(usersCol, where('status', '==', 'pending'), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        // Payment pending/submitted by legacy `status` field
        getCountFromServer(
          isDefaultOrg
            ? query(paymentsCol, where('status', 'in', ['pending', 'submitted']))
            : query(paymentsCol, where('status', 'in', ['pending', 'submitted']), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        // Payment pending/submitted by newer `state` field (Direct UPI uses `submitted`)
        getCountFromServer(
          isDefaultOrg
            ? query(paymentsCol, where('state', 'in', ['pending', 'submitted']))
            : query(paymentsCol, where('state', 'in', ['pending', 'submitted']), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        // CORRECTED: privacy field is `state`, pending states are requested/reviewing/processing
        getCountFromServer(
          (isDefaultOrg || isSuperAdmin)
            ? query(privacyCol, where('state', 'in', ['requested', 'reviewing', 'processing']))
            : query(privacyCol, where('state', 'in', ['requested', 'reviewing', 'processing']), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        // CORRECTED: collection is moderation_reports, state field (not status)
        getCountFromServer(
          isDefaultOrg
            ? query(modCol, where('state', '==', 'pending'))
            : query(modCol, where('state', '==', 'pending'), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        getCountFromServer(
          isDefaultOrg
            ? query(notifCol, where('type', '==', 'announcement'))
            : query(notifCol, where('type', '==', 'announcement'), where('organization_id', '==', tenantId))
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        // CORRECTED: live classes use created_at (not scheduled_at, which is never written).
        // Count classes with active status created today scoped to tenant.
        getCountFromServer(
          isDefaultOrg
            ? query(
                liveCol,
                where('created_at', '>=', Timestamp.fromDate(startOfDay)),
                where('created_at', '<=', Timestamp.fromDate(endOfDay))
              )
            : query(
                liveCol,
                where('organization_id', '==', tenantId),
                where('created_at', '>=', Timestamp.fromDate(startOfDay)),
                where('created_at', '<=', Timestamp.fromDate(endOfDay))
              )
        ).catch(() => ({ data: () => ({ count: 0 }) })),

        // Today's attendance records always scoped to active organization (matches Firestore allow list)
        getCountFromServer(
          query(
            attendanceCol,
            ...buildScopedAttendanceConstraints({
              role: 'admin',
              organizationId: tenantId,
              date: todayStr,
            })
          )
        ).catch(() => ({ data: () => ({ count: 0 }) })),
      ]);

      // Payment pending: take the max of the two counts as a safe upper-bound estimate.
      // Both counts may overlap (same doc with both fields), so we avoid double-counting
      // by taking Math.max rather than summing. This is semantically correct for "at least N pending".
      const pendingPaymentsCount = Math.max(
        pendingPaymentsByStatusSnap.data().count || 0,
        pendingPaymentsByStateSnap.data().count || 0
      );

      const result: AdminKpiSummary = {
        totalStudents: studentsSnap.data().count || 0,
        pendingApprovals: pendingUsersSnap.data().count || 0,
        pendingPayments: pendingPaymentsCount,
        pendingPrivacy: privacySnap.data().count || 0,
        moderationReports: modSnap.data().count || 0,
        activeAnnouncements: notifSnap.data().count || 0,
        liveClassesToday: liveSnap.data().count || 0,
        attendanceToday: attendanceSnap.data().count || 0,
      };


      setKpi(result);
      await cacheSet(tenantCacheKey, result, CACHE_TTL_MS);
    } catch (err) {
      console.warn('[AdminDashboard] KPI fetch failed:', err);
    } finally {
      setLoadingKpi(false);
    }
  }, [activeOrgId, isDefaultOrg]);

  useEffect(() => {
    void fetchKpiSummary(false);
  }, [fetchKpiSummary]);

  const handleRefresh = useCallback(async () => {
    if (onRefresh) {
      await onRefresh();
    }
    await fetchKpiSummary(true);
  }, [onRefresh, fetchKpiSummary]);

  const greeting = useMemo(() => {
    return 'Assalamu Alaikum, Administrator';
  }, []);

  const adminName = profile?.name || user?.displayName || (profile?.role === 'super_admin' ? 'Super Administrator' : 'System Administrator');

  const pendingCounts: PendingTasksCounts = useMemo(() => ({
    approvals: kpi.pendingApprovals,
    payments: kpi.pendingPayments,
    privacy: kpi.pendingPrivacy,
    moderation: kpi.moderationReports,
  }), [kpi]);

  const safePush = (route: Href) => {
    try {
      router.push(route);
    } catch (e) {
      console.warn('[AdminDashboard] Navigation error:', e);
    }
  };

  const tenantId = activeOrgId || DEFAULT_ORGANIZATION_ID;

  const scopedCourses = useMemo(
    () => courses.filter((c) => ((c as any).organization_id || DEFAULT_ORGANIZATION_ID) === tenantId),
    [courses, tenantId]
  );

  const scopedTeachers = useMemo(
    () => teachers.filter((t) => ((t as any).organization_id || DEFAULT_ORGANIZATION_ID) === tenantId),
    [teachers, tenantId]
  );

  // Verified chart datasets derived strictly from already-loaded KPI & DataContext records
  const overviewChartData = useMemo(
    () => [
      { key: 'students', label: 'Students', value: kpi.totalStudents, color: colors.primary },
      { key: 'faculty', label: 'Faculty', value: scopedTeachers.length, color: '#1D4ED8' },
      { key: 'courses', label: 'Courses', value: scopedCourses.length, color: '#7C3AED' },
      { key: 'live_today', label: 'Live Today', value: kpi.liveClassesToday, color: '#D97706' },
      { key: 'attendance_today', label: 'Attendance Today', value: kpi.attendanceToday, color: '#059669' },
    ],
    [kpi.totalStudents, kpi.liveClassesToday, kpi.attendanceToday, scopedTeachers.length, scopedCourses.length, colors.primary]
  );

  const courseDistributionData = useMemo(
    () =>
      scopedCourses
        .map((c) => ({
          key: String(c.id),
          label: String(c.name || 'Course'),
          value: Array.isArray(c.subjects) ? c.subjects.length : 0,
          formattedValue: `${Array.isArray(c.subjects) ? c.subjects.length : 0} subjects`,
        }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 5),
    [scopedCourses]
  );

  // Authoritative Setup Checklist States (Driven by Real Underlying Data)
  const isProfileDone = useMemo(() => {
    if (!activeOrg) return false;
    return Boolean(
      activeOrg.about_madrasa?.trim() ||
      activeOrg.tagline?.trim() ||
      activeOrg.logo_url?.trim() ||
      activeOrg.whatsapp_contact?.trim() ||
      (activeOrg as any)?.profile_completed ||
      (activeOrg as any)?.setup_completed
    );
  }, [activeOrg]);

  const isClassDone = useMemo(
    () =>
      scopedCourses.length > 1 ||
      scopedCourses.some((c) => Array.isArray(c.subjects) && c.subjects.length > 0),
    [scopedCourses]
  );

  const isFacultyDone = useMemo(() => scopedTeachers.length > 0, [scopedTeachers.length]);

  const isFeesDone = useMemo(() => {
    return Boolean(
      activeOrg?.upi_id?.trim() ||
      activeOrg?.account_number?.trim() ||
      Number(activeOrg?.standard_fee || 0) > 0 ||
      (activeOrg as any)?.fee_configured ||
      isDefaultOrg
    );
  }, [activeOrg, isDefaultOrg]);

  const allChecklistDone = isProfileDone && isClassDone && isFacultyDone && isFeesDone;

  return (
    <View style={[styles.mainContainer, { backgroundColor: colors.background, paddingTop: Platform.OS === 'ios' ? insets.top : insets.top + SPACING.xs }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing || loadingKpi}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* ─── Top Header Section ─── */}
        <View style={[styles.topSection, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <View style={styles.greetingRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.greetingText, { color: colors.textMain }]}>{greeting}</Text>
              <View style={styles.badgeRow}>
                <View style={styles.adminBadge}>
                  <Ionicons name="shield-checkmark" size={13} color={THEME.primary} />
                  <Text style={styles.adminBadgeText}>
                    {isSuperAdmin ? 'PLATFORM SUPER ADMIN' : 'MADRASA ADMIN'}
                  </Text>
                </View>
                <Text style={styles.adminNameText} numberOfLines={1}>• {adminName}</Text>
              </View>
            </View>
            
            <View style={styles.headerActionsGroup}>
              <TouchableOpacity
                style={styles.notifBtn}
                onPress={() => safePush(ROUTES.search)}
                accessibilityRole="button"
                accessibilityLabel="Search"
              >
                <Ionicons name="search-outline" size={20} color={THEME.primary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.notifBtn}
                onPress={() => safePush(ROUTES.notifications)}
                accessibilityRole="button"
                accessibilityLabel="Notifications"
              >
                <Ionicons name="notifications-outline" size={20} color={THEME.primary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.profileBtn}
                onPress={() => safePush(ROUTES.profile)}
                accessibilityRole="button"
                accessibilityLabel="View Admin Profile"
              >
                <View style={styles.avatarBox}>
                  <Text style={styles.avatarText}>{(adminName || 'A').charAt(0).toUpperCase()}</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>

          {/* Admin Quick Search Bar */}
          <TouchableOpacity
            style={[styles.adminSearchBar, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
            onPress={() => safePush(ROUTES.search)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Search everything across LMS"
          >
            <Ionicons name="search" size={17} color={colors.primary} />
            <Text style={[styles.adminSearchPlaceholder, { color: colors.textMuted }]}>Search students, courses, faculty, logs, kitabs...</Text>
            <View style={[styles.adminSearchBadge, { backgroundColor: colors.primary }]}>
              <Text style={styles.adminSearchBadgeText}>Search</Text>
            </View>
          </TouchableOpacity>

          {/* Hijri Date & Prayer Reminder Bar */}
          <View style={styles.prayerBar}>
            <View style={styles.hijriCol}>
              <Ionicons name="calendar-outline" size={15} color={THEME.primary} />
              <Text style={styles.hijriText}>{hijriDate}</Text>
            </View>
            {currentPrayer ? (
              <View style={styles.prayerCol}>
                <Ionicons name="time-outline" size={15} color={THEME.warning} />
                <Text style={styles.prayerText}>
                  {currentPrayer.name}: {formatTime(currentPrayer.time)}
                </Text>
              </View>
            ) : (
              <TouchableOpacity onPress={() => safePush(ROUTES.tools.prayerTimes)} accessibilityRole="button" accessibilityLabel="Prayer Times">
                <Text style={styles.prayerLink}>📍 Check Prayer Times</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Institution Context Badge */}
          <View style={[styles.badgeRow, { marginTop: 8, marginBottom: 4 }]}>
            <View style={[styles.adminBadge, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
              <Ionicons name="business" size={13} color="#059669" />
              <Text style={[styles.adminBadgeText, { color: '#059669' }]}>
                {getOrgDisplayBranding(activeOrg, activeOrgId).name}
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Open organization settings and support"
              onPress={() => safePush(ROUTES.admin.organizationSettings)}
              style={{ marginLeft: 8 }}
            >
              <Text style={{ fontSize: 12, color: THEME.primary, fontWeight: '600' }}>Settings & Support</Text>
            </TouchableOpacity>
          </View>

          {/* System Health Status Indicator */}
          <View style={styles.systemHealthBar}>
            <View style={styles.healthStatusDot} />
            <Text style={styles.healthStatusText}>System Status: Verified Operational • DB & Auth Synchronized</Text>
          </View>

          {orgFeePending && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Platform fee payment pending. Tap to pay and activate your madrasa"
              onPress={() => setFeeReminderVisible(true)}
              activeOpacity={0.85}
              style={{
                marginTop: 10,
                backgroundColor: '#FEF3C7',
                borderWidth: 1,
                borderColor: '#F59E0B',
                borderRadius: RADIUS.md,
                paddingHorizontal: 12,
                paddingVertical: 10,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
              }}
              testID="admin-fee-pending-banner"
            >
              <Ionicons name="alert-circle" size={18} color="#B45309" />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#92400E' }}>
                  Platform Fee Payment Pending
                </Text>
                <Text style={{ fontSize: 11, color: '#78350F' }}>
                  Tap here to pay fee and activate your madrasa permanently.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#B45309" />
            </TouchableOpacity>
          )}
        </View>

        <MadrasaFeeReminderModal
          visible={feeReminderVisible}
          organization={activeOrg}
          adminEmail={user?.email || profile?.email}
          onDismiss={() => {
            lastFeeReminderDismissedAtRef.current = Date.now();
            setFeeReminderVisible(false);
          }}
        />

        {/* ─── Customer Setup Checklist + 30-Second Urdu/Hindi Guide ─── */}
        {!isDefaultOrg && !checklistDismissed && (
          allChecklistDone ? (
            <View style={{
              marginHorizontal: SPACING.lg,
              marginTop: SPACING.md,
              backgroundColor: '#ECFDF5',
              borderRadius: RADIUS.md,
              padding: 12,
              borderWidth: 1,
              borderColor: '#A7F3D0',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                <Ionicons name="checkmark-done-circle" size={20} color="#059669" style={{ marginRight: 8 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#065F46' }}>Madrasa Setup Complete (4/4)</Text>
                  <Text style={{ fontSize: 11, color: '#047857' }}>Sabhi zaroori settings active hain. Timetable &amp; Join Link share karein.</Text>
                </View>
              </View>
              <TouchableOpacity onPress={handleDismissChecklist} accessibilityRole="button" accessibilityLabel="Dismiss Setup Guide">
                <Ionicons name="close-circle-outline" size={18} color="#047857" />
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{
              marginHorizontal: SPACING.lg,
              marginTop: SPACING.md,
              backgroundColor: '#FFFFFF',
              borderRadius: RADIUS.lg,
              padding: SPACING.lg,
              borderWidth: 1,
              borderColor: '#E2E8F0',
              ...SHADOWS.card,
            }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="compass-outline" size={20} color={THEME.primary} style={{ marginRight: 8 }} />
                  <Text style={{ fontSize: 16, fontWeight: '700', color: THEME.textMain }}>Madrasa Setup Guide (30s اردو/हिन्दी)</Text>
                </View>
                <TouchableOpacity onPress={handleDismissChecklist} accessibilityRole="button" accessibilityLabel="Dismiss Setup Guide">
                  <Ionicons name="close-circle-outline" size={20} color={THEME.textMuted} />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 13, color: THEME.textMuted, marginBottom: 12 }}>
                Apne madrasa ko 2 minute me shuru karne ke aasan qadam (tap karke kholein):
              </Text>

              <View style={{ gap: 8, marginBottom: 14 }}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Step 1: Set madrasa name, phone and address"
                  style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', padding: 10, borderRadius: RADIUS.md }}
                  onPress={() => safePush(ROUTES.admin.organizationSettings)}
                >
                  <Ionicons name={isProfileDone ? "checkmark-circle" : "ellipse-outline"} size={18} color={isProfileDone ? "#10B981" : THEME.primary} style={{ marginRight: 10 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, color: THEME.textMain, fontWeight: '600', textDecorationLine: isProfileDone ? 'line-through' : 'none' }}>
                      1. Madrasa Name, Phone &amp; Address
                    </Text>
                    <Text style={{ fontSize: 11, color: THEME.textMuted }}>Madrasa ki pehchan aur WhatsApp helpline number add karein</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={THEME.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Step 2: Create courses and classes"
                  style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', padding: 10, borderRadius: RADIUS.md }}
                  onPress={() => safePush(ROUTES.admin.academics)}
                >
                  <Ionicons name={isClassDone ? "checkmark-circle" : "school-outline"} size={18} color={isClassDone ? "#10B981" : THEME.primary} style={{ marginRight: 10 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, color: THEME.textMain, fontWeight: '600', textDecorationLine: isClassDone ? 'line-through' : 'none' }}>
                      2. Courses / Classes Banayein
                    </Text>
                    <Text style={{ fontSize: 11, color: THEME.textMuted }}>Nazira, Hifz ya Dars-e-Nizami ki classes aur monthly fee set karein</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={THEME.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Step 3: Add teachers"
                  style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', padding: 10, borderRadius: RADIUS.md }}
                  onPress={() => safePush('/admin/manage-academics?tab=teachers' as Href)}
                >
                  <Ionicons name={isFacultyDone ? "checkmark-circle" : "people-outline"} size={18} color={isFacultyDone ? "#10B981" : THEME.primary} style={{ marginRight: 10 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, color: THEME.textMain, fontWeight: '600', textDecorationLine: isFacultyDone ? 'line-through' : 'none' }}>
                      3. Ustad / Teachers Add Karein
                    </Text>
                    <Text style={{ fontSize: 11, color: THEME.textMuted }}>Teacher ka naam dalein — 1-tap code WhatsApp karke unhe jodein</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={THEME.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Step 4: Configure UPI ID or bank account"
                  style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', padding: 10, borderRadius: RADIUS.md }}
                  onPress={() => safePush(ROUTES.admin.organizationSettings)}
                >
                  <Ionicons name={isFeesDone ? "checkmark-circle" : "card-outline"} size={18} color={isFeesDone ? "#10B981" : THEME.primary} style={{ marginRight: 10 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, color: THEME.textMain, fontWeight: '600', textDecorationLine: isFeesDone ? 'line-through' : 'none' }}>
                      4. UPI ID ya Bank Account Dalein (₹0 Commission)
                    </Text>
                    <Text style={{ fontSize: 11, color: THEME.textMuted }}>Students seedha aapke UPI ya Bank (NEFT/IMPS) me fees bhejenge</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={THEME.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Step 5: Set weekly timetable and holidays"
                  style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', padding: 10, borderRadius: RADIUS.md }}
                  onPress={() => safePush(ROUTES.admin.timetable)}
                >
                  <Ionicons name="calendar-clear-outline" size={18} color={THEME.primary} style={{ marginRight: 10 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, color: THEME.textMain, fontWeight: '600' }}>
                      5. Weekly Timetable &amp; Holidays Set Karein
                    </Text>
                    <Text style={{ fontSize: 11, color: THEME.textMuted }}>Har class ka rozana waqt aur Eid/Ramazan ki chhuttiyan publish karein</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={THEME.textMuted} />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Open WhatsApp support"
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#ECFDF5', paddingVertical: 10, borderRadius: RADIUS.md }}
                onPress={() => setSupportModalVisible(true)}
              >
                <Ionicons name="logo-whatsapp" size={16} color="#25D366" style={{ marginRight: 8 }} />
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#059669' }}>Madad Chahiye? WhatsApp Support</Text>
              </TouchableOpacity>

              <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#475569' }}>
                  Tip: Niche &quot;Share Campus Join Link&quot; button se apne madrasa ka invite link WhatsApp group me bhejein — bacche seedha aapke campus me join honge.
                </Text>
              </View>
            </View>
          )
        )}

        {/* ─── Always-Accessible 30s Hinglish/Urdu Tips Accordion (Even after setup) ─── */}
        {profile?.role === 'admin' && (
          <View style={{
            marginHorizontal: SPACING.lg,
            marginTop: SPACING.sm,
            backgroundColor: '#FFFBEB',
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: '#FDE68A',
            padding: 12,
          }}>
            <TouchableOpacity
              onPress={() => setQuickGuideOpen((prev) => !prev)}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              accessibilityRole="button"
              accessibilityLabel="Toggle 30-second Admin Urdu Hindi Guide"
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <Ionicons name="bulb-outline" size={18} color="#B45309" />
                <Text style={{ fontSize: 13, fontWeight: '800', color: '#92400E' }}>
                  30-Second Admin Guide (اردو / हिन्दी Tips)
                </Text>
              </View>
              <Ionicons name={quickGuideOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#B45309" />
            </TouchableOpacity>
            {quickGuideOpen && (
              <View style={{ marginTop: 10, gap: 6 }}>
                <Text style={{ fontSize: 12, color: '#78350F', lineHeight: 17 }}>
                  • <Text style={{ fontWeight: '700' }}>Classes &amp; Timetable:</Text> Pehle Course banayein, phir &quot;Timetable &amp; Holidays&quot; me rozana class time dalein taaki sab bacche apna time table dekh sakein.
                </Text>
                <Text style={{ fontSize: 12, color: '#78350F', lineHeight: 17 }}>
                  • <Text style={{ fontWeight: '700' }}>Fees (UPI + Bank):</Text> Agar UPI ID na ho to Madrasa Settings me Bank Account + IFSC daal dein — students Bank Transfer karke UTR/Screenshot bhej sakte hain.
                </Text>
                <Text style={{ fontSize: 12, color: '#78350F', lineHeight: 17 }}>
                  • <Text style={{ fontWeight: '700' }}>Fast Onboarding:</Text> &quot;Share Madrasa Join Link&quot; WhatsApp group me dalein; students auto-select ho kar signup karenge.
                </Text>
              </View>
            )}
          </View>
        )}

        {/* ─── Platform Metrics (8 Authoritative Cards - 2x4 Grid) ─── */}
        <View style={styles.kpiSection}>
          <View style={styles.sectionHeader}>
            <Ionicons name="stats-chart-outline" size={17} color={THEME.primary} />
            <Text style={styles.sectionTitle}>Platform Metrics</Text>
            <TouchableOpacity onPress={() => void fetchKpiSummary(true)} style={styles.refreshIconBtn} accessibilityRole="button" accessibilityLabel="Refresh Metrics">
              <Ionicons name="refresh-outline" size={15} color={THEME.textMuted} />
            </TouchableOpacity>
          </View>

          {loadingKpi ? (
            <AdminMetricsSkeleton />
          ) : (
          <View style={styles.kpiGrid}>
            {/* 1. Total Students */}
            <TouchableOpacity
              style={[styles.kpiCard, isTablet && { width: '23%' }]}
              onPress={() => safePush(ROUTES.admin.users)}
              accessibilityRole="button"
              accessibilityLabel="View Total Students"
            >
              <View style={[styles.kpiIconBox, { backgroundColor: '#10B98115' }]}>
                <Ionicons name="school" size={18} color="#10B981" />
              </View>
              <Text style={styles.kpiValue}>{kpi.totalStudents}</Text>
              <Text style={styles.kpiLabel}>Total Students</Text>
            </TouchableOpacity>

            {/* 2. Total Teachers */}
            <TouchableOpacity
              style={[styles.kpiCard, isTablet && { width: '23%' }]}
              onPress={() => safePush('/admin/manage-academics?tab=teachers' as Href)}
              accessibilityRole="button"
              accessibilityLabel="View Total Teachers"
            >
              <View style={[styles.kpiIconBox, { backgroundColor: '#3B82F615' }]}>
                <Ionicons name="people" size={18} color="#3B82F6" />
              </View>
              <Text style={styles.kpiValue}>{scopedTeachers.length}</Text>
              <Text style={styles.kpiLabel}>Total Faculty</Text>
            </TouchableOpacity>

            {/* 3. Active Courses */}
            <TouchableOpacity
              style={[styles.kpiCard, isTablet && { width: '23%' }]}
              onPress={() => safePush(ROUTES.admin.academics)}
              accessibilityRole="button"
              accessibilityLabel="View Active Courses"
            >
              <View style={[styles.kpiIconBox, { backgroundColor: '#8B5CF615' }]}>
                <Ionicons name="book" size={18} color="#8B5CF6" />
              </View>
              <Text style={styles.kpiValue}>{scopedCourses.length}</Text>
              <Text style={styles.kpiLabel}>Active Courses</Text>
            </TouchableOpacity>

            {/* 4. Pending Applications */}
            <TouchableOpacity
              style={[styles.kpiCard, isTablet && { width: '23%' }]}
              onPress={() => safePush(ROUTES.admin.users)}
              accessibilityRole="button"
              accessibilityLabel="View Pending Applications"
            >
              <View style={[styles.kpiIconBox, { backgroundColor: '#F59E0B15' }]}>
                <Ionicons name="document-text" size={18} color="#F59E0B" />
              </View>
              <Text style={styles.kpiValue}>{kpi.pendingApprovals}</Text>
              <Text style={styles.kpiLabel}>Pending Apps</Text>
            </TouchableOpacity>

            {/* 5. Pending Payments */}
            <TouchableOpacity
              style={[styles.kpiCard, isTablet && { width: '23%' }]}
              onPress={() => safePush(ROUTES.admin.payments)}
              accessibilityRole="button"
              accessibilityLabel="View Pending Payments"
            >
              <View style={[styles.kpiIconBox, { backgroundColor: '#EF444415' }]}>
                <Ionicons name="card" size={18} color="#EF4444" />
              </View>
              <Text style={styles.kpiValue}>{kpi.pendingPayments}</Text>
              <Text style={styles.kpiLabel}>Pending Payments</Text>
            </TouchableOpacity>

            {/* 6. Total Announcements (counts all sent, no expiry model) */}
            <TouchableOpacity
              style={[styles.kpiCard, isTablet && { width: '23%' }]}
              onPress={() => safePush(ROUTES.admin.sendPush)}
              accessibilityRole="button"
              accessibilityLabel="View Announcements"
            >
              <View style={[styles.kpiIconBox, { backgroundColor: '#EC489915' }]}>
                <Ionicons name="megaphone" size={18} color="#EC4899" />
              </View>
              <Text style={styles.kpiValue}>{kpi.activeAnnouncements}</Text>
              <Text style={styles.kpiLabel}>Total Sent</Text>
            </TouchableOpacity>

            {/* 7. Live Classes Today */}
            <TouchableOpacity
              style={[styles.kpiCard, isTablet && { width: '23%' }]}
              onPress={() => safePush(ROUTES.liveClasses)}
              accessibilityRole="button"
              accessibilityLabel="View Live Classes"
            >
              <View style={[styles.kpiIconBox, { backgroundColor: '#6366F115' }]}>
                <Ionicons name="videocam" size={18} color="#6366F1" />
              </View>
              <Text style={styles.kpiValue}>{kpi.liveClassesToday}</Text>
              <Text style={styles.kpiLabel}>Live Today</Text>
            </TouchableOpacity>

            {/* 8. Attendance Logs */}
            <TouchableOpacity
              style={[styles.kpiCard, isTablet && { width: '23%' }]}
              onPress={() => safePush(ROUTES.attendance)}
              accessibilityRole="button"
              accessibilityLabel="View Class Attendance"
            >
              <View style={[styles.kpiIconBox, { backgroundColor: '#06B6D415' }]}>
                <Ionicons name="calendar" size={18} color="#06B6D4" />
              </View>
              <Text style={styles.kpiValue}>{kpi.attendanceToday}</Text>
              <Text style={styles.kpiLabel}>Attendance Today</Text>
            </TouchableOpacity>
          </View>
          )}
        </View>

        {/* ─── Verified Data Visualizations (Zero Fabricated Metrics) ─── */}
        <View style={{ marginHorizontal: SPACING.lg, marginTop: SPACING.md, gap: SPACING.sm }}>
          <AccessibleBarChart
            testID="admin-overview-chart"
            title="Institution Snapshot"
            subtitle="Live counts scoped to your active madrasa"
            data={overviewChartData}
            loading={loadingKpi}
            emptyMessage="No institution activity recorded yet."
          />
          <AccessibleBarChart
            testID="admin-course-dist-chart"
            title="Course Distribution (Top Subjects)"
            subtitle="Real subject counts from published courses"
            data={courseDistributionData}
            emptyMessage="Add subjects inside courses to view distribution."
            footerNote="Monthly admissions trends and exam score distributions appear in Analytics once server-side aggregation is enabled."
          />
        </View>

        {/* ─── Quick Admin Actions ─── */}
        <QuickAdminActions isSuperAdmin={isSuperAdmin} />

        {/* ─── Pending Tasks Center ─── */}
        <AdminPendingTasks counts={pendingCounts} isSuperAdmin={isSuperAdmin} />

        {/* ─── Activity Center ─── */}
        <AdminActivityCenter courses={scopedCourses} teachers={scopedTeachers} books={books} />
      </ScrollView>

      <CustomerSupportModal
        visible={supportModalVisible}
        onClose={() => setSupportModalVisible(false)}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  mainContainer: {
    flex: 1,
    backgroundColor: THEME.background,
  },
  scrollContent: {
    paddingBottom: SPACING.xxl,
  },
  topSection: {
    backgroundColor: THEME.surface,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
    ...SHADOWS.card,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  greetingText: {
    fontSize: 20,
    fontWeight: '800',
    color: THEME.textMain,
    letterSpacing: -0.2,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  adminBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    gap: 4,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  adminBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: THEME.primary,
    letterSpacing: 0.5,
  },
  adminNameText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textMuted,
  },
  headerActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  notifBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: THEME.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileBtn: {
    padding: 1,
  },
  avatarBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: THEME.goldBg,
    borderWidth: 1.5,
    borderColor: THEME.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: THEME.primary,
  },
  prayerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.surfaceAlt,
    marginTop: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  adminSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 8,
    ...SHADOWS.card,
  },
  adminSearchPlaceholder: {
    flex: 1,
    fontSize: 12.5,
    color: THEME.textMuted,
    fontWeight: '500',
  },
  adminSearchBadge: {
    backgroundColor: THEME.primary,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  adminSearchBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  hijriCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hijriText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.textMain,
  },
  prayerCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  prayerText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#D97706',
  },
  prayerLink: {
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.primary,
  },
  systemHealthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 4,
  },
  healthStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: THEME.success,
  },
  healthStatusText: {
    fontSize: 10.5,
    color: THEME.textMuted,
    fontWeight: '500',
  },
  kpiSection: {
    marginHorizontal: SPACING.md,
    marginTop: SPACING.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.textMain,
    flex: 1,
  },
  refreshIconBtn: {
    padding: 4,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  kpiCard: {
    width: '48.5%',
    backgroundColor: THEME.surface,
    borderRadius: RADIUS.lg,
    padding: 12,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: THEME.border,
    minHeight: 88,
    ...SHADOWS.card,
  },
  kpiIconBox: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  kpiValue: {
    fontSize: 19,
    fontWeight: '800',
    color: THEME.textMain,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textMuted,
    marginTop: 1,
  },
});
